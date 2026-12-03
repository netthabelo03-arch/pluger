-- 035: sizes and options, and a minimum Studio prize.
--   * Products can have one list of choices: sizes for clothing and shoes
--     (required there), and a shade, size, scent or type for beauty products.
--     products.options = {"label": "Size", "values": ["S", "M", "L"]}.
--   * Buyers pick one when they add it to the bag; the order line keeps it
--     (order_lines.choice) so the seller sends the right one.
--   * Studio prize: at least R250 (app_settings.studio_prize_min_cents,
--     which admins can change), and admins can change an unpaid prize.

-- ---------------------------------------------------------------- options
alter table public.products add column if not exists options jsonb;
alter table public.products drop constraint if exists products_options_shape;
alter table public.products add constraint products_options_shape check (
  options is null or (
    jsonb_typeof(options) = 'object'
    and options->>'label' in ('Size', 'Shade', 'Scent', 'Type')
    and jsonb_typeof(options->'values') = 'array'
    and jsonb_array_length(options->'values') between 1 and 30
    and char_length(options::text) <= 1500
  )
);
grant insert (options) on public.products to authenticated;
grant update (options) on public.products to authenticated;

alter table public.order_lines add column if not exists choice text check (char_length(choice) <= 60); -- like "Size: M"

create or replace function public.place_order(items jsonb, delivery jsonb, pay_method text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  buyer uuid := auth.uid();
  new_order uuid;
  shop_row record;
  line record;
  shop_order uuid;
  items_total integer;
  commission integer;
  grand_total integer := 0;
  settings record;
  left_now integer;
begin
  if buyer is null then raise exception 'Log in to check out' using errcode = '42501'; end if;
  select * into settings from public.app_settings;
  if pay_method not in ('payfast', 'paystack', 'test')
     or (pay_method = 'test' and not settings.test_payments)
     or (pay_method = 'payfast' and not settings.payfast_on)
     or (pay_method = 'paystack' and not settings.paystack_on) then
    raise exception 'That way of paying is not switched on' using errcode = '22023';
  end if;
  if jsonb_typeof(items) <> 'array' or jsonb_array_length(items) = 0 then raise exception 'Your bag is empty' using errcode = '22023'; end if;

  insert into public.orders (buyer_id, buyer_email, method, total_cents, delivery)
  values (buyer, coalesce((select email from auth.users where id = buyer), ''), pay_method, 1, delivery)
  returning id into new_order;

  for shop_row in
    select p.shop_id, s.status as shop_status
    from jsonb_to_recordset(items) as i(product_id uuid, qty integer, choice text)
    join public.products p on p.id = i.product_id
    join public.shops s on s.id = p.shop_id
    group by p.shop_id, s.status
  loop
    if shop_row.shop_status <> 'approved' then raise exception 'A shop in your bag is not open' using errcode = '22023'; end if;
    insert into public.shop_orders (order_id, shop_id, items_cents, delivery_cents, commission_cents, seller_earns_cents)
    values (new_order, shop_row.shop_id, 0, 0, 0, 0) returning id into shop_order;
    items_total := 0;
    for line in
      select p.id, p.title, p.photos[1] as photo, p.price_cents, p.status, p.hidden, p.design_id, p.options,
             nullif(btrim(coalesce(i.choice, '')), '') as choice, least(greatest(i.qty, 1), 10) as qty
      from jsonb_to_recordset(items) as i(product_id uuid, qty integer, choice text)
      join public.products p on p.id = i.product_id
      where p.shop_id = shop_row.shop_id
      order by p.id
    loop
      if line.status <> 'approved' or line.hidden then raise exception '% is no longer available', line.title using errcode = '22023'; end if;
      if line.options is not null then
        if line.choice is null then raise exception 'Choose a % for %', lower(line.options->>'label'), line.title using errcode = '22023'; end if;
        if not (line.options->'values') ? line.choice then raise exception '% % is not available for %', line.options->>'label', line.choice, line.title using errcode = '22023'; end if;
      end if;
      select stock into left_now from public.products where id = line.id for update;
      if left_now < line.qty then raise exception 'Only % of % left', left_now, line.title using errcode = '22023'; end if;
      update public.products set stock = stock - line.qty where id = line.id;
      insert into public.order_lines (shop_order_id, product_id, title, photo, price_cents, qty, design_id, choice)
      values (shop_order, line.id, line.title, line.photo, line.price_cents, line.qty, line.design_id,
              case when line.options is null then null else (line.options->>'label') || ': ' || line.choice end);
      items_total := items_total + line.price_cents * line.qty;
    end loop;
    if public.shop_successful_orders(shop_row.shop_id) < 2
       and public.shop_sold_cents(shop_row.shop_id) + items_total > 500000 then
      raise exception 'One of the shops in your bag has reached its limit for new sellers. Remove its items to continue.' using errcode = '22023';
    end if;
    commission := round(items_total * 0.14);
    update public.shop_orders set items_cents = items_total, commission_cents = commission, seller_earns_cents = items_total - commission where id = shop_order;
    grand_total := grand_total + items_total;
  end loop;
  update public.orders set total_cents = grand_total where id = new_order;
  return new_order;
end;
$$;

-- ---------------------------------------------------------------- Studio prize minimum
alter table public.app_settings add column if not exists studio_prize_min_cents integer not null default 25000
  check (studio_prize_min_cents between 0 and 10000000);

create or replace function public.close_studio_round(for_month date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  m date := coalesce(for_month, (date_trunc('month', now() at time zone 'Africa/Johannesburg') - interval '1 month')::date);
  starts timestamptz := (m::timestamp) at time zone 'Africa/Johannesburg';
  ends timestamptz := ((m + interval '1 month')::timestamp) at time zone 'Africa/Johannesburg';
  win record;
  earned integer;
  floor_cents integer := coalesce((select studio_prize_min_cents from public.app_settings limit 1), 25000);
begin
  if exists (select 1 from public.studio_rounds where month = m) then return; end if;
  select d.id, d.designer_id, d.title, d.designer_name, count(v.user_id)::integer as votes into win
    from public.designs d join public.design_votes v on v.design_id = d.id
   where d.status = 'open' and not d.hidden
   group by d.id order by count(v.user_id) desc, d.created_at asc limit 1;
  select coalesce(sum(so.commission_cents), 0)::integer into earned
    from public.shop_orders so
   where so.status = 'delivered' and so.delivered_at >= starts and so.delivered_at < ends;
  insert into public.studio_rounds (month, design_id, designer_id, title, designer_name, votes, commission_cents, prize_cents)
  values (m, win.id, win.designer_id, coalesce(win.title, ''), coalesce(win.designer_name, ''), coalesce(win.votes, 0), earned,
          case when win.id is null then 0 else greatest(floor_cents, round(earned * 0.015)::integer) end);
  if win.id is not null then update public.designs set status = 'made' where id = win.id; end if;
  delete from public.design_votes;
end $$;
revoke all on function public.close_studio_round(date) from public, anon, authenticated;

create or replace function public.set_studio_prize_min(cents integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if cents is null or cents < 0 or cents > 10000000 then raise exception 'Enter an amount from R0 to R100 000' using errcode = '22023'; end if;
  update public.app_settings set studio_prize_min_cents = cents;
end $$;
revoke all on function public.set_studio_prize_min(integer) from public, anon;
grant execute on function public.set_studio_prize_min(integer) to authenticated;

create or replace function public.set_studio_prize(round_month date, cents integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if cents is null or cents < 0 or cents > 10000000 then raise exception 'Enter an amount from R0 to R100 000' using errcode = '22023'; end if;
  update public.studio_rounds set prize_cents = cents where month = round_month and paid_at is null and design_id is not null;
  if not found then raise exception 'That prize is already paid or has no winner' using errcode = '22023'; end if;
end $$;
revoke all on function public.set_studio_prize(date, integer) from public, anon;
grant execute on function public.set_studio_prize(date, integer) to authenticated;

create or replace function public.studio_prize_min()
returns integer language sql stable security definer set search_path = public as $$
  select studio_prize_min_cents from public.app_settings limit 1;
$$;
grant execute on function public.studio_prize_min() to anon, authenticated;
