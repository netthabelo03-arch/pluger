-- 026: a group chat inside each crew.
-- Only the crew starter and approved members can read and write. Messages are
-- 1 to 500 characters, at most 10 a minute per person. The sender and the crew
-- starter can remove a message; admins can too. Messages older than 90 days are
-- deleted every night, and leaving Pluger blanks a person's messages.

create table if not exists public.crew_messages (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.crews (id) on delete cascade,
  sender_id uuid references auth.users (id) on delete set null,
  sender_name text not null default 'A runner' check (char_length(sender_name) <= 40),
  body text not null check (char_length(body) <= 500),
  removed boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists crew_messages_crew on public.crew_messages (crew_id, created_at desc);
alter table public.crew_messages enable row level security;

-- The crew starter, or an approved member.
create or replace function public.in_crew(crew uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.crews c where c.id = crew and c.owner_id = auth.uid())
      or exists (select 1 from public.crew_members m where m.crew_id = crew and m.user_id = auth.uid() and m.status = 'approved');
$$;
revoke all on function public.in_crew(uuid) from public, anon;
grant execute on function public.in_crew(uuid) to authenticated;

drop policy if exists "Crew members read the chat" on public.crew_messages;
create policy "Crew members read the chat" on public.crew_messages for select to authenticated
  using (public.in_crew(crew_id) or public.is_admin());
revoke all on public.crew_messages from anon, authenticated;
grant select (id, crew_id, sender_id, sender_name, body, removed, created_at) on public.crew_messages to authenticated;

create or replace function public.send_crew_message(crew uuid, body text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  clean text := btrim(regexp_replace(coalesce(body, ''), '[ \t]+', ' ', 'g'));
  who text;
  new_id uuid;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if not public.in_crew(crew) then raise exception 'Only crew members can chat here' using errcode = '42501'; end if;
  if exists (select 1 from public.crews c where c.id = crew and c.hidden) then raise exception 'This crew is no longer listed' using errcode = '22023'; end if;
  if char_length(clean) < 1 then raise exception 'Write a message first.' using errcode = '22023'; end if;
  if char_length(clean) > 500 then raise exception 'Keep it under 500 characters.' using errcode = '22023'; end if;
  if (select count(*) from public.crew_messages m where m.sender_id = auth.uid() and m.created_at > now() - interval '1 minute') >= 10 then
    raise exception 'Slow down: 10 messages a minute at most.' using errcode = '22023';
  end if;
  select case when coalesce(btrim(p.full_name), '') = '' then 'A runner' else public.short_name(p.full_name) end
    into who from public.profiles p where p.id = auth.uid();
  insert into public.crew_messages (crew_id, sender_id, sender_name, body)
    values (crew, auth.uid(), coalesce(who, 'A runner'), clean) returning id into new_id;
  return new_id;
end $$;
revoke all on function public.send_crew_message(uuid, text) from public, anon;
grant execute on function public.send_crew_message(uuid, text) to authenticated;

create or replace function public.remove_crew_message(message uuid)
returns void language plpgsql security definer set search_path = public as $$
declare m record;
begin
  select cm.id, cm.sender_id, c.owner_id into m from public.crew_messages cm join public.crews c on c.id = cm.crew_id where cm.id = message;
  if m.id is null then raise exception 'Message not found' using errcode = '22023'; end if;
  if auth.uid() is distinct from m.sender_id and auth.uid() is distinct from m.owner_id and not public.is_admin() then
    raise exception 'Only the sender or the crew starter can remove this' using errcode = '42501';
  end if;
  update public.crew_messages set removed = true, body = '' where id = message;
end $$;
revoke all on function public.remove_crew_message(uuid) from public, anon;
grant execute on function public.remove_crew_message(uuid) to authenticated;

create or replace function public.delete_old_crew_messages()
returns void language sql security definer set search_path = public as $$
  delete from public.crew_messages where created_at < now() - interval '90 days';
$$;
revoke all on function public.delete_old_crew_messages() from public, anon, authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'pluger-old-crew-messages';
    perform cron.schedule('pluger-old-crew-messages', '30 3 * * *', 'select public.delete_old_crew_messages()');
  end if;
end;
$$;

create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
  update public.shop_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  update public.product_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  update public.crew_messages set body = '', removed = true, sender_name = 'A runner', sender_id = null where sender_id = auth.uid();
  delete from public.saved_products where user_id = auth.uid();
  delete from public.shop_follows where user_id = auth.uid();
$$;
