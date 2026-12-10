// My activity, like the Nike Run Club app:
//   #/run/activity        this week, the last 8 weeks, personal bests, every past run
//   #/run/record          record a run with the phone's GPS (pause, resume, finish)
//   #/run/activity/<id>   one run: route, distance, time, pace, kilometre splits
// Runs are private to the runner.

import { wornNow, demoTagMark, startedWithTag, runExtrasOpen } from '../community/shoes.js';
import { whyNot } from '../community/board.js';
import {
  acceptPoint, paceText, speedText, kmText, timeText, thinPath, kmSplits, totals, weeklyKm, personalBests, runName,
  weekStart, FEELS, feelName, listRuns, getRun, saveRun, renameRun, deleteRun,
} from '../community/runs.js';
import { screenHead, needLogin } from '../community/ui.js';
import { lockScreenControls, primeLockAudio } from '../community/lockcontrols.js';
import { ACTIVITY_RULES, ACTIVITIES, DEFAULT_ACTIVITY, rulesFor, shortWindow } from '../community/board.js';
import { coachPrefs, saveCoachPrefs, kmAnnouncement, kmCrossed, nextKm, speak, voiceSupported, countWord, spokenSpeed, spokenPace, spokenTime, HOLD_MS, COUNT_FROM } from '../community/coach.js';
import { routeMap } from '../community/runmap.js';
import { sosButton, SOS_NOW_KEY } from '../community/sos-button.js';
import { startShare, myShare, sendLocation, endShare } from '../community/api.js';
import { SEND_EVERY_MS, whatsappLink, shouldSend, shareEnded } from '../community/rules.js';
import { buddyUrl } from './live.js';
import { locateOnce } from '../community/locate.js';
import { loadViewer } from '../viewer.js';
import { displayName } from '../shell.js';
import { drawScoreCard, cardFile, shareText } from '../community/scorecard.js';
import { friendlyAuthError } from '../auth/errors.js';
import { tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

const MIN_RUN_SECONDS = 10;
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
      el('div', { class: 'act-run__head' }, [el('b', { text: r.title || runName(r.started_at) }), el('span', { class: 'line__meta', text: `${day(r.started_at)}${r.feel ? ` · Felt ${feelName(r.feel).toLowerCase()}` : ''}` })]),
      el('div', { class: 'act-run__stats' }, [stat(kmText(r.distance_m), 'km'), stat(paceText(r.duration_s, r.distance_m), 'pace /km'), stat(timeText(r.duration_s), 'time')]),
    ])),
  ]) : [el('p', { class: 'lead', text: 'No runs yet. Press Start a run before you head out, and your runs will show here.' })];

  return [
    screenHead('My activity', '#/run'),
    el('div', { class: 'start-row' }, [el('a', { href: '#/run/record', class: 'button button--primary act-start start-run', text: 'Start a run' })]),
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
    el('h2', { class: 'section-title', text: 'Past runs' }),
    ...list,
    tabBar('home'),
  ];
}

// ---------------------------------------------------------------- record

export async function renderRecord({ session, navigate }) {
  const userId = session?.user?.id;
  if (!userId) { needLogin(navigate); return []; }
  const worn = await wornNow(userId); // the pair this run counts on (Run app only)
  const wornId = worn?.id ?? null;

  // A run in progress survives a reload or the phone locking.
  let state = (() => { try { return JSON.parse(localStorage.getItem(DRAFT_KEY) ?? 'null'); } catch { return null; } })();
  if (state && state.userId !== userId) state = null;
  state ??= { userId, startedAt: null, moving: 0, resumedAt: null, metres: 0, path: [], marks: [{ metres: 0, seconds: 0 }], last: null, activity: DEFAULT_ACTIVITY };
  // savedAt is how the rest of Pluger knows a run is going right now (community/inprogress.js).
  const save = () => { state.savedAt = Date.now(); try { localStorage.setItem(DRAFT_KEY, JSON.stringify(state)); } catch { /* full: keep going */ } };
  const clearDraft = () => localStorage.removeItem(DRAFT_KEY);
  const running = () => state.resumedAt !== null;
  const seconds = () => state.moving + (running() ? (Date.now() - state.resumedAt) / 1000 : 0);

  const distance = el('b', { class: 'rec__km', text: '0.00' });
  const time = el('b', { text: '0:00' });
  const pace = el('b', { text: '–' });
  const paceLabel = el('span', { text: 'avg pace /km' });
  // The numbers only mean something once the run is going: before Start the screen asks
  // what you are doing instead, which is the one thing it needs from you.
  const numbers = el('div', { class: 'rec__numbers' }, [
    distance,
    el('span', { class: 'rec__unit', text: 'kilometres' }),
    el('div', { class: 'rec__row' }, [
      el('div', { class: 'rec__cell' }, [pace, paceLabel]),
      el('div', { class: 'rec__cell' }, [time, el('span', { text: 'time' })]),
    ]),
  ]);

  // Run, walk or ride. The person says which before they start; it decides which board the
  // distance lands on, whether it can earn (running only), and whether the screen and the
  // voice talk in minutes per kilometre or in kilometres an hour.
  if (!ACTIVITY_RULES[state.activity]) state.activity = DEFAULT_ACTIVITY;
  const rules = () => rulesFor(state.activity);
  const movedFast = (s) => (rules().shows === 'speed' ? speedText(s, state.metres) : paceText(s, state.metres));

  // What the runner chose last time: voice at every kilometre, and the black locked screen.
  const prefs = coachPrefs();
  if (state.startedAt === null && ACTIVITY_RULES[prefs.activity]) state.activity = prefs.activity;
  let spokenTo = 0; // the last whole kilometre the voice has announced
  let lastKmAt = 0; // the time at that kilometre, for "last kilometre"
  function sayKm(km, atSeconds) {
    const lastKmSeconds = km > 1 ? Math.round(atSeconds - lastKmAt) : null;
    lastKmAt = atSeconds;
    spokenTo = km;
    if (prefs.voice) speak(kmAnnouncement({ km, seconds: Math.round(atSeconds), lastKmSeconds, shows: rules().shows }));
  }
  // The three activities, above Start. Hidden once a run is going: you cannot change
  // halfway through, because the whole of it would land on the wrong board.
  const countsTitle = el('b');
  const countsLine = el('span');
  const counts = el('div', { class: 'rec__counts' }, [countsTitle, countsLine]);
  const PICK_ICON = {
    run: '<circle cx="15" cy="4" r="2"></circle><path d="M9 21l2-5 3-2-1-5-4 2-1 3"></path><path d="M13 14l3 3 1 4"></path><path d="M13 7l4 2 3-1"></path>',
    walk: '<circle cx="13" cy="4" r="2"></circle><path d="M10 21l2-6 2-2-1-5-3 2-1 3"></path><path d="M14 13l2 4v4"></path>',
    cycle: '<circle cx="5" cy="17" r="3.5"></circle><circle cx="19" cy="17" r="3.5"></circle><circle cx="14" cy="4" r="1.6"></circle><path d="M5 17l4-6h5l-3-3"></path><path d="M14 11l5 6"></path>',
  };
  const pickers = ACTIVITIES.map((id) => {
    const rule = ACTIVITY_RULES[id];
    const button = el('button', { type: 'button', class: 'pick' });
    // el() cannot build an SVG, so the icon goes in as markup.
    button.innerHTML = `<svg viewBox="0 0 24 24" width="26" height="26" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${PICK_ICON[id]}</svg>`;
    button.append(el('span', { text: rule.name }));
    button.setAttribute('aria-pressed', String(state.activity === id));
    button.addEventListener('click', () => {
      state.activity = id;
      saveCoachPrefs({ ...prefs, activity: id });
      for (const other of pickers) other.setAttribute('aria-pressed', String(other === button));
      paint();
    });
    return button;
  });
  const pickRow = el('div', { class: 'picks' }, pickers);

  const askLabel = el('p', { class: 'rec__ask', text: 'WHAT ARE YOU DOING?' });
  const gps = el('span', { class: 'rec__gps', role: 'status' });
  const gpsNote = el('p', { class: 'field__hint rec__gps-note' });
  gpsNote.hidden = true;
  /** Short in the head, in full underneath only when something is wrong. */
  function sayGps(short, note = '') {
    gps.textContent = short;
    gpsNote.textContent = note;
    gpsNote.hidden = !note;
  }
  const message = messageBox();
  const start = el('button', { type: 'button', class: 'rec__btn rec__btn--go', text: 'Start' });
  const pause = el('button', { type: 'button', class: 'rec__btn', text: 'Pause' });
  const finish = el('button', { type: 'button', class: 'rec__btn rec__btn--stop', text: 'Finish' });
  const discard = el('button', { type: 'button', class: 'text-button', text: 'Discard this run' });
  // Pause and Finish share a row; before a run the empty row must not hold a gap open.
  const buttons = el('div', { class: 'rec__buttons' }, [pause, finish]);

  function paint() {
    const s = seconds();
    distance.textContent = kmText(state.metres);
    time.textContent = timeText(s);
    pace.textContent = movedFast(s);
    paceLabel.textContent = rules().shows === 'speed' ? 'avg km/h' : 'avg pace /km';
    const rule = rules();
    const going = Boolean(state.startedAt);
    numbers.hidden = !going;
    askLabel.hidden = going;
    pickRow.hidden = going;
    counts.hidden = going;
    buttons.hidden = !going;
    countsTitle.textContent = `Counts on the ${rule.name} board`;
    countsLine.textContent = `At least ${rule.minMetres / 1000} km, between ${shortWindow(rule)}. `
      + (state.activity === 'run' ? 'Slower is a walk: switch to Walk and it counts there instead.' : 'Rewards are for running only.');
    start.hidden = Boolean(state.startedAt);
    pause.hidden = !state.startedAt;
    finish.hidden = !state.startedAt;
    discard.hidden = !state.startedAt;
    pause.textContent = running() ? 'Pause' : 'Resume';
    pause.classList.toggle('rec__btn--go', !running());
    paintLock(s);
    paintPhoneLock();
  }

  // ---- The locked screen: black, dim, and only Pause or Resume, End and SOS.
  // It is the app's own lock, not the phone's: the screen stays on so GPS keeps recording.
  const RING = 2 * Math.PI * 118;
  // Built as markup, because SVG elements are not made by el() (which uses createElement).
  const ringHolder = el('span', { class: 'lock__ring-svg' });
  ringHolder.innerHTML = `<svg viewBox="0 0 272 272" width="272" height="272" aria-hidden="true">`
    + `<circle cx="136" cy="136" r="118" fill="none" stroke="rgba(255,255,255,.12)" stroke-width="12"></circle>`
    + `<circle class="lock__ring-fill" cx="136" cy="136" r="118" fill="none" stroke="currentColor" stroke-width="12" stroke-linecap="round" stroke-dasharray="0 ${RING}" transform="rotate(-90 136 136)"></circle></svg>`;
  const lockRing = ringHolder.querySelector('.lock__ring-fill');
  const lockState = el('span', { class: 'lock__state', text: 'RUNNING' });
  const lockKm = el('b', { class: 'lock__km', text: '0.00' });
  const lockTime = el('b', { text: '0:00' });
  const lockPace = el('b', { text: '–' });
  const lockLast = el('b', { text: '–' });
  const lockNext = el('p', { class: 'lock__next', role: 'status' });
  const lockGps = el('span', { class: 'lock__chip lock__chip--gps', text: 'GPS' });

  /** A button that has to be held for 2 seconds: the ring fills, letting go early cancels. */
  function holdButton({ label, hint, holding, className, onDone }) {
    const ring = el('i', { class: 'lock__hold-ring', 'aria-hidden': 'true' });
    const button = el('button', { type: 'button', class: `lock__btn ${className}`, 'aria-label': `${label}: hold for 2 seconds` }, [ring, el('span', { class: 'lock__btn-face', 'aria-hidden': 'true' })]);
    const name = el('b', { class: 'lock__label', text: label });
    const sub = el('span', { class: 'lock__hint', text: hint });
    let timer = null;
    const cancel = () => {
      if (timer === null) return;
      clearTimeout(timer); timer = null;
      button.classList.remove('lock__btn--holding');
      name.textContent = label; sub.textContent = hint;
    };
    const begin = (event) => {
      event.preventDefault();
      if (timer !== null) return;
      button.classList.add('lock__btn--holding');
      name.textContent = 'Keep holding'; sub.textContent = holding;
      timer = setTimeout(() => { timer = null; button.classList.remove('lock__btn--holding'); name.textContent = label; sub.textContent = hint; onDone(); }, HOLD_MS);
    };
    button.addEventListener('pointerdown', begin);
    for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) button.addEventListener(ev, cancel);
    // Holding is how these buttons work, so the phone's own long-press menu must not open.
    button.addEventListener('contextmenu', (event) => event.preventDefault());
    return el('span', { class: 'lock__slot' }, [button, name, sub]);
  }

  const lockPause = el('button', { type: 'button', class: 'lock__btn lock__btn--main', 'aria-label': 'Pause the run' }, [el('span', { class: 'lock__btn-face', 'aria-hidden': 'true' })]);
  const lockPauseName = el('b', { class: 'lock__label', text: 'PAUSE' });
  const lockEnd = holdButton({ label: 'END', hint: 'hold 2 s', holding: 'ending the run…', className: 'lock__btn--end', onDone: () => finish.click() });
  const lockSos = holdButton({ label: 'SOS', hint: 'hold 2 s', holding: 'alerting your people…', className: 'lock__btn--sos', onDone: () => { try { sessionStorage.setItem(SOS_NOW_KEY, '1'); } catch { /* still opens */ } navigate('#/run/live'); } });

  const slideKnob = el('span', { class: 'lock__knob', 'aria-hidden': 'true', text: '›' });
  const slide = el('button', { type: 'button', class: 'lock__slide', 'aria-label': 'Unlock the screen' }, [slideKnob, el('span', { class: 'lock__slide-text', text: 'Slide to unlock' })]);
  const lockPanel = el('div', { class: 'lock', hidden: '' }, [
    el('div', { class: 'lock__chips' }, [
      el('span', { class: 'lock__chip lock__chip--locked', text: 'Screen locked' }),
      el('span', { class: 'lock__chips-right' }, [lockGps, el('span', { class: 'lock__chip', text: prefs.voice ? 'Voice on' : 'Voice off' })]),
    ]),
    el('div', { class: 'lock__ring' }, [
      ringHolder,
      el('div', { class: 'lock__middle' }, [lockState, lockKm, el('span', { class: 'lock__unit', text: 'KILOMETRES' })]),
    ]),
    el('div', { class: 'lock__stats' }, [
      el('span', {}, [lockTime, el('span', { text: 'TIME' })]),
      el('span', {}, [lockPace, el('span', { text: 'AVG PACE' })]),
      el('span', {}, [lockLast, el('span', { text: 'LAST KM' })]),
    ]),
    lockNext,
    el('div', { class: 'lock__buttons' }, [lockEnd, el('span', { class: 'lock__slot lock__slot--main' }, [lockPause, lockPauseName, el('span', { class: 'lock__hint', text: 'tap' })]), lockSos]),
    slide,
  ]);

  function paintLock(secs) {
    if (lockPanel.hidden) return;
    const next = nextKm(state.metres);
    lockRing.setAttribute('stroke-dasharray', `${(RING * next.part).toFixed(1)} ${RING.toFixed(1)}`);
    ringHolder.classList.toggle('lock__ring-svg--paused', !running());
    lockState.textContent = running() ? rules().name.toUpperCase() + 'NING' : 'PAUSED';
    lockKm.textContent = kmText(state.metres);
    lockTime.textContent = timeText(secs);
    lockPace.textContent = movedFast(secs);
    const splits = kmSplits(state.marks);
    lockLast.textContent = splits.length ? timeText(splits[splits.length - 1].seconds) : '–';
    lockPauseName.textContent = running() ? 'PAUSE' : 'RESUME';
    lockPause.classList.toggle('lock__btn--resume', !running());
    lockPause.setAttribute('aria-label', running() ? 'Pause the run' : 'Resume the run');
    lockNext.textContent = running() ? `Next voice update at ${next.km} km · ${next.metres} m to go` : 'Paused: time and distance are not counting';
    lockNext.hidden = !prefs.voice && running();
  }

  // ---- Start counts down 5, 4, 3, 2, 1 before the run begins, so the runner can pocket the phone.
  const countNumber = el('b', { class: 'count__number', text: String(COUNT_FROM) });
  const countCancel = el('button', { type: 'button', class: 'button button--quiet count__cancel', text: 'Cancel' });
  const countPanel = el('div', { class: 'count', role: 'status', 'aria-live': 'assertive', hidden: '' }, [
    el('span', { class: 'count__tag', text: 'Starting in' }),
    countNumber,
    el('span', { class: 'count__hint', text: 'Get ready' }),
    countCancel,
  ]);
  let countTimer = null;
  function stopCountdown() {
    if (countTimer !== null) clearInterval(countTimer);
    countTimer = null;
    countPanel.hidden = true;
    document.body.classList.remove('run-counting');
  }
  countCancel.addEventListener('click', stopCountdown);
  /** Count down, then do `then`. The voice says the numbers when the voice coach is on. */
  function countdown(then) {
    if (countTimer !== null) return;
    let left = COUNT_FROM;
    countNumber.textContent = String(left);
    countNumber.classList.remove('count__number--go');
    countPanel.hidden = false;
    document.body.classList.add('run-counting');
    keepAwake();
    if (prefs.voice) speak(countWord(left));
    countTimer = setInterval(() => {
      left -= 1;
      countNumber.textContent = countWord(left);
      countNumber.classList.toggle('count__number--go', left === 0);
      if (prefs.voice) speak(countWord(left));
      if (left > 0) return;
      clearInterval(countTimer);
      countTimer = null;
      // "Go" stays up for a moment, then the run starts.
      setTimeout(() => { stopCountdown(); then(); }, 600);
    }, 1000);
  }

  function setLocked(on) {
    lockPanel.hidden = !on;
    document.body.classList.toggle('run-locked', on);
    lockButton.hidden = on || !state.startedAt;
    if (on) { keepAwake(); paintLock(seconds()); }
  }
  const lockButton = el('button', { type: 'button', class: 'button button--quiet rec__lock', text: 'Lock the screen' });
  lockButton.addEventListener('click', () => setLocked(true));
  lockPause.addEventListener('click', () => pause.click());
  slide.addEventListener('click', () => setLocked(false));

  // ---- Share my location while I run: a buddy with the link sees me move.
  const { profile } = await loadViewer(session).catch(() => ({ profile: null }));
  const raw = displayName(profile, session);
  const name = raw.charAt(0).toUpperCase() + raw.slice(1);
  let share = await myShare(userId).catch(() => null);
  if (shareEnded(share)) share = null;
  let lastSent = null;
  let latest = null;
  const shareBox = el('div', { class: 'rec-share' });
  const shareStatus = el('span', { class: 'rec-share__status', role: 'status' });
  async function sendLive(coords, force = false) {
    if (!share || !coords) return;
    const next = { lat: coords.latitude, lng: coords.longitude, accuracy: coords.accuracy, sos: share.sos === true };
    if (!force && !shouldSend(lastSent, next)) return;
    try {
      await sendLocation(share.token, next);
      lastSent = { ...next, sentAt: Date.now() };
      shareStatus.textContent = `Sharing live · sent ${new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })}`;
      shareStatus.classList.add('rec-share__status--on');
    } catch (e) {
      shareStatus.textContent = `Could not send your location: ${friendlyAuthError(e)} Pluger keeps trying.`;
      shareStatus.classList.remove('rec-share__status--on');
    }
  }
  async function stopSharing() {
    if (!share) return;
    const token = share.token;
    share = null;
    lastSent = null;
    try { await endShare(token); } catch { /* it ends by itself after 4 hours */ }
  }
  function drawShare() {
    if (!share) {
      const go = el('button', { type: 'button', class: 'button button--quiet rec-share__go', text: 'Share my location while I run' });
      go.addEventListener('click', () => whileBusy(go, 'Checking your location…', async () => {
        message.clear();
        try {
          // Only once the phone's location is on.
          const here = await locateOnce();
          latest = here;
          await startShare(userId, name);
          share = await myShare(userId);
          drawShare();
          sendLive(here, true);
        } catch (e) { message.show(e?.code === 'location_off' ? e.message : friendlyAuthError(e)); }
      }));
      shareBox.replaceChildren(go, el('span', { class: 'rec-share__hint', text: 'Turn on Location on your phone first. Then send a buddy a private link: they see you move on a map while you run. It stops when you finish.' }));
      return;
    }
    const url = buddyUrl(share.token);
    const link = el('input', { class: 'input', value: url, readonly: '', 'aria-label': 'Share link' });
    const copy = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Copy' });
    copy.addEventListener('click', async () => {
      try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; } catch { link.select(); copy.textContent = 'Select and copy'; }
    });
    const stopBtn = el('button', { type: 'button', class: 'text-button rec-share__stop', text: 'Stop sharing' });
    stopBtn.addEventListener('click', () => whileBusy(stopBtn, 'Stopping…', async () => { await stopSharing(); drawShare(); }));
    if (!lastSent) shareStatus.textContent = 'Waiting for GPS to send your location…';
    shareBox.replaceChildren(
      el('b', { class: 'rec-share__title', text: 'Your buddy can follow you live' }),
      el('div', { class: 'copy-row' }, [link, copy]),
      el('a', { href: whatsappLink(url, name), class: 'button button--primary', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
      shareStatus,
      stopBtn,
    );
  }
  drawShare();
  // ---- Three switches above Start: the voice coach, the app's screen lock, and the
  // controls on the phone's own lock screen. All three are remembered on this phone.
  function prefSwitch({ id, label, on, onChange }) {
    const box = el('input', { type: 'checkbox', id, class: 'switch__box' });
    box.checked = on;
    box.addEventListener('change', () => onChange(box.checked));
    return {
      box,
      node: el('label', { class: 'switch', for: id }, [
        el('span', { class: 'switch__text', text: label }),
        box,
        el('span', { class: 'switch__track', 'aria-hidden': 'true' }, [el('i', { class: 'switch__knob' })]),
      ]),
    };
  }
  const SAMPLE = kmAnnouncement({ km: 5, seconds: 1690, lastKmSeconds: 331 });
  const voiceSwitch = prefSwitch({
    id: 'voice-coach', label: 'Voice coach',
    on: prefs.voice && voiceSupported(),
    onChange: (on) => { prefs.voice = on; saveCoachPrefs(prefs); sample.hidden = !on; if (on) more.open = true; paintLock(seconds()); },
  });
  const hear = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Hear a sample' });
  hear.addEventListener('click', () => { if (!speak(SAMPLE)) message.show('This phone cannot speak. The run still records, and your kilometres still show on the screen.'); });
  const sample = el('div', { class: 'coach-sample' }, [
    el('span', { class: 'coach-sample__tag', text: 'What you will hear' }),
    el('p', { class: 'coach-sample__line', text: `“${SAMPLE}”` }),
    hear,
  ]);
  sample.hidden = !voiceSwitch.box.checked;
  const phoneSwitch = prefSwitch({
    id: 'phone-lock', label: 'Lock screen controls',
    on: prefs.phone,
    onChange: (on) => {
      prefs.phone = on; saveCoachPrefs(prefs);
      if (!on) { phoneLock?.stop(); phoneLock = null; } else if (state.startedAt) startPhoneLock();
    },
  });
  const lockSwitch = prefSwitch({
    id: 'lock-screen', label: 'Lock the screen while I run',
    on: prefs.lock,
    onChange: (on) => { prefs.lock = on; saveCoachPrefs(prefs); },
  });
  // Says what the phone's own lock screen is doing, so a run never leaves you guessing.
  const phoneStatus = el('p', { class: 'field__hint coach__status', role: 'status' });
  phoneStatus.hidden = true;
  // Two switches on the screen, each just a name; what they do is said under More options.
  const coachBox = el('div', { class: 'coach' }, [
    voiceSwitch.node,
    phoneSwitch.node,
    phoneStatus,
  ]);
  const more = el('details', { class: 'more' }, [
    el('summary', { class: 'more__head', text: 'More options' }),
    el('div', { class: 'more__body' }, [
      ...(voiceSupported() ? [sample] : [el('p', { class: 'field__hint', text: 'This phone has no voice built in, so the voice coach cannot speak here. Everything else works.' })]),
      lockSwitch.node,
      el('p', { class: 'field__hint', text: 'Starts the run locked: a black screen with only Pause, End and SOS, so a pocket cannot press anything.' }),
      el('p', { class: 'field__hint', text: 'Lock screen controls put Pause, End and SOS on your phone’s own lock screen. Play or pause runs the run, stop ends it, next track twice calls SOS, and previous track says your distance and pace. It takes the place of your music player there, and some phones pause the music while it does.' }),
      shareBox,
      ...(runExtrasOpen() ? [el('p', { class: startedWithTag(worn) ? 'message message--success' : 'field__hint' }, [
        startedWithTag(worn) ? `Tag tapped: this run counts for rewards, on ${worn.name}. Start within the hour. ` : wornId ? `This run counts its kilometres on ${worn.name}, but not for rewards: tap the shoe’s tag first. ` : 'Tap your shoe’s tag before you start, so the run counts for rewards. ',
        el('a', { href: '#/run/shoes', class: 'text-link', text: 'My shoes' }),
      ])] : []),
      el('p', { class: 'field__hint', text: 'Keep this screen open while you run: phones stop GPS for closed screens. Your route stays private to you. When you share your location, your buddy sees you only until you finish or stop sharing.' }),
    ]),
  ]);


  let watchId = null;
  let wakeLock = null;
  let phoneLock = null; // the run's buttons on the phone's own lock screen
  function onPosition(p) {
    latest = p.coords;
    sendLive(p.coords);
    const point = { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy, t: p.timestamp || Date.now() };
    const weak = point.accuracy > 35;
    sayGps(weak ? 'GPS weak' : 'GPS ready', weak ? `Accurate to about ${Math.round(point.accuracy)} m. Move to an open area for a better fix.` : '');
    gps.classList.toggle('rec__gps--weak', weak);
    lockGps.classList.toggle('lock__chip--weak', weak);
    lockGps.textContent = weak ? 'Weak GPS' : 'GPS';
    if (!running()) { state.last = null; return; } // no distance while paused
    const step = acceptPoint(state.last, point);
    if (!step.ok) return;
    const before = state.metres;
    state.metres += step.metres;
    state.last = point;
    // Every whole kilometre passed: the voice says the distance, time and pace.
    for (const km of kmCrossed(before, state.metres)) if (km > spokenTo) sayKm(km, seconds());
    state.path.push([Math.round(point.lat * 1e5) / 1e5, Math.round(point.lng * 1e5) / 1e5]);
    state.marks.push({ metres: Math.round(state.metres), seconds: Math.round(seconds()) });
    if (state.path.length > 6000) state.path = thinPath(state.path, 3000);
    save();
    paint();
  }
  function watch() {
    if (!('geolocation' in navigator)) { sayGps('No GPS', 'This browser cannot use GPS. Open Pluger in Chrome or Safari on your phone, or add the run by hand.'); return; }
    sayGps('Finding GPS…');
    watchId = navigator.geolocation.watchPosition(onPosition, (error) => {
      if (error.code === 1) sayGps('Location blocked', 'Allow location for Pluger in your browser settings, then reopen this screen.');
      else sayGps('Finding GPS…', 'Move to an open area if this takes long.');
    }, { enableHighAccuracy: true, maximumAge: 0, timeout: 30000 });
  }
  async function keepAwake() { try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: fine */ } }
  function stop() {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    watchId = null;
    clearInterval(tick);
    clearInterval(shareTick);
    wakeLock?.release?.().catch(() => {});
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('hashchange', leave);
    document.body.classList.remove('run-locked');
    stopCountdown();
    phoneLock?.stop();
    phoneLock = null;
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && state.startedAt) keepAwake(); };
  const leave = () => { if (!window.location.hash.startsWith('#/run/record')) stop(); };

  // The phone's own lock screen: its buttons run the run (see community/lockcontrols.js).
  function startPhoneLock() {
    if (phoneLock || !prefs.phone) return;
    phoneLock = lockScreenControls({
      onPause: () => { if (running()) pause.click(); },
      onResume: () => { if (!running()) pause.click(); },
      onEnd: () => finish.click(),
      onSos: () => { try { sessionStorage.setItem(SOS_NOW_KEY, '1'); } catch { /* still opens */ } speak('S O S. Alerting your people.'); navigate('#/run/live'); },
      onSosArmed: () => speak('Press again for S O S.'),
      onSpeak: () => {
        const perKm = state.metres > 50 ? seconds() / (state.metres / 1000) : 0;
        const how = rules().shows === 'speed'
          ? (spokenSpeed(perKm) ? `Speed, ${spokenSpeed(perKm)}.` : '')
          : (spokenPace(perKm) ? `Pace, ${spokenPace(perKm)} per kilometre.` : '');
        speak(`${kmText(state.metres)} kilometres. Time, ${spokenTime(Math.round(seconds()))}. ${how}`.trim());
      },
    });
    paintPhoneLock();
  }
  function paintPhoneLock() {
    phoneLock?.update({ km: kmText(state.metres), time: timeText(seconds()), running: running(), seconds: seconds() });
    const where = phoneLock?.state?.() ?? 'off';
    // Working is the quiet case: a line appears only when the runner has to do something.
    phoneStatus.hidden = !prefs.phone || !state.startedAt || where === 'on';
    if (phoneStatus.hidden) return;
    phoneStatus.textContent = where === 'waiting'
        ? 'Tap Pause and then Resume once, so your phone’s lock screen can show the run.'
        : 'This phone cannot put the run on its own lock screen. Everything else works.';
  }

  function beginRun() {
    state.startedAt = new Date().toISOString();
    state.resumedAt = Date.now();
    save(); paint(); keepAwake();
    startPhoneLock();
    lockButton.hidden = false;
    sos.hidden = false;
    if (prefs.lock) setLocked(true);
  }
  start.addEventListener('click', () => {
    // A phone only lets sound start on a tap, and the run begins five seconds later, so the
    // loop that puts the run on the lock screen is started here, by the tap itself.
    if (prefs.phone) primeLockAudio();
    countdown(beginRun);
  });
  pause.addEventListener('click', () => {
    if (running()) { state.moving = seconds(); state.resumedAt = null; } else { state.resumedAt = Date.now(); state.last = null; if (prefs.phone) primeLockAudio(); }
    save(); paint();
  });
  let armedDiscard = false;
  discard.addEventListener('click', () => {
    if (!armedDiscard) { armedDiscard = true; discard.textContent = 'Tap again to throw this run away'; setTimeout(() => { armedDiscard = false; if (discard.isConnected) discard.textContent = 'Discard this run'; }, 4000); return; }
    setLocked(false); stop(); stopSharing(); clearDraft(); navigate('#/run/activity');
  });
  const say = (text) => { setLocked(false); message.show(text); message.node.scrollIntoView({ block: 'center', behavior: 'smooth' }); };
  finish.addEventListener('click', () => {
    const total = Math.round(seconds());
    if (total < MIN_RUN_SECONDS) { say(`Keep going: a run has to be at least ${MIN_RUN_SECONDS} seconds (you're at ${total}). Or discard it.`); return; }
    state.moving = total; state.resumedAt = null; save(); paint();
    whileBusy(finish, 'Saving…', async () => {
      try {
        // Distance needs at least two GPS points; without them it is 0, so a
        // weak-GPS run still saves instead of being refused.
        const route = thinPath(state.path);
        const id = await saveRun({
          started_at: state.startedAt,
          duration_s: total,
          distance_m: route.length >= 2 ? Math.round(state.metres) : 0,
          path: route,
          splits: route.length >= 2 ? kmSplits(state.marks) : [],
          source: 'gps',
          activity: state.activity,
          ...(wornId ? { shoe_id: wornId, ...demoTagMark(worn, state.startedAt) } : {}),
        }, userId);
        setLocked(false); stop(); await stopSharing(); clearDraft(); navigate(`#/run/activity/${id}`);
      } catch (e) { say(`${friendlyAuthError(e)} Your run is kept on this phone; press Finish again when you are online.`); }
    });
  });

  // SOS shows once the run has started: two taps open Share my location with SOS on.
  const sos = sosButton(navigate, { className: 'sos sos--run' });
  sos.hidden = !state.startedAt;

  watch();
  if (state.startedAt) keepAwake();
  lockButton.hidden = !state.startedAt;
  if (state.startedAt) startPhoneLock();
  // A run in progress has already passed these kilometres: do not announce them again.
  spokenTo = Math.floor(state.metres / 1000);
  lastKmAt = seconds();
  const tick = setInterval(() => { if (!distance.isConnected) { stop(); return; } paint(); }, 1000);
  // Send at least every 15 seconds even when standing still, so the buddy knows the phone is on.
  const shareTick = setInterval(() => { if (latest && share) sendLive(latest, Date.now() - (lastSent?.sentAt ?? 0) >= SEND_EVERY_MS); }, SEND_EVERY_MS);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('hashchange', leave);
  paint();

  return [
    screenHead('Run', '#/run/activity', gps),
    el('section', { class: 'rec' }, [
      numbers,
      gpsNote,
      askLabel,
      pickRow,
      el('div', { class: 'rec__go' }, [start]),
      counts,
      buttons,
      lockButton,
      message.node,
      sos,
      coachBox,
      more,
      discard,
    ]),
    lockPanel,
    countPanel,
  ];
}

// ---------------------------------------------------------------- one run

export async function renderRunDetail({ session, navigate, route }) {
  const userId = session?.user?.id;
  if (!userId) { needLogin(navigate); return []; }
  const run = await getRun(route.id, userId);
  if (!run) return [screenHead('Run', '#/run/activity'), el('p', { class: 'lead', text: 'This run was not found. It may have been deleted.' }), tabBar('home')];

  const name = run.title || runName(run.started_at);
  const map = (run.path ?? []).length >= 2 ? routeMap(run.path) : el('div', { class: 'act-route act-route--none' }, [el('span', { text: 'Not enough GPS points to draw the route.' })]);

  // Score card: a picture to share on WhatsApp, Instagram, Facebook or X.
  const preview = el('img', { class: 'card-preview', alt: `Score card: ${kmText(run.distance_m)} km in ${timeText(run.duration_s)}` });
  const showMap = el('input', { type: 'checkbox', checked: '' });
  const hideEnds = el('input', { type: 'checkbox', checked: '' });
  const cardNote = el('p', { class: 'field__hint' });
  const cardMessage = messageBox();
  const share = el('button', { type: 'button', class: 'button button--primary', text: 'Share score card' });
  const download = el('button', { type: 'button', class: 'button button--quiet', text: 'Save picture' });
  const whatsapp = el('a', { class: 'text-link', target: '_blank', rel: 'noopener', href: `https://wa.me/?text=${encodeURIComponent(shareText(run))}`, text: 'Send the numbers on WhatsApp' });
  let file = null;
  async function makeCard() {
    preview.classList.add('card-preview--busy');
    try {
      const { canvas, streets } = await drawScoreCard(run, { showMap: showMap.checked, hideEnds: hideEnds.checked });
      file = await cardFile(canvas, run);
      if (preview.src) URL.revokeObjectURL(preview.src);
      preview.src = URL.createObjectURL(file);
      cardNote.textContent = !showMap.checked || (run.path ?? []).length < 2 ? 'No map on the card.' : streets ? `Map: ${hideEnds.checked ? 'the first and last 200 m are hidden so your home stays private.' : 'shows your whole route, including where you started and finished.'}` : 'Street map could not load, so the card shows your route on black.';
    } catch (e) {
      cardMessage.show('The score card could not be made on this phone.');
    }
    preview.classList.remove('card-preview--busy');
  }
  showMap.addEventListener('change', () => { hideEnds.disabled = !showMap.checked; makeCard(); });
  hideEnds.addEventListener('change', makeCard);
  share.addEventListener('click', () => whileBusy(share, 'Opening…', async () => {
    if (!file) await makeCard();
    if (!file) return;
    const data = { files: [file], title: 'My run', text: shareText(run) };
    if (navigator.canShare?.(data)) {
      try { await navigator.share(data); } catch (e) { if (e?.name !== 'AbortError') cardMessage.show('Sharing did not work. Use Save picture, then post it from your gallery.'); }
    } else {
      cardMessage.show('This browser cannot share pictures straight to apps. Use Save picture, then post it from your gallery or computer.');
    }
  }));
  download.addEventListener('click', async () => {
    if (!file) await makeCard();
    if (!file) return;
    const a = el('a', { href: URL.createObjectURL(file), download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  const scoreCard = el('section', { class: 'act-card score-card' }, [
    el('h2', { class: 'section-title', text: 'Score card' }),
    preview,
    el('label', { class: 'check' }, [showMap, el('span', { text: 'Show the map' })]),
    el('label', { class: 'check' }, [hideEnds, el('span', { text: 'Hide the first and last 200 m (keeps your home private)' })]),
    cardNote,
    el('div', { class: 'score-card__actions' }, [share, download]),
    whatsapp,
    cardMessage.node,
  ]);
  makeCard();

  const splits = run.splits ?? [];
  const slowest = Math.max(1, ...splits.map((s) => s.seconds));
  const fastest = splits.length ? Math.min(...splits.map((s) => s.seconds)) : 0;
  const splitRows = splits.map((s) => el('div', { class: `act-split${s.seconds === fastest && splits.length > 1 ? ' act-split--best' : ''}` }, [
    el('span', { class: 'act-split__km', text: String(s.km) }),
    el('span', { class: 'act-split__track' }, [el('i', { style: `width:${Math.round((s.seconds / slowest) * 100)}%` })]),
    el('span', { class: 'act-split__pace', text: timeText(s.seconds) }),
  ]));

  const title = el('input', { class: 'input', id: 'run-name', maxlength: '60', value: run.title || '', placeholder: name });
  let feel = run.feel ?? null;
  const feelButtons = FEELS.map((f) => {
    const b = el('button', { type: 'button', class: 'chip-link feel-chip', 'aria-pressed': String(feel === f.id), text: f.name });
    b.addEventListener('click', () => {
      feel = feel === f.id ? null : f.id;
      feelButtons.forEach((x, i) => x.setAttribute('aria-pressed', String(FEELS[i].id === feel)));
    });
    return b;
  });
  const note = el('textarea', { class: 'input', id: 'run-note', rows: '2', maxlength: '300', placeholder: 'Anything to remember? Like "hills felt easier".' });
  note.value = run.note || '';
  const message = messageBox();
  const saveBtn = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Save' });
  const editForm = el('form', { class: 'act-edit' }, [
    el('label', { class: 'field__label', for: 'run-name', text: 'Run name' }), title,
    el('span', { class: 'field__label', id: 'feel-label', text: 'How did it feel?' }),
    el('div', { class: 'chips feel-chips', role: 'group', 'aria-labelledby': 'feel-label' }, feelButtons),
    el('label', { class: 'field__label', for: 'run-note', text: 'Note (optional)' }), note,
    message.node, saveBtn,
  ]);
  editForm.addEventListener('submit', (event) => {
    event.preventDefault();
    whileBusy(saveBtn, 'Saving…', async () => {
      try {
        await renameRun(run.id, title.value.trim().slice(0, 60), note.value.trim().slice(0, 300), userId, feel);
        run.feel = feel;
        message.show('Saved.', 'success');
      } catch (e) { message.show(friendlyAuthError(e)); }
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
    el('p', { class: 'line__meta', text: `${new Date(run.started_at).toLocaleString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}${run.feel ? ` · Felt ${feelName(run.feel).toLowerCase()}` : ''}` }),
    el('div', { class: 'act-hero' }, [el('b', { text: kmText(run.distance_m) }), el('span', { text: 'kilometres' })]),
    el('div', { class: 'act-stats act-stats--three' }, [stat(paceText(run.duration_s, run.distance_m), 'avg pace /km'), stat(timeText(run.duration_s), 'time'), stat(String(splits.length || '–'), 'full km')]),
    // Whether this run is on the scoreboard, and if not, why (a walk, typed by hand, too short).
    el('p', { class: 'field__hint board-note', text: whyNot(run) || 'This run counts on the scoreboard.' }),
    map,
    scoreCard,
    ...(splitRows.length ? [el('section', { class: 'act-card' }, [el('h2', { class: 'section-title', text: 'Splits' }), el('div', { class: 'act-splits' }, splitRows), el('p', { class: 'field__hint', text: 'Time for each full kilometre. Your fastest is in gold.' })])] : []),
    el('section', { class: 'act-card' }, [el('h2', { class: 'section-title', text: 'Name your run' }), editForm]),
    remove,
    tabBar('home'),
  ];
}
