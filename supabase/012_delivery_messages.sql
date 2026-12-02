-- Sprint 8: arranging delivery (delivery is arranged outside Pluger since 2 Dec 2026).
--   * how a shop order went out: courier with tracking, collected by the buyer,
--     or delivered by the seller (new sellers: tracked courier only)
--   * order messages: a private thread per shop order between the buyer and the shop
-- Run once after 011_sold_out.sql. Safe to run again.

-- ---------------------------------------------------------------- How it was sent

alter table public.shop_orders add column if not exists delivery_method text not null default 'courier'
  check (delivery_method in ('courier', 'collection', 'own'));
alter table public.shop_orders add column if not exists delivery_note text not null default ''
  check (char_length(delivery_note) <= 120);

create or replace function public.send_shop_order(shop_order uuid, method text, courier_name text, tracking_number text, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare so record; clean_note text := btrim(coalesce(note, ''));
begin
  select * into so from public.shop_orders where id = shop_order for update;
  if so is null or not public.owns_shop(so.shop_id) then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status <> 'paid' then raise exception 'This order is %', so.status using errcode = '22023'; end if;
  if method not in ('courier', 'collection', 'own') then raise exception 'Choose how it was sent' using errcode = '22023'; end if;
  if method <> 'courier' and public.shop_successful_orders(so.shop_id) < 2 then
    raise exception 'New sellers send with a tracked courier until their first 2 successful orders.' using errcode = '22023';
  end if;
  if method = 'courier' then
    if tracking_number !~ '^[A-Z0-9-]{6,40}$' or char_length(coalesce(courier_name, '')) < 2 then
      raise exception 'A tracked courier and tracking number are needed' using errcode = '22023';
    end if;
    update public.shop_orders set status = 'shipped', delivery_method = 'courier', courier = courier_name, tracking = tracking_number,
      delivery_note = '', shipped_at = now() where id = shop_order;
  else
    if char_length(clean_note) < 3 or char_length(clean_note) > 120 then
      raise exception 'Say where and when it was handed over.' using errcode = '22023';
    end if;
    update public.shop_orders set status = 'shipped', delivery_method = method, courier = null, tracking = null,
      delivery_note = clean_note, shipped_at = now() where id = shop_order;
  end if;
end;
$$;
revoke all on function public.send_shop_order(uuid, text, text, text, text) from public, anon;
grant execute on function public.send_shop_order(uuid, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- Order messages

create table if not exists public.order_messages (
  id uuid primary key default gen_random_uuid(),
  shop_order_id uuid not null references public.shop_orders (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  sender_role text not null check (sender_role in ('buyer', 'shop', 'admin')),
  body text not null check (char_length(body) between 1 and 1000),
  created_at timestamptz not null default now()
);
create index if not exists order_messages_part on public.order_messages (shop_order_id, created_at);
create index if not exists order_messages_sender on public.order_messages (sender_id, created_at);
alter table public.order_messages enable row level security;
-- Whoever can see the shop order (its buyer, its shop, admins) sees its messages.
drop policy if exists "Buyer, shop and admins read messages" on public.order_messages;
create policy "Buyer, shop and admins read messages" on public.order_messages for select to authenticated
  using (exists (select 1 from public.shop_orders so where so.id = shop_order_id));
revoke all on public.order_messages from anon, authenticated;
grant select on public.order_messages to authenticated;

create or replace function public.send_order_message(shop_order uuid, body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare so record; who text; clean text := btrim(coalesce(body, '')); new_id uuid;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select s.*, o.buyer_id, o.created_at as ordered_at into so from public.shop_orders s join public.orders o on o.id = s.order_id where s.id = shop_order;
  if so is null then raise exception 'Not your order' using errcode = '42501'; end if;
  who := case when so.buyer_id = auth.uid() then 'buyer' when public.owns_shop(so.shop_id) then 'shop' when public.is_admin() then 'admin' end;
  if who is null then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status in ('awaiting_payment', 'cancelled') then raise exception 'Messages open once the order is paid.' using errcode = '22023'; end if;
  if so.ordered_at < now() - interval '60 days' and who <> 'admin' then raise exception 'This order is closed for messages. Contact Pluger.' using errcode = '22023'; end if;
  if char_length(clean) < 1 or char_length(clean) > 1000 then raise exception 'Write 1 to 1 000 characters.' using errcode = '22023'; end if;
  if (select count(*) from public.order_messages where sender_id = auth.uid() and created_at > now() - interval '1 day') >= 60 then
    raise exception 'That’s a lot of messages today. Please try again tomorrow.' using errcode = '22023';
  end if;
  insert into public.order_messages (shop_order_id, sender_id, sender_role, body) values (shop_order, auth.uid(), who, clean) returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.send_order_message(uuid, text) from public, anon;
grant execute on function public.send_order_message(uuid, text) to authenticated;

-- Delete my account (via 008's delete_my_notifications): also blank the messages I wrote.
create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
$$;
revoke all on function public.delete_my_notifications() from public, anon;
grant execute on function public.delete_my_notifications() to authenticated;
