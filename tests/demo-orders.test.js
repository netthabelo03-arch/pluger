import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createDemoOrders } from '../src/market/orders-api.js';
import { walletTotals } from '../src/market/orders.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), raw: data };
}
const delivery = { name: 'Lerato M', phone: '+27821234567', street: '12 Vilakazi St', suburb: 'Orlando West', city: 'Soweto', postal_code: '1804', province: 'Gauteng' };
const stockOf = (store, id) => JSON.parse(store.getItem('hamba.market.v1')).products.find((p) => p.id === id).stock;

test('an order across two shops: one payment, a part per shop, stock held', async () => {
  const store = memory();
  const api = createDemoOrders(store);
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }, { productId: 'p-tee', qty: 2 }], delivery, 'test', 'b@x.co');
  const order = await api.getOrder(id, 'buyer');
  assert.equal(order.status, 'awaiting_payment');
  assert.equal(order.parts.length, 2);
  assert.equal(order.total_cents, 89900 + 2 * 32900);
  assert.equal(stockOf(store, 'p-runner'), 5);
  assert.equal(await api.getOrder(id, 'stranger'), null, 'other people cannot open it');
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-white', qty: 9 }], delivery, 'test'), { message: /Only 3/ });
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-tee-pink', qty: 1 }], delivery, 'test'), { message: /Only 0/ });
});

test('paid, sent with tracking, confirmed: earnings move from pending to the wallet', async () => {
  const api = createDemoOrders(memory());
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }], delivery, 'test');
  await api.payTest(id);
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  assert.equal(part.status, 'paid');
  assert.equal(part.seller_earns_cents, 89900 - 12586);
  let w = await api.wallet('shop-kasi');
  assert.equal(walletTotals(w.ledger, w.established).pending, part.seller_earns_cents);
  await assert.rejects(api.confirmDelivery(part.id), { message: /not on its way/ });
  await api.ship(part.id, { courier: 'Pargo', tracking: 'PG12345678' });
  await api.confirmDelivery(part.id);
  w = await api.wallet('shop-kasi');
  const totals = walletTotals(w.ledger, w.established);
  assert.equal(totals.pending, 0);
  assert.equal(w.established, false, 'one successful order is not enough yet');
  assert.equal(totals.held, part.seller_earns_cents, 'held until 2 successful orders');
  await assert.rejects(api.requestPayout('shop-kasi'), { message: /first 2 successful orders/ });
});

test('after 2 successful orders the money is available and can be paid out once', async () => {
  const api = createDemoOrders(memory());
  for (let i = 0; i < 2; i += 1) {
    const id = await api.placeOrder('buyer', [{ productId: 'p-slides', qty: 1 }], delivery, 'test');
    await api.payTest(id);
    const [part] = (await api.getOrder(id, 'buyer')).parts;
    await api.ship(part.id, { courier: 'Pargo', tracking: `PG0000000${i}` });
    await api.confirmDelivery(part.id);
  }
  let w = await api.wallet('shop-kasi');
  assert.equal(w.established, true);
  const each = 24900 - 3486;
  assert.equal(walletTotals(w.ledger, w.established).available, 2 * each);
  await assert.rejects(api.requestPayout('shop-kasi'), { message: /bank account/ });
  await api.saveBank('shop-kasi', { bank_code: '470010', account_number: '1234567890', holder: 'Musa Dlamini' });
  await api.requestPayout('shop-kasi');
  await assert.rejects(api.requestPayout('shop-kasi'), { message: /still being sent/ });
  w = await api.wallet('shop-kasi');
  assert.equal(walletTotals(w.ledger, w.established).available, 0);
  const [payout] = await api.adminPayouts();
  assert.equal(payout.bank.last4, '7890');
  await api.finishPayout(payout.id, false, 'Bank rejected');
  w = await api.wallet('shop-kasi');
  assert.equal(walletTotals(w.ledger, w.established).available, 2 * each, 'a failed payout returns the money');
});

test('refunds: unpaid-out earnings are cancelled and the stock comes back', async () => {
  const store = memory();
  const api = createDemoOrders(store);
  const id = await api.placeOrder('buyer', [{ productId: 'p-shea', qty: 2, choice: '250 ml' }], delivery, 'test');
  await api.payTest(id);
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  assert.equal(stockOf(store, 'p-shea'), 28);
  await assert.rejects(api.refund(part.id, ''), { message: /Say why/ });
  await api.refund(part.id, 'Parcel never arrived');
  const w = await api.wallet('shop-glow');
  assert.deepEqual(walletTotals(w.ledger, w.established), { pending: 0, held: 0, available: 0, soon: 0, soonFrom: null, paidOut: 0 });
  assert.equal(stockOf(store, 'p-shea'), 30);
  assert.equal((await api.getOrder(id, 'buyer')).parts[0].status, 'refunded');
});

test('new sellers cannot sell more than R5 000 before graduating', async () => {
  const api = createDemoOrders(memory());
  // Ilala Weave's basket is R450: 11 baskets would be R4 950, 12 would pass R5 000.
  const store = memory();
  const big = createDemoOrders(store);
  const market = { shops: [{ id: 's', owner_id: 'o', name: 'S', city: 'C', status: 'approved' }], products: [{ id: 'p', shop_id: 's', title: 'Chair', price_cents: 300000, stock: 5, photos: [], hidden: false, status: 'approved' }] };
  store.setItem('hamba.market.v1', JSON.stringify(market));
  const first = await big.placeOrder('buyer', [{ productId: 'p', qty: 1 }], delivery, 'test');
  await big.payTest(first);
  await assert.rejects(big.placeOrder('buyer', [{ productId: 'p', qty: 1 }], delivery, 'test'), { message: /limit for new sellers/ });
  assert.ok(api);
});

test('sizes: the order keeps the size, and a size is required', async () => {
  const store = memory();
  const api = createDemoOrders(store);
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-white', qty: 1 }], delivery, 'test'), { message: /Choose a size/ });
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-white', qty: 1, choice: 'UK 13' }], delivery, 'test'), { message: /Choose a size/ });
  const id = await api.placeOrder('buyer', [{ productId: 'p-white', qty: 1, choice: 'UK 8' }, { productId: 'p-white', qty: 1, choice: 'UK 9' }], delivery, 'test');
  const order = (await api.myOrders('buyer')).find((o) => o.id === id);
  assert.deepEqual(order.parts[0].lines.map((l) => l.choice), ['Size: UK 8', 'Size: UK 9']);
});

test('sizes: each size has its own stock, and a refund puts it back in that size', async () => {
  const store = memory();
  const api = createDemoOrders(store);
  const sizes = () => JSON.parse(store.getItem('hamba.market.v1')).products.find((p) => p.id === 'p-white').options.stock;
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-white', qty: 2, choice: 'UK 9' }], delivery, 'test'), { message: /Only 1 of .* left in size UK 9/ });
  await assert.rejects(api.placeOrder('buyer', [{ productId: 'p-white', qty: 1, choice: 'UK 5' }], delivery, 'test'), { message: /Only 0 of .* left in size UK 5/ });
  const id = await api.placeOrder('buyer', [{ productId: 'p-white', qty: 2, choice: 'UK 8' }], delivery, 'test');
  assert.equal(sizes()['UK 8'], 0);
  assert.equal(sizes()['UK 9'], 1);
  assert.equal(stockOf(store, 'p-white'), 1);
  await api.payTest(id);
  const part = (await api.getOrder(id, 'buyer')).parts[0];
  await api.refund(part.id, 'Wrong size sent');
  assert.equal(sizes()['UK 8'], 2);
  assert.equal(stockOf(store, 'p-white'), 3);
});
