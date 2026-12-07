// The Pluger Run scoreboard rules (src/community/board.js). The database repeats them in 059_scoreboard.sql.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { seasonFor, runCounts, whyNot, tally, ranked, shortName, boardKm, placeText, agoText, seasonLine, createDemoBoard, SLOWEST_PACE_S, MIN_RUN_M, weekStartOf, weekPace, weekLine } from '../src/community/board.js';

const run = (over = {}) => ({ source: 'gps', distance_m: 5000, duration_s: 1700, started_at: '2026-06-10T05:00:00Z', ...over });

test('season: a year in South African time, closed on 30 and 31 December', () => {
  const mid = seasonFor(new Date('2026-12-07T13:00:00Z'));
  assert.equal(mid.season, 2026);
  assert.equal(mid.final, false);
  assert.equal(mid.startsAt.toISOString(), '2025-12-29T22:00:00.000Z'); // 30 Dec 2025 00:00 SAST
  assert.equal(mid.endsAt.toISOString(), '2026-12-29T22:00:00.000Z'); // 30 Dec 2026 00:00 SAST
  assert.equal(mid.daysLeft, 23);
  assert.equal(seasonFor(new Date('2026-12-29T21:59:00Z')).final, false, '29 Dec 23:59 SAST is still open');
  const closed = seasonFor(new Date('2026-12-29T22:00:00Z'));
  assert.deepEqual([closed.season, closed.final, closed.daysLeft], [2026, true, 0], '30 Dec 00:00 SAST: the winner shows');
  assert.equal(seasonFor(new Date('2026-12-31T21:59:00Z')).final, true, '31 Dec 23:59 SAST');
  const next = seasonFor(new Date('2026-12-31T22:00:00Z'));
  assert.deepEqual([next.season, next.final], [2027, false], '1 Jan 00:00 SAST: the new season');
  assert.equal(next.startsAt.toISOString(), '2026-12-29T22:00:00.000Z', 'runs on 30 and 31 Dec count toward the new season');
});

test('only runs count: GPS, 1 km or more, running pace (not a walk)', () => {
  assert.equal(SLOWEST_PACE_S, 540);
  assert.equal(runCounts(run()), true); // 5:40 per km
  assert.equal(runCounts(run({ duration_s: 5 * 540 })), true, 'exactly 9:00 per km counts');
  assert.equal(runCounts(run({ duration_s: 5 * 541 })), false, 'slower than 9:00 per km is a walk');
  assert.equal(runCounts(run({ duration_s: 5 * 720 })), false, 'a 12:00 per km walk');
  assert.equal(runCounts(run({ duration_s: 5 * 140 })), false, 'faster than 2:30 per km is not a run on foot');
  assert.equal(runCounts(run({ source: 'manual' })), false);
  assert.equal(runCounts(run({ distance_m: 1999, duration_s: 680 })), false);
  assert.equal(runCounts(run({ path: [1, 2, 3] })), false, 'no real path');
  assert.equal(runCounts(run({ created_at: '2026-06-12T05:00:00Z' })), false, 'saved days later');
  assert.match(whyNot(run({ duration_s: 5 * 720 })), /walk/);
  assert.match(whyNot(run({ source: 'manual' })), /by hand/);
  assert.equal(whyNot(run()), '');
});

test('tally: this season only, at most 42.2 km a day', () => {
  const season = seasonFor(new Date('2026-12-07T13:00:00Z'));
  const t = tally([
    run({ started_at: '2026-06-10T05:00:00Z' }), run({ started_at: '2026-06-11T05:00:00Z', distance_m: 10000, duration_s: 3400 }),
    run({ started_at: '2025-06-10T05:00:00Z' }), // last season
    run({ started_at: '2026-06-12T05:00:00Z', duration_s: 5 * 720 }), // a walk
    run({ started_at: '2026-06-13T04:00:00Z', distance_m: 30000, duration_s: 30 * 340 }), run({ started_at: '2026-06-13T15:00:00Z', distance_m: 30000, duration_s: 30 * 340 }), // 60 km in a day
    run({ started_at: '2026-12-30T05:00:00Z' }), // after the season closed
  ], season);
  assert.equal(t.runs, 4);
  assert.equal(t.metres, 5000 + 10000 + 42200);
  assert.equal(t.last_run, '2026-06-13T15:00:00Z');
});

test('ranking: most kilometres first, then more runs, then the name', () => {
  const rows = ranked([{ name: 'B', metres: 100, runs: 1 }, { name: 'A', metres: 300, runs: 2 }, { name: 'C', metres: 100, runs: 3 }, { name: 'A2', metres: 100, runs: 1 }]);
  assert.deepEqual(rows.map((r) => [r.place, r.name]), [[1, 'A'], [2, 'C'], [3, 'A2'], [4, 'B']]);
});

test('words: short names, kilometres, places, how long ago', () => {
  assert.equal(shortName('thandi  Mokoena'), 'Thandi M.');
  assert.equal(shortName('Sipho van der Merwe'), 'Sipho M.');
  assert.equal(shortName('Zanele'), 'Zanele');
  assert.equal(shortName('  '), 'A runner');
  assert.equal(boardKm(412649), '412.6 km');
  assert.equal(boardKm(0), '0.0 km');
  assert.deepEqual([1, 2, 3, 4, 11, 12, 13, 21, 22, 103, 111].map(placeText), ['1st', '2nd', '3rd', '4th', '11th', '12th', '13th', '21st', '22nd', '103rd', '111th']);
  const now = new Date('2026-12-07T13:00:00Z');
  assert.equal(agoText('2026-12-07T04:00:00Z', now), 'today');
  assert.equal(agoText('2026-12-06T20:00:00Z', now), 'yesterday');
  assert.equal(agoText('2026-12-02T10:00:00Z', now), '5 days ago');
  assert.equal(agoText('2026-11-10T10:00:00Z', now), '3 weeks ago');
  assert.equal(agoText(null, now), '');
  assert.equal(seasonLine(seasonFor(now), now), '23 days left');
  assert.match(seasonLine(seasonFor(new Date('2026-12-30T08:00:00Z'))), /Season 2027 starts on 1 January/);
});

test('demo board: my real runs among sample runners; hiding takes me off the all-runners board only', async () => {
  const now = new Date('2026-12-07T13:00:00Z');
  let hidden = false;
  const myRuns = async () => [run({ started_at: '2026-12-05T05:00:00Z', distance_m: 12000, duration_s: 12 * 340 }), run({ started_at: '2026-12-06T05:00:00Z', duration_s: 5 * 720 })];
  const board = createDemoBoard({ myRuns, me: () => ({ id: 'u1', name: 'Thandi Mokoena' }), clock: () => now, hidden: () => hidden });
  const all = await board.runnerBoard();
  assert.equal(all.season, 2026);
  assert.equal(all.total, 9);
  const mine = all.rows.find((r) => r.me);
  assert.equal(mine.name, 'Thandi M.');
  assert.equal(mine.metres, 12000, 'the walk is not counted');
  assert.equal(all.me.place, mine.place);
  assert.ok(all.rows.every((r, i) => i === 0 || all.rows[i - 1].metres >= r.metres));
  assert.equal(all.rows.some((r) => 'user_id' in r), false, 'no ids on the all-runners board');
  const crew = await board.crewBoard('c1');
  assert.equal(crew.rows.length, 4);
  assert.equal(crew.rows.find((r) => r.me).name, 'Thandi Mokoena', 'full name inside the crew');
  const runs = await board.crewBoardRuns('c1', 'u1');
  assert.deepEqual(runs.map((r) => Object.keys(r).sort().join()), ['distance_m,duration_s,started_at'], 'only date, distance and time: never the path');
  hidden = true;
  const after = await board.runnerBoard();
  assert.deepEqual([after.total, after.hidden, after.me, after.rows.some((r) => r.me)], [8, true, null, false]);
  assert.equal((await board.crewBoard('c1')).rows.some((r) => r.me), true, 'still on the crew board');
});

test('the database uses the same rules', () => {
  const sql = readFileSync(new URL('../supabase/059_scoreboard.sql', import.meta.url), 'utf8');
  assert.match(sql, /between 150 and 540/);
  assert.match(sql, /r\.distance_m >= 1000/);
  assert.match(sql, /least\(sum\(b\.distance_m\), 42200\)/);
  assert.match(sql, /make_date\(y\.yr, 12, 30\)/);
  assert.match(sql, /revoke all on function public\.board_runs\(timestamptz, timestamptz\) from public, anon, authenticated/);
  assert.doesNotMatch(sql, /'path'/, 'the path is never handed out');
});

test('user name: the rules, and it shows on both boards in place of the name', async () => {
  const { checkUsername } = await import('../src/auth/validate.js');
  assert.deepEqual(checkUsername(''), { ok: true, value: null, error: null }, 'optional');
  assert.deepEqual(checkUsername('  @Thandi_Runs9 '), { ok: true, value: 'Thandi_Runs9', error: null });
  for (const bad of ['ab', 'a'.repeat(21), '9lives', '_thandi', 'thandi m', 'thandi-m', 'thandi.m', 'Admin', 'PLUGER', 'support']) assert.equal(checkUsername(bad).ok, false, bad);
  assert.equal(checkUsername('abc').ok, true);
  assert.equal(checkUsername('a'.repeat(20)).ok, true);

  const now = new Date('2026-12-07T13:00:00Z');
  const myRuns = async () => [run({ started_at: '2026-12-05T05:00:00Z' })];
  const board = createDemoBoard({ myRuns, me: () => ({ id: 'u1', name: 'Thandi Mokoena', username: 'FastThandi' }), clock: () => now });
  assert.equal((await board.runnerBoard()).rows.find((r) => r.me).name, 'FastThandi');
  assert.equal((await board.crewBoard('c1')).rows.find((r) => r.me).name, 'FastThandi');

  const sql = readFileSync(new URL('../supabase/059_scoreboard.sql', import.meta.url), 'utf8');
  assert.match(sql, /create unique index if not exists profiles_username_unique on public\.profiles \(lower\(username\)\)/, 'no two the same, whatever the capitals');
  assert.match(sql, /\^\[A-Za-z\]\[A-Za-z0-9_\]\{2,19\}\$/);
  assert.equal((sql.match(/coalesce\(p\.username,/g) ?? []).length, 2, 'both boards show the user name');
});

test('user name in the demo copy: a second person cannot take the same one, whatever the capitals', async () => {
  const { createDemoBackend } = await import('../src/auth/demo.js');
  const kept = new Map();
  const store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, String(v)), removeItem: (k) => kept.delete(k) };
  const demo = createDemoBackend(store);
  await demo.signUp({ email: "a@x.co", password: "Long-enough-1" });
  const first = (await demo.currentSession()).user.id;
  await demo.updateProfile(first, { username: 'FastThandi' });
  assert.equal(await demo.usernameFree('fastthandi'), true, 'my own name is free for me');
  await demo.signOut();
  await demo.signUp({ email: "b@x.co", password: "Long-enough-2" });
  const second = (await demo.currentSession()).user.id;
  assert.equal(await demo.usernameFree('FASTTHANDI'), false);
  assert.equal(await demo.usernameFree('SlowSipho'), true);
  await assert.rejects(() => demo.updateProfile(second, { username: 'fastTHANDI' }), (e) => String(e.code) === '23505');
  assert.equal((await demo.updateProfile(second, { username: 'SlowSipho' })).username, 'SlowSipho');
  assert.equal((await demo.updateProfile(second, { username: null })).username, null, 'it can be cleared');
});

test('a run shorter than 2 km never counts on the scoreboard', () => {
  assert.equal(MIN_RUN_M, 2000);
  assert.equal(runCounts(run({ distance_m: 2000, duration_s: 680 })), true, 'exactly 2 km counts');
  assert.equal(runCounts(run({ distance_m: 1999, duration_s: 680 })), false);
  assert.equal(runCounts(run({ distance_m: 1500, duration_s: 510 })), false, '1.5 km used to count, now it does not');
  assert.match(whyNot(run({ distance_m: 1500, duration_s: 510 })), /Shorter than 2 km/);
  const season = seasonFor(new Date('2026-12-07T13:00:00Z'));
  assert.equal(tally([run({ distance_m: 1900, duration_s: 600 }), run({ started_at: '2026-06-11T05:00:00Z', distance_m: 2100, duration_s: 700 })], season).metres, 2100);
  const sql = readFileSync(new URL('../supabase/061_board_week_pace.sql', import.meta.url), 'utf8');
  assert.match(sql, /r\.distance_m >= 2000/);
  assert.doesNotMatch(sql, /r\.distance_m >= 1000/);
});

test('this week: the pace over all counted runs since Monday', () => {
  // Monday 7 Dec 2026, 15:00 SAST
  const now = new Date('2026-12-07T13:00:00Z');
  assert.equal(weekStartOf(now).toISOString(), '2026-12-06T22:00:00.000Z', 'Monday 00:00 SAST');
  assert.equal(weekStartOf(new Date('2026-12-13T21:59:00Z')).toISOString(), '2026-12-06T22:00:00.000Z', 'Sunday 23:59 is the same week');
  assert.equal(weekStartOf(new Date('2026-12-13T22:00:00Z')).toISOString(), '2026-12-13T22:00:00.000Z', 'the next Monday');
  const thu = new Date('2026-12-10T16:00:00Z');
  const t = tally([
    run({ started_at: '2026-12-08T04:00:00Z', distance_m: 5000, duration_s: 1500 }), // Tue, 5:00 per km
    run({ started_at: '2026-12-10T04:00:00Z', distance_m: 10000, duration_s: 3600 }), // Thu, 6:00 per km
    run({ started_at: '2026-12-09T04:00:00Z', distance_m: 5000, duration_s: 3600 }), // Wed, a walk: not counted
    run({ started_at: '2026-12-06T04:00:00Z', distance_m: 8000, duration_s: 2400 }), // Sunday: last week
  ], seasonFor(thu), thu);
  assert.deepEqual([t.week_m, t.week_s], [15000, 5100]);
  assert.equal(weekPace(t), '5:40 /km', '85 minutes over 15 km');
  assert.equal(weekLine(t), 'This week: 5:40 /km over 15.0 km');
  assert.equal(weekPace({ week_m: 0, week_s: 0 }), '');
  assert.equal(weekPace({}), '', 'an older board without the week columns');
  assert.equal(weekLine({ week_m: 0, week_s: 0 }), 'This week: no runs yet');
  const sql = readFileSync(new URL('../supabase/061_board_week_pace.sql', import.meta.url), 'utf8');
  assert.match(sql, /date_trunc\('week', now\(\) at time zone 'Africa\/Johannesburg'\) at time zone 'Africa\/Johannesburg'/);
  assert.equal((sql.match(/'week_m'/g) ?? []).length, 3, 'crew rows, all-runner rows and my own place');
});
