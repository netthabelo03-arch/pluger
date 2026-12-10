import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRoute, resolveRoute, hashFor, PROTECTED_SCREENS, GUEST_SCREENS } from '../src/router.js';
import { isSafeNext } from '../src/next.js';
import { tabs, displayName, initial, greetName } from '../src/shell.js';
import { featureCards, emptyState } from '../src/screens/home.js';

test('each named address opens its screen; anything else goes Home', () => {
  for (const name of ['signup', 'signin', 'forgot', 'new-password', 'profile', 'terms', 'privacy']) {
    assert.deepEqual(parseRoute(`#/${name}`), { screen: name });
    assert.equal(hashFor({ screen: name }), `#/${name}`);
  }
  for (const other of ['', '#', '#/', '#/nope', '#/profile/extra', null]) assert.deepEqual(parseRoute(other), { screen: 'home' });
  assert.deepEqual(parseRoute('#/profile?reference=abc'), { screen: 'profile' });
});

test('marketplace addresses carry their category or product id', () => {
  const cases = {
    '#/search': { screen: 'search' },
    '#/search/shoes': { screen: 'search', category: 'shoes' },
    '#/product/p-runner': { screen: 'product', id: 'p-runner' },
    '#/bag': { screen: 'bag' },
    '#/checkout': { screen: 'checkout' },
    '#/sell': { screen: 'sell' },
    '#/sell/shop': { screen: 'sell-shop' },
    '#/sell/new': { screen: 'sell-new' },
    '#/sell/edit/abc-123': { screen: 'sell-edit', id: 'abc-123' },
    '#/admin': { screen: 'admin' },
    '#/admin/products': { screen: 'admin-products' },
    '#/admin/designs': { screen: 'admin-designs' },
    '#/admin/reports': { screen: 'admin-reports' },
    '#/admin/money': { screen: 'admin-money' },
    '#/orders': { screen: 'orders' },
    '#/orders/abc-1': { screen: 'order', id: 'abc-1' },
    '#/sell/orders': { screen: 'sell-orders' },
    '#/sell/wallet': { screen: 'sell-wallet' },
    '#/studio': { screen: 'studio' },
    '#/studio/new': { screen: 'studio-new' },
    '#/run': { screen: 'run' },
    '#/run/live': { screen: 'run-live' },
    '#/run/crew': { screen: 'run-crew' },
    '#/run/route': { screen: 'run-route' },
    '#/live/abcdefghijABCDEFGHIJ_-': { screen: 'live', id: 'abcdefghijABCDEFGHIJ_-' },
  };
  for (const [hash, route] of Object.entries(cases)) {
    assert.deepEqual(parseRoute(hash), route, hash);
    assert.equal(hashFor(route), hash);
  }
  for (const bad of ['#/search/cars', '#/product/', '#/product/a b', '#/sell/edit', '#/product/<x>']) assert.deepEqual(parseRoute(bad), { screen: 'home' }, bad);
});

test('checkout, selling and admin need an account; browsing and the bag do not', () => {
  for (const screen of ['checkout', 'sell', 'sell-new', 'sell-edit', 'sell-shop', 'admin', 'admin-products', 'admin-designs', 'admin-reports', 'studio-new', 'run-live', 'run-crew', 'run-route']) assert.deepEqual(resolveRoute({ screen }, false), { screen: 'signin' });
  for (const screen of ['search', 'product', 'bag', 'studio', 'run', 'live']) assert.equal(resolveRoute({ screen }, false).screen, screen);
  assert.equal(hashFor({ screen: 'home' }), '#/');
});

test('signed out, the profile sends you to log in; signed in, log-in screens send you Home', () => {
  for (const screen of PROTECTED_SCREENS) assert.deepEqual(resolveRoute({ screen }, false), { screen: 'signin' });
  for (const screen of GUEST_SCREENS) assert.deepEqual(resolveRoute({ screen }, true), { screen: 'home' });
  assert.deepEqual(resolveRoute({ screen: 'home' }, false), { screen: 'home' });
  assert.deepEqual(resolveRoute({ screen: 'terms' }, true), { screen: 'terms' });
});

test('only addresses inside the app are remembered for after log-in', () => {
  assert.equal(isSafeNext('#/profile'), true);
  for (const bad of ['https://evil.example', '//evil.example', '#/x?y=1', 'javascript:alert(1)', null]) assert.equal(isSafeNext(bad), false);
});

test('the tab bar matches the Pluger screens; every tab works', () => {
  assert.deepEqual(tabs().map((t) => t.text), ['Shop', 'Salons', 'Bag', 'Orders', 'Sell']);
  assert.deepEqual(tabs().filter((t) => !t.href).map((t) => t.id), []);
});

test('people are greeted by first name, then email name', () => {
  const session = { user: { email: 'thendo@example.com' } };
  assert.equal(displayName({ full_name: 'Thendo Nemakonde' }, session), 'Thendo');
  assert.equal(displayName({ full_name: '  ' }, session), 'thendo');
  assert.equal(initial({ full_name: '' }, session), 'T');
  assert.equal(displayName(null, null), 'there');
});

test('Home links to Studio (Run safe is only in the app), and shows the right empty state', () => {
  assert.deepEqual(featureCards().map((c) => [c.title, c.href]), [['Studio', '#/studio']]);
  assert.equal(emptyState(null, null).action.href, '#/signup');
  const session = { user: { id: 'u', email: 'a@b.co' } };
  assert.equal(emptyState(session, { role: 'seller' }).action.href, '#/sell');
  assert.match(emptyState(session, { role: 'buyer' }).text, /Sell tab/);
});

import { menuLinks } from '../src/shell.js';

test('the menu (as in Pulsespot) lists the person’s pages; Admin only for admins', () => {
  assert.deepEqual(menuLinks({ role: 'buyer' }, false).map((l) => l.text), ['Profile', 'My orders', 'My bookings', 'Saved', 'Studio'], 'no shop link for buyers');
  assert.deepEqual(menuLinks({ role: 'seller' }, true).map((l) => l.text), ['Profile', 'My shop', 'Wallet', 'My orders', 'My bookings', 'Saved', 'Studio', 'Admin']);
  assert.equal(menuLinks(null, true).at(-1).href, '#/admin');
});

test('salons have their own tab and address', async () => {
  const { parseRoute, hashFor } = await import('../src/router.js');
  assert.deepEqual(parseRoute('#/salons'), { screen: 'salons' });
  assert.equal(hashFor({ screen: 'salons' }), '#/salons');
  assert.equal(tabs().find((t) => t.id === 'salons').href, '#/salons');
  assert.equal(tabs()[0].href, '#/');
});

test('salons tab: the next booking is the soonest one still to come', async () => {
  const { nextBooking, dayText } = await import('../src/screens/salons.js');
  const now = Date.parse('2026-12-06T10:00:00Z');
  const list = [
    { id: 'old', status: 'booked', starts_at: '2026-12-01T08:00:00Z', ends_at: '2026-12-01T09:00:00Z' },
    { id: 'later', status: 'booked', starts_at: '2026-12-12T08:00:00Z', ends_at: '2026-12-12T09:00:00Z' },
    { id: 'soon', status: 'requested', starts_at: '2026-12-08T07:00:00Z', ends_at: '2026-12-08T11:00:00Z' },
    { id: 'gone', status: 'cancelled', starts_at: '2026-12-07T07:00:00Z', ends_at: '2026-12-07T08:00:00Z' },
  ];
  assert.equal(nextBooking(list, now).id, 'soon');
  assert.equal(nextBooking([], now), null);
  assert.match(dayText('2026-12-08T07:00:00Z'), /Tue.*8.*Dec/);
});

test('the greeting uses a first name, else just the initial, never the email name', () => {
  const session = { user: { email: 'teethabelo305@gmail.com' } };
  assert.equal(greetName({ full_name: 'Thabelo Netsianda' }, session), 'Thabelo');
  assert.equal(greetName({ full_name: '  ' }, session), 'T', 'no name: the initial, as in the round account button');
  assert.equal(greetName(null, session), 'T');
  assert.equal(greetName(null, { user: { email: 'zanele@example.com' } }), 'Z');
  assert.equal(greetName(null, null), '', 'signed out: no name at all');
  assert.equal(greetName({ full_name: '' }, session), initial({ full_name: '' }, session), 'the same letter as the account button');
});

