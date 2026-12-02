-- No delivery fee (2 Dec 2026): each seller arranges delivery with the buyer
-- and charges for it outside Pluger. Orders no longer add R80 per shop, and
-- sellers earn items - 14%. Past orders keep the delivery they were placed with.
-- Run once after 009_admin_todos.sql. Safe to run again.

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
    from jsonb_to_recordset(items) as i(product_id uuid, qty integer)
    join public.products p on p.id = i.product_id
    join public.shops s on s.id = p.shop_id
    group by p.shop_id, s.status
  loop
    if shop_row.shop_status <> 'approved' then raise exception 'A shop in your bag is not open' using errcode = '22023'; end if;
    insert into public.shop_orders (order_id, shop_id, items_cents, delivery_cents, commission_cents, seller_earns_cents)
    values (new_order, shop_row.shop_id, 0, 0, 0, 0) returning id into shop_order;
    items_total := 0;
    for line in
      select p.id, p.title, p.photos[1] as photo, p.price_cents, p.stock, p.status, p.hidden, p.design_id, least(greatest(i.qty, 1), 10) as qty
      from jsonb_to_recordset(items) as i(product_id uuid, qty integer)
      join public.products p on p.id = i.product_id
      where p.shop_id = shop_row.shop_id
      for update of p
    loop
      if line.status <> 'approved' or line.hidden then raise exception '% is no longer available', line.title using errcode = '22023'; end if;
      if line.stock < line.qty then raise exception 'Only % of % left', line.stock, line.title using errcode = '22023'; end if;
      update public.products set stock = stock - line.qty where id = line.id;
      insert into public.order_lines (shop_order_id, product_id, title, photo, price_cents, qty, design_id)
      values (shop_order, line.id, line.title, line.photo, line.price_cents, line.qty, line.design_id);
      items_total := items_total + line.price_cents * line.qty;
    end loop;
    -- New sellers: up to R5 000 in sales until 2 successful orders.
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
revoke all on function public.place_order(jsonb, jsonb, text) from public, anon;
grant execute on function public.place_order(jsonb, jsonb, text) to authenticated;
