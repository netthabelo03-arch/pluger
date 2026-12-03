// How money moves on Pluger, in one place (cents everywhere).
//
// A buyer pays once for the whole bag. Each shop's part of the order is its
// own "shop order": the shop ships it with a tracking number and is paid for
// it after delivery.
//
// Per shop order:
//   buyer pays      items (delivery is arranged with the seller, outside Pluger)
//   Pluger keeps     14% of the items (the commission)
//   seller earns    items - commission + delivery
//   designer earns  5% of the price of any item made from a winning Studio
//                   design, paid out of Pluger's commission (not the seller's)
//   payment fees    (PayFast or Paystack) come out of Pluger's commission too
//
// A seller's earnings wait as "pending" until the buyer confirms delivery (or
// 3 days after shipping). New sellers' money is released only once they have
// 2 successful orders; from then on it is available right after delivery.

import { AUTO_CONFIRM_AFTER_DAYS } from '../legal/content.js';
import { COMMISSION_RATE, DELIVERY_FEE_CENTS } from './money.js';
import { NEW_SELLER } from './review.js';

export const ROYALTY_RATE = 0; // Studio designers now win a monthly prize instead of a share of each sale.
export const AUTO_CONFIRM_DAYS = AUTO_CONFIRM_AFTER_DAYS; // 3, set with the legal pages
export const MIN_PAYOUT_CENTS = 10000; // R100

export const PAYMENT_METHODS = [
  { id: 'payfast', name: 'PayFast', about: 'Card, Instant EFT, SnapScan, Zapper and more' },
  { id: 'paystack', name: 'Paystack', about: 'Card, EFT and Pay with Bank' },
];

/** Status of a shop's part of an order, in the order it moves. */
export const SHOP_ORDER_STATUS = {
  awaiting_payment: { tag: 'Waiting for payment', buyer: 'Finish paying to place your order.', seller: '' },
  paid: { tag: 'Paid, to be sent', buyer: 'The shop is packing your order.', seller: 'Send it with a tracked courier and add the tracking number.' },
  shipped: { tag: 'On its way', buyer: 'Tap "I got it" once it arrives.', seller: 'Waiting for the buyer to confirm delivery.' },
  delivered: { tag: 'Delivered', buyer: 'Enjoy it!', seller: 'Delivered. Your earnings are in your wallet.' },
  cancelled: { tag: 'Cancelled', buyer: 'This order was cancelled. You were not charged.', seller: 'Cancelled before payment.' },
  refunded: { tag: 'Refunded', buyer: 'Your money was refunded.', seller: 'Refunded to the buyer by Pluger.' },
};

/** Split one shop's part of an order into who gets what. */
export function splitShopOrder(lines) {
  const items = lines.reduce((sum, l) => sum + l.price_cents * l.qty, 0);
  const commission = Math.round(items * COMMISSION_RATE);
  const royalties = lines.filter((l) => l.design_id).map((l) => ({ design_id: l.design_id, amount: Math.round(l.price_cents * l.qty * ROYALTY_RATE) }));
  const royalty = royalties.reduce((s, r) => s + r.amount, 0);
  return {
    items,
    delivery: DELIVERY_FEE_CENTS,
    total: items + DELIVERY_FEE_CENTS,
    commission,
    sellerEarns: items - commission + DELIVERY_FEE_CENTS,
    royalties,
    hambaKeeps: commission - royalty,
  };
}

/**
 * Check a new seller's R5 000 sales limit before an order is placed.
 * @param {number} soldCents what the shop already sold (paid, not refunded)
 * @param {number} addCents the items this order adds
 */
export function withinSalesLimit({ established, soldCents }, addCents) {
  if (established) return true;
  return soldCents + addCents <= NEW_SELLER.maxSalesCents;
}

/** A seller is established after this many successful (delivered, not refunded) orders. */
export function isEstablished(successfulOrders) {
  return successfulOrders >= NEW_SELLER.ordersToGraduate;
}

/**
 * The wallet, worked out from the seller's ledger.
 * Ledger kinds: sale (pending until delivered), released, payout, payout_failed, refund.
 * @param {{ kind: string, amount: number, released?: boolean }[]} entries
 * @param {boolean} established whether money may be released yet
 */
export function walletTotals(entries, established, now = Date.now()) {
  let pending = 0;
  let earned = 0;
  let paidOut = 0;
  // Orders that counted as delivered by the 3-day rule are payable 7 days later.
  let soon = 0;
  let soonFrom = null;
  for (const e of entries) {
    if (e.kind === 'sale' && !e.cancelled) {
      if (!e.released) pending += e.amount;
      else if (e.payable_from && Date.parse(e.payable_from) > now) {
        soon += e.amount;
        if (!soonFrom || e.payable_from < soonFrom) soonFrom = e.payable_from;
      } else earned += e.amount;
    }
    if (e.kind === 'refund') earned -= e.amount;
    if (e.kind === 'payout') paidOut += e.amount;
    if (e.kind === 'payout_failed') paidOut -= e.amount;
  }
  const releasable = earned - paidOut;
  return {
    pending,
    held: established ? 0 : Math.max(0, releasable) + soon,
    available: established ? Math.max(0, releasable) : 0,
    soon: established ? soon : 0,
    soonFrom: established ? soonFrom : null,
    paidOut,
  };
}

/** Whether a payout can be asked for now, and why not. */
export function payoutBlocked({ available, hasBank, openPayout }) {
  if (!hasBank) return 'Add your bank account first.';
  if (openPayout) return 'Your last payout is still being sent.';
  if (available < MIN_PAYOUT_CENTS) return 'You can be paid out from R100.';
  return null;
}

/** A courier tracking number: letters, digits and dashes, 6 to 40 long. */
export function checkTracking({ courier, tracking }) {
  const errors = {};
  const value = { courier: String(courier ?? '').trim(), tracking: String(tracking ?? '').trim().toUpperCase().replace(/\s+/g, '') };
  if (value.courier.length < 2) errors.courier = 'Choose the courier.';
  if (!/^[A-Z0-9-]{6,40}$/.test(value.tracking)) errors.tracking = 'Enter the tracking number from your courier slip (6 to 40 letters and numbers).';
  return { ok: Object.keys(errors).length === 0, errors, value };
}

/**
 * How a seller got an order to the buyer (delivery is arranged outside Pluger).
 * New sellers send with a tracked courier only, until 2 successful orders.
 */
export const DELIVERY_METHODS = [
  { id: 'courier', name: 'Courier, with tracking' },
  { id: 'collection', name: 'The buyer collected it' },
  { id: 'own', name: 'I delivered it myself' },
];

/** The ways a seller may send: new sellers have no own delivery yet. */
export function sendMethodsFor(established) {
  return established ? DELIVERY_METHODS : DELIVERY_METHODS.filter((m) => m.id !== 'own');
}

/** Check "Mark as sent". */
export function checkSend({ method, courier, tracking, note }, { established = false } = {}) {
  const how = DELIVERY_METHODS.some((m) => m.id === method) ? method : 'courier';
  const cleanNote = String(note ?? '').trim().replace(/\s+/g, ' ');
  if (!established && how === 'own') {
    return { ok: false, errors: { method: 'New sellers use a tracked courier, or the buyer collects, until their first 2 successful orders.' }, value: null };
  }
  if (how === 'courier') {
    const t = checkTracking({ courier, tracking });
    return { ok: t.ok, errors: t.errors, value: { method: 'courier', ...t.value, note: '' } };
  }
  const errors = {};
  if (cleanNote.length < 3 || cleanNote.length > 120) {
    errors.note = how === 'collection' ? 'Say where and when, like "Collected at Menlyn Park, 2 Dec".' : 'Say where and when, like "Dropped off at the buyer’s gate, 2 Dec".';
  }
  return { ok: !errors.note, errors, value: { method: how, courier: '', tracking: '', note: cleanNote } };
}

/** What the buyer and seller read about how an order went out. */
export function sentText(part) {
  if ((part.delivery_method ?? 'courier') === 'collection') return `Collected by the buyer${part.delivery_note ? `: ${part.delivery_note}` : ''}`;
  if (part.delivery_method === 'own') return `Delivered by the seller${part.delivery_note ? `: ${part.delivery_note}` : ''}`;
  return `${part.courier ?? ''} · tracking ${part.tracking ?? ''}`;
}

export const COURIERS = ['The Courier Guy', 'Pargo', 'PAXI (PEP)', 'PostNet', 'Aramex', 'Fastway', 'Dawn Wing', 'Other tracked courier'];

/** South African banks with their universal branch codes (as Paystack lists them). */
export const BANKS = [
  { code: '632005', name: 'Absa' },
  { code: '430000', name: 'African Bank' },
  { code: '470010', name: 'Capitec' },
  { code: '679000', name: 'Discovery Bank' },
  { code: '250655', name: 'FNB' },
  { code: '198765', name: 'Nedbank' },
  { code: '051001', name: 'Standard Bank' },
  { code: '678910', name: 'TymeBank' },
];

export function checkBank({ bankCode, accountNumber, holder }) {
  const errors = {};
  const digits = String(accountNumber ?? '').replace(/\s+/g, '');
  const value = { bank_code: bankCode, account_number: digits, holder: String(holder ?? '').trim().replace(/\s+/g, ' ') };
  if (!BANKS.some((b) => b.code === bankCode)) errors.bankCode = 'Choose your bank.';
  if (!/^\d{6,16}$/.test(digits)) errors.accountNumber = 'Enter the account number (digits only).';
  if (value.holder.length < 3) errors.holder = 'Enter the account holder’s name as the bank has it.';
  return { ok: Object.keys(errors).length === 0, errors, value };
}

/**
 * Whether the name the bank has for the account matches the name on the
 * seller's ID (checked by the admin at approval). Order and case do not
 * matter; middle names may be missing; initials count.
 */
export function namesMatch(bankName, idName) {
  const TITLES = ['MR', 'MRS', 'MS', 'MISS', 'DR', 'PROF', 'ADV'];
  const words = (s) => String(s ?? '').toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((w) => w && !TITLES.includes(w));
  const bank = words(bankName);
  const id = words(idName);
  if (bank.length === 0 || id.length === 0) return false;
  const surnameMatch = bank.some((w) => w.length > 1 && w === id.at(-1));
  if (!surnameMatch) return false;
  // Every other word on the bank side must be in the ID name, or an initial of one.
  return bank.every((w) => id.includes(w) || (w.length === 1 && id.some((i) => i.startsWith(w))));
}

/** Last 4 digits only, for showing an account. */
export function maskAccount(digits) {
  const d = String(digits ?? '');
  return d.length >= 4 ? `•••• ${d.slice(-4)}` : '••••';
}

/** When an unconfirmed shipped order is confirmed by itself. */
export function autoConfirmAt(shippedAtIso) {
  return new Date(Date.parse(shippedAtIso) + AUTO_CONFIRM_DAYS * 86400000).toISOString();
}

/** A short, readable order number, like PL-7F3K2Q. */
export function orderNumber(id) {
  return `PL-${String(id).replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`;
}
