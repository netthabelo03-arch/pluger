// Runner rewards: the kilometres run last month earn a small percentage off one product
// order this month. Pluger pays for it out of its own commission, so the reward is kept
// small (at most 10%, and never more than the commission on the order) and the seller earns
// the same as always. Bookings are paid at the salon, so rewards do not apply to services.
//
// Switched on by an admin, who also sets the levels. The database works the reward out again
// when it is used (054_runner_rewards.sql); the rules here are the same ones, for showing.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const DEFAULT_LEVELS = [{ km: 20, pct: 2 }, { km: 50, pct: 3 }, { km: 100, pct: 5 }];
export const MAX_PCT = 10;
export const COMMISSION_PCT = 14;
export const REWARDS_KEY = 'pluger.rewards.v1';
// Running's pace limits, the same ones the scoreboard uses for a run (community/board.js).
export const FASTEST_PACE_S = 150;
export const SLOWEST_PACE_S = 540;
const SAST = 2 * 3600000;

/** The first moment (as a Date) of the calendar month `back` months before `now`, South African time. */
export function monthStart(now = new Date(), back = 0) {
  const local = new Date(new Date(now).getTime() + SAST);
  return new Date(Date.UTC(local.getUTCFullYear(), local.getUTCMonth() - back, 1) - SAST);
}
export const monthName = (start) => new Date(new Date(start).getTime() + SAST).toLocaleDateString('en-ZA', { month: 'long', timeZone: 'UTC' });

/**
 * Does this run earn? Only a run: walking and cycling are on their own boards but earn
 * nothing, because Pluger does not pay people to walk. Beyond that: started with the
 * shoe's tag, GPS, at least 1 km, at running pace (2:30 to 9:00 per km on average),
 * saved within a day of finishing.
 */
export function runCounts(run) {
  if (run.activity !== undefined && run.activity !== null && run.activity !== 'run') return false;
  if (!run.tagged) return false; // started by tapping the shoe's tag (the pair's tracker)
  if (run.source !== 'gps' || (run.distance_m ?? 0) < 1000) return false;
  const pace = run.duration_s / (run.distance_m / 1000);
  if (pace < FASTEST_PACE_S || pace > SLOWEST_PACE_S) return false;
  if (Array.isArray(run.path) && run.path.length < 10) return false;
  if (run.created_at && new Date(run.created_at).getTime() > new Date(run.started_at).getTime() + run.duration_s * 1000 + 86400000) return false;
  return true;
}
/** The metres that count in the month starting at `start`: at most 42.2 km a day. */
export function countedMetres(runs, start) {
  const from = new Date(start).getTime();
  const to = monthStart(new Date(from + 40 * 86400000)).getTime();
  const days = new Map();
  for (const r of runs) {
    const at = new Date(r.started_at).getTime();
    if (at < from || at >= to || !runCounts(r)) continue;
    const day = new Date(at + SAST).toISOString().slice(0, 10);
    days.set(day, (days.get(day) ?? 0) + r.distance_m);
  }
  return [...days.values()].reduce((sum, m) => sum + Math.min(m, 42200), 0);
}
/** The percentage a number of metres earns, and the next level to aim for. */
export function levelFor(metres, levels = DEFAULT_LEVELS) {
  const reached = levels.filter((l) => l.km * 1000 <= metres);
  const next = levels.find((l) => l.km * 1000 > metres) ?? null;
  return { pct: reached.length ? Math.max(...reached.map((l) => l.pct)) : 0, next };
}
/** What comes off an order: the percent of the items, never more than Pluger's commission. */
export function rewardCents(itemsCents, commissionCents, pct, totalCents = itemsCents) {
  return Math.max(0, Math.min(Math.round(itemsCents * pct / 100), commissionCents, totalCents - 100));
}
export function checkLevels(rows) {
  const levels = rows.map((r) => ({ km: Number(String(r.km).trim()), pct: Number(String(r.pct).trim()) })).filter((l) => l.km || l.pct);
  if (levels.length < 1 || levels.length > 5) return { ok: false, error: 'Set between 1 and 5 levels.', levels };
  let km = 0; let pct = 0;
  for (const l of levels) {
    if (!Number.isInteger(l.km) || !Number.isInteger(l.pct) || l.km < 1 || l.km > 1000 || l.pct < 1 || l.pct > MAX_PCT) return { ok: false, error: `Kilometres must be 1 to 1000 and the percentage 1 to ${MAX_PCT}, in whole numbers.`, levels };
    if (l.km <= km || l.pct <= pct) return { ok: false, error: 'Each level must need more kilometres and give a bigger percentage than the one before.', levels };
    km = l.km; pct = l.pct;
  }
  return { ok: true, error: null, levels };
}
/** One sentence for the runner. */
export function rewardText(reward, now = new Date()) {
  const last = monthName(monthStart(now, 1)); const km = (m) => (m / 1000).toFixed(1).replace(/\.0$/, '');
  if (reward.pct && reward.used) return `You used your ${reward.pct}% runner reward this month. Keep running for next month’s.`;
  if (reward.pct) return `You ran ${km(reward.last_metres)} km in ${last}: ${reward.pct}% off one product order this month.`;
  const first = reward.levels[0];
  return `Run ${first.km} km in a month, starting each run with a tap on your shoe’s tag, and get ${first.pct}% off one product order the month after.`;
}
export function progressText(reward) {
  const { pct, next } = levelFor(reward.this_metres, reward.levels);
  const done = (reward.this_metres / 1000).toFixed(1).replace(/\.0$/, '');
  if (!next) return `${done} km this month: the top reward (${pct}%) is yours next month.`;
  const left = Math.ceil((next.km * 1000 - reward.this_metres) / 100) / 10;
  return `${done} km this month. ${left} km more for ${next.pct}% off next month${pct ? ` (you already have ${pct}%)` : ''}.`;
}

// ---------------------------------------------------------------- storage
export function createDemoRewards(store = globalThis.localStorage, { clock = () => new Date(), runsOf = () => [] } = {}) {
  const load = () => { try { return { on: false, levels: DEFAULT_LEVELS, used: {}, ...JSON.parse(store.getItem(REWARDS_KEY) ?? '{}') }; } catch { return { on: false, levels: DEFAULT_LEVELS, used: {} }; } };
  const put = (d) => store.setItem(REWARDS_KEY, JSON.stringify(d));
  const monthKey = (userId) => `${userId}:${monthStart(clock()).toISOString().slice(0, 7)}`;
  return {
    async settings() { const d = load(); return { on: d.on, levels: d.levels }; },
    async setOn(on, { admin = false } = {}) { if (!admin) throw { code: '42501', message: 'Admins only' }; put({ ...load(), on: Boolean(on) }); },
    async setLevels(levels, { admin = false } = {}) {
      if (!admin) throw { code: '42501', message: 'Admins only' };
      const check = checkLevels(levels);
      if (!check.ok) throw { code: '22023', message: check.error };
      put({ ...load(), levels: check.levels });
    },
    async mine(userId) {
      const d = load(); const runs = await runsOf(userId);
      const last = countedMetres(runs, monthStart(clock(), 1)); const now = countedMetres(runs, monthStart(clock()));
      return { on: d.on, levels: d.levels, last_metres: last, this_metres: now, pct: d.on ? levelFor(last, d.levels).pct : 0, used: Boolean(d.used[monthKey(userId)]) };
    },
    /** Demo only: mark this month's reward as used on an order. */
    async markUsed(userId, orderId) { const d = load(); d.used[monthKey(userId)] = orderId; put(d); },
    async freeUp(userId) { const d = load(); delete d.used[monthKey(userId)]; put(d); },
  };
}
const supabaseRewards = {
  async settings() {
    const client = await getClient();
    const { data } = await client.from('app_settings').select('rewards_on, reward_levels').maybeSingle();
    return { on: Boolean(data?.rewards_on), levels: data?.reward_levels ?? DEFAULT_LEVELS };
  },
  async setOn(on) { const client = await getClient(); const { error } = await client.rpc('set_rewards_on', { turn_on: Boolean(on) }); if (error) throw error; },
  async setLevels(levels) {
    const check = checkLevels(levels);
    if (!check.ok) throw { code: '22023', message: check.error };
    const client = await getClient(); const { error } = await client.rpc('set_reward_levels', { levels: check.levels }); if (error) throw error;
  },
  async mine() {
    const client = await getClient();
    const { data, error } = await client.rpc('my_runner_reward');
    if (error) throw error;
    return data ?? { on: false, levels: DEFAULT_LEVELS, last_metres: 0, this_metres: 0, pct: 0, used: false };
  },
};
let backend = null;
/** Demo mode needs the runner's runs; runs.js is loaded only when asked for. */
const demoBackend = () => createDemoRewards(globalThis.localStorage, {
  runsOf: async (userId) => { const { listRuns, getRun } = await import('./runs.js'); const list = await listRuns(userId); return Promise.all(list.map((r) => getRun(r.id, userId))); },
});
const use = () => (backend ??= isConfigured() ? supabaseRewards : demoBackend());
export const rewardSettings = () => Promise.resolve().then(() => use().settings()).catch(() => ({ on: false, levels: DEFAULT_LEVELS }));
export const setRewardsOn = (on, options) => use().setOn(on, options);
export const setRewardLevels = (levels, options) => use().setLevels(levels, options);
/** The runner's reward, or null when rewards are off or cannot be read. */
export const myReward = (userId) => Promise.resolve().then(() => use().mine(userId)).then((r) => (r?.on ? r : null)).catch(() => null);
export const demoRewards = () => (isConfigured() ? null : use());
