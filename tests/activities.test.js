// Sprint 33: walking and cycling. Each gets its own board; only running earns.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ACTIVITY_RULES, ACTIVITIES, DEFAULT_ACTIVITY, activityOf, rulesFor, limitText, windowText, runCounts, whyNot, tally, seasonFor, createDemoBoard } from '../src/community/board.js';
import { runCounts as earns } from '../src/community/rewards.js';
import { kmAnnouncement, spokenSpeed, coachPrefs, saveCoachPrefs } from '../src/community/coach.js';
import { speedText } from '../src/community/runs.js';

const outing = (activity, km, minutes, extra = {}) => ({
  activity, source: 'gps', distance_m: km * 1000, duration_s: minutes * 60, path: new Array(20), ...extra,
});

test('three activities, each with its own numbers', () => {
  assert.deepEqual(ACTIVITIES, ['run', 'walk', 'cycle']);
  assert.equal(DEFAULT_ACTIVITY, 'run');
  assert.equal(ACTIVITY_RULES.cycle.shows, 'speed', 'nobody rides to a pace');
  assert.equal(ACTIVITY_RULES.run.shows, 'pace');
  // A ride has to go further to count, and its day holds more.
  assert.ok(ACTIVITY_RULES.cycle.minMetres > ACTIVITY_RULES.run.minMetres);
  assert.ok(ACTIVITY_RULES.cycle.dayCapM > ACTIVITY_RULES.run.dayCapM);
  assert.ok(ACTIVITY_RULES.walk.dayCapM < ACTIVITY_RULES.run.dayCapM);
  // The windows meet rather than overlap: 9:00 per km is where a run becomes a walk.
  assert.equal(ACTIVITY_RULES.run.slowestPaceS, ACTIVITY_RULES.walk.fastestPaceS);
});

test('everything saved before this is a run, and still counts as one', () => {
  assert.equal(activityOf({}), 'run');
  assert.equal(activityOf({ activity: null }), 'run');
  assert.equal(activityOf({ activity: 'nonsense' }), 'run');
  assert.equal(activityOf({ activity: 'cycle' }), 'cycle');
  assert.equal(runCounts({ source: 'gps', distance_m: 5000, duration_s: 1800, path: new Array(20) }), true);
});

test('each activity is judged by its own window', () => {
  assert.equal(runCounts(outing('run', 5, 30)), true);
  assert.equal(runCounts(outing('run', 5, 60)), false, '12:00 per km is a walk, not a run');
  assert.equal(runCounts(outing('walk', 5, 60)), true);
  assert.equal(runCounts(outing('walk', 5, 20)), false, '4:00 per km is a run, not a walk');
  assert.equal(runCounts(outing('cycle', 20, 45)), true);
  assert.equal(runCounts(outing('cycle', 3, 8)), false, 'a ride under 5 km never counts');
  assert.equal(runCounts(outing('cycle', 20, 180)), false, '6.7 km/h is not a ride');
});

test('when it does not count, it says so in that activity’s own words', () => {
  assert.match(whyNot(outing('run', 5, 60)), /slow for a run/);
  assert.match(whyNot(outing('run', 5, 60)), /Save it as a walk/);
  assert.match(whyNot(outing('walk', 5, 20)), /Save it as a run/);
  assert.match(whyNot(outing('cycle', 3, 8)), /Shorter than 5 km/);
  assert.match(whyNot(outing('cycle', 20, 180)), /10 km\/h/, 'a ride is told in km/h, not minutes per km');
  assert.equal(limitText(540, 'pace'), '9:00 per km');
  assert.equal(limitText(60, 'speed'), '60 km/h');
  assert.equal(limitText(360, 'speed'), '10 km/h');
  // A faster pace is fewer seconds but a bigger speed, so a ride reads slowest first.
  assert.equal(windowText(ACTIVITY_RULES.cycle), '10 km/h and 60 km/h');
  assert.equal(windowText(ACTIVITY_RULES.run), '2:30 per km and 9:00 per km');
});

test('a tally only counts the activity asked for, with that activity’s daily cap', () => {
  const season = seasonFor(new Date('2026-06-15T09:00:00+02:00'));
  const now = new Date('2026-06-15T09:00:00+02:00');
  const when = (day) => `2026-06-${String(day).padStart(2, '0')}T06:00:00+02:00`;
  const runs = [
    { ...outing('run', 10, 55), started_at: when(10) },
    { ...outing('walk', 8, 90), started_at: when(11) },
    { ...outing('cycle', 40, 90), started_at: when(12) },
  ];
  assert.equal(tally(runs, season, now, 'run').metres, 10000);
  assert.equal(tally(runs, season, now, 'walk').metres, 8000);
  assert.equal(tally(runs, season, now, 'cycle').metres, 40000);
  assert.equal(tally(runs, season, now).metres, 10000, 'no activity asked for means running');
  // One enormous day of riding is capped at the cycling cap, not the running one.
  const epic = [{ ...outing('cycle', 300, 600), started_at: when(13) }];
  assert.equal(tally(epic, season, now, 'cycle').metres, ACTIVITY_RULES.cycle.dayCapM);
});

test('walking and cycling earn nothing: Pluger does not pay people to walk', () => {
  const tagged = (activity) => ({ ...outing(activity, 5, 30), tagged: true });
  assert.equal(earns(tagged('run')), true);
  assert.equal(earns(tagged('walk')), false);
  assert.equal(earns(tagged('cycle')), false);
  assert.equal(earns({ ...outing(undefined, 5, 30), tagged: true }), true, 'an older run still earns');
  // And the database agrees, which is the one that actually pays.
  const sql = readFileSync(new URL('../supabase/062_walk_cycle.sql', import.meta.url), 'utf8');
  assert.match(sql, /reward_metres[\s\S]*coalesce\(r\.activity, 'run'\) = 'run'/);
});

test('the voice talks in km/h on a bike and in pace on foot', () => {
  assert.match(kmAnnouncement({ km: 5, seconds: 1690, lastKmSeconds: 331 }), /Average pace, .* per kilometre\./);
  const ride = kmAnnouncement({ km: 20, seconds: 2700, lastKmSeconds: 130, shows: 'speed' });
  assert.match(ride, /Average speed, 26\.7 kilometres an hour\./);
  assert.match(ride, /Last kilometre at /);
  assert.ok(!ride.includes('per kilometre'), 'nobody rides to a pace');
  assert.equal(spokenSpeed(150), '24 kilometres an hour');
  assert.equal(spokenSpeed(0), '');
  assert.equal(speedText(2700, 20000), '26.7');
});

test('the activity picked last time is remembered', () => {
  const mem = new Map();
  const store = { getItem: (k) => mem.get(k) ?? null, setItem: (k, v) => mem.set(k, v) };
  assert.equal(coachPrefs(store).activity, 'run');
  saveCoachPrefs({ voice: true, lock: true, phone: true, activity: 'cycle' }, store);
  assert.equal(coachPrefs(store).activity, 'cycle');
});

test('the demo copy fills all three boards, and a ride board is the longest', async () => {
  const board = createDemoBoard({ myRuns: async () => [], me: () => ({ id: 'me', name: 'You' }) });
  const [run, walk, cycle] = await Promise.all([board.runnerBoard('run'), board.runnerBoard('walk'), board.runnerBoard('cycle')]);
  for (const b of [run, walk, cycle]) assert.ok(b.rows.length >= 3, 'every board has people on it');
  assert.ok(cycle.rows[0].metres > run.rows[0].metres, 'an hour on a bike covers more ground');
  assert.notEqual(run.rows[0].metres, walk.rows[0].metres, 'the boards are not the same list');
});

test('the migration adds the column, drops the old shapes and keeps old rows as runs', () => {
  const sql = readFileSync(new URL('../supabase/062_walk_cycle.sql', import.meta.url), 'utf8');
  assert.match(sql, /add column if not exists activity text not null default 'run'/);
  assert.match(sql, /check \(activity in \('run', 'walk', 'cycle'\)\)/);
  // Both shapes alive at once would make a one-argument call ambiguous, and Postgres refuses it.
  for (const gone of ['public.crew_board(uuid)', 'public.crew_board_runs(uuid, uuid)', 'public.runner_board()']) {
    assert.ok(sql.includes(`drop function if exists ${gone};`), `drops ${gone}`);
  }
  // The numbers in the database must match the ones the screens show.
  for (const [id, rule] of Object.entries(ACTIVITY_RULES)) {
    const row = new RegExp(`'${id}',\\s*${rule.minMetres},\\s*${rule.fastestPaceS},\\s*${rule.slowestPaceS},\\s*${rule.dayCapM}`);
    assert.match(sql, row, `${id}: the database and src/community/board.js agree`);
  }
});

// The Start screen (10 Dec 2026): the question and Start, nothing else.
test('before a run the screen asks what you are doing; the numbers wait', () => {
  const screen = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  // The numbers mean nothing before the run, so they are one block that waits.
  assert.match(screen, /const numbers = el\('div', \{ class: 'rec__numbers' \}/);
  assert.match(screen, /numbers\.hidden = !going;/);
  assert.match(screen, /askLabel\.hidden = going;/);
  // Two switches on the screen; the rest folded away, the way the voice sample is.
  assert.match(screen, /const coachBox = el\('div', \{ class: 'coach' \}, \[\s*voiceSwitch\.node,\s*phoneSwitch\.node,\s*phoneStatus,\s*\]\);/);
  assert.match(screen, /const more = el\('details', \{ class: 'more' \}/);
  for (const folded of ['lockSwitch.node', 'shareBox']) {
    const body = screen.slice(screen.indexOf("const more = el('details'"), screen.indexOf('  let watchId'));
    assert.ok(body.includes(folded), `${folded} is inside the fold`);
  }
  // Sharing is wanted most while running, so the fold stays reachable the whole time.
  assert.ok(!screen.includes('more.hidden = going'), 'the fold is not taken away mid-run');
  // Turning the voice on opens the fold, so the sample it reveals is actually seen.
  assert.match(screen, /if \(on\) more\.open = true;/);
  // GPS is a word in the head, with the long version only when something is wrong.
  assert.match(screen, /screenHead\('Run', '#\/run\/activity', gps\)/);
  assert.match(screen, /sayGps\('Finding GPS…'\)/);
});

test('the recorder is light or dark with the phone, like every other screen', () => {
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  // It used to be painted black by hand, so it stayed black on a white phone. Every rule of
  // the recorder now takes its colours from the theme; only the white knob of a switch is fixed.
  const rules = css.split('\n').filter((line) => /^\.(rec|coach|switch|pick\b|pick\[|more|rec-share|count)/.test(line));
  assert.ok(rules.length > 30, 'the recorder rules are found');
  const painted = rules.filter((line) => /#[0-9a-fA-F]{3,6}\b|rgba?\(/.test(line) && !line.startsWith('.switch__knob'));
  assert.deepEqual(painted, [], 'no hand-painted colours left in the recorder');
  // The big number is the deep gold on white and gold on black: plain gold on white is too faint.
  assert.match(css, /\.rec__km \{[^}]*color: var\(--color-link\)/);
  // Finish is the opposite of the ground in either light.
  assert.match(css, /\.rec__btn--stop \{ background: var\(--color-text\); border-color: var\(--color-text\); color: var\(--color-panel\); \}/);
  assert.match(css, /\.rec__go \.rec__btn--go \{ width: 182px; height: 182px;/);
  assert.match(css, /\.rec__numbers \{ display: flex; flex-direction: column;/);
});

test('the rule is said in few words: the unit once, not twice', async () => {
  const { shortWindow, ACTIVITY_RULES } = await import('../src/community/board.js');
  assert.equal(shortWindow(ACTIVITY_RULES.run), '2:30 and 9:00 per km');
  assert.equal(shortWindow(ACTIVITY_RULES.walk), '9:00 and 20:00 per km');
  assert.equal(shortWindow(ACTIVITY_RULES.cycle), '10 and 60 km/h');
});

test('the Run screen is clean: a switch is a name and a switch, and the explaining is folded away', () => {
  const screen = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  // No sentence under a switch any more, and the row is named as in the design.
  assert.doesNotMatch(screen, /prefSwitch\(\{[^}]*about:/);
  assert.match(screen, /el\('span', \{ class: 'switch__text', text: label \}\)/);
  assert.match(screen, /id: 'phone-lock', label: 'Lock screen controls',/);
  assert.match(screen, /id: 'voice-coach', label: 'Voice coach',/);
  // No card round a row.
  const row = css.split('\n').find((line) => line.startsWith('.switch {'));
  assert.doesNotMatch(row, /border/);
  assert.match(row, /min-height: 52px/); // still a full thumb's height
  // What the switches do is still said, once, under More options.
  const fold = screen.slice(screen.indexOf("const more = el('details'"));
  assert.match(fold, /Lock screen controls put Pause, End and SOS on your phone’s own lock screen/);
  assert.match(fold, /some phones pause the music/);
  // The card is a title and one line.
  assert.match(screen, /countsTitle\.textContent = `Counts on the \$\{rule\.name\} board`/);
  assert.match(screen, /Rewards are for running only\./);
  // A working lock screen says nothing during a run; a line shows only when the runner must act.
  assert.match(screen, /phoneStatus\.hidden = !prefs\.phone \|\| !state\.startedAt \|\| where === 'on'/);
  // The empty Pause and Finish row is hidden before a run, so it holds no gap open.
  assert.match(screen, /buttons\.hidden = !going;/);
});

test('the home Start button starts what you did last, with Run, Walk and Cycle under it', () => {
  const home = readFileSync(new URL('../src/screens/run.js', import.meta.url), 'utf8');
  const board = readFileSync(new URL('../src/screens/board.js', import.meta.url), 'utf8');
  const recorder = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  const ui = readFileSync(new URL('../src/community/ui.js', import.meta.url), 'utf8');
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  // One saved choice, shared with the recorder, so the home and the recorder cannot disagree.
  assert.match(home, /let doing = ACTIVITY_RULES\[coachPrefs\(\)\.activity\] \? coachPrefs\(\)\.activity : DEFAULT_ACTIVITY;/);
  assert.match(home, /saveCoachPrefs\(\{ \.\.\.coachPrefs\(\), activity: id \}\);/);
  // The button says what it starts, to the eye and to a screen reader.
  assert.match(home, /circle\.setAttribute\('aria-label', `Start my \$\{thing\}`\);/);
  assert.match(home, /el\('span', \{ text: `my \$\{thing\}` \}\)/);
  assert.match(home, /class: 'start-pick', role: 'group', 'aria-label': 'What are you doing\?'/);
  // The scoreboard under it is that activity's board, and the full scoreboard opens on it too.
  assert.match(home, /boardSlot\.replaceChildren\(boardPreview\(\{ session, activity: doing \}\)\);/);
  assert.match(board, /export function boardPreview\(\{ session = null, activity = DEFAULT_ACTIVITY \} = \{\}\)/);
  assert.match(board, /return runnerBoard\(activity\);/);
  assert.match(board, /let activity = ACTIVITY_RULES\[coachPrefs\(\)\.activity\] \? coachPrefs\(\)\.activity : DEFAULT_ACTIVITY;/);
  // One set of pictures for both screens.
  assert.match(ui, /export function activityIcon\(activity, size = 26\)/);
  assert.match(home, /activityIcon\(doing, 46\)/);
  assert.match(recorder, /button\.append\(activityIcon\(id\), el\('span', \{ text: rule\.name \}\)\);/);
  assert.doesNotMatch(recorder, /PICK_ICON/);
  assert.doesNotMatch(home, /function startIcon/);
  // A full thumb's height each, and gone on a laptop, where a run cannot be recorded.
  assert.match(css, /\.start-pick__choice \{[^}]*min-height: 44px;/);
  assert.match(css, /@media \(min-width: 1024px\) \{ \.start-circle, \.start-circle__note, \.start-pick \{ display: none; \}/);
  // On black, the strip at the foot of the scoreboard card is readable.
  assert.match(css, /:root\[data-theme="dark"\] \.board-preview__mine \{ background: var\(--color-surface\); color: var\(--color-text\); \}/);
});

// The runs table lets a signed-in person insert only the columns named one by one. 062 added
// runs.activity and the recorder began sending it, but nothing named it, so every Finish was
// refused. This reads the grants out of the migrations and holds the recorder to them.
function mayInsert(table) {
  const dir = new URL('../supabase/', import.meta.url);
  const allowed = new Set();
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const sql = readFileSync(new URL(file, dir), 'utf8').replace(/--[^\n]*/g, '');
    for (const grant of sql.matchAll(/grant\s+([^;]*?)\s+on\s+(?:table\s+)?public\.(\w+)\s+to\s+([\w, ]+);/gis)) {
      if (grant[2] !== table || !/authenticated/.test(grant[3])) continue;
      for (const part of grant[1].matchAll(/insert\s*\(([^)]*)\)/gi)) for (const col of part[1].split(',')) allowed.add(col.trim());
    }
  }
  return allowed;
}

test('everything the recorder saves with a run, the database lets a signed-in person save', () => {
  const allowed = mayInsert('runs');
  const recorder = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  const start = recorder.indexOf('await saveRun({');
  const sent = recorder.slice(start, recorder.indexOf('}, userId);', start));
  const columns = [...sent.matchAll(/^\s*(?:\.\.\.\(wornId \? \{ )?([a-z_]+):/gm)].map((m) => m[1]);
  assert.ok(columns.includes('activity') && columns.includes('started_at') && columns.includes('shoe_id'), `read the columns: ${columns}`);
  for (const column of columns) assert.ok(allowed.has(column), `runs.${column} is sent on Finish but no migration grants insert on it`);
  // Insert only: what a run was cannot be changed afterwards.
  const grant = readFileSync(new URL('../supabase/063_run_activity_grant.sql', import.meta.url), 'utf8').replace(/--[^\n]*/g, '');
  assert.match(grant, /grant insert \(activity\) on public\.runs to authenticated;/);
  assert.doesNotMatch(grant, /update/i);
});

test('a save that fails says so truthfully: only no signal asks the runner to get online', () => {
  const recorder = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  assert.match(recorder, /const offline = globalThis\.navigator\?\.onLine === false;/);
  assert.match(recorder, /'No signal\. Your run is kept on this phone; press Finish again when you are online\.'/);
  assert.match(recorder, /`Your run could not be saved: \$\{friendlyAuthError\(e\)\} It is kept on this phone; press Finish to try again\.`/);
});

test('everything a thumb presses is at least 44 px tall', () => {
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  const rule = (selector) => css.split('\n').find((line) => line.startsWith(`${selector} {`)) ?? '';
  // The compatibility test measured these under 44 px on every phone (BC-D2).
  for (const selector of ['.seg__tab', '.chip-link--small', '.brand', '.footer-links a', '.link-row a', '.text-link', '.see-all', '.save-button', '.vote', '.back-link', '.text-button']) {
    assert.match(rule(selector), /min-height: 44px/, `${selector} is 44 px tall`);
  }
  assert.match(css, /\.chip-link \{\n  flex: none; display: inline-flex; align-items: center; min-height: 44px;/);
  assert.match(rule('.shop-actions .button'), /min-height: 44px; height: 44px/);
  assert.match(rule('.stepper__button'), /width: 44px; height: 44px/);
  assert.match(rule('.card-heart'), /width: 44px; height: 44px/);
  // A link in the middle of a sentence stays part of the line.
  assert.match(css, /p > \.text-link, b > \.text-link, span > \.text-link, li > \.text-link, \.field__hint \.text-link \{ display: inline; min-height: 0;/);
});

