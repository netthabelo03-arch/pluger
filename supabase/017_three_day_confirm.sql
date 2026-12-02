-- Orders count as delivered 3 days after they are sent (was 14), when the
-- buyer has not tapped "I got it" and has no open problem. Run after 016.
-- Safe to run again.
--
--   * The job now runs every hour, so 3 days means 3 days.
--   * Orders confirmed this way are marked auto_confirmed. For 14 days the buyer
--     can still report "It never arrived" on them (a slow courier), which holds
--     the seller's money again until an admin decides.

alter table public.shop_orders add column if not exists auto_confirmed boolean not null default false;

create or replace function public.auto_confirm_deliveries()
returns integer language plpgsql security definer set search_path = '' as $$
declare so record; n integer := 0;
begin
  for so in select s.id from public.shop_orders s
            where s.status = 'shipped' and s.shipped_at < now() - interval '3 days' and not public.has_open_problem(s.id) loop
    update public.shop_orders set auto_confirmed = true where id = so.id;
    perform public.release_shop_order(so.id);
    n := n + 1;
  end loop;
  return n;
end;
$$;
revoke all on function public.auto_confirm_deliveries() from public, anon, authenticated;
grant execute on function public.auto_confirm_deliveries() to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('pluger-auto-confirm') where exists (select 1 from cron.job where jobname = 'pluger-auto-confirm');
    perform cron.schedule('pluger-auto-confirm', '15 * * * *', 'select public.auto_confirm_deliveries()');
  end if;
end $$;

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
  -- Confirmed by the 3-day rule, not by the buyer: a slow parcel can still be reported.
  if so.status = 'delivered' and so.auto_confirmed and now() - so.delivered_at <= interval '14 days' then allowed := array_append(allowed, 'not_arrived'); end if;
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
