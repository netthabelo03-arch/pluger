// Sprint 8: how an order went out, and order messages.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { checkSend, sentText, DELIVERY_METHODS } from '../src/market/orders.js';
import { checkMessage, canMessage, sortMessages, senderLabel, offPlatformWarning } from '../src/market/messages.js';
import { createDemoOrders } from '../src/market/orders-api.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const delivery = { name: 'Lerato M', phone: '+27821234567', street: '12 Vilakazi St', suburb: 'Orlando West', city: 'Soweto', postal_code: '1804', province: 'Gauteng' };

test('three ways out: courier, collected, delivered by the seller', () => {
  assert.deepEqual(DELIVERY_METHODS.map((m) => m.id), ['courier', 'collection', 'own']);
  const courier = checkSend({ method: 'courier', courier: 'Pargo', tracking: ' pg 123 456 ' }, { established: true });
  assert.deepEqual(courier.value, { method: 'courier', courier: 'Pargo', tracking: 'PG123456', note: '' });
  const collected = checkSend({ method: 'collection', note: '  Collected at Menlyn Park, 2 Dec ' }, { established: true });
  assert.deepEqual(collected.value, { method: 'collection', courier: '', tracking: '', note: 'Collected at Menlyn Park, 2 Dec' });
  assert.match(checkSend({ method: 'own', note: 'x' }, { established: true }).errors.note, /where and when/);
});

test('new sellers send with a courier or the buyer collects; own delivery comes later', async () => {
  const { sendMethodsFor } = await import('../src/market/orders.js');
  assert.equal(checkSend({ method: 'collection', note: 'Collected at Menlyn' }, { established: false }).ok, true);
  const r = checkSend({ method: 'own', note: 'Dropped at the gate' }, { established: false });
  assert.equal(r.ok, false);
  assert.match(r.errors.method, /until their first 2 successful orders/);
  assert.deepEqual(sendMethodsFor(false).map((m) => m.id), ['courier', 'collection']);
  assert.deepEqual(sendMethodsFor(true).map((m) => m.id), ['courier', 'collection', 'own']);
  assert.equal(checkSend({ method: 'courier', courier: 'Pargo', tracking: 'PG123456' }, { established: false }).ok, true);
});

test('what buyers read about how it went out', () => {
  assert.equal(sentText({ delivery_method: 'courier', courier: 'Pargo', tracking: 'PG123456' }), 'Pargo · tracking PG123456');
  assert.equal(sentText({ courier: 'Pargo', tracking: 'PG1' }), 'Pargo · tracking PG1', 'older orders have no method: courier');
  assert.equal(sentText({ delivery_method: 'collection', delivery_note: 'Menlyn, 2 Dec' }), 'Collected by the buyer: Menlyn, 2 Dec');
  assert.equal(sentText({ delivery_method: 'own', delivery_note: 'Gate, 2 Dec' }), 'Delivered by the seller: Gate, 2 Dec');
});

test('message rules', () => {
  assert.equal(checkMessage('  Hi, can I collect Saturday?  ').value, 'Hi, can I collect Saturday?');
  assert.match(checkMessage('   ').error, /Write a message/);
  assert.match(checkMessage('x'.repeat(1001)).error, /1 000/);
  assert.equal(canMessage({ status: 'awaiting_payment' }), false);
  assert.equal(canMessage({ status: 'paid' }), true);
  assert.deepEqual(sortMessages([{ id: 'b', created_at: '2026-12-02T10:00' }, { id: 'a', created_at: '2026-12-02T09:00' }]).map((m) => m.id), ['a', 'b']);
  assert.equal(senderLabel({ sender_role: 'buyer' }, 'buyer'), 'You');
  assert.equal(senderLabel({ sender_role: 'shop' }, 'buyer', 'klop'), 'klop');
  assert.equal(senderLabel({ sender_role: 'buyer' }, 'shop'), 'Buyer');
  assert.equal(senderLabel({ sender_role: 'admin' }, 'shop'), 'Pluger');
});

test('a warning when someone asks to pay outside Pluger', () => {
  assert.ok(offPlatformWarning('Just send me your bank details and pay directly'));
  assert.ok(offPlatformWarning('I can do EFT'));
  assert.equal(offPlatformWarning('Courier is R99, is that ok?'), null);
});

test('demo: buyer and shop message each other, then the shop marks it collected', async () => {
  const api = createDemoOrders(memory());
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }], delivery, 'test');
  const [unpaid] = (await api.getOrder(id, 'buyer')).parts;
  await assert.rejects(api.sendMessage(unpaid.id, 'hello?', 'buyer'), { message: /once the order is paid/ });
  await api.payTest(id);
  await api.sendMessage(unpaid.id, 'Can I collect in Soweto on Saturday?', 'buyer');
  await api.sendMessage(unpaid.id, 'Yes, 10:00 at Maponya Mall.', 'sample');
  await api.sendMessage(unpaid.id, 'Pluger here: all good?', 'an-admin');
  await api.ship(unpaid.id, { method: 'collection', note: 'Collected at Maponya Mall, Sat 10:00' });
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  assert.deepEqual(part.messages.map((m) => [m.sender_role, m.body]), [['buyer', 'Can I collect in Soweto on Saturday?'], ['shop', 'Yes, 10:00 at Maponya Mall.'], ['admin', 'Pluger here: all good?']]);
  assert.equal(part.status, 'shipped');
  assert.equal(sentText(part), 'Collected by the buyer: Collected at Maponya Mall, Sat 10:00');
  assert.equal(part.tracking, null);
});

test('the Sprint 8 database script', () => {
  const sql = readFileSync(new URL('../supabase/012_delivery_messages.sql', import.meta.url), 'utf8');
  assert.match(sql, /method <> 'courier' and public\.shop_successful_orders\(so\.shop_id\) < 2/);
  assert.doesNotMatch(sql, /grant[^;]*insert[^;]*order_messages/, 'messages only through send_order_message');
  assert.match(sql, /when so\.buyer_id = auth\.uid\(\) then 'buyer' when public\.owns_shop\(so\.shop_id\) then 'shop'/);
  assert.match(sql, /update public\.order_messages set body = '\[removed\]' where sender_id = auth\.uid\(\)/);
  const fn = readFileSync(new URL('../supabase/functions/notify/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /latest\.sender_id !== user\.id/);
});
