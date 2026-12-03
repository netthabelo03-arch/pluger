-- 028: sellers trim their shop video before it uploads (like the iPhone).
-- The whole file is kept; the shop page plays only feature_start to
-- feature_end, at most 60 seconds.

alter table public.shops add column if not exists feature_start real;
alter table public.shops add column if not exists feature_end real;
alter table public.shops drop constraint if exists shops_feature_trim;
alter table public.shops add constraint shops_feature_trim check (
  (feature_start is null and feature_end is null)
  or (feature_kind = 'video' and feature_start >= 0 and feature_end > feature_start and feature_end - feature_start <= 60.5)
);
grant update (feature_start, feature_end) on public.shops to authenticated;

create or replace function public.admin_clear_shop_look(shop uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.shops set logo_path = null, feature_path = null, feature_kind = null, feature_start = null, feature_end = null where id = shop;
end;
$$;
revoke all on function public.admin_clear_shop_look(uuid) from public, anon;
grant execute on function public.admin_clear_shop_look(uuid) to authenticated;
