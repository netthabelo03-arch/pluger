// The Pluger Run scoreboard: a board for each crew and one for all runners, ranked by the
// kilometres run in the season. The database does the counting (059_scoreboard.sql), because
// nobody may read another runner's runs; the rules here are the same ones, for showing and
// for the demo copy.
//
//   * A run, walk or ride counts when it was recorded with GPS, is long enough, moved at a
//     believable speed for what it says it is, and was saved within a day. Each activity has
//     its own numbers (ACTIVITY_RULES) and its own board: an hour on a bike covers three to
//     four times an hour of running, so one shared board by kilometres would bury the rest.
//   * A season is a year. Its winner is shown on 30 and 31 December, so the season closes at
//     the end of 29 December and runs on 30 and 31 December count toward the next season.

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

/**
 * What counts, per activity. The person says which one they are doing before they start;
 * these numbers only check that the movement is believable for that choice.
 *   minMetres   anything shorter never counts
 *   fastest/slowestPaceS   seconds per kilometre, the window the average must fall in
 *   dayCapM     the most one day can add, so nobody banks a whole holiday in one go
 *   shows       'pace' for minutes per kilometre, 'speed' for km/h: nobody says 2:17 per km on a bike
 */
export const ACTIVITY_RULES = {
  run: { minMetres: 2000, fastestPaceS: 150, slowestPaceS: 540, dayCapM: 42200, shows: 'pace', name: 'Run', doing: 'run' },
  walk: { minMetres: 2000, fastestPaceS: 540, slowestPaceS: 1200, dayCapM: 30000, shows: 'pace', name: 'Walk', doing: 'walk' },
  cycle: { minMetres: 5000, fastestPaceS: 60, slowestPaceS: 360, dayCapM: 160000, shows: 'speed', name: 'Cycle', doing: 'ride' },
};
export const ACTIVITIES = Object.keys(ACTIVITY_RULES);
export const DEFAULT_ACTIVITY = 'run';

/** The activity a row claims to be. Everything saved before this existed is a run. */
export const activityOf = (run) => (ACTIVITY_RULES[run?.activity] ? run.activity : DEFAULT_ACTIVITY);
export const rulesFor = (activity) => ACTIVITY_RULES[activity] ?? ACTIVITY_RULES[DEFAULT_ACTIVITY];

// Running's numbers keep their old names: the rest of Pluger, and the database, still use them.
export const FASTEST_PACE_S = ACTIVITY_RULES.run.fastestPaceS; // 2:30 per km
export const SLOWEST_PACE_S = ACTIVITY_RULES.run.slowestPaceS; // 9:00 per km: slower than this is a walk
export const MIN_RUN_M = ACTIVITY_RULES.run.minMetres; // a run shorter than 2 km never counts
export const DAY_CAP_M = ACTIVITY_RULES.run.dayCapM;
export const BOARD_TOP = 50;
const SAST = 2 * 3600000;
const DAY = 86400000;

/** The South African calendar date of a moment, as [year, month (1-12), day]. */
function sastDate(at) {
  const d = new Date(new Date(at).getTime() + SAST);
  return [d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()];
}
const sastMidnight = (year, month, day) => new Date(Date.UTC(year, month - 1, day) - SAST);

/**
 * The season a moment falls in.
 * final: true on 30 and 31 December, when the season is closed and its winner is shown.
 */
export function seasonFor(now = new Date()) {
  const [year, month, day] = sastDate(now);
  const startsAt = sastMidnight(year - 1, 12, 30);
  const endsAt = sastMidnight(year, 12, 30);
  const final = month === 12 && day >= 30;
  const daysLeft = final ? 0 : Math.ceil((endsAt.getTime() - new Date(now).getTime()) / DAY);
  return { season: year, startsAt, endsAt, final, daysLeft };
}

/** Monday 00:00, South African time, of the week a moment falls in. */
export function weekStartOf(now = new Date()) {
  const [year, month, day] = sastDate(now);
  const weekday = (new Date(Date.UTC(year, month - 1, day)).getUTCDay() + 6) % 7; // Monday = 0
  return sastMidnight(year, month, day - weekday);
}

/** Does this run, walk or ride count for its own board? */
export function runCounts(run) {
  const rule = rulesFor(activityOf(run));
  if (run.source !== 'gps' || (run.distance_m ?? 0) < rule.minMetres) return false;
  const pace = run.duration_s / (run.distance_m / 1000);
  if (!(pace >= rule.fastestPaceS && pace <= rule.slowestPaceS)) return false;
  if (Array.isArray(run.path) && run.path.length < 10) return false;
  if (run.created_at && new Date(run.created_at).getTime() > new Date(run.started_at).getTime() + run.duration_s * 1000 + DAY) return false;
  return true;
}

/** A pace in seconds per km as the person reads it: "9:00 per km", or "60 km/h" for a ride. */
export function limitText(seconds, shows) {
  if (shows === 'speed') return `${Math.round(3600 / seconds)} km/h`;
  return `${Math.floor(seconds / 60)}:${String(Math.round(seconds % 60)).padStart(2, '0')} per km`;
}

/**
 * The believable window, in the order a person reads it. A faster pace is a smaller number
 * of seconds but a BIGGER speed, so a ride reads slowest first: "between 10 km/h and 60 km/h".
 */
export function windowText(rule) {
  return rule.shows === 'speed'
    ? `${limitText(rule.slowestPaceS, 'speed')} and ${limitText(rule.fastestPaceS, 'speed')}`
    : `${limitText(rule.fastestPaceS, 'pace')} and ${limitText(rule.slowestPaceS, 'pace')}`;
}

/** The same window with its unit said once: "2:30 and 9:00 per km", "10 and 60 km/h". */
export function shortWindow(rule) {
  const unit = rule.shows === 'speed' ? ' km/h' : ' per km';
  const [from, to] = windowText(rule).split(' and ');
  return `${from.replace(unit, '')} and ${to}`;
}

/** Why it does not count, in words, or '' when it does. */
export function whyNot(run) {
  if (runCounts(run)) return '';
  const activity = activityOf(run);
  const rule = rulesFor(activity);
  const what = rule.doing;
  if (run.source !== 'gps') return 'Typed in by hand, so it is not on the scoreboard.';
  if ((run.distance_m ?? 0) < rule.minMetres) return `Shorter than ${rule.minMetres / 1000} km, so it is not on the scoreboard.`;
  const pace = run.duration_s / (run.distance_m / 1000);
  if (pace > rule.slowestPaceS) {
    const slower = activity === 'run' ? ' Save it as a walk and it counts on the Walk board.' : '';
    return `Slower than ${limitText(rule.slowestPaceS, rule.shows)} on average, which is slow for a ${what}, so it is not on the scoreboard.${slower}`;
  }
  if (pace < rule.fastestPaceS) {
    const faster = activity === 'walk' ? ' Save it as a run and it counts on the Run board.' : '';
    return `Faster than ${limitText(rule.fastestPaceS, rule.shows)} on average, so it is not on the scoreboard.${faster}`;
  }
  return 'Not on the scoreboard.';
}

/**
 * A runner's counted runs in a season, and their total: at most 42.2 km a day.
 * week_m and week_s are the distance and time of the counted runs since Monday (of `now`).
 */
export function tally(runs, season = seasonFor(), now = new Date(), activity = DEFAULT_ACTIVITY) {
  const from = season.startsAt.getTime();
  const to = season.endsAt.getTime();
  const counted = (runs ?? []).filter((r) => {
    const t = new Date(r.started_at).getTime();
    return t >= from && t < to && activityOf(r) === activity && runCounts(r);
  });
  const days = new Map();
  for (const r of counted) {
    const key = sastDate(r.started_at).join('-');
    days.set(key, (days.get(key) ?? 0) + r.distance_m);
  }
  const cap = rulesFor(activity).dayCapM;
  let metres = 0;
  for (const m of days.values()) metres += Math.min(m, cap);
  const sorted = [...counted].sort((a, b) => String(b.started_at).localeCompare(String(a.started_at)));
  const week = weekStartOf(now).getTime();
  const thisWeek = counted.filter((r) => new Date(r.started_at).getTime() >= week);
  return {
    metres, runs: counted.length, last_run: sorted[0]?.started_at ?? null, list: sorted,
    week_m: thisWeek.reduce((n, r) => n + r.distance_m, 0), week_s: thisWeek.reduce((n, r) => n + r.duration_s, 0),
  };
}

/** Most kilometres first; equal kilometres: more runs first, then by name. Adds place (1, 2, 3…). */
export function ranked(rows) {
  return [...rows]
    .sort((a, b) => b.metres - a.metres || b.runs - a.runs || String(a.name).localeCompare(String(b.name)))
    .map((row, i) => ({ ...row, place: i + 1 }));
}

/** "Thandi M." from "Thandi Mokoena": what the all-runners board shows for a runner with no user name. */
export function shortName(full) {
  const words = String(full ?? '').trim().split(/\s+/).filter(Boolean);
  if (!words.length) return 'A runner';
  const first = words[0].charAt(0).toUpperCase() + words[0].slice(1);
  return words.length > 1 ? `${first} ${words[words.length - 1].charAt(0).toUpperCase()}.` : first;
}

/** "412.6 km" */
export const boardKm = (metres) => `${(Math.round((metres ?? 0) / 100) / 10).toLocaleString('en-ZA', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).replace(',', '.')} km`;

/**
 * A runner's pace for this week: the time of all their counted runs since Monday divided by
 * their distance, as "5:42 /km". '' when they have not run this week (or the board is older).
 */
export function weekPace(row) {
  const metres = Number(row?.week_m ?? 0);
  const seconds = Number(row?.week_s ?? 0);
  if (!(metres > 0) || !(seconds > 0)) return '';
  const pace = Math.round(seconds / (metres / 1000));
  return `${Math.floor(pace / 60)}:${String(pace % 60).padStart(2, '0')} /km`;
}

/** The line about this week under a runner's name. */
export function weekLine(row) {
  const pace = weekPace(row);
  return pace ? `This week: ${pace} over ${boardKm(row.week_m)}` : 'This week: no runs yet';
}

/** "1st", "2nd", "3rd", "4th", "11th", "22nd" */
export function placeText(n) {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", or '' when there is no run. */
export function agoText(when, now = new Date()) {
  if (!when) return '';
  const a = sastDate(when); const b = sastDate(now);
  const days = Math.round((Date.UTC(b[0], b[1] - 1, b[2]) - Date.UTC(a[0], a[1] - 1, a[2])) / DAY);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 14) return `${days} days ago`;
  return `${Math.floor(days / 7)} weeks ago`;
}

/** The line under the season name: how long is left, or that it is closed. */
export function seasonLine(season, now = new Date()) {
  if (season.final) return `Closed. Season ${season.season + 1} starts on 1 January.`;
  const left = Math.ceil((new Date(season.endsAt).getTime() - new Date(now).getTime()) / DAY);
  return `${left} day${left === 1 ? '' : 's'} left`;
}

// ---------------------------------------------------------------- the database

const fromDb = (data) => ({ ...data, startsAt: new Date(data.starts_at), endsAt: new Date(data.ends_at) });

const real = {
  async crewBoard(crewId, activity = DEFAULT_ACTIVITY) {
    const client = await getClient();
    const { data, error } = await client.rpc('crew_board', { crew: crewId, doing: activity });
    if (error) throw error;
    return { ...fromDb(data), rows: ranked(data.rows.map((r) => ({ ...r, metres: Number(r.metres), runs: Number(r.runs) }))) }; // week_m and week_s ride along
  },
  async crewBoardRuns(crewId, runnerId, activity = DEFAULT_ACTIVITY) {
    const client = await getClient();
    const { data, error } = await client.rpc('crew_board_runs', { crew: crewId, runner: runnerId, doing: activity });
    if (error) throw error;
    return data ?? [];
  },
  async runnerBoard(activity = DEFAULT_ACTIVITY) {
    const client = await getClient();
    const { data, error } = await client.rpc('runner_board', { doing: activity });
    if (error) throw error;
    return { ...fromDb(data), rows: (data.rows ?? []).map((r) => ({ ...r, metres: Number(r.metres), runs: Number(r.runs) })) };
  },
};

// ---------------------------------------------------------------- the demo copy
// The person's own runs are real (kept on this device); the other runners are samples.

const SAMPLES = [
  ['s1', 'Sipho Khumalo', 'Soweto Striders', 9.8, 6], ['s2', 'Lerato Nkosi', 'Soweto Striders', 7.2, 8],
  ['s3', 'Bongani Zulu', 'Vaal Road Runners', 5.4, 12], ['s4', 'Naledi Phiri', 'Tshwane Trailers', 4.1, 20],
  ['s5', 'Kagiso Tau', 'Tshwane Trailers', 11.5, 4], ['s6', 'Zanele Dube', 'Vaal Road Runners', 12.6, 4],
  ['s7', 'Thabo Radebe', null, 10.4, 5], ['s8', 'Ayanda Sithole', 'Vaal Road Runners', 6.3, 9],
];

/** Seconds per kilometre a sample mover keeps, believable for what they are doing. */
const SAMPLE_PACE = { run: 340, walk: 780, cycle: 150 };

/** A sample person's outings this season: one every `gap` days, each `km` long. */
function sampleRuns(km, gap, season, now, activity = DEFAULT_ACTIVITY) {
  const runs = [];
  const far = activity === 'cycle' ? km * 3 : activity === 'walk' ? km * 0.6 : km; // a ride covers more ground, a walk less
  const end = Math.min(new Date(now).getTime(), season.endsAt.getTime() - 1);
  for (let t = end - 6 * 3600000; t >= season.startsAt.getTime() && runs.length < 400; t -= gap * DAY) {
    runs.push({
      started_at: new Date(t).toISOString(), distance_m: Math.round(far * 1000),
      duration_s: Math.round(far * SAMPLE_PACE[activity]), source: 'gps', activity,
    });
  }
  return runs;
}

export function createDemoBoard({ myRuns, me, clock = () => new Date(), hidden = () => false } = {}) {
  async function everyone(activity = DEFAULT_ACTIVITY) {
    const now = clock();
    const season = seasonFor(now);
    const mine = tally(await myRuns(), season, now, activity);
    const rows = SAMPLES.map(([id, name, crew, km, gap]) => {
      const t = tally(sampleRuns(km, gap, season, now, activity), season, now, activity);
      return { user_id: id, name, crew, metres: t.metres, runs: t.runs, last_run: t.last_run, week_m: t.week_m, week_s: t.week_s, list: t.list, me: false };
    });
    rows.push({ user_id: me().id, name: me().name, username: me().username || null, crew: 'Soweto Striders', metres: mine.metres, runs: mine.runs, last_run: mine.last_run, week_m: mine.week_m, week_s: mine.week_s, list: mine.list, me: true });
    return { season, rows };
  }
  const head = (season) => ({ season: season.season, startsAt: season.startsAt, endsAt: season.endsAt, final: season.final });
  return {
    async crewBoard(_crewId, activity = DEFAULT_ACTIVITY) {
      const { season, rows } = await everyone(activity);
      // The demo crew: the person and the three sample runners of Soweto Striders and friends.
      const crew = rows.filter((r) => r.me || ['s1', 's2', 's3'].includes(r.user_id));
      return { ...head(season), rows: ranked(crew.map(({ list: _l, crew: _c, username, ...r }) => ({ ...r, name: username ?? r.name }))) };
    },
    async crewBoardRuns(_crewId, runnerId, activity = DEFAULT_ACTIVITY) {
      const { rows } = await everyone(activity);
      return (rows.find((r) => r.user_id === runnerId)?.list ?? []).slice(0, 200).map(({ started_at, distance_m, duration_s }) => ({ started_at, distance_m, duration_s }));
    },
    async runnerBoard(activity = DEFAULT_ACTIVITY) {
      const { season, rows } = await everyone(activity);
      const isHidden = Boolean(hidden());
      const all = ranked(rows.filter((r) => r.metres > 0 && !(r.me && isHidden)).map(({ list: _l, username, ...r }) => ({ ...r, name: username ?? shortName(r.name) })));
      const mine = all.find((r) => r.me);
      return {
        ...head(season), total: all.length, hidden: isHidden,
        rows: all.slice(0, BOARD_TOP).map(({ user_id: _u, last_run: _r, ...r }) => r),
        me: mine ? { place: mine.place, metres: mine.metres, runs: mine.runs, week_m: mine.week_m, week_s: mine.week_s, to_next_m: mine.place > 1 ? all[mine.place - 2].metres - mine.metres : null } : null,
      };
    },
  };
}

let demo = null;
let demoSetup = null;
/** The demo copy needs to know whose runs are real: set once by the screens (see screens/board.js). */
export function useDemoBoard(setup) { demoSetup = setup; demo = null; }
function use() {
  if (isConfigured()) return real;
  demo ??= createDemoBoard(demoSetup ?? { myRuns: async () => [], me: () => ({ id: 'me', name: 'You' }) });
  return demo;
}
export const crewBoard = (crewId, activity = DEFAULT_ACTIVITY) => use().crewBoard(crewId, activity);
export const crewBoardRuns = (crewId, runnerId, activity = DEFAULT_ACTIVITY) => use().crewBoardRuns(crewId, runnerId, activity);
export const runnerBoard = (activity = DEFAULT_ACTIVITY) => use().runnerBoard(activity);
