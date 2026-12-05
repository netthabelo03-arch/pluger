-- A salon's exact spot on the map, for Directions.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- Salon details now ask the owner to mark where the salon is (a pin on the map). It is kept
-- with the street address, so, like the address, only the owner, admins and clients with a
-- booking can read it. The booking page's Directions button goes to that exact spot.

alter table public.salon_addresses add column if not exists lat double precision;
alter table public.salon_addresses add column if not exists lng double precision;
alter table public.salon_addresses drop constraint if exists salon_addresses_pin;
-- Both or neither, and inside southern Africa (a slip of the finger elsewhere is refused).
alter table public.salon_addresses add constraint salon_addresses_pin
  check ((lat is null and lng is null) or (lat between -35.5 and -21.5 and lng between 15.5 and 33.5));

grant insert (shop_id, street, landmark, lat, lng) on public.salon_addresses to authenticated;
grant update (street, landmark, lat, lng) on public.salon_addresses to authenticated;
