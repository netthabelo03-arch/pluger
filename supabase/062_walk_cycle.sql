-- Sprint 33: walking and cycling.
--
-- Every run, walk and ride is a row in runs, told apart by runs.activity. Each gets its own
-- board, because an hour on a bike covers three to four times an hour of running and one
-- shared board by kilometres would bury running and walking completely.
--
-- Rewards do not change: only a run earns. Pluger does not pay people to walk.
--
-- Everything already saved is a run: the column defaults to 'run' and the old rows are
-- filled in, so no board position and no reward moves.
--
-- Safe to run again.

alter table public.runs add column if not exists activity text not null default 'run';
do $$ begin
  alter table public.runs add constraint runs_activity_known check (activity in ('run', 'walk', 'cycle'));
exception when duplicate_object then null; end $$;
update public.runs set activity = 'run' where activity is null;
create index if not exists runs_activity_idx on public.runs (activity, started_at);

-- What counts, per activity: the smallest distance, the believable window in seconds per
-- kilometre, and the most one day can add. The same numbers as ACTIVITY_RULES in
-- src/community/board.js; change them in both places or the screens will disagree with the board.
create or replace function public.activity_rule(doing text)
returns table (min_m integer, fastest_s integer, slowest_s integer, day_cap_m integer)
language sql immutable set search_path = '' as $$
  select r.min_m, r.fastest_s, r.slowest_s, r.day_cap_m from (values
    ('run',   2000,  150,  540,  42200),
    ('walk',  2000,  540, 1200,  30000),
    ('cycle', 5000,   60,  360, 160000)
  ) as r(activity, min_m, fastest_s, slowest_s, day_cap_m)
  where r.activity = coalesce(doing, 'run');
$$;

-- The old shapes are dropped, not left beside the new ones: crew_board(uuid) and
-- crew_board(uuid, text default 'run') both match a call with one argument, and Postgres
-- refuses that as ambiguous. The app always sends the activity.
drop function if exists public.crew_board(uuid);
drop function if exists public.crew_board_runs(uuid, uuid);
drop function if exists public.runner_board();
drop function if exists public.board_tally(timestamptz, timestamptz);
drop function if exists public.board_runs(timestamptz, timestamptz);

-- board_runs and board_tally now take the activity.
create or replace function public.board_runs(from_at timestamptz, to_at timestamptz, doing text)
returns table (user_id uuid, started_at timestamptz, distance_m integer, duration_s integer)
language sql stable security definer set search_path = '' as $$
  select r.user_id, r.started_at, r.distance_m, r.duration_s
  from public.runs r, public.activity_rule(doing) k
  where r.source = 'gps'
    and coalesce(r.activity, 'run') = coalesce(doing, 'run')
    and r.started_at >= from_at and r.started_at < to_at
    and r.distance_m >= k.min_m
    and r.duration_s::numeric / (r.distance_m / 1000.0) between k.fastest_s and k.slowest_s
    and jsonb_array_length(r.path) >= 10
    and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours';
$$;
revoke all on function public.board_runs(timestamptz, timestamptz, text) from public, anon, authenticated;

create or replace function public.board_tally(from_at timestamptz, to_at timestamptz, doing text)
returns table (user_id uuid, metres bigint, runs bigint, last_run timestamptz, week_m bigint, week_s bigint)
language sql stable security definer set search_path = '' as $$
  select d.user_id, sum(d.day_m)::bigint, sum(d.n)::bigint, max(d.last_run), coalesce(sum(d.wk_m), 0)::bigint, coalesce(sum(d.wk_s), 0)::bigint
  from (select b.user_id, least(sum(b.distance_m), k.day_cap_m) as day_m, count(*) as n, max(b.started_at) as last_run,
               sum(b.distance_m) filter (where b.started_at >= w.week_start) as wk_m,
               sum(b.duration_s) filter (where b.started_at >= w.week_start) as wk_s
        from public.board_runs(from_at, to_at, doing) b,
             public.activity_rule(doing) k,
             (select date_trunc('week', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg' as week_start) w
        group by b.user_id, k.day_cap_m, (b.started_at at time zone 'Africa/Johannesburg')::date) d
  group by d.user_id;
$$;
revoke all on function public.board_tally(timestamptz, timestamptz, text) from public, anon, authenticated;

-- The three boards the app asks for. Each takes the activity; left out, it means running.
create or replace function public.crew_board(crew uuid, doing text default 'run')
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
    left join public.board_tally(s.starts_at, s.ends_at, doing) t on t.user_id = m.user_id
  ) x;
  return jsonb_build_object('season', s.season, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'final', s.final, 'rows', list);
end;
$$;
revoke all on function public.crew_board(uuid, text) from public, anon;
grant execute on function public.crew_board(uuid, text) to authenticated;

create or replace function public.crew_board_runs(crew uuid, runner uuid, doing text default 'run')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record;
begin
  if auth.uid() is null or not public.in_crew(crew) then
    raise exception 'Only this crew''s runners can see its scoreboard' using errcode = '42501';
  end if;
  if not exists (select 1 from public.crews c where c.id = crew and c.owner_id = runner)
     and not exists (select 1 from public.crew_members cm where cm.crew_id = crew and cm.user_id = runner and cm.status = 'approved') then
    raise exception 'That runner is not in this crew' using errcode = '22023';
  end if;
  select * into s from public.board_season(now());
  return coalesce((
    select jsonb_agg(jsonb_build_object('started_at', b.started_at, 'distance_m', b.distance_m, 'duration_s', b.duration_s) order by b.started_at desc)
    from (select * from public.board_runs(s.starts_at, s.ends_at, doing) r where r.user_id = runner order by r.started_at desc limit 200) b
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.crew_board_runs(uuid, uuid, text) from public, anon;
grant execute on function public.crew_board_runs(uuid, uuid, text) to authenticated;

create or replace function public.runner_board(doing text default 'run')
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); top jsonb; total integer; mine jsonb; hidden boolean;
begin
  if me is null then raise exception 'Log in to see the scoreboard' using errcode = '42501'; end if;
  select * into s from public.board_season(now());
  select coalesce(p.board_hidden, false) into hidden from public.profiles p where p.id = me;
  with ranked as (
    select t.user_id, t.metres, t.runs, t.week_m, t.week_s, (row_number() over (order by t.metres desc, t.runs desc, t.user_id))::integer as place
    from public.board_tally(s.starts_at, s.ends_at, doing) t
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
revoke all on function public.runner_board(text) from public, anon;
grant execute on function public.runner_board(text) to authenticated;

-- Rewards: running only, said out loud rather than left to the pace window to imply it.
-- Same shape and same parameter names as 060: Postgres refuses to rename them in place.
create or replace function public.reward_metres(runner uuid, month_start timestamptz)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(day_m), 0)::integer from (
    select least(sum(r.distance_m), 42200) as day_m
    from public.runs r
    where r.user_id = runner and r.source = 'gps' and r.tagged
      and coalesce(r.activity, 'run') = 'run'
      and r.started_at >= month_start and r.started_at < month_start + interval '1 month'
      and r.distance_m >= 1000
      and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 540
      and jsonb_array_length(r.path) >= 10
      and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours'
    group by (r.started_at at time zone 'Africa/Johannesburg')::date
  ) days;
$$;
revoke all on function public.reward_metres(uuid, timestamptz) from public, anon, authenticated;
