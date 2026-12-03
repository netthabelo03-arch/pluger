// My activity: runs recorded with the phone's GPS (or added by hand), and the
// maths behind them: distance, pace, kilometre splits and weekly totals.
// Runs are private to the runner.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const MAX_PATH_POINTS = 2000;
const R = 6371000; // Earth radius in metres

/** Metres between two points. */
export function metresBetween(a, b) {
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Should a new GPS reading count? Skips blurry readings and jumps faster than
 * a person can run, and tiny wobbles while standing still.
 */
export function acceptPoint(last, next, { maxAccuracy = 35, maxSpeed = 10, minMove = 3 } = {}) {
  if (next.accuracy != null && next.accuracy > maxAccuracy) return { ok: false, metres: 0 };
  if (!last) return { ok: true, metres: 0 };
  const metres = metresBetween(last, next);
  const seconds = Math.max(0.001, (next.t - last.t) / 1000);
  if (metres / seconds > maxSpeed) return { ok: false, metres: 0 };
  if (metres < minMove) return { ok: false, metres: 0 };
  return { ok: true, metres };
}

/** "5:32" per km from seconds and metres; "–" when too short to say. */
export function paceText(seconds, metres) {
  if (!metres || metres < 50 || !seconds) return '–';
  const perKm = seconds / (metres / 1000);
  if (!Number.isFinite(perKm) || perKm > 3600) return '–';
  const m = Math.floor(perKm / 60);
  const s = Math.round(perKm - m * 60);
  return s === 60 ? `${m + 1}:00` : `${m}:${String(s).padStart(2, '0')}`;
}

/** "5.23" km. */
export function kmText(metres) {
  return (Math.floor((metres / 1000) * 100) / 100).toFixed(2);
}

/** "32:05" or "1:02:05". */
export function timeText(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(m).padStart(2, '0')}:${r}` : `${m}:${r}`;
}

/** Keeps at most `max` points, evenly, always keeping the first and the last. */
export function thinPath(points, max = MAX_PATH_POINTS) {
  if (points.length <= max) return points;
  const step = (points.length - 1) / (max - 1);
  return Array.from({ length: max }, (_, i) => points[Math.round(i * step)]);
}

/**
 * Seconds taken for each full kilometre, from the running total of distance
 * and moving time at each accepted point: [{ km: 1, seconds: 331 }, ...].
 */
export function kmSplits(marks) {
  const splits = [];
  let next = 1000;
  let lastTime = 0;
  for (let i = 1; i < marks.length; i += 1) {
    const a = marks[i - 1];
    const b = marks[i];
    while (b.metres >= next) {
      const part = (next - a.metres) / Math.max(1e-9, b.metres - a.metres);
      const at = a.seconds + part * (b.seconds - a.seconds);
      splits.push({ km: next / 1000, seconds: Math.round(at - lastTime) });
      lastTime = at;
      next += 1000;
    }
  }
  return splits;
}

/** Monday 00:00 (local) of the week a date falls in. */
export function weekStart(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - ((d.getDay() + 6) % 7));
  return d;
}

/** Totals for runs in a time window: count, metres, seconds, average pace. */
export function totals(runs, from = null, to = null) {
  const inside = runs.filter((r) => (!from || new Date(r.started_at) >= from) && (!to || new Date(r.started_at) < to));
  const metres = inside.reduce((s, r) => s + r.distance_m, 0);
  const seconds = inside.reduce((s, r) => s + r.duration_s, 0);
  return { runs: inside.length, metres, seconds, pace: paceText(seconds, metres) };
}

/** Kilometres per week for the last `weeks` weeks, oldest first, for the bar chart. */
export function weeklyKm(runs, weeks = 8, now = new Date()) {
  const thisWeek = weekStart(now);
  return Array.from({ length: weeks }, (_, i) => {
    const from = new Date(thisWeek);
    from.setDate(from.getDate() - 7 * (weeks - 1 - i));
    const to = new Date(from);
    to.setDate(to.getDate() + 7);
    return { from, km: totals(runs, from, to).metres / 1000 };
  });
}

/** Personal bests: longest run, fastest pace (runs of 1 km or more), most km in a week. */
export function personalBests(runs) {
  if (!runs.length) return null;
  const longest = runs.reduce((a, b) => (b.distance_m > a.distance_m ? b : a));
  const timed = runs.filter((r) => r.distance_m >= 1000);
  const fastest = timed.length ? timed.reduce((a, b) => (b.duration_s / b.distance_m < a.duration_s / a.distance_m ? b : a)) : null;
  const byWeek = new Map();
  for (const r of runs) {
    const k = weekStart(r.started_at).toISOString();
    byWeek.set(k, (byWeek.get(k) ?? 0) + r.distance_m);
  }
  return { longest, fastest, bestWeekKm: Math.max(...byWeek.values()) / 1000 };
}

/** A friendly default name, like the Nike app: "Thursday Morning Run". */
export function runName(startedAt) {
  const d = new Date(startedAt);
  const h = d.getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 17 ? 'Afternoon' : h < 21 ? 'Evening' : 'Night';
  return `${d.toLocaleDateString('en-ZA', { weekday: 'long' })} ${part} Run`;
}

/** Checks a run typed in by hand (treadmill or forgot the phone). */
export function checkManualRun({ km, minutes, seconds = 0, startedAt }) {
  const errors = {};
  const metres = Math.round(Number(String(km).replace(',', '.')) * 1000);
  const total = Math.round(Number(minutes) * 60 + Number(seconds || 0));
  if (!Number.isFinite(metres) || metres < 100 || metres > 300000) errors.km = 'Type the distance in km, like 5 or 5.2.';
  if (!Number.isFinite(total) || total < 60 || total > 86400) errors.minutes = 'Type how long it took, at least 1 minute.';
  else if (metres >= 100 && total / (metres / 1000) < 150) errors.minutes = 'That is faster than 2:30 per km. Check the time.';
  const when = new Date(startedAt);
  if (Number.isNaN(when.getTime()) || when.getTime() > Date.now() + 60000) errors.startedAt = 'Choose when you ran (not in the future).';
  return { ok: Object.keys(errors).length === 0, errors, value: { distance_m: metres, duration_s: total, started_at: when.toISOString?.() } };
}

// ---------------------------------------------------------------- storage

const RUN_COLUMNS = 'id, title, note, started_at, duration_s, distance_m, path, splits, source, created_at';

const supabaseRuns = {
  async list() {
    const client = await getClient();
    const { data, error } = await client.from('runs').select('id, title, note, started_at, duration_s, distance_m, source, created_at').order('started_at', { ascending: false }).limit(500);
    if (error) throw error;
    return data;
  },
  async get(id) {
    const client = await getClient();
    const { data, error } = await client.from('runs').select(RUN_COLUMNS).eq('id', id).maybeSingle();
    if (error) throw error;
    return data;
  },
  async save(run) {
    const client = await getClient();
    const { data, error } = await client.from('runs').insert(run).select('id').single();
    if (error) throw error;
    return data.id;
  },
  async rename(id, title, note) {
    const client = await getClient();
    const { error } = await client.from('runs').update({ title, note }).eq('id', id);
    if (error) throw error;
  },
  async remove(id) {
    const client = await getClient();
    const { error } = await client.from('runs').delete().eq('id', id);
    if (error) throw error;
  },
};

export function createDemoRuns(store = globalThis.localStorage) {
  const key = (userId) => `pluger.runs.v1.${userId}`;
  const load = (userId) => { try { return JSON.parse(store.getItem(key(userId)) ?? '[]'); } catch { return []; } };
  const put = (userId, list) => store.setItem(key(userId), JSON.stringify(list));
  return {
    async list(userId) { return load(userId).map(({ path, splits, ...r }) => r).sort((a, b) => b.started_at.localeCompare(a.started_at)); },
    async get(id, userId) { return load(userId).find((r) => r.id === id) ?? null; },
    async save(run, userId) {
      const id = crypto.randomUUID();
      put(userId, [{ id, title: '', note: '', path: [], splits: [], source: 'gps', ...run, created_at: new Date().toISOString() }, ...load(userId)]);
      return id;
    },
    async rename(id, title, note, userId) { put(userId, load(userId).map((r) => (r.id === id ? { ...r, title, note } : r))); },
    async remove(id, userId) { put(userId, load(userId).filter((r) => r.id !== id)); },
  };
}

let demo = null;
const use = () => (isConfigured() ? supabaseRuns : (demo ??= createDemoRuns()));
export const listRuns = (userId) => use().list(userId);
export const getRun = (id, userId) => use().get(id, userId);
export const saveRun = (run, userId) => use().save(run, userId);
export const renameRun = (id, title, note, userId) => use().rename(id, title, note, userId);
export const deleteRun = (id, userId) => use().remove(id, userId);
