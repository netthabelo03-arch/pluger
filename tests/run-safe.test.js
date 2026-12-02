// Sprint 6: emergency contacts, SOS texts, places, near me and calendar reminders.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  checkContact, sosText, smsLink, cleanPoint, distanceKm, awayText, nearestFirst, routeStart, crewMeet,
  directionsLink, mapEmbedUrl, checkMeetPoint, nextRun, crewCalendar, MAX_CONTACTS,
} from '../src/community/safety.js';
import { createDemoCommunity } from '../src/community/api.js';
import { parseRoute, resolveRoute } from '../src/router.js';
import { cspContent } from '../tools/stamp.mjs';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}

test('emergency contacts: a name and a South African cell, no repeats, at most 3', () => {
  const ok = checkContact({ name: ' Mom ', phone: '082 123 4567' });
  assert.deepEqual(ok, { ok: true, errors: {}, value: { name: 'Mom', phone: '+27821234567' } });
  assert.match(checkContact({ name: 'Sipho', phone: '011 123 4567' }).errors.phone, /cell number/);
  assert.match(checkContact({ name: '', phone: '0821234567' }).errors.name, /name/);
  assert.match(checkContact({ name: 'Dad', phone: '+27 82 123 4567' }, [{ phone: '+27821234567' }]).errors.phone, /already/);
  const three = Array.from({ length: MAX_CONTACTS }, (_, i) => ({ phone: `+2782123456${i}` }));
  assert.match(checkContact({ name: 'Gogo', phone: '0839998888' }, three).errors.name, /up to 3/);
});

test('the SOS text fits one SMS with a normal buddy link', () => {
  const url = 'https://netthabelo03-arch.github.io/pluger/#/live/AbCdEfGhIjKlMnOpQrStUv';
  const msg = sosText('Lerato', url);
  assert.ok(msg.length <= 160, `${msg.length} characters`);
  assert.match(msg, /Lerato/);
  assert.ok(msg.includes(url));
  assert.match(msg, /10111/);
  assert.match(sosText('', url), /^SOS from Your contact/);
});

test('the SMS link suits iPhone and Android', () => {
  const phones = ['+27821234567', '+27831112222'];
  assert.equal(smsLink(phones, 'Help me', 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)'), 'sms:/open?addresses=+27821234567,+27831112222&body=Help%20me');
  assert.equal(smsLink(phones, 'Help me', 'Mozilla/5.0 (Linux; Android 15)'), 'sms:+27821234567,+27831112222?body=Help%20me');
});

test('places must be in South Africa and are rounded to about a metre', () => {
  assert.deepEqual(cleanPoint(-26.2384321, 27.9083456), { lat: -26.23843, lng: 27.90835 });
  assert.equal(cleanPoint(51.5, -0.12), null, 'London');
  assert.equal(cleanPoint('x', 28), null);
  assert.equal(cleanPoint(-29.3, 27.5) !== null, true, 'Maseru, Lesotho');
});

test('distance and "near me" order', () => {
  const soweto = { lat: -26.23843, lng: 27.90834 };
  const zooLake = { lat: -26.15795, lng: 28.03111 };
  const km = distanceKm(soweto, zooLake);
  assert.ok(km > 15 && km < 16.5, String(km));
  assert.equal(awayText(0.34), '350 m away');
  assert.equal(awayText(4.25), '4.3 km away');
  assert.equal(awayText(120.4), '120 km away');
  const crews = [{ id: 'far', meet_lat: -29.72738, meet_lng: 31.08924 }, { id: 'none' }, { id: 'near', meet_lat: -26.157, meet_lng: 28.031 }];
  const sorted = nearestFirst(crews, zooLake, crewMeet);
  assert.deepEqual(sorted.map((c) => c.id), ['near', 'far', 'none']);
  assert.equal(sorted[2].km, null);
  assert.equal(routeStart({ start_lat: '-26.1', start_lng: '28.0' }).lat, -26.1, 'numbers from the database arrive as text');
});

test('map and directions links point at the place', () => {
  assert.equal(directionsLink({ lat: -26.1, lng: 28 }), 'https://www.google.com/maps/dir/?api=1&destination=-26.1,28&travelmode=walking');
  assert.match(mapEmbedUrl({ lat: -26.1, lng: 28 }), /^https:\/\/www\.openstreetmap\.org\/export\/embed\.html\?bbox=.*marker=-26\.1,28$/);
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(cspContent(html), /frame-src https:\/\/www\.openstreetmap\.org/);
});

test('a crew needs a clear meeting point', () => {
  assert.equal(checkMeetPoint('  Zoo Lake   main gate ').value, 'Zoo Lake main gate');
  assert.equal(checkMeetPoint('ok').ok, false);
  assert.equal(checkMeetPoint('x'.repeat(81)).ok, false);
});

test('next run: later today, or the next run day (South African time)', () => {
  const crew = { id: 'c1', name: 'Zoo Lake Pacers', days: ['Tue', 'Sat'], time: '06:30', area: 'Johannesburg' };
  // Tue 1 Dec 2026, 05:00 SAST = 03:00 UTC: today's run is still ahead.
  assert.deepEqual(nextRun(crew, Date.parse('2026-12-01T03:00:00Z')), { y: 2026, m: 12, d: 1, hh: 6, mm: 30, weekday: 'Tue' });
  // Tue 1 Dec, 07:00 SAST: next is Saturday 5 Dec.
  assert.equal(nextRun(crew, Date.parse('2026-12-01T05:00:00Z')).d, 5);
  // Sat 26 Dec, 23:30 SAST (21:30 UTC): next is Tue 29 Dec.
  assert.equal(nextRun(crew, Date.parse('2026-12-26T21:30:00Z')).d, 29);
});

test('the calendar file repeats on run days with a reminder 1 hour before', () => {
  const crew = { id: 'c1', name: 'Zoo Lake Pacers, Jhb', days: ['Tue', 'Sat'], time: '06:30', area: 'Johannesburg', pace: 'Easy', meet_point: 'Zoo Lake main gate', meet_lat: -26.15795, meet_lng: 28.03111 };
  const ics = crewCalendar(crew, { url: 'https://example.org/#/run', now: Date.parse('2026-12-01T03:00:00Z') });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;TZID=Africa\/Johannesburg:20261201T063000\r\n/);
  assert.match(ics, /RRULE:FREQ=WEEKLY;BYDAY=TU,SA\r\n/);
  assert.match(ics, /TRIGGER:-PT1H/);
  assert.match(ics, /SUMMARY:Run: Zoo Lake Pacers\\, Jhb/, 'commas escaped');
  assert.match(ics, /LOCATION:Zoo Lake main gate\\, Johannesburg/);
  assert.match(ics, /GEO:-26\.15795;28\.03111/);
  assert.ok(ics.trimEnd().endsWith('END:VCALENDAR'));
});

test('demo: contacts are saved, checked and removed', async () => {
  const api = createDemoCommunity(memory());
  await api.addContact('me', { name: 'Mom', phone: '0821234567' });
  await assert.rejects(api.addContact('me', { name: 'Mom again', phone: '+27821234567' }), { message: /already/ });
  const [mom] = await api.myContacts('me');
  assert.deepEqual({ name: mom.name, phone: mom.phone }, { name: 'Mom', phone: '+27821234567' });
  assert.deepEqual(await api.myContacts('someone-else'), []);
  await api.removeContact(mom.id);
  assert.deepEqual(await api.myContacts('me'), []);
  assert.deepEqual(await api.sendSosTexts('token'), { sent: 0, reason: 'demo' });
});

test('demo: sample crews and routes have places, and new ones keep theirs', async () => {
  const api = createDemoCommunity(memory());
  assert.ok((await api.listCrews(null)).every((c) => c.meet_point && crewMeet(c)));
  await api.addRoute('me', { name: 'Emmarentia loop', area: 'Johannesburg', distance_km: 3, tip: '', start_lat: -26.16, start_lng: 28.01 });
  const [route] = await api.listRoutes(null);
  assert.deepEqual(routeStart(route), { lat: -26.16, lng: 28.01 });
});

test('the contacts page needs an account', () => {
  assert.deepEqual(parseRoute('#/run/contacts'), { screen: 'run-contacts' });
  assert.equal(resolveRoute({ screen: 'run-contacts' }, false).screen, 'signin');
});

test('the Sprint 6 database script keeps contacts private and places in South Africa', () => {
  const sql = readFileSync(new URL('../supabase/007_run_safe.sql', import.meta.url), 'utf8');
  assert.match(sql, /using \(user_id = \(select auth\.uid\(\)\)\)/);
  assert.doesNotMatch(sql, /grant[^;]*emergency_contacts to anon/);
  assert.match(sql, /meet_lat between -35\.5 and -21\.5/);
  assert.match(sql, /revoke all on public\.sos_text_log from anon, authenticated/);
  const fn = readFileSync(new URL('../supabase/functions/sos-sms/index.ts', import.meta.url), 'utf8');
  assert.match(fn, /share\.user_id !== user\.id/);
  assert.match(fn, /MAX_SENDS = 2/);
  assert.match(fn, /api\.bulksms\.com\/v1\/messages/);
});

test('route distance accepts the ways people type it (bug: "0.7(km)" was refused)', async () => {
  const { checkRoute, parseKm } = await import('../src/community/rules.js');
  for (const typed of ['0.7(km)', '0,7', '0.7 km', '0.7km', '700 m', '700m', ' 0.7 ']) assert.equal(parseKm(typed), 0.7, typed);
  assert.equal(parseKm('5 kilometres'), 5);
  assert.ok(Number.isNaN(parseKm('far')));
  const ok = checkRoute({ name: 'Hartfield', area: 'Pretoria', distanceKm: '0.7(km)', tip: '15:00 until 17:45' });
  assert.equal(ok.ok, true, JSON.stringify(ok.errors));
  assert.equal(ok.value.distance_km, 0.7);
  assert.match(checkRoute({ name: 'Hartfield', area: 'Pretoria', distanceKm: '0.3', tip: '' }).errors.distanceKm, /between 0\.5 and 100/);
});
