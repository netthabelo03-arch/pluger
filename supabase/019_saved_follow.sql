-- Sprint 11: bringing buyers back. Run after 018. Safe to run again.
--
--   1. Saved items: a person saves products to look at later (up to 300).
--   2. Following shops: a person follows a shop (up to 300); the shop page
--      shows how many follow it. When Pluger approves a shop's new product,
--      its followers get a notification (once per product, sent by the notify
--      function, which marks products.followers_notified_at).
--   3. Review notifications are sent by the notify function; nothing to store.

-- ---------------------------------------------------------------- 1. Saved items
create table if not exists public.saved_products (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  product_id uuid not null references public.products (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, product_id)
);
create index if not exists saved_products_product on public.saved_products (product_id);
alter table public.saved_products enable row level security;
revoke all on public.saved_products from anon, authenticated;
grant select, delete on public.saved_products to authenticated;
grant insert (product_id) on public.saved_products to authenticated;
drop policy if exists "Own saved items" on public.saved_products;
create policy "Own saved items" on public.saved_products for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- ---------------------------------------------------------------- 2. Following shops
create table if not exists public.shop_follows (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  shop_id uuid not null references public.shops (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, shop_id)
);
create index if not exists shop_follows_shop on public.shop_follows (shop_id);
alter table public.shop_follows enable row level security;
revoke all on public.shop_follows from anon, authenticated;
grant select, delete on public.shop_follows to authenticated;
grant insert (shop_id) on public.shop_follows to authenticated;
drop policy if exists "Own follows" on public.shop_follows;
create policy "Own follows" on public.shop_follows for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

-- Limits, so nobody fills the tables.
create or replace function public.limit_saved_and_follows()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'saved_products' and (select count(*) from public.saved_products where user_id = new.user_id) >= 300 then
    raise exception 'You can save up to 300 items. Remove some first' using errcode = '22023';
  end if;
  if tg_table_name = 'shop_follows' and (select count(*) from public.shop_follows where user_id = new.user_id) >= 300 then
    raise exception 'You can follow up to 300 shops' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_saved_and_follows() from public, anon, authenticated;
drop trigger if exists saved_products_limit on public.saved_products;
create trigger saved_products_limit before insert on public.saved_products for each row execute function public.limit_saved_and_follows();
drop trigger if exists shop_follows_limit on public.shop_follows;
create trigger shop_follows_limit before insert on public.shop_follows for each row execute function public.limit_saved_and_follows();

alter table public.products add column if not exists followers_notified_at timestamptz;

-- The shop page also shows how many people follow the shop.
create or replace function public.shop_stats(shop uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'rating', (select round(avg(r.stars)::numeric, 1) from public.shop_reviews r where r.shop_id = shop and not r.hidden),
    'reviews', (select count(*) from public.shop_reviews r where r.shop_id = shop and not r.hidden),
    'delivered', (select count(*) from public.shop_orders so where so.shop_id = shop and so.status = 'delivered'),
    'followers', (select count(*) from public.shop_follows f where f.shop_id = shop),
    'since', (select s.created_at from public.shops s where s.id = shop and s.status = 'approved')
  )
  where exists (select 1 from public.shops s where s.id = shop and (s.status = 'approved' or public.owns_shop(s.id) or public.is_admin()));
$$;
grant execute on function public.shop_stats(uuid) to anon, authenticated;

-- Information requests list saved items and followed shops too.
create or replace function public.my_information()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  return public.information_for(auth.uid()) || jsonb_build_object(
    'reviews_written', coalesce((select jsonb_agg(jsonb_build_object('stars', r.stars, 'comment', r.comment, 'created_at', r.created_at)) from public.shop_reviews r where r.buyer_id = auth.uid()), '[]'),
    'saved_products', coalesce((select jsonb_agg(s.product_id) from public.saved_products s where s.user_id = auth.uid()), '[]'),
    'shops_followed', coalesce((select jsonb_agg(f.shop_id) from public.shop_follows f where f.user_id = auth.uid()), '[]'));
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
  return public.information_for(uid) || jsonb_build_object(
    'reviews_written', coalesce((select jsonb_agg(jsonb_build_object('stars', r.stars, 'comment', r.comment, 'created_at', r.created_at)) from public.shop_reviews r where r.buyer_id = uid), '[]'),
    'saved_products', coalesce((select jsonb_agg(s.product_id) from public.saved_products s where s.user_id = uid), '[]'),
    'shops_followed', coalesce((select jsonb_agg(f.shop_id) from public.shop_follows f where f.user_id = uid), '[]'));
end;
$$;
revoke all on function public.admin_user_information(text) from public, anon;
grant execute on function public.admin_user_information(text) to authenticated;

-- Delete my account (via 008's delete_my_notifications): saved items and follows go too.
create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
  update public.shop_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  delete from public.saved_products where user_id = auth.uid();
  delete from public.shop_follows where user_id = auth.uid();
$$;
revoke all on function public.delete_my_notifications() from public, anon;
grant execute on function public.delete_my_notifications() to authenticated;
