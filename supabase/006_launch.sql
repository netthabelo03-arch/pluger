-- Sprint 5: ready for the pilot.
--   * terms acceptances (which version of which legal page each person agreed to)
--   * order problems: buyers report, the seller's money is held, sellers answer, admins decide
--   * POPIA: download my information, delete my account
--   * rate limits, the launch checklist, and the daily jobs
-- Run once after 005_payments.sql (SQL Editor, paste, Run). Safe to run again.

-- ---------------------------------------------------------------- Terms acceptances

create table if not exists public.terms_acceptances (
  user_id uuid not null references auth.users (id) on delete cascade,
  doc text not null check (doc in ('terms', 'privacy', 'seller')),
  version text not null check (version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, doc, version)
);
alter table public.terms_acceptances enable row level security;
drop policy if exists "People see what they agreed to" on public.terms_acceptances;
create policy "People see what they agreed to" on public.terms_acceptances for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
revoke all on public.terms_acceptances from anon, authenticated;
grant select on public.terms_acceptances to authenticated;

create or replace function public.accept_terms(doc text, version text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  if doc not in ('terms', 'privacy', 'seller') or version !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    raise exception 'Unknown legal page' using errcode = '22023';
  end if;
  insert into public.terms_acceptances (user_id, doc, version) values (auth.uid(), doc, version) on conflict do nothing;
end;
$$;
revoke all on function public.accept_terms(text, text) from public, anon;
grant execute on function public.accept_terms(text, text) to authenticated;

-- Sign-up sends the version of the Terms and Privacy policy the person agreed to.
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  wanted_role text := new.raw_user_meta_data ->> 'role';
  version text := new.raw_user_meta_data ->> 'terms_version';
begin
  insert into public.profiles (id, full_name, role)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'full_name', ''), 80),
    case when wanted_role in ('buyer', 'seller') then wanted_role else 'buyer' end
  )
  on conflict (id) do nothing;
  if version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    insert into public.terms_acceptances (user_id, doc, version, accepted_at)
    values (new.id, 'terms', version, new.created_at), (new.id, 'privacy', version, new.created_at)
    on conflict do nothing;
  end if;
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- Order problems

create table if not exists public.order_problems (
  id uuid primary key default gen_random_uuid(),
  shop_order_id uuid not null references public.shop_orders (id) on delete cascade,
  buyer_id uuid not null references auth.users (id),
  reason text not null check (reason in ('not_arrived', 'damaged', 'wrong_item', 'missing_items', 'not_as_described', 'changed_mind')),
  details text not null check (char_length(details) between 10 and 1000),
  status text not null default 'open' check (status in ('open', 'refunded', 'rejected', 'withdrawn')),
  seller_reply text not null default '' check (char_length(seller_reply) <= 1000),
  decision_note text not null default '' check (char_length(decision_note) <= 500),
  decided_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  closed_at timestamptz
);
create unique index if not exists order_problems_one_open on public.order_problems (shop_order_id) where status = 'open';
create index if not exists order_problems_part on public.order_problems (shop_order_id);
create index if not exists order_problems_buyer on public.order_problems (buyer_id, created_at);
create index if not exists order_problems_decided_by on public.order_problems (decided_by);
alter table public.order_problems enable row level security;
-- Whoever can see the shop order (its buyer, its shop, admins) sees its problems.
drop policy if exists "Buyers, shops and admins see problems" on public.order_problems;
create policy "Buyers, shops and admins see problems" on public.order_problems for select to authenticated
  using (exists (select 1 from public.shop_orders so where so.id = shop_order_id));
revoke all on public.order_problems from anon, authenticated;
grant select on public.order_problems to authenticated;

create or replace function public.has_open_problem(shop_order uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.order_problems where shop_order_id = shop_order and status = 'open');
$$;
revoke all on function public.has_open_problem(uuid) from public, anon, authenticated;

-- Delivered and no open problem: the seller's (and designer's) money is released.
create or replace function public.release_if_settled(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.shop_orders where id = shop_order and status = 'delivered') and not public.has_open_problem(shop_order) then
    update public.ledger set released = true where shop_order_id = shop_order and kind in ('sale', 'royalty') and not cancelled;
  end if;
end;
$$;
revoke all on function public.release_if_settled(uuid) from public, anon, authenticated;

-- Replaces 005: delivery no longer releases money while a problem is open.
create or replace function public.release_shop_order(shop_order uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.shop_orders set status = 'delivered', delivered_at = now() where id = shop_order and status = 'shipped';
  perform public.release_if_settled(shop_order);
end;
$$;
revoke all on function public.release_shop_order(uuid) from public, anon, authenticated;

-- Replaces 005: orders with an open problem are not confirmed by themselves.
create or replace function public.auto_confirm_deliveries()
returns integer language plpgsql security definer set search_path = '' as $$
declare so record; n integer := 0;
begin
  for so in select s.id from public.shop_orders s
            where s.status = 'shipped' and s.shipped_at < now() - interval '14 days' and not public.has_open_problem(s.id) loop
    perform public.release_shop_order(so.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.auto_confirm_deliveries() from public, anon, authenticated;
grant execute on function public.auto_confirm_deliveries() to service_role;

-- The same windows as src/market/problems.js.
create or replace function public.report_problem(shop_order uuid, why text, details text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare so record; allowed text[] := '{}'; clean text := btrim(coalesce(details, '')); new_id uuid;
begin
  select s.*, o.buyer_id, o.paid_at into so from public.shop_orders s join public.orders o on o.id = s.order_id where s.id = shop_order for update of s;
  if so is null or so.buyer_id <> auth.uid() then raise exception 'Not your order' using errcode = '42501'; end if;
  if public.has_open_problem(shop_order) then raise exception 'A problem is already open for this order.' using errcode = '22023'; end if;
  if (select count(*) from public.order_problems where shop_order_id = shop_order) >= 2 then
    raise exception 'Contact Pluger about this order.' using errcode = '22023';
  end if;
  if (select count(*) from public.order_problems where buyer_id = auth.uid() and created_at > now() - interval '30 days') >= 5 then
    raise exception 'You have reported many problems this month. Please contact Pluger.' using errcode = '22023';
  end if;
  if char_length(clean) < 10 or char_length(clean) > 1000 then raise exception 'Tell us what happened in 10 to 1 000 characters.' using errcode = '22023'; end if;

  if so.status = 'paid' and now() - so.paid_at >= interval '5 days' then allowed := array_append(allowed, 'not_arrived'); end if;
  if so.status = 'shipped' then
    if now() - so.shipped_at >= interval '5 days' then allowed := array_append(allowed, 'not_arrived'); end if;
    allowed := allowed || array['damaged', 'wrong_item', 'missing_items', 'not_as_described'];
  end if;
  if so.status = 'delivered' and now() - so.delivered_at <= interval '14 days' then
    allowed := allowed || array['damaged', 'wrong_item', 'missing_items', 'not_as_described'];
    if now() - so.delivered_at <= interval '7 days' then allowed := array_append(allowed, 'changed_mind'); end if;
  end if;
  if not (why = any (allowed)) then raise exception 'That can’t be reported for this order now.' using errcode = '22023'; end if;

  insert into public.order_problems (shop_order_id, buyer_id, reason, details) values (shop_order, auth.uid(), why, clean) returning id into new_id;
  -- Hold the money: not released, so it can't be paid out.
  update public.ledger set released = false where shop_order_id = shop_order and kind in ('sale', 'royalty') and not cancelled;
  return new_id;
end;
$$;
revoke all on function public.report_problem(uuid, text, text) from public, anon;
grant execute on function public.report_problem(uuid, text, text) to authenticated;

create or replace function public.withdraw_problem(problem uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare p record;
begin
  select * into p from public.order_problems where id = problem for update;
  if p is null or p.buyer_id <> auth.uid() then raise exception 'Not your report' using errcode = '42501'; end if;
  if p.status <> 'open' then raise exception 'This report is already closed.' using errcode = '22023'; end if;
  update public.order_problems set status = 'withdrawn', closed_at = now() where id = problem;
  perform public.release_if_settled(p.shop_order_id);
end;
$$;
revoke all on function public.withdraw_problem(uuid) from public, anon;
grant execute on function public.withdraw_problem(uuid) to authenticated;

create or replace function public.reply_problem(problem uuid, reply text)
returns void language plpgsql security definer set search_path = '' as $$
declare p record; clean text := btrim(coalesce(reply, ''));
begin
  select pr.*, so.shop_id into p from public.order_problems pr join public.shop_orders so on so.id = pr.shop_order_id where pr.id = problem for update of pr;
  if p is null or not public.owns_shop(p.shop_id) then raise exception 'Not your shop''s order' using errcode = '42501'; end if;
  if p.status <> 'open' then raise exception 'This report is already closed.' using errcode = '22023'; end if;
  if char_length(clean) < 5 or char_length(clean) > 1000 then raise exception 'Write 5 to 1 000 characters.' using errcode = '22023'; end if;
  update public.order_problems set seller_reply = clean where id = problem;
end;
$$;
revoke all on function public.reply_problem(uuid, text) from public, anon;
grant execute on function public.reply_problem(uuid, text) to authenticated;

-- Admin: refund the buyer, or close the report and release the seller's money.
create or replace function public.decide_problem(problem uuid, outcome text, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare p record; clean text := btrim(coalesce(note, ''));
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if outcome not in ('refund', 'reject') then raise exception 'Choose refund or close' using errcode = '22023'; end if;
  if char_length(clean) < 5 or char_length(clean) > 500 then raise exception 'Say why (5 to 500 characters).' using errcode = '22023'; end if;
  select * into p from public.order_problems where id = problem for update;
  if p is null or p.status <> 'open' then raise exception 'This report is already closed.' using errcode = '22023'; end if;
  if outcome = 'refund' then
    perform public.refund_shop_order(p.shop_order_id, left('Problem: ' || clean, 500));
    update public.order_problems set status = 'refunded', decision_note = clean, decided_by = auth.uid(), closed_at = now() where id = problem;
  else
    update public.order_problems set status = 'rejected', decision_note = clean, decided_by = auth.uid(), closed_at = now() where id = problem;
    perform public.release_if_settled(p.shop_order_id);
  end if;
end;
$$;
revoke all on function public.decide_problem(uuid, text, text) from public, anon;
grant execute on function public.decide_problem(uuid, text, text) to authenticated;

-- ---------------------------------------------------------------- POPIA: my information

create or replace function public.my_information()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare uid uuid := auth.uid(); my_shop uuid;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select id into my_shop from public.shops where owner_id = uid;
  return jsonb_build_object(
    'exported_at', now(),
    'about', 'Everything Pluger keeps about you, as the Protection of Personal Information Act allows you to ask. See the Privacy policy in the app.',
    'account', (select jsonb_build_object('id', u.id, 'email', u.email, 'created_at', u.created_at, 'last_sign_in_at', u.last_sign_in_at) from auth.users u where u.id = uid),
    'profile', (select to_jsonb(p) from public.profiles p where p.id = uid),
    'terms_accepted', coalesce((select jsonb_agg(jsonb_build_object('doc', t.doc, 'version', t.version, 'accepted_at', t.accepted_at) order by t.accepted_at) from public.terms_acceptances t where t.user_id = uid), '[]'),
    'orders', coalesce((select jsonb_agg(jsonb_build_object(
        'id', o.id, 'created_at', o.created_at, 'status', o.status, 'method', o.method, 'total_cents', o.total_cents, 'delivery', o.delivery,
        'shops', (select jsonb_agg(jsonb_build_object('status', so.status, 'items_cents', so.items_cents, 'delivery_cents', so.delivery_cents, 'courier', so.courier, 'tracking', so.tracking,
                    'items', (select jsonb_agg(jsonb_build_object('title', l.title, 'qty', l.qty, 'price_cents', l.price_cents)) from public.order_lines l where l.shop_order_id = so.id)))
                  from public.shop_orders so where so.order_id = o.id)) order by o.created_at)
      from public.orders o where o.buyer_id = uid), '[]'),
    'problems_reported', coalesce((select jsonb_agg(jsonb_build_object('reason', pr.reason, 'details', pr.details, 'status', pr.status, 'seller_reply', pr.seller_reply, 'decision_note', pr.decision_note, 'created_at', pr.created_at)) from public.order_problems pr where pr.buyer_id = uid), '[]'),
    'shop', (select to_jsonb(s) from public.shops s where s.id = my_shop),
    'shop_check', (select jsonb_build_object('name_on_id', c.id_name, 'call_notes', c.call_notes, 'checklist', c.checklist, 'decided_at', c.decided_at, 'photos_deleted_at', c.documents_deleted_at) from public.shop_checks c where c.shop_id = my_shop),
    'products', coalesce((select jsonb_agg(to_jsonb(p)) from public.products p where p.shop_id = my_shop), '[]'),
    'bank_account', (select jsonb_build_object('bank_code', b.bank_code, 'last4', b.last4, 'holder', b.holder) from public.bank_accounts b where b.shop_id = my_shop),
    'payouts', coalesce((select jsonb_agg(jsonb_build_object('amount', po.amount, 'status', po.status, 'created_at', po.created_at, 'paid_at', po.paid_at)) from public.payouts po where po.shop_id = my_shop), '[]'),
    'designs', coalesce((select jsonb_agg(to_jsonb(d)) from public.designs d where d.designer_id = uid), '[]'),
    'design_votes', coalesce((select jsonb_agg(v.design_id) from public.design_votes v where v.user_id = uid), '[]'),
    'crews_started', coalesce((select jsonb_agg(to_jsonb(c)) from public.crews c where c.owner_id = uid), '[]'),
    'crews_joined', coalesce((select jsonb_agg(m.crew_id) from public.crew_members m where m.user_id = uid), '[]'),
    'routes_added', coalesce((select jsonb_agg(to_jsonb(r)) from public.routes r where r.added_by = uid), '[]'),
    'route_ratings', coalesce((select jsonb_agg(to_jsonb(r) - 'user_id') from public.route_ratings r where r.user_id = uid), '[]'),
    'live_shares', coalesce((select jsonb_agg(to_jsonb(l) - 'token') from public.live_shares l where l.user_id = uid), '[]'),
    'reports_made', coalesce((select jsonb_agg(jsonb_build_object('kind', r.kind, 'reason', r.reason, 'created_at', r.created_at)) from public.reports r where r.user_id = uid), '[]')
  );
end;
$$;
revoke all on function public.my_information() from public, anon;
grant execute on function public.my_information() to authenticated;

-- ---------------------------------------------------------------- POPIA: delete my account
-- Personal information is removed. Order and payment records stay for 5 years
-- (Tax Administration Act) without the person's name, email, cell or address.
-- The sign-in is closed and the email address freed.

create or replace function public.delete_my_account()
returns void language plpgsql security definer set search_path = '' as $$
declare uid uuid := auth.uid(); my_shop uuid; balance integer;
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select id into my_shop from public.shops where owner_id = uid;

  if exists (select 1 from public.shop_orders so join public.orders o on o.id = so.order_id where o.buyer_id = uid and so.status in ('paid', 'shipped')) then
    raise exception 'You have orders on their way. You can delete your account once they are delivered.' using errcode = '22023';
  end if;
  if exists (select 1 from public.order_problems where buyer_id = uid and status = 'open') then
    raise exception 'You have an open problem on an order. Close it or wait for Pluger''s decision first.' using errcode = '22023';
  end if;
  if my_shop is not null then
    if exists (select 1 from public.shop_orders where shop_id = my_shop and status in ('paid', 'shipped')) then
      raise exception 'Your shop has orders to send or on their way. Finish them first.' using errcode = '22023';
    end if;
    if exists (select 1 from public.order_problems pr join public.shop_orders so on so.id = pr.shop_order_id where so.shop_id = my_shop and pr.status = 'open') then
      raise exception 'Your shop has an open problem on an order. Wait for Pluger''s decision first.' using errcode = '22023';
    end if;
    if exists (select 1 from public.payouts where shop_id = my_shop and status in ('requested', 'sending')) then
      raise exception 'A payout to you is still being sent. Try again once it has arrived.' using errcode = '22023';
    end if;
    select coalesce(sum(case when kind = 'sale' and not cancelled then amount when kind = 'refund' then -amount
                             when kind = 'payout' then -amount when kind = 'payout_failed' then amount else 0 end), 0)
      into balance from public.ledger where shop_id = my_shop;
    if balance > 0 then
      raise exception 'Your wallet still has R% in it. Ask for a payout first (or contact Pluger if it is under R100).', to_char(balance / 100.0, 'FM999990.00') using errcode = '22023';
    end if;
    if exists (select 1 from public.shop_checks where shop_id = my_shop and documents_deleted_at is null and coalesce(id_photo, selfie, stock_photo) is not null) then
      raise exception 'Your shop is still being checked. Ask Pluger to close your application first, so your ID photos are deleted.' using errcode = '22023';
    end if;
  end if;

  -- Community
  delete from public.design_votes where user_id = uid;
  delete from public.design_votes where design_id in (select id from public.designs where designer_id = uid and status <> 'made');
  delete from public.designs where designer_id = uid and status <> 'made';
  update public.designs set designer_name = 'Former member' where designer_id = uid;
  delete from public.crew_members where user_id = uid;
  delete from public.crews where owner_id = uid;
  delete from public.route_ratings where user_id = uid;
  delete from public.routes where added_by = uid;
  delete from public.live_shares where user_id = uid;
  delete from public.reports where user_id = uid;
  if to_regclass('public.emergency_contacts') is not null then
    execute 'delete from public.emergency_contacts where user_id = $1' using uid;
  end if;
  if to_regprocedure('public.delete_my_notifications()') is not null then
    execute 'select public.delete_my_notifications()';
  end if;

  -- Shop: closed and emptied of personal details; its order records stay.
  if my_shop is not null then
    update public.products set hidden = true where shop_id = my_shop;
    update public.shops set status = 'suspended', name = 'Closed shop', about = 'This shop has closed its Pluger account.', city = 'Closed', phone = '+27600000000' where id = my_shop;
    delete from public.bank_accounts where shop_id = my_shop;
    delete from public.shop_checks where shop_id = my_shop;
  end if;

  -- Orders as a buyer: keep the record, drop who and where.
  update public.orders set buyer_email = '', delivery = jsonb_build_object('province', delivery ->> 'province', 'removed', true) where buyer_id = uid;
  update public.order_problems set details = '[removed]' where buyer_id = uid;

  update public.profiles set full_name = '', phone = null, role = 'buyer', email_notifications = false where id = uid;
  delete from public.admins where user_id = uid;

  -- Sign-in: closed for good, email freed.
  delete from auth.sessions where user_id = uid;
  delete from auth.refresh_tokens where user_id = uid::text;
  delete from auth.mfa_factors where user_id = uid;
  delete from auth.identities where user_id = uid;
  update auth.users set
    email = 'deleted-' || uid || '@deleted.invalid', phone = null, encrypted_password = '',
    raw_user_meta_data = jsonb_build_object('deleted', true), email_change = '', email_change_token_new = '',
    recovery_token = '', confirmation_token = '', banned_until = 'infinity'
  where id = uid;
end;
$$;
revoke all on function public.delete_my_account() from public, anon;
grant execute on function public.delete_my_account() to authenticated;

-- ---------------------------------------------------------------- Rate limits

-- At most `max` rows per person per `period` (trigger arguments: column, max, period).
create or replace function public.limit_rate()
returns trigger language plpgsql security definer set search_path = '' as $$
declare who uuid := (to_jsonb(new) ->> tg_argv[0])::uuid; n integer;
begin
  execute format('select count(*) from %I.%I where %I = $1 and created_at > now() - $2::interval', tg_table_schema, tg_table_name, tg_argv[0])
    into n using who, tg_argv[2];
  if n >= tg_argv[1]::integer then
    raise exception 'That’s a lot in a short time. Please try again later.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.limit_rate() from public, anon, authenticated;

drop trigger if exists limit_designs on public.designs;
create trigger limit_designs before insert on public.designs for each row execute function public.limit_rate('designer_id', '5', '1 day');
drop trigger if exists limit_crews on public.crews;
create trigger limit_crews before insert on public.crews for each row execute function public.limit_rate('owner_id', '3', '1 day');
drop trigger if exists limit_routes on public.routes;
create trigger limit_routes before insert on public.routes for each row execute function public.limit_rate('added_by', '10', '1 day');
drop trigger if exists limit_reports on public.reports;
create trigger limit_reports before insert on public.reports for each row execute function public.limit_rate('user_id', '20', '1 day');
drop trigger if exists limit_orders on public.orders;
create trigger limit_orders before insert on public.orders for each row execute function public.limit_rate('buyer_id', '10', '1 hour');

create index if not exists designs_designer on public.designs (designer_id, created_at);
create index if not exists crews_owner on public.crews (owner_id, created_at);
create index if not exists routes_added_by on public.routes (added_by, created_at);
create index if not exists reports_user on public.reports (user_id, created_at);
create index if not exists orders_buyer on public.orders (buyer_id, created_at);

-- ---------------------------------------------------------------- Launch checklist (Admin, Launch)

create or replace function public.launch_status()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare s record; jobs jsonb := '[]';
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into s from public.app_settings limit 1;
  if to_regclass('cron.job') is not null then
    execute 'select coalesce(jsonb_agg(jobname), ''[]'') from cron.job where active' into jobs;
  end if;
  return jsonb_build_object(
    'test_payments', s.test_payments, 'payfast_on', s.payfast_on, 'paystack_on', s.paystack_on,
    'payout_key', exists (select 1 from vault.secrets where name = 'payout_key'),
    'rls_off_tables', coalesce((select jsonb_agg(c.relname order by c.relname) from pg_class c join pg_namespace n on n.oid = c.relnamespace
                                where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity), '[]'),
    'cron_jobs', jobs,
    'admins', (select count(*) from public.admins),
    'approved_shops', (select count(*) from public.shops where status = 'approved'),
    'open_problems', (select count(*) from public.order_problems where status = 'open'),
    'overdue_problems', (select count(*) from public.order_problems where status = 'open' and created_at < now() - interval '5 days'),
    'demo_shops', (select count(*) from public.shops where status = 'approved' and name like '%(demo)' and about like 'Demo shop for trying Pluger%')
  );
end;
$$;
revoke all on function public.launch_status() from public, anon;
grant execute on function public.launch_status() to authenticated;

-- ---------------------------------------------------------------- Daily jobs (pg_cron)
-- Turn on pg_cron once (Database, Extensions), then these run by themselves:
--   unpaid orders cancelled every 10 minutes, deliveries confirmed after 14
--   days, and run shares older than 4 hours deleted every 15 minutes.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule(jobname) from cron.job where jobname like 'hamba-%';
    perform cron.schedule('pluger-cancel-unpaid', '*/10 * * * *', 'select public.cancel_stale_orders()');
    perform cron.schedule('pluger-auto-confirm', '15 2 * * *', 'select public.auto_confirm_deliveries()');
    perform cron.schedule('pluger-old-shares', '*/15 * * * *', 'select public.delete_old_shares()');
  end if;
end;
$$;

-- ---------------------------------------------------------------- Lock-down (Security Advisor)
-- Used only inside other functions: nobody calls these from the app.
-- (A shop's sales totals must not be readable by anyone else.)
revoke all on function public.shop_sold_cents(uuid) from public, anon, authenticated;
revoke all on function public.shop_successful_orders(uuid) from public, anon, authenticated;
-- Trigger functions are never called directly.
revoke all on function public.products_new_seller_limit() from public, anon, authenticated;
revoke all on function public.reports_hide_after_three() from public, anon, authenticated;

-- ---------------------------------------------------------------- Indexes for foreign keys (Performance Advisor)
-- Opening an order, a wallet or a shop's orders joins on these columns.
create index if not exists shop_orders_order_id_fk on public.shop_orders (order_id);
create index if not exists order_lines_shop_order_id_fk on public.order_lines (shop_order_id);
create index if not exists order_lines_product_id_fk on public.order_lines (product_id);
create index if not exists ledger_shop_order_id_fk on public.ledger (shop_order_id);
create index if not exists ledger_designer_id_fk on public.ledger (designer_id);
create index if not exists payouts_shop_id_fk on public.payouts (shop_id);
create index if not exists payouts_designer_id_fk on public.payouts (designer_id);
create index if not exists products_design_id_fk on public.products (design_id);
create index if not exists shop_checks_owner_id_fk on public.shop_checks (owner_id);
create index if not exists shop_checks_decided_by_fk on public.shop_checks (decided_by);
create index if not exists design_votes_user_id_fk on public.design_votes (user_id);
create index if not exists crew_members_user_id_fk on public.crew_members (user_id);
create index if not exists route_ratings_user_id_fk on public.route_ratings (user_id);
create index if not exists live_shares_user_id_fk on public.live_shares (user_id);
-- Home and Search: live products, newest first.
create index if not exists products_live_newest on public.products (created_at desc) where status = 'approved' and not hidden;
