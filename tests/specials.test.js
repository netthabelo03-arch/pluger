import { test } from 'node:test';
import assert from 'node:assert/strict';
import { weekStart, specialWeek, specialPrice, isRunning, productPercent, servicePercent, withSpecialPrice, timeLeft, weekText, checkSpecial, createDemoSpecials } from '../src/market/specials.js';

const at = (text) => new Date(`${text}+02:00`);
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) }; };

test('a special week runs to Sunday 23:59:59 South African time', () => {
  assert.equal(weekStart(at('2026-12-05T03:00:00')).toISOString(), at('2026-11-30T00:00:00').toISOString());
  assert.equal(weekStart(at('2026-12-06T23:59:00')).toISOString(), at('2026-11-30T00:00:00').toISOString());
  assert.equal(weekStart(at('2026-12-07T00:00:00')).toISOString(), at('2026-12-07T00:00:00').toISOString());
  const now = at('2026-12-05T08:00:00');
  assert.deepEqual(specialWeek(now), { starts_at: now.toISOString(), ends_at: at('2026-12-06T23:59:59').toISOString() });
  assert.deepEqual(specialWeek(now, true), { starts_at: at('2026-12-07T00:00:00').toISOString(), ends_at: at('2026-12-13T23:59:59').toISOString() });
});

test('the special price is the price less the percent, to the nearest cent', () => {
  assert.equal(specialPrice(28000, 30), 19600);
  assert.equal(specialPrice(65000, 30), 45500);
  assert.equal(specialPrice(9999, 15), 8499);
  assert.equal(specialPrice(28000, 0), 28000);
});

test('a special covers everything, or only the ticked products and services, and only while it runs', () => {
  const now = at('2026-12-05T08:00:00');
  const all = { shop_id: 's1', percent: 30, everything: true, ...specialWeek(now) };
  const some = { ...all, everything: false, product_ids: ['p1'], service_ids: ['v1'] };
  assert.equal(productPercent(all, { id: 'p2', shop_id: 's1' }, now), 30);
  assert.equal(productPercent(all, { id: 'p2', shop_id: 's2' }, now), 0);
  assert.equal(productPercent(some, { id: 'p1', shop_id: 's1' }, now), 30);
  assert.equal(productPercent(some, { id: 'p2', shop_id: 's1' }, now), 0);
  assert.equal(servicePercent(some, { id: 'v1', shop_id: 's1' }, now), 30);
  assert.equal(servicePercent(all, { id: 'v2', shop_id: 's1', price_type: 'free' }, now), 0);
  assert.equal(productPercent(all, { id: 'p1', shop_id: 's1' }, at('2026-12-07T00:00:01')), 0, 'prices go back on Monday');
  const next = { ...all, ...specialWeek(now, true) };
  assert.equal(isRunning(next, now), false);
  assert.equal(isRunning(next, at('2026-12-08T10:00:00')), true);
  assert.deepEqual(withSpecialPrice({ id: 'p1', shop_id: 's1', price_cents: 28000 }, [some], now), { id: 'p1', shop_id: 's1', price_cents: 19600, was_cents: 28000, special_pct: 30 });
  assert.deepEqual(withSpecialPrice({ id: 'p2', shop_id: 's1', price_cents: 28000 }, [some], now), { id: 'p2', shop_id: 's1', price_cents: 28000 });
});

test('time left and the week shown on the poster', () => {
  const s = { ends_at: at('2026-12-06T23:59:59').toISOString() };
  assert.equal(timeLeft(s, at('2026-12-04T09:59:59')), '2 days 14 h left');
  assert.equal(timeLeft(s, at('2026-12-06T19:00:00')), '4 h left');
  assert.equal(timeLeft(s, at('2026-12-06T23:30:00')), 'Ends in under an hour');
  assert.equal(weekText(s), '30 Nov – 6 Dec');
  assert.equal(weekText({ ends_at: at('2026-12-13T23:59:59').toISOString() }), '7–13 Dec');
});

test('the owner’s entries are checked', () => {
  assert.equal(checkSpecial({ percent: '30' }).ok, true);
  assert.equal(checkSpecial({ percent: '30%' }).value.percent, 30);
  assert.equal(checkSpecial({ percent: '4' }).errors.percent, 'Enter a whole number from 5 to 70.');
  assert.ok(checkSpecial({ percent: '71' }).errors.percent);
  assert.ok(checkSpecial({ percent: '12.5' }).errors.percent);
  assert.equal(checkSpecial({ percent: 20, everything: false }).errors.items, 'Tick at least one, or choose Everything.');
  assert.ok(checkSpecial({ percent: 20, left: 'x'.repeat(25) }).errors.left);
  const v = checkSpecial({ percent: 20, everything: false, productIds: ['a', 'a', 'b'], right: '  Braids   all week ' }).value;
  assert.deepEqual(v.product_ids, ['a', 'b']);
  assert.equal(v.line_left, 'Weekly special');
  assert.equal(v.line_right, 'Braids all week');
  assert.equal(checkSpecial({ percent: 25 }).value.line_right, '25% off is live');
});

test('demo: nothing is on special until an admin puts weekly specials online', async () => {
  let now = at('2026-12-05T08:00:00');
  const api = createDemoSpecials(memory(), { clock: () => now });
  const shop = { id: 's1', status: 'approved' };
  const value = checkSpecial({ percent: 30 }).value;
  await assert.rejects(api.save(shop, value), { message: 'Weekly specials are not open yet' });
  await assert.rejects(api.setOn(true), { message: 'Admins only' });
  await api.setOn(true, { admin: true });
  await assert.rejects(api.save({ id: 's2', status: 'pending' }, value), { message: 'Your shop must be approved first' });
  const saved = await api.save(shop, value);
  assert.equal(saved.ends_at, at('2026-12-06T23:59:59').toISOString());
  assert.equal((await api.list()).length, 1);
  await api.setOn(false, { admin: true });
  assert.equal((await api.list()).length, 0, 'switched off: buyers see normal prices');
  await api.setOn(true, { admin: true });
  now = at('2026-12-07T00:00:05');
  assert.equal((await api.list()).length, 0, 'ended on Sunday night');
  assert.equal(await api.mine('s1'), null);
});

test('a salon service on special: the percent comes off the service and add-ons, not the private fee', async () => {
  const { quoteService, priceLabel } = await import('../src/market/salon.js');
  const service = { name: 'Knotless braids', minutes: 240, price_cents: 55000, price_type: 'from',
    options: [{ name: 'Short', minutes: 240, price_cents: 55000 }, { name: 'Long', minutes: 360, price_cents: 80000 }],
    addons: [{ name: 'Hair included', minutes: 0, price_cents: 15000 }] };
  assert.equal(priceLabel(service), 'From R550');
  assert.equal(priceLabel({ ...service, special_pct: 20 }), 'From R440');
  assert.equal(quoteService(service, 'Short', ['Hair included']).price_cents, 70000);
  const q = quoteService({ ...service, special_pct: 20 }, 'Short', ['Hair included'], 15000);
  assert.equal(q.price_cents, 56000 + 15000);
  assert.equal(q.was_cents, 70000 + 15000);
  assert.equal(q.special_pct, 20);
});

test('the database charges the special price the same way (052)', async () => {
  const { readFile } = await import('node:fs/promises');
  const sql = await readFile(new URL('../supabase/052_weekly_special.sql', import.meta.url), 'utf8');
  assert.match(sql, /round\(cents \* \(100 - pct\) \/ 100\.0\)::integer/);
  assert.match(sql, /public\.special_price\(p\.price_cents, public\.special_pct_product\(p\.id, p\.shop_id\)\) as price_cents/);
  assert.match(sql, /public\.special_price\(q\.price_cents, public\.special_pct_service\(sv\.id, sv\.shop_id, sv\.price_type\)\) \+ case when private/);
  assert.match(sql, /update public\.app_settings set specials_on = coalesce\(turn_on, false\) where id;/);
  assert.doesNotMatch(sql, /update public\.app_settings set [^;]*(?<!where id);/);
});
