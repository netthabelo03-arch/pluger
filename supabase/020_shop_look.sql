-- The new shop page: a shop logo and a cover photo. Run after 019. Safe to run again.
--
--   * Sellers upload them in Sell, Shop details, into their shop's own photo
--     folder (the product-photos bucket already allows that).
--   * A path must be inside the shop's own folder, so nobody can point their
--     shop at someone else's photo.
--   * Admins can remove a shop's logo and cover (Admin, Shops) if they break
--     the rules; the seller can upload new ones.

alter table public.shops add column if not exists logo_path text;
alter table public.shops add column if not exists cover_path text;
alter table public.shops drop constraint if exists shops_look_paths;
alter table public.shops add constraint shops_look_paths
  check (char_length(coalesce(logo_path, '')) <= 200 and char_length(coalesce(cover_path, '')) <= 200);

grant update (logo_path, cover_path) on public.shops to authenticated;

create or replace function public.shops_look_in_own_folder()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.logo_path is not null and new.logo_path is distinct from old.logo_path and split_part(new.logo_path, '/', 1) <> new.id::text then
    raise exception 'The logo must be uploaded to your own shop' using errcode = '22023';
  end if;
  if new.cover_path is not null and new.cover_path is distinct from old.cover_path and split_part(new.cover_path, '/', 1) <> new.id::text then
    raise exception 'The cover must be uploaded to your own shop' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.shops_look_in_own_folder() from public, anon, authenticated;
drop trigger if exists shops_look_in_own_folder on public.shops;
create trigger shops_look_in_own_folder before update of logo_path, cover_path on public.shops
  for each row execute function public.shops_look_in_own_folder();

create or replace function public.admin_clear_shop_look(shop uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.shops set logo_path = null, cover_path = null where id = shop;
end;
$$;
revoke all on function public.admin_clear_shop_look(uuid) from public, anon;
grant execute on function public.admin_clear_shop_look(uuid) to authenticated;
