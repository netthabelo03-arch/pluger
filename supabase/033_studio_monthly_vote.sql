-- 033: Studio becomes a monthly vote.
--   * Voting is open only for the last 3 days of each month (72 hours, South
--     African time). Designs can be submitted and checked any time.
--   * When voting closes, the design with the most votes wins (a tie goes to the
--     design submitted first). Votes then reset; other designs stay in for the
--     next month.
--   * The winner earns 1.5% of Pluger's commission on orders delivered that
--     month (refunds left out). Admins see it in Admin, Money and mark it paid.
--   * The old 5% of every sale for a made design stops.

-- Is the monthly vote open now?
create or replace function public.studio_voting_open(at_time timestamptz default now())
returns boolean language sql stable set search_path = public as $$
  select (at_time at time zone 'Africa/Johannesburg')
         >= (date_trunc('month', at_time at time zone 'Africa/Johannesburg') + interval '1 month' - interval '3 days');
$$;
grant execute on function public.studio_voting_open(timestamptz) to anon, authenticated;

-- Votes count only while voting is open.
drop policy if exists "Members vote, not for their own, only while open" on public.design_votes;
create policy "Members vote, not for their own, only while open" on public.design_votes for insert to authenticated
  with check ((select auth.uid()) = user_id and public.studio_voting_open() and exists (
    select 1 from public.designs d where d.id = design_id and d.status = 'open' and d.designer_id <> (select auth.uid())));
drop policy if exists "Members take back their vote" on public.design_votes;
create policy "Members take back their vote" on public.design_votes for delete to authenticated
  using ((select auth.uid()) = user_id and public.studio_voting_open());

-- One row per month's vote.
create table if not exists public.studio_rounds (
  month date primary key,                         -- first day of the month
  design_id uuid references public.designs (id) on delete set null,
  designer_id uuid references auth.users (id) on delete set null,
  title text not null default '',
  designer_name text not null default '',
  votes integer not null default 0,
  commission_cents integer not null default 0,
  prize_cents integer not null default 0,
  paid_at timestamptz,
  closed_at timestamptz not null default now()
);
alter table public.studio_rounds enable row level security;
drop policy if exists "Anyone sees past winners" on public.studio_rounds;
create policy "Anyone sees past winners" on public.studio_rounds for select to anon, authenticated using (true);
revoke all on public.studio_rounds from anon, authenticated;
grant select (month, design_id, title, designer_name, votes, closed_at) on public.studio_rounds to anon, authenticated;

-- Closes the month's vote: picks the winner, works out the prize, resets votes.
-- Runs by itself at 00:05 on the 1st (South African time); safe to run twice.
create or replace function public.close_studio_round(for_month date default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  m date := coalesce(for_month, (date_trunc('month', now() at time zone 'Africa/Johannesburg') - interval '1 month')::date);
  starts timestamptz := (m::timestamp) at time zone 'Africa/Johannesburg';
  ends timestamptz := ((m + interval '1 month')::timestamp) at time zone 'Africa/Johannesburg';
  win record;
  earned integer;
begin
  if exists (select 1 from public.studio_rounds where month = m) then return; end if;
  select d.id, d.designer_id, d.title, d.designer_name, count(v.user_id)::integer as votes into win
    from public.designs d join public.design_votes v on v.design_id = d.id
   where d.status = 'open' and not d.hidden
   group by d.id order by count(v.user_id) desc, d.created_at asc limit 1;
  select coalesce(sum(so.commission_cents), 0)::integer into earned
    from public.shop_orders so
   where so.status = 'delivered' and so.delivered_at >= starts and so.delivered_at < ends;
  insert into public.studio_rounds (month, design_id, designer_id, title, designer_name, votes, commission_cents, prize_cents)
  values (m, win.id, win.designer_id, coalesce(win.title, ''), coalesce(win.designer_name, ''), coalesce(win.votes, 0), earned,
          case when win.id is null then 0 else round(earned * 0.015)::integer end);
  if win.id is not null then update public.designs set status = 'made' where id = win.id; end if;
  delete from public.design_votes;
end $$;
revoke all on function public.close_studio_round(date) from public, anon, authenticated;

-- Admins: every month's result with the prize; mark a prize as paid.
create or replace function public.admin_studio_rounds()
returns setof public.studio_rounds language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query select * from public.studio_rounds order by month desc limit 24;
end $$;
revoke all on function public.admin_studio_rounds() from public, anon;
grant execute on function public.admin_studio_rounds() to authenticated;

create or replace function public.mark_studio_prize_paid(round_month date)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.studio_rounds set paid_at = now() where month = round_month and paid_at is null;
end $$;
revoke all on function public.mark_studio_prize_paid(date) from public, anon;
grant execute on function public.mark_studio_prize_paid(date) to authenticated;

-- No more 5% of every sale: order lines no longer carry a design.
create or replace function public.order_lines_no_royalty()
returns trigger language plpgsql set search_path = public as $$
begin
  new.design_id := null;
  return new;
end $$;
drop trigger if exists order_lines_no_royalty on public.order_lines;
create trigger order_lines_no_royalty before insert on public.order_lines
  for each row execute function public.order_lines_no_royalty();

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname = 'pluger-studio-round';
    -- 22:05 UTC on the last day of each month = 00:05 on the 1st in South Africa.
    perform cron.schedule('pluger-studio-round', '5 22 28-31 * *',
      $job$select public.close_studio_round() where (now() at time zone 'Africa/Johannesburg')::date = date_trunc('month', now() at time zone 'Africa/Johannesburg')::date$job$);
  end if;
end;
$$;
