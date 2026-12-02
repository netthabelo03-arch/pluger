// Most bought, then most viewed, first on Home, My shop and Search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { popularFirst, popularityText, filterProducts, cleanFilters } from '../src/market/catalog.js';
import { createDemoMarket } from '../src/market/api.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

test('most bought first, then most viewed, then newest', () => {
  const list = [
    { title: 'Viewed a lot', sold_count: 0, view_count: 500, created_at: '2026-11-01' },
    { title: 'Bought twice', sold_count: 2, view_count: 10, created_at: '2026-10-01' },
    { title: 'Bought twice, more views', sold_count: 2, view_count: 40, created_at: '2026-09-01' },
    { title: 'New, nothing yet', sold_count: 0, view_count: 0, created_at: '2026-12-02' },
  ].sort(popularFirst);
  assert.deepEqual(list.map((p) => p.title), ['Bought twice, more views', 'Bought twice', 'Viewed a lot', 'New, nothing yet']);
  assert.equal(popularityText({ sold_count: 3, view_count: 1 }), '3 sold · 1 view');
  assert.equal(popularityText({}), '0 sold · 0 views');
  assert.equal(cleanFilters({ sort: 'popular' }).sort, 'popular');
});

test('demo: a view counts once a day and never for the owner', async () => {
  const m = createDemoMarket(memory());
  const [first] = await m.listProducts({}, 1);
  const before = (await m.getProduct(first.id)).view_count ?? 0;
  await m.countView(first.id, 'visitor-aaaa', null);
  await m.countView(first.id, 'visitor-aaaa', null);
  await m.countView(first.id, 'visitor-bbbb', null);
  await m.countView(first.id, 'x', first.shop.owner_id);
  assert.equal((await m.getProduct(first.id)).view_count, before + 2);
  const popular = await m.listProducts({ sort: 'popular' }, 60);
  assert.ok(filterProducts(popular, { sort: 'popular' }).length > 0);
});

test('the database keeps the counts and nobody can set them', () => {
  const sql = readFileSync(new URL('../supabase/014_popular.sql', import.meta.url), 'utf8');
  assert.match(sql, /after update of status on public\.shop_orders/);
  assert.match(sql, /revoke all on public\.product_views from anon, authenticated/);
  assert.match(sql, /s\.owner_id = auth\.uid\(\)\) then return/);
  const grants = readFileSync(new URL('../supabase/002_shops_products.sql', import.meta.url), 'utf8');
  assert.doesNotMatch(grants.match(/grant update \(([^)]*)\) on public\.products/)[1], /sold_count|view_count/);
});
