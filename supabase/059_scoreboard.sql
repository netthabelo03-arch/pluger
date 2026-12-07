-- Sprint 28: the Pluger Run scoreboard.
--   * A board for each crew (its runners, and each runner's runs) and one for all runners.
--   * Ranked by kilometres run in the season.
--   * Only real runs count: recorded with GPS, at least 1 km, at running pace (2:30 to 9:00 per
--     km on average, so walks do not count), with a real path, saved within a day of the run,
--     and no more than a marathon (42.2 km) a day.
--   * A season is a year. Its winner is shown on 30 and 31 December, so the season closes at
--     the end of 29 December; runs on 30 and 31 December count toward the next season.
--   * A runner can choose a user name (profiles.username, no two the same) to show on the boards.
--   * A runner can stay off the all-runners board (profiles.board_hidden). Crew boards always
--     show the crew's own runners.
-- Nobody can read another runner's runs directly: these functions hand out only the name,
-- distance, time and date, never the path.
-- Safe to run again.

alter table public.profiles add column if not exists board_hidden boolean not null default false;
grant update (board_hidden) on public.profiles to authenticated;

-- A user name the runner chooses, shown on the scoreboards in place of their name.
-- 3 to 20 letters, numbers or underscores, starting with a letter. No two runners can have
-- the same one, whatever the capitals ("Thandi" and "thandi" are the same name).
alter table public.profiles add column if not exists username text;
alter table public.profiles drop constraint if exists profiles_username_check;
alter table public.profiles add constraint profiles_username_check check (
  username is null or (username ~ '^[A-Za-z][A-Za-z0-9_]{2,19}$'
    and lower(username) not in ('admin', 'administrator', 'pluger', 'plugerrun', 'pluger_run', 'support', 'help', 'moderator', 'staff', 'official', 'system', 'winner')));
create unique index if not exists profiles_username_unique on public.profiles (lower(username));
grant update (username) on public.profiles to authenticated;

-- Is this user name free (for anyone but the person asking)? So the app can say before saving.
create or replace function public.username_free(name text)
returns boolean language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.profiles p where lower(p.username) = lower(btrim(name)) and p.id is distinct from auth.uid());
$$;
revoke all on function public.username_free(text) from public, anon;
grant execute on function public.username_free(text) to authenticated;

-- The season a moment falls in (South African time), and whether its winner is being shown.
create or replace function public.board_season(at timestamptz default now())
returns table (season integer, starts_at timestamptz, ends_at timestamptz, final boolean)
language sql stable set search_path = '' as $$
  select y.yr,
         (make_date(y.yr - 1, 12, 30))::timestamp at time zone 'Africa/Johannesburg',
         (make_date(y.yr, 12, 30))::timestamp at time zone 'Africa/Johannesburg',
         y.today >= make_date(y.yr, 12, 30)
  from (select d.today, extract(year from d.today)::integer as yr
        from (select (at at time zone 'Africa/Johannesburg')::date as today) d) y;
$$;
revoke all on function public.board_season(timestamptz) from public, anon;
grant execute on function public.board_season(timestamptz) to authenticated;

-- One row per run that counts, in a window. Internal.
create or replace function public.board_runs(from_at timestamptz, to_at timestamptz)
returns table (user_id uuid, started_at timestamptz, distance_m integer, duration_s integer)
language sql stable security definer set search_path = '' as $$
  select r.user_id, r.started_at, r.distance_m, r.duration_s
  from public.runs r
  where r.source = 'gps'
    and r.started_at >= from_at and r.started_at < to_at
    and r.distance_m >= 1000
    and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 540
    and jsonb_array_length(r.path) >= 10
    and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours';
$$;
revoke all on function public.board_runs(timestamptz, timestamptz) from public, anon, authenticated;

-- Kilometres, runs and last run for each runner in a window (at most 42.2 km a day). Internal.
create or replace function public.board_tally(from_at timestamptz, to_at timestamptz)
returns table (user_id uuid, metres bigint, runs bigint, last_run timestamptz)
language sql stable security definer set search_path = '' as $$
  select d.user_id, sum(d.day_m)::bigint, sum(d.n)::bigint, max(d.last_run)
  from (select b.user_id, least(sum(b.distance_m), 42200) as day_m, count(*) as n, max(b.started_at) as last_run
        from public.board_runs(from_at, to_at) b
        group by b.user_id, (b.started_at at time zone 'Africa/Johannesburg')::date) d
  group by d.user_id;
$$;
revoke all on function public.board_tally(timestamptz, timestamptz) from public, anon, authenticated;

-- A crew's board: every runner in the crew (the starter too), most kilometres first.
create or replace function public.crew_board(crew uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; list jsonb;
begin
  if auth.uid() is null or not public.in_crew(crew) then
    raise exception 'Only this crew''s runners can see its scoreboard' using errcode = '42501';
  end if;
  select * into s from public.board_season(now());
  select coalesce(jsonb_agg(jsonb_build_object(
           'user_id', x.user_id, 'name', x.name, 'metres', x.metres, 'runs', x.runs, 'last_run', x.last_run, 'me', x.user_id = auth.uid())
           order by x.metres desc, x.runs desc, x.name), '[]')
    into list
  from (
    select m.user_id,
           coalesce(p.username, case when coalesce(btrim(p.full_name), '') = '' then 'A runner' else btrim(p.full_name) end) as name,
           coalesce(t.metres, 0) as metres, coalesce(t.runs, 0) as runs, t.last_run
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

-- Each counted run of one runner in a crew this season: date, distance and time only.
create or replace function public.crew_board_runs(crew uuid, runner uuid)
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
    from (select * from public.board_runs(s.starts_at, s.ends_at) r where r.user_id = runner order by r.started_at desc limit 200) b
  ), '[]');
end;
$$;
revoke all on function public.crew_board_runs(uuid, uuid) from public, anon;
grant execute on function public.crew_board_runs(uuid, uuid) to authenticated;

-- The board of all runners: the top 50, how many runners are on it, and the caller's own place.
-- A runner shows by their user name, or without one by a short name ("Thandi M."). Runners who
-- chose to stay off the board are left out.
create or replace function public.runner_board()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; me uuid := auth.uid(); top jsonb; total integer; mine jsonb; hidden boolean;
begin
  if me is null then raise exception 'Log in to see the scoreboard' using errcode = '42501'; end if;
  select * into s from public.board_season(now());
  select coalesce(p.board_hidden, false) into hidden from public.profiles p where p.id = me;
  with ranked as (
    select t.user_id, t.metres, t.runs, (row_number() over (order by t.metres desc, t.runs desc, t.user_id))::integer as place
    from public.board_tally(s.starts_at, s.ends_at) t
    left join public.profiles p on p.id = t.user_id
    where not coalesce(p.board_hidden, false) and t.metres > 0
  )
  select (select count(*)::integer from ranked),
         (select coalesce(jsonb_agg(jsonb_build_object(
                   'place', b.place, 'metres', b.metres, 'runs', b.runs, 'me', b.user_id = me,
                   'name', coalesce(p.username, case when coalesce(btrim(p.full_name), '') = '' then 'A runner' else public.short_name(p.full_name) end),
                   'crew', (select c.name from public.crews c
                            where not c.hidden and (c.owner_id = b.user_id
                               or exists (select 1 from public.crew_members cm where cm.crew_id = c.id and cm.user_id = b.user_id and cm.status = 'approved'))
                            order by c.created_at limit 1))
                   order by b.place), '[]')
            from ranked b left join public.profiles p on p.id = b.user_id where b.place <= 50),
         (select jsonb_build_object('place', b.place, 'metres', b.metres, 'runs', b.runs,
                   'to_next_m', (select n.metres - b.metres from ranked n where n.place = b.place - 1))
            from ranked b where b.user_id = me)
    into total, top, mine;
  return jsonb_build_object('season', s.season, 'starts_at', s.starts_at, 'ends_at', s.ends_at, 'final', s.final,
                            'total', total, 'rows', top, 'me', mine, 'hidden', coalesce(hidden, false));
end;
$$;
revoke all on function public.runner_board() from public, anon;
grant execute on function public.runner_board() to authenticated;
