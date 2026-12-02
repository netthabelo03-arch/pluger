// Admin tools for the pilot: go live, seller invite links, information
// requests and usage against the free plan (supabase/016_pilot_tools.sql).
// In demo mode they work in this browser.

import { getClient } from './auth/client.js';
import { isConfigured } from './config.js';

export const INVITES_KEY = 'pluger.invites.v1';
const INVITE_DAYS = 30;

/** Supabase free plan limits shown on the Launch tab. */
export const FREE_PLAN = {
  databaseBytes: 500 * 1024 * 1024,
  storageBytes: 1024 * 1024 * 1024,
  activeUsers: 50000,
  cachedEgressGb: 5,
};

/** The link a trusted seller opens to sign up as invited. */
export function inviteUrl(token, origin = globalThis.location?.origin ?? '', path = globalThis.location?.pathname ?? '/') {
  return `${origin}${path}#/invite/${token}`;
}

export function inviteMessage(name, url) {
  return `Hi ${name}, you're invited to sell on Pluger, a South African marketplace for local brands. Open this link, sign up or log in, then open your shop from the Sell tab: ${url}`;
}

export function checkInviteName(raw) {
  const value = String(raw ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 2 || value.length > 80) return { ok: false, error: 'Write who the invite is for (2 to 80 characters).', value };
  return { ok: true, error: null, value };
}

/** "Used by Kasi Kicks (waiting)", "Waiting, ends 2 Jan", "Expired". */
export function inviteState(invite, now = Date.now()) {
  if (invite.used_at) return invite.shop_name ? `Used: ${invite.shop_name} (${invite.shop_status === 'approved' ? 'live' : invite.shop_status === 'pending' ? 'waiting for approval' : invite.shop_status})` : 'Used: shop not opened yet';
  if (Date.parse(invite.expires_at) < now) return 'Expired';
  return `Not used yet, ends ${new Date(invite.expires_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' })}`;
}

/** Share of a limit used, 0 to 100, with a tone for the bar. */
export function usageLevel(used, limit) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  return { percent, tone: percent >= 80 ? 'danger' : percent >= 50 ? 'warning' : 'ok' };
}

export function sizeText(bytes) {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 ** 2) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${Math.max(0, Math.round(bytes / 1024))} KB`;
}

/** Downloads a JSON file in the browser. */
export function downloadJson(data, fileName) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

// ---------------------------------------------------------------- Demo (this browser)

export function createDemoAdminTools(storage = globalThis.localStorage) {
  const read = (key, fallback) => { try { return JSON.parse(storage.getItem(key)) ?? fallback; } catch { return fallback; } };
  const invites = () => read(INVITES_KEY, []);
  const saveInvites = (list) => storage.setItem(INVITES_KEY, JSON.stringify(list));
  const market = () => read('hamba.market.v1', { shops: [], products: [] });
  return {
    async goLive() {
      throw { code: '22023', message: 'Turn on PayFast or Paystack first, or buyers cannot pay. (Demo mode has test payments only.)' };
    },
    async createInvite(name) {
      const check = checkInviteName(name);
      if (!check.ok) throw { code: '22023', message: check.error };
      const token = crypto.randomUUID().replace(/-/g, '');
      const list = invites();
      list.unshift({ token, name: check.value, created_at: new Date().toISOString(), expires_at: new Date(Date.now() + INVITE_DAYS * 86400000).toISOString(), used_by: null, used_at: null });
      saveInvites(list);
      return token;
    },
    async listInvites() {
      const shops = market().shops;
      return invites().map((i) => {
        const shop = i.used_by ? shops.find((s) => s.owner_id === i.used_by) : null;
        return { ...i, shop_name: shop?.name ?? null, shop_status: shop?.status ?? null };
      });
    },
    async cancelInvite(token) {
      saveInvites(invites().filter((i) => i.token !== token || i.used_by));
    },
    async claimInvite(token, userId) {
      if (!userId) throw { code: '42501' };
      const list = invites();
      const invite = list.find((i) => i.token === token);
      if (!invite) throw { code: '22023', message: 'This invite link is not valid. Ask Pluger for a new one.' };
      if (invite.used_by && invite.used_by !== userId) throw { code: '22023', message: 'This invite link was already used. Ask Pluger for a new one.' };
      if (!invite.used_by && Date.parse(invite.expires_at) < Date.now()) throw { code: '22023', message: 'This invite link has expired. Ask Pluger for a new one.' };
      if (!invite.used_by) {
        if (list.some((i) => i.used_by === userId)) throw { code: '22023', message: 'You already used an invite link.' };
        Object.assign(invite, { used_by: userId, used_at: new Date().toISOString() });
        saveInvites(list);
      }
      const m = market();
      const shop = m.shops.find((s) => s.owner_id === userId);
      if (shop) { shop.invited = true; storage.setItem('hamba.market.v1', JSON.stringify(m)); }
      return invite.name;
    },
    async userInformation(email) {
      const users = Object.values(read('hamba.demo.v1', { users: {} }).users ?? {});
      const user = users.find((u) => String(u.email).toLowerCase() === String(email ?? '').trim().toLowerCase());
      if (!user) throw { code: '22023', message: 'No account uses that email address.' };
      return { exported_at: new Date().toISOString(), about: 'Demo mode: only the account is in this browser.', account: { id: user.id, email: user.email } };
    },
    async usage() {
      let bytes = 0;
      for (let i = 0; i < storage.length; i++) bytes += (storage.getItem(storage.key(i)) ?? '').length * 2;
      const m = market();
      return { database_bytes: bytes, storage_bytes: 0, photos: 0, accounts: Object.keys(read('hamba.demo.v1', { users: {} }).users ?? {}).length,
        active_30_days: 1, shops: m.shops.filter((s) => s.status === 'approved' && s.owner_id !== 'sample').length, products: m.products.length, paid_orders: 0, live_at: null, demo: true };
    },
  };
}

/** Is this user invited (demo mode: used by the market when a shop opens). */
export function demoInvited(userId, storage = globalThis.localStorage) {
  try { return (JSON.parse(storage.getItem(INVITES_KEY)) ?? []).some((i) => i.used_by === userId); } catch { return false; }
}

// ---------------------------------------------------------------- Supabase

const supabaseAdminTools = {
  async goLive(live) {
    const client = await getClient();
    const { error } = await client.rpc('go_live', { live });
    if (error) throw error;
  },
  async createInvite(name) {
    const check = checkInviteName(name);
    if (!check.ok) throw { code: '22023', message: check.error };
    const client = await getClient();
    const { data, error } = await client.rpc('create_seller_invite', { name: check.value });
    if (error) throw error;
    return data;
  },
  async listInvites() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_invites');
    if (error) throw error;
    return data;
  },
  async cancelInvite(token) {
    const client = await getClient();
    const { error } = await client.rpc('cancel_seller_invite', { invite: token });
    if (error) throw error;
  },
  async claimInvite(token) {
    const client = await getClient();
    const { data, error } = await client.rpc('claim_seller_invite', { invite: token });
    if (error) throw error;
    return data;
  },
  async userInformation(email) {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_user_information', { email });
    if (error) throw error;
    return data;
  },
  async usage() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_usage');
    if (error) throw error;
    return data;
  },
};

let demo = null;
const use = () => (isConfigured() ? supabaseAdminTools : (demo ??= createDemoAdminTools()));

export const goLive = (live) => use().goLive(live);
export const createInvite = (name) => use().createInvite(name);
export const listInvites = () => use().listInvites();
export const cancelInvite = (token) => use().cancelInvite(token);
export const claimInvite = (token, userId) => use().claimInvite(token, userId);
export const userInformation = (email) => use().userInformation(email);
export const adminUsage = () => use().usage();
