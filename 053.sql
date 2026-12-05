-- Social-media adverts.
-- A shop or salon makes an advert picture in Pluger (drawn on the phone; nothing is stored)
-- and posts it on WhatsApp, Instagram, Facebook or TikTok. Free for every approved shop.
--
--   * app_settings.adverts_on: the whole feature. An admin switches it on ("Put adverts
--     online" on Admin › Launch). While it is off, owners do not see "Make an advert".
--   * A to-do for the admin: a short web address to print on the adverts.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

alter table public.app_settings add column if not exists adverts_on boolean not null default false;

create or replace function public.set_adverts_on(turn_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.app_settings set adverts_on = coalesce(turn_on, false) where id;
end;
$$;
revoke all on function public.set_adverts_on(boolean) from public, anon;
grant execute on function public.set_adverts_on(boolean) to authenticated;

insert into public.admin_todos (text, position)
select 'Get a short Pluger web address (a domain) to print on shop adverts. Until then adverts say: Search “shop name” on Pluger.',
       coalesce((select max(position) from public.admin_todos), 0) + 1
where not exists (select 1 from public.admin_todos where text like 'Get a short Pluger web address%');
