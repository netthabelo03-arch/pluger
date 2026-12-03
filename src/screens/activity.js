// My activity, like the Nike Run Club app:
//   #/run/activity        this week, the last 8 weeks, personal bests, every past run
//   #/run/record          record a run with the phone's GPS (pause, resume, finish)
//   #/run/activity/<id>   one run: route, distance, time, pace, kilometre splits
// Runs are private to the runner.

import {
  acceptPoint, paceText, kmText, timeText, thinPath, kmSplits, totals, weeklyKm, personalBests, runName,
  checkManualRun, weekStart, listRuns, getRun, saveRun, renameRun, deleteRun,
} from '../community/runs.js';
import { screenHead, needLogin } from '../community/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

const DRAFT_KEY = 'pluger.run.draft';
const day = (iso) => new Date(iso).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short' });
const monthName = (iso) => new Date(iso).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });

function stat(value, label, big = false) {
  return el('div', { class: `act-stat${big ? ' act-stat--big' : ''}` }, [el('b', { text: value }), el('span', { text: label })]);
}

// ---------------------------------------------------------------- list

export async function renderActivity({ session, navigate }) {
  const userId = session?.user?.id;
  if (!userId) { needLogin(navigate); return []; }
  const runs = await listRuns(userId);
  const now = new Date();
  const week = totals(runs, weekStart(now));
  const all = totals(runs);
  const bars = weeklyKm(runs, 8, now);
  const peak = Math.max(1, ...bars.map((b) => b.km));
  const bests = personalBests(runs);

  const chart = el('div', { class: 'act-bars', role: 'img', 'aria-label': `Kilometres per week, last 8 weeks: ${bars.map((b) => b.km.toFixed(1)).join(', ')}` },
    bars.map((b, i) => el('div', { class: `act-bar${i === bars.length - 1 ? ' act-bar--now' : ''}` }, [
      el('span', { class: 'act-bar__km', text: b.km ? b.km.toFixed(b.km < 10 ? 1 : 0) : '' }),
      el('i', { class: 'act-bar__fill', style: `height:${Math.max(b.km ? 4 : 0, Math.round((b.km / peak) * 100))}%` }),
      el('span', { class: 'act-bar__day', text: b.from.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' }) }),
    ])));

  // Add a run by hand (treadmill, or the phone stayed home).
  const km = el('input', { class: 'input', inputmode: 'decimal', 'aria-label': 'Distance in km', placeholder: '5.0' });
  const mins = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Minutes', placeholder: '30' });
  const secs = el('input', { class: 'input', inputmode: 'numeric', 'aria-label': 'Seconds', placeholder: '00' });
  const local = new Date(Date.now() - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  const when = el('input', { class: 'input', type: 'datetime-local', value: local, max: local, 'aria-label': 'When you ran' });
  const manualMessage = messageBox();
  const add = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Save run' });
  const manual = el('form', { class: 'act-manual' }, [
    el('label', { class: 'field__label', text: 'Distance (km)' }), km,
    el('label', { class: 'field__label', text: 'Time (minutes and seconds)' }), el('div', { class: 'act-time' }, [mins, el('span', { text: ':' }), secs]),
    el('label', { class: 'field__label', text: 'When' }), when,
    manualMessage.node, add,
  ]);
  manual.addEventListener('submit', (event) => {
    event.preventDefault();
    const check = checkManualRun({ km: km.value, minutes: mins.value, seconds: secs.value, startedAt: when.value });
    if (!check.ok) { manualMessage.show(Object.values(check.errors)[0]); return; }
    whileBusy(add, 'Saving…', async () => {
      try { const id = await saveRun({ ...check.value, source: 'manual', path: [], splits: [] }, userId); navigate(`#/run/activity/${id}`); } catch (e) { manualMessage.show(friendlyAuthError(e)); }
    });
  });

  // Every run, newest first, grouped by month.
  const groups = [];
  for (const r of runs) {
    const m = monthName(r.started_at);
    if (groups.at(-1)?.month !== m) groups.push({ month: m, runs: [] });
    groups.at(-1).runs.push(r);
  }
  const list = groups.length ? groups.flatMap((g) => [
    el('h3', { class: 'act-month', text: `${g.month} · ${kmText(totals(g.runs).metres)} km` }),
    ...g.runs.map((r) => el('a', { href: `#/run/activity/${r.id}`, class: 'act-run' }, [
      el('div', { class: 'act-run__head' }, [el('b', { text: r.title || runName(r.started_at) }), el('span', { class: 'line__meta', text: `${day(r.started_at)}${r.source === 'manual' ? ' · added by hand' : ''}` })]),
      el('div', { class: 'act-run__stats' }, [stat(kmText(r.distance_m), 'km'), stat(paceText(r.duration_s, r.distance_m), 'pace /km'), stat(timeText(r.duration_s), 'time')]),
    ])),
  ]) : [el('p', { class: 'lead', text: 'No runs yet. Press Start a run before you head out, and your runs will show here.' })];

  return [
    screenHead('My activity', '#/run'),
    el('a', { href: '#/run/record', class: 'button button--primary act-start', text: 'Start a run' }),
    el('section', { class: 'act-card' }, [
      el('h2', { class: 'section-title', text: 'This week' }),
      el('div', { class: 'act-stats' }, [stat(kmText(week.metres), 'km', true), stat(String(week.runs), week.runs === 1 ? 'run' : 'runs'), stat(week.pace, 'avg pace /km'), stat(timeText(week.seconds), 'time')]),
      chart,
    ]),
    ...(bests ? [el('section', { class: 'act-card' }, [
      el('h2', { class: 'section-title', text: 'Personal bests' }),
      el('div', { class: 'act-stats' }, [
        stat(`${kmText(bests.longest.distance_m)} km`, 'longest run'),
        stat(bests.fastest ? paceText(bests.fastest.duration_s, bests.fastest.distance_m) : '–', 'fastest pace /km'),
        stat(`${bests.bestWeekKm.toFixed(1)} km`, 'best week'),
        stat(`${kmText(all.metres)} km`, `all time · ${all.runs} run${all.runs === 1 ? '' : 's'}`),
      ]),
    ])] : []),
    el('details', { class: 'act-card act-add' }, [el('summary', { text: 'Add a run by hand (treadmill, or ran without your phone)' }), manual]),
    el('h2', { class: 'section-title', text: 'Past runs' }),
    ...list,
    tabBar('home'),
  ];
}

// ---------------------------------------------------------------- record

export async function renderRecord({ session, navigate }) {
  const userId = session?.user?.id;
  if (!userId) { needLogin(navigate); return []; }

  // A run in progress survives a reload or the phone locking.
  let state = (() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'); } catch { return null; } })();
  if (state && state.userId !== userId) state = null;
  state ??= { userId, startedAt: null, moving: 0, resumedAt: null, metres: 0, path: [], marks: [{ metres: 0, seconds: 0 }], last: null };
  const save = () => { try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); } catch { /* full: keep going */ } };
  const clearDraft = () => localStorage.removeItem(DRAFT_KEY);
  const running = () => state.resumedAt !== null;
  const seconds = () => state.moving + (running() ? (Date.now() - state.resumedAt) / 1000 : 0);

  const distance = el('b', { class: 'rec__km', text: '0.00' });
  const time = el('b', { text: '0:00' });
  const pace = el('b', { text: '–' });
  const gps = el('p', { class: 'rec__gps', role: 'status' });
  const message = messageBox();
  const start = el('button', { type: 'button', class: 'rec__btn rec__btn--go', text: 'Start' });
  const pause = el('button', { type: 'button', class: 'rec__btn', text: 'Pause' });
  const finish = el('button', { type: 'button', class: 'rec__btn rec__btn--stop', text: 'Finish' });
  const discard = el('button', { type: 'button', class: 'text-button', text: 'Discard this run' });

  function paint() {
    const s = seconds();
    distance.textContent = kmText(state.metres);
    time.textContent = timeText(s);
    pace.textContent = paceText(s, state.metres);
    start.hidden = Boolean(state.startedAt);
    pause.hidden = !state.startedAt;
    finish.hidden = !state.startedAt;
    discard.hidden = !state.startedAt;
    pause.textContent = running() ? 'Pause' : 'Resume';
    pause.classList.toggle('rec__btn--go', !running());
  }

  let watchId = null;
  let wakeLock = null;
  function onPosition(p) {
    const point = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, t: p.timestamp || Date.now() };
    gps.textContent = `GPS ready · accurate to about ${Math.round(point.accuracy)} m`;
    gps.classList.toggle('rec__gps--weak', point.accuracy > 35);
    if (!running()) { state.last = null; return; } // no distance while paused
    const step = acceptPoint(state.last, point);
    if (!step.ok) return;
    state.metres += step.metres;
    state.last = point;
    state.path.push([Math.round(point.lat * 1e5) / 1e5, Math.round(point.lng * 1e5) / 1e5]);
    state.marks.push({ metres: Math.round(state.metres), seconds: Math.round(seconds()) });
    if (state.path.length > 6000) state.path = thinPath(state.path, 3000);
    save();
    paint();
  }
  function watch() {
    if (!('geolocation' in navigator)) { gps.textContent = 'This browser cannot use GPS. Open Pluger in Chrome or Safari on your phone, or add the run by hand.'; return; }
    gps.textContent = 'Finding GPS…';
    watchId = navigator.geolocation.watchPosition(onPosition, (error) => {
      gps.textContent = error.code === 1 ? 'Location is blocked. Allow location for Pluger in your browser settings, then reopen this screen.' : 'Finding GPS… Move to an open area if this takes long.';
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: fine */ } }
  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearInterval(tick);
    wakeLock?.release?.().catch(() => {});
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('hashchange', leave);
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && state.startedAt) keepAwake(); };
  const leave = () => { if (!window.location.hash.startsWith('#/run/record')) stop(); };

  start.addEventListener('click', () => {
    state.startedAt = new Date().toISOString();
    state.resumedAt = Date.now();
    save(); paint(); keepAwake();
  });
  pause.addEventListener('click', () => {
    if (running()) { state.moving = seconds(); state.resumedAt = null; } else { state.resumedAt = Date.now(); state.last = null; }
    save(); paint();
  });
  let armedDiscard = false;
  discard.addEventListener('click', () => {
    if (!armedDiscard) { armedDiscard = true; discard.textContent = 'Tap again to throw this run away'; setTimeout(() => { armedDiscard = false; if (discard.isConnected) discard.textContent = 'Discard this run'; }, 4000); return; }
    stop(); clearDraft(); navigate('#/run/activity');
  });
  finish.addEventListener('click', () => {
    const total = Math.round(seconds());
    if (total < 10) { message.show('Run for a little longer before you finish, or discard it.'); return; }
    state.moving = total; state.resumedAt = null; save(); paint();
    whileBusy(finish, 'Saving…', async () => {
      try {
        const id = await saveRun({
          started_at: state.startedAt,
          duration_s: total,
          distance_m: Math.round(state.metres),
          path: thinPath(state.path),
          splits: kmSplits(state.marks),
          source: 'gps',
        }, userId);
        stop(); clearDraft(); navigate(`#/run/activity/${id}`);
      } catch (e) { message.show(`${friendlyAuthError(e)} Your run is kept on this phone; press Finish again when you are online.`); }
    });
  });

  watch();
  if (state.startedAt) keepAwake();
  const tick = setInterval(() => { if (!distance.isConnected) { stop(); return; } paint(); }, 1000);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('hashchange', leave);
  paint();

  return [
    screenHead('Run', '#/run/activity'),
    el('section', { class: 'rec' }, [
      distance,
      el('span', { class: 'rec__unit', text: 'kilometres' }),
      el('div', { class: 'rec__row' }, [
        el('div', { class: 'rec__cell' }, [pace, el('span', { text: 'avg pace /km' })]),
        el('div', { class: 'rec__cell' }, [time, el('span', { text: 'time' })]),
      ]),
      gps,
      el('div', { class: 'rec__buttons' }, [start, pause, finish]),
      message.node,
      discard,
    ]),
    el('p', { class: 'field__hint', text: 'Keep this screen open while you run: phones stop GPS for closed screens. Your route stays private to you. Want a buddy to follow you live? Use Share my run on Run safe.' }),
  ];
}

// ---------------------------------------------------------------- one run

/** The route as a drawing: points squeezed into a box, north up. */
export function routeSvgPoints(path, width = 320, height = 220, pad = 14) {
  if (path.length < 2) return '';
  const lats = path.map((p) => p[0]);
  const lngs = path.map((p) => p[1]);
  const midLat = (Math.min(...lats) + Math.max(...lats)) / 2;
  const kx = Math.cos((midLat * Math.PI) / 180);
  const xs = lngs.map((l) => l * kx);
  const minX = Math.min(...xs); const maxX = Math.max(...xs);
  const minY = Math.min(...lats); const maxY = Math.max(...lats);
  const span = Math.max(maxX - minX, maxY - minY, 1e-6);
  const scale = Math.min((width - 2 * pad) / Math.max(maxX - minX, 1e-6), (height - 2 * pad) / Math.max(maxY - minY, 1e-6), (Math.min(width, height) - 2 * pad) / span * 4);
  const offX = (width - (maxX - minX) * scale) / 2;
  const offY = (height - (maxY - minY) * scale) / 2;
  return path.map((p, i) => `${(offX + (xs[i] - minX) * scale).toFixed(1)},${(offY + (maxY - p[0]) * scale).toFixed(1)}`).join(' ');
}

export async function renderRunDetail({ session, navigate, route }) {
  const userId = session?.user?.id;
  if (!userId) { needLogin(navigate); return []; }
  const run = await getRun(route.id, userId);
  if (!run) return [screenHead('Run', '#/run/activity'), el('p', { class: 'lead', text: 'This run was not found. It may have been deleted.' }), tabBar('home')];

  const name = run.title || runName(run.started_at);
  const pts = routeSvgPoints(run.path ?? []);
  const map = pts ? (() => {
    const wrap = el('div', { class: 'act-route', role: 'img', 'aria-label': 'Your route' });
    const first = pts.split(' ')[0].split(',');
    const last = pts.split(' ').at(-1).split(',');
    wrap.innerHTML = `<svg viewBox="0 0 320 220" preserveAspectRatio="xMidYMid meet" aria-hidden="true"><polyline points="${pts}" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/><circle cx="${first[0]}" cy="${first[1]}" r="6" class="act-route__start"/><circle cx="${last[0]}" cy="${last[1]}" r="6" class="act-route__end"/></svg>`;
    return wrap;
  })() : el('div', { class: 'act-route act-route--none' }, [el('span', { text: run.source === 'manual' ? 'Added by hand: no route.' : 'Not enough GPS points to draw the route.' })]);

  const splits = run.splits ?? [];
  const slowest = Math.max(1, ...splits.map((s) => s.seconds));
  const fastest = splits.length ? Math.min(...splits.map((s) => s.seconds)) : 0;
  const splitRows = splits.map((s) => el('div', { class: `act-split${s.seconds === fastest && splits.length > 1 ? ' act-split--best' : ''}` }, [
    el('span', { class: 'act-split__km', text: String(s.km) }),
    el('span', { class: 'act-split__track' }, [el('i', { style: `width:${Math.round((s.seconds / slowest) * 100)}%` })]),
    el('span', { class: 'act-split__pace', text: timeText(s.seconds) }),
  ]));

  const title = el('input', { class: 'input', maxlength: '60', value: run.title || '', placeholder: name, 'aria-label': 'Run name' });
  const note = el('textarea', { class: 'input', rows: '2', maxlength: '300', placeholder: 'How did it feel?', 'aria-label': 'Note' });
  note.value = run.note || '';
  const message = messageBox();
  const saveBtn = el('button', { type: 'submit', class: 'button button--quiet button--small', text: 'Save name and note' });
  const editForm = el('form', { class: 'act-edit' }, [title, note, message.node, saveBtn]);
  editForm.addEventListener('submit', (event) => {
    event.preventDefault();
    whileBusy(saveBtn, 'Saving…', async () => {
      try { await renameRun(run.id, title.value.trim().slice(0, 60), note.value.trim().slice(0, 300), userId); message.show('Saved.', 'success'); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });
  const remove = el('button', { type: 'button', class: 'text-button act-delete', text: 'Delete this run' });
  let armed = false;
  remove.addEventListener('click', () => {
    if (!armed) { armed = true; remove.textContent = 'Tap again to delete it for good'; setTimeout(() => { armed = false; if (remove.isConnected) remove.textContent = 'Delete this run'; }, 4000); return; }
    whileBusy(remove, 'Deleting…', async () => {
      try { await deleteRun(run.id, userId); navigate('#/run/activity'); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });

  return [
    screenHead(name, '#/run/activity'),
    el('p', { class: 'line__meta', text: `${new Date(run.started_at).toLocaleString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${run.source === 'manual' ? ' · added by hand' : ''}` }),
    el('div', { class: 'act-hero' }, [el('b', { text: kmText(run.distance_m) }), el('span', { text: 'kilometres' })]),
    el('div', { class: 'act-stats act-stats--three' }, [stat(paceText(run.duration_s, run.distance_m), 'avg pace /km'), stat(timeText(run.duration_s), 'time'), stat(String(splits.length || '–'), 'full km')]),
    map,
    ...(splitRows.length ? [el('section', { class: 'act-card' }, [el('h2', { class: 'section-title', text: 'Splits' }), el('div', { class: 'act-splits' }, splitRows), el('p', { class: 'field__hint', text: 'Time for each full kilometre. Your fastest is in gold.' })])] : []),
    el('details', { class: 'act-card' }, [el('summary', { text: 'Name and note' }), editForm]),
    remove,
    tabBar('home'),
  ];
}
