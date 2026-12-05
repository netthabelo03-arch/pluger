// Shops, products, photos and delivery details: everything the marketplace
// screens need. Uses Supabase once config.js is filled in, and sample shops
// kept in this browser (demo mode) until then. Functions throw on failure;
// screens show friendlyAuthError(error).

import { getClient } from '../auth/client.js';
import { isConfigured, SUPABASE_URL } from '../config.js';
import { demoInvited } from '../admin-tools.js';
import { filterProducts, cleanFilters, isLive, soldOutCutoff, stampSoldOut, popularFirst, soldOutTooLong } from './catalog.js';
import { needsReview, canAddProduct } from './review.js';
import { SAMPLE_SHOPS, SAMPLE_PRODUCTS } from './seed.js';
import { shrinkPhoto, blobToDataUrl } from './photos.js';
import { runningSpecials, withSpecialPrice } from './specials.js';

const BUCKET = 'product-photos';
const CHECKS_BUCKET = 'seller-checks';
const CHECK_COLUMNS = 'shop_id, owner_id, id_photo, selfie, stock_photo, checklist, call_notes, decided_by, decided_at, documents_deleted_at, created_at';
const SHOP_COLUMNS = 'id, owner_id, name, about, city, phone, status, invited, demo, logo_path, cover_path, feature_path, feature_kind, feature_start, feature_end, kind, hours, plan, plan_requested, plan_until, plan_price_cents, offer_text, offer_at, area, whatsapp, serve_salon, private_on, private_where, private_areas, private_fee_cents, private_notice_days, pay_methods, extras, created_at';
const PRODUCT_COLUMNS = `id, shop_id, title, description, category, subcategory, audience, options, photo_sides, status, review_note, price_cents, stock, sold_out_at, sold_count, view_count, photos, hidden, created_at, shop:shops!inner(${SHOP_COLUMNS})`;

const VIDEO_BUCKET = 'shop-videos';
export const VIDEO_TYPES = ['video/mp4', 'video/webm', 'video/quicktime'];
export const VIDEO_MAX_BYTES = 25 * 1024 * 1024;
export const VIDEO_MAX_SECONDS = 60;

/** Checks a shop video before upload: type, size and (when known) length. */
export function checkShopVideo({ type, size, seconds = null }) {
  if (!VIDEO_TYPES.includes(type)) return { ok: false, error: 'Choose an MP4, WebM or MOV video.' };
  if (size > VIDEO_MAX_BYTES) return { ok: false, error: 'That video is too big. Choose one under 25 MB.' };
  if (seconds !== null && seconds > VIDEO_MAX_SECONDS + 0.5) return { ok: false, error: 'Trim the video to 1 minute or less.' };
  return { ok: true };
}

/** A saved shop video path as an address the browser can play. */
export function videoUrl(path) {
  if (typeof path !== 'string' || path === '') return '';
  if (path.startsWith('data:') || path.startsWith('blob:') || path.startsWith('https://')) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/${VIDEO_BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

/** A saved photo path as an address the browser can show. */
export function photoUrl(path) {
  if (typeof path !== 'string' || path === '') return '';
  if (path.startsWith('data:') || path.startsWith('https://')) return path;
  return `${SUPABASE_URL}/storage/v1/object/public/${BUCKET}/${path.split('/').map(encodeURIComponent).join('/')}`;
}

// ---------------------------------------------------------------- Supabase

const supabaseMarket = {
  async listProducts(filters, limit = 60) {
    const f = cleanFilters(filters);
    const client = await getClient();
    let query = client.from('products').select(PRODUCT_COLUMNS).eq('hidden', false).eq('status', 'approved').eq('shop.status', 'approved');
    if (f.category) query = query.eq('category', f.category);
    if (f.type) query = query.eq('subcategory', f.type);
    if (f.audience === 'women' || f.audience === 'men') query = query.in('audience', [f.audience, 'unisex']);
    else if (f.audience) query = query.eq('audience', f.audience);
    // Sold-out items are listed for 5 hours after they sell out.
    query = query.or(`stock.gt.0,sold_out_at.is.null,sold_out_at.gt.${soldOutCutoff()}`);
    if (f.min !== null) query = query.gte('price_cents', f.min);
    if (f.max !== null) query = query.lte('price_cents', f.max);
    for (const word of f.q.split(/\s+/).filter(Boolean)) {
      const safe = word.replace(/[%_,().*\\]/g, '');
      if (safe) query = query.or(`title.ilike.%${safe}%,description.ilike.%${safe}%,subcategory.ilike.%${safe}%`);
    }
    if (f.sort === 'popular') query = query.order('sold_count', { ascending: false }).order('view_count', { ascending: false });
    else if (f.sort === 'price-low') query = query.order('price_cents', { ascending: true });
    else if (f.sort === 'price-high') query = query.order('price_cents', { ascending: false });
    query = query.order('created_at', { ascending: false }).limit(limit);
    const { data, error } = await query;
    if (error) throw error;
    return data;
  },
  async clearShopLook(shopId) {
    const client = await getClient();
    const { error } = await client.rpc('admin_clear_shop_look', { shop: shopId });
    if (error) throw error;
  },
  async getShop(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('shops').select(SHOP_COLUMNS).eq('id', shopId).maybeSingle();
    if (error) throw error;
    return data;
  },
  async shopListing(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('products').select(PRODUCT_COLUMNS)
      .eq('shop_id', shopId).eq('hidden', false).eq('status', 'approved').eq('shop.status', 'approved')
      .or(`stock.gt.0,sold_out_at.is.null,sold_out_at.gt.${soldOutCutoff()}`)
      .order('sold_count', { ascending: false }).order('view_count', { ascending: false }).order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return data;
  },
  async countView(productId, viewer) {
    const client = await getClient();
    await client.rpc('count_product_view', { product: productId, viewer });
  },
  async getProduct(id) {
    const client = await getClient();
    const { data, error } = await client.from('products').select(PRODUCT_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },
  async getProducts(ids) {
    if (ids.length === 0) return [];
    const client = await getClient();
    const { data, error } = await client.from('products').select(PRODUCT_COLUMNS).in('id', ids);
    if (error) throw error;
    return data;
  },
  async myShop(userId) {
    const client = await getClient();
    const { data, error } = await client.from('shops').select(SHOP_COLUMNS).eq('owner_id', userId).maybeSingle();
    if (error) throw error;
    return data;
  },
  async openShop(userId, shop) {
    const client = await getClient();
    const { data, error } = await client.from('shops').insert({ owner_id: userId, ...shop }).select(SHOP_COLUMNS).single();
    if (error) throw error;
    return data;
  },
  async updateShop(shopId, shop) {
    const client = await getClient();
    const { data, error } = await client.from('shops').update(shop).eq('id', shopId).select(SHOP_COLUMNS).single();
    if (error) throw error;
    return data;
  },
  async shopProducts(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('products').select(PRODUCT_COLUMNS).eq('shop_id', shopId).order('sold_count', { ascending: false }).order('view_count', { ascending: false }).order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },
  async uploadPhoto(shopId, file) {
    const client = await getClient();
    const blob = await shrinkPhoto(file); // also accepts an already cropped photo
    const path = `${shopId}/${crypto.randomUUID()}.jpg`;
    const { error } = await client.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return path;
  },
  async uploadVideo(shopId, file) {
    const check = checkShopVideo(file);
    if (!check.ok) throw { code: '22023', message: check.error };
    const client = await getClient();
    const ext = file.type === 'video/webm' ? 'webm' : file.type === 'video/quicktime' ? 'mov' : 'mp4';
    const path = `${shopId}/${crypto.randomUUID()}.${ext}`;
    const { error } = await client.storage.from(VIDEO_BUCKET).upload(path, file, { contentType: file.type, cacheControl: '31536000' });
    if (error) throw error;
    return path;
  },
  async saveProduct(shopId, productId, product) {
    const client = await getClient();
    const request = productId
      ? client.from('products').update(product).eq('id', productId)
      : client.from('products').insert({ shop_id: shopId, ...product });
    const { data, error } = await request.select(PRODUCT_COLUMNS).single();
    if (error) throw error;
    return data;
  },
  async setHidden(productId, hidden) {
    const client = await getClient();
    const { error } = await client.from('products').update({ hidden }).eq('id', productId);
    if (error) throw error;
  },
  async productsToReview() {
    const client = await getClient();
    const { data, error } = await client.from('products').select(PRODUCT_COLUMNS).eq('status', 'pending').order('updated_at', { ascending: true });
    if (error) throw error;
    return data;
  },
  async reviewProduct(productId, status, note) {
    const client = await getClient();
    const { error } = await client.rpc('review_product', { product_id: productId, new_status: status, note: note ?? '' });
    if (error) throw error;
    // Approved: tell the shop's followers (once per product; the function checks).
    if (status === 'approved') client.functions.invoke('notify', { body: { event: 'new_product', product_id: productId } }).catch(() => {});
  },
  async submitChecks(userId, shopId, files) {
    const client = await getClient();
    const paths = {};
    for (const [key, file] of Object.entries(files)) {
      // A salon's work-space video goes up as it is; photos are made smaller first.
      const video = VIDEO_TYPES.includes(file.type);
      const blob = video ? file : await shrinkPhoto(file, 1600, 0.85);
      const ext = video ? { 'video/mp4': 'mp4', 'video/webm': 'webm', 'video/quicktime': 'mov' }[file.type] : 'jpg';
      const path = `${userId}/${key}-${crypto.randomUUID()}.${ext}`;
      const { error } = await client.storage.from(CHECKS_BUCKET).upload(path, blob, { contentType: video ? file.type : 'image/jpeg' });
      if (error) throw error;
      paths[key] = path;
    }
    const { error } = await client.from('shop_checks').insert({ shop_id: shopId, owner_id: userId, id_photo: paths.idPhoto, selfie: paths.selfie, stock_photo: paths.stockPhoto });
    if (error) throw error;
  },
  async getChecks(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('shop_checks').select(CHECK_COLUMNS).eq('shop_id', shopId).maybeSingle();
    if (error) throw error;
    if (!data) return null;
    // Private photos open through short-lived links (10 minutes).
    const urls = {};
    for (const key of ['id_photo', 'selfie', 'stock_photo']) {
      if (!data[key]) continue;
      const { data: signed } = await client.storage.from(CHECKS_BUCKET).createSignedUrl(data[key], 600);
      urls[key] = signed?.signedUrl ?? '';
    }
    return { ...data, urls };
  },
  async saveCheckProgress(shopId, { checklist, callNotes }) {
    const client = await getClient();
    const { error } = await client.from('shop_checks').update({ checklist, call_notes: callNotes }).eq('shop_id', shopId);
    if (error) throw error;
  },
  async decideShop(shopId, status, adminId) {
    const client = await getClient();
    const checks = await this.getChecks(shopId);
    const { error } = await client.rpc('set_shop_status', { shop_id: shopId, new_status: status });
    if (error) throw error;
    if (checks) {
      const paths = [checks.id_photo, checks.selfie, checks.stock_photo].filter(Boolean);
      if (paths.length) {
        const { error: removeError } = await client.storage.from(CHECKS_BUCKET).remove(paths);
        if (removeError) throw removeError;
      }
      const { error: updateError } = await client.from('shop_checks').update({ id_photo: null, selfie: null, stock_photo: null, decided_by: adminId, decided_at: new Date().toISOString(), documents_deleted_at: new Date().toISOString() }).eq('shop_id', shopId);
      if (updateError) throw updateError;
    }
  },
  async allShops() {
    const client = await getClient();
    const { data, error } = await client.from('shops').select(SHOP_COLUMNS).order('created_at', { ascending: false });
    if (error) throw error;
    return data;
  },
  async setShopStatus(shopId, status) {
    const client = await getClient();
    const { error } = await client.rpc('set_shop_status', { shop_id: shopId, new_status: status });
    if (error) throw error;
  },
  async getDelivery(userId) {
    const client = await getClient();
    const { data, error } = await client.from('profiles').select('delivery').eq('id', userId).maybeSingle();
    if (error) throw error;
    return data?.delivery ?? null;
  },
  async saveDelivery(userId, delivery) {
    const client = await getClient();
    const { error } = await client.from('profiles').update({ delivery }).eq('id', userId);
    if (error) throw error;
  },
};

// ---------------------------------------------------------------- Demo

const DEMO_KEY = 'hamba.market.v1';

function memoryStore() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
}

function pickStore() {
  try {
    const s = globalThis.localStorage;
    s.setItem('hamba.test', '1');
    s.removeItem('hamba.test');
    return s;
  } catch {
    return memoryStore();
  }
}

/** A salon goes live only once its advert fee is paid (as supabase/039_salon_signup.sql). */
function salonMustPay(shop, status) {
  if (status === 'approved' && shop?.status !== 'approved' && shop?.kind === 'salon' && !(shop.plan_until && new Date(shop.plan_until) > new Date())) {
    throw { code: '22023', message: 'This salon must pay its advert fee before it goes live. Choose its plan and mark it paid in Admin, Money, Salon plans.' };
  }
}

/** @param {Storage} [store] where to keep the demo shops (tests pass their own) */
export function createDemoMarket(store = pickStore()) {
  function load() {
    try {
      const data = JSON.parse(store.getItem(DEMO_KEY) ?? 'null');
      if (data && Array.isArray(data.shops) && Array.isArray(data.products)) return data;
    } catch { /* start again */ }
    return { shops: structuredClone(SAMPLE_SHOPS), products: structuredClone(SAMPLE_PRODUCTS), delivery: {} };
  }
  function save(data) {
    try {
      store.setItem(DEMO_KEY, JSON.stringify(data));
    } catch {
      throw { code: 'demo_full', message: 'This browser has no room left for more demo photos.' };
    }
  }
  function withShop(data, product) {
    return product ? { ...product, shop: data.shops.find((s) => s.id === product.shop_id) ?? null } : null;
  }
  const now = () => new Date().toISOString();

  return {
    async listProducts(filters, limit = 60) {
      const data = load();
      return filterProducts(data.products.map((p) => withShop(data, p)), filters).slice(0, limit);
    },
    async getProduct(id, viewerId = null, admin = false) {
      const data = load();
      const product = withShop(data, data.products.find((p) => p.id === id));
      return isLive(product) || admin || (product && product.shop?.owner_id === viewerId) ? product : null;
    },
    async getProducts(ids) {
      const data = load();
      return data.products.filter((p) => ids.includes(p.id)).map((p) => withShop(data, p));
    },
    async myShop(userId) {
      return load().shops.find((s) => s.owner_id === userId) ?? null;
    },
    async openShop(userId, shop) {
      const data = load();
      if (data.shops.some((s) => s.owner_id === userId)) throw { code: '23505', message: 'You already have a shop.' };
      const created = { id: `shop-${crypto.randomUUID()}`, owner_id: userId, ...shop, status: 'pending', invited: demoInvited(userId, store), created_at: now() };
      data.shops.push(created);
      save(data);
      return created;
    },
    async updateShop(shopId, shop) {
      const data = load();
      const found = data.shops.find((s) => s.id === shopId);
      Object.assign(found, shop);
      save(data);
      return found;
    },
    async getShop(shopId) {
      return load().shops.find((s) => s.id === shopId) ?? null;
    },
    async clearShopLook(shopId) {
      const data = load();
      const shop = data.shops.find((s) => s.id === shopId);
      if (shop) Object.assign(shop, { logo_path: null, cover_path: null, feature_path: null, feature_kind: null, feature_start: null, feature_end: null });
      save(data);
    },
    async shopListing(shopId) {
      const data = load();
      return data.products.filter((p) => p.shop_id === shopId).map((p) => withShop(data, p)).filter(isLive).filter((p) => !soldOutTooLong(p)).sort(popularFirst);
    },
    async countView(productId, viewer, viewerId = null) {
      const data = load();
      const product = data.products.find((p) => p.id === productId);
      if (!product || data.shops.find((x) => x.id === product.shop_id)?.owner_id === viewerId) return;
      const key = `${productId}:${viewerId ?? viewer}:${new Date().toISOString().slice(0, 10)}`;
      data.views = (data.views ?? []).filter((v) => v.slice(-10) >= new Date(Date.now() - 86400000).toISOString().slice(0, 10));
      if (data.views.includes(key)) return;
      data.views.push(key);
      product.view_count = (product.view_count ?? 0) + 1;
      save(data);
    },
    async shopProducts(shopId) {
      const data = load();
      return data.products.filter((p) => p.shop_id === shopId).sort(popularFirst).map((p) => withShop(data, p));
    },
    async uploadPhoto(_shopId, file) {
      // Smaller than real uploads, so a few fit in the browser's storage.
      return blobToDataUrl(await shrinkPhoto(file, 640, 0.72));
    },
    async uploadVideo(_shopId, file) {
      const check = checkShopVideo(file);
      if (!check.ok) throw { code: '22023', message: check.error };
      // Demo mode: videos are too big for the browser's storage, so it plays only until the page is closed.
      return URL.createObjectURL(file);
    },
    async saveProduct(shopId, productId, product) {
      const data = load();
      let saved;
      if (productId) {
        saved = data.products.find((p) => p.id === productId && p.shop_id === shopId);
        if (!saved) throw { code: 42501 };
        const review = needsReview(saved, { ...saved, ...product });
        Object.assign(saved, product);
        stampSoldOut(saved);
        if (review) saved.status = 'pending';
      } else {
        if (!canAddProduct(data.products.filter((p) => p.shop_id === shopId)).ok) throw { code: 'P0001' };
        saved = stampSoldOut({ id: `p-${crypto.randomUUID()}`, shop_id: shopId, hidden: false, created_at: now(), ...product, status: 'pending', review_note: '' });
        data.products.push(saved);
      }
      save(data);
      return withShop(data, saved);
    },
    async setHidden(productId, hidden) {
      const data = load();
      data.products.find((p) => p.id === productId).hidden = hidden;
      save(data);
    },
    async productsToReview() {
      const data = load();
      return data.products.filter((p) => p.status === 'pending').map((p) => withShop(data, p));
    },
    async reviewProduct(productId, status, note) {
      if (status === 'rejected' && String(note ?? '').trim().length < 5) throw { code: '22023', message: 'Say what must be fixed (at least a few words).' };
      const data = load();
      const product = data.products.find((p) => p.id === productId);
      product.status = status;
      product.review_note = status === 'rejected' ? String(note).trim() : '';
      save(data);
    },
    async submitChecks(userId, shopId, files) {
      const data = load();
      const urls = {};
      // Demo: a video stays in this browser tab only (too big to keep).
      for (const [key, file] of Object.entries(files)) urls[key] = VIDEO_TYPES.includes(file.type) ? `${URL.createObjectURL(file)}#video` : await blobToDataUrl(await shrinkPhoto(file, 480, 0.6));
      data.checks = { ...(data.checks ?? {}), [shopId]: { shop_id: shopId, owner_id: userId, id_photo: urls.idPhoto, selfie: urls.selfie, stock_photo: urls.stockPhoto, checklist: {}, call_notes: '', created_at: now() } };
      save(data);
    },
    async getChecks(shopId) {
      const checks = load().checks?.[shopId];
      return checks ? { ...checks, urls: { id_photo: checks.id_photo, selfie: checks.selfie, stock_photo: checks.stock_photo } } : null;
    },
    async saveCheckProgress(shopId, { checklist, callNotes }) {
      const data = load();
      Object.assign(data.checks[shopId], { checklist, call_notes: callNotes });
      save(data);
    },
    async decideShop(shopId, status, adminId) {
      const data = load();
      salonMustPay(data.shops.find((s) => s.id === shopId), status);
      data.shops.find((s) => s.id === shopId).status = status;
      const checks = data.checks?.[shopId];
      if (checks) Object.assign(checks, { id_photo: null, selfie: null, stock_photo: null, decided_by: adminId, decided_at: now(), documents_deleted_at: now() });
      save(data);
    },
    async allShops() {
      return load().shops.slice().sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async setShopStatus(shopId, status) {
      const data = load();
      salonMustPay(data.shops.find((s) => s.id === shopId), status);
      data.shops.find((s) => s.id === shopId).status = status;
      save(data);
    },
    async getDelivery(userId) {
      return load().delivery?.[userId] ?? null;
    },
    async saveDelivery(userId, delivery) {
      const data = load();
      data.delivery = { ...(data.delivery ?? {}), [userId]: delivery };
      save(data);
    },
  };
}

// ---------------------------------------------------------------- Public

let backend = null;
function use() {
  if (backend === null) backend = isConfigured() ? supabaseMarket : createDemoMarket();
  return backend;
}

// Buyers see the weekly-special price: the normal price is kept as was_cents (see specials.js).
async function priced(result) {
  const [found, specials] = await Promise.all([result, runningSpecials()]);
  if (!specials.length || !found) return found;
  return Array.isArray(found) ? found.map((p) => withSpecialPrice(p, specials)) : withSpecialPrice(found, specials);
}
export const listProducts = (filters, limit) => priced(use().listProducts(filters, limit));
export const getProduct = (id, viewerId, admin) => priced(use().getProduct(id, viewerId, admin));
/** The product at its normal price, for the seller's own edit screen. */
export const getProductRaw = (id, viewerId, admin) => use().getProduct(id, viewerId, admin);
export const getShop = (shopId) => use().getShop(shopId);
export const clearShopLook = (shopId) => use().clearShopLook(shopId);
export const shopListing = (shopId) => priced(use().shopListing(shopId));
/** Count one view of a product (once a day per person; the shop's owner is not counted). Never throws. */
export function countView(productId, viewerId = null) {
  let viewer = viewerId;
  if (!viewer) {
    try {
      viewer = localStorage.getItem('pluger.viewer');
      if (!viewer) { viewer = crypto.randomUUID(); localStorage.setItem('pluger.viewer', viewer); }
    } catch { viewer = crypto.randomUUID(); }
  }
  return Promise.resolve().then(() => use().countView(productId, viewer, viewerId)).catch(() => {});
}
/** @returns {Promise<Map<string, object>>} the products by id (missing ones are left out) */
export async function getProductsById(ids) {
  const list = await priced(use().getProducts([...new Set(ids)]));
  return new Map(list.map((p) => [p.id, p]));
}
export const myShop = (userId) => use().myShop(userId);
export const openShop = (userId, shop) => use().openShop(userId, shop);
export const updateShop = (shopId, shop) => use().updateShop(shopId, shop);
export const shopProducts = (shopId) => use().shopProducts(shopId);
export const uploadPhoto = (shopId, file) => use().uploadPhoto(shopId, file);
export const uploadVideo = (shopId, file) => use().uploadVideo(shopId, file);
export const saveProduct = (shopId, productId, product) => use().saveProduct(shopId, productId, product);
export const setHidden = (productId, hidden) => use().setHidden(productId, hidden);
export const allShops = () => use().allShops();
export const setShopStatus = (shopId, status) => use().setShopStatus(shopId, status);
export const productsToReview = () => use().productsToReview();
export const reviewProduct = (productId, status, note) => use().reviewProduct(productId, status, note);
/** Upload the ID, selfie and stock photos (private: only admins can open them). */
export const submitChecks = (userId, shopId, files) => use().submitChecks(userId, shopId, files);
/** The seller's checks with short-lived links to the photos (admins), or null. */
export const getChecks = (shopId) => use().getChecks(shopId);
export const saveCheckProgress = (shopId, progress) => use().saveCheckProgress(shopId, progress);
/** Approve or decline a shop, and delete its ID photos (POPIA). */
export const decideShop = (shopId, status, adminId) => use().decideShop(shopId, status, adminId);
export const getDelivery = (userId) => use().getDelivery(userId);
export const saveDelivery = (userId, delivery) => use().saveDelivery(userId, delivery);
