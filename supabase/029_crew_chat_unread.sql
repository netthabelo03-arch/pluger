-- 029: unread counts on "Crew chat".
-- Each member's last look at a crew's chat is kept; the count is the messages
-- from other people since then (or since they joined, if they never opened it).

create table if not exists public.crew_chat_reads (
  crew_id uuid not null references public.crews (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (crew_id, user_id)
);
alter table public.crew_chat_reads enable row level security;
revoke all on public.crew_chat_reads from anon, authenticated;

create or replace function public.mark_crew_chat_read(crew uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.in_crew(crew) then raise exception 'Only crew members can chat here' using errcode = '42501'; end if;
  insert into public.crew_chat_reads (crew_id, user_id, read_at) values (crew, auth.uid(), now())
    on conflict (crew_id, user_id) do update set read_at = now();
end $$;
revoke all on function public.mark_crew_chat_read(uuid) from public, anon;
grant execute on function public.mark_crew_chat_read(uuid) to authenticated;

-- One row per crew the person is in (as starter or approved runner) that has unread messages.
create or replace function public.crew_unread_counts()
returns table (crew_id uuid, unread integer)
language sql stable security definer set search_path = public as $$
  with mine as (
    select c.id as crew_id, c.created_at as since from public.crews c where c.owner_id = auth.uid()
    union
    select m.crew_id, coalesce(m.decided_at, m.joined_at) from public.crew_members m where m.user_id = auth.uid() and m.status = 'approved'
  )
  select x.crew_id, count(cm.id)::integer
    from mine x
    left join public.crew_chat_reads r on r.crew_id = x.crew_id and r.user_id = auth.uid()
    join public.crew_messages cm on cm.crew_id = x.crew_id
     and cm.created_at > coalesce(r.read_at, x.since)
     and cm.sender_id is distinct from auth.uid()
     and not cm.removed
   group by x.crew_id;
$$;
revoke all on function public.crew_unread_counts() from public, anon;
grant execute on function public.crew_unread_counts() to authenticated;
