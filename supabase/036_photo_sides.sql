-- 036: product photos show four sides: front (required), back, left side and
-- right side (optional). photo_sides says which side each photo is, in the same
-- order as photos, e.g. photos = {a, b}, photo_sides = {front, right}.

alter table public.products add column if not exists photo_sides text[];
alter table public.products drop constraint if exists products_photo_sides;
alter table public.products add constraint products_photo_sides check (
  photo_sides is null or (
    cardinality(photo_sides) = cardinality(photos)
    and photo_sides <@ array['front', 'back', 'left', 'right']::text[]
  )
);
grant insert (photo_sides) on public.products to authenticated;
grant update (photo_sides) on public.products to authenticated;
