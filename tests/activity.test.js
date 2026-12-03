// My activity: run maths and the demo store.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  metresBetween, acceptPoint, paceText, kmText, timeText, thinPath, kmSplits, totals, weeklyKm,
  personalBests, runName, checkManualRun, createDemoRuns, weekStart,
} from '../src/community/runs.js';

test('distance between two points', () => {
  const d = metresBetween({ lat: -26.2041, lng: 28.0473 }, { lat: -26.2041, lng: 28.0573 });
  assert.ok(d > 990 && d < 1010, `about 1 km east in Joburg, got ${d}`);
});

test('GPS readings: blurry, impossible jumps and tiny wobbles are skipped', () => {
  const a = { lat: -26.2, lng: 28.0, t: 0, accuracy: 5 };
  assert.equal(acceptPoint(null, a).ok, true);
  assert.equal(acceptPoint(a, { ...a, accuracy: 80 }).ok, false, 'blurry');
  assert.equal(acceptPoint(a, { lat: -26.2, lng: 28.01, t: 10000, accuracy: 5 }).ok, false, '1 km in 10 s is a jump');
  assert.equal(acceptPoint(a, { lat: -26.20001, lng: 28.0, t: 5000, accuracy: 5 }).ok, false, 'about 1 m: standing still');
  const step = acceptPoint(a, { lat: -26.2, lng: 28.0002, t: 10000, accuracy: 5 });
  assert.ok(step.ok && step.metres > 15 && step.metres < 25);
});

test('pace, distance and time text', () => {
  assert.equal(paceText(1800, 5000), '6:00');
  assert.equal(paceText(1661, 5000), '5:32');
  assert.equal(paceText(10, 20), '–');
  assert.equal(kmText(5236), '5.23');
  assert.equal(timeText(1925), '32:05');
  assert.equal(timeText(3725), '1:02:05');
});

test('kilometre splits and thinning the route', () => {
  const marks = [{ metres: 0, seconds: 0 }, { metres: 600, seconds: 180 }, { metres: 1200, seconds: 360 }, { metres: 2100, seconds: 660 }];
  assert.deepEqual(kmSplits(marks), [{ km: 1, seconds: 300 }, { km: 2, seconds: 327 }]);
  const pts = Array.from({ length: 5000 }, (_, i) => [i, i]);
  const thin = thinPath(pts, 100);
  assert.equal(thin.length, 100);
  assert.deepEqual([thin[0], thin[99]], [[0, 0], [4999, 4999]]);
});

test('totals, weekly km, bests and names', () => {
  const now = new Date('2026-12-03T10:00:00');
  const runs = [
    { started_at: '2026-12-01T05:30:00', distance_m: 5000, duration_s: 1800 },
    { started_at: '2026-12-02T18:00:00', distance_m: 10000, duration_s: 3300 },
    { started_at: '2026-11-20T06:00:00', distance_m: 3000, duration_s: 1200 },
  ];
  const week = totals(runs, weekStart(now));
  assert.deepEqual([week.runs, week.metres, week.pace], [2, 15000, '5:40']);
  const bars = weeklyKm(runs, 4, now);
  assert.deepEqual(bars.map((b) => b.km), [0, 3, 0, 15]);
  const best = personalBests(runs);
  assert.equal(best.longest.distance_m, 10000);
  assert.equal(best.fastest.distance_m, 10000, '5:30 per km beats 6:00 and 6:40');
  assert.equal(best.bestWeekKm, 15);
  assert.equal(runName('2026-12-03T05:30:00'), 'Thursday Morning Run');
  assert.equal(runName('2026-12-03T18:30:00'), 'Thursday Evening Run');
});

test('runs typed in by hand are checked', () => {
  assert.equal(checkManualRun({ km: '5,2', minutes: 30, startedAt: '2026-12-01T06:00' }).ok, true);
  assert.match(checkManualRun({ km: '', minutes: 30, startedAt: '2026-12-01T06:00' }).errors.km, /distance/);
  assert.match(checkManualRun({ km: 10, minutes: 10, startedAt: '2026-12-01T06:00' }).errors.minutes, /faster than 2:30/);
  assert.match(checkManualRun({ km: 5, minutes: 30, startedAt: '2999-01-01T06:00' }).errors.startedAt, /future/);
});

test('demo store: each runner sees only their own runs', async () => {
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) };
  const r = createDemoRuns(store);
  const id = await r.save({ started_at: '2026-12-01T05:30:00Z', duration_s: 1800, distance_m: 5000, path: [[1, 2]] }, 'a');
  await r.save({ started_at: '2026-12-02T05:30:00Z', duration_s: 900, distance_m: 2500 }, 'b');
  assert.equal((await r.list('a')).length, 1);
  assert.equal('path' in (await r.list('a'))[0], false, 'the list is light; the route loads on the run page');
  assert.deepEqual((await r.get(id, 'a')).path, [[1, 2]]);
  assert.equal(await r.get(id, 'b'), null);
  await r.rename(id, 'Park run', 'Felt strong', 'a');
  assert.equal((await r.get(id, 'a')).title, 'Park run');
  await r.remove(id, 'a');
  assert.equal((await r.list('a')).length, 0);
});

test('My activity routes', async () => {
  const { parseRoute, hashFor, PROTECTED_SCREENS } = await import('../src/router.js');
  assert.deepEqual(parseRoute('#/run/activity'), { screen: 'run-activity' });
  assert.deepEqual(parseRoute('#/run/record'), { screen: 'run-record' });
  assert.deepEqual(parseRoute('#/run/activity/abc-123'), { screen: 'run-activity-one', id: 'abc-123' });
  assert.equal(hashFor({ screen: 'run-activity-one', id: 'abc-123' }), '#/run/activity/abc-123');
  for (const s of ['run-activity', 'run-record', 'run-activity-one']) assert.ok(PROTECTED_SCREENS.includes(s), `${s} needs an account`);
});
