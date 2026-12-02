// Sprint 9: admin tab counts, go live, seller invites, information requests, usage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { countTabs } from '../src/admin-counts.js';
import { createDemoAdminTools, inviteUrl, inviteMessage, inviteState, usageLevel, sizeText, checkInviteName, demoInvited } from '../src/admin-tools.js';
import { createDemoMarket } from '../src/market/api.js';
import { parseRoute, hashFor, PROTECTED_SCREENS } from '../src/router.js';

function memory() {
  const data = new Map();
  return {
    getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k),
    get length() { return data.size; }, key: (i) => [...data.keys()][i] ?? null,
  };
}

test('every admin tab counts what waits inside; disputes count under Reports', () => {
  const now = Date.parse('2026-12-02T12:00:00Z');
  const counts = countTabs({
    shops: [{ status: 'pending' }, { status: 'approved' }, { status: 'pending' }],
    products: [{}, {}, {}],
    designs: [{ status: 'pending' }, { status: 'open' }],
    problems: [{ status: 'open' }, { status: 'refunded' }],
    reports: [{}, {}],
    payouts: [{ status: 'requested' }, { status: 'paid' }, { status: 'sending' }],
    todos: [{ done: false }, { done: true }, { done: false }],
    invites: [{ used_at: null, expires_at: '2026-12-20' }, { used_at: '2026-12-01', expires_at: '2026-12-20' }, { used_at: null, expires_at: '2026-11-01' }],
  }, now);
  assert.deepEqual(counts, { shops: 2, products: 3, designs: 1, reports: 3, money: 2, people: 1, launch: 2 });
  assert.deepEqual(countTabs({}), { shops: 0, products: 0, designs: 0, reports: 0, money: 0, people: 0, launch: 0 });
});

test('admin screens show a count on every tab button and disputes live under Reports', () => {
  const src = readFileSync(new URL('../src/screens/admin.js', import.meta.url), 'utf8');
  for (const tab of ['Shops', 'Products', 'Designs', 'Reports', 'Money', 'People', 'Launch']) assert.match(src, new RegExp(`'${tab}', '`));
  assert.match(src, /Order disputes \(\$\{openProblems\.length\}\)/);
  assert.doesNotMatch(src.slice(src.indexOf('export async function renderAdminMoney')), /Problems to decide/);
});

test('invite links: made, shared, claimed once, shop marked invited', async () => {
  const store = memory();
  const tools = createDemoAdminTools(store);
  const market = createDemoMarket(store);
  await assert.rejects(tools.createInvite('x'), (e) => /2 to 80/.test(e.message));
  const token = await tools.createInvite('  Thandi,   Kasi Kicks ');
  assert.match(token, /^[0-9a-f]{32}$/);
  assert.equal(inviteUrl(token, 'https://netthabelo03-arch.github.io', '/pluger/'), `https://netthabelo03-arch.github.io/pluger/#/invite/${token}`);
  assert.match(inviteMessage('Thandi', 'https://x/#/invite/abc'), /invited to sell on Pluger.*https:\/\/x\/#\/invite\/abc/);

  assert.equal(await tools.claimInvite(token, 'u-thandi'), 'Thandi, Kasi Kicks');
  assert.equal(await tools.claimInvite(token, 'u-thandi'), 'Thandi, Kasi Kicks', 'opening the link again is fine');
  await assert.rejects(tools.claimInvite(token, 'u-other'), (e) => /already used/.test(e.message));
  await assert.rejects(tools.claimInvite('nope', 'u-other'), (e) => /not valid/.test(e.message));
  assert.equal(demoInvited('u-thandi', store), true);

  const shop = await market.openShop('u-thandi', { name: 'Kasi Kicks', about: 'Sneakers', city: 'Soweto', phone: '+27600000000' });
  assert.equal(shop.invited, true);
  const [invite] = await tools.listInvites();
  assert.match(inviteState(invite), /Used: Kasi Kicks \(waiting for approval\)/);

  const other = await tools.createInvite('Sipho');
  await tools.cancelInvite(other);
  assert.equal((await tools.listInvites()).length, 1, 'an unused invite can be cancelled');
});

test('invite state, usage bars and sizes', () => {
  const now = Date.parse('2026-12-02');
  assert.equal(inviteState({ used_at: null, expires_at: '2026-11-30' }, now), 'Expired');
  assert.match(inviteState({ used_at: null, expires_at: '2027-01-01' }, now), /^Not used yet, ends/);
  assert.deepEqual(usageLevel(250, 500), { percent: 50, tone: 'warning' });
  assert.deepEqual(usageLevel(450, 500), { percent: 90, tone: 'danger' });
  assert.deepEqual(usageLevel(10, 500), { percent: 2, tone: 'ok' });
  assert.equal(sizeText(33 * 1024 * 1024), '33.0 MB');
  assert.equal(sizeText(2 * 1024 ** 3), '2.00 GB');
  assert.equal(checkInviteName(' Ab ').ok, true);
});

test('demo: going live needs a real payment provider; information requests find the account', async () => {
  const store = memory();
  store.setItem('hamba.demo.v1', JSON.stringify({ users: { a: { id: 'a', email: 'Buyer@Test.co' } } }));
  const tools = createDemoAdminTools(store);
  await assert.rejects(tools.goLive(true), (e) => /PayFast or Paystack/.test(e.message));
  assert.equal((await tools.userInformation(' buyer@test.co ')).account.id, 'a');
  await assert.rejects(tools.userInformation('nobody@test.co'), (e) => /No account/.test(e.message));
  assert.ok((await tools.usage()).database_bytes > 0);
});

test('routes: invite links need a log-in; the People tab is admins only', () => {
  assert.deepEqual(parseRoute('#/invite/abc123'), { screen: 'invite', id: 'abc123' });
  assert.equal(hashFor({ screen: 'invite', id: 'abc123' }), '#/invite/abc123');
  assert.deepEqual(parseRoute('#/admin/people'), { screen: 'admin-people' });
  assert.ok(PROTECTED_SCREENS.includes('invite'));
  assert.ok(PROTECTED_SCREENS.includes('admin-people'));
});

test('the database script: admins only, invites once, logged information requests', () => {
  const sql = readFileSync(new URL('../supabase/016_pilot_tools.sql', import.meta.url), 'utf8');
  for (const fn of ['go_live', 'create_seller_invite', 'admin_invites', 'cancel_seller_invite', 'admin_user_information', 'admin_usage']) {
    const body = sql.slice(sql.indexOf(`function public.${fn}(`));
    assert.match(body.slice(0, 600), /is_admin\(\)/, `${fn} checks for an admin`);
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\([^)]*\\) from public, anon;`));
  }
  assert.match(sql, /revoke all on function public\.information_for\(uuid\) from public, anon, authenticated;/);
  assert.match(sql, /insert into public\.information_requests/);
  assert.match(sql, /revoke all on public\.seller_invites from anon, authenticated;/);
  assert.match(sql, /if method = 'own' and public\.shop_successful_orders/);
  assert.match(sql, /Turn on PayFast or Paystack first/);
});
