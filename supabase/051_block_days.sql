-- Each salon decides how long a client is blocked after 4 missed bookings.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- It was always 30 days. Now Salon details has a choice: don't block, or 7, 14, 30, 60 or
-- 90 days from the last missed booking. Salons that never chose keep 30 days.

alter table public.shops add column if not exists no_show_block_days integer not null default 30;
alter table public.shops drop constraint if exists shops_no_show_block_days;
alter table public.shops add constraint shops_no_show_block_days check (no_show_block_days in (0, 7, 14, 30, 60, 90));
grant update (no_show_block_days) on public.shops to authenticated;

create or replace function public.book_salon(service uuid, starts timestamptz, stylist uuid, client_name text, note text default '',
  option text default null, addons text[] default null, private boolean default false, place text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); sv public.salon_services; sh public.shops; h jsonb; local_start timestamp; e timestamptz; pick record; q record;
  missed integer; last_missed timestamptz; new_id uuid; who text := btrim(coalesce(client_name, '')); where_text text := btrim(coalesce(place, ''));
begin
  if me is null then raise exception 'Log in to book' using errcode = '42501'; end if;
  if char_length(who) < 2 or char_length(who) > 40 then raise exception 'Enter your name (2 to 40 letters)' using errcode = '22023'; end if;
  if char_length(coalesce(note, '')) > 140 then raise exception 'Keep the note under 140 characters' using errcode = '22023'; end if;
  select * into sv from public.salon_services where id = service and not hidden;
  if sv is null then raise exception 'This service is no longer offered' using errcode = '22023'; end if;
  if not sv.bookable then raise exception 'This service can''t be booked online. Call the salon' using errcode = '22023'; end if;
  select * into sh from public.shops where id = sv.shop_id;
  if not public.salon_open_for_bookings(sh) then raise exception 'This salon is not taking bookings on Pluger right now' using errcode = '22023'; end if;
  if sh.owner_id = me then raise exception 'You can''t book your own salon. Use "Block a time" instead' using errcode = '22023'; end if;
  if private then
    if not sh.private_on then raise exception 'This salon doesn''t do private sessions' using errcode = '22023'; end if;
    if sh.private_where = 'client' and (char_length(where_text) < 5 or char_length(where_text) > 160) then
      raise exception 'Enter the address for your private session' using errcode = '22023';
    end if;
    if sh.private_where <> 'client' then where_text := ''; end if;
    if starts < now() + make_interval(days => sh.private_notice_days) then
      raise exception 'Private sessions need % days'' notice', sh.private_notice_days using errcode = '22023';
    end if;
  else
    if not sh.serve_salon then raise exception 'This salon only does private sessions' using errcode = '22023'; end if;
    where_text := '';
  end if;
  select * into q from public.salon_quote(sv, option, addons);
  if starts < now() + interval '1 hour' then raise exception 'Choose a time at least 1 hour from now' using errcode = '22023'; end if;
  if starts > now() + interval '15 days' then raise exception 'You can book up to 14 days ahead' using errcode = '22023'; end if;
  local_start := starts at time zone 'Africa/Johannesburg';
  if extract(minute from local_start)::integer not in (0, 30) or extract(second from local_start) <> 0 then raise exception 'Choose one of the times shown' using errcode = '22023'; end if;
  h := public.salon_hours(sh) -> extract(dow from local_start)::text;
  e := starts + make_interval(mins => q.minutes);
  if h is null or jsonb_typeof(h) = 'null'
     or local_start::time < (h->>0)::time
     or (e at time zone 'Africa/Johannesburg') > (local_start::date + (h->>1)::time) then
    raise exception 'The salon is closed then. Choose one of the times shown' using errcode = '22023';
  end if;
  select count(*), max(starts_at) into missed, last_missed from public.salon_bookings
   where shop_id = sh.id and client_id = me and status = 'no_show' and starts_at > now() - interval '90 days';
  -- The salon decides how long the block lasts (0 = this salon never blocks).
  if sh.no_show_block_days > 0 and missed >= 4 and last_missed > now() - make_interval(days => sh.no_show_block_days) then
    raise exception 'You missed 4 bookings at this salon without cancelling, so you can book here again from %', to_char((last_missed + make_interval(days => sh.no_show_block_days)) at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and status in ('booked', 'requested') and starts_at > now()) >= 10 then
    raise exception 'You have 10 bookings coming up. Wait for one to pass first' using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and shop_id = sh.id and status in ('booked', 'requested') and starts_at > now()) >= 3 then
    raise exception 'You have 3 bookings coming up at this salon already' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(sh.id::text));
  select * into pick from public.salon_pick_stylist(sh.id, stylist, starts, e + make_interval(mins => sv.after_minutes), sv.stylist_ids);
  if not pick.ok then raise exception 'Someone just booked that time. Choose another' using errcode = '22023'; end if;
  insert into public.salon_bookings (shop_id, service_id, stylist_id, client_id, client_name, service_name, stylist_name, minutes, price_cents,
    starts_at, ends_at, busy_until, note, status, option_name, addon_names, kind, place, fee_cents)
  values (sh.id, sv.id, pick.stylist, me, who, sv.name, coalesce((select name from public.salon_stylists where id = pick.stylist), ''), q.minutes,
    q.price_cents + case when private then sh.private_fee_cents else 0 end,
    starts, e, e + make_interval(mins => sv.after_minutes), btrim(coalesce(note, '')),
    case when private then 'requested' else 'booked' end, q.option_name, q.addon_names,
    case when private then 'private' else 'salon' end, where_text, case when private then sh.private_fee_cents else 0 end)
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.book_salon(uuid, timestamptz, uuid, text, text, text, text[], boolean, text) from public, anon;
grant execute on function public.book_salon(uuid, timestamptz, uuid, text, text, text, text[], boolean, text) to authenticated;
