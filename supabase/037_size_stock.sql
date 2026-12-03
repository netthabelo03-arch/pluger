-- 037: how many the seller has in each size (or shade, scent, type).
--   * products.options.stock = {"S": 3, "M": 0, "L": 9}, one count per choice.
--     The product's stock is always the total of these (kept by a trigger),
--     so "sold out", Home and Search keep working as before.
--   * place_order checks the count for the size the buyer picked and takes
--     from it; cancelled unpaid orders and refunds put it back in that size.
--   * Products from before this keep one shared count until the seller edits
--     them (options without "stock").
-- Run once after 036_photo_sides.sql. Safe to run again.

-- Room for the counts next to the names.
alter table public.products drop constraint if exists products_options_shape;
alter table public.products add constraint products_options_shape check (
  options is null or (
    jsonb_typeof(options) = 'object'
    and options->>'label' in ('Size', 'Shade', 'Scent', 'Type')
    and jsonb_typeof(options->'values') = 'array'
    and jsonb_array_length(options->'values') between 1 and 30
    and (options->'stock' is null or jsonb_typeof(options->'stock') = 'object')
    and char_length(options::text) <= 3000
  )
);

-- Keeps the counts clean (one whole number 0–9999 for every choice, nothing
-- else) and sets stock to their total.
create or replace function public.products_options_stock()
returns trigger language plpgsql set search_path = '' as $$
declare
  v text;
  n jsonb;
  clean jsonb := '{}'::jsonb;
  total integer := 0;
begin
  if new.options is null or new.options->'stock' is null then return new; end if;
  for v in select jsonb_array_elements_text(new.options->'values') loop
    n := new.options->'stock'->v;
    if n is null or jsonb_typeof(n) <> 'number' then n := '"bad"'::jsonb; end if;
    if jsonb_typeof(n) <> 'number' or (n::text)::numeric <> floor((n::text)::numeric)
       or (n::text)::numeric < 0 or (n::text)::numeric > 9999 then
      raise exception 'Enter how many you have in % %, as a whole number (0 if none)', lower(new.options->>'label'), v using errcode = '22023';
    end if;
    clean := clean || jsonb_build_object(v, (n::text)::integer);
    total := total + (n::text)::integer;
  end loop;
  new.options := jsonb_set(new.options, '{stock}', clean);
  new.stock := total;
  return new;
end;
$$;
revoke all on function public.products_options_stock() from public, anon, authenticated;

-- Runs before products_review and products_sold_out_at (triggers run in name order).
drop trigger if exists products_options_stock on public.products;
create trigger products_options_stock before insert or update of options, stock on public.products
  for each row execute function public.products_options_stock();

-- Adds (or with a negative number takes) qty in one choice. "Size: M" or "M" both work.
create or replace function public.options_add_stock(opts jsonb, line_choice text, qty integer)
returns jsonb language sql immutable set search_path = '' as $$
  select case
    when opts is null or opts->'stock' is null or line_choice is null then opts
    else (
      with c as (select case when position(': ' in line_choice) > 0 then substr(line_choice, position(': ' in line_choice) + 2) else line_choice end as v)
      select case when opts->'stock' ? c.v
        then jsonb_set(opts, array['stock', c.v], to_jsonb(greatest(0, (opts->'stock'->>c.v)::integer + qty)))
        else opts end
      from c
    )
  end;
$$;
revoke all on function public.options_add_stock(jsonb, text, integer) from public, anon, authenticated;

-- ---------------------------------------------------------------- place_order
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

-- ---------------------------------------------------------------- giving stock back
-- One line at a time, so two sizes of the same product both come back.
create or replace function public.restock_shop_order(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare ol record;
begin
  for ol in select product_id, choice, qty from public.order_lines where shop_order_id = shop_order loop
    update public.products
       set options = public.options_add_stock(options, ol.choice, ol.qty), stock = stock + ol.qty
     where id = ol.product_id;
  end loop;
end;
$$;
revoke all on function public.restock_shop_order(uuid) from public, anon, authenticated;

-- Unpaid orders give their stock back after 30 minutes.
create or replace function public.cancel_stale_orders()
returns integer language plpgsql security definer set search_path = '' as $$
declare stale record; so record; n integer := 0;
begin
  for stale in select id from public.orders where status = 'awaiting_payment' and created_at < now() - interval '30 minutes' for update loop
    for so in select id from public.shop_orders where order_id = stale.id loop
      perform public.restock_shop_order(so.id);
    end loop;
    update public.shop_orders set status = 'cancelled' where order_id = stale.id;
    update public.orders set status = 'cancelled' where id = stale.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.cancel_stale_orders() from public, anon, authenticated;
grant execute on function public.cancel_stale_orders() to service_role;

-- Records the refund and puts the stock back. The money itself is returned
-- to the buyer from the PayFast or Paystack dashboard.
create or replace function public.refund_shop_order(shop_order uuid, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare so record; sale record;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if char_length(coalesce(note, '')) < 5 then raise exception 'Say why' using errcode = '22023'; end if;
  select * into so from public.shop_orders where id = shop_order for update;
  if so.status not in ('paid', 'shipped', 'delivered') then raise exception 'This order is %', so.status using errcode = '22023'; end if;
  for sale in select * from public.ledger where shop_order_id = shop_order and kind in ('sale', 'royalty') and not cancelled loop
    if sale.released then
      insert into public.ledger (shop_id, designer_id, shop_order_id, kind, amount) values (sale.shop_id, sale.designer_id, shop_order, 'refund', sale.amount);
    else
      update public.ledger set cancelled = true where id = sale.id;
    end if;
  end loop;
  perform public.restock_shop_order(shop_order);
  update public.shop_orders set status = 'refunded', refunded_at = now(), refund_note = note where id = shop_order;
end;
$$;
revoke all on function public.refund_shop_order(uuid, text) from public, anon;
grant execute on function public.refund_shop_order(uuid, text) to authenticated;
