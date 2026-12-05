-- Fix: settings could not be saved from the app.
-- Supabase refuses an UPDATE with no WHERE clause when it comes through the app's API, even
-- inside a function. Four admin functions updated the one-row settings table that way, so
-- "Save prices" (salon plans), the Studio prize minimum, payment fee rates and Go live all
-- failed with "Something went wrong". Each now says which row: where id.
-- Run once in the Supabase dashboard: SQL Editor, paste, Run. Safe to run again.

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
    update public.app_settings set test_payments = false, live_at = now() where id;
    update public.shops set status = 'suspended' where demo and status = 'approved';
  else
    update public.app_settings set test_payments = true, live_at = null where id;
    update public.shops set status = 'approved' where demo and status = 'suspended';
  end if;
end;
$$;
revoke all on function public.go_live(boolean) from public, anon;
grant execute on function public.go_live(boolean) to authenticated;

create or replace function public.set_studio_prize_min(cents integer)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if cents is null or cents < 0 or cents > 10000000 then raise exception 'Enter an amount from R0 to R100 000' using errcode = '22023'; end if;
  update public.app_settings set studio_prize_min_cents = cents where id;
end $$;
revoke all on function public.set_studio_prize_min(integer) from public, anon;
grant execute on function public.set_studio_prize_min(integer) to authenticated;

create or replace function public.set_salon_plan_prices(basic integer, featured integer, premium integer, featured_spots integer, premium_spots integer)
returns void language plpgsql security definer set search_path = '' as $$
declare old record;
begin
  if not public.is_admin() then raise exception 'Admins only' using errcode = '42501'; end if;
  if coalesce(basic, 0) < 0 or coalesce(featured, 0) < 0 or coalesce(premium, 0) < 0
     or greatest(coalesce(basic, 0), coalesce(featured, 0), coalesce(premium, 0)) > 10000000 then
    raise exception 'Enter prices from R0 to R100 000' using errcode = '22023';
  end if;
  if featured_spots is null or featured_spots < 1 or featured_spots > 1000 or premium_spots is null or premium_spots < 1 or premium_spots > 100 then
    raise exception 'Enter 1 to 1000 Featured spots and 1 to 100 Premium spots' using errcode = '22023';
  end if;
  select * into old from public.app_settings limit 1;
  update public.app_settings set salon_basic_cents = basic, salon_featured_cents = featured, salon_premium_cents = premium,
    salon_featured_spots = featured_spots, salon_premium_spots = premium_spots,
    salon_prices_changed_at = case when (old.salon_basic_cents, old.salon_featured_cents, old.salon_premium_cents) is distinct from (basic, featured, premium)
                                   then now() else old.salon_prices_changed_at end where id;
end $$;
revoke all on function public.set_salon_plan_prices(integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.set_salon_plan_prices(integer, integer, integer, integer, integer) to authenticated;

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

