-- 032: how a run felt (one choice): energetic, strong, good, okay, tired, sore.

alter table public.runs add column if not exists feel text;
alter table public.runs drop constraint if exists runs_feel;
alter table public.runs add constraint runs_feel check (feel is null or feel in ('energetic', 'strong', 'good', 'okay', 'tired', 'sore'));
grant update (feel) on public.runs to authenticated;
