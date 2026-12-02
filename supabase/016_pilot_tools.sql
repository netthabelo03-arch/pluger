-- Sprint 9: tools for the pilot with the first real sellers.
-- Run after 015. Safe to run again.
--
--   1. New sellers may mark "The buyer collected it" (own delivery still needs
--      2 successful orders). The buyer confirms with "I got it".
--   2. Go-live switch: admins hide the demo shops and turn off test payments in
--      one step, and can switch back while testing.
--   3. Seller invite links: an admin makes a personal link for a trusted
--      seller; their shop is marked "Invited" and shown first for approval.
--   4. Information requests: an admin downloads one person's information file
--      when they ask for it by email (POPIA). Every download is logged.
--   5. Usage: database size, photo storage and accounts, against the free plan.

-- ---------------------------------------------------------------- 1. Collection for new sellers
create or replace function public.send_shop_order(shop_order uuid, method text, courier_name text, tracking_number text, note text)
returns void language plpgsql security definer set search_path = '' as $$
declare so record; clean_note text := btrim(coalesce(note, ''));
begin
  select * into so from public.shop_orders where id = shop_order for update;
  if so is null or not public.owns_shop(so.shop_id) then raise exception 'Not your order' using errcode = '42501'; end if;
  if so.status <> 'paid' then raise exception 'This order is %', so.status using errcode = '22023'; end if;
  if method not in ('courier', 'collection', 'own') then raise exception 'Choose how it was sent' using errcode = '22023'; end if;
  if method = 'own' and public.shop_successful_orders(so.shop_id) < 2 then
    raise exception 'New sellers deliver with a tracked courier, or the buyer collects, until their first 2 successful orders.' using errcode = '22023';
  end if;
  if method = 'courier' then
    if tracking_number !~ '^[A-Z0-9-]{6,40}$' or char_length(coalesce(courier_name, '')) < 2 then
      raise exception 'A tracked courier and tracking number are needed' using errcode = '22023';
    end if;
    update public.shop_orders set status = 'shipped', delivery_method = 'courier', courier = courier_name, tracking = tracking_number,
      delivery_note = '', shipped_at = now() where id = shop_order;
  else
    if char_length(clean_note) < 3 or char_length(clean_note) > 120 then
      raise exception 'Say where and when it was handed over.' using errcode = '22023';
    end if;
    update public.shop_orders set status = 'shipped', delivery_method = method, courier = null, tracking = null,
      delivery_note = clean_note, shipped_at = now() where id = shop_order;
  end if;
end;
$$;
revoke all on function public.send_shop_order(uuid, text, text, text, text) from public, anon;
grant execute on function public.send_shop_order(uuid, text, text, text, text) to authenticated;

-- ---------------------------------------------------------------- 2. Go live
alter table public.app_settings add column if not exists live_at timestamptz;
alter table public.shops add column if not exists demo boolean not null default false;
update public.shops set demo = true where name like '%(demo)' and about like 'Demo shop for trying Pluger%';

create or replace function public.go_live(live boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare s record;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select * into s from public.app_settings limit 1;
  if live then
    if not (s.payfast_on or s.paystack_on) then
      raise exception 'Turn on PayFast or Paystack first, or buyers cannot pay' using errcode = '22023';
    end if;
    update public.app_settings set test_payments = false, live_at = now();
    update public.shops set status = 'suspended' where demo and status = 'approved';
  else
    update public.app_settings set test_payments = true, live_at = null;
    update public.shops set status = 'approved' where demo and status = 'suspended';
  end if;
end;
$$;
revoke all on function public.go_live(boolean) from public, anon;
grant execute on function public.go_live(boolean) to authenticated;

-- ---------------------------------------------------------------- 3. Seller invites
create table if not exists public.seller_invites (
  token text primary key default replace(gen_random_uuid()::text, '-', ''),
  name text not null check (char_length(name) between 2 and 80),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '30 days',
  used_by uuid references auth.users (id) on delete set null,
  used_at timestamptz
);
alter table public.seller_invites enable row level security;
revoke all on public.seller_invites from anon, authenticated;
create index if not exists seller_invites_used_by on public.seller_invites (used_by);
create index if not exists seller_invites_created_by on public.seller_invites (created_by);
alter table public.shops add column if not exists invited boolean not null default false;

create or replace function public.create_seller_invite(name text)
returns text language plpgsql security definer set search_path = '' as $$
declare clean text := btrim(coalesce(name, '')); t text;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if char_length(clean) < 2 or char_length(clean) > 80 then raise exception 'Write who the invite is for (2 to 80 characters)' using errcode = '22023'; end if;
  insert into public.seller_invites (name, created_by) values (clean, auth.uid()) returning token into t;
  return t;
end;
$$;
revoke all on function public.create_seller_invite(text) from public, anon;
grant execute on function public.create_seller_invite(text) to authenticated;

create or replace function public.admin_invites()
returns table (token text, name text, created_at timestamptz, expires_at timestamptz, used_at timestamptz, shop_name text, shop_status text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return query select i.token, i.name, i.created_at, i.expires_at, i.used_at, s.name, s.status
    from public.seller_invites i left join public.shops s on s.owner_id = i.used_by
    order by i.created_at desc limit 100;
end;
$$;
revoke all on function public.admin_invites() from public, anon;
grant execute on function public.admin_invites() to authenticated;

create or replace function public.cancel_seller_invite(invite text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  delete from public.seller_invites where token = invite and used_by is null;
end;
$$;
revoke all on function public.cancel_seller_invite(text) from public, anon;
grant execute on function public.cancel_seller_invite(text) to authenticated;

-- The invited seller opens the link while logged in. Returns the invite's name.
create or replace function public.claim_seller_invite(invite text)
returns text language plpgsql security definer set search_path = '' as $$
declare i record; uid uuid := auth.uid();
begin
  if uid is null then raise exception 'Log in first' using errcode = '42501'; end if;
  select * into i from public.seller_invites where token = invite for update;
  if not found then raise exception 'This invite link is not valid. Ask Pluger for a new one' using errcode = '22023'; end if;
  if i.used_by is not null and i.used_by <> uid then raise exception 'This invite link was already used. Ask Pluger for a new one' using errcode = '22023'; end if;
  if i.used_by is null and i.expires_at < now() then raise exception 'This invite link has expired. Ask Pluger for a new one' using errcode = '22023'; end if;
  if i.used_by is null then
    if exists (select 1 from public.seller_invites where used_by = uid) then
      raise exception 'You already used an invite link' using errcode = '22023';
    end if;
    update public.seller_invites set used_by = uid, used_at = now() where token = invite;
  end if;
  update public.shops set invited = true where owner_id = uid;
  return i.name;
end;
$$;
revoke all on function public.claim_seller_invite(text) from public, anon;
grant execute on function public.claim_seller_invite(text) to authenticated;

-- A shop opened after the invite was claimed is marked too.
create or replace function public.shops_mark_invited()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  new.invited := exists (select 1 from public.seller_invites where used_by = new.owner_id);
  return new;
end;
$$;
revoke all on function public.shops_mark_invited() from public, anon, authenticated;
drop trigger if exists shops_mark_invited on public.shops;
create trigger shops_mark_invited before insert on public.shops for each row execute function public.shops_mark_invited();

-- ---------------------------------------------------------------- 4. Information requests
create table if not exists public.information_requests (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users (id) on delete set null,
  user_id uuid references auth.users (id) on delete set null,
  email text not null,
  created_at timestamptz not null default now()
);
alter table public.information_requests enable row level security;
revoke all on public.information_requests from anon, authenticated;
create index if not exists information_requests_admin on public.information_requests (admin_id);
create index if not exists information_requests_user on public.information_requests (user_id);

create or replace function public.information_for(uid uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare my_shop uuid;
begin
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
revoke all on function public.information_for(uuid) from public, anon, authenticated;

create or replace function public.my_information()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Log in first' using errcode = '42501'; end if;
  return public.information_for(auth.uid());
end;
$$;
revoke all on function public.my_information() from public, anon;
grant execute on function public.my_information() to authenticated;

create or replace function public.admin_user_information(email text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid; clean text := lower(btrim(coalesce(email, '')));
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  select u.id into uid from auth.users u where lower(u.email) = clean;
  if uid is null then raise exception 'No account uses that email address' using errcode = '22023'; end if;
  insert into public.information_requests (admin_id, user_id, email) values (auth.uid(), uid, clean);
  return public.information_for(uid);
end;
$$;
revoke all on function public.admin_user_information(text) from public, anon;
grant execute on function public.admin_user_information(text) to authenticated;

-- ---------------------------------------------------------------- 5. Usage against the free plan
create or replace function public.admin_usage()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'storage_bytes', coalesce((select sum((o.metadata ->> 'size')::bigint) from storage.objects o), 0),
    'photos', (select count(*) from storage.objects o where o.bucket_id = 'product-photos'),
    'accounts', (select count(*) from auth.users),
    'active_30_days', (select count(*) from auth.users u where u.last_sign_in_at > now() - interval '30 days'),
    'shops', (select count(*) from public.shops where status = 'approved' and not demo),
    'products', (select count(*) from public.products p join public.shops s on s.id = p.shop_id where p.status = 'approved' and not s.demo),
    'paid_orders', (select count(*) from public.orders where status = 'paid'),
    'live_at', (select live_at from public.app_settings limit 1)
  );
end;
$$;
revoke all on function public.admin_usage() from public, anon;
grant execute on function public.admin_usage() to authenticated;

-- launch_status also says whether Pluger is live.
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
    'demo_shops', (select count(*) from public.shops where status = 'approved' and demo),
    'live_at', s.live_at
  );
end;
$$;
revoke all on function public.launch_status() from public, anon;
grant execute on function public.launch_status() to authenticated;
