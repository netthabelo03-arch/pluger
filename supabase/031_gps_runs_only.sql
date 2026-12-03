-- 031: only runs recorded with GPS count; no runs typed in by hand.
-- New runs must come from GPS and carry a route when they have distance.

alter table public.runs drop constraint if exists runs_gps_only;
alter table public.runs add constraint runs_gps_only
  check (source = 'gps' and (distance_m = 0 or jsonb_array_length(path) >= 2)) not valid;
