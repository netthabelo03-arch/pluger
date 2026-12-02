-- Sprint 3: orders, payments, wallets, payouts and refunds.
-- Run after 004_community.sql: SQL Editor, paste, Run. Safe to run again.
--
-- Money rules (see src/market/orders.js): per shop order the seller earns
-- items - 14% (no delivery fee since 2 Dec 2026: sellers arrange delivery outside Pluger); a Studio designer earns 5% of their design's
-- sales out of Hamba's 14%. Earnings are pending until delivery; a new
-- seller's money is released after their first 2 successful orders.

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------- Settings

create table if not exists public.app_settings (
  id boolean primary key default true check (id),
  -- While true, "Pay (test)" marks an order paid without real money, so the
  -- whole flow can be tried before PayFast or Paystack keys exist.
  -- TURN OFF BEFORE LAUNCH:  update public.app_settings set test_payments = false;
  test_payments boolean not null default true,
  payfast_on boolean not null default false,
  paystack_on boolean not null default false
);
insert into public.app_settings (id) values (true) on conflict (id) do nothing;
alter table public.app_settings enable row level security;
drop policy if exists "Anyone reads settings" on public.app_settings;
create policy "Anyone reads settings" on public.app_settings for select to anon, authenticated using (true);
revoke all on public.app_settings from anon, authenticated;
grant select on public.app_settings to anon, authenticated;

-- The name on the seller's ID, typed by the admin at approval. Payouts only
-- go to a bank account in this name.
alter table public.shop_checks add column if not exists id_name text not null default '';
grant update (id_name) on public.shop_checks to authenticated;

-- A product made from a winning Studio design pays that designer a royalty.
alter table public.products add column if not exists design_id uuid references public.designs (id);

-- ---------------------------------------------------------------- Orders

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  buyer_id uuid not null references auth.users (id),
  buyer_email text not null default '',
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'paid', 'cancelled')),
  method text not null check (method in ('payfast', 'paystack', 'test')),
  total_cents integer not null check (total_cents > 0),
  delivery jsonb not null,
  provider_ref text,
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
create table if not exists public.shop_orders (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete cascade,
  shop_id uuid not null references public.shops (id),
  status text not null default 'awaiting_payment' check (status in ('awaiting_payment', 'paid', 'shipped', 'delivered', 'cancelled', 'refunded')),
  items_cents integer not null,
  delivery_cents integer not null,
  commission_cents integer not null,
  seller_earns_cents integer not null,
  courier text,
  tracking text,
  shipped_at timestamptz,
  delivered_at timestamptz,
  refunded_at timestamptz,
  refund_note text not null default ''
);
create index if not exists shop_orders_shop on public.shop_orders (shop_id, status);
create table if not exists public.order_lines (
  id uuid primary key default gen_random_uuid(),
  shop_order_id uuid not null references public.shop_orders (id) on delete cascade,
  product_id uuid not null references public.products (id),
  title text not null,
  photo text,
  price_cents integer not null,
  qty integer not null check (qty between 1 and 10),
  design_id uuid
);
alter table public.orders enable row level security;
alter table public.shop_orders enable row level security;
alter table public.order_lines enable row level security;

-- Buyers see their orders; shops see the orders they must send (with the
-- delivery address); admins see everything. All changes go through functions.
-- The two helpers below read past the row rules, so the orders and
-- shop_orders rules do not check each other in a loop.
create or replace function public.order_buyer(the_order uuid)
returns uuid language sql stable security definer set search_path = '' as $$
  select buyer_id from public.orders where id = the_order;
$$;
create or replace function public.order_has_my_shop(the_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shop_orders so join public.shops s on s.id = so.shop_id
                 where so.order_id = the_order and so.status <> 'awaiting_payment' and s.owner_id = auth.uid());
$$;
revoke all on function public.order_buyer(uuid), public.order_has_my_shop(uuid) from public, anon;
grant execute on function public.order_buyer(uuid), public.order_has_my_shop(uuid) to authenticated;

drop policy if exists "Buyers see their orders" on public.orders;
create policy "Buyers see their orders" on public.orders for select to authenticated
  using ((select auth.uid()) = buyer_id or (select public.is_admin()) or public.order_has_my_shop(id));
drop policy if exists "Buyers and shops see shop orders" on public.shop_orders;
create policy "Buyers and shops see shop orders" on public.shop_orders for select to authenticated
  using ((select public.owns_shop(shop_id)) or (select public.is_admin()) or public.order_buyer(order_id) = (select auth.uid()));
drop policy if exists "Buyers and shops see order lines" on public.order_lines;
create policy "Buyers and shops see order lines" on public.order_lines for select to authenticated
  using (exists (select 1 from public.shop_orders so where so.id = shop_order_id));
revoke all on public.orders, public.shop_orders, public.order_lines from anon, authenticated;
grant select on public.orders, public.shop_orders, public.order_lines to authenticated;

-- ---------------------------------------------------------------- Ledger (wallets)

create table if not exists public.ledger (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops (id),
  designer_id uuid references auth.users (id),
  shop_order_id uuid references public.shop_orders (id),
  payout_id uuid,
  kind text not null check (kind in ('sale', 'royalty', 'refund', 'payout', 'payout_failed')),
  amount integer not null check (amount >= 0),
  released boolean not null default false,
  cancelled boolean not null default false,
  created_at timestamptz not null default now(),
  check (shop_id is not null or designer_id is not null)
);
create index if not exists ledger_shop on public.ledger (shop_id);
alter table public.ledger enable row level security;
drop policy if exists "Sellers and designers see their own entries" on public.ledger;
create policy "Sellers and designers see their own entries" on public.ledger for select to authenticated
  using ((select public.owns_shop(shop_id)) or designer_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.ledger from anon, authenticated;
grant select on public.ledger to authenticated;

-- ---------------------------------------------------------------- Bank accounts and payouts

-- The account number is encrypted with a key kept in Supabase Vault; only
-- the last 4 digits are readable. Created once:
do $$
begin
  if not exists (select 1 from vault.secrets where name = 'payout_key') then
    perform vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'payout_key', 'Encrypts seller bank account numbers');
  end if;
end;
$$;

create table if not exists public.bank_accounts (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  bank_code text not null,
  account_enc bytea not null,
  last4 text not null,
  holder text not null,
  name_matches boolean not null default false,
  paystack_recipient text,
  updated_at timestamptz not null default now()
);
alter table public.bank_accounts enable row level security;
drop policy if exists "Sellers see their bank account (last 4 only)" on public.bank_accounts;
create policy "Sellers see their bank account (last 4 only)" on public.bank_accounts for select to authenticated
  using ((select public.owns_shop(shop_id)) or (select public.is_admin()));
revoke all on public.bank_accounts from anon, authenticated;
grant select (shop_id, bank_code, last4, holder, name_matches, updated_at) on public.bank_accounts to authenticated;

create table if not exists public.payouts (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid references public.shops (id),
  designer_id uuid references auth.users (id),
  amount integer not null check (amount > 0),
  status text not null default 'requested' check (status in ('requested', 'sending', 'paid', 'failed')),
  reference text,
  note text not null default '',
  created_at timestamptz not null default now(),
  paid_at timestamptz
);
alter table public.payouts enable row level security;
drop policy if exists "Sellers see their payouts" on public.payouts;
create policy "Sellers see their payouts" on public.payouts for select to authenticated
  using ((select public.owns_shop(shop_id)) or designer_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.payouts from anon, authenticated;
grant select on public.payouts to authenticated;

-- ---------------------------------------------------------------- Helpers

create or replace function public.shop_successful_orders(shop uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.shop_orders where shop_id = shop and status = 'delivered';
$$;

create or replace function public.shop_sold_cents(shop uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(items_cents), 0)::integer from public.shop_orders where shop_id = shop and status in ('paid', 'shipped', 'delivered');
$$;

-- ---------------------------------------------------------------- Placing an order

-- Prices, stock and limits are checked here, never trusted from the browser.
-- Stock is held while the buyer pays; unpaid orders are cancelled after 30 minutes.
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

-- Marking an order paid: only the payment functions (service role) may call
-- this, after checking the payment with PayFast or Paystack.
create or replace function public.mark_order_paid(paid_order uuid, reference text, amount_cents integer)
returns void language plpgsql security definer set search_path = '' as $$
declare o record; so record; l record;
begin
  select * into o from public.orders where id = paid_order for update;
  if o is null then raise exception 'No such order'; end if;
  if o.status = 'paid' then return; end if;            -- webhooks may arrive twice
  if o.status <> 'awaiting_payment' then raise exception 'Order is %', o.status; end if;
  if amount_cents <> o.total_cents then raise exception 'Paid % but the order is %', amount_cents, o.total_cents; end if;
  update public.orders set status = 'paid', paid_at = now(), provider_ref = reference where id = paid_order;
  for so in select * from public.shop_orders where order_id = paid_order loop
    update public.shop_orders set status = 'paid' where id = so.id;
    insert into public.ledger (shop_id, shop_order_id, kind, amount) values (so.shop_id, so.id, 'sale', so.seller_earns_cents);
    for l in select ol.design_id, sum(ol.price_cents * ol.qty) as sales from public.order_lines ol where ol.shop_order_id = so.id and ol.design_id is not null group by ol.design_id loop
      insert into public.ledger (designer_id, shop_order_id, kind, amount)
      select d.designer_id, so.id, 'royalty', round(l.sales * 0.05) from public.designs d where d.id = l.design_id;
    end loop;
  end loop;
end;
$$;
revoke all on function public.mark_order_paid(uuid, text, integer) from public, anon, authenticated;
grant execute on function public.mark_order_paid(uuid, text, integer) to service_role;

-- "Pay (test)": only while test payments are on, and only for your own order.
create or replace function public.pay_order_test(test_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare o record;
begin
  if not (select test_payments from public.app_settings) then raise exception 'Test payments are switched off' using errcode = '42501'; end if;
  select * into o from public.orders where id = test_order;
  if o is null or o.buyer_id <> auth.uid() or o.method <> 'test' then raise exception 'Not your order' using errcode = '42501'; end if;
  perform public.mark_order_paid(test_order, 'TEST-' || left(test_order::text, 8), o.total_cents);
end;
$$;
revoke all on function public.pay_order_test(uuid) from public, anon;
grant execute on function public.pay_order_test(uuid) to authenticated;

-- Unpaid orders give their stock back after 30 minutes.
create or replace function public.cancel_stale_orders()
returns integer language plpgsql security definer set search_path = '' as $$
declare stale record; n integer := 0;
begin
  for stale in select id from public.orders where status = 'awaiting_payment' and created_at < now() - interval '30 minutes' for update loop
    update public.products p set stock = p.stock + ol.qty
      from public.order_lines ol join public.shop_orders so on so.id = ol.shop_order_id
      where so.order_id = stale.id and p.id = ol.product_id;
    update public.shop_orders set status = 'cancelled' where order_id = stale.id;
    update public.orders set status = 'cancelled' where id = stale.id;
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.cancel_stale_orders() from public, anon, authenticated;
grant execute on function public.cancel_stale_orders() to service_role;

-- ---------------------------------------------------------------- Shipping and delivery

create or replace function public.ship_shop_order(shop_order uuid, courier_name text, tracking_number text)
returns void language plpgsql security definer set search_path = '' as $$
declare so record;
begin
  select * into so from public.shop_orders where id = shop_order for update;
  if so is null or not public.owns_shop(so.shop_id) then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status <> 'paid' then raise exception 'This order is %', so.status using errcode = '22023'; end if;
  if tracking_number !~ '^[A-Z0-9-]{6,40}$' or char_length(coalesce(courier_name, '')) < 2 then
    raise exception 'A tracked courier and tracking number are needed' using errcode = '22023';
  end if;
  update public.shop_orders set status = 'shipped', courier = courier_name, tracking = tracking_number, shipped_at = now() where id = shop_order;
end;
$$;
revoke all on function public.ship_shop_order(uuid, text, text) from public, anon;
grant execute on function public.ship_shop_order(uuid, text, text) to authenticated;

create or replace function public.release_shop_order(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.shop_orders set status = 'delivered', delivered_at = now() where id = shop_order and status = 'shipped';
  update public.ledger set released = true where shop_order_id = shop_order and kind in ('sale', 'royalty') and not cancelled;
end;
$$;
revoke all on function public.release_shop_order(uuid) from public, anon, authenticated;

create or replace function public.confirm_delivery(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare so record;
begin
  select so2.*, o.buyer_id into so from public.shop_orders so2 join public.orders o on o.id = so2.order_id where so2.id = shop_order;
  if so is null or so.buyer_id <> auth.uid() then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status <> 'shipped' then raise exception 'This order is %', so.status using errcode = '22023'; end if;
  perform public.release_shop_order(shop_order);
end;
$$;
revoke all on function public.confirm_delivery(uuid) from public, anon;
grant execute on function public.confirm_delivery(uuid) to authenticated;

-- Run daily (Database, Cron): shipped orders not confirmed in 14 days count as delivered.
create or replace function public.auto_confirm_deliveries()
returns integer language plpgsql security definer set search_path = '' as $$
declare so record; n integer := 0;
begin
  for so in select id from public.shop_orders where status = 'shipped' and shipped_at < now() - interval '14 days' loop
    perform public.release_shop_order(so.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.auto_confirm_deliveries() from public, anon, authenticated;
grant execute on function public.auto_confirm_deliveries() to service_role;

-- ---------------------------------------------------------------- Refunds (admin)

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
  update public.products p set stock = p.stock + ol.qty from public.order_lines ol where ol.shop_order_id = shop_order and p.id = ol.product_id;
  update public.shop_orders set status = 'refunded', refunded_at = now(), refund_note = note where id = shop_order;
end;
$$;
revoke all on function public.refund_shop_order(uuid, text) from public, anon;
grant execute on function public.refund_shop_order(uuid, text) to authenticated;

-- ---------------------------------------------------------------- Bank details and payouts

create or replace function public.save_bank_account(bank text, account_number text, account_holder text)
returns void language plpgsql security definer set search_path = '' as $$
declare shop uuid; key text;
begin
  select id into shop from public.shops where owner_id = auth.uid();
  if shop is null then raise exception 'Open a shop first' using errcode = '42501'; end if;
  if account_number !~ '^[0-9]{6,16}$' then raise exception 'Account number must be digits' using errcode = '22023'; end if;
  select decrypted_secret into key from vault.decrypted_secrets where name = 'payout_key';
  insert into public.bank_accounts (shop_id, bank_code, account_enc, last4, holder, name_matches, paystack_recipient, updated_at)
  values (shop, bank, extensions.pgp_sym_encrypt(account_number, key), right(account_number, 4), account_holder, false, null, now())
  on conflict (shop_id) do update set bank_code = excluded.bank_code, account_enc = excluded.account_enc, last4 = excluded.last4,
    holder = excluded.holder, name_matches = false, paystack_recipient = null, updated_at = now();
end;
$$;
revoke all on function public.save_bank_account(text, text, text) from public, anon;
grant execute on function public.save_bank_account(text, text, text) to authenticated;

-- For the payout function (service role) and admins doing a manual payout.
create or replace function public.bank_account_number(shop uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare key text; enc bytea;
begin
  if not (public.is_admin() or current_setting('request.jwt.claim.role', true) = 'service_role' or auth.role() = 'service_role') then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select decrypted_secret into key from vault.decrypted_secrets where name = 'payout_key';
  select account_enc into enc from public.bank_accounts where shop_id = shop;
  return extensions.pgp_sym_decrypt(enc, key);
end;
$$;
revoke all on function public.bank_account_number(uuid) from public, anon;
grant execute on function public.bank_account_number(uuid) to authenticated, service_role;

-- The bank's name for the account (from Paystack) is compared with the name
-- on the ID; only matching accounts can be paid.
create or replace function public.set_bank_name_check(shop uuid, matches boolean, recipient text)
returns void language sql security definer set search_path = '' as $$
  update public.bank_accounts set name_matches = matches, paystack_recipient = recipient where shop_id = shop;
$$;
revoke all on function public.set_bank_name_check(uuid, boolean, text) from public, anon, authenticated;
grant execute on function public.set_bank_name_check(uuid, boolean, text) to service_role;

create or replace function public.request_payout()
returns uuid language plpgsql security definer set search_path = '' as $$
declare shop uuid; earned integer; paid integer; available integer; payout uuid;
begin
  select id into shop from public.shops where owner_id = auth.uid() and status = 'approved';
  if shop is null then raise exception 'No live shop' using errcode = '42501'; end if;
  if public.shop_successful_orders(shop) < 2 then raise exception 'Your money is released after your first 2 successful orders' using errcode = '22023'; end if;
  if not exists (select 1 from public.bank_accounts where shop_id = shop) then raise exception 'Add your bank account first' using errcode = '22023'; end if;
  if exists (select 1 from public.payouts where shop_id = shop and status in ('requested', 'sending')) then raise exception 'Your last payout is still being sent' using errcode = '22023'; end if;
  select coalesce(sum(case when kind = 'sale' and released and not cancelled then amount when kind = 'refund' then -amount else 0 end), 0),
         coalesce(sum(case when kind = 'payout' then amount when kind = 'payout_failed' then -amount else 0 end), 0)
    into earned, paid from public.ledger where shop_id = shop;
  available := earned - paid;
  if available < 10000 then raise exception 'You can be paid out from R100' using errcode = '22023'; end if;
  insert into public.payouts (shop_id, amount) values (shop, available) returning id into payout;
  insert into public.ledger (shop_id, payout_id, kind, amount) values (shop, payout, 'payout', available);
  return payout;
end;
$$;
revoke all on function public.request_payout() from public, anon;
grant execute on function public.request_payout() to authenticated;

-- Admin (manual path, or after Paystack reports back): paid or failed.
create or replace function public.finish_payout(payout uuid, success boolean, ref text default null, why text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  if not (public.is_admin() or auth.role() = 'service_role') then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into p from public.payouts where id = payout for update;
  if p.status in ('paid', 'failed') then return; end if;        -- never twice
  if success then
    update public.payouts set status = 'paid', paid_at = now(), reference = coalesce(ref, reference) where id = payout;
  else
    update public.payouts set status = 'failed', note = coalesce(why, '') where id = payout;
    insert into public.ledger (shop_id, designer_id, payout_id, kind, amount) values (p.shop_id, p.designer_id, payout, 'payout_failed', p.amount);
  end if;
end;
$$;
revoke all on function public.finish_payout(uuid, boolean, text, text) from public, anon;
grant execute on function public.finish_payout(uuid, boolean, text, text) to authenticated, service_role;

create or replace function public.admin_set_id_name(shop uuid, name_on_id text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.shop_checks set id_name = name_on_id where shop_id = shop;
end;
$$;
revoke all on function public.admin_set_id_name(uuid, text) from public, anon;
grant execute on function public.admin_set_id_name(uuid, text) to authenticated;

-- ---------------------------------------------------------------- Daily jobs
-- Cancel unpaid orders every 10 minutes and confirm old deliveries daily.
-- (Needs the pg_cron extension: Database, Extensions, pg_cron, then run this.)
--   select cron.schedule('hamba-cancel-unpaid', '*/10 * * * *', 'select public.cancel_stale_orders()');
--   select cron.schedule('hamba-auto-confirm', '15 2 * * *', 'select public.auto_confirm_deliveries()');
--   select cron.schedule('hamba-old-shares', '30 2 * * *', 'select public.delete_old_shares()');
