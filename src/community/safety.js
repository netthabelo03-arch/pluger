// Run safe, Sprint 6: emergency contacts and SOS texts, places on the map
// (route starts, crew meeting points), "near me", and crew calendar reminders.
// Pure functions: the screens and the server use the same rules.

import { normalizePhone, showPhone } from '../auth/validate.js';
import { EMERGENCY, WEEKDAYS } from './rules.js';

export const MAX_CONTACTS = 3;
/** People in a safety circle (Pluger members who get an app alert on SOS). */
export const MAX_CIRCLE = 5;

/** The link a runner sends to invite someone into their safety circle. */
export function circleInviteUrl(token, base = `${globalThis.location?.origin ?? ''}${globalThis.location?.pathname ?? ''}`) {
  return `${base}#/circle/${token}`;
}

/** The WhatsApp message with the invite link. */
export function circleInviteMessage(name, url) {
  return `${name || 'I'} added you as a safety contact on Pluger. If I press SOS on a run, you'll get an alert with my live location. Accept here: ${url}`;
}

/** "Alerted Sipho and Thandi" from a push result. */
export function sosPushNote(result, members) {
  if (!result || result.reason === 'demo') return '';
  if (result.reason === 'limit') return 'Too many alerts today; your circle was not alerted again.';
  if (!result.people) return '';
  if (!result.sent) return 'Nobody in your circle has notifications on, so no app alert went out.';
  const names = members.map((m) => m.name);
  const who = names.length <= 1 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
  return `Alerted ${who || 'your safety circle'} on Pluger.`;
}
/** SOS texts the server sends per share, so a stuck button can't run up a bill. */
export const MAX_SOS_TEXTS = 2;

const text = (v) => String(v ?? '').trim().replace(/\s+/g, ' ');

/** An emergency contact: a first name and a South African cell number. */
export function checkContact({ name, phone }, existing = []) {
  const errors = {};
  const value = { name: text(name), phone: normalizePhone(phone) };
  if (value.name.length < 1 || value.name.length > 40) errors.name = 'Enter their name, like Mom or Sipho.';
  if (!value.phone) errors.phone = 'Enter a South African cell number, like 082 123 4567.';
  else if (existing.some((c) => c.phone === value.phone)) errors.phone = 'This number is already one of your contacts.';
  if (existing.length >= MAX_CONTACTS) errors.name = `You can save up to ${MAX_CONTACTS} contacts.`;
  return { ok: Object.keys(errors).length === 0, errors, value };
}

export const contactLabel = (c) => `${c.name} · ${showPhone(c.phone)}`;

/** The SOS text, kept to one SMS (160 characters) for a normal link. */
export function sosText(runnerName, url) {
  const name = text(runnerName).slice(0, 20) || 'Your contact';
  return `SOS from ${name} (Pluger). Live location: ${url} If you can't reach them, call ${EMERGENCY[0].number} or ${EMERGENCY[1].number}.`;
}

/**
 * A link that opens the phone's own SMS app with the numbers and text filled
 * in. iPhones and Android phones expect different forms.
 */
export function smsLink(phones, body, userAgent = globalThis.navigator?.userAgent ?? '') {
  const to = phones.join(',');
  const msg = encodeURIComponent(body);
  return /iPhone|iPad|iPod/.test(userAgent) ? `sms:/open?addresses=${to}&body=${msg}` : `sms:${to}?body=${msg}`;
}

// ---------------------------------------------------------------- Places

/** Roughly South Africa, Lesotho and Eswatini: a place outside is a mistake. */
export const SA_BOUNDS = { south: -35.5, north: -21.5, west: 15.5, east: 33.5 };

/** A point from the phone's location, rounded to about 1 m. Null if missing or outside South Africa. */
export function cleanPoint(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < SA_BOUNDS.south || a > SA_BOUNDS.north || b < SA_BOUNDS.west || b > SA_BOUNDS.east) return null;
  return { lat: Math.round(a * 1e5) / 1e5, lng: Math.round(b * 1e5) / 1e5 };
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.sqrt(h));
}

/** "350 m away", "4.2 km away", "120 km away". */
export function awayText(km) {
  if (km < 1) return `${Math.max(50, Math.round((km * 1000) / 50) * 50)} m away`;
  return km < 20 ? `${km.toFixed(1)} km away` : `${Math.round(km)} km away`;
}

/**
 * Nearest first. Items without a place keep their order, after the others.
 * @param {object[]} items with lat/lng under `point(item)`
 */
export function nearestFirst(items, here, point) {
  const withKm = items.map((item, i) => {
    const p = point(item);
    return { item, i, km: p ? distanceKm(here, p) : null };
  });
  withKm.sort((x, y) => (x.km === null) - (y.km === null) || (x.km ?? 0) - (y.km ?? 0) || x.i - y.i);
  return withKm.map(({ item, km }) => ({ ...item, km }));
}

export const routeStart = (r) => (r.start_lat != null && r.start_lng != null ? { lat: Number(r.start_lat), lng: Number(r.start_lng) } : null);
export const crewMeet = (c) => (c.meet_lat != null && c.meet_lng != null ? { lat: Number(c.meet_lat), lng: Number(c.meet_lng) } : null);

/** Google Maps directions to a point (works in the app or the browser). */
export function directionsLink({ lat, lng }, mode = 'walking') {
  return `https://www.google.com/maps/dir/?api=1&destination=${lat},${lng}&travelmode=${mode}`;
}

/** A small OpenStreetMap view with a marker (allowed by the security policy). */
export function mapEmbedUrl({ lat, lng }, across = 0.004) {
  return `https://www.openstreetmap.org/export/embed.html?bbox=${lng - across},${lat - across},${lng + across},${lat + across}&layer=mapnik&marker=${lat},${lng}`;
}

/** Meeting point text for a crew: where exactly to meet. */
export function checkMeetPoint(value) {
  const v = text(value);
  if (v.length < 3 || v.length > 80) return { ok: false, error: 'Say exactly where you meet, like "Zoo Lake main gate".', value: v };
  return { ok: true, error: null, value: v };
}

// ---------------------------------------------------------------- Calendar reminder

const ICS_DAYS = { Mon: 'MO', Tue: 'TU', Wed: 'WE', Thu: 'TH', Fri: 'FR', Sat: 'SA', Sun: 'SU' };
const pad = (n) => String(n).padStart(2, '0');
const icsText = (v) => String(v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');

/**
 * The next run of a crew, as a South African date: { y, m, d } and the weekday.
 * South Africa is UTC+2 all year (no daylight saving).
 */
export function nextRun(crew, now = Date.now()) {
  const sa = new Date(now + 2 * 3600000); // shift so UTC getters give SA time
  const [hh, mm] = crew.time.split(':').map(Number);
  for (let add = 0; add < 8; add += 1) {
    const day = new Date(Date.UTC(sa.getUTCFullYear(), sa.getUTCMonth(), sa.getUTCDate() + add, hh, mm));
    const name = WEEKDAYS[(day.getUTCDay() + 6) % 7];
    if (!crew.days.includes(name)) continue;
    if (add === 0 && day.getTime() <= sa.getTime()) continue;
    return { y: day.getUTCFullYear(), m: day.getUTCMonth() + 1, d: day.getUTCDate(), hh, mm, weekday: name };
  }
  return null;
}

/**
 * A calendar file (.ics) that repeats every run day, with a reminder 1 hour
 * before. Phones open it straight into their calendar app.
 */
export function crewCalendar(crew, { url = '', now = Date.now() } = {}) {
  const first = nextRun(crew, now);
  if (!first) return null;
  const start = `${first.y}${pad(first.m)}${pad(first.d)}T${pad(first.hh)}${pad(first.mm)}00`;
  const stamp = new Date(now).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const where = [crew.meet_point, crew.area].filter(Boolean).join(', ');
  const lines = [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pluger//Run safe//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    'BEGIN:VTIMEZONE', 'TZID:Africa/Johannesburg', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0200', 'TZOFFSETTO:+0200', 'TZNAME:SAST', 'END:STANDARD', 'END:VTIMEZONE',
    'BEGIN:VEVENT',
    `UID:crew-${crew.id}@pluger`,
    `DTSTAMP:${stamp}`,
    `DTSTART;TZID=Africa/Johannesburg:${start}`,
    'DURATION:PT1H',
    `RRULE:FREQ=WEEKLY;BYDAY=${crew.days.map((d) => ICS_DAYS[d]).join(',')}`,
    `SUMMARY:${icsText(`Run: ${crew.name}`)}`,
    `LOCATION:${icsText(where)}`,
    ...(crewMeet(crew) ? [`GEO:${crewMeet(crew).lat};${crewMeet(crew).lng}`] : []),
    `DESCRIPTION:${icsText(`${crew.pace ? `${crew.pace}. ` : ''}Meet in a public place and never leave a runner behind.${url ? ` ${url}` : ''}`)}`,
    'BEGIN:VALARM', 'ACTION:DISPLAY', 'TRIGGER:-PT1H', `DESCRIPTION:${icsText(`${crew.name} runs in 1 hour`)}`, 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ];
  return lines.join('\r\n') + '\r\n';
}
