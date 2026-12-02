-- Sprint 6: Run safe upgrades.
--   * emergency contacts (up to 3 each, only you can see them) for SOS texts
--   * crew meeting points, route start points (public places on the map)
--   * SOS text counter per share, and the sms_on switch
-- Run once after 006_launch.sql (SQL Editor, paste, Run). Safe to run again.

-- ---------------------------------------------------------------- Emergency contacts

create table if not exists public.emergency_contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 40),
  phone text not null check (phone ~ '^\+27[6-8][0-9]{8}$'),
  created_at timestamptz not null default now(),
  unique (user_id, phone)
);
create index if not exists emergency_contacts_user on public.emergency_contacts (user_id);
alter table public.emergency_contacts enable row level security;
drop policy if exists "People see their own contacts" on public.emergency_contacts;
create policy "People see their own contacts" on public.emergency_contacts for select to authenticated
  using (user_id = (select auth.uid()));
drop policy if exists "People add their own contacts" on public.emergency_contacts;
create policy "People add their own contacts" on public.emergency_contacts for insert to authenticated
  with check (user_id = (select auth.uid()));
drop policy if exists "People remove their own contacts" on public.emergency_contacts;
create policy "People remove their own contacts" on public.emergency_contacts for delete to authenticated
  using (user_id = (select auth.uid()));
revoke all on public.emergency_contacts from anon, authenticated;
grant select, delete on public.emergency_contacts to authenticated;
grant insert (user_id, name, phone) on public.emergency_contacts to authenticated;

-- At most 3 each.
create or replace function public.emergency_contacts_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if (select count(*) from public.emergency_contacts where user_id = new.user_id) >= 3 then
    raise exception 'You can save up to 3 contacts.' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.emergency_contacts_limit() from public, anon, authenticated;
drop trigger if exists emergency_contacts_limit on public.emergency_contacts;
create trigger emergency_contacts_limit before insert on public.emergency_contacts
  for each row execute function public.emergency_contacts_limit();

-- ---------------------------------------------------------------- Places on the map
-- Rounded to about 1 m, and inside South Africa (with Lesotho and Eswatini).

alter table public.crews add column if not exists meet_point text not null default '' check (char_length(meet_point) <= 80);
alter table public.crews add column if not exists meet_lat numeric(8, 5);
alter table public.crews add column if not exists meet_lng numeric(8, 5);
alter table public.routes add column if not exists start_lat numeric(8, 5);
alter table public.routes add column if not exists start_lng numeric(8, 5);

alter table public.crews drop constraint if exists crews_meet_place;
alter table public.crews add constraint crews_meet_place check (
  (meet_lat is null and meet_lng is null)
  or (meet_lat between -35.5 and -21.5 and meet_lng between 15.5 and 33.5));
alter table public.routes drop constraint if exists routes_start_place;
alter table public.routes add constraint routes_start_place check (
  (start_lat is null and start_lng is null)
  or (start_lat between -35.5 and -21.5 and start_lng between 15.5 and 33.5));

-- Members may set these when adding a crew or route (column grants from 004 list the others).
grant insert (meet_point, meet_lat, meet_lng), update (meet_point, meet_lat, meet_lng) on public.crews to authenticated;
grant insert (start_lat, start_lng) on public.routes to authenticated;

-- ---------------------------------------------------------------- SOS texts

alter table public.live_shares add column if not exists sms_sent integer not null default 0 check (sms_sent between 0 and 5);
alter table public.app_settings add column if not exists sms_on boolean not null default false;
-- Every SOS text sent, so ending and restarting a share can't get around the
-- limit (the sos-sms function allows 6 per person a day). Server only.
create table if not exists public.sos_text_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  recipients integer not null,
  sent_at timestamptz not null default now()
);
create index if not exists sos_text_log_user on public.sos_text_log (user_id, sent_at);
alter table public.sos_text_log enable row level security;
revoke all on public.sos_text_log from anon, authenticated;
-- Switch on once the BulkSMS secrets are added to the Edge Functions:
--   update public.app_settings set sms_on = true;

-- My information (POPIA) now includes emergency contacts.
create or replace function public.my_emergency_contacts()
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('name', name, 'phone', phone)), '[]') from public.emergency_contacts where user_id = auth.uid();
$$;
revoke all on function public.my_emergency_contacts() from public, anon;
grant execute on function public.my_emergency_contacts() to authenticated;

-- Updated from 006: deleting an account also deletes emergency contacts.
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
