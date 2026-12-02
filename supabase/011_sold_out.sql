-- Sold-out items are listed in Home and Search for 5 hours after they sell
-- out, then drop off until the seller restocks (2 Dec 2026). The database
-- keeps the time an item sold out; nobody can set it by hand.
-- Run once after 010_no_delivery_fee.sql. Safe to run again.

alter table public.products add column if not exists sold_out_at timestamptz;

create or replace function public.products_sold_out_at()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.stock > 0 then
    new.sold_out_at := null;
  elsif new.sold_out_at is null or (tg_op = 'UPDATE' and old.stock > 0) then
    new.sold_out_at := now();
  end if;
  return new;
end;
$$;
revoke all on function public.products_sold_out_at() from public, anon, authenticated;

drop trigger if exists products_sold_out_at on public.products;
create trigger products_sold_out_at before insert or update of stock on public.products
  for each row execute function public.products_sold_out_at();

-- Items already sold out get the full 5 hours from now.
update public.products set sold_out_at = now() where stock <= 0 and sold_out_at is null;

-- Home and Search ask for: in stock, or sold out less than 5 hours ago.
create index if not exists products_sold_out_at on public.products (sold_out_at) where stock <= 0;
