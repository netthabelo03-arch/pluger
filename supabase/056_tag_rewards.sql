-- Rewards only for runs started with the shoe's tag.
--
-- A pair must have a tracker (its tag) to earn runner rewards:
--   1. The runner makes the tag for a pair: the tag holds a link with a secret code.
--   2. Tapping the phone on the shoe opens that link. The first tap confirms the tag
--      (tagged_at); every tap puts the pair on "by tag" (worn_by = 'tag').
--   3. A run counts for rewards only when it is saved on a pair with a confirmed tag that
--      was tapped in the hour before the run started. The database decides this when the
--      run is saved (runs.tagged); the phone cannot set it.
-- A pair chosen by hand still counts its kilometres, but earns no reward.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

alter table public.shoes add column if not exists tag_code text;
alter table public.shoes add column if not exists tagged_at timestamptz;
alter table public.shoes add column if not exists worn_by text check (worn_by in ('tag', 'hand'));
-- Which pair is on is now changed only through the functions below.
revoke update (worn_at) on public.shoes from authenticated;

alter table public.runs add column if not exists tagged boolean not null default false;

-- Put a pair on by hand (or take every pair off with null).
create or replace function public.wear_shoe(shoe uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Log in first' using errcode = '42501'; end if;
  update public.shoes set worn_at = null, worn_by = null where user_id = me and worn_at is not null;
  if shoe is null then return; end if;
  update public.shoes set worn_at = now(), worn_by = 'hand' where id = shoe and user_id = me and not retired;
  if not found then raise exception 'That is not one of your pairs' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.wear_shoe(uuid) from public, anon;
grant execute on function public.wear_shoe(uuid) to authenticated;

-- Make (or remake) the tag for a pair: a new secret code. The tag must be tapped once to confirm it.
create or replace function public.make_shoe_tag(shoe uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid(); code text := encode(extensions.gen_random_bytes(8), 'hex');
begin
  update public.shoes set tag_code = code, tagged_at = null where id = shoe and user_id = me and not retired;
  if not found then raise exception 'That is not one of your pairs' using errcode = '42501'; end if;
  return code;
end;
$$;
revoke all on function public.make_shoe_tag(uuid) from public, anon;
grant execute on function public.make_shoe_tag(uuid) to authenticated;

-- The tag was tapped: confirm it the first time, and put the pair on "by tag".
create or replace function public.tap_shoe_tag(shoe uuid, code text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare me uuid := auth.uid();
begin
  if me is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if not exists (select 1 from public.shoes s where s.id = shoe and s.user_id = me and not s.retired and s.tag_code is not null and s.tag_code = code) then
    return false;
  end if;
  update public.shoes set worn_at = null, worn_by = null where user_id = me and worn_at is not null and id <> shoe;
  update public.shoes set worn_at = now(), worn_by = 'tag', tagged_at = coalesce(tagged_at, now()) where id = shoe;
  return true;
end;
$$;
revoke all on function public.tap_shoe_tag(uuid, text) from public, anon;
grant execute on function public.tap_shoe_tag(uuid, text) to authenticated;

-- When a run is saved: it can only go on the runner's own pair, and it is "tagged" only if
-- that pair's confirmed tag was tapped in the hour before the run started.
create or replace function public.check_run_shoe()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.shoe_id is not null and not exists (select 1 from public.shoes s where s.id = new.shoe_id and s.user_id = new.user_id) then
    new.shoe_id := null;
  end if;
  if tg_op = 'INSERT' then
    new.tagged := new.shoe_id is not null and exists (
      select 1 from public.shoes s
      where s.id = new.shoe_id and s.tagged_at is not null and s.worn_by = 'tag'
        and s.worn_at between new.started_at - interval '60 minutes' and new.started_at + interval '5 minutes');
  elsif new.shoe_id is distinct from old.shoe_id then
    new.tagged := false;  -- moved to another pair afterwards: no longer a tag run
  end if;
  return new;
end;
$$;

-- Rewards count tag runs only (the other rules are as in 054).
create or replace function public.reward_metres(runner uuid, month_start timestamptz)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(day_m), 0)::integer from (
    select least(sum(r.distance_m), 42200) as day_m
    from public.runs r
    where r.user_id = runner and r.source = 'gps' and r.tagged
      and r.started_at >= month_start and r.started_at < month_start + interval '1 month'
      and r.distance_m >= 1000
      and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 900
      and jsonb_array_length(r.path) >= 10
      and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours'
    group by (r.started_at at time zone 'Africa/Johannesburg')::date
  ) days;
$$;
revoke all on function public.reward_metres(uuid, timestamptz) from public, anon, authenticated;
