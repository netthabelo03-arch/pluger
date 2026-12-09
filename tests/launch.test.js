// Sprint 5: order problems, legal pages, POPIA tools, the launch checklist
// and the security policy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { problemOptions, checkProblem, PROBLEM_REASONS } from '../src/market/problems.js';
import { createDemoOrders } from '../src/market/orders-api.js';
import { walletTotals } from '../src/market/orders.js';
import { COMPANY, LEGAL_PAGES, LEGAL_VERSION, missingCompanyDetails } from '../src/legal/content.js';
import { launchChecks, CRON_JOBS } from '../src/launch.js';
import { cspContent, inlineScriptHashes } from '../tools/stamp.mjs';
import { parseRoute, resolveRoute, hashFor } from '../src/router.js';
import { createDemoBackend } from '../src/auth/demo.js';

const DAY = 86400000;
const now = Date.parse('2026-12-10T12:00:00Z');
const ago = (days) => new Date(now - days * DAY).toISOString();

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const delivery = { name: 'Lerato M', phone: '+27821234567', street: '12 Vilakazi St', suburb: 'Orlando West', city: 'Soweto', postal_code: '1804', province: 'Gauteng' };

test('"not arrived" opens 5 days after paying or sending, not before', () => {
  assert.deepEqual(problemOptions({ status: 'paid' }, ago(2), now).reasons, []);
  assert.match(problemOptions({ status: 'paid' }, ago(2), now).why, /5 days/);
  assert.deepEqual(problemOptions({ status: 'paid' }, ago(5), now).reasons, ['not_arrived']);
  assert.equal(problemOptions({ status: 'shipped', shipped_at: ago(1) }, ago(3), now).reasons.includes('not_arrived'), false);
  assert.equal(problemOptions({ status: 'shipped', shipped_at: ago(6) }, ago(8), now).reasons.includes('not_arrived'), true);
});

test('changed my mind only within 7 days of delivery; other problems within 14', () => {
  const at = (days) => problemOptions({ status: 'delivered', delivered_at: ago(days) }, ago(days + 5), now).reasons;
  assert.ok(at(3).includes('changed_mind'));
  assert.ok(!at(8).includes('changed_mind'));
  assert.ok(at(8).includes('damaged'));
  assert.deepEqual(at(15), []);
  assert.match(problemOptions({ status: 'delivered', delivered_at: ago(15) }, ago(20), now).why, /Consumer Protection Act/);
});

test('one open problem per order, and no reports on refunded or cancelled orders', () => {
  const open = { status: 'shipped', shipped_at: ago(1), problems: [{ status: 'open' }] };
  assert.deepEqual(problemOptions(open, ago(2), now).reasons, []);
  assert.deepEqual(problemOptions({ status: 'refunded' }, ago(2), now).reasons, []);
  assert.deepEqual(problemOptions({ status: 'cancelled' }, null, now).reasons, []);
  const twice = { status: 'delivered', delivered_at: ago(1), problems: [{ status: 'rejected' }, { status: 'withdrawn' }] };
  assert.deepEqual(problemOptions(twice, ago(3), now).reasons, []);
});

test('a report needs a reason that is allowed now and a few words', () => {
  assert.equal(checkProblem({ reason: 'damaged', details: 'Sole came off' }, ['damaged']).ok, true);
  assert.match(checkProblem({ reason: 'changed_mind', details: 'Too small for me' }, ['damaged']).errors.reason, /Choose/);
  assert.match(checkProblem({ reason: 'damaged', details: 'bad' }, ['damaged']).errors.details, /10 characters/);
  assert.equal(PROBLEM_REASONS.length, 6);
});

test('a reported problem holds the seller’s money; closing it releases it', async () => {
  const api = createDemoOrders(memory());
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }], delivery, 'test');
  await api.payTest(id);
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  await api.ship(part.id, { courier: 'Pargo', tracking: 'PG12345678' });
  await assert.rejects(api.reportProblem(part.id, 'damaged', 'The box was crushed and the shoe is torn', 'stranger'), { code: '42501' });
  await api.reportProblem(part.id, 'damaged', 'The box was crushed and the shoe is torn', 'buyer');
  await assert.rejects(api.reportProblem(part.id, 'wrong_item', 'Also the wrong size', 'buyer'), { message: /Choose what went wrong/ }, 'only one open at a time');
  await api.confirmDelivery(part.id);
  let w = await api.wallet('shop-kasi');
  assert.equal(walletTotals(w.ledger, true).pending, part.seller_earns_cents, 'delivered, but held while the problem is open');

  const [problem] = (await api.adminProblems());
  await api.replyProblem(problem.id, 'Sorry! I will send a new pair today.');
  await assert.rejects(api.decideProblem(problem.id, 'reject', ''), { message: /Say why/ });
  await api.decideProblem(problem.id, 'reject', 'Seller sent a replacement');
  w = await api.wallet('shop-kasi');
  assert.equal(walletTotals(w.ledger, true).pending, 0);
  assert.equal(walletTotals(w.ledger, true).available, part.seller_earns_cents, 'released once closed');
  const after = (await api.getOrder(id, 'buyer')).parts[0].problems[0];
  assert.equal(after.status, 'rejected');
  assert.equal(after.seller_reply, 'Sorry! I will send a new pair today.');
});

test('refunding a problem cancels the seller’s earnings and restocks', async () => {
  const store = memory();
  const api = createDemoOrders(store);
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }], delivery, 'test');
  await api.payTest(id);
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  await api.ship(part.id, { courier: 'Pargo', tracking: 'PG12345678' });
  await api.reportProblem(part.id, 'wrong_item', 'I got a size 6 instead of 8', 'buyer');
  const [problem] = await api.adminProblems();
  await api.decideProblem(problem.id, 'refund', 'Wrong size sent');
  const order = await api.getOrder(id, 'buyer');
  assert.equal(order.parts[0].status, 'refunded');
  assert.equal(order.parts[0].problems[0].status, 'refunded');
  const w = await api.wallet('shop-kasi');
  const t = walletTotals(w.ledger, true);
  assert.equal(t.pending + t.available, 0);
});

test('the buyer can close their own report', async () => {
  const api = createDemoOrders(memory());
  const id = await api.placeOrder('buyer', [{ productId: 'p-runner', qty: 1 }], delivery, 'test');
  await api.payTest(id);
  const [part] = (await api.getOrder(id, 'buyer')).parts;
  await api.ship(part.id, { courier: 'Pargo', tracking: 'PG12345678' });
  await api.reportProblem(part.id, 'missing_items', 'Only one sock in the box', 'buyer');
  const [problem] = await api.adminProblems();
  await assert.rejects(api.withdrawProblem(problem.id, 'stranger'));
  await api.withdrawProblem(problem.id, 'buyer');
  assert.equal((await api.adminProblems())[0].status, 'withdrawn');
});

test('legal pages carry the version and the laws they rely on', () => {
  const text = (key) => JSON.stringify(LEGAL_PAGES[key](COMPANY));
  for (const key of ['terms', 'seller-terms', 'returns', 'privacy']) assert.match(text(key), new RegExp(LEGAL_VERSION));
  assert.match(text('returns'), /section 44/);
  assert.match(text('returns'), /30 days/);
  assert.match(text('privacy'), /Information Regulator/);
  assert.match(text('privacy'), /POPIAComplaints@inforegulator\.org\.za/);
  assert.match(text('terms'), /10111/);
  assert.match(text('seller-terms'), /14%/);
  // Terms that limit Pluger's risk are marked, so the page can point them out (CPA section 49).
  for (const key of ['terms', 'seller-terms']) {
    const marked = LEGAL_PAGES[key](COMPANY).sections.filter((s) => s.important);
    assert.equal(marked.length, 1, key);
    assert.match(JSON.stringify(marked), /gross negligence/);
  }
  assert.match(text('terms'), /Respect for faith and belief/);
  assert.match(text('terms'), /because of their religion/);
  assert.match(text('seller-terms'), /not Pluger’s employee/);
  assert.match(text('privacy'), /does not ask for or record your religion/);
});

test('missing company details are listed until filled in', () => {
  assert.ok(missingCompanyDetails().includes('Company name'));
  const filled = { name: 'Pluger (Pty) Ltd', registration: '2026/123456/07', address: '1 Main Rd, Soweto, 1804', email: 'help@pluger.co.za', phone: '010 000 0000', informationOfficer: 'T. Nethabelo' };
  assert.deepEqual(missingCompanyDetails(filled), []);
});

test('the launch checklist reads the live status', () => {
  const ready = launchChecks({ status: { test_payments: false, payfast_on: true, paystack_on: false, payout_key: true, rls_off_tables: [], cron_jobs: CRON_JOBS, approved_shops: 3, overdue_problems: 0 }, missing: [], reviewed: true });
  assert.ok(ready.every((c) => c.ok), ready.filter((c) => !c.ok).map((c) => c.id).join());
  const fresh = launchChecks({ status: { test_payments: true, rls_off_tables: ['secrets'], cron_jobs: ['pluger-auto-confirm'] }, missing: ['Company name'] });
  const todo = Object.fromEntries(fresh.map((c) => [c.id, c]));
  assert.equal(todo.test.ok, false);
  assert.match(todo.rls.todo, /secrets/);
  assert.match(todo.jobs.todo, /pluger-cancel-unpaid/);
  assert.match(todo.company.todo, /Company name/);
});

test('the security policy allows each inline script by its hash and nothing inline otherwise', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const csp = cspContent(html);
  assert.equal(inlineScriptHashes(html).length, 8, 'the run handover, theme, font loader, import map, the list of each screen’s files (data, not code), reload guard, the too-old-browser notice, start');
  for (const hash of inlineScriptHashes(html)) assert.ok(csp.includes(hash));
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
  assert.match(csp, /object-src 'none'/);
  assert.match(html, /<meta http-equiv="Content-Security-Policy" content="default-src 'self'/);
});

test('new pages have addresses; the launch page needs an account', () => {
  for (const screen of ['seller-terms', 'returns']) assert.equal(parseRoute(`#/${screen}`).screen, screen);
  assert.deepEqual(parseRoute('#/admin/launch'), { screen: 'admin-launch' });
  assert.equal(hashFor({ screen: 'admin-launch' }), '#/admin/launch');
  assert.equal(resolveRoute({ screen: 'admin-launch' }, false).screen, 'signin');
  assert.equal(resolveRoute({ screen: 'returns' }, false).screen, 'returns');
});

test('demo accounts: download my information, then delete the account', async () => {
  const auth = createDemoBackend(memory());
  await auth.signUp({ email: 'lerato@example.com', password: 'Strong-pass-1' });
  await auth.acceptTerms('seller');
  const info = await auth.myInformation();
  assert.equal(info.account.email, 'lerato@example.com');
  assert.deepEqual(info.terms_accepted.map((t) => t.doc), ['terms', 'privacy', 'seller']);
  await auth.deleteMyAccount();
  assert.equal(await auth.currentSession(), null);
  await assert.rejects(auth.signIn({ email: 'lerato@example.com', password: 'Strong-pass-1' }));
});

test('the Sprint 5 database script holds money, checks windows and closes sign-ins', () => {
  const sql = readFileSync(new URL('../supabase/006_launch.sql', import.meta.url), 'utf8');
  assert.match(sql, /set released = false where shop_order_id = shop_order/);
  assert.match(sql, /interval '7 days' then allowed := array_append\(allowed, 'changed_mind'\)/);
  assert.match(sql, /banned_until = 'infinity'/);
  assert.match(sql, /grant execute on function public\.launch_status\(\) to authenticated/);
  assert.doesNotMatch(sql, /grant (insert|update|delete)[^;]*order_problems/i, 'problems change only through functions');
});

test('demo shops don’t count as pilot shops and must be taken off before launch', () => {
  const checks = Object.fromEntries(launchChecks({ status: { approved_shops: 5, demo_shops: 4 }, missing: [] }).map((c) => [c.id, c]));
  assert.equal(checks.shops.ok, false);
  assert.match(checks.shops.todo, /1 real shops approved so far \(plus 4 demo\)/);
  assert.equal(checks.demo.ok, false);
  assert.match(checks.demo.todo, /Go live above hides them/);
});

test('demo company details are flagged, and demo sellers are clearly marked', () => {
  assert.ok(missingCompanyDetails({ name: 'Pluger (Pty) Ltd (demo)', registration: '2026/1/07', address: 'x', email: 'a@b.co', phone: '1', informationOfficer: 'y' }).includes('Company name'));
  const sql = readFileSync(new URL('../supabase/demo/demo-sellers.sql', import.meta.url), 'utf8');
  assert.equal((sql.match(/insert into public\.shops/g) ?? []).length, 4);
  for (const m of sql.matchAll(/insert into public\.shops \([^)]*\) values \([^,]*, [^,]*, '([^']*)', '([^']*)'/g)) {
    assert.match(m[1], /\(demo\)$/);
    assert.match(m[2], /^Demo shop for trying Pluger, not a real seller\./);
  }
  assert.match(sql, /banned_until\)\nvalues .*'infinity'\)/);
});

test('D-005: report_problem adds single reasons with array_append', async () => {
  const { readFileSync } = await import('node:fs');
  for (const file of ['006_launch.sql', '015_fix_report_problem.sql']) {
    const sql = readFileSync(new URL(`../supabase/${file}`, import.meta.url), 'utf8');
    assert.doesNotMatch(sql, /allowed := allowed \|\| '/, `${file} still appends a bare string`);
  }
});

test('orders count as delivered 3 days after sending; a slow parcel can still be reported', async () => {
  const { AUTO_CONFIRM_DAYS, autoConfirmAt } = await import('../src/market/orders.js');
  const { problemOptions } = await import('../src/market/problems.js');
  const { readFileSync } = await import('node:fs');
  assert.equal(AUTO_CONFIRM_DAYS, 3);
  assert.equal(autoConfirmAt('2026-12-02T10:00:00.000Z'), '2026-12-05T10:00:00.000Z');
  const now = Date.parse('2026-12-10T10:00:00Z');
  const ago = (d) => new Date(now - d * 86400000).toISOString();
  assert.ok(problemOptions({ status: 'delivered', delivered_at: ago(2), auto_confirmed: true }, ago(8), now).reasons.includes('not_arrived'));
  assert.ok(!problemOptions({ status: 'delivered', delivered_at: ago(2), auto_confirmed: false }, ago(8), now).reasons.includes('not_arrived'), 'the buyer said they got it');
  assert.ok(!problemOptions({ status: 'delivered', delivered_at: ago(15), auto_confirmed: true }, ago(20), now).reasons.includes('not_arrived'));
  const sql = readFileSync(new URL('../supabase/017_three_day_confirm.sql', import.meta.url), 'utf8');
  assert.match(sql, /shipped_at < now\(\) - interval '3 days'/);
  assert.match(sql, /cron\.schedule\('pluger-auto-confirm', '15 \* \* \* \*'/);
  assert.match(sql, /so\.auto_confirmed and now\(\) - so\.delivered_at <= interval '14 days' then allowed := array_append\(allowed, 'not_arrived'\)/);
});

test('a browser too old to run Pluger is told so, instead of being left blank', () => {
  // Without this the import map is ignored, every import fails and the page stays empty.
  for (const page of ['../index.html', '../run/index.html']) {
    const html = readFileSync(new URL(page, import.meta.url), 'utf8');
    assert.ok(html.includes('This browser is too old for Pluger'), `${page}: says what is wrong`);
    assert.ok(html.includes('Software Update'), `${page}: says how to fix it on an iPhone`);
    assert.ok(html.includes('Play Store'), `${page}: and on Android`);
    assert.match(html, /iOS 16\.4, Safari 16\.4, Chrome 111, Edge 111 or Firefox 121/, `${page}: names what is needed`);
    // It must come before the app is asked for, or the page is blank by then.
    assert.ok(html.indexOf('too old for Pluger') < html.indexOf("import '"), `${page}: before the app loads`);
    // And it must be written in JavaScript old browsers can read, or it cannot run either.
    const from = html.indexOf('var able = false;');
    const body = html.slice(from, html.indexOf('</script>', from));
    for (const modern of ['=>', '`', 'const ', 'let ', '?.', '??']) {
      assert.ok(!body.includes(modern), `${page}: the notice itself avoids ${modern}`);
    }
    // Pluger's security policy has no 'unsafe-inline' for styles, so a style attribute is
    // thrown away and the notice would come out unstyled. Styles are set the way el() does.
    assert.ok(!body.includes('style="'), `${page}: the notice sets no style attributes`);
    assert.ok(body.includes('.style.cssText'), `${page}: it styles through the CSSOM instead`);
    const policy = html.match(/style-src[^;]*/)[0];
    assert.ok(!policy.includes("'unsafe-inline'"), `${page}: and that is still why`);
  }
});

