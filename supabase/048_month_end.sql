-- Advert plans and boosts run by calendar month and are renewed at month end.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- Before, a payment added one month from the day it was paid ("paid until 5 January").
-- Now a payment covers up to the last day of that month; paying again covers the next
-- month. So every salon and boosted shop renews at the same time: month end.

create or replace function public.salon_plan_paid(shop uuid, how text)
returns timestamptz language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; p text; price integer; until timestamptz;
begin
  select * into sh from public.shops where id = shop for update;
  p := coalesce(sh.plan_requested, sh.plan);
  if p is null then raise exception 'This salon hasn''t chosen a plan' using errcode = '22023'; end if;
  select * into st from public.app_settings limit 1;
  price := public.plan_price(sh.kind, p);
  if price is null then raise exception 'Set a price for this plan first' using errcode = '22023'; end if;
  if sh.plan = p and sh.plan_price_cents is not null and sh.plan_until > now() - interval '3 days'
     and (case when sh.kind = 'salon' then st.salon_prices_changed_at else st.boost_prices_changed_at end) is not null
     and (case when sh.kind = 'salon' then st.salon_prices_changed_at else st.boost_prices_changed_at end) > now() - interval '30 days' then
    price := sh.plan_price_cents;
  end if;
  -- A plan runs to the end of the calendar month (South African time). Paying when this
  -- month is already covered adds the next month.
  until := (date_trunc('month', (greatest(coalesce(sh.plan_until, now()), now()) + interval '1 minute') at time zone 'Africa/Johannesburg')
            + interval '1 month') at time zone 'Africa/Johannesburg' - interval '1 second';
  update public.shops set plan = p, plan_requested = null, plan_until = until, plan_price_cents = price where id = shop;
  insert into public.salon_plan_payments (shop_id, plan, amount_cents, method, paid_until) values (shop, p, price, how, until);
  return until;
end $$;
revoke all on function public.salon_plan_paid(uuid, text) from public, anon, authenticated;

-- Plans already paid under the old rule: move each end date to a month end. A plan paid
-- "until the 5th of next month" covered one month, so it now ends on the last day of the
-- month it was paid in; one paid twice ends a month later; and so on.
update public.shops
   set plan_until = (date_trunc('month', (plan_until - interval '1 month') at time zone 'Africa/Johannesburg') + interval '1 month') at time zone 'Africa/Johannesburg' - interval '1 second'
 where plan_until is not null
   and plan_until <> (date_trunc('month', plan_until at time zone 'Africa/Johannesburg') + interval '1 month') at time zone 'Africa/Johannesburg' - interval '1 second';
update public.salon_plan_payments
   set paid_until = (date_trunc('month', (paid_until - interval '1 month') at time zone 'Africa/Johannesburg') + interval '1 month') at time zone 'Africa/Johannesburg' - interval '1 second'
 where paid_until <> (date_trunc('month', paid_until at time zone 'Africa/Johannesburg') + interval '1 month') at time zone 'Africa/Johannesburg' - interval '1 second';
