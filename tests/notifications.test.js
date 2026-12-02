// Sprint 7: app notifications and the safety circle.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { keyBytes, isIphone, isInstalled, phoneStatus, STATUS_TEXT } from '../src/notifications.js';
import { circleInviteUrl, circleInviteMessage, sosPushNote, MAX_CIRCLE } from '../src/community/safety.js';
import { createDemoCommunity } from '../src/community/api.js';
import { parseRoute, resolveRoute, hashFor } from '../src/router.js';
import { friendlyAuthError } from '../src/auth/errors.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

test('the server key is turned into the 65 bytes phones expect', () => {
  // An uncompressed P-256 public key: 0x04 then 64 bytes.
  const raw = new Uint8Array([4, ...Array.from({ length: 64 }, (_, i) => i)]);
  const b64url = Buffer.from(raw).toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  assert.deepEqual(keyBytes(b64url), raw);
});

test('iPhones need Pluger on the home screen first', () => {
  assert.equal(isIphone('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)'), true);
  assert.equal(isIphone('Mozilla/5.0 (Linux; Android 15)'), false);
  assert.equal(isInstalled({ matchMedia: () => ({ matches: true }), navigator: {} }), true);
  assert.equal(isInstalled({ matchMedia: () => ({ matches: false }), navigator: { standalone: true } }), true);
  assert.equal(isInstalled({ matchMedia: () => ({ matches: false }), navigator: {} }), false);
  assert.match(STATUS_TEXT['needs-home-screen'], /Add to Home Screen/);
});

test('phones that can’t take notifications get the right advice', async () => {
  const noMatch = () => ({ matches: false });
  assert.equal(await phoneStatus({ navigator: { userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)' }, matchMedia: noMatch }), 'needs-home-screen');
  assert.equal(await phoneStatus({ navigator: { userAgent: 'OldBrowser/1.0' }, matchMedia: noMatch }), 'unsupported');
  const blocked = { navigator: { userAgent: 'Android', serviceWorker: {} }, PushManager: {}, Notification: { permission: 'denied' }, matchMedia: noMatch };
  assert.equal(await phoneStatus(blocked), 'blocked');
  const on = { navigator: { userAgent: 'Android', serviceWorker: { getRegistration: async () => ({ pushManager: { getSubscription: async () => ({}) } }) } }, PushManager: {}, Notification: { permission: 'granted' }, matchMedia: noMatch };
  assert.equal(await phoneStatus(on), 'on');
  assert.match(STATUS_TEXT.demo, /live app/);
});

test('invite links and the WhatsApp message', () => {
  const url = circleInviteUrl('AbCdEfGhIjKlMnOpQrStUv', 'https://netthabelo03-arch.github.io/pluger/');
  assert.equal(url, 'https://netthabelo03-arch.github.io/pluger/#/circle/AbCdEfGhIjKlMnOpQrStUv');
  const msg = circleInviteMessage('Lerato', url);
  assert.match(msg, /^Lerato added you as a safety contact on Pluger\./);
  assert.ok(msg.endsWith(url));
});

test('what the runner is told after SOS alerts the circle', () => {
  const people = [{ name: 'Sipho' }, { name: 'Thandi' }, { name: 'Gogo' }];
  assert.equal(sosPushNote({ sent: 3, people: 3 }, people), 'Alerted Sipho, Thandi and Gogo on Pluger.');
  assert.equal(sosPushNote({ sent: 1, people: 1 }, [{ name: 'Sipho' }]), 'Alerted Sipho on Pluger.');
  assert.match(sosPushNote({ sent: 0, people: 2 }, people), /Nobody in your circle has notifications on/);
  assert.match(sosPushNote({ sent: 0, people: 0, reason: 'limit' }, people), /Too many alerts today/);
  assert.equal(sosPushNote({ sent: 0, people: 0, reason: 'demo' }, people), '');
});

test('demo: invite, accept once, see both sides, leave', async () => {
  const api = createDemoCommunity(memory());
  const token = await api.createCircleInvite('lerato', 'Lerato');
  assert.match((await api.circleInviteInfo(token, 'lerato')).reason, /your own invite/);
  assert.deepEqual(await api.circleInviteInfo(token, 'sipho'), { ok: true, owner_name: 'Lerato' });
  assert.equal(await api.acceptCircleInvite(token, 'sipho', 'Sipho'), 'Lerato');
  assert.match((await api.circleInviteInfo(token, 'thandi')).reason, /already used/);
  assert.equal((await api.circleInviteInfo(token, 'sipho')).already, true);
  assert.deepEqual((await api.myCircle('lerato')).members.map((m) => m.name), ['Sipho']);
  assert.deepEqual((await api.myCircle('sipho')).circles.map((c) => c.name), ['Lerato']);
  await api.leaveCircle('lerato', 'sipho');
  assert.deepEqual((await api.myCircle('lerato')).members, []);
});

test(`demo: a circle holds at most ${MAX_CIRCLE} people`, async () => {
  const api = createDemoCommunity(memory());
  for (let i = 0; i < MAX_CIRCLE; i += 1) await api.acceptCircleInvite(await api.createCircleInvite('me', 'Me'), `friend-${i}`, `Friend ${i}`);
  await assert.rejects(api.acceptCircleInvite(await api.createCircleInvite('me', 'Me'), 'one-more', 'One more'), { message: /full/ });
});

test('the invite page needs an account and keeps its code', () => {
  assert.deepEqual(parseRoute('#/circle/AbCdEfGhIjKlMnOpQrStUv'), { screen: 'circle', id: 'AbCdEfGhIjKlMnOpQrStUv' });
  assert.equal(hashFor({ screen: 'circle', id: 'abc' }), '#/circle/abc');
  assert.equal(resolveRoute({ screen: 'circle', id: 'abc' }, false).screen, 'signin');
});

test('notification errors read clearly', () => {
  assert.match(friendlyAuthError({ code: 'push_denied' }), /not allowed/);
  assert.match(friendlyAuthError({ code: 'push_unavailable' }), /server part/);
});

test('the service worker shows notifications and opens the right screen', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /addEventListener\('push'/);
  assert.match(sw, /showNotification\(title, options\)/);
  assert.match(sw, /requireInteraction: Boolean\(data\.urgent\)/);
  assert.match(sw, /addEventListener\('notificationclick'/);
  assert.match(sw, /openWindow\(target\)/);
});

test('the database keeps keys and phones private, and circles go through invites', () => {
  const sql = readFileSync(new URL('../supabase/008_notifications.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke all on public\.push_vapid from anon, authenticated;/);
  assert.doesNotMatch(sql, /grant[^;]*push_vapid/);
  assert.doesNotMatch(sql, /grant[^;]*insert[^;]*on public\.safety_circle/, 'only accept_circle_invite adds people');
  assert.match(sql, /check \(owner_id <> member_id\)/);
  assert.match(sql, />= 5 then/);
  const fn = readFileSync(new URL('../supabase/functions/push/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /share\.user_id !== user\.id/);
  assert.match(fn, /urgent: true/);
  const shared = readFileSync(new URL('../supabase/functions/_shared/push.ts', import.meta.url), 'utf8');
  assert.match(shared, /status === 404 \|\| status === 410/);
});
