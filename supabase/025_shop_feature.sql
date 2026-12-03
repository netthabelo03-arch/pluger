-- 025: a feature picture or video on the shop page, next to the shop name.
-- Sellers choose a photo (product-photos bucket) or a short video (shop-videos
-- bucket, up to 25 MB, MP4/WebM/MOV) in Sell, Shop details. Both live in the
-- shop's own folder. Admins can remove it with the logo and cover.

alter table public.shops add column if not exists feature_path text;
alter table public.shops add column if not exists feature_kind text;
alter table public.shops drop constraint if exists shops_feature_kind;
alter table public.shops add constraint shops_feature_kind
  check ((feature_path is null and feature_kind is null)
      or (feature_path is not null and feature_kind in ('photo', 'video') and char_length(feature_path) <= 200));

grant update (feature_path, feature_kind) on public.shops to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('shop-videos', 'shop-videos', true, 26214400, array['video/mp4', 'video/webm', 'video/quicktime'])
on conflict (id) do update set public = true, file_size_limit = 26214400, allowed_mime_types = array['video/mp4', 'video/webm', 'video/quicktime'];

drop policy if exists "Sellers upload videos to their shop folder" on storage.objects;
create policy "Sellers upload videos to their shop folder"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'shop-videos' and public.owns_shop(((storage.foldername(name))[1])::uuid));

drop policy if exists "Sellers delete videos in their shop folder" on storage.objects;
create policy "Sellers delete videos in their shop folder"
  on storage.objects for delete to authenticated
  using (bucket_id = 'shop-videos' and public.owns_shop(((storage.foldername(name))[1])::uuid));

create or replace function public.shops_look_in_own_folder()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.logo_path is not null and new.logo_path is distinct from old.logo_path and split_part(new.logo_path, '/', 1) <> new.id::text then
    raise exception 'The logo must be uploaded to your own shop' using errcode = '22023';
  end if;
  if new.cover_path is not null and new.cover_path is distinct from old.cover_path and split_part(new.cover_path, '/', 1) <> new.id::text then
    raise exception 'The cover must be uploaded to your own shop' using errcode = '22023';
  end if;
  if new.feature_path is not null and new.feature_path is distinct from old.feature_path and split_part(new.feature_path, '/', 1) <> new.id::text then
    raise exception 'The picture or video must be uploaded to your own shop' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.shops_look_in_own_folder() from public, anon, authenticated;
drop trigger if exists shops_look_in_own_folder on public.shops;
create trigger shops_look_in_own_folder before update of logo_path, cover_path, feature_path on public.shops
  for each row execute function public.shops_look_in_own_folder();

create or replace function public.admin_clear_shop_look(shop uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.shops set logo_path = null, cover_path = null, feature_path = null, feature_kind = null where id = shop;
end;
$$;
revoke all on function public.admin_clear_shop_look(uuid) from public, anon;
grant execute on function public.admin_clear_shop_look(uuid) to authenticated;
