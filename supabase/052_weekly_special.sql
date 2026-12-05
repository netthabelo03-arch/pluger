-- Weekly specials.
-- A shop or salon owner takes a percentage off products or services for one week. The shop
-- page then opens with a poster. A special always ends on Sunday 23:59:59 South African time
-- and the prices go back by themselves.
--
--   * app_settings.specials_on: the whole feature. An admin switches it on ("Put weekly
--     specials online"). While it is off no special can be started and every price is normal.
--   * shop_specials: one row per shop (this week's, or next week's).
--   * save_shop_special / end_shop_special: for the shop's owner.
--   * place_order and book_salon charge the special price, so what the buyer sees is what
--     is recorded on the order or booking. Commission is worked out on the special price.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

alter table public.app_settings add column if not exists specials_on boolean not null default false;

create or replace function public.set_specials_on(turn_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.app_settings set specials_on = coalesce(turn_on, false) where id;
end;
$$;
revoke all on function public.set_specials_on(boolean) from public, anon;
grant execute on function public.set_specials_on(boolean) to authenticated;

create table if not exists public.shop_specials (
  shop_id uuid primary key references public.shops(id) on delete cascade,
  percent integer not null check (percent between 5 and 70),
  everything boolean not null default true,
  product_ids uuid[] not null default '{}',
  service_ids uuid[] not null default '{}',
  poster text,
  line_left text not null default '' check (char_length(line_left) <= 24),
  line_right text not null default '' check (char_length(line_right) <= 24),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  updated_at timestamptz not null default now()
);
alter table public.shop_specials enable row level security;
drop policy if exists "Anyone reads specials" on public.shop_specials;
create policy "Anyone reads specials" on public.shop_specials for select to anon, authenticated using (true);
revoke all on public.shop_specials from anon, authenticated;
grant select on public.shop_specials to anon, authenticated;

-- The price less the percent, to the nearest cent (the app works it out the same way).
create or replace function public.special_price(cents integer, pct integer)
returns integer language sql immutable set search_path = '' as $$
  select case when coalesce(pct, 0) = 0 then cents else round(cents * (100 - pct) / 100.0)::integer end;
$$;

create or replace function public.special_pct_product(product uuid, shop uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce((select sp.percent from public.shop_specials sp
    where sp.shop_id = shop and now() between sp.starts_at and sp.ends_at
      and (sp.everything or product = any(sp.product_ids))
      and (select specials_on from public.app_settings limit 1)), 0);
$$;

create or replace function public.special_pct_service(service uuid, shop uuid, price_type text)
returns integer language sql stable security definer set search_path = '' as $$
  select case when price_type = 'free' then 0 else coalesce((select sp.percent from public.shop_specials sp
    where sp.shop_id = shop and now() between sp.starts_at and sp.ends_at
      and (sp.everything or service = any(sp.service_ids))
      and (select specials_on from public.app_settings limit 1)), 0) end;
$$;
revoke all on function public.special_pct_product(uuid, uuid) from public, anon;
revoke all on function public.special_pct_service(uuid, uuid, text) from public, anon;
grant execute on function public.special_pct_product(uuid, uuid) to authenticated;
grant execute on function public.special_pct_service(uuid, uuid, text) to authenticated;

create or replace function public.save_shop_special(shop uuid, pct integer, every boolean, products uuid[], services uuid[],
  poster_path text, left_text text, right_text text, next_week boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  sh public.shops; monday timestamptz; s timestamptz; e timestamptz;
  l text := btrim(coalesce(left_text, '')); r text := btrim(coalesce(right_text, ''));
  ps uuid[]; ss uuid[];
begin
  if not public.owns_shop(shop) then raise exception 'This is not your shop' using errcode = '42501'; end if;
  if not (select specials_on from public.app_settings limit 1) then raise exception 'Weekly specials are not open yet' using errcode = '22023'; end if;
  select * into sh from public.shops where id = shop;
  if sh.status <> 'approved' then raise exception 'Your shop must be approved first' using errcode = '22023'; end if;
  if pct is null or pct < 5 or pct > 70 then raise exception 'Enter a whole number from 5 to 70' using errcode = '22023'; end if;
  if char_length(l) > 24 or char_length(r) > 24 then raise exception 'Keep each line on the poster to 24 letters' using errcode = '22023'; end if;
  -- Only this shop's own products and services count.
  select coalesce(array_agg(p.id), '{}') into ps from public.products p where p.shop_id = shop and p.id = any(coalesce(products, '{}'));
  select coalesce(array_agg(v.id), '{}') into ss from public.salon_services v where v.shop_id = shop and v.id = any(coalesce(services, '{}'));
  if not coalesce(every, true) and cardinality(ps) + cardinality(ss) = 0 then
    raise exception 'Tick at least one, or choose Everything' using errcode = '22023';
  end if;
  if poster_path is not null and poster_path not like shop::text || '/%' then raise exception 'Upload the poster photo again' using errcode = '22023'; end if;
  monday := date_trunc('week', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  if coalesce(next_week, false) then s := monday + interval '7 days'; e := monday + interval '14 days' - interval '1 second';
  else s := now(); e := monday + interval '7 days' - interval '1 second'; end if;
  insert into public.shop_specials (shop_id, percent, everything, product_ids, service_ids, poster, line_left, line_right, starts_at, ends_at, updated_at)
  values (shop, pct, coalesce(every, true), case when coalesce(every, true) then '{}' else ps end, case when coalesce(every, true) then '{}' else ss end,
    nullif(btrim(coalesce(poster_path, '')), ''), l, r, s, e, now())
  on conflict (shop_id) do update set percent = excluded.percent, everything = excluded.everything, product_ids = excluded.product_ids,
    service_ids = excluded.service_ids, poster = excluded.poster, line_left = excluded.line_left, line_right = excluded.line_right,
    starts_at = excluded.starts_at, ends_at = excluded.ends_at, updated_at = now();
end;
$$;
revoke all on function public.save_shop_special(uuid, integer, boolean, uuid[], uuid[], text, text, text, boolean) from public, anon;
grant execute on function public.save_shop_special(uuid, integer, boolean, uuid[], uuid[], text, text, text, boolean) to authenticated;

create or replace function public.end_shop_special(shop uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not (public.owns_shop(shop) or public.is_admin()) then raise exception 'This is not your shop' using errcode = '42501'; end if;
  delete from public.shop_specials where shop_id = shop;
end;
$$;
revoke all on function public.end_shop_special(uuid) from public, anon;
grant execute on function public.end_shop_special(uuid) to authenticated;

-- ---------------------------------------------------------------- place_order
-- As in 037, but each line is charged at the special price when one is running.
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
  opts_now jsonb;
  in_size integer;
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
      select p.id, p.title, p.photos[1] as photo, public.special_price(p.price_cents, public.special_pct_product(p.id, p.shop_id)) as price_cents, p.status, p.hidden, p.design_id, p.options,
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
      select stock, options into left_now, opts_now from public.products where id = line.id for update;
      if left_now < line.qty then raise exception 'Only % of % left', left_now, line.title using errcode = '22023'; end if;
      if opts_now->'stock' is not null and line.choice is not null then
        in_size := coalesce((opts_now->'stock'->>line.choice)::integer, 0);
        if in_size < line.qty then
          raise exception 'Only % of % left in % %', in_size, line.title, lower(opts_now->>'label'), line.choice using errcode = '22023';
        end if;
        update public.products set options = public.options_add_stock(options, line.choice, -line.qty), stock = stock - line.qty where id = line.id;
      else
        update public.products set stock = stock - line.qty where id = line.id;
      end if;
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


-- ---------------------------------------------------------------- book_salon
-- As in 051, but the service is charged at the special price when one is running.
create or replace function public.book_salon(service uuid, starts timestamptz, stylist uuid, client_name text, note text default '',
  option text default null, addons text[] default null, private boolean default false, place text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); sv public.salon_services; sh public.shops; h jsonb; local_start timestamp; e timestamptz; pick record; q record;
  missed integer; last_missed timestamptz; new_id uuid; who text := btrim(coalesce(client_name, '')); where_text text := btrim(coalesce(place, ''));
begin
  if me is null then raise exception 'Log in to book' using errcode = '42501'; end if;
  if char_length(who) < 2 or char_length(who) > 40 then raise exception 'Enter your name (2 to 40 letters)' using errcode = '22023'; end if;
  if char_length(coalesce(note, '')) > 140 then raise exception 'Keep the note under 140 characters' using errcode = '22023'; end if;
  select * into sv from public.salon_services where id = service and not hidden;
  if sv is null then raise exception 'This service is no longer offered' using errcode = '22023'; end if;
  if not sv.bookable then raise exception 'This service can''t be booked online. Call the salon' using errcode = '22023'; end if;
  select * into sh from public.shops where id = sv.shop_id;
  if not public.salon_open_for_bookings(sh) then raise exception 'This salon is not taking bookings on Pluger right now' using errcode = '22023'; end if;
  if sh.owner_id = me then raise exception 'You can''t book your own salon. Use "Block a time" instead' using errcode = '22023'; end if;
  if private then
    if not sh.private_on then raise exception 'This salon doesn''t do private sessions' using errcode = '22023'; end if;
    if sh.private_where = 'client' and (char_length(where_text) < 5 or char_length(where_text) > 160) then
      raise exception 'Enter the address for your private session' using errcode = '22023';
    end if;
    if sh.private_where <> 'client' then where_text := ''; end if;
    if starts < now() + make_interval(days => sh.private_notice_days) then
      raise exception 'Private sessions need % days'' notice', sh.private_notice_days using errcode = '22023';
    end if;
  else
    if not sh.serve_salon then raise exception 'This salon only does private sessions' using errcode = '22023'; end if;
    where_text := '';
  end if;
  select * into q from public.salon_quote(sv, option, addons);
  if starts < now() + interval '1 hour' then raise exception 'Choose a time at least 1 hour from now' using errcode = '22023'; end if;
  if starts > now() + interval '15 days' then raise exception 'You can book up to 14 days ahead' using errcode = '22023'; end if;
  local_start := starts at time zone 'Africa/Johannesburg';
  if extract(minute from local_start)::integer not in (0, 30) or extract(second from local_start) <> 0 then raise exception 'Choose one of the times shown' using errcode = '22023'; end if;
  h := public.salon_hours(sh) -> extract(dow from local_start)::text;
  e := starts + make_interval(mins => q.minutes);
  if h is null or jsonb_typeof(h) = 'null'
     or local_start::time < (h->>0)::time
     or (e at time zone 'Africa/Johannesburg') > (local_start::date + (h->>1)::time) then
    raise exception 'The salon is closed then. Choose one of the times shown' using errcode = '22023';
  end if;
  select count(*), max(starts_at) into missed, last_missed from public.salon_bookings
   where shop_id = sh.id and client_id = me and status = 'no_show' and starts_at > now() - interval '90 days';
  -- The salon decides how long the block lasts (0 = this salon never blocks).
  if sh.no_show_block_days > 0 and missed >= 4 and last_missed > now() - make_interval(days => sh.no_show_block_days) then
    raise exception 'You missed 4 bookings at this salon without cancelling, so you can book here again from %', to_char((last_missed + make_interval(days => sh.no_show_block_days)) at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and status in ('booked', 'requested') and starts_at > now()) >= 10 then
    raise exception 'You have 10 bookings coming up. Wait for one to pass first' using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and shop_id = sh.id and status in ('booked', 'requested') and starts_at > now()) >= 3 then
    raise exception 'You have 3 bookings coming up at this salon already' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(sh.id::text));
  select * into pick from public.salon_pick_stylist(sh.id, stylist, starts, e + make_interval(mins => sv.after_minutes), sv.stylist_ids);
  if not pick.ok then raise exception 'Someone just booked that time. Choose another' using errcode = '22023'; end if;
  insert into public.salon_bookings (shop_id, service_id, stylist_id, client_id, client_name, service_name, stylist_name, minutes, price_cents,
    starts_at, ends_at, busy_until, note, status, option_name, addon_names, kind, place, fee_cents)
  values (sh.id, sv.id, pick.stylist, me, who, sv.name, coalesce((select name from public.salon_stylists where id = pick.stylist), ''), q.minutes,
    public.special_price(q.price_cents, public.special_pct_service(sv.id, sv.shop_id, sv.price_type)) + case when private then sh.private_fee_cents else 0 end,
    starts, e, e + make_interval(mins => sv.after_minutes), btrim(coalesce(note, '')),
    case when private then 'requested' else 'booked' end, q.option_name, q.addon_names,
    case when private then 'private' else 'salon' end, where_text, case when private then sh.private_fee_cents else 0 end)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.book_salon(uuid, timestamptz, uuid, text, text, text, text[], boolean, text) from public, anon;
grant execute on function public.book_salon(uuid, timestamptz, uuid, text, text, text, text[], boolean, text) to authenticated;
