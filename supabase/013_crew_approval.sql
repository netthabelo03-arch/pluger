-- Crew starters approve who joins.
-- Run after 012. Safe to run again.
--
--   * Tapping "Ask to join" sends a request (with an optional short note).
--     The crew's starter sees the runner's name and note and approves or
--     declines. Only approved runners count as members.
--   * The starter can also remove a member later.
--   * A declined or removed runner can ask again after 7 days.
--   * At most 5 requests waiting per runner, so nobody spams crews.
--   * Runners already in crews stay in (they count as approved).

alter table public.crew_members add column if not exists status text not null default 'approved';
alter table public.crew_members drop constraint if exists crew_members_status;
alter table public.crew_members add constraint crew_members_status check (status in ('pending', 'approved', 'declined'));
alter table public.crew_members add column if not exists note text not null default '';
alter table public.crew_members drop constraint if exists crew_members_note;
alter table public.crew_members add constraint crew_members_note check (char_length(note) <= 120);
alter table public.crew_members add column if not exists decided_at timestamptz;
create index if not exists crew_members_waiting on public.crew_members (crew_id) where status = 'pending';

-- No joining directly any more: requests go through request_crew().
drop policy if exists "Members join" on public.crew_members;
revoke insert on public.crew_members from authenticated;
-- Leave a crew or cancel a request. A declined row stays, so the 7-day wait holds.
drop policy if exists "Members leave" on public.crew_members;
create policy "Members leave" on public.crew_members for delete to authenticated
  using ((select auth.uid()) = user_id and status <> 'declined');

-- Only approved runners count.
create or replace function public.crew_member_counts()
returns table (crew_id uuid, members bigint) language sql stable security definer set search_path = '' as $$
  select m.crew_id, count(*) from public.crew_members m where m.status = 'approved' group by m.crew_id;
$$;
grant execute on function public.crew_member_counts() to anon, authenticated;

-- Ask to join. Returns 'pending', or 'approved' for the crew's own starter.
create or replace function public.request_crew(crew uuid, note text default '')
returns text language plpgsql security definer set search_path = '' as $$
declare
  uid uuid := auth.uid();
  starter uuid;
  existing record;
  clean text := left(trim(coalesce(note, '')), 120);
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select c.owner_id into starter from public.crews c where c.id = crew and not c.hidden;
  if starter is null then raise exception 'This crew is no longer listed' using errcode = '22023'; end if;
  if starter = uid then
    insert into public.crew_members (crew_id, user_id, status, decided_at) values (crew, uid, 'approved', now())
      on conflict (crew_id, user_id) do update set status = 'approved';
    return 'approved';
  end if;
  select m.status, m.decided_at into existing from public.crew_members m where m.crew_id = crew and m.user_id = uid;
  if found and existing.status in ('pending', 'approved') then return existing.status; end if;
  if found and existing.status = 'declined' and existing.decided_at > now() - interval '7 days' then
    raise exception 'The crew starter said no this time. You can ask again from %', to_char(existing.decided_at + interval '7 days', 'DD Mon') using errcode = '22023';
  end if;
  if (select count(*) from public.crew_members m where m.user_id = uid and m.status = 'pending') >= 5 then
    raise exception 'You have 5 requests waiting. Wait for an answer before asking another crew' using errcode = '22023';
  end if;
  insert into public.crew_members (crew_id, user_id, status, note, joined_at, decided_at)
    values (crew, uid, 'pending', clean, now(), null)
    on conflict (crew_id, user_id) do update set status = 'pending', note = clean, joined_at = now(), decided_at = null;
  return 'pending';
end;
$$;
revoke all on function public.request_crew(uuid, text) from public, anon;
grant execute on function public.request_crew(uuid, text) to authenticated;

-- The starter's list: runners waiting and members (name and note only).
create or replace function public.crew_people(crew uuid)
returns table (user_id uuid, name text, note text, status text, since timestamptz, other_crews bigint)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.crews c where c.id = crew and c.owner_id = auth.uid()) then
    raise exception 'Only the crew starter sees this' using errcode = '42501';
  end if;
  return query
    select m.user_id, coalesce(nullif(trim(p.full_name), ''), 'A runner'), m.note, m.status, m.joined_at,
      (select count(*) from public.crew_members o where o.user_id = m.user_id and o.status = 'approved' and o.crew_id <> crew)
    from public.crew_members m left join public.profiles p on p.id = m.user_id
    where m.crew_id = crew and m.status in ('pending', 'approved') and m.user_id <> auth.uid()
    order by m.status desc, m.joined_at;
end;
$$;
revoke all on function public.crew_people(uuid) from public, anon;
grant execute on function public.crew_people(uuid) to authenticated;

-- How many are waiting on each of my crews (for the "2 waiting" badge).
create or replace function public.my_crew_requests()
returns table (crew_id uuid, waiting bigint) language sql stable security definer set search_path = '' as $$
  select m.crew_id, count(*) from public.crew_members m join public.crews c on c.id = m.crew_id
  where c.owner_id = auth.uid() and m.status = 'pending' group by m.crew_id;
$$;
revoke all on function public.my_crew_requests() from public, anon;
grant execute on function public.my_crew_requests() to authenticated;

-- Approve, decline, or remove a member (remove counts as declined: 7-day wait).
create or replace function public.decide_crew_request(crew uuid, runner uuid, approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.crews c where c.id = crew and c.owner_id = auth.uid()) then
    raise exception 'Only the crew starter can do this' using errcode = '42501';
  end if;
  if runner = auth.uid() then raise exception 'You started this crew, so you stay in it' using errcode = '22023'; end if;
  if approve then
    update public.crew_members set status = 'approved', decided_at = now(), joined_at = now()
      where crew_id = crew and user_id = runner and status = 'pending';
  else
    update public.crew_members set status = 'declined', decided_at = now()
      where crew_id = crew and user_id = runner and status in ('pending', 'approved');
  end if;
  if not found then raise exception 'This runner is no longer waiting' using errcode = '22023'; end if;
end;
$$;
revoke all on function public.decide_crew_request(uuid, uuid, boolean) from public, anon;
grant execute on function public.decide_crew_request(uuid, uuid, boolean) to authenticated;
