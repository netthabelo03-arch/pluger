-- My shoes and runner rewards.
--
-- My shoes: a runner registers each pair, chooses the pair for a run (or taps the tag stuck
-- in the shoe, which opens Pluger with that pair chosen), and Pluger adds the kilometres to
-- the pair.
--
-- Runner rewards: the kilometres a runner did last month earn a small percentage off ONE
-- product order this month. Pluger pays for it out of its own commission: the seller still
-- earns the same, and the reward can never be more than the commission on that order.
-- Services are paid at the salon, so rewards do not apply to bookings.
--
--   * app_settings.rewards_on: the whole feature, switched on by an admin.
--   * app_settings.reward_levels: [{ "km": 20, "pct": 2 }, ...], set by an admin (at most 10%).
--   * Only real runs count: recorded with GPS, at least 1 km, at a human pace, saved within
--     a day of finishing, and at most 42.2 km a day.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

alter table public.app_settings add column if not exists rewards_on boolean not null default false;
alter table public.app_settings add column if not exists reward_levels jsonb not null
  default '[{"km":20,"pct":2},{"km":50,"pct":3},{"km":100,"pct":5}]'::jsonb;

-- ---------------------------------------------------------------- shoes
create table if not exists public.shoes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 2 and 40),
  retire_km integer not null default 600 check (retire_km between 100 and 2000),
  retired boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists shoes_user on public.shoes (user_id, created_at);
alter table public.shoes enable row level security;
drop policy if exists "Runners see their own shoes" on public.shoes;
create policy "Runners see their own shoes" on public.shoes for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Runners add their own shoes" on public.shoes;
create policy "Runners add their own shoes" on public.shoes for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Runners change their own shoes" on public.shoes;
create policy "Runners change their own shoes" on public.shoes for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
revoke all on public.shoes from anon, authenticated;
grant select on public.shoes to authenticated;
grant insert (name, retire_km) on public.shoes to authenticated;
grant update (name, retire_km, retired) on public.shoes to authenticated;

alter table public.runs add column if not exists shoe_id uuid references public.shoes (id) on delete set null;
grant insert (shoe_id) on public.runs to authenticated;
grant update (shoe_id) on public.runs to authenticated;

-- A run can only be put on the runner's own pair.
create or replace function public.check_run_shoe()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.shoe_id is not null and not exists (select 1 from public.shoes s where s.id = new.shoe_id and s.user_id = new.user_id) then
    new.shoe_id := null;
  end if;
  return new;
end;
$$;
drop trigger if exists runs_check_shoe on public.runs;
create trigger runs_check_shoe before insert or update of shoe_id on public.runs
  for each row execute function public.check_run_shoe();

-- ---------------------------------------------------------------- the admin switch and levels
create or replace function public.set_rewards_on(turn_on boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  update public.app_settings set rewards_on = coalesce(turn_on, false) where id;
end;
$$;
revoke all on function public.set_rewards_on(boolean) from public, anon;
grant execute on function public.set_rewards_on(boolean) to authenticated;

create or replace function public.set_reward_levels(levels jsonb)
returns void language plpgsql security definer set search_path = '' as $$
declare lvl jsonb; last_km integer := 0; last_pct integer := 0; km integer; pct integer;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if jsonb_typeof(levels) <> 'array' or jsonb_array_length(levels) < 1 or jsonb_array_length(levels) > 5 then
    raise exception 'Set between 1 and 5 levels' using errcode = '22023';
  end if;
  for lvl in select * from jsonb_array_elements(levels) loop
    km := (lvl ->> 'km')::integer; pct := (lvl ->> 'pct')::integer;
    if km is null or pct is null or km < 1 or km > 1000 or pct < 1 or pct > 10 then
      raise exception 'Kilometres must be 1 to 1000 and the percentage 1 to 10' using errcode = '22023';
    end if;
    if km <= last_km or pct <= last_pct then
      raise exception 'Each level must need more kilometres and give a bigger percentage than the one before' using errcode = '22023';
    end if;
    last_km := km; last_pct := pct;
  end loop;
  update public.app_settings set reward_levels = levels where id;
end;
$$;
revoke all on function public.set_reward_levels(jsonb) from public, anon;
grant execute on function public.set_reward_levels(jsonb) to authenticated;

-- ---------------------------------------------------------------- what counts
-- The metres that count for a runner in the calendar month (South African time) that
-- starts at month_start.
create or replace function public.reward_metres(runner uuid, month_start timestamptz)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(sum(day_m), 0)::integer from (
    select least(sum(r.distance_m), 42200) as day_m
    from public.runs r
    where r.user_id = runner and r.source = 'gps'
      and r.started_at >= month_start and r.started_at < month_start + interval '1 month'
      and r.distance_m >= 1000
      and r.duration_s::numeric / (r.distance_m / 1000.0) between 150 and 900
      and jsonb_array_length(r.path) >= 10
      and r.created_at <= r.started_at + make_interval(secs => r.duration_s) + interval '24 hours'
    group by (r.started_at at time zone 'Africa/Johannesburg')::date
  ) days;
$$;
revoke all on function public.reward_metres(uuid, timestamptz) from public, anon, authenticated;

create or replace function public.reward_pct_for(metres integer)
returns integer language sql stable security definer set search_path = '' as $$
  select coalesce(max((l ->> 'pct')::integer), 0)
  from public.app_settings s, jsonb_array_elements(s.reward_levels) l
  where s.rewards_on and (l ->> 'km')::integer * 1000 <= metres;
$$;
revoke all on function public.reward_pct_for(integer) from public, anon, authenticated;

alter table public.orders add column if not exists reward_cents integer not null default 0 check (reward_cents >= 0);
alter table public.orders add column if not exists reward_pct integer not null default 0 check (reward_pct between 0 and 10);

create table if not exists public.reward_uses (
  user_id uuid not null references auth.users (id) on delete cascade,
  month date not null,
  order_id uuid not null references public.orders (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, month)
);
alter table public.reward_uses enable row level security;
revoke all on public.reward_uses from anon, authenticated;

-- What the runner sees: last month's kilometres and the reward they earned, this month's so far.
create or replace function public.my_runner_reward()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  this_month timestamptz := date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  last_m integer; this_m integer; settings record;
begin
  if me is null then return null; end if;
  select rewards_on, reward_levels into settings from public.app_settings limit 1;
  last_m := public.reward_metres(me, this_month - interval '1 month');
  this_m := public.reward_metres(me, this_month);
  return jsonb_build_object(
    'on', settings.rewards_on, 'levels', settings.reward_levels,
    'last_metres', last_m, 'this_metres', this_m,
    'pct', public.reward_pct_for(last_m),
    'used', exists (select 1 from public.reward_uses u join public.orders o on o.id = u.order_id
                    where u.user_id = me and u.month = (this_month at time zone 'Africa/Johannesburg')::date and o.status <> 'cancelled'));
end;
$$;
revoke all on function public.my_runner_reward() from public, anon;
grant execute on function public.my_runner_reward() to authenticated;

-- Take the reward off an order that has just been placed and is not yet paid.
-- Returns the cents taken off (0 when there is no reward to use).
create or replace function public.use_runner_reward(target uuid)
returns integer language plpgsql security definer set search_path = '' as $$
declare
  me uuid := auth.uid();
  this_month timestamptz := date_trunc('month', now() at time zone 'Africa/Johannesburg') at time zone 'Africa/Johannesburg';
  month_day date := (this_month at time zone 'Africa/Johannesburg')::date;
  ord public.orders; pct integer; items integer; commission integer; off integer;
begin
  if me is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into ord from public.orders where id = target and buyer_id = me for update;
  if not found then raise exception 'That is not your order' using errcode = '42501'; end if;
  if ord.status <> 'awaiting_payment' or ord.reward_cents > 0 then return 0; end if;
  pct := public.reward_pct_for(public.reward_metres(me, this_month - interval '1 month'));
  if pct = 0 then return 0; end if;
  -- One order a month. A reward put on an order that was cancelled unpaid is free again.
  delete from public.reward_uses u using public.orders o
    where u.user_id = me and u.month = month_day and o.id = u.order_id and o.status = 'cancelled';
  if exists (select 1 from public.reward_uses where user_id = me and month = month_day) then return 0; end if;
  select coalesce(sum(items_cents), 0), coalesce(sum(commission_cents), 0) into items, commission from public.shop_orders where order_id = target;
  -- Pluger pays: never more than its commission on this order. Sellers earn the same.
  off := least(round(items * pct / 100.0)::integer, commission, ord.total_cents - 100);
  if off <= 0 then return 0; end if;
  insert into public.reward_uses (user_id, month, order_id) values (me, month_day, target);
  update public.orders set reward_cents = off, reward_pct = pct, total_cents = total_cents - off where id = target;
  return off;
end;
$$;
revoke all on function public.use_runner_reward(uuid) from public, anon;
grant execute on function public.use_runner_reward(uuid) to authenticated;

-- Admin › Finance: what the rewards cost Pluger (on paid orders).
create or replace function public.admin_reward_rows()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'cents', o.reward_cents, 'pct', o.reward_pct, 'paid_at', o.paid_at, 'method', o.method))
    from public.orders o where o.reward_cents > 0 and o.status = 'paid'), '[]'::jsonb);
end;
$$;
revoke all on function public.admin_reward_rows() from public, anon;
grant execute on function public.admin_reward_rows() to authenticated;
