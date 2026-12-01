import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  splitShopOrder, withinSalesLimit, isEstablished, walletTotals, payoutBlocked, checkTracking, checkBank,
  namesMatch, maskAccount, autoConfirmAt, orderNumber, MIN_PAYOUT_CENTS,
} from '../src/market/orders.js';

test('a shop order splits into commission, seller earnings and delivery, to the cent', () => {
  const split = splitShopOrder([{ price_cents: 89900, qty: 2 }, { price_cents: 24900, qty: 1 }]);
  assert.equal(split.items, 204700);
  assert.equal(split.delivery, 8000);
  assert.equal(split.total, 212700);
  assert.equal(split.commission, 28658); // 14% of R2 047.00
  assert.equal(split.sellerEarns, 204700 - 28658 + 8000);
  assert.equal(split.hambaKeeps, 28658);
  assert.equal(split.sellerEarns + split.commission, split.total, 'every cent is accounted for');
});

test('a Studio design earns its designer 5%, out of Pluger’s commission', () => {
  const split = splitShopOrder([{ price_cents: 50000, qty: 2, design_id: 'd1' }, { price_cents: 10000, qty: 1 }]);
  assert.deepEqual(split.royalties, [{ design_id: 'd1', amount: 5000 }]);
  assert.equal(split.commission, 15400);
  assert.equal(split.hambaKeeps, 10400);
  assert.equal(split.sellerEarns, 110000 - 15400 + 8000, 'the seller is not charged for the royalty');
});

test('new sellers: R5 000 in sales, and graduate after 2 successful orders', () => {
  assert.equal(withinSalesLimit({ established: false, soldCents: 450000 }, 50000), true);
  assert.equal(withinSalesLimit({ established: false, soldCents: 450000 }, 50001), false);
  assert.equal(withinSalesLimit({ established: true, soldCents: 9e9 }, 1), true);
  assert.equal(isEstablished(1), false);
  assert.equal(isEstablished(2), true);
});

test('wallet: pending until delivered; new sellers’ money is held until they graduate', () => {
  const entries = [
    { kind: 'sale', amount: 80000, released: true },
    { kind: 'sale', amount: 30000, released: false },
    { kind: 'payout', amount: 20000 },
    { kind: 'payout_failed', amount: 20000 },
    { kind: 'payout', amount: 10000 },
    { kind: 'refund', amount: 5000 },
  ];
  assert.deepEqual(walletTotals(entries, true), { pending: 30000, held: 0, available: 65000, paidOut: 10000 });
  assert.deepEqual(walletTotals(entries, false), { pending: 30000, held: 65000, available: 0, paidOut: 10000 });
});

test('payouts need a bank account, R100 and no payout already on its way', () => {
  assert.match(payoutBlocked({ available: 50000, hasBank: false }), /bank account/);
  assert.match(payoutBlocked({ available: 50000, hasBank: true, openPayout: true }), /still being sent/);
  assert.match(payoutBlocked({ available: MIN_PAYOUT_CENTS - 1, hasBank: true }), /R100/);
  assert.equal(payoutBlocked({ available: MIN_PAYOUT_CENTS, hasBank: true }), null);
});

test('shipping needs a courier and a real tracking number', () => {
  const ok = checkTracking({ courier: 'Pargo', tracking: ' ab 1234 5678 ' });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.tracking, 'AB12345678');
  assert.deepEqual(Object.keys(checkTracking({ courier: '', tracking: '123' }).errors).sort(), ['courier', 'tracking']);
});

test('bank details are checked; only the last 4 digits are ever shown', () => {
  assert.equal(checkBank({ bankCode: '470010', accountNumber: '1234 567 890', holder: 'T Nemakonde' }).value.account_number, '1234567890');
  assert.deepEqual(Object.keys(checkBank({ bankCode: 'x', accountNumber: '12', holder: '' }).errors).sort(), ['accountNumber', 'bankCode', 'holder']);
  assert.equal(maskAccount('1234567890'), '•••• 7890');
});

test('the bank’s account name must match the name on the ID', () => {
  assert.equal(namesMatch('MR T NEMAKONDE', 'Thendo Nemakonde'), true);
  assert.equal(namesMatch('NEMAKONDE THENDO', 'Thendo Rudzani Nemakonde'), true);
  assert.equal(namesMatch('T R NEMAKONDE', 'Thendo Rudzani Nemakonde'), true);
  assert.equal(namesMatch('MR', 'Thendo Nemakonde') || namesMatch('L MOKOENA', 'Thendo Nemakonde'), false);
  assert.equal(namesMatch('KASI KICKS PTY LTD', 'Thendo Nemakonde'), false);
});

test('orders confirm themselves 14 days after shipping; order numbers are short', () => {
  assert.equal(autoConfirmAt('2026-12-01T10:00:00.000Z'), '2026-12-15T10:00:00.000Z');
  assert.equal(orderNumber('7f3k2q9a-1234'), 'PL-7F3K2Q');
});
