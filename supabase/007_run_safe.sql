-- Sprint 6: Run safe upgrades.
--   * emergency contacts (up to 3 each, only you can see them) for SOS texts
--   * crew meeting points, route start points (public places on the map)
--   * SOS text counter per share, and the sms_on switch
-- Run once after 006_launch.sql (SQL Editor, paste, Run). Safe to run again.

-- ---------------------------------------------------------------- Emergency contacts

create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  phone text not null check (phone ~ '^\+27[6-8][0-9]{8}$'),
  created_at timestamptz not null default now(),
  unique (user_id, phone)
);
create index if not exists emergency_contacts_user on public.emergency_contacts (user_id);
alter table public.emergency_contacts enable row level security;
drop policy if exists "People see their own contacts" on public.emergency_contacts;
create policy "People see their own contacts" on public.emergency_contacts for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "People add their own contacts" on public.emergency_contacts;
create policy "People add their own contacts" on public.emergency_contacts for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "People remove their own contacts" on public.emergency_contacts;
create policy "People remove their own contacts" on public.emergency_contacts for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.emergency_contacts from anon, authenticated;
grant select, delete on public.emergency_contacts to authenticated;
grant insert (user_id, name, phone) on public.emergency_contacts to authenticated;

-- At most 3 each.
create or replace function public.emergency_contacts_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.emergency_contacts where user_id = new.user_id) >= 3 then
    raise exception 'You can save up to 3 contacts.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.emergency_contacts_limit() from public, anon, authenticated;
drop trigger if exists emergency_contacts_limit on public.emergency_contacts;
create trigger emergency_contacts_limit before insert on public.emergency_contacts
  for each row execute function public.emergency_contacts_limit();

-- ---------------------------------------------------------------- Places on the map
-- Rounded to about 1 m, and inside South Africa (with Lesotho and Eswatini).

alter table public.crews add column if not exists meet_point text not null default '' check (char_length(meet_point) <= 80);
alter table public.crews add column if not exists meet_lat numeric(8, 5);
alter table public.crews add column if not exists meet_lng numeric(8, 5);
alter table public.routes add column if not exists start_lat numeric(8, 5);
alter table public.routes add column if not exists start_lng numeric(8, 5);

alter table public.crews drop constraint if exists crews_meet_place;
alter table public.crews add constraint crews_meet_place check (
  (meet_lat is null and meet_lng is null)
  or (meet_lat between -35.5 and -21.5 and meet_lng between 15.5 and 33.5));
alter table public.routes drop constraint if exists routes_start_place;
alter table public.routes add constraint routes_start_place check (
  (start_lat is null and start_lng is null)
  or (start_lat between -35.5 and -21.5 and start_lng between 15.5 and 33.5));

-- Members may set these when adding a crew or route (column grants from 004 list the others).
grant insert (meet_point, meet_lat, meet_lng), update (meet_point, meet_lat, meet_lng) on public.crews to authenticated;
grant insert (start_lat, start_lng) on public.routes to authenticated;

-- ---------------------------------------------------------------- SOS texts

alter table public.live_shares add column if not exists sms_sent integer not null default 0 check (sms_sent between 0 and 5);
alter table public.app_settings add column if not exists sms_on boolean not null default false;
-- Every SOS text sent, so ending and restarting a share can't get around the
-- limit (the sos-sms function allows 6 per person a day). Server only.
create table if not exists public.sos_text_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  recipients integer not null,
  sent_at timestamptz not null default now()
);
create index if not exists sos_text_log_user on public.sos_text_log (user_id, sent_at);
alter table public.sos_text_log enable row level security;
revoke all on public.sos_text_log from anon, authenticated;
-- Switch on once the BulkSMS secrets are added to the Edge Functions:
--   update public.app_settings set sms_on = true;

-- My information (POPIA) now includes emergency contacts.
create or replace function public.my_emergency_contacts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone)), '[]') from public.emergency_contacts where user_id = auth.uid();
$$;
revoke all on function public.my_emergency_contacts() from public, anon;
grant execute on function public.my_emergency_contacts() to authenticated;
