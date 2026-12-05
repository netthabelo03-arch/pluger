-- Salons choose their own advert plan (and shops their own boost).
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.
--
-- The owner picks Basic, Featured or Premium (a shop that sells products: Featured or
-- Premium, once approved). The choice waits for payment; an admin marks it paid, as before,
-- and can still set or change a plan in Admin, Money. Featured and Premium keep their
-- limited spots per city, counted for salons and for shops separately.

create or replace function public.choose_salon_plan(new_plan text)
returns void language plpgsql security definer set search_path = '' as $$
declare sh public.shops; st record; price integer; spots integer; taken integer;
begin
  select * into sh from public.shops where owner_id = auth.uid();
  if sh is null then raise exception 'Open a shop first' using errcode = '22023'; end if;
  if sh.status = 'suspended' then raise exception 'Your shop is suspended' using errcode = '22023'; end if;
  if sh.kind = 'salon' then
    if new_plan is null or new_plan not in ('basic', 'featured', 'premium') then raise exception 'Choose Basic, Featured or Premium' using errcode = '22023'; end if;
  else
    if sh.status <> 'approved' then raise exception 'You can boost your shop once it is approved' using errcode = '22023'; end if;
    if new_plan is null or new_plan not in ('featured', 'premium') then raise exception 'Choose Featured or Premium' using errcode = '22023'; end if;
  end if;
  select * into st from public.app_settings limit 1;
  price := case new_plan when 'basic' then st.salon_basic_cents when 'featured' then st.salon_featured_cents else st.salon_premium_cents end;
  if price is null then raise exception 'Pluger hasn''t set a price for this plan yet' using errcode = '22023'; end if;
  if new_plan in ('featured', 'premium') then
    spots := case new_plan when 'featured' then st.salon_featured_spots else st.salon_premium_spots end;
    select count(*) into taken from public.shops s
     where s.id <> sh.id and s.kind = sh.kind and lower(btrim(s.city)) = lower(btrim(sh.city))
       and (s.plan_requested = new_plan or (s.plan = new_plan and s.plan_until > now()));
    if taken >= spots then
      raise exception '% is full in % (% %). Choose another plan for now', initcap(new_plan), sh.city, spots, case when sh.kind = 'salon' then 'salons' else 'shops' end using errcode = '22023';
    end if;
  end if;
  -- Choosing the plan that is already paid and running just clears any other pending choice.
  update public.shops set plan_requested = case when plan = new_plan and plan_until > now() then null else new_plan end where id = sh.id;
end $$;
revoke all on function public.choose_salon_plan(text) from public, anon;
grant execute on function public.choose_salon_plan(text) to authenticated;
