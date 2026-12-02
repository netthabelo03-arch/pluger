-- Most bought and most viewed products first.
-- Run after 013. Safe to run again.
--
--   * products.sold_count: items sold in paid orders (goes down again on a refund).
--   * products.view_count: people who opened the product, each counted once a day.
--     The shop's own owner is not counted. Nobody can set either number by hand.
--   * Home ("Popular now"), My shop and Search "Most popular" sort by
--     sold_count, then view_count, then newest.

alter table public.products add column if not exists sold_count integer not null default 0;
alter table public.products add column if not exists view_count integer not null default 0;
create index if not exists products_popular on public.products (sold_count desc, view_count desc, created_at desc);
-- Sellers' update grants are per column and do not include these two.

-- Count what has already sold.
update public.products p set sold_count = coalesce((
  select sum(l.qty) from public.order_lines l join public.shop_orders so on so.id = l.shop_order_id
  where l.product_id = p.id and so.status in ('paid', 'shipped', 'delivered')
), 0);

-- Keep the count up to date as orders are paid or refunded.
create or replace function public.shop_orders_sold_count()
returns trigger language plpgsql security definer set search_path = '' as $$
declare change integer;
begin
  if old.status = 'awaiting_payment' and new.status = 'paid' then change := 1;
  elsif old.status in ('paid', 'shipped', 'delivered') and new.status in ('refunded', 'cancelled') then change := -1;
  else return new;
  end if;
  update public.products p set sold_count = greatest(0, p.sold_count + change * l.qty)
    from (select product_id, sum(qty)::integer as qty from public.order_lines where shop_order_id = new.id group by product_id) l
    where p.id = l.product_id;
  return new;
end;
$$;
revoke all on function public.shop_orders_sold_count() from public, anon, authenticated;
drop trigger if exists shop_orders_sold_count on public.shop_orders;
create trigger shop_orders_sold_count after update of status on public.shop_orders
  for each row execute function public.shop_orders_sold_count();

-- One view per person per product per day. Kept 2 days, then deleted.
create table if not exists public.product_views (
  product_id uuid not null references public.products (id) on delete cascade,
  viewer text not null check (char_length(viewer) between 8 and 64),
  day date not null default current_date,
  primary key (product_id, viewer, day)
);
alter table public.product_views enable row level security;
revoke all on public.product_views from anon, authenticated;

create or replace function public.count_product_view(product uuid, viewer text)
returns void language plpgsql security definer set search_path = '' as $$
declare who text := coalesce(auth.uid()::text, viewer);
begin
  if who is null or char_length(who) not between 8 and 64 then return; end if;
  -- The shop's owner looking at their own product does not count.
  if exists (select 1 from public.products p join public.shops s on s.id = p.shop_id where p.id = product and s.owner_id = auth.uid()) then return; end if;
  insert into public.product_views (product_id, viewer) values (product, who) on conflict do nothing;
  if found then update public.products set view_count = view_count + 1 where id = product; end if;
exception when foreign_key_violation then return;
end;
$$;
revoke all on function public.count_product_view(uuid, text) from public;
grant execute on function public.count_product_view(uuid, text) to anon, authenticated;

create or replace function public.delete_old_views()
returns void language sql security definer set search_path = '' as $$
  delete from public.product_views where day < current_date - 1;
$$;
revoke all on function public.delete_old_views() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('pluger-old-views') where exists (select 1 from cron.job where jobname = 'pluger-old-views');
    perform cron.schedule('pluger-old-views', '45 2 * * *', 'select public.delete_old_views()');
  end if;
end $$;
