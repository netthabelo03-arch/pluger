import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_LEVELS, monthStart, monthName, runCounts, countedMetres, levelFor, rewardCents, checkLevels, rewardText, progressText, createDemoRewards } from '../src/community/rewards.js';
import { checkShoe, shoeTotals, wear, wearText, shoeLink, wornPair, runExtrasOpen, createDemoShoes, canWriteTag, tagState, startedWithTag } from '../src/community/shoes.js';
import { financeSummary } from '../src/market/finance.js';
import { parseRoute, resolveRoute } from '../src/router.js';

const at = (text) => new Date(`${text}+02:00`);
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const path = Array.from({ length: 12 }, (_, i) => [i, i]);
const run = (day, km, minutes, extra = {}) => ({ tagged: true, source: 'gps', started_at: at(`${day}T06:00:00`).toISOString(), distance_m: km * 1000, duration_s: minutes * 60, path, created_at: at(`${day}T09:00:00`).toISOString(), ...extra });

test('months follow South African time', () => {
  const now = at('2026-12-06T10:00:00');
  assert.equal(monthStart(now).toISOString(), at('2026-12-01T00:00:00').toISOString());
  assert.equal(monthStart(now, 1).toISOString(), at('2026-11-01T00:00:00').toISOString());
  assert.equal(monthStart(at('2026-12-01T00:30:00')).toISOString(), at('2026-12-01T00:00:00').toISOString());
  assert.equal(monthName(monthStart(now, 1)), 'November');
});

test('only real runs count: started with the shoe’s tag, GPS, 1 km or more, a human pace, saved within a day', () => {
  assert.equal(runCounts(run('2026-11-03', 5, 30)), true);
  assert.equal(runCounts(run('2026-11-03', 5, 30, { tagged: false })), false, 'no tag tap: kilometres on the pair, but no reward');
  assert.equal(runCounts({ ...run('2026-11-03', 5, 30), tagged: undefined }), false);
  assert.equal(runCounts(run('2026-11-03', 5, 30, { source: 'manual' })), false);
  assert.equal(runCounts(run('2026-11-03', 0.8, 5)), false, 'under 1 km');
  assert.equal(runCounts(run('2026-11-03', 20, 20)), false, '1:00 per km is a car');
  assert.equal(runCounts(run('2026-11-03', 2, 40)), false, '20:00 per km is not a run');
  assert.equal(runCounts(run('2026-11-03', 5, 45)), true, 'exactly 9:00 per km still counts');
  assert.equal(runCounts(run('2026-11-03', 5, 50)), false, '10:00 per km is a walk: no reward');
  assert.equal(runCounts(run('2026-11-03', 5, 70)), false, '14:00 per km used to count, now it does not');
  assert.equal(runCounts(run('2026-11-03', 5, 30, { path: [[0, 0], [1, 1]] })), false, 'no GPS trail');
  assert.equal(runCounts(run('2026-11-03', 5, 30, { created_at: at('2026-11-06T09:00:00').toISOString() })), false, 'saved days later');
});

test('counted kilometres: one month only, at most 42.2 km a day', () => {
  const runs = [run('2026-11-03', 10, 60), run('2026-11-03', 40, 240), run('2026-11-20', 8, 48), run('2026-10-31', 9, 54), run('2026-12-01', 6, 36), run('2026-11-21', 3, 3)];
  assert.equal(countedMetres(runs, monthStart(at('2026-12-06T10:00:00'), 1)), 42200 + 8000);
  assert.equal(countedMetres(runs, monthStart(at('2026-12-06T10:00:00'))), 6000);
});

test('levels: small percentages, the next one to aim for', () => {
  assert.deepEqual(DEFAULT_LEVELS, [{ km: 20, pct: 2 }, { km: 50, pct: 3 }, { km: 100, pct: 5 }]);
  assert.deepEqual(levelFor(19999), { pct: 0, next: { km: 20, pct: 2 } });
  assert.deepEqual(levelFor(20000), { pct: 2, next: { km: 50, pct: 3 } });
  assert.deepEqual(levelFor(64000), { pct: 3, next: { km: 100, pct: 5 } });
  assert.deepEqual(levelFor(250000), { pct: 5, next: null });
  assert.equal(checkLevels([{ km: '20', pct: '2' }, { km: '', pct: '' }]).ok, true);
  assert.match(checkLevels([{ km: 20, pct: 11 }]).error, /1 to 10/);
  assert.match(checkLevels([{ km: 50, pct: 3 }, { km: 20, pct: 5 }]).error, /more kilometres/);
  assert.match(checkLevels([{ km: 20, pct: 3 }, { km: 50, pct: 3 }]).error, /bigger percentage/);
  assert.match(checkLevels([]).error, /between 1 and 5/);
});

test('Pluger pays the reward: never more than its commission, and the seller earns the same', () => {
  assert.equal(rewardCents(89900, 12586, 3), 2697);
  assert.equal(rewardCents(89900, 12586, 5), 4495);
  assert.equal(rewardCents(10000, 300, 10), 300, 'capped at the commission');
  assert.equal(rewardCents(120, 17, 10, 120), 12);
  assert.equal(rewardCents(100, 14, 10, 100), 0, 'an order never drops below R1');
});

test('what the runner is told', () => {
  const now = at('2026-12-06T10:00:00');
  const base = { levels: DEFAULT_LEVELS, last_metres: 34000, this_metres: 12300, pct: 2, used: false };
  assert.equal(rewardText(base, now), 'You ran 34 km in November: 2% off one product order this month.');
  assert.equal(rewardText({ ...base, used: true }, now), 'You used your 2% runner reward this month. Keep running for next month’s.');
  assert.equal(rewardText({ ...base, pct: 0, last_metres: 4000 }, now), 'Run 20 km in a month, starting each run with a tap on your shoe’s tag, and get 2% off one product order the month after.');
  assert.equal(progressText(base), '12.3 km this month. 7.7 km more for 2% off next month.');
  assert.equal(progressText({ ...base, this_metres: 61000 }), '61 km this month. 39 km more for 5% off next month (you already have 3%).');
  assert.equal(progressText({ ...base, this_metres: 130000 }), '130 km this month: the top reward (5%) is yours next month.');
});

test('demo: off until an admin switches it on; one reward a month', async () => {
  let now = at('2026-12-06T10:00:00');
  const runs = [run('2026-11-03', 12, 70), run('2026-11-10', 12, 70), run('2026-12-02', 5, 30)];
  const api = createDemoRewards(memory(), { clock: () => now, runsOf: async () => runs });
  assert.deepEqual(await api.mine('u1'), { on: false, levels: DEFAULT_LEVELS, last_metres: 24000, this_metres: 5000, pct: 0, used: false });
  await assert.rejects(api.setOn(true), { message: 'Admins only' });
  await assert.rejects(api.setLevels([{ km: 10, pct: 1 }]), { message: 'Admins only' });
  await api.setOn(true, { admin: true });
  assert.equal((await api.mine('u1')).pct, 2);
  await api.markUsed('u1', 'order-1');
  assert.equal((await api.mine('u1')).used, true);
  assert.equal((await api.mine('u2')).used, false);
  await api.setLevels([{ km: 10, pct: 1 }, { km: 24, pct: 4 }], { admin: true });
  assert.equal((await api.mine('u1')).pct, 4);
  now = at('2027-01-03T10:00:00');
  const january = await api.mine('u1');
  assert.deepEqual([january.last_metres, january.pct, january.used], [5000, 0, false], 'a new month: December’s 5 km earns nothing');
});

test('my shoes: kilometres per pair, wear, the pair being worn, the tag link', async () => {
  assert.equal(checkShoe({ name: ' Blue  Pegasus ' }).value.name, 'Blue Pegasus');
  assert.ok(checkShoe({ name: 'x' }).errors.name);
  assert.ok(checkShoe({ name: 'Pegasus', retireKm: 50 }).errors.retireKm);
  const store = memory(); const api = createDemoShoes(store);
  const a = await api.add('u1', checkShoe({ name: 'Blue Pegasus' }).value);
  const b = await api.add('u1', checkShoe({ name: 'Old Gels', retireKm: 500 }).value);
  const totals = shoeTotals(await api.list('u1'), [{ shoe_id: a, distance_m: 10000 }, { shoe_id: a, distance_m: 5500 }, { shoe_id: b, distance_m: 480000 }, { shoe_id: null, distance_m: 9000 }]);
  const blue = totals.find((s) => s.id === a); const old = totals.find((s) => s.id === b);
  assert.deepEqual([blue.metres, blue.runs], [15500, 2]);
  assert.equal(wearText(blue), '585 km left of 600.');
  assert.equal(wear(old).state, 'soon');
  assert.equal(wearText(old), 'About 20 km left before a new pair.');
  assert.equal(wearText({ ...old, metres: 510000 }), 'Past 500 km: time for a new pair.');
  await api.retire('u1', b, true);
  assert.equal(shoeTotals(await api.list('u1'), []).at(-1).id, b, 'retired pairs go last');
  assert.equal((await api.list('u2')).length, 0, 'each runner sees only their own pairs');
  // The pair being worn is kept with the account: the one put on most recently.
  const api2 = createDemoShoes(memory());
  const x = await api2.add('u1', checkShoe({ name: 'Pair X' }).value); const y = await api2.add('u1', checkShoe({ name: 'Pair Y' }).value);
  assert.equal(wornPair(await api2.list('u1')), null);
  await api2.wear('u1', x); assert.equal(wornPair(await api2.list('u1')).id, x);
  await api2.wear('u1', y); assert.equal(wornPair(await api2.list('u1')).id, y, 'only one pair is on at a time');
  await api2.retire('u1', y, true); assert.equal(wornPair(await api2.list('u1')), null, 'a retired pair comes off');
  await api2.wear('u1', x); await api2.wear('u1', null); assert.equal(wornPair(await api2.list('u1')), null);
  assert.equal(shoeLink({ id: 'abc', tag_code: '0123456789abcdef' }, { origin: 'https://x.co', pathname: '/pluger/run/' }), 'https://x.co/pluger/run/#/run/shoe/abc/0123456789abcdef', 'a tag made in the Run app opens the Run app');
  assert.equal(canWriteTag({}), false);
  assert.equal(canWriteTag({ NDEFReader: class {} }), true);
});

test('routes: my shoes and a shoe tag need an account', () => {
  assert.deepEqual(parseRoute('#/run/shoes'), { screen: 'run-shoes' });
  assert.deepEqual(parseRoute('#/run/shoe/0f8fad5b-d9cb-469f-a165-70867728950e'), { screen: 'run-shoe', id: '0f8fad5b-d9cb-469f-a165-70867728950e' });
  assert.deepEqual(parseRoute('#/run/shoe/0f8fad5b-d9cb-469f-a165-70867728950e/0123456789abcdef'), { screen: 'run-shoe', id: '0f8fad5b-d9cb-469f-a165-70867728950e', code: '0123456789abcdef' });
  assert.equal(parseRoute('#/run/shoe/0f8fad5b-d9cb-469f-a165-70867728950e/not a code').screen, 'home');
  assert.equal(resolveRoute({ screen: 'run-shoes' }, false).screen, 'signin');
  assert.equal(resolveRoute({ screen: 'run-shoe', id: 'x' }, false).screen, 'signin');
});

test('finance counts runner rewards as money Pluger used', () => {
  const now = at('2026-12-06T10:00:00').getTime();
  const rows = { parts: [], plans: [], orders: [], rounds: [], costs: [], payouts: [], rates: {}, rewards: [{ cents: 2697, pct: 3, paid_at: at('2026-12-04T12:00:00').toISOString(), method: 'payfast' }, { cents: 500, pct: 2, paid_at: at('2026-12-05T12:00:00').toISOString(), method: 'test' }] };
  const s = financeSummary(rows, { now });
  assert.deepEqual([s.used.rewards, s.used.rewardCount, s.used.total, s.profit], [2697, 1, 2697, -2697]);
  assert.equal(financeSummary(rows, { now, includeTest: true }).used.rewards, 3197);
});

test('the database applies the same rules (054)', () => {
  const sql = readFileSync(new URL('../supabase/054_runner_rewards.sql', import.meta.url), 'utf8');
  assert.match(sql, /rewards_on boolean not null default false/);
  assert.match(sql, /'\[\{"km":20,"pct":2\},\{"km":50,"pct":3\},\{"km":100,"pct":5\}\]'::jsonb/);
  assert.match(sql, /pct < 1 or pct > 10/);
  assert.match(sql, /least\(sum\(r\.distance_m\), 42200\)/);
  assert.match(sql, /between 150 and 900/);
  // Sprint 29: tightened to running pace, the same as the scoreboard.
  const tight = readFileSync(new URL('../supabase/060_rewards_running_pace.sql', import.meta.url), 'utf8');
  assert.match(tight, /r\.tagged/);
  assert.match(tight, /between 150 and 540/);
  assert.doesNotMatch(tight, /and 900/);
  assert.match(sql, /r\.distance_m >= 1000/);
  assert.match(sql, /off := least\(round\(items \* pct \/ 100\.0\)::integer, commission, ord\.total_cents - 100\);/);
  assert.match(sql, /if ord\.status <> 'awaiting_payment' or ord\.reward_cents > 0 then return 0; end if;/);
  assert.doesNotMatch(sql, /seller_earns_cents\s*=/, 'the seller earns the same');
  assert.doesNotMatch(sql, /update public\.app_settings set [^;]*(?<!where id);/);
});

test('my shoes and rewards show in the Pluger Run app only, never in the shop', () => {
  const shop = { documentElement: { dataset: {} } }; const run = { documentElement: { dataset: { app: 'run' } } };
  assert.equal(runExtrasOpen(shop), false);
  assert.equal(runExtrasOpen(run), true);
  assert.equal(runExtrasOpen(undefined), false);
  const read = (f) => readFileSync(new URL(`../src/screens/${f}.js`, import.meta.url), 'utf8');
  assert.match(read('shoes'), /export async function renderShoes\(\{ session, navigate \}\) \{\n  if \(!runExtrasOpen\(\)\) \{ navigate\('#\/run'\); return \[\]; \}/);
  assert.match(read('shoes'), /export async function renderShoeTag\(\{ session, navigate, route \}\) \{\n  if \(!runExtrasOpen\(\)\) \{ navigate\('#\/run'\); return \[\]; \}/);
  assert.match(read('shoes'), /if \(!userId \|\| !runExtrasOpen\(\)\) return \[\];/);
  assert.doesNotMatch(read('run'), /#\/run\/shoes/, 'the Run home no longer links to My shoes: it is a tab of the Pluger Run app');
  assert.doesNotMatch(read('admin'), /adminRewards/, 'the shop’s admin page has no rewards button');
  assert.match(readFileSync(new URL('../supabase/055_shoe_worn.sql', import.meta.url), 'utf8'), /grant update \(worn_at\) on public\.shoes to authenticated;/);
});

test('a pair needs a tracker to earn rewards: make the tag, tap it once to confirm, tap before each run', async () => {
  const api = createDemoShoes(memory());
  const id = await api.add('u1', checkShoe({ name: 'Blue Pegasus' }).value);
  const pair = async () => (await api.list('u1')).find((s) => s.id === id);
  assert.equal(tagState(await pair()), 'none');
  await api.wear('u1', id);
  assert.equal((await pair()).worn_by, 'hand');
  assert.equal(startedWithTag(await pair()), false, 'chosen by hand: no reward');
  const code = await api.makeTag('u1', id);
  assert.match(code, /^[0-9a-f]{16}$/);
  assert.equal(tagState(await pair()), 'made');
  assert.equal(await api.tapTag('u1', id, 'ffffffffffffffff'), false, 'a wrong code is not the tag');
  assert.equal(await api.tapTag('u2', id, code), false, 'someone else cannot tap it');
  assert.equal(tagState(await pair()), 'made');
  assert.equal(await api.tapTag('u1', id, code), true);
  const tapped = await pair();
  assert.deepEqual([tagState(tapped), tapped.worn_by], ['confirmed', 'tag']);
  const tapAt = new Date(tapped.worn_at).getTime();
  assert.equal(startedWithTag(tapped, new Date(tapAt + 10 * 60000)), true, 'started 10 minutes after the tap');
  assert.equal(startedWithTag(tapped, new Date(tapAt + 61 * 60000)), false, 'the tap is good for an hour');
  assert.equal(startedWithTag(tapped, new Date(tapAt - 10 * 60000)), false, 'tapping after the run started does not count');
  // Putting it on by hand afterwards loses the tag start; a new tag must be confirmed again.
  await api.wear('u1', id); assert.equal(startedWithTag(await pair()), false);
  const second = await api.makeTag('u1', id);
  assert.equal(tagState(await pair()), 'made');
  assert.equal(await api.tapTag('u1', id, code), false, 'the old tag no longer works');
  assert.equal(await api.tapTag('u1', id, second), true);
});

test('the database decides what a tag run is (056)', () => {
  const sql = readFileSync(new URL('../supabase/056_tag_rewards.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke update \(worn_at\) on public\.shoes from authenticated;/, 'the phone cannot say a pair was tapped');
  assert.match(sql, /s\.tagged_at is not null and s\.worn_by = 'tag'\s+and s\.worn_at between new\.started_at - interval '60 minutes' and new\.started_at \+ interval '5 minutes'/);
  assert.match(sql, /r\.source = 'gps' and r\.tagged/);
  assert.match(sql, /s\.tag_code is not null and s\.tag_code = code/);
  assert.match(sql, /set worn_at = now\(\), worn_by = 'hand'/);
  assert.doesNotMatch(sql, /grant (insert|update) \([^)]*tagged[^)]*\) on public\.runs/, 'runs.tagged is never set by the phone');
});
