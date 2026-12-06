-- The pair a runner is wearing is kept on the server, not on the phone.
-- On an iPhone a shoe tag opens Safari, which does not share its storage with the installed
-- Pluger Run app. Keeping "which pair is on" with the account means the tap in Safari is
-- seen by the app. The pair worn most recently (worn_at) is the one runs count on.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

alter table public.shoes add column if not exists worn_at timestamptz;
grant update (worn_at) on public.shoes to authenticated;
