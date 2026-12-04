-- 041: salons, built out.
--   * Services: what's included, up to 3 photos of real work, a price type
--     (fixed, "from", free consultation), extra time after (clean-up), options
--     (Short / Medium / Long, each with its own time and price), add-ons
--     (extra price and time), which stylists do it, and an online-booking switch.
--   * Salon details: area, WhatsApp, whether clients come to the salon,
--     private sessions on request (where, areas, extra fee, notice), how
--     clients can pay, and good-to-know tags. The street address is private:
--     only the owner, admins and clients with a booking see it.
--   * Bookings: the chosen option and add-ons, the buffer after, and private
--     session requests the salon accepts or declines.
-- Nothing is delivered for a salon. Run once after 040. Safe to run again.

-- ---------------------------------------------------------------- services
alter table public.salon_services add column if not exists description text not null default '';
alter table public.salon_services add column if not exists photos text[] not null default '{}';
alter table public.salon_services add column if not exists price_type text not null default 'fixed';
alter table public.salon_services add column if not exists after_minutes integer not null default 0;
alter table public.salon_services add column if not exists options jsonb not null default '[]'::jsonb;
alter table public.salon_services add column if not exists addons jsonb not null default '[]'::jsonb;
alter table public.salon_services add column if not exists stylist_ids uuid[];
alter table public.salon_services add column if not exists bookable boolean not null default true;

-- [{ "name": "Short", "minutes": 240, "price_cents": 55000 }, ...]; add-ons may add 0 minutes.
create or replace function public.salon_extras_ok(list jsonb, min_minutes integer)
returns boolean language plpgsql immutable set search_path = '' as $$
declare item jsonb; names text[] := '{}'; n text;
begin
  if list is null or jsonb_typeof(list) <> 'array' or jsonb_array_length(list) > 8 then return false; end if;
  for item in select * from jsonb_array_elements(list) loop
    if jsonb_typeof(item) <> 'object' or jsonb_typeof(item->'minutes') <> 'number' or jsonb_typeof(item->'price_cents') <> 'number' then return false; end if;
    n := btrim(coalesce(item->>'name', ''));
    if char_length(n) < 1 or char_length(n) > 40 or n <> (item->>'name') or lower(n) = any (names) then return false; end if;
    names := names || lower(n);
    if (item->>'minutes')::numeric <> floor((item->>'minutes')::numeric) or (item->>'minutes')::integer < min_minutes
       or (item->>'minutes')::integer > 600 or (item->>'minutes')::integer % 15 <> 0 then return false; end if;
    if (item->>'price_cents')::numeric <> floor((item->>'price_cents')::numeric) or (item->>'price_cents')::bigint < 0 or (item->>'price_cents')::bigint > 10000000 then return false; end if;
  end loop;
  return true;
end $$;

alter table public.salon_services drop constraint if exists salon_services_more_check;
alter table public.salon_services add constraint salon_services_more_check check (
  char_length(description) <= 300
  and cardinality(photos) <= 3
  and price_type in ('fixed', 'from', 'free')
  and after_minutes in (0, 5, 10, 15, 30, 45, 60)
  and public.salon_extras_ok(options, 15)
  and public.salon_extras_ok(addons, 0)
  and (stylist_ids is null or cardinality(stylist_ids) between 1 and 15)
);
grant insert (description, photos, price_type, after_minutes, options, addons, stylist_ids, bookable) on public.salon_services to authenticated;
grant update (description, photos, price_type, after_minutes, options, addons, stylist_ids, bookable) on public.salon_services to authenticated;

-- ---------------------------------------------------------------- salon details
alter table public.shops add column if not exists area text not null default '';
alter table public.shops add column if not exists whatsapp text not null default '';
alter table public.shops add column if not exists serve_salon boolean not null default true;
alter table public.shops add column if not exists private_on boolean not null default false;
alter table public.shops add column if not exists private_where text not null default 'client';
alter table public.shops add column if not exists private_areas text not null default '';
alter table public.shops add column if not exists private_fee_cents integer not null default 0;
alter table public.shops add column if not exists private_notice_days integer not null default 2;
alter table public.shops add column if not exists pay_methods text[] not null default '{cash}';
alter table public.shops add column if not exists extras text[] not null default '{}';
alter table public.shops drop constraint if exists shops_salon_details_check;
alter table public.shops add constraint shops_salon_details_check check (
  char_length(area) <= 60 and char_length(whatsapp) <= 20
  and (serve_salon or private_on)
  and private_where in ('client', 'closed')
  and char_length(private_areas) <= 140
  and private_fee_cents between 0 and 1000000
  and private_notice_days between 0 and 14
  and pay_methods <@ array['cash', 'card', 'eft'] and cardinality(pay_methods) >= 1
  and extras <@ array['parking', 'wheelchair', 'kids', 'wifi', 'women_only', 'men_only']
);
grant update (area, whatsapp, serve_salon, private_on, private_where, private_areas, private_fee_cents, private_notice_days, pay_methods, extras) on public.shops to authenticated;

-- The street address: only the owner, admins and clients with a booking there.
create table if not exists public.salon_addresses (
  shop_id uuid primary key references public.shops (id) on delete cascade,
  street text not null default '' check (char_length(street) <= 120),
  landmark text not null default '' check (char_length(landmark) <= 120),
  updated_at timestamptz not null default now()
);
alter table public.salon_addresses enable row level security;

create or replace function public.has_salon_booking(shop uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.salon_bookings b where b.shop_id = shop and b.client_id = auth.uid() and b.status in ('booked', 'arrived'));
$$;
revoke all on function public.has_salon_booking(uuid) from public, anon;
grant execute on function public.has_salon_booking(uuid) to authenticated;

drop policy if exists "Owners, admins and booked clients see the address" on public.salon_addresses;
create policy "Owners, admins and booked clients see the address" on public.salon_addresses for select to authenticated
  using (public.owns_shop(shop_id) or public.is_admin() or public.has_salon_booking(shop_id));
drop policy if exists "Owners add their address" on public.salon_addresses;
create policy "Owners add their address" on public.salon_addresses for insert to authenticated with check (public.owns_shop(shop_id));
drop policy if exists "Owners change their address" on public.salon_addresses;
create policy "Owners change their address" on public.salon_addresses for update to authenticated using (public.owns_shop(shop_id)) with check (public.owns_shop(shop_id));
revoke all on public.salon_addresses from anon, authenticated;
grant select on public.salon_addresses to authenticated;
grant insert (shop_id, street, landmark) on public.salon_addresses to authenticated;
grant update (street, landmark) on public.salon_addresses to authenticated;

-- ---------------------------------------------------------------- bookings
alter table public.salon_bookings add column if not exists option_name text not null default '';
alter table public.salon_bookings add column if not exists addon_names text[] not null default '{}';
alter table public.salon_bookings add column if not exists busy_until timestamptz;
alter table public.salon_bookings add column if not exists kind text not null default 'salon';
alter table public.salon_bookings add column if not exists place text not null default '';
alter table public.salon_bookings add column if not exists fee_cents integer not null default 0;
alter table public.salon_bookings drop constraint if exists salon_bookings_status_check;
alter table public.salon_bookings add constraint salon_bookings_status_check
  check (status in ('booked', 'arrived', 'no_show', 'cancelled', 'blocked', 'requested', 'declined'));
alter table public.salon_bookings drop constraint if exists salon_bookings_more_check;
alter table public.salon_bookings add constraint salon_bookings_more_check
  check (kind in ('salon', 'private') and char_length(option_name) <= 40 and char_length(place) <= 160 and fee_cents >= 0);

-- Busy counts the clean-up time after, and private requests waiting for an answer.
create or replace function public.salon_busy(shop uuid, stylist uuid, s timestamptz, e timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.salon_bookings b
     where b.shop_id = shop and b.status in ('booked', 'arrived', 'blocked', 'requested')
       and b.starts_at < e and coalesce(b.busy_until, b.ends_at) > s
       and (b.stylist_id is null or b.stylist_id = stylist)
  );
$$;

-- The first free stylist among those who do the service (allowed null = everyone).
drop function if exists public.salon_pick_stylist(uuid, uuid, timestamptz, timestamptz);
create or replace function public.salon_pick_stylist(shop uuid, wanted uuid, s timestamptz, e timestamptz, allowed uuid[], out stylist uuid, out ok boolean)
language plpgsql stable set search_path = '' as $$
declare st record;
begin
  ok := false; stylist := null;
  if not exists (select 1 from public.salon_stylists where shop_id = shop) then
    ok := not public.salon_busy(shop, null, s, e); return;
  end if;
  for st in select id from public.salon_stylists
             where shop_id = shop and (wanted is null or id = wanted)
               and (allowed is null or id = any (allowed)
                    or not exists (select 1 from public.salon_stylists x where x.shop_id = shop and x.id = any (allowed)))
             order by name, id loop
    if not public.salon_busy(shop, st.id, s, e) then stylist := st.id; ok := true; return; end if;
  end loop;
end $$;
revoke all on function public.salon_pick_stylist(uuid, uuid, timestamptz, timestamptz, uuid[]) from public, anon, authenticated;

-- Time and price for a service with the chosen option and add-ons.
create or replace function public.salon_quote(sv public.salon_services, option text, addons text[], out minutes integer, out price_cents integer, out option_name text, out addon_names text[])
language plpgsql stable set search_path = '' as $$
declare item jsonb; a text;
begin
  minutes := sv.minutes; price_cents := case when sv.price_type = 'free' then 0 else sv.price_cents end; option_name := ''; addon_names := '{}';
  if jsonb_array_length(sv.options) > 0 then
    select o into item from jsonb_array_elements(sv.options) o where o->>'name' = option;
    if item is null then raise exception 'Choose one of the options for %', sv.name using errcode = '22023'; end if;
    minutes := (item->>'minutes')::integer; price_cents := (item->>'price_cents')::integer; option_name := item->>'name';
  end if;
  foreach a in array coalesce(addons, '{}') loop
    select o into item from jsonb_array_elements(sv.addons) o where o->>'name' = a;
    if item is null then raise exception 'That add-on is not offered for %', sv.name using errcode = '22023'; end if;
    if a = any (addon_names) then continue; end if;
    minutes := minutes + (item->>'minutes')::integer; price_cents := price_cents + (item->>'price_cents')::integer; addon_names := addon_names || a;
  end loop;
  if minutes > 720 then raise exception 'That is longer than 12 hours. Choose fewer add-ons' using errcode = '22023'; end if;
end $$;
revoke all on function public.salon_quote(public.salon_services, text, text[]) from public, anon, authenticated;

drop function if exists public.salon_free_times(uuid, date, uuid);
create or replace function public.salon_free_times(service uuid, day date, stylist uuid default null, option text default null, addons text[] default null, private boolean default false)
returns table (slot text, is_free boolean) language plpgsql stable security definer set search_path = '' as $$
declare
  sv public.salon_services; sh public.shops; h jsonb; t time; close_t time; s timestamptz; e timestamptz; pick record; q record; earliest timestamptz;
begin
  select * into sv from public.salon_services where id = service and not hidden and bookable;
  if sv is null then return; end if;
  select * into sh from public.shops where id = sv.shop_id;
  if not public.salon_open_for_bookings(sh) then return; end if;
  if (private and not sh.private_on) or (not private and not sh.serve_salon) then return; end if;
  begin select * into q from public.salon_quote(sv, option, addons); exception when others then return; end;
  h := public.salon_hours(sh) -> extract(dow from day)::text;
  if h is null or jsonb_typeof(h) = 'null' then return; end if;
  earliest := now() + case when private then make_interval(days => sh.private_notice_days) else interval '1 hour' end;
  t := (h->>0)::time; close_t := (h->>1)::time;
  while t + make_interval(mins => q.minutes) <= close_t and t + make_interval(mins => q.minutes) > t loop
    s := (day + t) at time zone 'Africa/Johannesburg';
    e := s + make_interval(mins => q.minutes + sv.after_minutes);
    if s < earliest or s < now() + interval '1 hour' or s > now() + interval '15 days' then
      slot := to_char(t, 'HH24:MI'); is_free := false;
    else
      select * into pick from public.salon_pick_stylist(sv.shop_id, stylist, s, e, sv.stylist_ids);
      slot := to_char(t, 'HH24:MI'); is_free := pick.ok;
    end if;
    return next;
    t := t + interval '30 minutes';
  end loop;
end $$;
revoke all on function public.salon_free_times(uuid, date, uuid, text, text[], boolean) from public;
grant execute on function public.salon_free_times(uuid, date, uuid, text, text[], boolean) to anon, authenticated;

drop function if exists public.book_salon(uuid, timestamptz, uuid, text, text);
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
  if missed >= 2 and last_missed > now() - interval '30 days' then
    raise exception 'You missed 2 bookings at this salon without cancelling, so you can book here again from %', to_char((last_missed + interval '30 days') at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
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

-- The salon says yes or no to a private session request.
create or replace function public.answer_salon_request(booking uuid, accept boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare b record;
begin
  select * into b from public.salon_bookings where id = booking for update;
  if b is null or not public.owns_shop(b.shop_id) then raise exception 'Not your salon''s booking' using errcode = '42501'; end if;
  if b.status <> 'requested' then raise exception 'This request was already answered' using errcode = '22023'; end if;
  update public.salon_bookings set status = case when accept then 'booked' else 'declined' end where id = booking;
end $$;
revoke all on function public.answer_salon_request(uuid, boolean) from public, anon;
grant execute on function public.answer_salon_request(uuid, boolean) to authenticated;

-- Clients cancel up to 24 hours before (a request not yet answered: any time); the salon any time.
create or replace function public.cancel_salon_booking(booking uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b record; sh record;
begin
  select * into b from public.salon_bookings where id = booking for update;
  if b is null then raise exception 'Booking not found' using errcode = '22023'; end if;
  select * into sh from public.shops where id = b.shop_id;
  if sh.owner_id = auth.uid() then
    if b.status = 'blocked' then delete from public.salon_bookings where id = booking; return; end if;
    if b.status not in ('booked', 'requested') then raise exception 'This booking is %', replace(b.status, '_', ' ') using errcode = '22023'; end if;
    update public.salon_bookings set status = 'cancelled', cancelled_by = 'salon' where id = booking;
    return;
  end if;
  if b.client_id is distinct from auth.uid() then raise exception 'Not your booking' using errcode = '42501'; end if;
  if b.status not in ('booked', 'requested') then raise exception 'This booking is %', replace(b.status, '_', ' ') using errcode = '22023'; end if;
  if b.status = 'booked' and b.starts_at < now() + interval '24 hours' then
    raise exception 'It''s less than 24 hours before, so cancel by calling the salon on %', sh.phone using errcode = '22023';
  end if;
  update public.salon_bookings set status = 'cancelled', cancelled_by = 'client' where id = booking;
end $$;
revoke all on function public.cancel_salon_booking(uuid) from public, anon;
grant execute on function public.cancel_salon_booking(uuid) to authenticated;
