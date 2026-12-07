-- Sprint 29: runner rewards are for running, not walking.
-- A run now has to average 9:00 per km or faster to count for rewards (it was 15:00), the
-- same limit as the scoreboard (059). Everything else is as in 056: started with the shoe's
-- tag, GPS, at least 1 km, a real path, saved within a day, at most 42.2 km a day.
-- Safe to run again.

create or replace function public.reward_metres(runner uuid, month_start timestamptz)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(day_m), 0)::integer from (
    select least(sum(r.distance_m), 42200) as day_m
    from public.runs r
    where r.user_id = runner and r.source = 'gps' and r.tagged
      and r.started_at >= month_start and r.started_at < month_start + interval '1 month'
      and r.distance_m >= 1000
      and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 540
      and jsonb_array_length(r.path) >= 10
      and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours'
    group by (r.started_at at time zone 'Africa/Johannesburg')::date
  ) days;
$$;
revoke all on function public.reward_metres(uuid, timestamptz) from public, anon, authenticated;
