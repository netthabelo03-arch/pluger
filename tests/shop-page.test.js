// The new shop page (Option A): initials, the shop's types, sorting, best seller, review breakdown.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shopInitials, shopCategories, sortShopProducts, bestSellerId, starBreakdown, highlightReview } from '../src/market/shop-page.js';

const P = [
  { id: 'a', subcategory: 'Sneakers', price_cents: 89900, sold_count: 3, view_count: 1, created_at: '2026-11-02' },
  { id: 'b', subcategory: 'Sneakers', price_cents: 119900, sold_count: 0, view_count: 9, created_at: '2026-11-05' },
  { id: 'c', subcategory: 'Sandals & slides', price_cents: 24900, sold_count: 1, view_count: 0, created_at: '2026-11-01' },
];

test('initials for shops without a logo', () => {
  assert.equal(shopInitials('Kasi Kicks'), 'KK');
  assert.equal(shopInitials('klop'), 'K');
  assert.equal(shopInitials('Ilala Weave (demo)'), 'IW');
  assert.equal(shopInitials(''), '?');
});

test('the shop’s own types, most used first', () => {
  assert.deepEqual(shopCategories(P), [{ name: 'Sneakers', count: 2 }, { name: 'Sandals & slides', count: 1 }]);
  assert.deepEqual(shopCategories([{ subcategory: '' }]), []);
});

test('sorting and filtering in the shop', () => {
  assert.deepEqual(sortShopProducts(P, 'popular').map((p) => p.id), ['a', 'c', 'b']);
  assert.deepEqual(sortShopProducts(P, 'new').map((p) => p.id), ['b', 'a', 'c']);
  assert.deepEqual(sortShopProducts(P, 'price-low').map((p) => p.id), ['c', 'a', 'b']);
  assert.deepEqual(sortShopProducts(P, 'price-high', 'Sneakers').map((p) => p.id), ['b', 'a']);
});

test('best seller only when something sold', () => {
  assert.equal(bestSellerId(P), 'a');
  assert.equal(bestSellerId([{ id: 'x', sold_count: 0 }]), null);
});

test('review breakdown and the highlighted review', () => {
  const reviews = [
    { stars: 5, comment: '', created_at: '2026-12-01' },
    { stars: 4, comment: 'Good', created_at: '2026-12-02' },
    { stars: 5, comment: 'Great fit', created_at: '2026-11-30' },
    { stars: 1, comment: 'Late', created_at: '2026-12-02' },
  ];
  assert.deepEqual(starBreakdown(reviews).map((b) => [b.stars, b.count, b.percent]), [[5, 2, 50], [4, 1, 25], [3, 0, 0], [2, 0, 0], [1, 1, 25]]);
  assert.equal(highlightReview(reviews).comment, 'Great fit', 'words, most stars');
  assert.equal(highlightReview([{ stars: 5, comment: '' }]), null);
});

test('the database keeps logos and covers inside the shop’s own folder; admins can remove them', () => {
  const sql = readFileSync(new URL('../supabase/020_shop_look.sql', import.meta.url), 'utf8');
  assert.match(sql, /split_part\(new\.logo_path, '\/', 1\) <> new\.id::text/);
  assert.match(sql, /split_part\(new\.cover_path, '\/', 1\) <> new\.id::text/);
  assert.match(sql, /grant update \(logo_path, cover_path\) on public\.shops to authenticated;/);
  assert.match(sql, /function public\.admin_clear_shop_look[\s\S]*is_admin\(\)/);
});

test('inline widths are set from script, which the live site’s security policy allows', () => {
  const dom = readFileSync(new URL('../src/dom.js', import.meta.url), 'utf8');
  assert.match(dom, /if \(name === 'style'\) node\.style\.cssText = value;/);
});

test('live cover: a picture then a write-up for each product, mixed; none without photos', async () => {
  globalThis.document ??= undefined;
  const src = readFileSync(new URL('../src/screens/shop.js', import.meta.url), 'utf8');
  const fn = new Function(`${src.match(/export function coverProducts[\s\S]*?\n}\n/)[0].replace('export ', '')}; return coverProducts;`)();
  const a = { id: 'a', photos: ['a'] }; const b = { id: 'b', photos: ['b'] }; const c = { id: 'c', photos: ['c'] };
  const mixed = fn([a, b, c, { id: 'd', photos: [] }], 30);
  assert.deepEqual([...new Set(mixed.map((p) => p.id))].sort(), ['a', 'b', 'c'], 'every product with a photo is used');
  assert.ok(mixed.every((x, i) => i === 0 || x !== mixed[i - 1]), 'no product twice in a row');
  assert.deepEqual(fn([a, b], 6), fn([a, b], 6), 'the same every time');
  assert.deepEqual(fn([{ photos: [] }]), []);
  assert.equal(fn([a]).length, 10, 'one product repeats to fill the strip');
  assert.match(src, /live-strip__photo[\s\S]*live-strip__ad/, 'picture first, then an advert line');
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.live-strip \{ animation: none; \} \}/);
});

test('cover adverts: a different line and a different look each time', async () => {
  const { adFor, AD_LINES, AD_STYLES } = await import('../src/market/shop-page.js');
  const ads = Array.from({ length: 10 }, (_, i) => adFor(i));
  assert.equal(new Set(ads.map((a) => a.text)).size, 10, 'no line repeats in one strip');
  assert.ok(ads.every((a, i) => i === 0 || a.style !== ads[i - 1].style), 'next to each other, never the same font');
  assert.equal(adFor(0).text, 'Ready for every event');
  assert.ok(ads.every((a) => AD_LINES.includes(a.text) && AD_STYLES.includes(a.style)));
});

test('cover adverts: beauty lines for beauty products, manly lines for men', async () => {
  const { adFor, adKind, AD_LINES, BEAUTY_AD_LINES, MEN_AD_LINES } = await import('../src/market/shop-page.js');
  assert.equal(adKind({ category: 'beauty', subcategory: 'Skincare', audience: 'women' }), 'beauty');
  assert.equal(adKind({ category: 'beauty', subcategory: 'Men’s grooming', audience: 'unisex' }), 'men');
  assert.equal(adKind({ category: 'clothing', subcategory: 'Shirts & blouses', audience: 'men' }), 'men');
  assert.equal(adKind({ category: 'shoes', subcategory: 'Sneakers', audience: 'unisex' }), 'general');
  for (let i = 0; i < 10; i++) {
    assert.ok(BEAUTY_AD_LINES.includes(adFor(i, { category: 'beauty' }).text));
    assert.ok(MEN_AD_LINES.includes(adFor(i, { audience: 'men' }).text));
    assert.ok(AD_LINES.includes(adFor(i, { category: 'shoes' }).text));
  }
  assert.equal(new Set(Array.from({ length: 10 }, (_, i) => adFor(i, { category: 'beauty' }).text)).size, 10, 'no beauty line repeats in one strip');
});

test('shop feature video: type, size and length are checked before upload', async () => {
  const { checkShopVideo, videoUrl, VIDEO_MAX_BYTES } = await import('../src/market/api.js');
  assert.equal(checkShopVideo({ type: 'video/mp4', size: 5e6, seconds: 30 }).ok, true);
  assert.equal(checkShopVideo({ type: 'video/quicktime', size: 5e6 }).ok, true, 'length unknown is allowed');
  assert.match(checkShopVideo({ type: 'video/avi', size: 5e6 }).error, /MP4, WebM or MOV/);
  assert.match(checkShopVideo({ type: 'video/mp4', size: VIDEO_MAX_BYTES + 1 }).error, /25 MB/);
  assert.match(checkShopVideo({ type: "video/mp4", size: 5e6, seconds: 75 }).error, /Trim the video to 1 minute/);
  assert.equal(videoUrl(''), '');
  assert.equal(videoUrl('blob:x'), 'blob:x');
  const sql = readFileSync(new URL('../supabase/025_shop_feature.sql', import.meta.url), 'utf8');
  assert.match(sql, /'shop-videos', 'shop-videos', true, 26214400/);
  assert.match(sql, /feature_path.*own shop/s);
});

test('editors: filters and video trims behave like the iPhone', async () => {
  const { filterString, zoomLimits, clampOffset } = await import('../src/market/cropper.js');
  const { clampTrim, clock } = await import('../src/market/video-editor.js');
  assert.equal(filterString('original'), 'none');
  assert.equal(filterString('mono', { light: 120 }), 'grayscale(1) contrast(1.1) brightness(1.2)');
  const wide = zoomLimits(1000, 1000, 320, 180);
  assert.deepEqual([wide.min, wide.cover], [0.18, 0.32], '16:9 frame: whole photo fits the height, cover fills the width');
  assert.deepEqual(clampOffset({ x: 0, y: 50 }, 320, 320, 320, 180), { x: 0, y: 0 });
  assert.deepEqual(clampTrim({ start: 0, end: 200 }, 150, 'end'), { start: 90, end: 150 }, 'end past the limit pulls the start along');
  assert.deepEqual(clampTrim({ start: 10, end: 90 }, 150, 'start'), { start: 10, end: 70 }, 'start keeps at most 60 seconds');
  assert.deepEqual(clampTrim({ start: 20, end: 20.2 }, 150, 'end'), { start: 19.2, end: 20.2 }, 'at least 1 second');
  assert.deepEqual(clampTrim({ start: 0, end: 30 }, 12, 'end'), { start: 0, end: 12 });
  assert.equal(clock(65), '1:05');
});
