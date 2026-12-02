-- Sprint 7: app notifications (Web Push) and the safety circle.
--   * push_subscriptions: each phone that turned notifications on
--   * push_vapid: the server's own notification keys (made by the push function, server only)
--   * safety circle: Pluger members who get an alert when you press SOS, added by invite link
-- Run once after 007_run_safe.sql (SQL Editor, paste, Run). Safe to run again.

-- ---------------------------------------------------------------- Phones with notifications on

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://' and char_length(endpoint) <= 1000),
  p256dh text not null check (char_length(p256dh) between 20 and 200),
  auth text not null check (char_length(auth) between 8 and 100),
  device text not null default '' check (char_length(device) <= 80),
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user on public.push_subscriptions (user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "People see their own phones" on public.push_subscriptions;
create policy "People see their own phones" on public.push_subscriptions for select to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.push_subscriptions from anon, authenticated;
grant select on public.push_subscriptions to authenticated;

-- A phone belongs to whoever turned notifications on last (shared phones switch accounts).
create or replace function public.save_push_subscription(endpoint text, p256dh text, auth text, device text default '')
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  delete from public.push_subscriptions s where s.endpoint = save_push_subscription.endpoint;
  insert into public.push_subscriptions (user_id, endpoint, p256dh, auth, device)
  values (uid, save_push_subscription.endpoint, save_push_subscription.p256dh, save_push_subscription.auth, left(coalesce(device, ''), 80));
  -- Keep the 10 newest phones per person.
  delete from public.push_subscriptions s where s.user_id = uid and s.id not in (
    select id from public.push_subscriptions where user_id = uid order by created_at desc limit 10);
end;
$$;
revoke all on function public.save_push_subscription(text, text, text, text) from public, anon;
grant execute on function public.save_push_subscription(text, text, text, text) to authenticated;

create or replace function public.delete_push_subscription(endpoint text)
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions s where s.endpoint = delete_push_subscription.endpoint and s.user_id = auth.uid();
$$;
revoke all on function public.delete_push_subscription(text) from public, anon;
grant execute on function public.delete_push_subscription(text) to authenticated;

-- The server's notification keys. Made once by the push function; never readable from the app.
create table if not exists public.push_vapid (
  id boolean primary key default true check (id),
  public_key text not null,
  private_key text not null,
  created_at timestamptz not null default now()
);
alter table public.push_vapid enable row level security;
revoke all on public.push_vapid from anon, authenticated;
-- The public half is public by design: phones need it to turn notifications on.
alter table public.app_settings add column if not exists vapid_public_key text;

-- Every push batch, for limits (server only).
create table if not exists public.push_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  recipients integer not null default 0,
  sent_at timestamptz not null default now()
);
create index if not exists push_log_user on public.push_log (user_id, kind, sent_at);
alter table public.push_log enable row level security;
revoke all on public.push_log from anon, authenticated;

-- ---------------------------------------------------------------- Safety circle

create table if not exists public.safety_circle (
  owner_id uuid not null references auth.users (id) on delete cascade,
  member_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (owner_id, member_id),
  check (owner_id <> member_id)
);
create index if not exists safety_circle_member on public.safety_circle (member_id);
alter table public.safety_circle enable row level security;
drop policy if exists "Both people see the link" on public.safety_circle;
create policy "Both people see the link" on public.safety_circle for select to authenticated
  using (owner_id = (select auth.uid()) or member_id = (select auth.uid()));
drop policy if exists "Either person can end it" on public.safety_circle;
create policy "Either person can end it" on public.safety_circle for delete to authenticated
  using (owner_id = (select auth.uid()) or member_id = (select auth.uid()));
revoke all on public.safety_circle from anon, authenticated;
grant select, delete on public.safety_circle to authenticated;

create table if not exists public.circle_invites (
  token text primary key check (token ~ '^[A-Za-z0-9_-]{22}$'),
  owner_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
create index if not exists circle_invites_owner on public.circle_invites (owner_id, created_at);
create index if not exists circle_invites_used_by on public.circle_invites (used_by);
alter table public.circle_invites enable row level security;
drop policy if exists "People see their own invites" on public.circle_invites;
create policy "People see their own invites" on public.circle_invites for select to authenticated
  using (owner_id = (select auth.uid()));
drop policy if exists "People make their own invites" on public.circle_invites;
create policy "People make their own invites" on public.circle_invites for insert to authenticated
  with check (owner_id = (select auth.uid()));
revoke all on public.circle_invites from anon, authenticated;
grant select, insert (token, owner_id) on public.circle_invites to authenticated;
drop trigger if exists limit_circle_invites on public.circle_invites;
create trigger limit_circle_invites before insert on public.circle_invites
  for each row execute function public.limit_rate('owner_id', '10', '1 day');

create or replace function public.member_name(person uuid)
returns text language sql stable security definer set search_path = '' as $$
  select coalesce(nullif(btrim(p.full_name), ''), 'A Pluger member') from public.profiles p where p.id = person;
$$;
revoke all on function public.member_name(uuid) from public, anon, authenticated;

-- What the invite link shows before accepting.
create or replace function public.circle_invite_info(invite text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare i record;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into i from public.circle_invites where token = invite;
  if i is null then return jsonb_build_object('ok', false, 'reason', 'This invite link is not valid.'); end if;
  if i.owner_id = auth.uid() then return jsonb_build_object('ok', false, 'reason', 'This is your own invite. Send it to someone you trust.'); end if;
  if exists (select 1 from public.safety_circle where owner_id = i.owner_id and member_id = auth.uid()) then
    return jsonb_build_object('ok', false, 'already', true, 'owner_name', public.member_name(i.owner_id), 'reason', 'You are already in their safety circle.');
  end if;
  if i.used_at is not null then return jsonb_build_object('ok', false, 'reason', 'This invite link was already used. Ask for a new one.'); end if;
  if i.expires_at < now() then return jsonb_build_object('ok', false, 'reason', 'This invite link has expired. Ask for a new one.'); end if;
  return jsonb_build_object('ok', true, 'owner_name', public.member_name(i.owner_id));
end;
$$;
revoke all on function public.circle_invite_info(text) from public, anon;
grant execute on function public.circle_invite_info(text) to authenticated;

create or replace function public.accept_circle_invite(invite text)
returns text language plpgsql security definer set search_path = '' as $$
declare i record;
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into i from public.circle_invites where token = invite for update;
  if i is null or i.used_at is not null or i.expires_at < now() then
    raise exception 'This invite link is not valid any more. Ask for a new one.' using errcode = '22023';
  end if;
  if i.owner_id = auth.uid() then raise exception 'This is your own invite.' using errcode = '22023'; end if;
  if (select count(*) from public.safety_circle where owner_id = i.owner_id) >= 5 then
    raise exception 'Their safety circle is full (5 people).' using errcode = '22023';
  end if;
  insert into public.safety_circle (owner_id, member_id) values (i.owner_id, auth.uid()) on conflict do nothing;
  update public.circle_invites set used_by = auth.uid(), used_at = now() where token = invite;
  return public.member_name(i.owner_id);
end;
$$;
revoke all on function public.accept_circle_invite(text) from public, anon;
grant execute on function public.accept_circle_invite(text) to authenticated;

-- My circle (people I alert) and the circles I'm in (people who alert me), with names.
create or replace function public.my_circle()
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'members', coalesce((select jsonb_agg(jsonb_build_object('id', c.member_id, 'name', public.member_name(c.member_id),
                 'phones', (select count(*) from public.push_subscriptions s where s.user_id = c.member_id)) order by c.created_at)
               from public.safety_circle c where c.owner_id = auth.uid()), '[]'),
    'circles', coalesce((select jsonb_agg(jsonb_build_object('id', c.owner_id, 'name', public.member_name(c.owner_id)) order by c.created_at)
               from public.safety_circle c where c.member_id = auth.uid()), '[]')
  );
$$;
revoke all on function public.my_circle() from public, anon;
grant execute on function public.my_circle() to authenticated;

-- ---------------------------------------------------------------- Delete my account: also these

create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
$$;
revoke all on function public.delete_my_notifications() from public, anon;
grant execute on function public.delete_my_notifications() to authenticated;
