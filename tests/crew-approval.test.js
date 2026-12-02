// Crew starters approve who joins.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createDemoCommunity } from '../src/community/api.js';
import { crewJoinState, checkCrewNote, MAX_CREW_REQUESTS } from '../src/community/rules.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
const crewBy = async (c, id, viewer) => (await c.listCrews(viewer)).find((x) => x.id === id);
const CREW = { name: 'Hatfield Hill Runners', area: 'Pretoria', days: ['Sat'], time: '06:00', pace: '' };

test('the starter approves a request; only then does the runner count', async () => {
  const c = createDemoCommunity(memory());
  await c.createCrew('owner', CREW);
  const id = (await c.listCrews('owner')).find((x) => x.name === CREW.name).id;
  assert.deepEqual(Object.values(await crewBy(c, id, 'owner')).length > 0, true);
  const own = await crewBy(c, id, 'owner');
  assert.deepEqual([own.own, own.members, own.waiting], [true, 1, 0]);

  assert.equal(await c.requestCrew(id, 'naledi', 'I run 6 min/km', 'Naledi'), 'pending');
  assert.equal(await c.requestCrew(id, 'naledi', 'again', 'Naledi'), 'pending', 'asking twice changes nothing');
  assert.equal((await crewBy(c, id, 'owner')).waiting, 1);
  assert.equal((await crewBy(c, id, 'owner')).members, 1);

  const [person] = await c.crewPeople(id, 'owner');
  assert.deepEqual([person.name, person.note, person.status], ['Naledi', 'I run 6 min/km', 'pending']);
  await assert.rejects(c.crewPeople(id, 'naledi'), 'only the starter sees the list');
  await assert.rejects(c.decideCrew(id, 'naledi', true, 'naledi'), 'a runner cannot approve themselves');

  await c.decideCrew(id, 'naledi', true, 'owner');
  const seen = await crewBy(c, id, 'naledi');
  assert.deepEqual([seen.status, seen.joined, seen.members], ['approved', true, 2]);
  assert.equal((await crewBy(c, id, 'owner')).waiting, 0);
});

test('declined or removed runners wait a week before asking again', async () => {
  const c = createDemoCommunity(memory());
  await c.createCrew('owner', CREW);
  const id = (await c.listCrews('owner'))[0].id;
  await c.requestCrew(id, 'sipho', '', 'Sipho');
  await c.decideCrew(id, 'sipho', false, 'owner');
  assert.equal((await crewBy(c, id, 'sipho')).status, 'declined');
  await assert.rejects(c.requestCrew(id, 'sipho', '', 'Sipho'), (e) => /ask again/.test(e.message));
  await c.leaveCrew(id, 'sipho');
  assert.equal((await crewBy(c, id, 'sipho')).status, 'declined', 'leaving cannot skip the wait');

  await c.requestCrew(id, 'thandi', '', 'Thandi');
  await c.decideCrew(id, 'thandi', true, 'owner');
  await c.decideCrew(id, 'thandi', false, 'owner');
  assert.equal((await crewBy(c, id, 'thandi')).status, 'declined', 'remove works like decline');
  assert.equal((await crewBy(c, id, 'owner')).members, 1);
});

test('at most 5 requests waiting per runner', async () => {
  const c = createDemoCommunity(memory());
  for (let i = 0; i < MAX_CREW_REQUESTS + 1; i++) await c.createCrew(`o${i}`, { ...CREW, name: `Crew number ${i}` });
  const ids = (await c.listCrews('x')).filter((x) => x.name.startsWith('Crew number')).map((x) => x.id);
  for (const id of ids.slice(0, MAX_CREW_REQUESTS)) await c.requestCrew(id, 'x');
  await assert.rejects(c.requestCrew(ids[MAX_CREW_REQUESTS], 'x'), (e) => /5 requests waiting/.test(e.message));
});

test('button text by status', () => {
  assert.equal(crewJoinState({ status: 'none' }).button, 'Ask to join');
  assert.equal(crewJoinState({ status: 'pending' }).button, 'Requested');
  assert.equal(crewJoinState({ status: 'approved' }).button, 'Joined');
  assert.equal(crewJoinState({ status: 'declined' }).disabled, true);
  assert.equal(crewJoinState({ own: true, waiting: 2 }).line, '2 waiting for your answer');
  assert.equal(checkCrewNote('  hi   there ').note, 'hi there');
  assert.equal(checkCrewNote('x'.repeat(121)).ok, false);
});

test('the database stops joining without approval', () => {
  const sql = readFileSync(new URL('../supabase/013_crew_approval.sql', import.meta.url), 'utf8');
  assert.match(sql, /revoke insert on public\.crew_members from authenticated/);
  assert.match(sql, /where m\.status = 'approved' group by/);
  assert.match(sql, /status <> 'declined'/);
  for (const fn of ['request_crew', 'crew_people', 'decide_crew_request', 'my_crew_requests']) {
    assert.match(sql, new RegExp(`revoke all on function public\\.${fn}\\(`), `${fn} is not open to anon`);
  }
});

test('crews with the most runners show first', async () => {
  const { mostJoinedFirst } = await import('../src/community/rules.js');
  const list = mostJoinedFirst([
    { name: 'Small', members: 2, created_at: '2026-12-01' },
    { name: 'Big', members: 40, created_at: '2026-01-01' },
    { name: 'New small', members: 2, created_at: '2026-12-02' },
  ]);
  assert.deepEqual(list.map((c) => c.name), ['Big', 'New small', 'Small']);
});
