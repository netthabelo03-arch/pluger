// Problems with an order ("Report a problem"), in one place.
//
// A buyer reports a problem on one shop's part of an order. While it is open
// the seller's money for that part is held (not released, not paid out). The
// seller can answer; Pluger refunds or closes it. The same windows are
// checked again on the server (supabase/006_launch.sql).

import { PROBLEM_DAYS, COOLING_OFF_DAYS, NOT_ARRIVED_AFTER_DAYS } from '../legal/content.js';

const DAY = 86400000;

export const PROBLEM_REASONS = [
  { id: 'not_arrived', label: 'It hasn’t arrived' },
  { id: 'damaged', label: 'It arrived damaged or broken' },
  { id: 'wrong_item', label: 'Wrong item, size or colour' },
  { id: 'missing_items', label: 'Something is missing' },
  { id: 'not_as_described', label: 'It isn’t what the listing showed' },
  { id: 'changed_mind', label: 'I changed my mind', hint: 'Within 7 days of receiving it, unused and in its packaging. You pay to send it back.' },
];

export const PROBLEM_STATUS = {
  open: { tag: 'Problem reported', buyer: 'Pluger is looking at it. The seller’s payment is on hold until it is sorted out.', seller: 'The buyer reported a problem. Your money for this order is on hold. Please answer below.' },
  refunded: { tag: 'Refunded', buyer: 'You were refunded.', seller: 'Pluger refunded the buyer.' },
  rejected: { tag: 'Closed', buyer: 'Pluger closed this report.', seller: 'Pluger closed this report. Your money is released.' },
  withdrawn: { tag: 'Withdrawn', buyer: 'You closed this report.', seller: 'The buyer closed this report. Your money is released.' },
};

export const reasonLabel = (id) => PROBLEM_REASONS.find((r) => r.id === id)?.label ?? id;

/**
 * Which problems the buyer may report on a shop order now.
 * @param {{ status: string, shipped_at?: string|null, delivered_at?: string|null, problems?: {status: string}[] }} part
 * @param {string|null} paidAt when the whole order was paid
 * @param {number} [now]
 * @returns {{ reasons: string[], why: string|null }}
 */
export function problemOptions(part, paidAt, now = Date.now()) {
  if ((part.problems ?? []).some((p) => p.status === 'open')) return { reasons: [], why: 'A problem is already open for this order.' };
  if ((part.problems ?? []).length >= 2) return { reasons: [], why: 'Contact Pluger about this order.' };
  const since = (iso) => (iso ? (now - Date.parse(iso)) / DAY : 0);
  const reasons = [];
  if (part.status === 'paid' && since(paidAt) >= NOT_ARRIVED_AFTER_DAYS) reasons.push('not_arrived');
  if (part.status === 'shipped') {
    if (since(part.shipped_at) >= NOT_ARRIVED_AFTER_DAYS) reasons.push('not_arrived');
    reasons.push('damaged', 'wrong_item', 'missing_items', 'not_as_described');
  }
  // Confirmed by the 3-day rule, not by the buyer: a slow parcel can still be reported.
  if (part.status === 'delivered' && part.auto_confirmed && since(part.delivered_at) <= PROBLEM_DAYS) reasons.push('not_arrived');
  if (part.status === 'delivered' && since(part.delivered_at) <= PROBLEM_DAYS) {
    reasons.push('damaged', 'wrong_item', 'missing_items', 'not_as_described');
    if (since(part.delivered_at) <= COOLING_OFF_DAYS) reasons.push('changed_mind');
  }
  if (reasons.length) return { reasons, why: null };
  if (part.status === 'paid') return { reasons, why: `If it hasn’t been sent ${NOT_ARRIVED_AFTER_DAYS} days after you paid, you can report it here.` };
  if (part.status === 'delivered') return { reasons, why: `Problems are reported within ${PROBLEM_DAYS} days of delivery. After that, contact Pluger: your rights under the Consumer Protection Act still apply.` };
  return { reasons, why: null };
}

/** Check a report before sending it. */
export function checkProblem({ reason, details }, allowed) {
  const errors = {};
  const value = { reason, details: String(details ?? '').trim().replace(/\s+\n/g, '\n') };
  if (!allowed.includes(reason)) errors.reason = 'Choose what went wrong.';
  if (value.details.length < 10) errors.details = 'Tell us a little more (at least 10 characters).';
  if (value.details.length > 1000) errors.details = 'Keep it under 1 000 characters.';
  return { ok: Object.keys(errors).length === 0, errors, value };
}

export const openProblem = (part) => (part.problems ?? []).find((p) => p.status === 'open') ?? null;
