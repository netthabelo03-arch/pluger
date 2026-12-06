-- Sprint 19: in the Pluger Run app a person says whether they are a runner or a trainer.
-- Safe to run again. Everyone starts as a runner.

alter table public.profiles add column if not exists run_role text not null default 'runner';
alter table public.profiles drop constraint if exists profiles_run_role_check;
alter table public.profiles add constraint profiles_run_role_check check (run_role in ('runner', 'trainer'));

-- People may change their own (the row policy already limits it to their row).
grant update (run_role) on public.profiles to authenticated;
