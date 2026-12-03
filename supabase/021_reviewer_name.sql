-- 021: show who wrote each review, as first name and last initial ("Thabo M.").
-- The name is copied onto the review when it is written, so buyer ids stay private.

alter table public.shop_reviews add column if not exists reviewer_name text not null default 'A Pluger buyer'
  check (char_length(reviewer_name) <= 40);

create or replace function public.short_name(full_name text)
returns text language sql immutable as $$
  select case
    when coalesce(btrim(full_name), '') = '' then 'A Pluger buyer'
    else left(
      initcap(split_part(regexp_replace(btrim(full_name), '\s+', ' ', 'g'), ' ', 1))
      || case when position(' ' in regexp_replace(btrim(full_name), '\s+', ' ', 'g')) > 0
              then ' ' || upper(left(reverse(split_part(reverse(regexp_replace(btrim(full_name), '\s+', ' ', 'g')), ' ', 1)), 1)) || '.'
              else '' end, 40)
  end
$$;

create or replace function public.shop_reviews_set_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.buyer_id is null then
    new.reviewer_name := 'A Pluger buyer';
  elsif tg_op = 'INSERT' or new.buyer_id is distinct from old.buyer_id then
    new.reviewer_name := public.short_name((select p.full_name from public.profiles p where p.id = new.buyer_id));
  end if;
  return new;
end $$;

drop trigger if exists shop_reviews_set_name on public.shop_reviews;
create trigger shop_reviews_set_name before insert or update of buyer_id on public.shop_reviews
  for each row execute function public.shop_reviews_set_name();

-- Existing reviews
update public.shop_reviews r
   set reviewer_name = public.short_name(p.full_name)
  from public.profiles p
 where p.id = r.buyer_id;

-- When someone deletes their account their name comes off their reviews.
create or replace function public.profiles_clear_review_name()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(btrim(new.full_name), '') = '' and coalesce(btrim(old.full_name), '') <> '' then
    update public.shop_reviews set reviewer_name = 'A Pluger buyer' where buyer_id = new.id;
  end if;
  return new;
end $$;
drop trigger if exists profiles_clear_review_name on public.profiles;
create trigger profiles_clear_review_name after update of full_name on public.profiles
  for each row execute function public.profiles_clear_review_name();

grant select (reviewer_name) on public.shop_reviews to anon, authenticated;
