-- Shop boosts get their own prices.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- A shop that sells products already pays Pluger 14% of its sales, so its boost is priced
-- apart from the salon advert plans. Admin, Money now has two price lists: salon plans
-- (Basic, Featured, Premium) and shop boosts (Featured, Premium). Until a boost price is
-- set, shops cannot choose that boost.

alter table public.app_settings add column if not exists boost_featured_cents integer check (boost_featured_cents between 0 and 10000000);
alter table public.app_settings add column if not exists boost_premium_cents integer check (boost_premium_cents between 0 and 10000000);
alter table public.app_settings add column if not exists boost_prices_changed_at timestamptz;

-- The monthly price of a plan for this kind of shop, or null when it is not set.
create or replace function public.plan_price(shop_kind text, plan text)
returns integer language sql stable security definer set search_path = '' as $$
  select case
    when shop_kind = 'salon' then case plan when 'basic' then a.salon_basic_cents when 'featured' then a.salon_featured_cents when 'premium' then a.salon_premium_cents end
    else case plan when 'featured' then a.boost_featured_cents when 'premium' then a.boost_premium_cents end
  end from public.app_settings a limit 1;
$$;
revoke all on function public.plan_price(text, text) from public, anon, authenticated;

create or replace function public.salon_plan_prices()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('basic', salon_basic_cents, 'featured', salon_featured_cents, 'premium', salon_premium_cents,
    'boost_featured', boost_featured_cents, 'boost_premium', boost_premium_cents,
    'featured_spots', salon_featured_spots, 'premium_spots', salon_premium_spots, 'test_payments', test_payments)
  from public.app_settings limit 1;
$$;
grant execute on function public.salon_plan_prices() to anon, authenticated;

create or replace function public.set_boost_prices(featured integer, premium integer)
returns void language plpgsql security definer set search_path = '' as $$
declare old record;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if coalesce(featured, 0) < 0 or coalesce(premium, 0) < 0 or greatest(coalesce(featured, 0), coalesce(premium, 0)) > 10000000 then
    raise exception 'Enter prices from R0 to R100 000' using errcode = '22023';
  end if;
  select * into old from public.app_settings limit 1;
  update public.app_settings set boost_featured_cents = featured, boost_premium_cents = premium,
    boost_prices_changed_at = case when (old.boost_featured_cents, old.boost_premium_cents) is distinct from (featured, premium) then now() else old.boost_prices_changed_at end
  where id;
end $$;
revoke all on function public.set_boost_prices(integer, integer) from public, anon;
grant execute on function public.set_boost_prices(integer, integer) to authenticated;

create or replace function public.admin_set_salon_plan(shop uuid, new_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; spots integer; taken integer;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into sh from public.shops where id = shop;
  if sh is null then raise exception 'Shop not found' using errcode = '22023'; end if;
  if sh.kind = 'salon' then
    if new_plan not in ('basic', 'featured', 'premium') then raise exception 'Choose Basic, Featured or Premium' using errcode = '22023'; end if;
  else
    if sh.status <> 'approved' then raise exception 'Approve the shop first, then boost it' using errcode = '22023'; end if;
    if new_plan not in ('featured', 'premium') then raise exception 'A shop boost is Featured or Premium' using errcode = '22023'; end if;
  end if;
  select * into st from public.app_settings limit 1;
  if public.plan_price(sh.kind, new_plan) is null then
    raise exception 'Set a price for % first', initcap(new_plan) using errcode = '22023';
  end if;
  if new_plan in ('featured', 'premium') then
    spots := case new_plan when 'featured' then st.salon_featured_spots else st.salon_premium_spots end;
    select count(*) into taken from public.shops s
     where s.id <> sh.id and s.kind = sh.kind and lower(btrim(s.city)) = lower(btrim(sh.city))
       and (s.plan_requested = new_plan or (s.plan = new_plan and s.plan_until > now()));
    if taken >= spots then raise exception '% is full in % (% %)', initcap(new_plan), sh.city, spots, case when sh.kind = 'salon' then 'salons' else 'shops' end using errcode = '22023'; end if;
  end if;
  update public.shops set plan_requested = case when plan = new_plan and plan_until > now() then null else new_plan end where id = shop;
end $$;
revoke all on function public.admin_set_salon_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_salon_plan(uuid, text) to authenticated;

create or replace function public.choose_salon_plan(new_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; price integer; spots integer; taken integer;
begin
  select * into sh from public.shops where owner_id = auth.uid();
  if sh is null then raise exception 'Open a shop first' using errcode = '22023'; end if;
  if sh.status = 'suspended' then raise exception 'Your shop is suspended' using errcode = '22023'; end if;
  if sh.kind = 'salon' then
    if new_plan is null or new_plan not in ('basic', 'featured', 'premium') then raise exception 'Choose Basic, Featured or Premium' using errcode = '22023'; end if;
  else
    if sh.status <> 'approved' then raise exception 'You can boost your shop once it is approved' using errcode = '22023'; end if;
    if new_plan is null or new_plan not in ('featured', 'premium') then raise exception 'Choose Featured or Premium' using errcode = '22023'; end if;
  end if;
  select * into st from public.app_settings limit 1;
  price := public.plan_price(sh.kind, new_plan);
  if price is null then raise exception 'Pluger hasn''t set a price for this plan yet' using errcode = '22023'; end if;
  if new_plan in ('featured', 'premium') then
    spots := case new_plan when 'featured' then st.salon_featured_spots else st.salon_premium_spots end;
    select count(*) into taken from public.shops s
     where s.id <> sh.id and s.kind = sh.kind and lower(btrim(s.city)) = lower(btrim(sh.city))
       and (s.plan_requested = new_plan or (s.plan = new_plan and s.plan_until > now()));
    if taken >= spots then
      raise exception '% is full in % (% %). Choose another plan for now', initcap(new_plan), sh.city, spots, case when sh.kind = 'salon' then 'salons' else 'shops' end using errcode = '22023';
    end if;
  end if;
  -- Choosing the plan that is already paid and running just clears any other pending choice.
  update public.shops set plan_requested = case when plan = new_plan and plan_until > now() then null else new_plan end where id = sh.id;
end $$;
revoke all on function public.choose_salon_plan(text) from public, anon;
grant execute on function public.choose_salon_plan(text) to authenticated;

create or replace function public.salon_plan_paid(shop uuid, how text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; p text; price integer; until timestamptz;
begin
  select * into sh from public.shops where id = shop for update;
  p := coalesce(sh.plan_requested, sh.plan);
  if p is null then raise exception 'This salon hasn''t chosen a plan' using errcode = '22023'; end if;
  select * into st from public.app_settings limit 1;
  price := public.plan_price(sh.kind, p);
  if price is null then raise exception 'Set a price for this plan first' using errcode = '22023'; end if;
  if sh.plan = p and sh.plan_price_cents is not null and sh.plan_until > now() - interval '3 days'
     and (case when sh.kind = 'salon' then st.salon_prices_changed_at else st.boost_prices_changed_at end) is not null
     and (case when sh.kind = 'salon' then st.salon_prices_changed_at else st.boost_prices_changed_at end) > now() - interval '30 days' then
    price := sh.plan_price_cents;
  end if;
  until := greatest(coalesce(sh.plan_until, now()), now()) + interval '1 month';
  update public.shops set plan = p, plan_requested = null, plan_until = until, plan_price_cents = price where id = shop;
  insert into public.salon_plan_payments (shop_id, plan, amount_cents, method, paid_until) values (shop, p, price, how, until);
  return until;
end $$;
revoke all on function public.salon_plan_paid(uuid, text) from public, anon, authenticated;
