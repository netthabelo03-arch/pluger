-- 034: when a design won. Set by the monthly vote; designs picked as winners
-- by hand before the monthly vote existed get today's date.

alter table public.designs add column if not exists won_at timestamptz;
update public.designs set won_at = now() where status = 'made' and won_at is null;

create or replace function public.designs_won_at()
returns trigger language plpgsql set search_path = public as $$
begin
  if new.status = 'made' and old.status is distinct from 'made' and new.won_at is null then new.won_at := now(); end if;
  return new;
end $$;
drop trigger if exists designs_won_at on public.designs;
create trigger designs_won_at before update of status on public.designs
  for each row execute function public.designs_won_at();
