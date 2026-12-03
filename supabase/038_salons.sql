-- 038: salons. A shop can be a salon: it lists services (time and price),
-- stylists and opening hours, and clients book a time for free and pay the
-- salon on the day. Salons pay Pluger monthly to advertise (Basic, Featured,
-- Premium); admins set the prices. Pluger takes no cut on services; products
-- a salon sells work like any shop's (14%).
-- Times are South African (Africa/Johannesburg). Run once after 037. Safe to run again.

-- ---------------------------------------------------------------- shops
alter table public.shops add column if not exists kind text not null default 'shop';
alter table public.shops drop constraint if exists shops_kind_check;
alter table public.shops add constraint shops_kind_check check (kind in ('shop', 'salon'));
alter table public.shops add column if not exists hours jsonb;
alter table public.shops add column if not exists plan text;
alter table public.shops add column if not exists plan_requested text;
alter table public.shops add column if not exists plan_until timestamptz;
alter table public.shops add column if not exists plan_price_cents integer;
alter table public.shops add column if not exists offer_text text not null default '';
alter table public.shops add column if not exists offer_at timestamptz;
alter table public.shops drop constraint if exists shops_plan_check;
alter table public.shops add constraint shops_plan_check check (
  (plan is null or plan in ('basic', 'featured', 'premium'))
  and (plan_requested is null or plan_requested in ('basic', 'featured', 'premium'))
  and char_length(offer_text) <= 140
);

-- Opening hours: {"0": null, "1": ["08:00", "17:00"], ...}, 0 = Sunday. null = closed.
create or replace function public.salon_hours_ok(h jsonb)
returns boolean language plpgsql immutable set search_path = '' as $$
declare k text; v jsonb;
begin
  if h is null then return true; end if;
  if jsonb_typeof(h) <> 'object' then return false; end if;
  for k, v in select * from jsonb_each(h) loop
    if k not in ('0', '1', '2', '3', '4', '5', '6') then return false; end if;
    if jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) <> 'array' or jsonb_array_length(v) <> 2 then return false; end if;
    if (v->>0) !~ '^([01][0-9]|2[0-3]):[03]0$' or (v->>1) !~ '^([01][0-9]|2[0-3]):[03]0$' or (v->>0) >= (v->>1) then return false; end if;
  end loop;
  return true;
end $$;
alter table public.shops drop constraint if exists shops_hours_check;
alter table public.shops add constraint shops_hours_check check (public.salon_hours_ok(hours));
grant update (kind, hours) on public.shops to authenticated;

create or replace function public.salon_hours(s public.shops)
returns jsonb language sql immutable set search_path = '' as $$
  select coalesce(s.hours, '{"0": null, "1": ["08:00", "17:00"], "2": ["08:00", "17:00"], "3": ["08:00", "17:00"], "4": ["08:00", "17:00"], "5": ["08:00", "17:00"], "6": ["08:00", "17:00"]}'::jsonb);
$$;

-- A salon can take bookings while its plan is paid, plus 3 days' grace.
create or replace function public.salon_open_for_bookings(s public.shops)
returns boolean language sql stable set search_path = '' as $$
  select s.kind = 'salon' and s.status = 'approved' and s.plan is not null and s.plan_until is not null and s.plan_until > now() - interval '3 days';
$$;

-- ---------------------------------------------------------------- services and stylists
create table if not exists public.salon_services (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 60),
  category text not null check (category in ('Braids', 'Natural hair', 'Relaxed hair', 'Barber', 'Nails', 'Lashes and brows', 'Makeup', 'Other')),
  minutes integer not null check (minutes between 15 and 600 and minutes % 15 = 0),
  price_cents integer not null check (price_cents between 0 and 10000000),
  note text not null default '' check (char_length(note) <= 80),
  hidden boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists salon_services_shop on public.salon_services (shop_id);
alter table public.salon_services enable row level security;

create table if not exists public.salon_stylists (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 30),
  created_at timestamptz not null default now()
);
create index if not exists salon_stylists_shop on public.salon_stylists (shop_id);
alter table public.salon_stylists enable row level security;

create or replace function public.owns_shop(shop uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.shops where id = shop and owner_id = auth.uid());
$$;
revoke all on function public.owns_shop(uuid) from public, anon;
grant execute on function public.owns_shop(uuid) to authenticated;

drop policy if exists "See services of open salons" on public.salon_services;
create policy "See services of open salons" on public.salon_services for select to anon, authenticated
  using ((not hidden and exists (select 1 from public.shops s where s.id = shop_id and s.status = 'approved')) or public.owns_shop(shop_id) or public.is_admin());
drop policy if exists "Owners add services" on public.salon_services;
create policy "Owners add services" on public.salon_services for insert to authenticated with check (public.owns_shop(shop_id));
drop policy if exists "Owners change services" on public.salon_services;
create policy "Owners change services" on public.salon_services for update to authenticated using (public.owns_shop(shop_id)) with check (public.owns_shop(shop_id));
drop policy if exists "Owners remove services" on public.salon_services;
create policy "Owners remove services" on public.salon_services for delete to authenticated using (public.owns_shop(shop_id));
revoke all on public.salon_services from anon, authenticated;
grant select on public.salon_services to anon, authenticated;
grant insert (shop_id, name, category, minutes, price_cents, note, hidden) on public.salon_services to authenticated;
grant update (name, category, minutes, price_cents, note, hidden) on public.salon_services to authenticated;
grant delete on public.salon_services to authenticated;

drop policy if exists "See stylists of open salons" on public.salon_stylists;
create policy "See stylists of open salons" on public.salon_stylists for select to anon, authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.status = 'approved') or public.owns_shop(shop_id) or public.is_admin());
drop policy if exists "Owners add stylists" on public.salon_stylists;
create policy "Owners add stylists" on public.salon_stylists for insert to authenticated with check (public.owns_shop(shop_id));
drop policy if exists "Owners change stylists" on public.salon_stylists;
create policy "Owners change stylists" on public.salon_stylists for update to authenticated using (public.owns_shop(shop_id)) with check (public.owns_shop(shop_id));
drop policy if exists "Owners remove stylists" on public.salon_stylists;
create policy "Owners remove stylists" on public.salon_stylists for delete to authenticated using (public.owns_shop(shop_id));
revoke all on public.salon_stylists from anon, authenticated;
grant select on public.salon_stylists to anon, authenticated;
grant insert (shop_id, name) on public.salon_stylists to authenticated;
grant update (name) on public.salon_stylists to authenticated;
grant delete on public.salon_stylists to authenticated;

-- Up to 40 services and 15 stylists per salon.
create or replace function public.salon_limits()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'salon_services' and (select count(*) from public.salon_services where shop_id = new.shop_id) >= 40 then
    raise exception 'A salon can list up to 40 services' using errcode = '22023';
  end if;
  if tg_table_name = 'salon_stylists' and (select count(*) from public.salon_stylists where shop_id = new.shop_id) >= 15 then
    raise exception 'A salon can list up to 15 stylists' using errcode = '22023';
  end if;
  return new;
end $$;
revoke all on function public.salon_limits() from public, anon, authenticated;
drop trigger if exists salon_services_limit on public.salon_services;
create trigger salon_services_limit before insert on public.salon_services for each row execute function public.salon_limits();
drop trigger if exists salon_stylists_limit on public.salon_stylists;
create trigger salon_stylists_limit before insert on public.salon_stylists for each row execute function public.salon_limits();

-- ---------------------------------------------------------------- bookings
create table if not exists public.salon_bookings (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  service_id uuid references public.salon_services (id) on delete set null,
  stylist_id uuid references public.salon_stylists (id) on delete set null,
  client_id uuid references auth.users (id) on delete cascade,      -- null: time the salon blocked
  client_name text not null default '' check (char_length(client_name) <= 40),
  service_name text not null default '' check (char_length(service_name) <= 60),
  stylist_name text not null default '' check (char_length(stylist_name) <= 30),
  minutes integer not null check (minutes between 15 and 720),
  price_cents integer not null default 0,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  note text not null default '' check (char_length(note) <= 140),
  status text not null default 'booked' check (status in ('booked', 'arrived', 'no_show', 'cancelled', 'blocked')),
  cancelled_by text check (cancelled_by in ('client', 'salon')),
  created_at timestamptz not null default now(),
  check (ends_at > starts_at)
);
create index if not exists salon_bookings_shop_time on public.salon_bookings (shop_id, starts_at);
create index if not exists salon_bookings_client on public.salon_bookings (client_id, starts_at);
create index if not exists salon_bookings_service on public.salon_bookings (service_id);
create index if not exists salon_bookings_stylist on public.salon_bookings (stylist_id);
alter table public.salon_bookings enable row level security;
drop policy if exists "Clients and salons see their bookings" on public.salon_bookings;
create policy "Clients and salons see their bookings" on public.salon_bookings for select to authenticated
  using (client_id = auth.uid() or public.owns_shop(shop_id) or public.is_admin());
revoke all on public.salon_bookings from anon, authenticated;
grant select on public.salon_bookings to authenticated;

-- Is a stylist (or, with no stylists, the salon) busy between s and e?
create or replace function public.salon_busy(shop uuid, stylist uuid, s timestamptz, e timestamptz)
returns boolean language sql stable set search_path = '' as $$
  select exists (
    select 1 from public.salon_bookings b
     where b.shop_id = shop and b.status in ('booked', 'arrived', 'blocked')
       and b.starts_at < e and b.ends_at > s
       and (b.stylist_id is null or b.stylist_id = stylist)
  );
$$;
revoke all on function public.salon_busy(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- The first stylist free for the whole time (null stylist when the salon lists none);
-- ok is false when nobody is free.
create or replace function public.salon_pick_stylist(shop uuid, wanted uuid, s timestamptz, e timestamptz, out stylist uuid, out ok boolean)
language plpgsql stable set search_path = '' as $$
declare st record;
begin
  ok := false; stylist := null;
  if not exists (select 1 from public.salon_stylists where shop_id = shop) then
    ok := not public.salon_busy(shop, null, s, e); return;
  end if;
  for st in select id from public.salon_stylists where shop_id = shop and (wanted is null or id = wanted) order by name, id loop
    if not public.salon_busy(shop, st.id, s, e) then stylist := st.id; ok := true; return; end if;
  end loop;
end $$;
revoke all on function public.salon_pick_stylist(uuid, uuid, timestamptz, timestamptz) from public, anon, authenticated;

-- Start times for a service on one day, every 30 minutes, and whether each is free.
create or replace function public.salon_free_times(service uuid, day date, stylist uuid default null)
returns table (slot text, is_free boolean) language plpgsql stable security definer set search_path = '' as $$
declare
  sv record; sh public.shops; h jsonb; t time; close_t time; s timestamptz; e timestamptz; pick record;
begin
  select * into sv from public.salon_services where id = service and not hidden;
  if sv is null then return; end if;
  select * into sh from public.shops where id = sv.shop_id;
  if not public.salon_open_for_bookings(sh) then return; end if;
  h := public.salon_hours(sh) -> extract(dow from day)::text;
  if h is null or jsonb_typeof(h) = 'null' then return; end if;
  t := (h->>0)::time; close_t := (h->>1)::time;
  while t + make_interval(mins => sv.minutes) <= close_t and t + make_interval(mins => sv.minutes) > t loop
    s := (day + t) at time zone 'Africa/Johannesburg';
    e := s + make_interval(mins => sv.minutes);
    if s < now() + interval '1 hour' or s > now() + interval '15 days' then
      slot := to_char(t, 'HH24:MI'); is_free := false;
    else
      select * into pick from public.salon_pick_stylist(sv.shop_id, stylist, s, e);
      slot := to_char(t, 'HH24:MI'); is_free := pick.ok;
    end if;
    return next;
    t := t + interval '30 minutes';
  end loop;
end $$;
revoke all on function public.salon_free_times(uuid, date, uuid) from public;
grant execute on function public.salon_free_times(uuid, date, uuid) to anon, authenticated;

create or replace function public.book_salon(service uuid, starts timestamptz, stylist uuid, client_name text, note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid(); sv record; sh public.shops; h jsonb; local_start timestamp; e timestamptz; pick record;
  missed integer; last_missed timestamptz; new_id uuid; who text := btrim(coalesce(client_name, ''));
begin
  if me is null then raise exception 'Log in to book' using errcode = '42501'; end if;
  if char_length(who) < 2 or char_length(who) > 40 then raise exception 'Enter your name (2 to 40 letters)' using errcode = '22023'; end if;
  if char_length(coalesce(note, '')) > 140 then raise exception 'Keep the note under 140 characters' using errcode = '22023'; end if;
  select * into sv from public.salon_services where id = service and not hidden;
  if sv is null then raise exception 'This service is no longer offered' using errcode = '22023'; end if;
  select * into sh from public.shops where id = sv.shop_id;
  if not public.salon_open_for_bookings(sh) then raise exception 'This salon is not taking bookings on Pluger right now' using errcode = '22023'; end if;
  if sh.owner_id = me then raise exception 'You can''t book your own salon. Use "Block a time" instead' using errcode = '22023'; end if;
  if starts < now() + interval '1 hour' then raise exception 'Choose a time at least 1 hour from now' using errcode = '22023'; end if;
  if starts > now() + interval '15 days' then raise exception 'You can book up to 14 days ahead' using errcode = '22023'; end if;
  local_start := starts at time zone 'Africa/Johannesburg';
  if extract(minute from local_start)::integer not in (0, 30) or extract(second from local_start) <> 0 then raise exception 'Choose one of the times shown' using errcode = '22023'; end if;
  h := public.salon_hours(sh) -> extract(dow from local_start)::text;
  e := starts + make_interval(mins => sv.minutes);
  if h is null or jsonb_typeof(h) = 'null'
     or local_start::time < (h->>0)::time
     or (e at time zone 'Africa/Johannesburg') > (local_start::date + (h->>1)::time) then
    raise exception 'The salon is closed then. Choose one of the times shown' using errcode = '22023';
  end if;
  -- Two missed bookings here in 90 days: no new bookings here for 30 days after the last.
  select count(*), max(starts_at) into missed, last_missed from public.salon_bookings
   where shop_id = sh.id and client_id = me and status = 'no_show' and starts_at > now() - interval '90 days';
  if missed >= 2 and last_missed > now() - interval '30 days' then
    raise exception 'You missed 2 bookings at this salon without cancelling, so you can book here again from %', to_char((last_missed + interval '30 days') at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and status = 'booked' and starts_at > now()) >= 10 then
    raise exception 'You have 10 bookings coming up. Wait for one to pass first' using errcode = '22023';
  end if;
  if (select count(*) from public.salon_bookings where client_id = me and shop_id = sh.id and status = 'booked' and starts_at > now()) >= 3 then
    raise exception 'You have 3 bookings coming up at this salon already' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtext(sh.id::text));
  select * into pick from public.salon_pick_stylist(sh.id, stylist, starts, e);
  if not pick.ok then raise exception 'Someone just booked that time. Choose another' using errcode = '22023'; end if;
  insert into public.salon_bookings (shop_id, service_id, stylist_id, client_id, client_name, service_name, stylist_name, minutes, price_cents, starts_at, ends_at, note)
  values (sh.id, sv.id, pick.stylist, me, who, sv.name, coalesce((select name from public.salon_stylists where id = pick.stylist), ''), sv.minutes, sv.price_cents, starts, e, btrim(coalesce(note, '')))
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.book_salon(uuid, timestamptz, uuid, text, text) from public, anon;
grant execute on function public.book_salon(uuid, timestamptz, uuid, text, text) to authenticated;

-- Clients cancel up to 24 hours before; the salon can cancel any time.
create or replace function public.cancel_salon_booking(booking uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare b record; sh record;
begin
  select * into b from public.salon_bookings where id = booking for update;
  if b is null then raise exception 'Booking not found' using errcode = '22023'; end if;
  select * into sh from public.shops where id = b.shop_id;
  if sh.owner_id = auth.uid() then
    if b.status = 'blocked' then delete from public.salon_bookings where id = booking; return; end if;
    if b.status <> 'booked' then raise exception 'This booking is %', replace(b.status, '_', ' ') using errcode = '22023'; end if;
    update public.salon_bookings set status = 'cancelled', cancelled_by = 'salon' where id = booking;
    return;
  end if;
  if b.client_id is distinct from auth.uid() then raise exception 'Not your booking' using errcode = '42501'; end if;
  if b.status <> 'booked' then raise exception 'This booking is %', replace(b.status, '_', ' ') using errcode = '22023'; end if;
  if b.starts_at < now() + interval '24 hours' then
    raise exception 'It''s less than 24 hours before, so cancel by calling the salon on %', sh.phone using errcode = '22023';
  end if;
  update public.salon_bookings set status = 'cancelled', cancelled_by = 'client' where id = booking;
end $$;
revoke all on function public.cancel_salon_booking(uuid) from public, anon;
grant execute on function public.cancel_salon_booking(uuid) to authenticated;

-- The salon marks a client as arrived or not come (from an hour before the time).
create or replace function public.mark_salon_booking(booking uuid, new_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare b record;
begin
  select * into b from public.salon_bookings where id = booking for update;
  if b is null or not public.owns_shop(b.shop_id) then raise exception 'Not your salon''s booking' using errcode = '42501'; end if;
  if new_status not in ('booked', 'arrived', 'no_show') or b.status not in ('booked', 'arrived', 'no_show') then raise exception 'This booking can''t be changed' using errcode = '22023'; end if;
  if new_status in ('arrived', 'no_show') and b.starts_at > now() + interval '1 hour' then raise exception 'You can mark this from an hour before the time' using errcode = '22023'; end if;
  update public.salon_bookings set status = new_status where id = booking;
end $$;
revoke all on function public.mark_salon_booking(uuid, text) from public, anon;
grant execute on function public.mark_salon_booking(uuid, text) to authenticated;

-- The salon blocks a time (a walk-in, a break). No stylist = the whole salon.
create or replace function public.block_salon_time(starts timestamptz, minutes integer, stylist uuid, note text default '')
returns uuid language plpgsql security definer set search_path = '' as $$
declare sh record; new_id uuid;
begin
  select * into sh from public.shops where owner_id = auth.uid() and kind = 'salon';
  if sh is null then raise exception 'Only salons can block times' using errcode = '42501'; end if;
  if minutes is null or minutes < 15 or minutes > 720 then raise exception 'Choose 15 minutes to 12 hours' using errcode = '22023'; end if;
  if starts < now() - interval '1 day' or starts > now() + interval '60 days' then raise exception 'Choose a time in the next 60 days' using errcode = '22023'; end if;
  if stylist is not null and not exists (select 1 from public.salon_stylists where id = stylist and shop_id = sh.id) then raise exception 'Choose one of your stylists' using errcode = '22023'; end if;
  insert into public.salon_bookings (shop_id, stylist_id, client_id, service_name, stylist_name, minutes, starts_at, ends_at, note, status)
  values (sh.id, stylist, null, 'Blocked', coalesce((select name from public.salon_stylists where id = stylist), ''), minutes, starts, starts + make_interval(mins => minutes), left(btrim(coalesce(note, '')), 140), 'blocked')
  returning id into new_id;
  return new_id;
end $$;
revoke all on function public.block_salon_time(timestamptz, integer, uuid, text) from public, anon;
grant execute on function public.block_salon_time(timestamptz, integer, uuid, text) to authenticated;

-- ---------------------------------------------------------------- plans
alter table public.app_settings add column if not exists salon_basic_cents integer check (salon_basic_cents between 0 and 10000000);
alter table public.app_settings add column if not exists salon_featured_cents integer check (salon_featured_cents between 0 and 10000000);
alter table public.app_settings add column if not exists salon_premium_cents integer check (salon_premium_cents between 0 and 10000000);
alter table public.app_settings add column if not exists salon_featured_spots integer not null default 10 check (salon_featured_spots between 1 and 1000);
alter table public.app_settings add column if not exists salon_premium_spots integer not null default 3 check (salon_premium_spots between 1 and 100);
alter table public.app_settings add column if not exists salon_prices_changed_at timestamptz;

create table if not exists public.salon_plan_payments (
  id uuid primary key default gen_random_uuid(),
  shop_id uuid not null references public.shops (id) on delete cascade,
  plan text not null check (plan in ('basic', 'featured', 'premium')),
  amount_cents integer not null,
  method text not null check (method in ('admin', 'test')),
  paid_until timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists salon_plan_payments_shop on public.salon_plan_payments (shop_id, created_at desc);
alter table public.salon_plan_payments enable row level security;
drop policy if exists "Salons and admins see plan payments" on public.salon_plan_payments;
create policy "Salons and admins see plan payments" on public.salon_plan_payments for select to authenticated using (public.owns_shop(shop_id) or public.is_admin());
revoke all on public.salon_plan_payments from anon, authenticated;
grant select on public.salon_plan_payments to authenticated;

create or replace function public.salon_plan_prices()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('basic', salon_basic_cents, 'featured', salon_featured_cents, 'premium', salon_premium_cents,
    'featured_spots', salon_featured_spots, 'premium_spots', salon_premium_spots, 'test_payments', test_payments)
  from public.app_settings limit 1;
$$;
grant execute on function public.salon_plan_prices() to anon, authenticated;

create or replace function public.set_salon_plan_prices(basic integer, featured integer, premium integer, featured_spots integer, premium_spots integer)
returns void language plpgsql security definer set search_path = '' as $$
declare old record;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if coalesce(basic, 0) < 0 or coalesce(featured, 0) < 0 or coalesce(premium, 0) < 0
     or greatest(coalesce(basic, 0), coalesce(featured, 0), coalesce(premium, 0)) > 10000000 then
    raise exception 'Enter prices from R0 to R100 000' using errcode = '22023';
  end if;
  if featured_spots is null or featured_spots < 1 or featured_spots > 1000 or premium_spots is null or premium_spots < 1 or premium_spots > 100 then
    raise exception 'Enter 1 to 1000 Featured spots and 1 to 100 Premium spots' using errcode = '22023';
  end if;
  select * into old from public.app_settings limit 1;
  update public.app_settings set salon_basic_cents = basic, salon_featured_cents = featured, salon_premium_cents = premium,
    salon_featured_spots = featured_spots, salon_premium_spots = premium_spots,
    salon_prices_changed_at = case when (old.salon_basic_cents, old.salon_featured_cents, old.salon_premium_cents) is distinct from (basic, featured, premium)
                                   then now() else old.salon_prices_changed_at end;
end $$;
revoke all on function public.set_salon_plan_prices(integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.set_salon_plan_prices(integer, integer, integer, integer, integer) to authenticated;

-- A salon owner picks a plan (paid next). Featured: up to N per city; Premium: up to M per city.
create or replace function public.choose_salon_plan(new_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; price integer; spots integer; taken integer;
begin
  select * into sh from public.shops where owner_id = auth.uid();
  if sh is null or sh.kind <> 'salon' then raise exception 'Turn on salon bookings first' using errcode = '22023'; end if;
  if new_plan not in ('basic', 'featured', 'premium') then raise exception 'Choose Basic, Featured or Premium' using errcode = '22023'; end if;
  select * into st from public.app_settings limit 1;
  price := case new_plan when 'basic' then st.salon_basic_cents when 'featured' then st.salon_featured_cents else st.salon_premium_cents end;
  if price is null then raise exception 'Pluger hasn''t set a price for this plan yet' using errcode = '22023'; end if;
  if new_plan in ('featured', 'premium') then
    spots := case new_plan when 'featured' then st.salon_featured_spots else st.salon_premium_spots end;
    select count(*) into taken from public.shops s
     where s.id <> sh.id and s.kind = 'salon' and lower(btrim(s.city)) = lower(btrim(sh.city))
       and (s.plan_requested = new_plan or (s.plan = new_plan and s.plan_until > now()));
    if taken >= spots then
      raise exception '% is full in % (% salons). Choose another plan for now', initcap(new_plan), sh.city, spots using errcode = '22023';
    end if;
  end if;
  update public.shops set plan_requested = new_plan where id = sh.id;
end $$;
revoke all on function public.choose_salon_plan(text) from public, anon;
grant execute on function public.choose_salon_plan(text) to authenticated;

-- One month paid. Salons already paying keep their price for 30 days after a price change.
create or replace function public.salon_plan_paid(shop uuid, how text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; p text; price integer; until timestamptz;
begin
  select * into sh from public.shops where id = shop for update;
  p := coalesce(sh.plan_requested, sh.plan);
  if p is null then raise exception 'This salon hasn''t chosen a plan' using errcode = '22023'; end if;
  select * into st from public.app_settings limit 1;
  price := case p when 'basic' then st.salon_basic_cents when 'featured' then st.salon_featured_cents else st.salon_premium_cents end;
  if price is null then raise exception 'Set a price for this plan first' using errcode = '22023'; end if;
  if sh.plan = p and sh.plan_price_cents is not null and sh.plan_until > now() - interval '3 days'
     and st.salon_prices_changed_at is not null and st.salon_prices_changed_at > now() - interval '30 days' then
    price := sh.plan_price_cents;
  end if;
  until := greatest(coalesce(sh.plan_until, now()), now()) + interval '1 month';
  update public.shops set plan = p, plan_requested = null, plan_until = until, plan_price_cents = price where id = shop;
  insert into public.salon_plan_payments (shop_id, plan, amount_cents, method, paid_until) values (shop, p, price, how, until);
  return until;
end $$;
revoke all on function public.salon_plan_paid(uuid, text) from public, anon, authenticated;

create or replace function public.mark_salon_plan_paid(shop uuid)
returns timestamptz language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return public.salon_plan_paid(shop, 'admin');
end $$;
revoke all on function public.mark_salon_plan_paid(uuid) from public, anon;
grant execute on function public.mark_salon_plan_paid(uuid) to authenticated;

create or replace function public.pay_salon_plan_test()
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare sh record;
begin
  if not (select test_payments from public.app_settings limit 1) then raise exception 'Test payments are off' using errcode = '22023'; end if;
  select * into sh from public.shops where owner_id = auth.uid() and kind = 'salon';
  if sh is null then raise exception 'Turn on salon bookings first' using errcode = '22023'; end if;
  return public.salon_plan_paid(sh.id, 'test');
end $$;
revoke all on function public.pay_salon_plan_test() from public, anon;
grant execute on function public.pay_salon_plan_test() to authenticated;

-- Premium: one offer a week, shown on the salon page and in the Home banner.
create or replace function public.set_salon_offer(offer text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; t text := btrim(coalesce(offer, ''));
begin
  select * into sh from public.shops where owner_id = auth.uid() and kind = 'salon';
  if sh is null then raise exception 'Turn on salon bookings first' using errcode = '22023'; end if;
  if t = '' then update public.shops set offer_text = '' where id = sh.id; return; end if;
  if not (sh.plan = 'premium' and sh.plan_until > now()) then raise exception 'Offers come with the Premium plan' using errcode = '22023'; end if;
  if char_length(t) > 140 then raise exception 'Keep the offer under 140 characters' using errcode = '22023'; end if;
  if sh.offer_at is not null and sh.offer_at > now() - interval '7 days' then
    raise exception 'One offer a week: you can post a new one from %', to_char((sh.offer_at + interval '7 days') at time zone 'Africa/Johannesburg', 'DD Mon') using errcode = '22023';
  end if;
  update public.shops set offer_text = t, offer_at = now() where id = sh.id;
end $$;
revoke all on function public.set_salon_offer(text) from public, anon;
grant execute on function public.set_salon_offer(text) to authenticated;
