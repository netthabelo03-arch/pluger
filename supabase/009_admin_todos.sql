-- Admin to-do list (Admin, Launch): notes only admins see, ticked off as they go.
-- Run once after 008_notifications.sql. Safe to run again (the starter list is added once).

create table if not exists public.admin_todos (
  id uuid primary key default gen_random_uuid(),
  text text not null check (char_length(btrim(text)) between 3 and 300),
  done boolean not null default false,
  position integer not null default 0,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  done_at timestamptz
);
create index if not exists admin_todos_created_by on public.admin_todos (created_by);
alter table public.admin_todos enable row level security;
drop policy if exists "Admins manage the to-do list" on public.admin_todos;
create policy "Admins manage the to-do list" on public.admin_todos for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));
revoke all on public.admin_todos from anon, authenticated;
grant select, delete on public.admin_todos to authenticated;
grant insert (text, position, created_by) on public.admin_todos to authenticated;
grant update (text, done, done_at, position) on public.admin_todos to authenticated;

-- The starter list: what is left before the pilot (2 Dec 2026).
insert into public.admin_todos (text, position)
select t, n from unnest(array[
  'Turn on notifications on my phone (Profile) and tap "Send me a test".',
  'Invite a second account into my safety circle, share a run and press SOS: the other phone should get the alert.',
  'Add the 4 PayFast sandbox secrets in Supabase (Edge Functions, Secrets; see docs/demo-setup.md), then ask Claude to switch PayFast on and test an order.',
  'Replace the demo company details with the real ones (src/legal/content.js).',
  'Have a lawyer check Terms, Seller terms, Returns and Privacy.',
  'Invite 2 or 3 trusted sellers and check them on the Shops tab.',
  'Add a few real crews and routes in Run safe.',
  'Optional: open a Resend account for order emails (RESEND_API_KEY, FROM_EMAIL).',
  'Delete the temporary GitHub branches sprint-5-sql, sprint-6-sql and sprint-7-sql.',
  'Before the public launch: run supabase/demo/remove-demo-sellers.sql and switch test payments off.'
]) with ordinality as x(t, n)
where not exists (select 1 from public.admin_todos);
