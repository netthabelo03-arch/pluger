// Sprint 11: saved items, following shops, notifications for reviews and new products.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDemoSaved, followersText } from '../src/market/saved.js';
import { parseRoute, PROTECTED_SCREENS } from '../src/router.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

test('demo: save and unsave, each person their own list', async () => {
  const s = createDemoSaved(memory());
  await s.setSaved('p1', 'u1', true);
  await s.setSaved('p2', 'u1', true);
  await s.setSaved('p1', 'u1', true);
  await s.setSaved('p1', 'u2', true);
  assert.deepEqual(await s.savedIds('u1'), ['p2', 'p1'], 'newest first, no duplicates');
  await s.setSaved('p2', 'u1', false);
  assert.deepEqual(await s.savedIds('u1'), ['p1']);
  assert.deepEqual(await s.savedIds('u2'), ['p1']);
});

test('demo: follow and unfollow shops; counts', async () => {
  const s = createDemoSaved(memory());
  await s.setFollow('shop-1', 'u1', true);
  await s.setFollow('shop-1', 'u2', true);
  assert.equal(await s.followerCount('shop-1'), 2);
  await s.setFollow('shop-1', 'u1', false);
  assert.deepEqual(await s.followedIds('u1'), []);
  assert.equal(await s.followerCount('shop-1'), 1);
  assert.equal(followersText(1), '1 follower');
  assert.equal(followersText(0), '0 followers');
});

test('demo: at most 300 saved items', async () => {
  const s = createDemoSaved(memory());
  for (let i = 0; i < 300; i++) await s.setSaved(`p${i}`, 'u1', true);
  await assert.rejects(s.setSaved('p300', 'u1', true), (e) => /up to 300/.test(e.message));
});

test('Saved screen needs a log-in; the menu links to it', () => {
  assert.deepEqual(parseRoute('#/saved'), { screen: 'saved' });
  assert.ok(PROTECTED_SCREENS.includes('saved'));
});

test('the database script: own rows only, limits, follower count, account deletion', () => {
  const sql = readFileSync(new URL('../supabase/019_saved_follow.sql', import.meta.url), 'utf8');
  for (const table of ['saved_products', 'shop_follows']) {
    assert.match(sql, new RegExp(`revoke all on public\\.${table} from anon, authenticated;`));
    assert.match(sql, new RegExp(`delete from public\\.${table} where user_id = auth\\.uid\\(\\);`));
  }
  assert.match(sql, /using \(\(select auth\.uid\(\)\) = user_id\) with check \(\(select auth\.uid\(\)\) = user_id\)/);
  assert.match(sql, /'followers', \(select count\(\*\) from public\.shop_follows/);
});

test('the notify function: new products only by admins, once; reviews only by the buyer, answers only by the seller', () => {
  const index = readFileSync(new URL('../supabase/functions/notify/index.ts', import.meta.url), 'utf8');
  const emails = readFileSync(new URL('../supabase/functions/notify/emails.ts', import.meta.url), 'utf8');
  assert.match(index, /event === 'new_product'[\s\S]*from\('admins'\)/);
  assert.match(emails, /product\.followers_notified_at\) return 0/);
  assert.match(index, /event === 'review'[\s\S]*order\.buyer_id !== user\.id/);
  assert.match(index, /event === 'review_reply'[\s\S]*shop\.owner_id !== user\.id/);
});
