// Buyer reviews of shops (supabase/018_shop_trust.sql): 1 to 5 stars and an
// optional comment once an order is delivered, one per shop order, editable for
// 7 days. Shown as "Verified buyer", never with the buyer's name. The seller
// answers once and can flag a review; admins hide unfair ones.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const REVIEW_KEY = 'pluger.reviews.v1';
export const EDIT_DAYS = 7;
export const REVIEW_WITHIN_DAYS = 60;
const DAY = 86400000;
const PRODUCT_REVIEW_KEY = 'pluger.product-reviews.v1';
const PRODUCT_REVIEW_COLUMNS = 'id, shop_order_id, product_id, shop_id, reviewer_name, stars, comment, hidden, created_at, updated_at';
const REVIEW_COLUMNS = 'id, shop_order_id, shop_id, reviewer_name, stars, comment, seller_reply, replied_at, flagged, hidden, created_at, updated_at';

export const STAR_WORDS = ['', 'Bad', 'Poor', 'OK', 'Good', 'Great'];

export function checkReview({ stars, comment }) {
  const n = Number(stars);
  const text = String(comment ?? '').trim().replace(/\s+/g, ' ');
  const errors = {};
  if (!Number.isInteger(n) || n < 1 || n > 5) errors.stars = 'Choose 1 to 5 stars.';
  if (text.length > 500) errors.comment = 'Keep it under 500 characters.';
  return { ok: Object.keys(errors).length === 0, errors, value: { stars: n, comment: text } };
}

/** The name a buyer types on their review. */
export function checkReviewName(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 2) return { ok: false, error: 'Type your name.' };
  if (value.length > 80) return { ok: false, error: 'Keep your name under 80 characters.' };
  return { ok: true, value };
}

export function checkReply(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 2 || value.length > 500) return { ok: false, error: 'Write 2 to 500 characters.', value };
  return { ok: true, error: null, value };
}

export function checkFlag(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 5 || value.length > 300) return { ok: false, error: 'Say why in 5 to 300 characters.', value };
  return { ok: true, error: null, value };
}

/** "★★★★☆" for 4 stars. */
export function starsText(stars) {
  const n = Math.max(0, Math.min(5, Math.round(Number(stars) || 0)));
  return '★'.repeat(n) + '☆'.repeat(5 - n);
}

/** "4.5 ★ (12 reviews)", or "No reviews yet". */
export function ratingText(stats) {
  if (!stats?.reviews) return 'No reviews yet';
  return `${Number(stats.rating).toFixed(1)} ★ (${stats.reviews} review${stats.reviews === 1 ? '' : 's'})`;
}

/** Can the buyer write or change a review for this shop order now? */
export function reviewWindow(part, review, now = Date.now()) {
  if (part.status !== 'delivered') return { open: false, why: 'You can review once it is delivered.' };
  if (review) {
    const open = now - Date.parse(review.created_at) <= EDIT_DAYS * DAY;
    return { open, why: open ? null : 'Reviews can be changed for 7 days.' };
  }
  const open = now - Date.parse(part.delivered_at) <= REVIEW_WITHIN_DAYS * DAY;
  return { open, why: open ? null : 'Reviews are written within 60 days of delivery.' };
}

/** "Joined Nov 2026 · 12 orders delivered". */
export function shopFacts(stats) {
  const parts = [];
  if (stats?.since) parts.push(`On Pluger since ${new Date(stats.since).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' })}`);
  parts.push(`${stats?.delivered ?? 0} order${stats?.delivered === 1 ? '' : 's'} delivered`);
  return parts.join(' · ');
}

// ---------------------------------------------------------------- Demo (this browser)

/** "thabo  mokoena" -> "Thabo M." (matches public.short_name in 021). */
export function shortName(fullName) {
  const words = String(fullName ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'A Pluger buyer';
  const first = words[0].charAt(0).toUpperCase() + words[0].slice(1).toLowerCase();
  const last = words.length > 1 ? ` ${words[words.length - 1].charAt(0).toUpperCase()}.` : '';
  return `${first}${last}`.slice(0, 40);
}

/** What a buyer can review on one delivered shop order: the shop, or each product they bought. */
export function reviewTargets(part) {
  const seen = new Set();
  const products = (part.lines ?? []).filter((l) => !seen.has(l.product_id) && seen.add(l.product_id))
    .map((l) => ({ kind: 'product', id: l.product_id, label: l.title }));
  return [{ kind: 'shop', id: part.shop_id, label: part.shop?.name ?? 'the shop' }, ...products];
}

export function createDemoReviews(storage = globalThis.localStorage) {
  const read = (key, fallback) => { try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const load = () => read(REVIEW_KEY, []);
  const save = (list) => storage.setItem(REVIEW_KEY, JSON.stringify(list));
  const findPart = (partId) => {
    for (const o of read('hamba.orders.v1', { orders: [] }).orders ?? []) {
      const part = o.parts.find((p) => p.id === partId);
      if (part) return { order: o, part };
    }
    return {};
  };
  const shopOwner = (shopId) => read('hamba.market.v1', { shops: [] }).shops.find((s) => s.id === shopId)?.owner_id;
  const nameOf = (userId) => shortName(Object.values(read('hamba.demo.v1', { users: {} }).users ?? {}).find((u) => u.id === userId)?.profile?.full_name);
  const publicView = ({ buyer_id, flag_reason, ...r }) => ({ ...r, reviewer_name: r.reviewer_name ?? nameOf(buyer_id) });
  return {
    async leave(partId, stars, comment, userId, name) {
      const { order, part } = findPart(partId);
      if (!part || order.buyer_id !== userId) throw { code: '42501' };
      const check = checkReview({ stars, comment });
      if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
      const list = load();
      const existing = list.find((r) => r.shop_order_id === partId);
      const win = reviewWindow(part, existing);
      if (!win.open) throw { code: '22023', message: win.why };
      const now = new Date().toISOString();
      const nameCheck = checkReviewName(name);
      if (!nameCheck.ok) throw { code: '22023', message: nameCheck.error };
      if (existing) Object.assign(existing, { stars: check.value.stars, comment: check.value.comment, reviewer_name: shortName(nameCheck.value), updated_at: now });
      else list.unshift({ id: crypto.randomUUID(), shop_order_id: partId, shop_id: part.shop_id, buyer_id: userId, reviewer_name: shortName(nameCheck.value), stars: check.value.stars, comment: check.value.comment, seller_reply: '', replied_at: null, flagged: false, flag_reason: '', hidden: false, created_at: now, updated_at: now });
      save(list);
    },
    async forParts(partIds) {
      return load().filter((r) => partIds.includes(r.shop_order_id)).map(publicView);
    },
    async forShop(shopId, limit = 20) {
      return load().filter((r) => r.shop_id === shopId && !r.hidden).slice(0, limit).map(publicView);
    },
    async reply(reviewId, reply, userId) {
      const list = load();
      const r = list.find((x) => x.id === reviewId);
      if (!r || shopOwner(r.shop_id) !== userId) throw { code: '42501' };
      if (r.replied_at) throw { code: '22023', message: 'You already answered this review.' };
      const check = checkReply(reply);
      if (!check.ok) throw { code: '22023', message: check.error };
      Object.assign(r, { seller_reply: check.value, replied_at: new Date().toISOString() });
      save(list);
    },
    async flag(reviewId, reason, userId) {
      const list = load();
      const r = list.find((x) => x.id === reviewId);
      if (!r || shopOwner(r.shop_id) !== userId) throw { code: '42501' };
      const check = checkFlag(reason);
      if (!check.ok) throw { code: '22023', message: check.error };
      Object.assign(r, { flagged: true, flag_reason: check.value });
      save(list);
    },
    async flagged() {
      const shops = read('hamba.market.v1', { shops: [] }).shops;
      return load().filter((r) => r.flagged && !r.hidden).map((r) => ({ ...publicView(r), flag_reason: r.flag_reason, shop_name: shops.find((s) => s.id === r.shop_id)?.name ?? 'Shop' }));
    },
    async decide(reviewId, hide) {
      const list = load();
      const r = list.find((x) => x.id === reviewId);
      if (r) Object.assign(r, { hidden: hide, flagged: false });
      save(list);
    },
    async leaveProduct(partId, productId, stars, comment, userId, name) {
      const { order, part } = findPart(partId);
      if (!part || order.buyer_id !== userId) throw { code: '42501' };
      if (!(part.lines ?? []).some((l) => l.product_id === productId)) throw { code: '42501', message: 'You did not buy this product in this order' };
      const check = checkReview({ stars, comment });
      if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
      const nameCheck = checkReviewName(name);
      if (!nameCheck.ok) throw { code: '22023', message: nameCheck.error };
      const list = read(PRODUCT_REVIEW_KEY, []);
      const existing = list.find((r) => r.shop_order_id === partId && r.product_id === productId);
      const win = reviewWindow(part, existing);
      if (!win.open) throw { code: '22023', message: win.why };
      const now = new Date().toISOString();
      const fields = { stars: check.value.stars, comment: check.value.comment, reviewer_name: shortName(nameCheck.value), updated_at: now };
      if (existing) Object.assign(existing, fields);
      else list.unshift({ id: crypto.randomUUID(), shop_order_id: partId, product_id: productId, shop_id: part.shop_id, buyer_id: userId, hidden: false, created_at: now, ...fields });
      storage.setItem(PRODUCT_REVIEW_KEY, JSON.stringify(list));
    },
    async productForParts(partIds) {
      return read(PRODUCT_REVIEW_KEY, []).filter((r) => partIds.includes(r.shop_order_id)).map(({ buyer_id, ...r }) => r);
    },
    async forProduct(productId, limit = 50) {
      return read(PRODUCT_REVIEW_KEY, []).filter((r) => r.product_id === productId && !r.hidden).slice(0, limit).map(({ buyer_id, ...r }) => r);
    },
    async adminProducts() {
      const m = read('hamba.market.v1', { shops: [], products: [] });
      return read(PRODUCT_REVIEW_KEY, []).map(({ buyer_id, ...r }) => ({ ...r, checked_at: r.checked_at ?? null, product_title: m.products?.find((x) => x.id === r.product_id)?.title ?? 'Product', shop_name: m.shops?.find((x) => x.id === r.shop_id)?.name ?? 'Shop' }));
    },
    async decideProduct(reviewId, hide) {
      const list = read(PRODUCT_REVIEW_KEY, []);
      const r = list.find((x) => x.id === reviewId);
      if (!r) throw { code: '22023', message: 'Review not found' };
      Object.assign(r, { hidden: hide, checked_at: new Date().toISOString() });
      storage.setItem(PRODUCT_REVIEW_KEY, JSON.stringify(list));
    },
    async stats(shopId) {
      const visible = load().filter((r) => r.shop_id === shopId && !r.hidden);
      const shop = read('hamba.market.v1', { shops: [] }).shops.find((s) => s.id === shopId);
      const delivered = (read('hamba.orders.v1', { orders: [] }).orders ?? []).flatMap((o) => o.parts).filter((p) => p.shop_id === shopId && p.status === 'delivered').length;
      return {
        rating: visible.length ? Math.round((visible.reduce((s, r) => s + r.stars, 0) / visible.length) * 10) / 10 : null,
        reviews: visible.length,
        delivered,
        followers: (read('pluger.saved.v1', { follows: [] }).follows ?? []).filter((f) => f.shop_id === shopId).length,
        since: shop?.status === 'approved' ? shop.created_at : null,
      };
    },
  };
}

// ---------------------------------------------------------------- Supabase

const supabaseReviews = {
  async leave(partId, stars, comment, userId, name) {
    const check = checkReview({ stars, comment });
    if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
    const nameCheck = checkReviewName(name);
    if (!nameCheck.ok) throw { code: '22023', message: nameCheck.error };
    const client = await getClient();
    const { error } = await client.rpc('leave_review', { shop_order: partId, stars: check.value.stars, comment: check.value.comment });
    if (error) throw error;
    const named = await client.rpc('set_review_name', { shop_order: partId, name: nameCheck.value });
    if (named.error) throw named.error;
    // Tell the seller. Never blocks the review.
    client.functions.invoke('notify', { body: { event: 'review', shop_order_id: partId } }).catch(() => {});
  },
  async forParts(partIds) {
    if (!partIds.length) return [];
    const client = await getClient();
    const { data, error } = await client.from('shop_reviews').select(REVIEW_COLUMNS).in('shop_order_id', partIds);
    if (error) throw error;
    return data;
  },
  async forShop(shopId, limit = 20) {
    const client = await getClient();
    const { data, error } = await client.from('shop_reviews').select(REVIEW_COLUMNS).eq('shop_id', shopId).eq('hidden', false).order('created_at', { ascending: false }).limit(limit);
    if (error) throw error;
    return data;
  },
  async reply(reviewId, reply, _userId, shopOrderId) {
    const client = await getClient();
    const { error } = await client.rpc('reply_review', { review: reviewId, reply });
    if (error) throw error;
    if (shopOrderId) client.functions.invoke('notify', { body: { event: 'review_reply', shop_order_id: shopOrderId } }).catch(() => {});
  },
  async flag(reviewId, reason) {
    const client = await getClient();
    const { error } = await client.rpc('flag_review', { review: reviewId, reason });
    if (error) throw error;
  },
  async flagged() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_flagged_reviews');
    if (error) throw error;
    return data;
  },
  async decide(reviewId, hide) {
    const client = await getClient();
    const { error } = await client.rpc('decide_review', { review: reviewId, hide });
    if (error) throw error;
  },
  async leaveProduct(partId, productId, stars, comment, _userId, name) {
    const check = checkReview({ stars, comment });
    if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
    const nameCheck = checkReviewName(name);
    if (!nameCheck.ok) throw { code: '22023', message: nameCheck.error };
    const client = await getClient();
    const { error } = await client.rpc('leave_product_review', { shop_order: partId, product: productId, stars: check.value.stars, comment: check.value.comment, name: nameCheck.value });
    if (error) throw error;
  },
  async productForParts(partIds) {
    if (!partIds.length) return [];
    const client = await getClient();
    const { data, error } = await client.from('product_reviews').select(PRODUCT_REVIEW_COLUMNS).in('shop_order_id', partIds);
    if (error) throw error;
    return data;
  },
  async forProduct(productId, limit = 50) {
    const client = await getClient();
    const { data, error } = await client.from('product_reviews').select(PRODUCT_REVIEW_COLUMNS).eq('product_id', productId).eq('hidden', false).order('created_at', { ascending: false }).limit(limit);
    if (error) throw error;
    return data;
  },
  async adminProducts() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_product_reviews');
    if (error) throw error;
    return data ?? [];
  },
  async decideProduct(reviewId, hide) {
    const client = await getClient();
    const { error } = await client.rpc('decide_product_review', { review: reviewId, hide });
    if (error) throw error;
  },
  async stats(shopId) {
    const client = await getClient();
    const { data, error } = await client.rpc('shop_stats', { shop: shopId });
    if (error) throw error;
    return data ?? { rating: null, reviews: 0, delivered: 0, since: null };
  },
};

let demo = null;
const use = () => (isConfigured() ? supabaseReviews : (demo ??= createDemoReviews()));

export const leaveReview = (partId, stars, comment, userId, name) => use().leave(partId, stars, comment, userId, name);
export const reviewsForParts = (partIds) => use().forParts(partIds);
export const shopReviews = (shopId, limit) => use().forShop(shopId, limit);
export const replyReview = (reviewId, reply, userId, shopOrderId) => use().reply(reviewId, reply, userId, shopOrderId);
export const flagReview = (reviewId, reason, userId) => use().flag(reviewId, reason, userId);
export const flaggedReviews = () => use().flagged();
export const decideReview = (reviewId, hide) => use().decide(reviewId, hide);
export const shopStats = (shopId) => use().stats(shopId);
export const leaveProductReview = (partId, productId, stars, comment, userId, name) => use().leaveProduct(partId, productId, stars, comment, userId, name);
export const productReviewsForParts = (partIds) => use().productForParts(partIds);
export const productReviews = (productId, limit) => use().forProduct(productId, limit);

/** Average stars of a list of reviews, to one decimal, or null when there are none. */
export function averageStars(reviews) {
  if (!reviews.length) return null;
  return Math.round((reviews.reduce((sum, r) => sum + r.stars, 0) / reviews.length) * 10) / 10;
}
export const adminProductReviews = () => use().adminProducts();
export const decideProductReview = (reviewId, hide) => use().decideProduct(reviewId, hide);

/** Product reviews an admin should look at: 1 or 2 stars, not checked yet, oldest first. */
export function productReviewsToCheck(list) {
  return list.filter((r) => r.stars <= 2 && !r.checked_at)
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}
