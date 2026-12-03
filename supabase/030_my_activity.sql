-- 030: My activity. Runners record a run with their phone's GPS (or add one by
-- hand, for a treadmill) and see their past runs, like the Nike Run Club app.
-- Runs are private: only the runner can see, rename or delete their own runs.
-- A run's route is kept as a simplified list of points ([[lat, lng], ...]).
-- Leaving Pluger deletes all of a person's runs.

create table if not exists public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  title text not null default '' check (char_length(title) <= 60),
  note text not null default '' check (char_length(note) <= 300),
  started_at timestamptz not null,
  duration_s integer not null check (duration_s between 1 and 86400),
  distance_m integer not null check (distance_m between 0 and 300000),
  path jsonb not null default '[]'::jsonb check (jsonb_typeof(path) = 'array' and jsonb_array_length(path) <= 2000),
  splits jsonb not null default '[]'::jsonb check (jsonb_typeof(splits) = 'array' and jsonb_array_length(splits) <= 300),
  source text not null default 'gps' check (source in ('gps', 'manual')),
  created_at timestamptz not null default now(),
  check (started_at <= now() + interval '1 hour')
);
create index if not exists runs_user on public.runs (user_id, started_at desc);
alter table public.runs enable row level security;

drop policy if exists "Runners see their own runs" on public.runs;
create policy "Runners see their own runs" on public.runs for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Runners save their own runs" on public.runs;
create policy "Runners save their own runs" on public.runs for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Runners rename their own runs" on public.runs;
create policy "Runners rename their own runs" on public.runs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
drop policy if exists "Runners delete their own runs" on public.runs;
create policy "Runners delete their own runs" on public.runs for delete to authenticated using ((select auth.uid()) = user_id);

revoke all on public.runs from anon, authenticated;
grant select, delete on public.runs to authenticated;
grant insert (title, note, started_at, duration_s, distance_m, path, splits, source) on public.runs to authenticated;
grant update (title, note) on public.runs to authenticated;

create or replace function public.delete_my_notifications()
returns void language sql security definer set search_path = '' as $$
  delete from public.push_subscriptions where user_id = auth.uid();
  delete from public.safety_circle where owner_id = auth.uid() or member_id = auth.uid();
  delete from public.circle_invites where owner_id = auth.uid();
  update public.order_messages set body = '[removed]' where sender_id = auth.uid();
  update public.shop_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  update public.product_reviews set comment = '', buyer_id = null where buyer_id = auth.uid();
  update public.crew_messages set body = '', removed = true, sender_name = 'A runner', sender_id = null where sender_id = auth.uid();
  delete from public.runs where user_id = auth.uid();
  delete from public.saved_products where user_id = auth.uid();
  delete from public.shop_follows where user_id = auth.uid();
$$;
