// Saved items and followed shops (supabase/019_saved_follow.sql). In demo mode
// they live in this browser.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const SAVED_KEY = 'pluger.saved.v1';
export const MAX_SAVED = 300;
export const MAX_FOLLOWS = 300;

/** "12 followers", "1 follower". */
export function followersText(n) {
  const count = Number(n) || 0;
  return `${count} follower${count === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------- Demo (this browser)

export function createDemoSaved(storage = globalThis.localStorage) {
  const load = () => { try { return JSON.parse(storage.getItem(SAVED_KEY)) ?? { saved: [], follows: [] }; } catch { return { saved: [], follows: [] }; } };
  const save = (d) => storage.setItem(SAVED_KEY, JSON.stringify(d));
  const toggle = (list, match, on, add, max, full) => {
    const has = list.some(match);
    if (on && !has) {
      if (list.filter((x) => x.user_id === add.user_id).length >= max) throw { code: '22023', message: full };
      list.unshift({ ...add, created_at: new Date().toISOString() });
    }
    return on ? list : list.filter((x) => !match(x));
  };
  return {
    async savedIds(userId) { return load().saved.filter((s) => s.user_id === userId).map((s) => s.product_id); },
    async setSaved(productId, userId, on) {
      const d = load();
      d.saved = toggle(d.saved, (s) => s.user_id === userId && s.product_id === productId, on, { user_id: userId, product_id: productId }, MAX_SAVED, 'You can save up to 300 items. Remove some first.');
      save(d);
    },
    async followedIds(userId) { return load().follows.filter((f) => f.user_id === userId).map((f) => f.shop_id); },
    async setFollow(shopId, userId, on) {
      const d = load();
      d.follows = toggle(d.follows, (f) => f.user_id === userId && f.shop_id === shopId, on, { user_id: userId, shop_id: shopId }, MAX_FOLLOWS, 'You can follow up to 300 shops.');
      save(d);
    },
    async followerCount(shopId) { return load().follows.filter((f) => f.shop_id === shopId).length; },
  };
}

// ---------------------------------------------------------------- Supabase

const supabaseSaved = {
  async savedIds() {
    const client = await getClient();
    const { data, error } = await client.from('saved_products').select('product_id, created_at').order('created_at', { ascending: false }).limit(MAX_SAVED);
    if (error) throw error;
    return data.map((r) => r.product_id);
  },
  async setSaved(productId, _userId, on) {
    const client = await getClient();
    const { error } = on
      ? await client.from('saved_products').upsert({ product_id: productId }, { onConflict: 'user_id,product_id', ignoreDuplicates: true })
      : await client.from('saved_products').delete().eq('product_id', productId);
    if (error) throw error;
  },
  async followedIds() {
    const client = await getClient();
    const { data, error } = await client.from('shop_follows').select('shop_id').limit(MAX_FOLLOWS);
    if (error) throw error;
    return data.map((r) => r.shop_id);
  },
  async setFollow(shopId, _userId, on) {
    const client = await getClient();
    const { error } = on
      ? await client.from('shop_follows').upsert({ shop_id: shopId }, { onConflict: 'user_id,shop_id', ignoreDuplicates: true })
      : await client.from('shop_follows').delete().eq('shop_id', shopId);
    if (error) throw error;
  },
  async followerCount() { return null; }, // comes with shop_stats
};

let demo = null;
const use = () => (isConfigured() ? supabaseSaved : (demo ??= createDemoSaved()));

export const savedIds = (userId) => use().savedIds(userId);
export const setSaved = (productId, userId, on) => use().setSaved(productId, userId, on);
export const followedIds = (userId) => use().followedIds(userId);
export const setFollow = (shopId, userId, on) => use().setFollow(shopId, userId, on);
export const demoFollowerCount = (shopId) => use().followerCount(shopId);
