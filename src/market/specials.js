// Weekly specials. A shop or salon owner takes a percentage off products or services for
// one week; the shop page then opens with a poster. A special always ends on Sunday at
// 23:59 (South African time) and the prices go back by themselves.
//
// The whole feature is switched on by an admin ("Put weekly specials online"). While it
// is off, owners cannot start a special and buyers see normal prices.
//
// Prices are worked out the same way here and in the database (place_order, book_salon):
// the price in cents, less the percentage, rounded to the nearest cent.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const MIN_PERCENT = 5;
export const MAX_PERCENT = 70;
export const PERCENT_CHOICES = [10, 20, 30, 40, 50];
export const LINE_MAX = 24;
export const DEFAULT_LEFT = 'Weekly special';
export const SPECIALS_KEY = 'pluger.specials.v1';
const SAST = 2 * 3600000;
const DAY = 86400000;

const fail = (message) => { throw { code: '22023', message }; };

/** The Monday 00:00 (SAST) of the week `now` is in, as a Date. */
export function weekStart(now = new Date()) {
  const local = new Date(new Date(now).getTime() + SAST);
  const sinceMonday = (local.getUTCDay() + 6) % 7;
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - sinceMonday) - SAST);
}

/** When a special started now, or for next week, runs: until Sunday 23:59:59 SAST. */
export function specialWeek(now = new Date(), nextWeek = false) {
  const monday = weekStart(now).getTime();
  return nextWeek
    ? { starts_at: new Date(monday + 7 * DAY).toISOString(), ends_at: new Date(monday + 14 * DAY - 1000).toISOString() }
    : { starts_at: new Date(now).toISOString(), ends_at: new Date(monday + 7 * DAY - 1000).toISOString() };
}

/** The special price in cents. */
export const specialPrice = (cents, percent) => (percent ? Math.round(cents * (100 - percent) / 100) : cents);

export const isRunning = (special, now = new Date()) => Boolean(special)
  && new Date(special.starts_at).getTime() <= new Date(now).getTime() && new Date(now).getTime() <= new Date(special.ends_at).getTime();
export const isComing = (special, now = new Date()) => Boolean(special) && new Date(special.starts_at).getTime() > new Date(now).getTime();

/** The percent off this product right now, or 0. */
export function productPercent(special, product, now = new Date()) {
  if (!isRunning(special, now) || special.shop_id !== product.shop_id) return 0;
  return special.everything || (special.product_ids ?? []).includes(product.id) ? special.percent : 0;
}
/** The percent off this salon service right now, or 0. Free services are never "on special". */
export function servicePercent(special, service, now = new Date()) {
  if (!isRunning(special, now) || special.shop_id !== service.shop_id || service.price_type === 'free') return 0;
  return special.everything || (special.service_ids ?? []).includes(service.id) ? special.percent : 0;
}

/** A product as buyers see it: the special price, with the normal one kept as `was_cents`. */
export function withSpecialPrice(product, specials, now = new Date()) {
  if (!product) return product;
  const special = specials.find((s) => s.shop_id === product.shop_id);
  const percent = productPercent(special, product, now);
  return percent ? { ...product, was_cents: product.price_cents, price_cents: specialPrice(product.price_cents, percent), special_pct: percent } : product;
}
export const withSpecialService = (service, specials, now = new Date()) => {
  const percent = servicePercent(specials.find((s) => s.shop_id === service.shop_id), service, now);
  return percent ? { ...service, special_pct: percent } : service;
};

/** "2 days 14 h left", "5 h left" or "Ends in under an hour". */
export function timeLeft(special, now = new Date()) {
  const ms = new Date(special.ends_at).getTime() - new Date(now).getTime();
  if (ms <= 0) return 'Ended';
  const hours = Math.floor(ms / 3600000);
  if (hours < 1) return 'Ends in under an hour';
  const days = Math.floor(hours / 24);
  return days ? `${days} day${days === 1 ? '' : 's'} ${hours % 24} h left` : `${hours} h left`;
}
/** "1–7 Dec" for the week the special ends in. */
export function weekText(special) {
  const end = new Date(new Date(special.ends_at).getTime() + SAST);
  const start = new Date(end.getTime() - 6 * DAY);
  const month = (d) => d.toLocaleDateString('en-ZA', { month: 'short', timeZone: 'UTC' });
  return start.getUTCMonth() === end.getUTCMonth()
    ? `${start.getUTCDate()}–${end.getUTCDate()} ${month(end)}`
    : `${start.getUTCDate()} ${month(start)} – ${end.getUTCDate()} ${month(end)}`;
}

/**
 * Checks what the owner entered.
 * @returns {{ ok: boolean, errors: object, value: object }}
 */
export function checkSpecial({ percent, everything = true, productIds = [], serviceIds = [], poster = null, left = '', right = '', nextWeek = false }) {
  const errors = {};
  const pct = Number(String(percent ?? '').trim().replace(/%$/, ''));
  if (!Number.isInteger(pct) || pct < MIN_PERCENT || pct > MAX_PERCENT) errors.percent = `Enter a whole number from ${MIN_PERCENT} to ${MAX_PERCENT}.`;
  const products = [...new Set(productIds)]; const services = [...new Set(serviceIds)];
  if (!everything && products.length + services.length === 0) errors.items = 'Tick at least one, or choose Everything.';
  const l = String(left ?? '').trim().replace(/\s+/g, ' '); const r = String(right ?? '').trim().replace(/\s+/g, ' ');
  if (l.length > LINE_MAX) errors.left = `Keep it to ${LINE_MAX} letters.`;
  if (r.length > LINE_MAX) errors.right = `Keep it to ${LINE_MAX} letters.`;
  return {
    ok: Object.keys(errors).length === 0, errors,
    value: { percent: pct, everything: Boolean(everything), product_ids: everything ? [] : products, service_ids: everything ? [] : services,
      poster: poster || null, line_left: l || DEFAULT_LEFT, line_right: r || `${pct}% off is live`, nextWeek: Boolean(nextWeek) },
  };
}

// ---------------------------------------------------------------- demo
export function createDemoSpecials(store = globalThis.localStorage, { clock = () => new Date() } = {}) {
  const load = () => {
    try {
      const d = JSON.parse(store.getItem(SPECIALS_KEY) ?? 'null');
      if (d && typeof d === 'object' && d.specials) return d;
    } catch { /* start again */ }
    return { on: false, specials: {} };
  };
  const save = (d) => store.setItem(SPECIALS_KEY, JSON.stringify(d));
  return {
    async isOn() { return load().on; },
    async setOn(on, { admin = false } = {}) {
      if (!admin) throw { code: '42501', message: 'Admins only' };
      const d = load(); d.on = Boolean(on); save(d);
    },
    /** Every special that has not ended (running now or coming next week). Empty while the feature is off. */
    async list() {
      const d = load();
      if (!d.on) return [];
      return Object.values(d.specials).filter((s) => new Date(s.ends_at).getTime() >= clock().getTime());
    },
    async mine(shopId) {
      const s = load().specials[shopId];
      return s && new Date(s.ends_at).getTime() >= clock().getTime() ? s : null;
    },
    async save(shop, value) {
      const d = load();
      if (!d.on) fail('Weekly specials are not open yet');
      if (shop?.status !== 'approved') fail('Your shop must be approved first');
      const { nextWeek, ...rest } = value;
      d.specials[shop.id] = { shop_id: shop.id, ...rest, ...specialWeek(clock(), nextWeek), updated_at: clock().toISOString() };
      save(d);
      return d.specials[shop.id];
    },
    async end(shopId) { const d = load(); delete d.specials[shopId]; save(d); },
  };
}

// ---------------------------------------------------------------- Supabase
const COLUMNS = 'shop_id, percent, everything, product_ids, service_ids, poster, line_left, line_right, starts_at, ends_at';
const supabaseSpecials = {
  async isOn() {
    const client = await getClient();
    const { data } = await client.from('app_settings').select('specials_on').maybeSingle();
    return Boolean(data?.specials_on);
  },
  async setOn(on) {
    const client = await getClient();
    const { error } = await client.rpc('set_specials_on', { turn_on: Boolean(on) });
    if (error) throw error;
  },
  async list() {
    if (!(await this.isOn())) return [];
    const client = await getClient();
    const { data, error } = await client.from('shop_specials').select(COLUMNS).gte('ends_at', new Date().toISOString());
    if (error) throw error;
    return data ?? [];
  },
  async mine(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('shop_specials').select(COLUMNS).eq('shop_id', shopId).gte('ends_at', new Date().toISOString()).maybeSingle();
    if (error) throw error;
    return data;
  },
  async save(shop, value) {
    const client = await getClient();
    const { error } = await client.rpc('save_shop_special', {
      shop: shop.id, pct: value.percent, every: value.everything, products: value.product_ids, services: value.service_ids,
      poster_path: value.poster, left_text: value.line_left, right_text: value.line_right, next_week: value.nextWeek,
    });
    if (error) throw error;
    return this.mine(shop.id);
  },
  async end(shopId) {
    const client = await getClient();
    const { error } = await client.rpc('end_shop_special', { shop: shopId });
    if (error) throw error;
  },
};

let backend = null;
const use = () => (backend ??= isConfigured() ? supabaseSpecials : createDemoSpecials());

// Buyers' pages ask for the specials on every product list, so the answer is kept for a minute.
let cache = null;
const forget = () => { cache = null; };
/** Specials that have not ended. Never throws: a failure means "no specials". */
export function listSpecials() {
  if (cache && Date.now() - cache.at < 60000) return cache.value;
  const value = Promise.resolve().then(() => use().list()).catch(() => []);
  cache = { at: Date.now(), value };
  return value;
}
/** Specials running right now. */
export const runningSpecials = async (now = new Date()) => (await listSpecials()).filter((s) => isRunning(s, now));
export const specialsOn = () => Promise.resolve().then(() => use().isOn()).catch(() => false);
export const setSpecialsOn = async (on, options) => { await use().setOn(on, options); forget(); };
export const mySpecial = (shopId) => use().mine(shopId);
export const saveSpecial = async (shop, value) => { const s = await use().save(shop, value); forget(); return s; };
export const endSpecial = async (shopId) => { await use().end(shopId); forget(); };
/** For tests. */
export const resetSpecials = (next = null) => { backend = next; forget(); };
