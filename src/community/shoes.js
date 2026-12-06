// My shoes: each pair a runner owns, and the kilometres run in it.
//
// The runner chooses a pair before a run. A tag stuck in the shoe (an NFC sticker) can hold
// the pair's link: tapping the phone on the shoe opens Pluger with that pair chosen. The
// phone's GPS still measures the run; the tag only says which pair is on the runner's feet.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';
import { isRunApp } from '../mode.js';

// My shoes and runner rewards live in the Pluger Run app only (decided 6 Dec 2026). In the
// shop nothing about them shows: no link, no screen, and runs are saved without a pair.
export const runExtrasOpen = (doc = globalThis.document) => isRunApp(doc);

export const DEFAULT_RETIRE_KM = 600;
export const SHOES_KEY = 'pluger.shoes.v1';

export function checkShoe({ name, retireKm = DEFAULT_RETIRE_KM }) {
  const errors = {};
  const value = String(name ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 2) errors.name = 'Give the pair a name, like “Blue Pegasus”.';
  else if (value.length > 40) errors.name = 'Keep the name to 40 letters.';
  const km = Number(retireKm);
  if (!Number.isInteger(km) || km < 100 || km > 2000) errors.retireKm = 'Enter a whole number from 100 to 2000.';
  return { ok: Object.keys(errors).length === 0, errors, value: { name: value, retire_km: km } };
}

/** Each pair with the metres and runs done in it, in use first, newest first. */
export function shoeTotals(shoes, runs) {
  const by = new Map();
  for (const r of runs) {
    if (!r.shoe_id) continue;
    const t = by.get(r.shoe_id) ?? { metres: 0, runs: 0 };
    t.metres += r.distance_m ?? 0; t.runs += 1;
    by.set(r.shoe_id, t);
  }
  return shoes.map((s) => ({ ...s, metres: by.get(s.id)?.metres ?? 0, runs: by.get(s.id)?.runs ?? 0 }))
    .sort((a, b) => (a.retired - b.retired) || String(b.created_at).localeCompare(String(a.created_at)));
}

/** How worn a pair is: { share 0..1, left km, state: 'fresh'|'soon'|'worn' }. */
export function wear(shoe) {
  const km = (shoe.metres ?? 0) / 1000;
  const share = Math.min(1, km / shoe.retire_km);
  return { km, share, left: Math.max(0, Math.round(shoe.retire_km - km)), state: share >= 1 ? 'worn' : share >= 0.85 ? 'soon' : 'fresh' };
}
export function wearText(shoe) {
  const w = wear(shoe);
  if (w.state === 'worn') return `Past ${shoe.retire_km} km: time for a new pair.`;
  if (w.state === 'soon') return `About ${w.left} km left before a new pair.`;
  return `${w.left} km left of ${shoe.retire_km}.`;
}

/**
 * The pair being worn: the one put on most recently (kept with the account, so a tag tapped
 * in Safari on an iPhone is seen by the installed app). null when none is on.
 */
export function wornPair(shoes) {
  const on = shoes.filter((s) => !s.retired && s.worn_at).sort((a, b) => String(b.worn_at).localeCompare(String(a.worn_at)));
  return on[0] ?? null;
}

/** The link a shoe tag holds: the pair and its secret code. Opens Pluger Run and puts the pair on "by tag". */
export const shoeLink = (shoe, loc = globalThis.location) => `${loc.origin}${loc.pathname.replace(/index\.html$/, '')}#/run/shoe/${shoe.id}/${shoe.tag_code}`;

/** Where a pair's tracker stands: 'none' (no tag made), 'made' (tag made, not tapped yet) or 'confirmed'. */
export const tagState = (shoe) => (shoe.tagged_at ? 'confirmed' : shoe.tag_code ? 'made' : 'none');

export const TAG_WINDOW_MINUTES = 60;
/**
 * Does a run starting at `startedAt` count as a tag run? The pair's tag must be confirmed
 * and have been tapped in the hour before the start. (The database decides this again when
 * the run is saved; this is for telling the runner.)
 */
export function startedWithTag(shoe, startedAt = new Date()) {
  if (!shoe || !shoe.tagged_at || shoe.worn_by !== 'tag' || !shoe.worn_at) return false;
  const tap = new Date(shoe.worn_at).getTime(); const start = new Date(startedAt).getTime();
  return tap >= start - TAG_WINDOW_MINUTES * 60000 && tap <= start + 5 * 60000;
}

/** Can this phone's browser write a tag? (Chrome on Android.) */
export const canWriteTag = (win = globalThis.window) => Boolean(win && 'NDEFReader' in win);
/** Write the pair's link to a tag held against the phone. */
export async function writeTag(link, win = globalThis.window) {
  const reader = new win.NDEFReader();
  await reader.write({ records: [{ recordType: 'url', data: link }] });
}

// ---------------------------------------------------------------- storage
export function createDemoShoes(store = globalThis.localStorage) {
  const load = () => { try { return JSON.parse(store.getItem(SHOES_KEY) ?? '{}'); } catch { return {}; } };
  const put = (d) => store.setItem(SHOES_KEY, JSON.stringify(d));
  return {
    async list(userId) { return load()[userId] ?? []; },
    async add(userId, value) {
      const d = load();
      const shoe = { id: crypto.randomUUID(), user_id: userId, ...value, retired: false, created_at: new Date().toISOString() };
      d[userId] = [...(d[userId] ?? []), shoe]; put(d);
      return shoe.id;
    },
    async retire(userId, id, retired) { const d = load(); d[userId] = (d[userId] ?? []).map((s) => (s.id === id ? { ...s, retired, ...(retired ? { worn_at: null, worn_by: null } : {}) } : s)); put(d); },
    /** Put this pair on by hand (or take every pair off with id null). */
    async wear(userId, id) { const d = load(); d[userId] = (d[userId] ?? []).map((s) => ({ ...s, worn_at: s.id === id ? new Date().toISOString() : null, worn_by: s.id === id ? 'hand' : null })); put(d); },
    /** Make (or remake) the pair's tag: a new secret code, to be confirmed by a tap. */
    async makeTag(userId, id) {
      const code = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
      const d = load(); d[userId] = (d[userId] ?? []).map((s) => (s.id === id ? { ...s, tag_code: code, tagged_at: null } : s)); put(d);
      return code;
    },
    /** The tag was tapped. False when the code is not this pair's. */
    async tapTag(userId, id, code) {
      const d = load(); const shoe = (d[userId] ?? []).find((s) => s.id === id && !s.retired && s.tag_code && s.tag_code === code);
      if (!shoe) return false;
      const now = new Date().toISOString();
      d[userId] = d[userId].map((s) => (s.id === id ? { ...s, worn_at: now, worn_by: 'tag', tagged_at: s.tagged_at ?? now } : { ...s, worn_at: null, worn_by: null })); put(d);
      return true;
    },
  };
}
const supabaseShoes = {
  async list() {
    const client = await getClient();
    const { data, error } = await client.from('shoes').select('id, name, retire_km, retired, created_at, worn_at, worn_by, tag_code, tagged_at').order('created_at', { ascending: false });
    if (error) throw error;
    return data ?? [];
  },
  async add(_userId, value) {
    const client = await getClient();
    const { data, error } = await client.from('shoes').insert(value).select('id').single();
    if (error) throw error;
    return data.id;
  },
  async retire(_userId, id, retired) {
    const client = await getClient();
    const { error } = await client.from('shoes').update({ retired }).eq('id', id);
    if (error) throw error;
  },
  async wear(_userId, id) {
    const client = await getClient();
    const { error } = await client.rpc('wear_shoe', { shoe: id });
    if (error) throw error;
  },
  async makeTag(_userId, id) {
    const client = await getClient();
    const { data, error } = await client.rpc('make_shoe_tag', { shoe: id });
    if (error) throw error;
    return data;
  },
  async tapTag(_userId, id, code) {
    const client = await getClient();
    const { data, error } = await client.rpc('tap_shoe_tag', { shoe: id, code });
    if (error) throw error;
    return Boolean(data);
  },
};
let demo = null;
const use = () => (isConfigured() ? supabaseShoes : (demo ??= createDemoShoes()));
export const listShoes = (userId) => use().list(userId);
export const addShoe = (userId, value) => use().add(userId, value);
export const retireShoe = (userId, id, retired = true) => use().retire(userId, id, retired);
export const wearShoe = (userId, id) => use().wear(userId, id);
export const makeShoeTag = (userId, id) => use().makeTag(userId, id);
export const tapShoeTag = (userId, id, code) => use().tapTag(userId, id, code);
/** The pair being worn (the whole pair), or null. Never throws. Always null outside the Run app. */
export const wornNow = async (userId) => (runExtrasOpen() ? wornPair(await listShoes(userId).catch(() => [])) : null);
/** Demo mode keeps the "started with the tag" mark itself; the live database works it out. */
export const demoTagMark = (shoe, startedAt) => (isConfigured() ? {} : { tagged: startedWithTag(shoe, startedAt) });
/** The id of the pair being worn, or null. Never throws. Always null outside the Run app. */
export const wearingNow = async (userId) => (runExtrasOpen() ? wornPair(await listShoes(userId).catch(() => []))?.id ?? null : null);
