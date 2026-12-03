-- 023: product reviews, next to shop reviews.
-- A buyer reviews either the shop (shop_reviews) or a product they bought in that
-- order (product_reviews). Product reviews show under the product.
-- Same rules as shop reviews: delivered orders only, within 60 days, changeable for
-- 7 days, the buyer types their name and it shows as "Thabo M.".

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  shop_order_id uuid not null references public.shop_orders (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  buyer_id uuid references auth.users (id) on delete set null,
  reviewer_name text not null default 'A Pluger buyer' check (char_length(reviewer_name) <= 40),
  stars smallint not null check (stars between 1 and 5),
  comment text not null default '' check (char_length(comment) <= 500),
  hidden boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (shop_order_id, product_id)
);
create index if not exists product_reviews_product on public.product_reviews (product_id, created_at desc);
alter table public.product_reviews enable row level security;

drop policy if exists "Visible product reviews" on public.product_reviews;
create policy "Visible product reviews" on public.product_reviews for select to anon using (not hidden);
drop policy if exists "Visible product reviews, and your own" on public.product_reviews;
create policy "Visible product reviews, and your own" on public.product_reviews for select to authenticated
  using (not hidden or (select auth.uid()) = buyer_id or public.owns_shop(shop_id) or public.is_admin());

revoke all on public.product_reviews from anon, authenticated;
grant select (id, shop_order_id, product_id, shop_id, reviewer_name, stars, comment, hidden, created_at, updated_at)
  on public.product_reviews to anon, authenticated;

create or replace function public.leave_product_review(shop_order uuid, product uuid, stars integer, comment text, name text)
returns void language plpgsql security definer set search_path = public as $$
declare
  so record; existing record;
  clean text := btrim(coalesce(comment, ''));
  who text := btrim(regexp_replace(coalesce(name, ''), '\s+', ' ', 'g'));
begin
  select s.id, s.shop_id, s.status, s.delivered_at, o.buyer_id into so
    from public.shop_orders s join public.orders o on o.id = s.order_id where s.id = shop_order;
  if so.id is null or so.buyer_id <> auth.uid() then raise exception 'Not your order' using errcode = '42501'; end if;
  if not exists (select 1 from public.order_lines l where l.shop_order_id = shop_order and l.product_id = product) then
    raise exception 'You did not buy this product in this order' using errcode = '42501';
  end if;
  if so.status <> 'delivered' then raise exception 'You can review once it is delivered' using errcode = '22023'; end if;
  if stars is null or stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars' using errcode = '22023'; end if;
  if char_length(clean) > 500 then raise exception 'Keep it under 500 characters' using errcode = '22023'; end if;
  if char_length(who) < 2 then raise exception 'Type your name.' using errcode = '22023'; end if;
  if char_length(who) > 80 then raise exception 'Keep your name under 80 characters.' using errcode = '22023'; end if;
  select * into existing from public.product_reviews r where r.shop_order_id = shop_order and r.product_id = product;
  if existing.id is null then
    if now() - so.delivered_at > interval '60 days' then raise exception 'Reviews are written within 60 days of delivery' using errcode = '22023'; end if;
    insert into public.product_reviews (shop_order_id, product_id, shop_id, buyer_id, reviewer_name, stars, comment)
      values (shop_order, product, so.shop_id, auth.uid(), public.short_name(who), stars, clean);
  else
    if now() - existing.created_at > interval '7 days' then raise exception 'Reviews can be changed for 7 days' using errcode = '22023'; end if;
    update public.product_reviews set stars = leave_product_review.stars, comment = clean,
      reviewer_name = public.short_name(who), updated_at = now() where id = existing.id;
  end if;
  update public.profiles set full_name = left(who, 80) where id = auth.uid() and coalesce(btrim(full_name), '') = '';
end $$;
revoke all on function public.leave_product_review(uuid, uuid, integer, text, text) from public, anon;
grant execute on function public.leave_product_review(uuid, uuid, integer, text, text) to authenticated;

-- Admins can hide a product review.
create or replace function public.hide_product_review(review uuid, hide boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.product_reviews set hidden = hide where id = review;
end $$;
revoke all on function public.hide_product_review(uuid, boolean) from public, anon;
grant execute on function public.hide_product_review(uuid, boolean) to authenticated;

-- Names come off product reviews too when someone leaves Pluger.
create or replace function public.product_reviews_clear_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.buyer_id is null then new.reviewer_name := 'A Pluger buyer'; end if;
  return new;
end $$;
drop trigger if exists product_reviews_clear_name on public.product_reviews;
create trigger product_reviews_clear_name before update of buyer_id on public.product_reviews
  for each row execute function public.product_reviews_clear_name();

create or replace function public.profiles_clear_review_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(new.full_name), '') = '' and coalesce(btrim(old.full_name), '') <> '' then
    update public.shop_reviews set reviewer_name = 'A Pluger buyer' where buyer_id = new.id;
    update public.product_reviews set reviewer_name = 'A Pluger buyer' where buyer_id = new.id;
  end if;
  return new;
end $$;

create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
  update public.shop_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  update public.product_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  delete from public.saved_products where user_id = auth.uid();
  delete from public.shop_follows where user_id = auth.uid();
$$;
