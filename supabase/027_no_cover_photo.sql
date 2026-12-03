-- 027: sellers no longer choose a cover photo. Every shop page starts with its
-- products moving across the top with short advert lines. Any cover photo
-- already saved is cleared, and sellers can no longer set one.

update public.shops set cover_path = null where cover_path is not null;
revoke update (cover_path) on public.shops from authenticated;
alter table public.shops drop constraint if exists shops_no_cover;
alter table public.shops add constraint shops_no_cover check (cover_path is null);
