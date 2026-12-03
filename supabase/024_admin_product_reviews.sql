-- 024: admins check product reviews in Admin, Reports.
-- Low ratings (1 or 2 stars) wait there until an admin keeps or hides them.
-- Admins can also hide or show any recent product review.

alter table public.product_reviews add column if not exists checked_at timestamptz;

-- A changed review is checked again.
create or replace function public.product_reviews_recheck()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.stars is distinct from old.stars or new.comment is distinct from old.comment then
    new.checked_at := null;
  end if;
  return new;
end $$;
drop trigger if exists product_reviews_recheck on public.product_reviews;
create trigger product_reviews_recheck before update of stars, comment on public.product_reviews
  for each row execute function public.product_reviews_recheck();

-- Newest first, with the product and shop names. Admins only.
create or replace function public.admin_product_reviews()
returns table (id uuid, product_id uuid, product_title text, shop_id uuid, shop_name text, reviewer_name text,
               stars smallint, comment text, hidden boolean, checked_at timestamptz, created_at timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query
    select r.id, r.product_id, p.title, r.shop_id, s.name, r.reviewer_name, r.stars, r.comment, r.hidden, r.checked_at, r.created_at
      from public.product_reviews r
      join public.products p on p.id = r.product_id
      join public.shops s on s.id = r.shop_id
     order by r.created_at desc
     limit 200;
end $$;
revoke all on function public.admin_product_reviews() from public, anon;
grant execute on function public.admin_product_reviews() to authenticated;

-- Keep (hide = false) or hide a review; either way it counts as checked.
create or replace function public.decide_product_review(review uuid, hide boolean)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.product_reviews set hidden = hide, checked_at = now() where id = review;
  if not found then raise exception 'Review not found' using errcode = '22023'; end if;
end $$;
revoke all on function public.decide_product_review(uuid, boolean) from public, anon;
grant execute on function public.decide_product_review(uuid, boolean) to authenticated;
