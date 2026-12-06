-- Fix: people who are not logged in could not see a salon's services or stylists.
-- The read rules called owns_shop(), which only logged-in people may run, so the whole
-- read failed for visitors. Each rule is now two: one for everyone (no owner check),
-- and one for logged-in owners and admins. Safe to run again.

drop policy if exists "See services of open salons" on public.salon_services;
create policy "See services of open salons" on public.salon_services for select to anon, authenticated
  using (not hidden and exists (select 1 from public.shops s where s.id = shop_id and s.status = 'approved'));
drop policy if exists "Owners and admins see all services" on public.salon_services;
create policy "Owners and admins see all services" on public.salon_services for select to authenticated
  using (public.owns_shop(shop_id) or (select public.is_admin()));

drop policy if exists "See stylists of open salons" on public.salon_stylists;
create policy "See stylists of open salons" on public.salon_stylists for select to anon, authenticated
  using (exists (select 1 from public.shops s where s.id = shop_id and s.status = 'approved'));
drop policy if exists "Owners and admins see all stylists" on public.salon_stylists;
create policy "Owners and admins see all stylists" on public.salon_stylists for select to authenticated
  using (public.owns_shop(shop_id) or (select public.is_admin()));
