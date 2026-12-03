-- 022: buyers type their name when they write a review.
-- The review shows it as first name and last initial ("Thabo M."), and it fills
-- their profile name if that was still empty.

create or replace function public.set_review_name(shop_order uuid, name text)
returns text language plpgsql security definer set search_path = public as $$
declare
  clean text := btrim(regexp_replace(coalesce(name, ''), '\s+', ' ', 'g'));
  shown text;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if char_length(clean) < 2 then raise exception 'Type your name.' using errcode = '22023'; end if;
  if char_length(clean) > 80 then raise exception 'Keep your name under 80 characters.' using errcode = '22023'; end if;
  shown := public.short_name(clean);
  update public.shop_reviews set reviewer_name = shown
   where shop_order_id = shop_order and buyer_id = auth.uid();
  if not found then raise exception 'Write the review first.' using errcode = '42501'; end if;
  update public.profiles set full_name = left(clean, 80)
   where id = auth.uid() and coalesce(btrim(full_name), '') = '';
  return shown;
end $$;

revoke all on function public.set_review_name(uuid, text) from public, anon;
grant execute on function public.set_review_name(uuid, text) to authenticated;
