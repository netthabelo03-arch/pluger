import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LOOKS, SHAPES, cleanWords, advertContent, advertText, advertFileName, createDemoAdverts } from '../src/market/advert.js';
import { parseRoute, resolveRoute } from '../src/router.js';

const shop = { id: 's1', name: 'Kasi Kicks', city: 'Soweto', about: 'Hand-finished sneakers and slides, made in Soweto. More.', status: 'approved', kind: 'shop' };
const salon = { ...shop, name: "Nandi's Hair Lounge", kind: 'salon' };
const link = 'https://netthabelo03-arch.github.io/pluger/#/shop/s1';

test('three looks and two shapes, sized for posts and stories', () => {
  assert.deepEqual(LOOKS.map((l) => l.id), ['studio', 'gold', 'bold']);
  assert.deepEqual(SHAPES.map((s) => [s.id, s.width, s.height]), [['square', 1080, 1080], ['story', 1080, 1920]]);
});

test('the owner’s words are at most 20 letters', () => {
  assert.equal(cleanWords('  New   drop  '), 'New drop');
  assert.equal(cleanWords('x'.repeat(30)).length, 20);
});

test('an advert for a product, the shop, a salon and a weekly special', () => {
  const item = { name: 'Wide-leg jeans', priceText: 'R550', photo: 'p.jpg' };
  const a = advertContent({ shop, kind: 'item', item, words: 'New drop', rating: 4.8 });
  assert.deepEqual([a.headline, a.title, a.price, a.photo, a.cta, a.rating, a.checked], ['New drop', 'Wide-leg jeans', 'R550', 'p.jpg', 'Order on Pluger', '4.8', true]);
  assert.equal(a.find, 'Search “Kasi Kicks” on Pluger');
  assert.equal(advertText(a, link), `New drop at Kasi Kicks: Wide-leg jeans, R550. Order on Pluger: ${link}`);
  const s = advertContent({ shop });
  assert.deepEqual([s.headline, s.title, s.price], ['Shop local', 'Hand-finished sneakers and slides, made in Soweto', '']);
  assert.equal(advertContent({ shop: salon }).cta, 'Book on Pluger');
  assert.equal(advertContent({ shop: salon }).headline, 'Book your look');
  const sp = advertContent({ shop, kind: 'special', special: { percent: 30, poster: 'poster.jpg' }, item: { name: 'Vilakazi tee', priceText: 'R196', wasText: 'R280', photo: 'p.jpg' } });
  assert.deepEqual([sp.headline, sp.percent, sp.price, sp.was, sp.photo, sp.note], ['Weekly special', 30, 'R196', 'R280', 'poster.jpg', 'Ends Sunday 23:59']);
  assert.equal(advertText(sp, link), `30% off this week at Kasi Kicks: Vilakazi tee, R196 (was R280). Order on Pluger: ${link}`);
  assert.equal(advertContent({ shop: { ...shop, demo: true } }).checked, false);
  assert.equal(advertFileName(salon, 'story'), 'pluger-nandi-s-hair-lounge-story.png');
});

test('the words shared with an advert carry a clean link and nothing about the owner', () => {
  const text = advertText(advertContent({ shop }), link);
  assert.ok(text.endsWith(link));
  assert.doesNotMatch(text, /code=|token|@/);
  assert.match(readFileSync(new URL('../src/screens/advert.js', import.meta.url), 'utf8'), /const link = cleanLink\(`#\/shop\/\$\{shop\.id\}`\);/);
});

test('adverts stay offline until an admin puts them online', async () => {
  const m = new Map(); const api = createDemoAdverts({ getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, v) });
  assert.equal(await api.isOn(), false);
  await assert.rejects(api.setOn(true), { message: 'Admins only' });
  await api.setOn(true, { admin: true });
  assert.equal(await api.isOn(), true);
  await api.setOn(false, { admin: true });
  assert.equal(await api.isOn(), false);
  const sql = readFileSync(new URL('../supabase/053_adverts.sql', import.meta.url), 'utf8');
  assert.match(sql, /adverts_on boolean not null default false/);
  assert.match(sql, /if not public\.is_admin\(\) then raise exception 'Admins only'/);
  assert.match(sql, /update public\.app_settings set adverts_on = coalesce\(turn_on, false\) where id;/);
  assert.match(sql, /Get a short Pluger web address/);
});

test('the advert screen needs an account and is loaded only when opened', () => {
  assert.deepEqual(parseRoute('#/sell/advert'), { screen: 'sell-advert' });
  assert.equal(resolveRoute({ screen: 'sell-advert' }, false).screen, 'signin');
  assert.match(readFileSync(new URL('../src/app.js', import.meta.url), 'utf8'), /'sell-advert': \['advert', 'renderAdvert'\],/);
});
