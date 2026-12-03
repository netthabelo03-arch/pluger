// Sprint 10: shop pages, buyer reviews, and the payout window.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDemoReviews, checkReview, checkReply, checkFlag, starsText, ratingText, reviewWindow, shopFacts } from '../src/market/reviews.js';
import { createDemoMarket } from '../src/market/api.js';
import { walletTotals } from '../src/market/orders.js';
import { parseRoute, hashFor, PROTECTED_SCREENS } from '../src/router.js';
import { countTabs } from '../src/admin-counts.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const DAY = 86400000;

function storeWithOrder(status = 'delivered', deliveredDaysAgo = 1) {
  const store = memory();
  store.setItem('hamba.market.v1', JSON.stringify({ shops: [{ id: 'shop-1', owner_id: 'seller', name: 'Kasi Kicks', status: 'approved', created_at: '2026-11-01T00:00:00Z' }], products: [] }));
  store.setItem('hamba.orders.v1', JSON.stringify({ orders: [{ id: 'o1', buyer_id: 'buyer', parts: [{ id: 'part-1', shop_id: 'shop-1', status, delivered_at: new Date(Date.now() - deliveredDaysAgo * DAY).toISOString() }] }] }));
  return store;
}

test('review rules and words', () => {
  assert.equal(checkReview({ stars: 0, comment: '' }).ok, false);
  assert.equal(checkReview({ stars: 6, comment: '' }).ok, false);
  assert.deepEqual(checkReview({ stars: 4, comment: '  Great   packing ' }).value, { stars: 4, comment: 'Great packing' });
  assert.equal(checkReview({ stars: 5, comment: 'x'.repeat(501) }).ok, false);
  assert.equal(starsText(4), '★★★★☆');
  assert.equal(ratingText({ rating: 4.5, reviews: 12 }), '4.5 ★ (12 reviews)');
  assert.equal(ratingText({ rating: 5, reviews: 1 }), '5.0 ★ (1 review)');
  assert.equal(ratingText({ reviews: 0 }), 'No reviews yet');
  assert.equal(checkReply('x').ok, false);
  assert.equal(checkFlag('bad').ok, false);
  assert.match(shopFacts({ since: '2026-11-01T00:00:00Z', delivered: 3 }), /^On Pluger since .*2026 · 3 orders delivered$/);
});

test('reviews open once delivered, for 60 days; changes for 7 days', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  const ago = (d) => new Date(now - d * DAY).toISOString();
  assert.equal(reviewWindow({ status: 'shipped' }, null, now).open, false);
  assert.equal(reviewWindow({ status: 'delivered', delivered_at: ago(10) }, null, now).open, true);
  assert.equal(reviewWindow({ status: 'delivered', delivered_at: ago(61) }, null, now).open, false);
  assert.equal(reviewWindow({ status: 'delivered', delivered_at: ago(10) }, { created_at: ago(3) }, now).open, true);
  assert.equal(reviewWindow({ status: 'delivered', delivered_at: ago(10) }, { created_at: ago(8) }, now).open, false);
});

test('demo: buyer reviews, seller answers once and flags, admin hides; stats follow', async () => {
  const store = storeWithOrder();
  const r = createDemoReviews(store);
  await assert.rejects(r.leave('part-1', 5, 'Hi', 'stranger'), (e) => e.code === '42501');
  await r.leave('part-1', 4, 'Good tee', 'buyer', 'thabo mokoena');
  await r.leave('part-1', 5, 'Great tee', 'buyer', 'Thabo Mokoena');
  const [review] = await r.forParts(['part-1']);
  assert.deepEqual([review.stars, review.comment], [5, 'Great tee'], 'one review per order, changed within 7 days');
  assert.equal('buyer_id' in review, false, 'the buyer is never shown');
  assert.equal(review.reviewer_name, 'Thabo M.', 'the name the buyer typed, short');
  assert.deepEqual(await r.stats('shop-1'), { rating: 5, reviews: 1, delivered: 1, followers: 0, since: '2026-11-01T00:00:00Z' });

  await assert.rejects(r.reply(review.id, 'Thanks!', 'buyer'), (e) => e.code === '42501');
  await r.reply(review.id, 'Thank you!', 'seller');
  await assert.rejects(r.reply(review.id, 'Again', 'seller'), (e) => /already answered/.test(e.message));
  await r.flag(review.id, 'This buyer never bought from us', 'seller');
  assert.equal((await r.flagged()).length, 1);
  await r.decide(review.id, true);
  assert.equal((await r.flagged()).length, 0);
  assert.equal((await r.forShop('shop-1')).length, 0, 'hidden from the shop page');
  assert.equal((await r.stats('shop-1')).reviews, 0);
});

test('demo: no review before delivery', async () => {
  const r = createDemoReviews(storeWithOrder('shipped'));
  await assert.rejects(r.leave('part-1', 5, '', 'buyer', 'Thabo'), (e) => /once it is delivered/.test(e.message));
});

test('shop page: route, and only live products of that shop', async () => {
  assert.deepEqual(parseRoute('#/shop/shop-1'), { screen: 'shop', id: 'shop-1' });
  assert.equal(hashFor({ screen: 'shop', id: 'shop-1' }), '#/shop/shop-1');
  assert.ok(!PROTECTED_SCREENS.includes('shop'), 'anyone can open a shop page');
  const m = createDemoMarket(memory());
  const all = await m.listProducts({}, 100);
  const shopId = all[0].shop_id;
  const listing = await m.shopListing(shopId);
  assert.ok(listing.length > 0);
  assert.ok(listing.every((p) => p.shop_id === shopId));
  assert.equal((await m.getShop(shopId)).id, shopId);
});

test('payout window: money from 3-day confirmed orders waits 7 days', () => {
  const now = Date.parse('2026-12-10T10:00:00Z');
  const entries = [
    { kind: 'sale', amount: 50000, released: true, cancelled: false, payable_from: '2026-12-01T00:00:00Z' },
    { kind: 'sale', amount: 20000, released: true, cancelled: false, payable_from: '2026-12-14T08:00:00Z' },
    { kind: 'sale', amount: 10000, released: true, cancelled: false, payable_from: '2026-12-12T08:00:00Z' },
    { kind: 'sale', amount: 5000, released: true, cancelled: false },
  ];
  const t = walletTotals(entries, true, now);
  assert.deepEqual([t.available, t.soon, t.soonFrom], [55000, 30000, '2026-12-12T08:00:00Z']);
  const n = walletTotals(entries, false, now);
  assert.deepEqual([n.available, n.held, n.soon], [0, 85000, 0], 'new sellers: all held');
});

test('flagged reviews count under Reports', () => {
  assert.equal(countTabs({ problems: [{ status: 'open' }], reports: [{}], flagged: [{}, {}] }).reports, 4);
});

test('the database script: reviews locked down, payout window, no names', () => {
  const sql = readFileSync(new URL('../supabase/018_shop_trust.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke all on public\.shop_reviews from anon, authenticated;/);
  assert.doesNotMatch(sql.match(/grant select \(([^)]*)\) on public\.shop_reviews/)[1], /buyer_id|flag_reason/);
  assert.match(sql, /create policy "Visible reviews" on public\.shop_reviews for select to anon using \(not hidden\);/);
  assert.match(sql, /when so\.auto_confirmed then so\.delivered_at \+ interval '7 days' else now\(\)/);
  assert.match(sql, /\(payable_from is null or payable_from <= now\(\)\)/);
  assert.match(sql, /update public\.shop_reviews set comment = '', buyer_id = null where buyer_id = auth\.uid\(\);/);
  for (const fn of ['leave_review', 'reply_review', 'flag_review', 'decide_review', 'admin_flagged_reviews']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon;`));
  }
});

test('reviewer names show as first name and last initial', async () => {
  const { shortName } = await import('../src/market/reviews.js');
  assert.equal(shortName('thabo  mokoena'), 'Thabo M.');
  assert.equal(shortName('Lerato'), 'Lerato');
  assert.equal(shortName('  '), 'A Pluger buyer');
  assert.equal(shortName(null), 'A Pluger buyer');
  assert.equal(shortName('Ayanda van der Merwe'), 'Ayanda M.');
});

test('a review needs the buyer name', async () => {
  const { checkReviewName } = await import('../src/market/reviews.js');
  assert.equal(checkReviewName('').ok, false);
  assert.equal(checkReviewName(' T ').ok, false);
  assert.deepEqual(checkReviewName('  Thabo   Mokoena '), { ok: true, value: 'Thabo Mokoena' });
  assert.equal(checkReviewName('x'.repeat(81)).ok, false);
});

test('product reviews: choose the shop or a product bought in that order', async () => {
  const { reviewTargets, averageStars } = await import('../src/market/reviews.js');
  const part = { id: 'part-1', shop_id: 'shop-1', shop: { name: 'Kasi Kicks' }, lines: [{ product_id: 'p1', title: 'Runner' }, { product_id: 'p1', title: 'Runner' }, { product_id: 'p2', title: 'Slides' }] };
  assert.deepEqual(reviewTargets(part).map((t) => [t.kind, t.label]), [['shop', 'Kasi Kicks'], ['product', 'Runner'], ['product', 'Slides']], 'the shop first, then each product once');
  assert.equal(averageStars([]), null);
  assert.equal(averageStars([{ stars: 5 }, { stars: 4 }]), 4.5);

  const store = memory();
  store.setItem('hamba.market.v1', JSON.stringify({ shops: [{ id: 'shop-1', owner_id: 'seller', name: 'Kasi Kicks', status: 'approved' }], products: [] }));
  store.setItem('hamba.orders.v1', JSON.stringify({ orders: [{ id: 'o1', buyer_id: 'buyer', parts: [{ ...part, status: 'delivered', delivered_at: new Date(Date.now() - DAY).toISOString() }] }] }));
  const r = createDemoReviews(store);
  await assert.rejects(r.leaveProduct('part-1', 'p9', 5, 'Nice', 'buyer', 'Thabo'), (e) => e.code === '42501', 'only products in the order');
  await assert.rejects(r.leaveProduct('part-1', 'p1', 5, 'Nice', 'stranger', 'Thabo'), (e) => e.code === '42501');
  await assert.rejects(r.leaveProduct('part-1', 'p1', 5, 'Nice', 'buyer', ''), (e) => /name/.test(e.message));
  await r.leaveProduct('part-1', 'p1', 4, 'Fits well', 'buyer', 'thabo mokoena');
  await r.leaveProduct('part-1', 'p1', 5, 'Fits really well', 'buyer', 'thabo mokoena');
  await r.leaveProduct('part-1', 'p2', 3, 'OK', 'buyer', 'thabo mokoena');
  const runner = await r.forProduct('p1');
  assert.equal(runner.length, 1, 'one review per product per order, changed within 7 days');
  assert.deepEqual([runner[0].stars, runner[0].comment, runner[0].reviewer_name], [5, 'Fits really well', 'Thabo M.']);
  assert.equal('buyer_id' in runner[0], false);
  assert.equal((await r.productForParts(['part-1'])).length, 2);
  assert.equal((await r.forParts(['part-1'])).length, 0, 'product reviews are not shop reviews');
});

test('admin: low product reviews wait to be checked, and count on the Reports tab', async () => {
  const { productReviewsToCheck } = await import('../src/market/reviews.js');
  const { countTabs } = await import('../src/admin-counts.js');
  const list = [
    { id: 'a', stars: 1, checked_at: null, created_at: '2026-12-02' },
    { id: 'b', stars: 2, checked_at: null, created_at: '2026-12-01' },
    { id: 'c', stars: 2, checked_at: '2026-12-03', created_at: '2026-11-30' },
    { id: 'd', stars: 5, checked_at: null, created_at: '2026-11-29' },
  ];
  assert.deepEqual(productReviewsToCheck(list).map((r) => r.id), ['b', 'a'], '1-2 stars, not checked, oldest first');
  assert.equal(countTabs({ productReviews: list }).reports, 2);

  const store = memory();
  store.setItem('hamba.market.v1', JSON.stringify({ shops: [{ id: 'shop-1', name: 'Kasi Kicks' }], products: [{ id: 'p1', title: 'Runner' }] }));
  store.setItem('pluger.product-reviews.v1', JSON.stringify([{ id: 'r1', product_id: 'p1', shop_id: 'shop-1', buyer_id: 'buyer', stars: 1, comment: 'Bad', hidden: false, created_at: '2026-12-01' }]));
  const r = createDemoReviews(store);
  const [row] = await r.adminProducts();
  assert.deepEqual([row.product_title, row.shop_name, 'buyer_id' in row], ['Runner', 'Kasi Kicks', false]);
  await r.decideProduct('r1', true);
  assert.equal((await r.forProduct('p1')).length, 0, 'hidden reviews leave the product page');
  assert.equal(productReviewsToCheck(await r.adminProducts()).length, 0, 'decided reviews stop waiting');
  await r.decideProduct('r1', false);
  assert.equal((await r.forProduct('p1')).length, 1, 'and can be shown again');
});
