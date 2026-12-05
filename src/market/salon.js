// Salons (supabase/038_salons.sql): a shop can be a salon with services,
// stylists and opening hours. Clients book a time for free and pay the salon
// on the day. Salons pay Pluger monthly to advertise (Basic, Featured,
// Premium); admins set the prices. In demo mode it all lives in this browser.
// Times are South African time (UTC+2, no daylight saving).

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';
import { createDemoMarket } from './api.js';
import { runningSpecials, withSpecialService, specialPrice } from './specials.js';

export const SERVICE_CATEGORIES = ['Braids', 'Natural hair', 'Relaxed hair', 'Barber', 'Nails', 'Lashes and brows', 'Makeup', 'Other'];
export const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const DEFAULT_HOURS = { 0: null, 1: ['08:00', '17:00'], 2: ['08:00', '17:00'], 3: ['08:00', '17:00'], 4: ['08:00', '17:00'], 5: ['08:00', '17:00'], 6: ['08:00', '17:00'] };
export const BOOK_DAYS = 14;
export const STEP_MINUTES = 30;
export const GRACE_DAYS = 3;
const HOUR = 3600000;
const DAY = 24 * HOUR;
const SAST = 2 * HOUR;

export const PLANS = [
  { id: 'basic', name: 'Basic', about: 'Be on Pluger and take bookings.', tag: '',
    perks: ['Salon page with your services, prices and photos', 'Free online booking and a booking calendar', 'Listed in Search and in "Salons near you"', 'A reminder on Pluger for clients the day before'] },
  { id: 'featured', name: 'Featured', about: 'Get seen first near you.', tag: 'Most salons',
    perks: ['Everything in Basic', 'Shown first in "Salons near you" (limited spots per city)', 'Gold "Featured" badge on your salon', 'Monthly numbers: advert views, page visits, bookings'] },
  { id: 'premium', name: 'Premium', about: 'The biggest spot on Home.', tag: 'Few per city',
    perks: ['Everything in Featured', 'Your salon in the big Home banner (takes turns with other Premium salons)', 'Top of Search for salon words, like "braids"', 'Post one offer a week, shown on your page and in the banner'] },
];
/** A shop that sells products is listed free; it can pay for a boost: Featured or Premium, at the same prices. */
export const BOOSTS = [
  { id: 'featured', name: 'Featured', about: 'Get your shop seen first.', tag: '',
    perks: ['Your shop in "Featured shops" on Home', 'Gold "Featured" badge on your shop page', 'Limited spots per city'] },
  { id: 'premium', name: 'Premium', about: 'The biggest spot on Home.', tag: '',
    perks: ['Everything in Featured, shown before Featured shops', 'Your shop in the big Home banner (takes turns with other Premium adverts)', 'Post one offer a week, shown on your page and in the banner'] },
];
/** The plans a shop of this kind can have. */
export const plansFor = (shop) => (shop?.kind === 'salon' ? PLANS : BOOSTS);
/** The monthly prices this kind of shop pays: salons have plan prices, shops their own boost prices. */
export const pricesFor = (prices, shop) => (shop?.kind === 'salon'
  ? { basic: prices?.basic ?? null, featured: prices?.featured ?? null, premium: prices?.premium ?? null }
  : { featured: prices?.boost_featured ?? null, premium: prices?.boost_premium ?? null });
const PLAN_RANK = { premium: 0, featured: 1, basic: 2 };
export const planName = (id) => PLANS.find((p) => p.id === id)?.name ?? '';

// ---------------------------------------------------------------- time

const pad = (n) => String(n).padStart(2, '0');
/** The South African date and time parts of a moment. */
export function sast(date) {
  const d = new Date(new Date(date).getTime() + SAST);
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), dow: d.getUTCDay(), hh: d.getUTCHours(), mm: d.getUTCMinutes(), date: `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, time: `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}` };
}
/** "2026-12-05" + "09:00" (South African time) → the moment. */
export function sastMoment(day, time) {
  const [y, m, d] = day.split('-').map(Number);
  const [hh, mm] = time.split(':').map(Number);
  return new Date(Date.UTC(y, m - 1, d, hh, mm) - SAST);
}
const minutesOf = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
const timeOf = (n) => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const dowOf = (day) => new Date(`${day}T12:00:00Z`).getUTCDay();

/** The next days a client can book: today and 14 more, as South African dates. */
export function bookingDays(now = new Date(), count = BOOK_DAYS + 1) {
  const start = sast(now);
  return Array.from({ length: count }, (_, i) => {
    const t = new Date(Date.UTC(start.y, start.m, start.d + i, 12));
    return { date: t.toISOString().slice(0, 10), dow: t.getUTCDay(), short: SHORT_DAYS[t.getUTCDay()], num: t.getUTCDate(), month: MONTHS[t.getUTCMonth()], label: i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : `${SHORT_DAYS[t.getUTCDay()]} ${t.getUTCDate()} ${MONTHS[t.getUTCMonth()]}` };
  });
}

/** "45 min", "1 hour", "1½ hours", "2 h 15 min". */
export function durationText(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m} min`;
  if (!m) return `${h} hour${h === 1 ? '' : 's'}`;
  if (m === 30) return `${h}½ hours`;
  return `${h} h ${m} min`;
}

/** "Fri 5 Dec · 09:00–14:00". */
export function whenText(booking) {
  const s = sast(booking.starts_at);
  const e = sast(booking.ends_at);
  return `${SHORT_DAYS[s.dow]} ${s.d} ${MONTHS[s.m]} · ${s.time}–${e.time}`;
}

// ---------------------------------------------------------------- hours and slots

export const hoursOf = (shop) => shop?.hours ?? DEFAULT_HOURS;

/** "Mon–Sat 08:00–17:00" style summary for today. */
export function todayHoursText(shop, now = new Date()) {
  const h = hoursOf(shop)[sast(now).dow];
  return h ? `Open today ${h[0]}–${h[1]}` : 'Closed today';
}

/** Checks opening hours typed by the salon: { 0: ['08:00','17:00'] | null, ... }. */
export function checkHours(hours) {
  const clean = {};
  for (let i = 0; i < 7; i += 1) {
    const h = hours?.[i] ?? null;
    if (!h) { clean[i] = null; continue; }
    const [open, close] = h;
    if (!/^([01]\d|2[0-3]):[03]0$/.test(open ?? '') || !/^([01]\d|2[0-3]):[03]0$/.test(close ?? '')) return { ok: false, error: `${DAY_NAMES[i]}: choose times on the hour or half hour.` };
    if (open >= close) return { ok: false, error: `${DAY_NAMES[i]}: closing time must be after opening time.` };
    clean[i] = [open, close];
  }
  if (Object.values(clean).every((h) => !h)) return { ok: false, error: 'Open at least one day.' };
  return { ok: true, value: clean };
}

/** Start times on a day for a service of this length, every 30 minutes, ending by closing time. */
export function startTimes(hours, day, minutes) {
  const h = hours?.[dowOf(day)];
  if (!h) return [];
  const out = [];
  for (let t = minutesOf(h[0]); t + minutes <= minutesOf(h[1]); t += STEP_MINUTES) out.push(timeOf(t));
  return out;
}

const busyStatuses = ['booked', 'arrived', 'blocked', 'requested'];
/** Is this stylist (null: a salon with no stylists) busy between start and end? */
export function isBusy(bookings, stylistId, start, end) {
  return bookings.some((b) => busyStatuses.includes(b.status) && new Date(b.starts_at) < end && new Date(b.busy_until ?? b.ends_at) > start && (b.stylist_id == null || b.stylist_id === stylistId));
}

/** The first free stylist (by name) for the whole time, or the salon itself when it lists none. */
export function pickStylist(stylists, bookings, wanted, start, end, allowed = null) {
  if (!stylists.length) return { ok: !isBusy(bookings, null, start, end), stylist: null };
  // Only the stylists who do this service (if none of them is left, everyone).
  const can = allowed?.length && stylists.some((s) => allowed.includes(s.id)) ? allowed : null;
  const list = stylists.filter((s) => (!wanted || s.id === wanted) && (!can || can.includes(s.id))).slice().sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  const free = list.find((s) => !isBusy(bookings, s.id, start, end));
  return free ? { ok: true, stylist: free } : { ok: false, stylist: null };
}

/** Times for a day: [{ slot: '09:00', isFree }]. Times within the next hour, or past 14 days, are not free. */
export function freeTimes({ hours, day, minutes, stylists = [], bookings = [], wanted = null, now = new Date(), after = 0, allowed = null, noticeDays = 0 }) {
  const earliest = now.getTime() + Math.max(HOUR, noticeDays * DAY);
  return startTimes(hours, day, minutes).map((slot) => {
    const start = sastMoment(day, slot);
    const end = new Date(start.getTime() + (minutes + after) * 60000);
    if (start.getTime() < earliest || start.getTime() > now.getTime() + (BOOK_DAYS + 1) * DAY) return { slot, isFree: false };
    return { slot, isFree: pickStylist(stylists, bookings, wanted, start, end, allowed).ok };
  });
}

// ---------------------------------------------------------------- services: price, options, add-ons

export const PRICE_TYPES = [
  { id: 'fixed', name: 'Fixed', hint: 'One price for everyone.' },
  { id: 'from', name: 'From', hint: 'The lowest price; it can go up, for example with longer hair. Shows as "From R550".' },
  { id: 'free', name: 'Free (consult)', hint: 'A free chat or test before the real service, like a patch test.' },
];
export const AFTER_MINUTES = [0, 5, 10, 15, 30, 45, 60];
export const SERVICE_MINUTES = [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600];
export const ADDON_MINUTES = [0, 15, 30, 45, 60, 90, 120];
export const MAX_EXTRAS = 8;
export const MAX_SERVICE_PHOTOS = 3;
export const PAY_METHODS = [{ id: 'cash', name: 'Cash' }, { id: 'card', name: 'Card' }, { id: 'eft', name: 'EFT' }];
export const SALON_EXTRAS = [
  { id: 'parking', name: 'Parking' }, { id: 'wheelchair', name: 'Wheelchair friendly' }, { id: 'kids', name: 'Kids welcome' },
  { id: 'wifi', name: 'Wi-Fi' }, { id: 'women_only', name: 'Women only' }, { id: 'men_only', name: 'Men only' },
];
export const PRIVATE_WHERE = [{ id: 'client', name: 'At the client’s place' }, { id: 'closed', name: 'Salon closed for them' }];

const randText = (cents) => `R${(cents / 100).toFixed(cents % 100 ? 2 : 0)}`;
/** "R650", "From R550" or "Free", from the service's price type and options. */
export function priceLabel(service) {
  if (service.price_type === 'free') return 'Free';
  const prices = (service.options ?? []).map((o) => o.price_cents);
  const low = prices.length ? Math.min(...prices) : service.price_cents;
  const varies = service.price_type === 'from' || new Set(prices).size > 1;
  return `${varies ? 'From ' : ''}${randText(specialPrice(low, service.special_pct))}`;
}
/** "4 hours" or "4–6 hours" when the options take different times. */
export function timeLabel(service) {
  const mins = (service.options ?? []).map((o) => o.minutes);
  if (!mins.length || Math.min(...mins) === Math.max(...mins)) return durationText(mins[0] ?? service.minutes);
  const lo = Math.min(...mins); const hi = Math.max(...mins);
  return lo % 60 === 0 && hi % 60 === 0 ? `${lo / 60}–${hi / 60} hours` : `${durationText(lo)} to ${durationText(hi)}`;
}

/**
 * Time and price for a service with the chosen option and add-ons, plus the
 * private-session fee. Throws { code: '22023' } like the database when the choice is wrong.
 */
export function quoteService(service, optionName = null, addonNames = [], privateFeeCents = 0) {
  let minutes = service.minutes;
  let price = service.price_type === 'free' ? 0 : service.price_cents;
  let option = '';
  if (service.options?.length) {
    const o = service.options.find((x) => x.name === optionName);
    if (!o) fail(`Choose one of the options for ${service.name}`);
    minutes = o.minutes; price = o.price_cents; option = o.name;
  }
  const addons = [];
  for (const name of addonNames ?? []) {
    const a = (service.addons ?? []).find((x) => x.name === name);
    if (!a) fail(`That add-on is not offered for ${service.name}`);
    if (addons.includes(name)) continue;
    minutes += a.minutes; price += a.price_cents; addons.push(name);
  }
  if (minutes > 720) fail('That is longer than 12 hours. Choose fewer add-ons');
  // On a weekly special the percent comes off the service and its add-ons, not the private-session fee.
  const special = specialPrice(price, service.special_pct);
  return { minutes, price_cents: special + privateFeeCents, option_name: option, addon_names: addons, fee_cents: privateFeeCents,
    ...(special !== price ? { was_cents: price + privateFeeCents, special_pct: service.special_pct } : {}) };
}

const readRand = (text) => {
  const rands = String(text ?? '').trim().replace(/^R\s*/i, '').replace(/\s/g, '').replace(',', '.');
  const cents = /^\d+(\.\d{1,2})?$/.test(rands) ? Math.round(Number(rands) * 100) : null;
  return cents !== null && cents <= 10000000 ? cents : null;
};
/** Checks a list of options or add-ons typed by the salon: [{ name, minutes, price }]. */
export function checkExtras(list, { what, minMinutes }) {
  const clean = [];
  const seen = new Set();
  for (const item of list ?? []) {
    const name = String(item.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name && String(item.price ?? '').trim() === '') continue; // an empty row
    if (name.length < 1 || name.length > 40) return { ok: false, error: `Name each ${what} (up to 40 characters).` };
    if (seen.has(name.toLowerCase())) return { ok: false, error: `"${name}" is there twice.` };
    seen.add(name.toLowerCase());
    const minutes = Number(item.minutes);
    if (!Number.isInteger(minutes) || minutes < minMinutes || minutes > 600 || minutes % 15) return { ok: false, error: `Choose how long "${name}" takes.` };
    const cents = readRand(item.price);
    if (cents === null) return { ok: false, error: `Enter a price in rand for "${name}", like 80.` };
    clean.push({ name, minutes, price_cents: cents });
  }
  if (clean.length > MAX_EXTRAS) return { ok: false, error: `Up to ${MAX_EXTRAS} ${what}s.` };
  return { ok: true, value: clean };
}

/** Checks the salon's details. */
/** A map pin inside southern Africa, rounded to about a metre, or null. */
export function cleanPin(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  if (lat === null || lng === null || lat === '' || lng === '' || !Number.isFinite(a) || !Number.isFinite(b)) return null;
  if (a < -35.5 || a > -21.5 || b < 15.5 || b > 33.5) return null;
  return { lat: Math.round(a * 1e5) / 1e5, lng: Math.round(b * 1e5) / 1e5 };
}

/** Where the Directions button goes: the salon's pin when it has one, else a search for its address. */
export function directionsUrl({ address, shop }) {
  const pin = cleanPin(address?.lat, address?.lng);
  if (pin) return `https://www.google.com/maps/dir/?api=1&destination=${pin.lat},${pin.lng}`;
  const street = address?.street ?? '';
  const words = street ? [street, shop?.area, shop?.city].filter(Boolean).join(', ') : `${shop?.name ?? ''} ${shop?.city ?? ''}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(words.trim())}`;
}

export function checkSalonDetails(v) {
  const errors = {};
  const text = (x) => String(x ?? '').trim().replace(/\s+/g, ' ');
  const out = {
    area: text(v.area), whatsapp: text(v.whatsapp).replace(/[^\d+]/g, ''), serve_salon: !!v.serve_salon, private_on: !!v.private_on,
    private_where: v.private_where === 'closed' ? 'closed' : 'client', private_areas: text(v.private_areas),
    private_fee_cents: 0, private_notice_days: Number(v.private_notice_days ?? 2),
    no_show_block_days: v.no_show_block_days === undefined || v.no_show_block_days === null ? 30 : Number(v.no_show_block_days),
    pay_methods: PAY_METHODS.map((m) => m.id).filter((id) => (v.pay_methods ?? []).includes(id)),
    extras: SALON_EXTRAS.map((m) => m.id).filter((id) => (v.extras ?? []).includes(id)),
  };
  const pin = cleanPin(v.lat, v.lng);
  const address = { street: text(v.street), landmark: text(v.landmark), lat: pin?.lat ?? null, lng: pin?.lng ?? null };
  if (!out.serve_salon && !out.private_on) errors.ways = 'Choose at least one: clients come to the salon, or private sessions.';
  if (out.area.length > 60) errors.area = 'Keep the area under 60 characters.';
  if (out.whatsapp && !/^\+?\d{9,15}$/.test(out.whatsapp)) errors.whatsapp = 'Enter a WhatsApp number, like 082 123 4567.';
  if (out.serve_salon) {
    if (address.street.length < 5 || address.street.length > 120) errors.street = 'Enter the salon’s street address, so booked clients can find you.';
    if (!out.area) errors.area = 'Enter the area, like Orlando West.';
    // Clients who book get directions to this exact spot.
    if (!pin) errors.pin = 'Mark where your salon is on the map, so clients get the right directions.';
  }
  if (address.landmark.length > 120) errors.landmark = 'Keep it under 120 characters.';
  if (out.private_on) {
    const fee = String(v.private_fee ?? '').trim() === '' ? 0 : readRand(v.private_fee);
    if (fee === null || fee > 1000000) errors.private_fee = 'Enter the extra fee in rand, like 150 (or leave it empty).';
    else out.private_fee_cents = fee;
    if (out.private_where === 'client' && (out.private_areas.length < 3 || out.private_areas.length > 140)) errors.private_areas = 'Say which areas you travel to.';
    if (!Number.isInteger(out.private_notice_days) || out.private_notice_days < 0 || out.private_notice_days > 14) errors.private_notice_days = 'Choose how much notice you need.';
  } else out.private_notice_days = Number.isInteger(out.private_notice_days) ? out.private_notice_days : 2;
  if (!BLOCK_DAYS.includes(out.no_show_block_days)) errors.no_show_block_days = 'Choose how long the block lasts.';
  if (!out.pay_methods.length) errors.pay_methods = 'Choose at least one way clients can pay you.';
  return { ok: !Object.keys(errors).length, errors, value: out, address };
}

// ---------------------------------------------------------------- plans and rules

/** none | active | grace (unpaid, still showing for 3 days) | paused. */
export function planStatus(shop, now = new Date()) {
  if (!shop?.plan || !shop.plan_until) return 'none';
  const until = new Date(shop.plan_until).getTime();
  if (until > now.getTime()) return 'active';
  return until > now.getTime() - GRACE_DAYS * DAY ? 'grace' : 'paused';
}
/**
 * Plans run by calendar month (South African time): the last second of the month that `from`
 * falls in. When `from` is itself a month end (already paid to then), it gives the next month's end.
 */
export function monthEndAfter(from) {
  const t = new Date(new Date(from).getTime() + 60000 + 2 * HOUR); // a minute on, read as South African time
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 1) - 2 * HOUR - 1000);
}

/** A product shop whose boost is paid (or within the 3 days' grace). */
export const isBoosted = (shop, now = new Date()) => shop?.kind !== 'salon' && shop?.status === 'approved' && ['featured', 'premium'].includes(shop.plan) && ['active', 'grace'].includes(planStatus(shop, now));
export const takesBookings = (shop, now = new Date()) => shop?.kind === 'salon' && shop.status === 'approved' && ['active', 'grace'].includes(planStatus(shop, now));

/** Salons in the order they advertise: Premium, Featured, Basic, then by name. */
export function sortSalons(shops) {
  return shops.slice().sort((a, b) => (PLAN_RANK[a.plan] ?? 9) - (PLAN_RANK[b.plan] ?? 9) || a.name.localeCompare(b.name));
}

/** Clients may cancel online until 24 hours before. */
export const canClientCancel = (booking, now = new Date()) => booking.status === 'requested' || booking.status === 'booked' && new Date(booking.starts_at).getTime() - now.getTime() >= 24 * HOUR;

/** How many missed bookings at one salon, in 90 days, block a client from booking there. */
export const NO_SHOW_LIMIT = 4;
/** How long the block can last, in days: each salon chooses one (0 = never block). */
export const BLOCK_DAYS = [0, 7, 14, 30, 60, 90];
export const blockDaysOf = (shop) => (BLOCK_DAYS.includes(shop?.no_show_block_days) ? shop.no_show_block_days : 30);

/** That many no-shows at a salon in 90 days: no booking there until `days` after the last (the salon's choice). Returns that date, or null. */
export function blockedUntil(clientBookings, now = new Date(), days = 30) {
  if (!days) return null; // this salon never blocks
  const missed = clientBookings.filter((b) => b.status === 'no_show' && new Date(b.starts_at).getTime() > now.getTime() - 90 * DAY);
  if (missed.length < NO_SHOW_LIMIT) return null;
  const last = Math.max(...missed.map((b) => new Date(b.starts_at).getTime()));
  return last + days * DAY > now.getTime() ? new Date(last + days * DAY) : null;
}

/** A booking today or tomorrow, for the reminder on Home and in My bookings. */
export function nextReminder(bookings, now = new Date()) {
  const today = sast(now).date;
  const tomorrow = sast(now.getTime() + DAY).date;
  return bookings.filter((b) => b.status === 'booked' && new Date(b.starts_at) > now && [today, tomorrow].includes(sast(b.starts_at).date))
    .sort((a, b) => a.starts_at.localeCompare(b.starts_at))[0] ?? null;
}

/** Checks a service the salon types. */
export function checkService({ name, category, minutes, price, note = '', description = '', priceType = 'fixed', afterMinutes = 0, options = [], addons = [], stylistIds = null, bookable = true, photos = [] }) {
  const errors = {};
  const title = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (title.length < 2 || title.length > 60) errors.name = 'Name the service (2 to 60 characters).';
  if (!SERVICE_CATEGORIES.includes(category)) errors.category = 'Choose a type.';
  const opts = checkExtras(options, { what: 'option', minMinutes: 15 });
  if (!opts.ok) errors.options = opts.error;
  const adds = checkExtras(addons, { what: 'add-on', minMinutes: 0 });
  if (!adds.ok) errors.addons = adds.error;
  const hasOptions = opts.ok && opts.value.length > 0;
  const type = PRICE_TYPES.some((t) => t.id === priceType) ? priceType : 'fixed';
  // With options, the service's own time and price are the smallest option's.
  let mins = Number(minutes);
  let cents = type === 'free' ? 0 : readRand(price);
  if (hasOptions) {
    mins = Math.min(...opts.value.map((o) => o.minutes));
    cents = Math.min(...opts.value.map((o) => o.price_cents));
  } else {
    if (!Number.isInteger(mins) || mins < 15 || mins > 600 || mins % 15) errors.minutes = 'Choose how long it takes.';
    if (cents === null) errors.price = 'Enter the price in rand, like 350.';
  }
  if (String(note).trim().length > 80) errors.note = 'Keep it under 80 characters.';
  const about = String(description ?? '').trim();
  if (about.length > 300) errors.description = 'Keep it under 300 characters.';
  const after = AFTER_MINUTES.includes(Number(afterMinutes)) ? Number(afterMinutes) : 0;
  const who = Array.isArray(stylistIds) && stylistIds.length ? stylistIds.slice(0, 15) : null;
  return { ok: !Object.keys(errors).length, errors, value: {
    name: title, category, minutes: mins, price_cents: cents, note: String(note).trim(), description: about, price_type: type,
    after_minutes: after, options: opts.value ?? [], addons: adds.value ?? [], stylist_ids: who, bookable: !!bookable, photos: (photos ?? []).slice(0, MAX_SERVICE_PHOTOS),
  } };
}

export function checkClientName(name) {
  const n = String(name ?? '').trim().replace(/\s+/g, ' ');
  return n.length >= 2 && n.length <= 40 ? { ok: true, value: n } : { ok: false, error: 'Enter your name (2 to 40 letters) so the salon knows who is coming.' };
}

const fail = (message, code = '22023') => { throw { code, message }; };

// ---------------------------------------------------------------- Demo (this browser)

export const SALON_KEY = 'pluger.salon.v1';
const SEED = {
  services: [
    ['svc-knotless', 'shop-nandi', 'Knotless braids, medium', 'Braids', 300, 65000, 'Hair included'],
    ['svc-cornrows', 'shop-nandi', 'Cornrows (straight back)', 'Braids', 90, 20000, 'Own hair'],
    ['svc-silk', 'shop-nandi', 'Silk press', 'Natural hair', 120, 35000, 'Wash included'],
    ['svc-gel', 'shop-nandi', 'Gel nails, hands', 'Nails', 60, 25000, 'One colour'],
    ['svc-lash', 'shop-nandi', 'Lash extensions, classic', 'Lashes and brows', 90, 30000, 'Refill R180'],
    ['svc-fade', 'shop-kasicuts', 'Fade and line-up', 'Barber', 45, 12000, ''],
    ['svc-chiskop', 'shop-kasicuts', 'Chiskop (clean shave)', 'Barber', 30, 8000, ''],
    ['svc-beard', 'shop-kasicuts', 'Beard trim', 'Barber', 30, 6000, ''],
  ].map(([id, shop_id, name, category, minutes, price_cents, note]) => ({ id, shop_id, name, category, minutes, price_cents, note, hidden: false, created_at: '2026-12-01T08:00:00Z',
    description: '', photos: [], price_type: 'fixed', after_minutes: 0, options: [], addons: [], stylist_ids: null, bookable: true,
    ...(id === 'svc-knotless' ? { name: 'Knotless braids', note: '', minutes: 240, price_cents: 55000, price_type: 'from', after_minutes: 15,
      description: 'Wash, part and braid. Bring your own hair or add it below. Lasts 6 to 8 weeks.',
      options: [{ name: 'Short (shoulder)', minutes: 240, price_cents: 55000 }, { name: 'Medium (mid-back)', minutes: 300, price_cents: 65000 }, { name: 'Long (waist)', minutes: 360, price_cents: 80000 }],
      addons: [{ name: 'Hair included', minutes: 0, price_cents: 15000 }, { name: 'Wash and blow-dry', minutes: 30, price_cents: 8000 }],
      stylist_ids: ['sty-nandi', 'sty-zinhle'] } : {}) })),
  stylists: [['sty-nandi', 'shop-nandi', 'Nandi'], ['sty-zinhle', 'shop-nandi', 'Zinhle'], ['sty-palesa', 'shop-nandi', 'Palesa'], ['sty-tumi', 'shop-kasicuts', 'Tumi']]
    .map(([id, shop_id, name]) => ({ id, shop_id, name, created_at: '2026-12-01T08:00:00Z' })),
};

export function createDemoSalon(store = globalThis.localStorage, { clock = () => new Date() } = {}) {
  const market = createDemoMarket(store);
  const load = () => {
    try { const d = JSON.parse(store.getItem(SALON_KEY) ?? 'null'); if (d?.services) return d; } catch { /* start again */ }
    return { services: structuredClone(SEED.services), stylists: structuredClone(SEED.stylists), bookings: [], payments: [], addresses: { 'shop-nandi': { street: '1123 Vilakazi Street', landmark: 'Blue gate, next to the spaza shop', lat: -26.23837, lng: 27.90826 } },
      prices: { basic: 19900, featured: 39900, premium: 79900, boost_featured: 14900, boost_premium: 29900, boost_changed_at: null, featured_spots: 10, premium_spots: 3, test_payments: true, changed_at: null } };
  };
  const save = (d) => store.setItem(SALON_KEY, JSON.stringify(d));
  const id = (p) => `${p}-${crypto.randomUUID()}`;
  const nowIso = () => clock().toISOString();
  const ownShop = async (userId) => { const s = await market.myShop(userId); return s; };
  const mustOwn = async (userId, shopId) => { const s = await market.getShop(shopId); if (!s || s.owner_id !== userId) fail('Not your salon', '42501'); return s; };
  const priceOf = (d, plan, shop) => pricesFor(d.prices, shop)[plan] ?? null;
  const changedAt = (d, shop) => (shop?.kind === 'salon' ? d.prices.changed_at : d.prices.boost_changed_at);

  const api = {
    async salonDetails(shopId, viewerId = null) {
      const d = load();
      const shop = await market.getShop(shopId);
      const own = shop?.owner_id === viewerId;
      return {
        services: d.services.filter((s) => s.shop_id === shopId && (own || !s.hidden)).sort((a, b) => a.created_at.localeCompare(b.created_at)),
        stylists: d.stylists.filter((s) => s.shop_id === shopId).sort((a, b) => a.name.localeCompare(b.name)),
      };
    },
    async listSalons() {
      return sortSalons((await market.allShops()).filter((s) => takesBookings(s, clock())));
    },
    async listBoosted() {
      return sortSalons((await market.allShops()).filter((s) => isBoosted(s, clock())));
    },
    async searchSalons(q) {
      const words = String(q ?? '').trim().toLowerCase();
      if (words.length < 2) return [];
      const d = load();
      const hit = new Set(d.services.filter((s) => !s.hidden && (s.name.toLowerCase().includes(words) || s.category.toLowerCase().includes(words))).map((s) => s.shop_id));
      return sortSalons((await market.allShops()).filter((s) => takesBookings(s, clock()) && (hit.has(s.id) || s.name.toLowerCase().includes(words))));
    },
    async freeTimes(serviceId, day, stylistId = null, { option = null, addons = [], isPrivate = false } = {}) {
      const d = load();
      const sv = d.services.find((s) => s.id === serviceId && !s.hidden && s.bookable !== false);
      if (!sv) return [];
      const shop = await market.getShop(sv.shop_id);
      if (!takesBookings(shop, clock())) return [];
      if ((isPrivate && !shop.private_on) || (!isPrivate && shop.serve_salon === false)) return [];
      let q;
      try { q = quoteService(sv, option, addons); } catch { return []; }
      return freeTimes({ hours: hoursOf(shop), day, minutes: q.minutes, after: sv.after_minutes ?? 0, allowed: sv.stylist_ids ?? null, noticeDays: isPrivate ? (shop.private_notice_days ?? 2) : 0,
        stylists: d.stylists.filter((s) => s.shop_id === shop.id), bookings: d.bookings.filter((b) => b.shop_id === shop.id), wanted: stylistId, now: clock() });
    },
    async book(userId, { serviceId, startsAt, stylistId = null, name, note = '', option = null, addons = [], isPrivate = false, place = '' }) {
      if (!userId) fail('Log in to book', '42501');
      const who = checkClientName(name);
      if (!who.ok) fail(who.error);
      if (String(note).length > 140) fail('Keep the note under 140 characters');
      const d = load();
      const sv = d.services.find((s) => s.id === serviceId && !s.hidden);
      if (!sv) fail('This service is no longer offered');
      if (sv.bookable === false) fail('This service can\'t be booked online. Call the salon');
      const shop = await market.getShop(sv.shop_id);
      const now = clock();
      if (!takesBookings(shop, now)) fail('This salon is not taking bookings on Pluger right now');
      if (shop.owner_id === userId) fail('You can\'t book your own salon. Use "Block a time" instead');
      const start = new Date(startsAt);
      let where = String(place ?? '').trim();
      if (isPrivate) {
        if (!shop.private_on) fail('This salon doesn\'t do private sessions');
        const atClient = (shop.private_where ?? 'client') === 'client';
        if (atClient && (where.length < 5 || where.length > 160)) fail('Enter the address for your private session');
        if (!atClient) where = '';
        const notice = shop.private_notice_days ?? 2;
        if (start.getTime() < now.getTime() + notice * DAY) fail(`Private sessions need ${notice} days' notice`);
      } else {
        if (shop.serve_salon === false) fail('This salon only does private sessions');
        where = '';
      }
      const q = quoteService(withSpecialService(sv, await runningSpecials(now), now), option, addons, isPrivate ? (shop.private_fee_cents ?? 0) : 0);
      if (start.getTime() < now.getTime() + HOUR) fail('Choose a time at least 1 hour from now');
      if (start.getTime() > now.getTime() + (BOOK_DAYS + 1) * DAY) fail('You can book up to 14 days ahead');
      const local = sast(start);
      if (!startTimes(hoursOf(shop), local.date, q.minutes).includes(local.time)) fail('The salon is closed then. Choose one of the times shown');
      const mine = d.bookings.filter((b) => b.client_id === userId);
      const until = blockedUntil(mine.filter((b) => b.shop_id === shop.id), now, blockDaysOf(shop));
      if (until) fail(`You missed ${NO_SHOW_LIMIT} bookings at this salon without cancelling, so you can book here again from ${sast(until).d} ${MONTHS[sast(until).m]}`);
      const coming = mine.filter((b) => ['booked', 'requested'].includes(b.status) && new Date(b.starts_at) > now);
      if (coming.length >= 10) fail('You have 10 bookings coming up. Wait for one to pass first');
      if (coming.filter((b) => b.shop_id === shop.id).length >= 3) fail('You have 3 bookings coming up at this salon already');
      const end = new Date(start.getTime() + q.minutes * 60000);
      const busyEnd = new Date(end.getTime() + (sv.after_minutes ?? 0) * 60000);
      const pick = pickStylist(d.stylists.filter((s) => s.shop_id === shop.id), d.bookings.filter((b) => b.shop_id === shop.id), stylistId, start, busyEnd, sv.stylist_ids ?? null);
      if (!pick.ok) fail('Someone just booked that time. Choose another');
      const booking = { id: id('bk'), shop_id: shop.id, service_id: sv.id, stylist_id: pick.stylist?.id ?? null, client_id: userId, client_name: who.value, service_name: sv.name, stylist_name: pick.stylist?.name ?? '',
        minutes: q.minutes, price_cents: q.price_cents, starts_at: start.toISOString(), ends_at: end.toISOString(), busy_until: busyEnd.toISOString(), note: String(note).trim(),
        status: isPrivate ? 'requested' : 'booked', option_name: q.option_name, addon_names: q.addon_names, kind: isPrivate ? 'private' : 'salon', place: where, fee_cents: q.fee_cents, cancelled_by: null, created_at: nowIso() };
      d.bookings.push(booking);
      save(d);
      return booking.id;
    },
    async answerRequest(userId, bookingId, accept) {
      const d = load();
      const b = d.bookings.find((x) => x.id === bookingId);
      if (!b) fail('Booking not found');
      await mustOwn(userId, b.shop_id);
      if (b.status !== 'requested') fail('This request was already answered');
      b.status = accept ? 'booked' : 'declined';
      save(d);
    },
    async getAddress(shopId, userId) {
      const d = load();
      const shop = await market.getShop(shopId);
      const booked = d.bookings.some((b) => b.shop_id === shopId && b.client_id === userId && ['booked', 'arrived'].includes(b.status));
      return shop?.owner_id === userId || booked ? (d.addresses?.[shopId] ?? null) : null;
    },
    async saveDetails(userId, shopId, fields, address) {
      await mustOwn(userId, shopId);
      const d = load();
      d.addresses = { ...(d.addresses ?? {}), [shopId]: address };
      save(d);
      return market.updateShop(shopId, fields);
    },
    async getBooking(bookingId, userId) {
      const b = load().bookings.find((x) => x.id === bookingId);
      if (!b) return null;
      const shop = await market.getShop(b.shop_id);
      return b.client_id === userId || shop?.owner_id === userId ? { ...b, shop, address: await api.getAddress(b.shop_id, userId) } : null;
    },
    async myBookings(userId) {
      const list = load().bookings.filter((b) => b.client_id === userId).sort((a, b) => b.starts_at.localeCompare(a.starts_at));
      return Promise.all(list.map(async (b) => ({ ...b, shop: await market.getShop(b.shop_id) })));
    },
    async cancelBooking(userId, bookingId) {
      const d = load();
      const b = d.bookings.find((x) => x.id === bookingId);
      if (!b) fail('Booking not found');
      const shop = await market.getShop(b.shop_id);
      if (shop.owner_id === userId) {
        if (b.status === 'blocked') { d.bookings = d.bookings.filter((x) => x !== b); save(d); return; }
        if (!['booked', 'requested'].includes(b.status)) fail(`This booking is ${b.status.replace('_', ' ')}`);
        Object.assign(b, { status: 'cancelled', cancelled_by: 'salon' });
      } else {
        if (b.client_id !== userId) fail('Not your booking', '42501');
        if (!['booked', 'requested'].includes(b.status)) fail(`This booking is ${b.status.replace('_', ' ')}`);
        if (b.status === 'booked' && !canClientCancel(b, clock())) fail(`It's less than 24 hours before, so cancel by calling the salon on ${shop.phone}`);
        Object.assign(b, { status: 'cancelled', cancelled_by: 'client' });
      }
      save(d);
    },
    async markBooking(userId, bookingId, status) {
      const d = load();
      const b = d.bookings.find((x) => x.id === bookingId);
      if (!b) fail('Booking not found');
      await mustOwn(userId, b.shop_id);
      if (!['booked', 'arrived', 'no_show'].includes(status) || !['booked', 'arrived', 'no_show'].includes(b.status)) fail('This booking can\'t be changed');
      if (status !== 'booked' && new Date(b.starts_at).getTime() > clock().getTime() + HOUR) fail('You can mark this from an hour before the time');
      b.status = status;
      save(d);
    },
    async blockTime(userId, { startsAt, minutes, stylistId = null, note = '' }) {
      const shop = await ownShop(userId);
      if (shop?.kind !== 'salon') fail('Only salons can block times', '42501');
      const mins = Number(minutes);
      if (!(mins >= 15 && mins <= 720)) fail('Choose 15 minutes to 12 hours');
      const d = load();
      const st = d.stylists.find((s) => s.id === stylistId && s.shop_id === shop.id) ?? null;
      if (stylistId && !st) fail('Choose one of your stylists');
      const start = new Date(startsAt);
      d.bookings.push({ id: id('bk'), shop_id: shop.id, service_id: null, stylist_id: st?.id ?? null, client_id: null, client_name: '', service_name: 'Blocked', stylist_name: st?.name ?? '', minutes: mins, price_cents: 0, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + mins * 60000).toISOString(), note: String(note).trim().slice(0, 140), status: 'blocked', cancelled_by: null, created_at: nowIso() });
      save(d);
    },
    async salonBookings(userId, shopId, fromIso, toIso) {
      await mustOwn(userId, shopId);
      return load().bookings.filter((b) => b.shop_id === shopId && b.starts_at >= fromIso && b.starts_at < toIso).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
    },
    async saveService(userId, shopId, serviceId, value) {
      await mustOwn(userId, shopId);
      const d = load();
      if (serviceId) Object.assign(d.services.find((s) => s.id === serviceId && s.shop_id === shopId) ?? fail('Service not found'), value);
      else {
        if (d.services.filter((s) => s.shop_id === shopId).length >= 40) fail('A salon can list up to 40 services');
        d.services.push({ id: id('svc'), shop_id: shopId, hidden: false, created_at: nowIso(), ...value });
      }
      save(d);
    },
    async removeService(userId, shopId, serviceId) {
      await mustOwn(userId, shopId);
      const d = load();
      d.services = d.services.filter((s) => !(s.id === serviceId && s.shop_id === shopId));
      save(d);
    },
    async addStylist(userId, shopId, name) {
      await mustOwn(userId, shopId);
      const n = String(name ?? '').trim();
      if (n.length < 1 || n.length > 30) fail('Enter a name (up to 30 letters)');
      const d = load();
      if (d.stylists.filter((s) => s.shop_id === shopId).length >= 15) fail('A salon can list up to 15 stylists');
      d.stylists.push({ id: id('sty'), shop_id: shopId, name: n, created_at: nowIso() });
      save(d);
    },
    async removeStylist(userId, shopId, stylistId) {
      await mustOwn(userId, shopId);
      const d = load();
      d.stylists = d.stylists.filter((s) => !(s.id === stylistId && s.shop_id === shopId));
      d.bookings.forEach((b) => { if (b.stylist_id === stylistId) b.stylist_id = null; });
      save(d);
    },
    async setSalon(userId, shopId, fields) {
      await mustOwn(userId, shopId);
      return market.updateShop(shopId, fields);
    },
    async planPrices() { return { ...load().prices }; },
    async adminSetPlan(shopId, plan) {
      const shop = await market.getShop(shopId);
      if (!shop) fail('Shop not found');
      const salon = shop.kind === 'salon';
      if (!salon && shop.status !== 'approved') fail('Approve the shop first, then boost it');
      if (!plansFor(shop).some((p) => p.id === plan)) fail(salon ? 'Choose Basic, Featured or Premium' : 'A shop boost is Featured or Premium');
      const d = load();
      if (priceOf(d, plan, shop) == null) fail(`Set a price for ${planName(plan)} first`);
      if (plan !== 'basic') {
        const spots = d.prices[`${plan}_spots`];
        const taken = (await market.allShops()).filter((s) => s.id !== shop.id && (s.kind === 'salon') === salon && s.city.trim().toLowerCase() === shop.city.trim().toLowerCase() && (s.plan_requested === plan || (s.plan === plan && planStatus(s, clock()) === 'active'))).length;
        if (taken >= spots) fail(`${planName(plan)} is full in ${shop.city} (${spots} ${salon ? 'salons' : 'shops'})`);
      }
      await market.updateShop(shop.id, { plan_requested: shop.plan === plan && planStatus(shop, clock()) === 'active' ? null : plan });
    },
    /** The owner picks their own plan (a shop: its boost). It waits for payment. */
    async choosePlan(userId, plan) {
      const shop = await ownShop(userId);
      if (!shop) fail('Open a shop first');
      if (shop.status === 'suspended') fail('Your shop is suspended');
      const salon = shop.kind === 'salon';
      if (!salon && shop.status !== 'approved') fail('You can boost your shop once it is approved');
      if (!plansFor(shop).some((p) => p.id === plan)) fail(salon ? 'Choose Basic, Featured or Premium' : 'Choose Featured or Premium');
      const d = load();
      if (priceOf(d, plan, shop) == null) fail('Pluger hasn\'t set a price for this plan yet');
      if (plan !== 'basic') {
        const spots = d.prices[`${plan}_spots`];
        const taken = (await market.allShops()).filter((x) => x.id !== shop.id && (x.kind === 'salon') === salon && x.city.trim().toLowerCase() === shop.city.trim().toLowerCase() && (x.plan_requested === plan || (x.plan === plan && planStatus(x, clock()) === 'active'))).length;
        if (taken >= spots) fail(`${planName(plan)} is full in ${shop.city} (${spots} ${salon ? 'salons' : 'shops'}). Choose another plan for now`);
      }
      await market.updateShop(shop.id, { plan_requested: shop.plan === plan && planStatus(shop, clock()) === 'active' ? null : plan });
    },
    async adminSetKind(shopId, kind) {
      const shop = await market.getShop(shopId);
      await market.updateShop(shopId, { kind, hours: shop.hours ?? (kind === 'salon' ? DEFAULT_HOURS : null) });
    },
    async paid(shopId, how) {
      const d = load();
      const shop = await market.getShop(shopId);
      const plan = shop.plan_requested ?? shop.plan;
      if (!plan) fail('This salon hasn\'t chosen a plan');
      let price = priceOf(d, plan, shop);
      if (price == null) fail('Set a price for this plan first');
      const now = clock();
      if (shop.plan === plan && shop.plan_price_cents != null && planStatus(shop, now) !== 'paused' && changedAt(d, shop) && new Date(changedAt(d, shop)).getTime() > now.getTime() - 30 * DAY) price = shop.plan_price_cents;
      const until = monthEndAfter(Math.max(shop.plan_until ? new Date(shop.plan_until).getTime() : 0, now.getTime())).toISOString();
      await market.updateShop(shopId, { plan, plan_requested: null, plan_until: until, plan_price_cents: price });
      d.payments.unshift({ id: id('pay'), shop_id: shopId, plan, amount_cents: price, method: how, paid_until: until, created_at: nowIso() });
      save(d);
      return until;
    },
    async payPlanTest(userId) {
      if (!load().prices.test_payments) fail('Test payments are off');
      const shop = await ownShop(userId);
      if (!shop) fail('Open a shop first');
      if (!shop.plan_requested && !shop.plan) fail('Pluger has not chosen a plan for you yet');
      return api.paid(shop.id, 'test');
    },
    async planPayments(userId, shopId) {
      await mustOwn(userId, shopId);
      return load().payments.filter((p) => p.shop_id === shopId);
    },
    async setOffer(userId, text) {
      const shop = await ownShop(userId);
      if (!shop) fail('Open a shop first');
      const t = String(text ?? '').trim();
      if (!t) { await market.updateShop(shop.id, { offer_text: '' }); return; }
      if (!(shop.plan === 'premium' && planStatus(shop, clock()) === 'active')) fail('Offers come with Premium');
      if (t.length > 140) fail('Keep the offer under 140 characters');
      if (shop.offer_at && new Date(shop.offer_at).getTime() > clock().getTime() - 7 * DAY) {
        const n = sast(new Date(shop.offer_at).getTime() + 7 * DAY);
        fail(`One offer a week: you can post a new one from ${n.d} ${MONTHS[n.m]}`);
      }
      await market.updateShop(shop.id, { offer_text: t, offer_at: nowIso() });
    },
    async adminSalons() {
      const d = load();
      return (await market.allShops()).filter((s) => s.kind === 'salon' || s.status === 'approved').map((s) => ({ ...s, last_payment: d.payments.find((p) => p.shop_id === s.id) ?? null }));
    },
    async setPlanPrices({ basic, featured, premium, featured_spots, premium_spots }) {
      const d = load();
      const changed = [basic, featured, premium].join() !== [d.prices.basic, d.prices.featured, d.prices.premium].join();
      Object.assign(d.prices, { basic, featured, premium, featured_spots, premium_spots, changed_at: changed ? nowIso() : d.prices.changed_at });
      save(d);
    },
    async setBoostPrices({ featured, premium }) {
      const d = load();
      const changed = [featured, premium].join() !== [d.prices.boost_featured, d.prices.boost_premium].join();
      Object.assign(d.prices, { boost_featured: featured, boost_premium: premium, boost_changed_at: changed ? nowIso() : d.prices.boost_changed_at });
      save(d);
    },
    async markPlanPaid(shopId) { return api.paid(shopId, 'admin'); },
  };
  return api;
}

// ---------------------------------------------------------------- Supabase

const BOOKING_COLUMNS = 'id, shop_id, service_id, stylist_id, client_id, client_name, service_name, stylist_name, minutes, price_cents, starts_at, ends_at, busy_until, note, status, option_name, addon_names, kind, place, fee_cents, cancelled_by, created_at';
const SALON_SHOP = 'id, owner_id, name, about, city, phone, status, demo, logo_path, kind, hours, plan, plan_requested, plan_until, plan_price_cents, offer_text, offer_at, area, whatsapp, serve_salon, private_on, private_where, private_areas, private_fee_cents, private_notice_days, no_show_block_days, pay_methods, extras, created_at';
const rpc = async (name, args) => {
  const client = await getClient();
  const { data, error } = await client.rpc(name, args);
  if (error) throw error;
  return data;
};

const supabaseSalon = {
  async salonDetails(shopId) {
    const client = await getClient();
    const [sv, st] = await Promise.all([
      client.from('salon_services').select('id, shop_id, name, category, minutes, price_cents, note, hidden, description, photos, price_type, after_minutes, options, addons, stylist_ids, bookable, created_at').eq('shop_id', shopId).order('created_at'),
      client.from('salon_stylists').select('id, shop_id, name').eq('shop_id', shopId).order('name'),
    ]);
    if (sv.error) throw sv.error;
    if (st.error) throw st.error;
    return { services: sv.data, stylists: st.data };
  },
  async listSalons() {
    const client = await getClient();
    const { data, error } = await client.from('shops').select(SALON_SHOP).eq('kind', 'salon').eq('status', 'approved')
      .gt('plan_until', new Date(Date.now() - GRACE_DAYS * DAY).toISOString()).limit(60);
    if (error) throw error;
    return sortSalons(data.filter((s) => s.plan));
  },
  async listBoosted() {
    const client = await getClient();
    const { data, error } = await client.from('shops').select(SALON_SHOP).eq('kind', 'shop').eq('status', 'approved').in('plan', ['featured', 'premium'])
      .gt('plan_until', new Date(Date.now() - GRACE_DAYS * DAY).toISOString()).limit(60);
    if (error) throw error;
    return sortSalons(data);
  },
  async searchSalons(q) {
    const words = String(q ?? '').trim().replace(/[%_,()]/g, ' ').trim();
    if (words.length < 2) return [];
    const client = await getClient();
    const { data: hits, error } = await client.from('salon_services').select('shop_id').or(`name.ilike.%${words}%,category.ilike.%${words}%`).limit(200);
    if (error) throw error;
    const ids = [...new Set(hits.map((h) => h.shop_id))];
    const all = await supabaseSalon.listSalons();
    return all.filter((s) => ids.includes(s.id) || s.name.toLowerCase().includes(words.toLowerCase()));
  },
  async freeTimes(serviceId, day, stylistId = null, { option = null, addons = [], isPrivate = false } = {}) {
    const data = await rpc('salon_free_times', { service: serviceId, day, stylist: stylistId, option, addons: addons?.length ? addons : null, private: isPrivate });
    return (data ?? []).map((r) => ({ slot: r.slot, isFree: r.is_free }));
  },
  async book(_userId, { serviceId, startsAt, stylistId = null, name, note = '', option = null, addons = [], isPrivate = false, place = '' }) {
    return rpc('book_salon', { service: serviceId, starts: startsAt, stylist: stylistId, client_name: name, note, option, addons: addons?.length ? addons : null, private: isPrivate, place });
  },
  async answerRequest(_userId, bookingId, accept) { await rpc('answer_salon_request', { booking: bookingId, accept }); },
  async getAddress(shopId) {
    const client = await getClient();
    const { data } = await client.from('salon_addresses').select('street, landmark, lat, lng').eq('shop_id', shopId).maybeSingle();
    return data ?? null;
  },
  async saveDetails(_userId, shopId, fields, address) {
    const client = await getClient();
    const { data: had } = await client.from('salon_addresses').select('shop_id').eq('shop_id', shopId).maybeSingle();
    const { error: e1 } = had
      ? await client.from('salon_addresses').update({ street: address.street, landmark: address.landmark, lat: address.lat ?? null, lng: address.lng ?? null }).eq('shop_id', shopId)
      : await client.from('salon_addresses').insert({ shop_id: shopId, street: address.street, landmark: address.landmark, lat: address.lat ?? null, lng: address.lng ?? null });
    if (e1) throw e1;
    const { data, error } = await client.from('shops').update(fields).eq('id', shopId).select(SALON_SHOP).single();
    if (error) throw error;
    return data;
  },
  async getBooking(bookingId) {
    const client = await getClient();
    const { data, error } = await client.from('salon_bookings').select(`${BOOKING_COLUMNS}, shop:shops(${SALON_SHOP})`).eq('id', bookingId).maybeSingle();
    if (error) throw error;
    return data ? { ...data, address: await supabaseSalon.getAddress(data.shop_id) } : data;
  },
  async myBookings(userId) {
    const client = await getClient();
    const { data, error } = await client.from('salon_bookings').select(`${BOOKING_COLUMNS}, shop:shops(${SALON_SHOP})`).eq('client_id', userId).order('starts_at', { ascending: false }).limit(100);
    if (error) throw error;
    return data;
  },
  async cancelBooking(_userId, bookingId) { await rpc('cancel_salon_booking', { booking: bookingId }); },
  async markBooking(_userId, bookingId, status) { await rpc('mark_salon_booking', { booking: bookingId, new_status: status }); },
  async blockTime(_userId, { startsAt, minutes, stylistId = null, note = '' }) { await rpc('block_salon_time', { starts: startsAt, minutes: Number(minutes), stylist: stylistId, note }); },
  async salonBookings(_userId, shopId, fromIso, toIso) {
    const client = await getClient();
    const { data, error } = await client.from('salon_bookings').select(BOOKING_COLUMNS).eq('shop_id', shopId).gte('starts_at', fromIso).lt('starts_at', toIso).order('starts_at').limit(500);
    if (error) throw error;
    return data;
  },
  async saveService(_userId, shopId, serviceId, value) {
    const client = await getClient();
    const { error } = serviceId
      ? await client.from('salon_services').update(value).eq('id', serviceId)
      : await client.from('salon_services').insert({ shop_id: shopId, ...value });
    if (error) throw error;
  },
  async removeService(_userId, _shopId, serviceId) {
    const client = await getClient();
    const { error } = await client.from('salon_services').delete().eq('id', serviceId);
    if (error) throw error;
  },
  async addStylist(_userId, shopId, name) {
    const client = await getClient();
    const { error } = await client.from('salon_stylists').insert({ shop_id: shopId, name: String(name ?? '').trim() });
    if (error) throw error;
  },
  async removeStylist(_userId, _shopId, stylistId) {
    const client = await getClient();
    const { error } = await client.from('salon_stylists').delete().eq('id', stylistId);
    if (error) throw error;
  },
  async setSalon(_userId, shopId, fields) {
    const client = await getClient();
    const { data, error } = await client.from('shops').update(fields).eq('id', shopId).select(SALON_SHOP).single();
    if (error) throw error;
    return data;
  },
  async planPrices() {
    const p = await rpc('salon_plan_prices', {});
    return p ?? {};
  },
  async adminSetPlan(shopId, plan) { await rpc('admin_set_salon_plan', { shop: shopId, new_plan: plan }); },
  async adminSetKind(shopId, kind) { await rpc('admin_set_shop_kind', { shop: shopId, new_kind: kind }); },
  async choosePlan(_userId, plan) { await rpc('choose_salon_plan', { new_plan: plan }); },
  async payPlanTest() { return rpc('pay_salon_plan_test', {}); },
  async planPayments(_userId, shopId) {
    const client = await getClient();
    const { data, error } = await client.from('salon_plan_payments').select('id, shop_id, plan, amount_cents, method, paid_until, created_at').eq('shop_id', shopId).order('created_at', { ascending: false }).limit(24);
    if (error) throw error;
    return data;
  },
  async setOffer(_userId, text) { await rpc('set_salon_offer', { offer: text }); },
  async adminSalons() {
    const client = await getClient();
    const [{ data: shops, error }, { data: pays, error: e2 }] = await Promise.all([
      client.from('shops').select(SALON_SHOP).or('kind.eq.salon,status.eq.approved').order('name'),
      client.from('salon_plan_payments').select('shop_id, plan, amount_cents, method, paid_until, created_at').order('created_at', { ascending: false }).limit(500),
    ]);
    if (error) throw error;
    if (e2) throw e2;
    return shops.map((s) => ({ ...s, last_payment: pays.find((p) => p.shop_id === s.id) ?? null }));
  },
  async setBoostPrices({ featured, premium }) { await rpc('set_boost_prices', { featured, premium }); },
  async setPlanPrices({ basic, featured, premium, featured_spots, premium_spots }) {
    await rpc('set_salon_plan_prices', { basic, featured, premium, featured_spots, premium_spots });
  },
  async markPlanPaid(shopId) { return rpc('mark_salon_plan_paid', { shop: shopId }); },
};

let demo = null;
const use = () => (isConfigured() ? supabaseSalon : (demo ??= createDemoSalon()));

/** A salon's services and stylists. Services on this week's special carry special_pct. */
export async function salonDetails(shopId, viewerId) {
  const [details, specials] = await Promise.all([use().salonDetails(shopId, viewerId), runningSpecials()]);
  return specials.length ? { ...details, services: details.services.map((s) => withSpecialService(s, specials)) } : details;
}
export const listSalons = () => use().listSalons();
/** Product shops with a paid boost, Premium first. */
export const listBoosted = () => use().listBoosted();
export const searchSalons = (q) => use().searchSalons(q);
export const getFreeTimes = (serviceId, day, stylistId, choice) => use().freeTimes(serviceId, day, stylistId, choice);
export const answerRequest = (userId, bookingId, accept) => use().answerRequest(userId, bookingId, accept);
export const getSalonAddress = (shopId, userId) => use().getAddress(shopId, userId);
export const saveSalonDetails = (userId, shopId, fields, address) => use().saveDetails(userId, shopId, fields, address);
export const bookSalon = (userId, booking) => use().book(userId, booking);
export const getBooking = (bookingId, userId) => use().getBooking(bookingId, userId);
export const myBookings = (userId) => use().myBookings(userId);
export const cancelBooking = (userId, bookingId) => use().cancelBooking(userId, bookingId);
export const markBooking = (userId, bookingId, status) => use().markBooking(userId, bookingId, status);
export const blockTime = (userId, block) => use().blockTime(userId, block);
export const salonBookings = (userId, shopId, fromIso, toIso) => use().salonBookings(userId, shopId, fromIso, toIso);
export const saveService = (userId, shopId, serviceId, value) => use().saveService(userId, shopId, serviceId, value);
export const removeService = (userId, shopId, serviceId) => use().removeService(userId, shopId, serviceId);
export const addStylist = (userId, shopId, name) => use().addStylist(userId, shopId, name);
export const removeStylist = (userId, shopId, stylistId) => use().removeStylist(userId, shopId, stylistId);
export const setSalon = (userId, shopId, fields) => use().setSalon(userId, shopId, fields);
export const planPrices = () => use().planPrices();
export const adminSetPlan = (shopId, plan) => use().adminSetPlan(shopId, plan);
export const adminSetKind = (shopId, kind) => use().adminSetKind(shopId, kind);
/** The owner chooses their advert plan (a shop: its boost); it waits for payment. */
export const choosePlan = (userId, plan) => use().choosePlan(userId, plan);
export const payPlanTest = (userId) => use().payPlanTest(userId);
export const planPayments = (userId, shopId) => use().planPayments(userId, shopId);
export const setOffer = (userId, text) => use().setOffer(userId, text);
export const adminSalons = () => use().adminSalons();
export const setPlanPrices = (prices) => use().setPlanPrices(prices);
/** Admin: the monthly prices of a shop boost (Featured, Premium); null = not offered yet. */
export const setBoostPrices = (prices) => use().setBoostPrices(prices);
export const markPlanPaid = (shopId) => use().markPlanPaid(shopId);

/** Numbers for the salon owner's menu and dashboard. */
export async function salonMenuCounts(userId) {
  const { myShop: mine, shopProducts } = await import('./api.js');
  const { shopStats } = await import('./reviews.js');
  const shop = await mine(userId);
  if (!shop) return {};
  const today = bookingDays(new Date(), 1)[0].date;
  const [details, bookings, stats, products] = await Promise.all([
    salonDetails(shop.id, userId).catch(() => ({ services: [], stylists: [] })),
    salonBookings(userId, shop.id, sastMoment(today, '00:00').toISOString(), sastMoment(today, '23:59').toISOString()).catch(() => []),
    shopStats(shop.id).catch(() => null),
    shopProducts(shop.id).catch(() => []),
  ]);
  return {
    today: bookings.filter((b) => ['booked', 'arrived', 'requested'].includes(b.status)).length,
    services: details.services.length, stylists: details.stylists.length,
    plan: planStatus(shop) === 'none' ? '' : planName(shop.plan), reviews: Number(stats?.reviews ?? 0), products: products.length,
  };
}
