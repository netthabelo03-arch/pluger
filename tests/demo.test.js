import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoBackend } from '../src/auth/demo.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k), raw: data };
}

test('demo accounts: sign up, log out, log in, wrong password', async () => {
  const store = memory();
  const demo = createDemoBackend(store);
  const events = [];
  await demo.onAuthChange((event) => events.push(event));
  assert.equal(await demo.currentSession(), null);
  assert.deepEqual(await demo.signUp({ email: 'a@b.co', password: 'Passw0rd!' }), { needsEmailConfirmation: false });
  const session = await demo.currentSession();
  assert.equal(session.user.email, 'a@b.co');
  await assert.rejects(demo.signUp({ email: 'a@b.co', password: 'Other-pass1' }), { code: 'user_already_exists' });
  await demo.signOut();
  assert.equal(await demo.currentSession(), null);
  await assert.rejects(demo.signIn({ email: 'a@b.co', password: 'wrong' }), { code: 'invalid_credentials' });
  await assert.rejects(demo.signIn({ email: 'nobody@b.co', password: 'Passw0rd!' }), { code: 'invalid_credentials' });
  await demo.signIn({ email: 'a@b.co', password: 'Passw0rd!' });
  assert.deepEqual(events, ['SIGNED_IN', 'SIGNED_OUT', 'SIGNED_IN']);
});

test('demo passwords are never stored as typed', async () => {
  const store = memory();
  const demo = createDemoBackend(store);
  await demo.signUp({ email: 'a@b.co', password: 'Passw0rd!' });
  assert.equal([...store.raw.values()].join('').includes('Passw0rd!'), false);
});

test('demo profile starts as a buyer and saves changes', async () => {
  const demo = createDemoBackend(memory());
  await demo.signUp({ email: 'a@b.co', password: 'Passw0rd!' });
  const { user } = await demo.currentSession();
  const profile = await demo.getProfile(user.id);
  assert.equal(profile.role, 'buyer');
  assert.equal(profile.email_notifications, true);
  const saved = await demo.updateProfile(user.id, { full_name: 'Lerato', role: 'seller', phone: '+27821234567', email_notifications: false });
  assert.equal(saved.role, 'seller');
  assert.deepEqual(await demo.getProfile(user.id), saved);
  assert.equal(await demo.isAdmin(), false);
  await demo.signUp({ email: 'admin@hamba.test', password: 'Passw0rd!' });
  assert.equal(await demo.isAdmin(), true);
});

test('demo password reset opens the new-password screen only for a real account', async () => {
  const demo = createDemoBackend(memory());
  const events = [];
  await demo.onAuthChange((event) => events.push(event));
  await demo.signUp({ email: 'a@b.co', password: 'Passw0rd!' });
  await demo.signOut();
  assert.deepEqual(await demo.requestPasswordReset('nobody@b.co'), { demoLinkOpened: false });
  assert.deepEqual(await demo.requestPasswordReset('a@b.co'), { demoLinkOpened: true });
  assert.equal(events.at(-1), 'PASSWORD_RECOVERY');
  await assert.rejects(demo.setNewPassword('Passw0rd!'), { code: 'same_password' });
  await demo.setNewPassword('N3w-password');
  await demo.signOut();
  await demo.signIn({ email: 'a@b.co', password: 'N3w-password' });
});

test('a cell number belongs to one account, and changing it needs the security answer and the emailed code', async () => {
  const demo = createDemoBackend(memory());
  await demo.signUp({ email: 'a@b.co', password: 'Passw0rd!', phone: '+27821234567', question: 'school', answer: 'orlando west' });
  const a = await demo.currentSession();
  assert.equal((await demo.getProfile(a.user.id)).phone, '+27821234567');
  assert.equal(await demo.securityQuestion(), 'school');
  // A plain profile update cannot change the number.
  await demo.updateProfile(a.user.id, { full_name: 'A', phone: '+27820000000' });
  assert.equal((await demo.getProfile(a.user.id)).phone, '+27821234567');
  await demo.signOut();

  await assert.rejects(demo.signUp({ email: 'c@d.co', password: 'Passw0rd!', phone: '+27821234567', question: 'street', answer: 'vilakazi' }), { code: 'cell_taken' });
  await demo.signUp({ email: 'c@d.co', password: 'Passw0rd!', phone: '+27831112222', question: 'street', answer: 'vilakazi' });
  const c = await demo.currentSession();
  assert.equal(await demo.setMyCell('+27840000000'), 'has_number');
  assert.equal(await demo.setSecurityQuestion('friend', 'sipho'), 'already_set');

  assert.deepEqual(await demo.startCellChange('wrong', '+27840000000'), { status: 'wrong_answer' });
  assert.deepEqual(await demo.startCellChange('vilakazi', '+27821234567'), { status: 'cell_taken' });
  assert.deepEqual(await demo.startCellChange('vilakazi', '+27831112222'), { status: 'same' });
  const started = await demo.startCellChange('vilakazi', '+27840000000');
  assert.equal(started.status, 'ok');
  assert.match(started.demoCode, /^\d{6}$/);
  assert.deepEqual(await demo.finishCellChange(started.demoCode === '000000' ? '111111' : '000000'), { status: 'wrong_code' });
  assert.equal((await demo.getProfile(c.user.id)).phone, '+27831112222');
  assert.deepEqual(await demo.finishCellChange(started.demoCode), { status: 'ok' });
  assert.equal((await demo.getProfile(c.user.id)).phone, '+27840000000');
  assert.deepEqual(await demo.finishCellChange(started.demoCode), { status: 'nothing' });

  // Five wrong answers lock the change.
  for (let i = 0; i < 4; i += 1) assert.equal((await demo.startCellChange('nope', '+27850000000')).status, 'wrong_answer');
  assert.equal((await demo.startCellChange('nope', '+27850000000')).status, 'locked');
  assert.equal((await demo.startCellChange('vilakazi', '+27850000000')).status, 'locked');
});

test('an account from before the rule adds its first number and sets its question once', async () => {
  const demo = createDemoBackend(memory());
  await demo.signUp({ email: 'old@b.co', password: 'Passw0rd!' });
  assert.equal(await demo.securityQuestion(), null);
  assert.deepEqual(await demo.startCellChange('x', '+27821234567'), { status: 'no_question' });
  assert.equal(await demo.setMyCell('+27821234567'), 'ok');
  assert.equal(await demo.setSecurityQuestion('granny', 'nomsa'), 'ok');
  assert.equal((await demo.startCellChange('nomsa', '+27830000000')).status, 'ok');
});
