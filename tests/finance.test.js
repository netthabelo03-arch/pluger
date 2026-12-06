import { test } from 'node:test';
import assert from 'node:assert/strict';
import { financeSummary, financeCsv, periodRange, paymentFee, testState, checkCost, parsePercent, createDemoFinance } from '../src/market/finance.js';

const NOW = Date.parse('2026-12-05T10:00:00+02:00');
const ROWS = {
  rates: { payfast: { bp: 300, fixed: 200 }, paystack: { bp: 290, fixed: 100 } },
  orders: [
    { id: 'o1', method: 'payfast', total_cents: 100000, paid_at: '2026-12-02T08:00:00+02:00' },
    { id: 'o2', method: 'paystack', total_cents: 50000, paid_at: '2026-11-20T08:00:00+02:00' },
    { id: 'o3', method: 'test', total_cents: 20000, paid_at: '2026-12-03T08:00:00+02:00' },
    { id: 'o4', method: 'payfast', total_cents: 30000, paid_at: '2026-12-04T08:00:00+02:00' },
  ],
  parts: [
    { id: 'p1', order_id: 'o1', shop: 'Kasi Kicks', status: 'delivered', method: 'payfast', items_cents: 100000, commission_cents: 14000, seller_earns_cents: 86000, delivered_at: '2026-12-04T09:00:00+02:00' },
    { id: 'p2', order_id: 'o2', shop: 'Melo', status: 'delivered', method: 'paystack', items_cents: 50000, commission_cents: 7000, seller_earns_cents: 43000, delivered_at: '2026-11-25T09:00:00+02:00' },
    { id: 'p3', order_id: 'o3', shop: 'Melo', status: 'delivered', method: 'test', items_cents: 20000, commission_cents: 2800, seller_earns_cents: 17200, delivered_at: '2026-12-04T09:00:00+02:00' },
    { id: 'p4', order_id: 'o4', shop: 'Kasi Kicks', status: 'refunded', method: 'payfast', items_cents: 30000, commission_cents: 4200, seller_earns_cents: 25800, refunded_at: '2026-12-05T08:00:00+02:00' },
  ],
  plans: [
    { id: 's1', shop: 'Nandi', plan: 'premium', amount_cents: 79900, method: 'admin', created_at: '2026-12-01T00:30:00+02:00' },
    { id: 's2', shop: 'Kasi Cuts', plan: 'basic', amount_cents: 19900, method: 'test', created_at: '2026-12-02T10:00:00+02:00' },
  ],
  rounds: [{ month: '2026-11-01', title: 'Jozi tee', prize_cents: 10500, closed_at: '2026-12-01T00:05:00+02:00' }],
  payouts: [{ amount: 40000, status: 'paid', paid_at: '2026-12-03T10:00:00+02:00' }],
  costs: [{ id: 'c1', label: 'Supabase', kind: 'hosting', amount_cents: 46000, paid_on: '2026-12-03' }, { id: 'c2', label: 'Domain', kind: 'hosting', amount_cents: 20000, paid_on: '2026-11-10' }],
};

test('this month: received is commission on delivered orders plus salon fees, real money only', () => {
  const s = financeSummary(ROWS, { period: 'month', now: NOW });
  assert.equal(s.received.commission, 14000);
  assert.equal(s.received.sold, 100000);
  assert.equal(s.received.orders, 1);
  assert.equal(s.received.salon, 79900);
  assert.deepEqual(s.received.plans, { basic: 0, featured: 0, premium: 1 });
  assert.equal(s.received.total, 93900);
  // Used: fees on the two PayFast orders paid this month (R32 and R11), the prize, one cost.
  assert.equal(s.used.fees, 3200 + 1100);
  assert.equal(s.used.prize, 10500);
  assert.equal(s.used.costs, 46000);
  assert.equal(s.used.total, 60800);
  assert.equal(s.profit, 33100);
  assert.equal(s.range.label, 'Dec 2026');
});

test('test payments count only when asked, and cost no payment fee', () => {
  const s = financeSummary(ROWS, { period: 'month', includeTest: true, now: NOW });
  assert.equal(s.received.commission, 16800);
  assert.equal(s.received.salon, 99800);
  assert.equal(s.used.fees, 4300);
  assert.equal(paymentFee({ method: 'test', total_cents: 99999 }, ROWS.rates), 0);
  assert.deepEqual(testState(ROWS), { hasTest: true, hasReal: true });
  assert.deepEqual(testState({ orders: [{ method: 'test' }], plans: [] }), { hasTest: true, hasReal: false });
});

test('periods follow South African months', () => {
  const last = financeSummary(ROWS, { period: 'last', now: NOW });
  assert.equal(last.received.total, 7000);
  assert.equal(last.used.total, 1550 + 20000);
  assert.equal(last.range.label, 'Nov 2026');
  // 00:30 on 1 December in South Africa is still November in UTC: it belongs to December.
  assert.equal(financeSummary(ROWS, { period: 'month', now: NOW }).received.salon, 79900);
  assert.equal(financeSummary(ROWS, { period: 'year', now: NOW }).received.total, 100900);
  assert.equal(financeSummary(ROWS, { period: 'all', now: NOW }).used.total, 60800 + 21550);
  const jan = periodRange('last', Date.parse('2027-01-10T10:00:00+02:00'));
  assert.equal(jan.label, 'Dec 2026');
});

test('the 6-month chart ends on this month', () => {
  const { months } = financeSummary(ROWS, { now: NOW });
  assert.deepEqual(months.map((m) => m.label), ['Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']);
  assert.deepEqual(months.at(-1), { label: 'Dec', received: 93900, used: 60800 });
  assert.deepEqual(months.at(-2), { label: 'Nov', received: 7000, used: 21550 });
});

test('money passing through adds up: paid = refunded + commission + sellers’ share', () => {
  const { flow } = financeSummary(ROWS, { now: NOW });
  assert.equal(flow.paid, 180000);
  assert.equal(flow.refunded, 30000);
  assert.equal(flow.commissionEarned, 21000);
  assert.equal(flow.sellersShare, 129000);
  assert.equal(flow.paid, flow.refunded + flow.commissionEarned + flow.commissionPending + flow.sellersShare);
  assert.equal(flow.paidOut, 40000);
  assert.equal(flow.held, 89000);
});

test('entries are newest first and the CSV carries the totals', () => {
  const s = financeSummary(ROWS, { now: NOW });
  assert.deepEqual(s.entries.map((e) => e.kind), ['commission', 'fees', 'cost', 'fees', 'salon', 'prize']);
  for (let i = 1; i < s.entries.length; i += 1) assert.ok(s.entries[i - 1].at >= s.entries[i].at);
  const csv = financeCsv(s).split('\n');
  assert.equal(csv[0], 'Date,What,Received (R),Used (R)');
  assert.match(csv[1], /^2026-12-04,"Commission · order from Kasi Kicks",140\.00,$/);
  assert.equal(csv.at(-2), ',"Total",939.00,608.00');
  assert.equal(csv.at(-1), ',"Profit",331.00,');
});

test('a cost needs a label, a kind, an amount and a date that is not in the future', () => {
  const today = new Date(NOW);
  assert.equal(checkCost({ label: 'Supabase', kind: 'hosting', cents: 46000, paidOn: '2026-12-03' }, today).ok, true);
  const bad = checkCost({ label: 'x', kind: 'rent', cents: 0, paidOn: '2026-12-06' }, today);
  assert.deepEqual(Object.keys(bad.errors).sort(), ['amount', 'kind', 'label', 'paidOn']);
  assert.equal(parsePercent('2,9%'), 290);
  assert.equal(parsePercent('21'), null);
  assert.equal(parsePercent('abc'), null);
});

test('demo: costs and fee rates are kept in this browser', async () => {
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
  const demo = createDemoFinance(store);
  assert.deepEqual((await demo.rows()).costs, []);
  await demo.addCost({ label: ' Domain ', kind: 'hosting', cents: 20000, paidOn: '2026-12-01' });
  await demo.setRates({ payfast: { bp: 300, fixed: 200 }, paystack: { bp: 0, fixed: 0 } });
  const rows = await demo.rows();
  assert.equal(rows.costs[0].label, 'Domain');
  assert.equal(rows.rates.payfast.bp, 300);
  await demo.deleteCost(rows.costs[0].id);
  assert.deepEqual((await demo.rows()).costs, []);
});

test('the spreadsheet has Summary, Entries and Months, with real numbers, dates and formulas', async () => {
  const { financeSheets } = await import('../src/market/finance.js');
  const { buildXlsx, columnName, excelDay } = await import('../src/market/xlsx.js');
  assert.equal(columnName(0), 'A');
  assert.equal(columnName(27), 'AB');
  assert.equal(excelDay(2026, 11, 4), 46360);
  const s = financeSummary(ROWS, { now: NOW });
  const sheets = financeSheets(s, { made: NOW });
  assert.deepEqual(sheets.map((x) => x.name), ['Summary', 'Entries', 'Months']);
  const [summary, entries, months] = sheets;
  assert.equal(summary.rows[0][0].v, 'Pluger finance');
  assert.match(summary.rows[1][0].v, /^Dec 2026 · made on 5 Dec 2026$/);
  assert.deepEqual(summary.rows[7][1], { v: 939, s: 'moneyBold', f: 'SUM(Entries!E2:E7)' });
  assert.equal(summary.rows[12][0], 'Runner rewards');
  assert.deepEqual(summary.rows[14][1], { v: 608, s: 'moneyBold', f: 'SUM(Entries!F2:F7)' });
  assert.deepEqual(summary.rows[16][1], { v: 331, s: 'moneyBold', f: 'B8-B15' });
  assert.equal(summary.rows[24][1].v, 890);
  // Entries: a header, 6 entries, a total row; a filter over the entries.
  assert.equal(entries.rows.length, 8);
  assert.deepEqual(entries.rows[1].slice(0, 3), [{ v: 46360, s: 'date' }, 'Commission · order from Kasi Kicks', 'Commission on products']);
  assert.deepEqual(entries.rows[1][4], { v: 140, s: 'money' });
  assert.equal(entries.rows[1][5], null);
  assert.deepEqual(entries.filter, { row: 1, last: 7 });
  assert.equal(entries.rows[7][4].f, 'SUM(E2:E7)');
  assert.equal(months.rows.length, 8);
  assert.deepEqual(months.rows[6].slice(0, 3), ['Dec', { v: 939, s: 'money' }, { v: 608, s: 'money' }]);

  const bytes = buildXlsx(sheets);
  assert.equal(String.fromCharCode(...bytes.slice(0, 2)), 'PK');
  const text = new TextDecoder().decode(bytes);
  for (const part of ['[Content_Types].xml', 'xl/workbook.xml', 'xl/styles.xml', 'xl/worksheets/sheet3.xml']) assert.ok(text.includes(part), part);
  assert.ok(text.includes('<sheet name="Entries" sheetId="2" r:id="rId2"/>'));
  assert.ok(text.includes('<f>SUM(Entries!E2:E7)</f>'));
  assert.ok(text.includes('Sellers’ share'));
  // An empty period still makes a valid file.
  const empty = financeSheets(financeSummary({ rates: ROWS.rates }, { now: NOW }), { made: NOW });
  assert.equal(empty[1].filter, null);
  assert.ok(buildXlsx(empty).length > 1000);
});
