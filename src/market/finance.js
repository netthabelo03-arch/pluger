// Admin, Finance: what Pluger received, what it used, and what it holds for sellers.
// The database (043_finance.sql) or the demo store hands over plain rows; the sums are
// done here, so they are the same everywhere and can be tested.
//
// Received = commission on delivered orders + salon advert fees.
// Used     = payment fees + Studio prizes + running costs an admin typed in.
// Money passing through (what buyers paid, sellers' share, payouts) is never income.

import { isConfigured } from '../config.js';
import { getClient } from '../auth/client.js';
import { excelDay } from './xlsx.js';

export const COST_KINDS = [
  { id: 'hosting', name: 'Hosting' },
  { id: 'marketing', name: 'Marketing' },
  { id: 'legal', name: 'Legal' },
  { id: 'salaries', name: 'Salaries' },
  { id: 'bank', name: 'Bank fees' },
  { id: 'other', name: 'Other' },
];
export const PERIODS = [
  { id: 'month', name: 'This month' },
  { id: 'last', name: 'Last month' },
  { id: 'year', name: 'This year' },
  { id: 'all', name: 'All time' },
];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const PLAN_NAMES = { basic: 'Basic', featured: 'Featured', premium: 'Premium' };
const SAST = 2 * 3600000; // South Africa is always 2 hours ahead of UTC

/** The South African calendar date of a moment, as { y, m (0-11), d }. */
function sastDate(when) {
  const t = new Date(new Date(when).getTime() + SAST);
  return { y: t.getUTCFullYear(), m: t.getUTCMonth(), d: t.getUTCDate() };
}
/** Midnight (South African time) at the start of a month, as a timestamp. */
const monthStart = (y, m) => Date.UTC(y, m, 1) - SAST;
/** When a row happened: a full time, or a plain date (running costs), read as that day in SA. */
function at(value) {
  if (!value) return NaN;
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? Date.parse(`${value}T12:00:00+02:00`) : Date.parse(value);
}

/** @returns {{ from: number, to: number, label: string }} `to` is exclusive */
export function periodRange(id, now = Date.now()) {
  const { y, m } = sastDate(now);
  if (id === 'month') return { from: monthStart(y, m), to: monthStart(y, m + 1), label: `${MONTHS[m]} ${y}` };
  if (id === 'last') { const s = new Date(Date.UTC(y, m - 1, 1)); return { from: monthStart(y, m - 1), to: monthStart(y, m), label: `${MONTHS[s.getUTCMonth()]} ${s.getUTCFullYear()}` }; }
  if (id === 'year') return { from: monthStart(y, 0), to: monthStart(y + 1, 0), label: String(y) };
  return { from: -Infinity, to: Infinity, label: 'All time' };
}

/** What the payment company charged on one paid order. Test payments cost nothing. */
export function paymentFee(order, rates) {
  const rate = rates?.[order.method];
  if (!rate) return 0;
  return Math.round((order.total_cents * (rate.bp ?? 0)) / 10000) + (rate.fixed ?? 0);
}

/** Every money event of Pluger's own, newest first: { at, what, type: 'in'|'out', kind, cents }. */
function events(rows, includeTest) {
  const real = (method) => includeTest || method !== 'test';
  const list = [];
  for (const p of rows.parts ?? []) {
    if (p.status === 'delivered' && p.delivered_at && real(p.method)) list.push({ at: at(p.delivered_at), type: 'in', kind: 'commission', cents: p.commission_cents, sold: p.items_cents, what: `Commission · order from ${p.shop ?? 'a shop'}` });
  }
  for (const p of rows.plans ?? []) {
    if (real(p.method)) list.push({ at: at(p.created_at), type: 'in', kind: 'salon', cents: p.amount_cents, plan: p.plan, boost: p.kind === 'shop', what: `${p.kind === 'shop' ? 'Shop boost' : 'Salon advert fee'} · ${p.shop ?? 'a shop'} · ${PLAN_NAMES[p.plan] ?? p.plan}` });
  }
  for (const o of rows.orders ?? []) {
    const fee = paymentFee(o, rows.rates);
    if (fee > 0 && o.paid_at) list.push({ at: at(o.paid_at), type: 'out', kind: 'fees', cents: fee, what: `Payment fee · ${o.method === 'payfast' ? 'PayFast' : 'Paystack'}` });
  }
  for (const r of rows.rewards ?? []) {
    if (r.cents > 0 && r.paid_at && real(r.method)) list.push({ at: at(r.paid_at), type: 'out', kind: 'reward', cents: r.cents, what: `Runner reward · ${r.pct}% off an order` });
  }
  for (const r of rows.rounds ?? []) {
    if (r.prize_cents > 0) list.push({ at: at(r.closed_at), type: 'out', kind: 'prize', cents: r.prize_cents, what: `Studio prize · ${r.title || 'winning design'}` });
  }
  for (const c of rows.costs ?? []) {
    list.push({ at: at(c.paid_on), type: 'out', kind: 'cost', cents: c.amount_cents, id: c.id, what: `Running cost · ${c.label}` });
  }
  return list.filter((e) => Number.isFinite(e.at)).sort((a, b) => b.at - a.at);
}

const sum = (list, pick = (e) => e.cents) => list.reduce((n, e) => n + pick(e), 0);

/** Whether any row is a test payment, and whether any is real money. */
export function testState(rows) {
  const methods = [...(rows.orders ?? []).map((o) => o.method), ...(rows.plans ?? []).map((p) => p.method)];
  return { hasTest: methods.includes('test'), hasReal: methods.some((m) => m !== 'test') };
}

/**
 * @param {object} rows what admin_finance_rows() returns
 * @param {{ period?: string, includeTest?: boolean, now?: number }} [options]
 */
export function financeSummary(rows, { period = 'month', includeTest = false, now = Date.now() } = {}) {
  const all = events(rows, includeTest);
  const range = periodRange(period, now);
  const inPeriod = all.filter((e) => e.at >= range.from && e.at < range.to);
  const of = (kind) => inPeriod.filter((e) => e.kind === kind);
  const commission = of('commission');
  const salon = of('salon');
  const received = { commission: sum(commission), sold: sum(commission, (e) => e.sold), orders: commission.length, salon: sum(salon), salons: salon.length, boosts: salon.filter((e) => e.boost).length,
    plans: Object.fromEntries(Object.keys(PLAN_NAMES).map((k) => [k, salon.filter((e) => e.plan === k).length])) };
  received.total = received.commission + received.salon;
  const used = { fees: sum(of('fees')), prize: sum(of('prize')), costs: sum(of('cost')), costCount: of('cost').length, rewards: sum(of('reward')), rewardCount: of('reward').length };
  used.total = used.fees + used.prize + used.costs + used.rewards;

  // The last 6 months, oldest first, whatever period is chosen.
  const { y, m } = sastDate(now);
  const months = [];
  for (let back = 5; back >= 0; back -= 1) {
    const from = monthStart(y, m - back);
    const to = monthStart(y, m - back + 1);
    const inMonth = all.filter((e) => e.at >= from && e.at < to);
    const label = MONTHS[new Date(Date.UTC(y, m - back, 1)).getUTCMonth()];
    months.push({ label, received: sum(inMonth.filter((e) => e.type === 'in')), used: sum(inMonth.filter((e) => e.type === 'out')) });
  }

  // Money passing through, as it stands right now (all time).
  const real = (method) => includeTest || method !== 'test';
  const parts = (rows.parts ?? []).filter((p) => real(p.method));
  const live = parts.filter((p) => ['paid', 'shipped', 'delivered'].includes(p.status));
  const refunded = parts.filter((p) => p.status === 'refunded');
  const flow = {
    paid: sum(parts, (p) => p.items_cents),
    orders: new Set(parts.map((p) => p.order_id)).size,
    refunded: sum(refunded, (p) => p.items_cents),
    refunds: refunded.length,
    commissionEarned: sum(live.filter((p) => p.status === 'delivered'), (p) => p.commission_cents),
    commissionPending: sum(live.filter((p) => p.status !== 'delivered'), (p) => p.commission_cents),
    sellersShare: sum(live, (p) => p.seller_earns_cents),
    paidOut: includeTest || testState(rows).hasReal ? sum(rows.payouts ?? [], (p) => p.amount) : 0,
    payouts: (rows.payouts ?? []).length,
  };
  flow.held = Math.max(0, flow.sellersShare - flow.paidOut);

  return { range, received, used, profit: received.total - used.total, months, flow, entries: inPeriod };
}

/** The entries as a CSV file's text (date, what, received, used), in rand. */
export function financeCsv(summary) {
  const cell = (text) => `"${String(text).replace(/"/g, '""')}"`;
  const rand = (cents) => (cents / 100).toFixed(2);
  const day = (t) => { const d = sastDate(t); return `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`; };
  const lines = [['Date', 'What', 'Received (R)', 'Used (R)'].join(',')];
  for (const e of summary.entries) lines.push([day(e.at), cell(e.what), e.type === 'in' ? rand(e.cents) : '', e.type === 'out' ? rand(e.cents) : ''].join(','));
  lines.push(['', cell('Total'), rand(summary.received.total), rand(summary.used.total)].join(','));
  lines.push(['', cell('Profit'), rand(summary.profit), ''].join(','));
  return lines.join('\n');
}

const KIND_NAMES = { commission: 'Commission on products', salon: 'Salon advert fee', boost: 'Shop boost', fees: 'Payment fee', prize: 'Studio prize', cost: 'Running cost', reward: 'Runner reward' };

/**
 * The same figures as the screen, laid out as a spreadsheet with three sheets: Summary,
 * Entries and Months. Money is in rand as real numbers (so they can be added up), dates are
 * real dates, and the totals are formulas over the Entries sheet.
 * @returns {{ name: string, rows: any[][], widths?: number[], freeze?: number, filter?: object }[]} for buildXlsx()
 */
export function financeSheets(summary, { made = Date.now(), includeTest = false } = {}) {
  const rand = (cents) => Math.round(cents) / 100;
  const money = (cents, s = 'money') => ({ v: rand(cents), s });
  const day = (t) => { const d = sastDate(t); return { v: excelDay(d.y, d.m, d.d), s: 'date' }; };
  const s = summary;
  const f = s.flow;
  const n = s.entries.length;
  const last = n + 1; // entries fill rows 2 … n + 1 of the Entries sheet
  const sumOf = (col, value) => (n ? { v: rand(value), s: 'moneyBold', f: `SUM(Entries!${col}2:${col}${last})` } : money(value, 'moneyBold'));
  const kindSum = (kind, value) => (n ? { v: rand(value), s: 'money', f: `SUMIF(Entries!C2:C${last},"${kind}",Entries!E2:E${last})+SUMIF(Entries!C2:C${last},"${kind}",Entries!F2:F${last})` } : money(value));
  const boostCents = s.entries.filter((e) => e.kind === 'salon' && e.boost).reduce((t, e) => t + e.cents, 0);

  const count = (number, one) => `${number} ${one}${number === 1 ? '' : 's'}`;
  const summaryRows = [
    [{ v: 'Pluger finance', s: 'title' }],
    [{ v: `${s.range.label} · made on ${shortDay(made)} ${sastDate(made).y}${includeTest ? ' · test payments are counted (not real money)' : ''}`, s: 'muted' }],
    [],
    [{ v: 'Money received', s: 'head' }, { v: 'Amount', s: 'head' }, { v: '', s: 'head' }, { v: 'Notes', s: 'head' }],
    ['Commission on products', kindSum(KIND_NAMES.commission, s.received.commission), `14% of R${rand(s.received.sold).toFixed(2)} sold, ${count(s.received.orders, 'delivered order')}`],
    ['Salon advert fees', kindSum(KIND_NAMES.salon, s.received.salon - boostCents), count(s.received.salons - s.received.boosts, 'payment')],
    ['Shop boosts', kindSum(KIND_NAMES.boost, boostCents), count(s.received.boosts, 'payment')],
    [{ v: 'Total received', s: 'bold' }, sumOf('E', s.received.total)],
    [],
    [{ v: 'Money used', s: 'head' }, { v: 'Amount', s: 'head' }, { v: '', s: 'head' }, { v: 'Notes', s: 'head' }],
    ['Payment fees', kindSum(KIND_NAMES.fees, s.used.fees), 'PayFast and Paystack, worked out from your fee rates'],
    ['Studio prize', kindSum(KIND_NAMES.prize, s.used.prize), '1.5% of commission, to the winning designer'],
    ['Runner rewards', kindSum(KIND_NAMES.reward, s.used.rewards), `${count(s.used.rewardCount, 'order')} paid with a runner reward, out of Pluger’s commission`],
    ['Running costs', kindSum(KIND_NAMES.cost, s.used.costs), `${count(s.used.costCount, 'cost')} you added`],
    [{ v: 'Total used', s: 'bold' }, sumOf('F', s.used.total)],
    [],
    [{ v: s.profit < 0 ? 'Loss' : 'Profit', s: 'bold' }, { v: rand(s.profit), s: 'moneyBold', f: 'B8-B15' }, 'Received minus used'],
    [],
    [{ v: 'Sellers’ money (all time, not income)', s: 'head' }, { v: 'Amount', s: 'head' }, { v: '', s: 'head' }, { v: 'Notes', s: 'head' }],
    ['Buyers paid', money(f.paid), count(f.orders, 'order')],
    ['Refunded to buyers', money(f.refunded), count(f.refunds, 'refund')],
    ['Pluger’s commission', money(f.commissionEarned + f.commissionPending), f.commissionPending > 0 ? `R${rand(f.commissionPending).toFixed(2)} of it is on orders not yet delivered` : 'All delivered'],
    ['Sellers’ share', money(f.sellersShare), '86% of sales'],
    ['Paid out to sellers', money(f.paidOut), count(f.payouts, 'payout')],
    [{ v: 'Still held for sellers', s: 'bold' }, { v: rand(f.held), s: 'moneyBold', f: 'B22-B23' }, 'Waiting for delivery or payout'],
  ];

  // A narrow empty column keeps the notes clear of the right-aligned amounts.
  const spaced = summaryRows.map((row) => (row.length === 3 ? [row[0], row[1], null, row[2]] : row));

  const entryRows = [
    ['Date', 'What', 'Kind', 'Type', 'Received', 'Used'].map((v) => ({ v, s: 'head' })),
    ...s.entries.map((e) => {
      const kind = e.kind === 'salon' && e.boost ? KIND_NAMES.boost : KIND_NAMES[e.kind] ?? e.kind;
      return [day(e.at), e.what, kind, e.type === 'in' ? { v: 'Received', s: 'in' } : 'Used', e.type === 'in' ? money(e.cents) : null, e.type === 'out' ? money(e.cents) : null];
    }),
    ...(n ? [[null, { v: 'Total', s: 'bold' }, null, null, { v: rand(s.received.total), s: 'moneyBold', f: `SUM(E2:E${last})` }, { v: rand(s.used.total), s: 'moneyBold', f: `SUM(F2:F${last})` }]] : [[null, { v: 'Nothing in this period yet.', s: 'muted' }]]),
  ];

  const m = s.months.length;
  const monthRows = [
    ['Month', 'Received', 'Used', 'Profit'].map((v) => ({ v, s: 'head' })),
    ...s.months.map((x, i) => [x.label, money(x.received), money(x.used), { v: rand(x.received - x.used), s: 'money', f: `B${i + 2}-C${i + 2}` }]),
    [{ v: 'Total', s: 'bold' }, ...['B', 'C', 'D'].map((c, i) => ({ v: rand([s.months.reduce((t, x) => t + x.received, 0), s.months.reduce((t, x) => t + x.used, 0), s.months.reduce((t, x) => t + x.received - x.used, 0)][i]), s: 'moneyBold', f: `SUM(${c}2:${c}${m + 1})` }))],
  ];

  return [
    { name: 'Summary', widths: [36, 16, 2, 62], rows: spaced },
    { name: 'Entries', widths: [14, 58, 24, 12, 14, 14], rows: entryRows, freeze: 1, filter: n ? { row: 1, last } : null },
    { name: 'Months', widths: [12, 14, 14, 14], rows: monthRows, freeze: 1 },
  ];
}

/** "5 Dec" for an entry's date. */
export function shortDay(t) {
  const d = sastDate(t);
  return `${d.d} ${MONTHS[d.m]}`;
}

export function checkCost({ label, kind, cents, paidOn }, today = new Date()) {
  const errors = {};
  const text = String(label ?? '').trim();
  if (text.length < 2 || text.length > 120) errors.label = 'Say what the cost was for (2 to 120 characters).';
  if (!COST_KINDS.some((k) => k.id === kind)) errors.kind = 'Choose a kind of cost.';
  if (!Number.isInteger(cents) || cents < 1) errors.amount = 'Enter an amount above R0.';
  const d = sastDate(today);
  const todayText = `${d.y}-${String(d.m + 1).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(paidOn ?? '')) || paidOn > todayText) errors.paidOn = 'Choose the date it was paid (not in the future).';
  return { ok: Object.keys(errors).length === 0, errors, today: todayText };
}

/** "2.9" typed as a percentage → 290 hundredths of a percent, or null. */
export function parsePercent(text) {
  const value = Number(String(text ?? '').trim().replace(',', '.').replace('%', ''));
  return Number.isFinite(value) && value >= 0 && value <= 20 ? Math.round(value * 100) : null;
}

// ---------------------------------------------------------------- where the rows come from

const DEMO_KEY = 'pluger.finance.v1';
function demoBackend(store = globalThis.localStorage) {
  const read = (key, empty) => { try { return JSON.parse(store.getItem(key) ?? 'null') ?? empty; } catch { return empty; } };
  const mine = () => read(DEMO_KEY, { costs: [], rates: { payfast: { bp: 0, fixed: 0 }, paystack: { bp: 0, fixed: 0 } } });
  const save = (d) => store.setItem(DEMO_KEY, JSON.stringify(d));
  return {
    async rows() {
      const orders = read('hamba.orders.v1', { orders: [], payouts: [] });
      const market = read('hamba.market.v1', { shops: [] });
      const shop = (id) => market.shops?.find((s) => s.id === id)?.name ?? 'a shop';
      const paid = (orders.orders ?? []).filter((o) => o.status === 'paid');
      const d = mine();
      return {
        orders: paid.map((o) => ({ id: o.id, method: o.method, total_cents: o.total_cents, paid_at: o.paid_at })),
        rewards: paid.filter((o) => o.reward_cents > 0).map((o) => ({ order_id: o.id, cents: o.reward_cents, pct: o.reward_pct, paid_at: o.paid_at, method: o.method })),
        parts: paid.flatMap((o) => (o.parts ?? []).filter((p) => ['paid', 'shipped', 'delivered', 'refunded'].includes(p.status)).map((p) => ({ ...p, shop: shop(p.shop_id), method: o.method }))),
        plans: (read('pluger.salon.v1', { payments: [] }).payments ?? []).map((p) => ({ ...p, shop: shop(p.shop_id), kind: market.shops?.find((x) => x.id === p.shop_id)?.kind ?? 'shop' })),
        rounds: [],
        payouts: (orders.payouts ?? []).filter((p) => p.status === 'paid' && p.shop_id),
        costs: d.costs,
        rates: d.rates,
      };
    },
    async addCost({ label, kind, cents, paidOn }) {
      const d = mine();
      d.costs.unshift({ id: globalThis.crypto.randomUUID(), label: label.trim(), kind, amount_cents: cents, paid_on: paidOn });
      save(d);
    },
    async deleteCost(id) {
      const d = mine();
      d.costs = d.costs.filter((c) => c.id !== id);
      save(d);
    },
    async setRates(rates) {
      const d = mine();
      d.rates = rates;
      save(d);
    },
  };
}

const fail = (error) => { if (error) throw error; };
const supabaseBackend = {
  async rows() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_finance_rows');
    fail(error);
    const rewards = await client.rpc('admin_reward_rows');
    return { ...data, rewards: rewards.error ? [] : (rewards.data ?? []) };
  },
  async addCost({ label, kind, cents, paidOn }) {
    const client = await getClient();
    fail((await client.rpc('admin_add_cost', { label, kind, amount_cents: cents, paid_on: paidOn })).error);
  },
  async deleteCost(id) {
    const client = await getClient();
    fail((await client.rpc('admin_delete_cost', { cost: id })).error);
  },
  async setRates(rates) {
    const client = await getClient();
    fail((await client.rpc('admin_set_fee_rates', { payfast_bp: rates.payfast.bp, payfast_fixed: rates.payfast.fixed, paystack_bp: rates.paystack.bp, paystack_fixed: rates.paystack.fixed })).error);
  },
};

let backend = null;
const use = () => (backend ??= isConfigured() ? supabaseBackend : demoBackend());
export const createDemoFinance = demoBackend;
export const financeRows = () => use().rows();
export const addCost = (cost) => use().addCost(cost);
export const deleteCost = (id) => use().deleteCost(id);
export const setFeeRates = (rates) => use().setRates(rates);
