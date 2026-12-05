-- Admin, Finance: what Pluger received, what it used, and what it holds for sellers.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- Received: commission on delivered orders and salon advert fees.
-- Used: payment fees (worked out from the rates below), Studio prizes, and running
-- costs an admin types in. The screen does the sums; this file hands it the rows.

-- What PayFast and Paystack charge Pluger per payment: a percentage (in hundredths of a
-- percent, so 290 = 2.9%) plus a fixed amount in cents. Zero until an admin sets them.
alter table public.app_settings add column if not exists payfast_fee_bp integer not null default 0 check (payfast_fee_bp between 0 and 2000);
alter table public.app_settings add column if not exists payfast_fee_fixed_cents integer not null default 0 check (payfast_fee_fixed_cents between 0 and 10000);
alter table public.app_settings add column if not exists paystack_fee_bp integer not null default 0 check (paystack_fee_bp between 0 and 2000);
alter table public.app_settings add column if not exists paystack_fee_fixed_cents integer not null default 0 check (paystack_fee_fixed_cents between 0 and 10000);

create table if not exists public.finance_costs (
  id uuid primary key default gen_random_uuid(),
  label text not null check (char_length(btrim(label)) between 2 and 120),
  kind text not null check (kind in ('hosting', 'marketing', 'legal', 'salaries', 'bank', 'other')),
  amount_cents integer not null check (amount_cents between 1 and 100000000),
  paid_on date not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists finance_costs_paid_on on public.finance_costs (paid_on desc);
alter table public.finance_costs enable row level security;
revoke all on public.finance_costs from anon, authenticated;

create or replace function public.admin_finance_rows()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'method', o.method, 'total_cents', o.total_cents, 'paid_at', o.paid_at))
      from public.orders o where o.status = 'paid'), '[]'::jsonb),
    'parts', coalesce((select jsonb_agg(jsonb_build_object('id', so.id, 'order_id', so.order_id, 'shop', s.name, 'status', so.status, 'method', o.method,
        'items_cents', so.items_cents, 'commission_cents', so.commission_cents, 'seller_earns_cents', so.seller_earns_cents,
        'delivered_at', so.delivered_at, 'refunded_at', so.refunded_at))
      from public.shop_orders so join public.orders o on o.id = so.order_id join public.shops s on s.id = so.shop_id
      where so.status in ('paid', 'shipped', 'delivered', 'refunded')), '[]'::jsonb),
    'plans', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'shop', s.name, 'kind', s.kind, 'plan', p.plan, 'amount_cents', p.amount_cents, 'method', p.method, 'created_at', p.created_at))
      from public.salon_plan_payments p join public.shops s on s.id = p.shop_id), '[]'::jsonb),
    'rounds', coalesce((select jsonb_agg(jsonb_build_object('month', r.month, 'title', r.title, 'prize_cents', r.prize_cents, 'closed_at', r.closed_at))
      from public.studio_rounds r where r.prize_cents > 0), '[]'::jsonb),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', p.amount, 'status', p.status, 'paid_at', p.paid_at))
      from public.payouts p where p.shop_id is not null and p.status = 'paid'), '[]'::jsonb),
    'costs', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'label', c.label, 'kind', c.kind, 'amount_cents', c.amount_cents, 'paid_on', c.paid_on) order by c.paid_on desc, c.created_at desc)
      from public.finance_costs c), '[]'::jsonb),
    'rates', (select jsonb_build_object('payfast', jsonb_build_object('bp', a.payfast_fee_bp, 'fixed', a.payfast_fee_fixed_cents),
        'paystack', jsonb_build_object('bp', a.paystack_fee_bp, 'fixed', a.paystack_fee_fixed_cents)) from public.app_settings a limit 1)
  );
end;
$$;
revoke all on function public.admin_finance_rows() from public, anon;
grant execute on function public.admin_finance_rows() to authenticated;

create or replace function public.admin_add_cost(label text, kind text, amount_cents integer, paid_on date)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  new_id uuid;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if char_length(btrim(coalesce(label, ''))) not between 2 and 120 then raise exception 'Say what the cost was for (2 to 120 characters).' using errcode = '22023'; end if;
  if kind is null or kind not in ('hosting', 'marketing', 'legal', 'salaries', 'bank', 'other') then raise exception 'Choose a kind of cost.' using errcode = '22023'; end if;
  if amount_cents is null or amount_cents < 1 or amount_cents > 100000000 then raise exception 'Enter an amount above R0.' using errcode = '22023'; end if;
  if paid_on is null or paid_on > (now() at time zone 'Africa/Johannesburg')::date or paid_on < date '2025-01-01' then raise exception 'Choose the date it was paid (not in the future).' using errcode = '22023'; end if;
  insert into public.finance_costs (label, kind, amount_cents, paid_on, created_by) values (btrim(label), kind, amount_cents, paid_on, auth.uid()) returning id into new_id;
  return new_id;
end;
$$;
revoke all on function public.admin_add_cost(text, text, integer, date) from public, anon;
grant execute on function public.admin_add_cost(text, text, integer, date) to authenticated;

create or replace function public.admin_delete_cost(cost uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  delete from public.finance_costs where id = cost;
end;
$$;
revoke all on function public.admin_delete_cost(uuid) from public, anon;
grant execute on function public.admin_delete_cost(uuid) to authenticated;

create or replace function public.admin_set_fee_rates(payfast_bp integer, payfast_fixed integer, paystack_bp integer, paystack_fixed integer)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if least(payfast_bp, payfast_fixed, paystack_bp, paystack_fixed) < 0 or greatest(payfast_bp, paystack_bp) > 2000 or greatest(payfast_fixed, paystack_fixed) > 10000 then
    raise exception 'Use a percentage up to 20%% and a fixed fee up to R100.' using errcode = '22023';
  end if;
  update public.app_settings set payfast_fee_bp = payfast_bp, payfast_fee_fixed_cents = payfast_fixed, paystack_fee_bp = paystack_bp, paystack_fee_fixed_cents = paystack_fixed where id;
end;
$$;
revoke all on function public.admin_set_fee_rates(integer, integer, integer, integer) from public, anon;
grant execute on function public.admin_set_fee_rates(integer, integer, integer, integer) to authenticated;
