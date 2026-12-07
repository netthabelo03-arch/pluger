-- Sprint 30: two changes to the Pluger Run scoreboard (059).
--   * A run shorter than 2 minutes never counts on the scoreboard.
--   * Each runner's pace for this week is shown: the time of all their counted runs since Monday
--     (South African time) divided by the distance of those runs.
-- Safe to run again.

create or replace function public.board_runs(from_at timestamptz, to_at timestamptz)
returns table (user_id uuid, started_at timestamptz, distance_m integer, duration_s integer)
language sql stable security definer set search_path = '' as $$
  select r.user_id, r.started_at, r.distance_m, r.duration_s
  from public.runs r
  where r.source = 'gps'
    and r.started_at >= from_at and r.started_at < to_at
    and r.distance_m >= 1000
    and r.duration_s >= 120
    and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 540
    and jsonb_array_length(r.path) >= 10
    and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours';
$$;
revoke all on function public.board_runs(timestamptz, timestamptz) from public, anon, authenticated;

-- The tally gains two columns (this week's metres and seconds), so it is dropped and made again.
drop function if exists public.board_tally(timestamptz, timestamptz);
create or replace function public.board_tally(from_at timestamptz, to_at timestamptz)
returns table (user_id uuid, metres bigint, runs bigint, last_run timestamptz, week_m bigint, week_s bigint)
language sql stable security definer set search_path = '' as $$
  select d.user_id, sum(d.day_m)::bigint, sum(d.n)::bigint, max(d.last_run), coalesce(sum(d.wk_m), 0)::bigint, coalesce(sum(d.wk_s), 0)::bigint
  from (select b.user_id, least(sum(b.distance_m), 42200) as day_m, count(*) as n, max(b.started_at) as last_run,
               sum(b.distance_m) filter (where b.started_at >= w.week_start) as wk_m,
               sum(b.duration_s) filter (where b.started_at >= w.week_start) as wk_s
        from public.board_runs(from_at, to_at) b,
             (select date_trunc('week', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg' as week_start) w
        group by b.user_id, (b.started_at at time zone 'Africa/Johannesburg')::date) d
  group by d.user_id;
$$;
revoke all on function public.board_tally(timestamptz, timestamptz) from public, anon, authenticated;

create or replace function public.crew_board(crew uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; list jsonb;
begin
  if auth.uid() is null or not public.in_crew(crew) then
    raise exception 'Only this crew''s runners can see its scoreboard' using errcode = '42501';
  end if;
  select * into s from public.board_season(now());
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', x.user_id, 'name', x.name, 'metres', x.metres, 'runs', x.runs, 'last_run', x.last_run, 'week_m', x.week_m, 'week_s', x.week_s, 'me', x.user_id = auth.uid())
           order by x.metres desc, x.runs desc, x.name), '[]')
    into list
  from (
    select m.user_id,
           coalesce(p.username, case when coalesce(btrim(p.full_name), '') = '' then 'A runner' else btrim(p.full_name) end) as name,
           coalesce(t.metres, 0) as metres, coalesce(t.runs, 0) as runs, t.last_run, coalesce(t.week_m, 0) as week_m, coalesce(t.week_s, 0) as week_s
    from (select c.owner_id as user_id from public.crews c where c.id = crew
          union
          select cm.user_id from public.crew_members cm where cm.crew_id = crew and cm.status = 'approved') m
    left join public.profiles p on p.id = m.user_id
    left join public.board_tally(s.starts_at, s.ends_at) t on t.user_id = m.user_id
  ) x;
  return jsonb_build_object('season', s.season, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'final', s.final, 'rows', list);
end;
$$;
revoke all on function public.crew_board(uuid) from public, anon;
grant execute on function public.crew_board(uuid) to authenticated;

create or replace function public.runner_board()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); top jsonb; total integer; mine jsonb; hidden boolean;
begin
  if me is null then raise exception 'Log in to see the scoreboard' using errcode = '42501'; end if;
  select * into s from public.board_season(now());
  select coalesce(p.board_hidden, false) into hidden from public.profiles p where p.id = me;
  with ranked as (
    select t.user_id, t.metres, t.runs, t.week_m, t.week_s, (row_number() over (order by t.metres desc, t.runs desc, t.user_id))::integer as place
    from public.board_tally(s.starts_at, s.ends_at) t
    left join public.profiles p on p.id = t.user_id
    where not coalesce(p.board_hidden, false) and t.metres > 0
  )
  select (select count(*)::integer from ranked),
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'place', b.place, 'metres', b.metres, 'runs', b.runs, 'week_m', b.week_m, 'week_s', b.week_s, 'me', b.user_id = me,
                   'name', coalesce(p.username, case when coalesce(btrim(p.full_name), '') = '' then 'A runner' else public.short_name(p.full_name) end),
                   'crew', (select c.name from public.crews c
                            where not c.hidden and (c.owner_id = b.user_id
                               or exists (select 1 from public.crew_members cm where cm.crew_id = c.id and cm.user_id = b.user_id and cm.status = 'approved'))
                            order by c.created_at limit 1))
                   order by b.place), '[]')
            from ranked b left join public.profiles p on p.id = b.user_id where b.place <= 50),
         (select jsonb_build_object('place', b.place, 'metres', b.metres, 'runs', b.runs, 'week_m', b.week_m, 'week_s', b.week_s,
                   'to_next_m', (select n.metres - b.metres from ranked n where n.place = b.place - 1))
            from ranked b where b.user_id = me)
    into total, top, mine;
  return jsonb_build_object('season', s.season, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'final', s.final,
                            'total', total, 'rows', top, 'me', mine, 'hidden', coalesce(hidden, false));
end;
$$;
revoke all on function public.runner_board() from public, anon;
grant execute on function public.runner_board() to authenticated;
