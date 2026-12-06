begin;
do $$
declare u uuid; other uuid; sh uuid; o uuid; o2 uuid; res text := ''; r jsonb; off integer; lm timestamptz; shoe uuid; rid uuid; earn integer;
  p jsonb := (select jsonb_agg(jsonb_build_array(g, g)) from generate_series(1, 12) g);
begin
  select id into u from auth.users order by created_at desc limit 1;
  select id into other from auth.users where id <> u order by created_at limit 1;
  select id into sh from public.shops where status = 'approved' limit 1;
  lm := (date_trunc('month', now() at time zone 'Africa/Johannesburg') - interval '1 month') at time zone 'Africa/Johannesburg';
  res := 'default_on=' || (select rewards_on from public.app_settings limit 1)::text || ' levels=' || (select reward_levels from public.app_settings limit 1)::text;
  -- the runner's own shoes and runs, through the API rules
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  insert into public.shoes (name) values ('Test pair') returning id into shoe;
  insert into public.runs (started_at, duration_s, distance_m, path, source, shoe_id) values (lm + interval '3 days', 21000 * 0.36, 21000, p, 'gps', shoe) returning id into rid;
  insert into public.runs (started_at, duration_s, distance_m, path, source, shoe_id) values (lm + interval '9 days', 33000 * 0.36, 33000, p, 'gps', shoe);
  insert into public.runs (started_at, duration_s, distance_m, path, source) values (lm + interval '10 days', 600, 30000, p, 'gps');   -- a car
  insert into public.runs (started_at, duration_s, distance_m, path, source) values (lm + interval '11 days', 300, 800, p, 'gps');     -- under 1 km
  reset role;
  update public.runs set created_at = started_at + interval '4 hours' where user_id = u and started_at >= lm;  -- as if saved on the day (a run saved weeks late does not count)
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || ' | shoes_seen=' || (select count(*) from public.shoes)::text || ' shoe_on_run=' || (select (shoe_id = shoe)::text from public.runs where id = rid);
  res := res || ' | late_saved_counts=' || (select public.my_runner_reward() ->> 'last_metres');
  r := public.my_runner_reward();
  res := res || ' | off:' || (r ->> 'on') || ' last=' || (r ->> 'last_metres') || ' pct=' || (r ->> 'pct');
  begin perform public.set_rewards_on(true); res := res || ' | nonadmin:ran(bad)'; exception when others then res := res || ' | nonadmin:' || sqlerrm; end;
  reset role;
  -- another runner cannot see the pair, nor put a run on it
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || ' | other_sees_shoes=' || (select count(*) from public.shoes where id = shoe)::text;
  insert into public.runs (started_at, duration_s, distance_m, path, source, shoe_id) values (lm + interval '3 days', 1800, 5000, p, 'gps', shoe) returning id into rid;
  res := res || ' other_run_shoe=' || coalesce((select shoe_id::text from public.runs where id = rid), 'null');
  reset role;
  update public.app_settings set rewards_on = true where id;
  -- two unpaid orders for the runner
  begin
    insert into public.orders (buyer_id, buyer_email, method, total_cents, delivery) values (u, 't@x.co', 'test', 89900, '{}'::jsonb) returning id into o;
    insert into public.shop_orders (order_id, shop_id, items_cents, delivery_cents, commission_cents, seller_earns_cents) values (o, sh, 89900, 0, 12586, 77314);
    insert into public.orders (buyer_id, buyer_email, method, total_cents, delivery) values (u, 't@x.co', 'test', 50000, '{}'::jsonb) returning id into o2;
    insert into public.shop_orders (order_id, shop_id, items_cents, delivery_cents, commission_cents, seller_earns_cents) values (o2, sh, 50000, 0, 7000, 43000);
  exception when others then res := res || ' | ORDER SETUP FAILED: ' || sqlerrm; raise exception 'RESULT %', res; end;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  r := public.my_runner_reward();
  res := res || ' | on: last=' || (r ->> 'last_metres') || ' pct=' || (r ->> 'pct') || ' used=' || (r ->> 'used');
  off := public.use_runner_reward(o);
  res := res || ' | first_off=' || off;
  res := res || ' second_off=' || public.use_runner_reward(o2) || ' again_same=' || public.use_runner_reward(o);
  r := public.my_runner_reward(); res := res || ' used_now=' || (r ->> 'used');
  reset role;
  select total_cents into off from public.orders where id = o; select seller_earns_cents into earn from public.shop_orders where order_id = o;
  res := res || ' | order_total=' || off || ' reward=' || (select reward_cents from public.orders where id = o) || ' seller_earns=' || earn;
  -- the first order is cancelled unpaid: the reward is free again
  update public.orders set status = 'cancelled' where id = o;
  perform set_config('request.jwt.claims', json_build_object('sub', other, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin perform public.use_runner_reward(o2); res := res || ' | stranger:ran(bad)'; exception when others then res := res || ' | stranger:' || sqlerrm; end;
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', u, 'role', 'authenticated')::text, true);
  set local role authenticated;
  res := res || ' | after_cancel_off=' || public.use_runner_reward(o2);
  reset role;
  raise exception 'RESULT %', res;
end $$;
rollback;
