-- Shops can advertise too: a "boost".
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- Salons already pay monthly for a Basic, Featured or Premium advert. A shop that sells
-- products is listed for free (Pluger keeps 14% of sales), and can now pay for a boost:
-- Featured or Premium, at the same monthly prices. As for salons, an admin chooses the
-- boost and marks it paid; the boost shows for a month from then.
-- Spots per city are counted for salons and for shops separately.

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
  if (case new_plan when 'basic' then st.salon_basic_cents when 'featured' then st.salon_featured_cents else st.salon_premium_cents end) is null then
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

-- "Pay (test)" while test payments are on: for the owner's salon plan or shop boost.
create or replace function public.pay_salon_plan_test()
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare sh record;
begin
  if not (select test_payments from public.app_settings limit 1) then raise exception 'Test payments are off' using errcode = '22023'; end if;
  select * into sh from public.shops where owner_id = auth.uid();
  if sh is null then raise exception 'Open a shop first' using errcode = '22023'; end if;
  if sh.plan_requested is null and sh.plan is null then raise exception 'Pluger has not chosen a plan for you yet' using errcode = '22023'; end if;
  return public.salon_plan_paid(sh.id, 'test');
end $$;
revoke all on function public.pay_salon_plan_test() from public, anon;
grant execute on function public.pay_salon_plan_test() to authenticated;

-- Premium: one offer a week, on the page and in the Home banner. Salons and boosted shops.
create or replace function public.set_salon_offer(offer text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; t text := btrim(coalesce(offer, ''));
begin
  select * into sh from public.shops where owner_id = auth.uid();
  if sh is null then raise exception 'Open a shop first' using errcode = '22023'; end if;
  if t = '' then update public.shops set offer_text = '' where id = sh.id; return; end if;
  if not (sh.plan = 'premium' and sh.plan_until > now()) then raise exception 'Offers come with Premium' using errcode = '22023'; end if;
  if char_length(t) > 140 then raise exception 'Keep the offer under 140 characters' using errcode = '22023'; end if;
  if sh.offer_at is not null and sh.offer_at > now() - interval '7 days' then
    raise exception 'One offer a week: you can post a new one from %', to_char((sh.offer_at + interval '7 days') at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
  end if;
  update public.shops set offer_text = t, offer_at = now() where id = sh.id;
end $$;
revoke all on function public.set_salon_offer(text) from public, anon;
grant execute on function public.set_salon_offer(text) to authenticated;

-- Finance: tell salon advert fees and shop boosts apart.
create or replace function public.admin_finance_rows()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'method', o.method, 'total_cents', o.total_cents, 'paid_at', o.paid_at))
      from public.orders o where o.status = 'paid'), '[]'::jsonb),
    'parts', coalesce((select jsonb_agg(jsonb_build_object('id', so.id, 'order_id', so.order_id, 'shop', s.name, 'status', so.status, 'method', o.method,
        'items_cents', so.items_cents, 'commission_cents', so.commission_cents, 'seller_earns_cents', so.seller_earns_cents,
        'delivered_at', so.delivered_at, 'refunded_at', so.refunded_at))
      from public.shop_orders so join public.orders o on o.id = so.order_id join public.shops s on s.id = so.shop_id
      where so.status in ('paid', 'shipped', 'delivered', 'refunded')), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'shop', s.name, 'kind', s.kind, 'plan', p.plan, 'amount_cents', p.amount_cents, 'method', p.method, 'created_at', p.created_at))
      from public.salon_plan_payments p join public.shops s on s.id = p.shop_id), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('month', r.month, 'title', r.title, 'prize_cents', r.prize_cents, 'closed_at', r.closed_at))
      from public.studio_rounds r where r.prize_cents > 0), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'status', p.status, 'paid_at', p.paid_at))
      from public.payouts p where p.shop_id is not null and p.status = 'paid'), '[]'::jsonb),
    'costs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'kind', c.kind, 'amount_cents', c.amount_cents, 'paid_on', c.paid_on) order by c.paid_on desc, c.created_at desc)
      from public.finance_costs c), '[]'::jsonb),
    'rates', (select jsonb_build_object('payfast', jsonb_build_object('bp', a.payfast_fee_bp, 'fixed', a.payfast_fee_fixed_cents),
        'paystack', jsonb_build_object('bp', a.paystack_fee_bp, 'fixed', a.paystack_fee_fixed_cents)) from public.app_settings a limit 1)
  );
end;
$$;
revoke all on function public.admin_finance_rows() from public, anon;
grant execute on function public.admin_finance_rows() to authenticated;
