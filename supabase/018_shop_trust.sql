-- Sprint 10: trust for buyers. Run after 017. Safe to run again.
--
--   1. Reviews: after delivery, the buyer rates the shop's part of the order
--      1 to 5 stars with an optional comment (one review per order, editable
--      for 7 days). The seller can answer once and can flag a review to Pluger;
--      admins hide unfair or abusive reviews. Reviews show "Verified buyer",
--      never the buyer's name.
--   2. Shop details for the public shop page: rating, number of reviews,
--      delivered orders and when the shop joined.
--   3. Payout window: money from orders that counted as delivered by the 3-day
--      rule (the buyer never tapped "I got it") can be paid out 7 days later,
--      so a late "It never arrived" report can still hold it.

-- ---------------------------------------------------------------- 1. Reviews
create table if not exists public.shop_reviews (
  id uuid primary key default gen_random_uuid(),
  shop_order_id uuid not null unique references public.shop_orders (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  buyer_id uuid references auth.users (id) on delete set null,
  stars smallint not null check (stars between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  seller_reply text not null default '' check (char_length(seller_reply) <= 500),
  replied_at timestamptz,
  flagged boolean not null default false,
  flag_reason text not null default '' check (char_length(flag_reason) <= 300),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists shop_reviews_shop on public.shop_reviews (shop_id, created_at desc);
create index if not exists shop_reviews_buyer on public.shop_reviews (buyer_id);
create index if not exists shop_reviews_flagged on public.shop_reviews (flagged) where flagged and not hidden;
alter table public.shop_reviews enable row level security;
revoke all on public.shop_reviews from anon, authenticated;
-- Everyone reads visible reviews (without who wrote them); buyers, the shop and admins see the rest.
grant select (id, shop_order_id, shop_id, stars, comment, seller_reply, replied_at, flagged, hidden, created_at, updated_at) on public.shop_reviews to anon, authenticated;
drop policy if exists "Visible reviews" on public.shop_reviews;
create policy "Visible reviews" on public.shop_reviews for select to anon using (not hidden);
drop policy if exists "Visible reviews, and your own" on public.shop_reviews;
create policy "Visible reviews, and your own" on public.shop_reviews for select to authenticated
  using (not hidden or (select auth.uid()) = buyer_id or public.owns_shop(shop_id) or public.is_admin());

create or replace function public.leave_review(shop_order uuid, stars integer, comment text)
returns void language plpgsql security definer set search_path = '' as $$
declare so record; clean text := btrim(coalesce(comment, '')); existing record;
begin
  select s.id, s.shop_id, s.status, s.delivered_at, o.buyer_id into so
    from public.shop_orders s join public.orders o on o.id = s.order_id where s.id = shop_order;
  if so.id is null or so.buyer_id <> auth.uid() then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status <> 'delivered' then raise exception 'You can review an order once it is delivered' using errcode = '22023'; end if;
  if stars is null or stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars' using errcode = '22023'; end if;
  if char_length(clean) > 500 then raise exception 'Keep it under 500 characters' using errcode = '22023'; end if;
  select * into existing from public.shop_reviews where shop_order_id = shop_order;
  if existing.id is null then
    if now() - so.delivered_at > interval '60 days' then raise exception 'Reviews are written within 60 days of delivery' using errcode = '22023'; end if;
    insert into public.shop_reviews (shop_order_id, shop_id, buyer_id, stars, comment) values (shop_order, so.shop_id, auth.uid(), stars, clean);
  else
    if now() - existing.created_at > interval '7 days' then raise exception 'Reviews can be changed for 7 days' using errcode = '22023'; end if;
    update public.shop_reviews set stars = leave_review.stars, comment = clean, updated_at = now() where id = existing.id;
  end if;
end;
$$;
revoke all on function public.leave_review(uuid, integer, text) from public, anon;
grant execute on function public.leave_review(uuid, integer, text) to authenticated;

create or replace function public.reply_review(review uuid, reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; clean text := btrim(coalesce(reply, ''));
begin
  select * into r from public.shop_reviews where id = review;
  if r.id is null or not public.owns_shop(r.shop_id) then raise exception 'Not your shop''s review' using errcode = '42501'; end if;
  if r.replied_at is not null then raise exception 'You already answered this review' using errcode = '22023'; end if;
  if char_length(clean) < 2 or char_length(clean) > 500 then raise exception 'Write 2 to 500 characters' using errcode = '22023'; end if;
  update public.shop_reviews set seller_reply = clean, replied_at = now() where id = review;
end;
$$;
revoke all on function public.reply_review(uuid, text) from public, anon;
grant execute on function public.reply_review(uuid, text) to authenticated;

create or replace function public.flag_review(review uuid, reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare r record; clean text := btrim(coalesce(reason, ''));
begin
  select * into r from public.shop_reviews where id = review;
  if r.id is null or not public.owns_shop(r.shop_id) then raise exception 'Not your shop''s review' using errcode = '42501'; end if;
  if char_length(clean) < 5 or char_length(clean) > 300 then raise exception 'Say why in 5 to 300 characters' using errcode = '22023'; end if;
  update public.shop_reviews set flagged = true, flag_reason = clean where id = review;
end;
$$;
revoke all on function public.flag_review(uuid, text) from public, anon;
grant execute on function public.flag_review(uuid, text) to authenticated;

-- Admin: hide (true) or keep (false) a review; either way the flag is cleared.
create or replace function public.decide_review(review uuid, hide boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.shop_reviews set hidden = hide, flagged = false where id = review;
end;
$$;
revoke all on function public.decide_review(uuid, boolean) from public, anon;
grant execute on function public.decide_review(uuid, boolean) to authenticated;

create or replace function public.admin_flagged_reviews()
returns table (id uuid, shop_order_id uuid, shop_name text, stars smallint, comment text, seller_reply text, flag_reason text, created_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query select r.id, r.shop_order_id, s.name, r.stars, r.comment, r.seller_reply, r.flag_reason, r.created_at
    from public.shop_reviews r join public.shops s on s.id = r.shop_id where r.flagged and not r.hidden order by r.created_at;
end;
$$;
revoke all on function public.admin_flagged_reviews() from public, anon;
grant execute on function public.admin_flagged_reviews() to authenticated;

-- ---------------------------------------------------------------- 2. Shop details
create or replace function public.shop_stats(shop uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rating', (select round(avg(r.stars)::numeric, 1) from public.shop_reviews r where r.shop_id = shop and not r.hidden),
    'reviews', (select count(*) from public.shop_reviews r where r.shop_id = shop and not r.hidden),
    'delivered', (select count(*) from public.shop_orders so where so.shop_id = shop and so.status = 'delivered'),
    'since', (select s.created_at from public.shops s where s.id = shop and s.status = 'approved')
  )
  where exists (select 1 from public.shops s where s.id = shop and (s.status = 'approved' or public.owns_shop(s.id) or public.is_admin()));
$$;
grant execute on function public.shop_stats(uuid) to anon, authenticated;

-- ---------------------------------------------------------------- 3. Payout window
alter table public.ledger add column if not exists payable_from timestamptz;

create or replace function public.release_if_settled(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare so record;
begin
  select * into so from public.shop_orders where id = shop_order;
  if so.status = 'delivered' and not public.has_open_problem(shop_order) then
    update public.ledger set released = true,
      payable_from = case when so.auto_confirmed then so.delivered_at + interval '7 days' else now() end
      where shop_order_id = shop_order and kind in ('sale', 'royalty') and not cancelled;
  end if;
end;
$$;
revoke all on function public.release_if_settled(uuid) from public, anon, authenticated;

create or replace function public.request_payout()
returns uuid language plpgsql security definer set search_path = '' as $$
declare shop uuid; earned integer; paid integer; available integer; payout uuid;
begin
  select id into shop from public.shops where owner_id = auth.uid() and status = 'approved';
  if shop is null then raise exception 'No live shop' using errcode = '42501'; end if;
  if public.shop_successful_orders(shop) < 2 then raise exception 'Your money is released after your first 2 successful orders' using errcode = '22023'; end if;
  if not exists (select 1 from public.bank_accounts where shop_id = shop) then raise exception 'Add your bank account first' using errcode = '22023'; end if;
  if exists (select 1 from public.payouts where shop_id = shop and status in ('requested', 'sending')) then raise exception 'Your last payout is still being sent' using errcode = '22023'; end if;
  select coalesce(sum(case when kind = 'sale' and released and not cancelled and (payable_from is null or payable_from <= now()) then amount
                           when kind = 'refund' then -amount else 0 end), 0),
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

-- Delete my account (via 008's delete_my_notifications): also blank the review
-- comments I wrote (the stars stay, with no name).
create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
  update public.shop_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
$$;
revoke all on function public.delete_my_notifications() from public, anon;
grant execute on function public.delete_my_notifications() to authenticated;

-- Information requests also list the reviews a person wrote.
create or replace function public.my_information()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  return public.information_for(auth.uid()) || jsonb_build_object('reviews_written',
    coalesce((select jsonb_agg(jsonb_build_object('stars', r.stars, 'comment', r.comment, 'created_at', r.created_at)) from public.shop_reviews r where r.buyer_id = auth.uid()), '[]'));
end;
$$;
revoke all on function public.my_information() from public, anon;
grant execute on function public.my_information() to authenticated;

create or replace function public.admin_user_information(email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; clean text := lower(btrim(coalesce(email, '')));
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select u.id into uid from auth.users u where lower(u.email) = clean;
  if uid is null then raise exception 'No account uses that email address' using errcode = '22023'; end if;
  insert into public.information_requests (admin_id, user_id, email) values (auth.uid(), uid, clean);
  return public.information_for(uid) || jsonb_build_object('reviews_written',
    coalesce((select jsonb_agg(jsonb_build_object('stars', r.stars, 'comment', r.comment, 'created_at', r.created_at)) from public.shop_reviews r where r.buyer_id = uid), '[]'));
end;
$$;
revoke all on function public.admin_user_information(text) from public, anon;
grant execute on function public.admin_user_information(text) to authenticated;
