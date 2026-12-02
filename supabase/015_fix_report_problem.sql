-- Fix: reporting a problem failed with "malformed array literal" (D-005).
-- Adding one reason to the list now uses array_append. Run after 014. Safe to run again.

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
