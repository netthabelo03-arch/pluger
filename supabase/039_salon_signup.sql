-- 039: salons are chosen when someone applies to sell, and go live only once
-- their advert fee is paid.
--   * "Is your shop a salon?" is asked on the application: shops.kind is set
--     then (owners can no longer switch it; admins can).
--   * A salon can set up its services and preview its page while it waits.
--   * Admins choose each salon's plan (and so its fee); the salon pays it;
--     only then can an admin approve it (make it live).
-- Run once after 038_salons.sql. Safe to run again.

grant insert (kind) on public.shops to authenticated;
revoke update (kind) on public.shops from authenticated;

-- A salon can't go live until its advert fee is paid.
create or replace function public.shops_salon_must_pay()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.status = 'approved' and old.status is distinct from 'approved' and new.kind = 'salon'
     and (new.plan_until is null or new.plan_until <= now()) then
    raise exception 'This salon must pay its advert fee before it goes live. Choose its plan and mark it paid in Admin, Money, Salon plans' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.shops_salon_must_pay() from public, anon, authenticated;
drop trigger if exists shops_salon_must_pay on public.shops;
create trigger shops_salon_must_pay before update of status on public.shops
  for each row execute function public.shops_salon_must_pay();

-- Admins choose a salon's plan (the fee it pays). Featured and Premium keep their spots per city.
create or replace function public.admin_set_salon_plan(shop uuid, new_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; spots integer; taken integer;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into sh from public.shops where id = shop;
  if sh is null or sh.kind <> 'salon' then raise exception 'This shop is not a salon' using errcode = '22023'; end if;
  if new_plan not in ('basic', 'featured', 'premium') then raise exception 'Choose Basic, Featured or Premium' using errcode = '22023'; end if;
  select * into st from public.app_settings limit 1;
  if (case new_plan when 'basic' then st.salon_basic_cents when 'featured' then st.salon_featured_cents else st.salon_premium_cents end) is null then
    raise exception 'Set a price for % first', initcap(new_plan) using errcode = '22023';
  end if;
  if new_plan in ('featured', 'premium') then
    spots := case new_plan when 'featured' then st.salon_featured_spots else st.salon_premium_spots end;
    select count(*) into taken from public.shops s
     where s.id <> sh.id and s.kind = 'salon' and lower(btrim(s.city)) = lower(btrim(sh.city))
       and (s.plan_requested = new_plan or (s.plan = new_plan and s.plan_until > now()));
    if taken >= spots then raise exception '% is full in % (% salons)', initcap(new_plan), sh.city, spots using errcode = '22023'; end if;
  end if;
  update public.shops set plan_requested = case when plan = new_plan and plan_until > now() then null else new_plan end where id = shop;
end $$;
revoke all on function public.admin_set_salon_plan(uuid, text) from public, anon;
grant execute on function public.admin_set_salon_plan(uuid, text) to authenticated;

-- Admins can turn an existing shop into a salon, or back.
create or replace function public.admin_set_shop_kind(shop uuid, new_kind text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if new_kind not in ('shop', 'salon') then raise exception 'Choose shop or salon' using errcode = '22023'; end if;
  update public.shops set kind = new_kind, hours = coalesce(hours, case when new_kind = 'salon' then '{"0": null, "1": ["08:00", "17:00"], "2": ["08:00", "17:00"], "3": ["08:00", "17:00"], "4": ["08:00", "17:00"], "5": ["08:00", "17:00"], "6": ["08:00", "17:00"]}'::jsonb end) where id = shop;
end $$;
revoke all on function public.admin_set_shop_kind(uuid, text) from public, anon;
grant execute on function public.admin_set_shop_kind(uuid, text) to authenticated;

-- Owners no longer pick their own plan.
revoke execute on function public.choose_salon_plan(text) from authenticated;
