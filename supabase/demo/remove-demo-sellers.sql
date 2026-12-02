-- Takes the demo shops off Pluger before the public launch.
-- Their products are hidden and the shops suspended (orders that used them stay
-- in the records); the placeholder owner accounts stay banned.
update public.products set hidden = true where shop_id in (select id from public.shops where name like '%(demo)' and about like 'Demo shop for trying Pluger%');
update public.shops set status = 'suspended' where name like '%(demo)' and about like 'Demo shop for trying Pluger%';
select count(*) as demo_shops_still_open from public.shops where name like '%(demo)' and status = 'approved';
