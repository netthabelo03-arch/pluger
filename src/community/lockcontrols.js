// Controls on the phone's own lock screen while a run records.
//
// A web app cannot draw its own buttons on a phone's lock screen, but a phone shows the
// controls of whatever is playing audio. So while a run records, Pluger Run plays a silent
// loop and becomes that "player": the phone then shows Pluger Run on its lock screen, with
// the run's distance and time, and its buttons are wired to the run:
//
//   play / pause  -> resume or pause the run
//   stop          -> end and save the run
//   next track    -> SOS (pressed twice within 4 seconds, so one knock cannot call for help)
//   previous      -> say the distance, time and pace out loud
//
// Three things have to be right, or the phone shows nothing at all:
//   * the loop is fetched from a blob address, because Pluger's own security policy allows
//     blob: sound and not data: sound (a data address is refused before it ever plays);
//   * the sound must be longer than five seconds, so the loop is ten seconds long, not one;
//   * play has to start on a tap, so the Start button primes the loop (primeLockAudio)
//     before the countdown, not five seconds later when the run begins.
//
// On Android this also keeps the page awake with the screen off, so GPS keeps recording.
// On an iPhone the buttons appear, but the browser may still freeze the page while the
// screen is off; the run then carries on from where it froze when the phone is woken.

import { drawRunMark, GOLD } from './runmark.js';

export const SOS_WINDOW_MS = 4000;
/** Phones hide the lock screen player for anything shorter than about five seconds. */
export const LOOP_SECONDS = 10;

/** Ten seconds of quiet WAV, as bytes. */
export function silentWavBytes(seconds = LOOP_SECONDS) {
  const rate = 8000;
  const samples = rate * seconds;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (at, s) => { for (let i = 0; i < s.length; i += 1) view.setUint8(at + i, s.charCodeAt(i)); };
  text(0, 'RIFF'); view.setUint32(4, 36 + samples, true); text(8, 'WAVE');
  text(12, 'fmt '); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true);
  view.setUint32(24, rate, true); view.setUint32(28, rate, true); view.setUint16(32, 1, true); view.setUint16(34, 8, true);
  text(36, 'data'); view.setUint32(40, samples, true);
  bytes.fill(128, 44); // 128 is silence for 8-bit sound
  return bytes;
}

/** The same loop as a data address, for a phone that cannot make a blob. */
export function silentWav(seconds = LOOP_SECONDS) {
  let binary = '';
  for (const b of silentWavBytes(seconds)) binary += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/**
 * Where the loop is played from. A blob address, because Pluger's security policy allows
 * blob: sound: a data address is refused, the loop never plays, and the phone then shows
 * no lock screen at all. The data address is only a fallback.
 */
export function silentWavUrl(win = globalThis) {
  try {
    return (win.URL ?? URL).createObjectURL(new win.Blob([silentWavBytes()], { type: 'audio/wav' }));
  } catch { return silentWav(); }
}

/**
 * Where an icon lives. The Run app's own page sits in run/, one level under the icons,
 * so its lock screen card would otherwise ask for a picture that is not there.
 */
export function iconAt(name, win = globalThis) {
  const here = win.location?.origin ? `${win.location.origin}${win.location.pathname}` : String(win.document?.baseURI ?? '/');
  // The screen's own address (#/run/record) is part of this, and has to come off first.
  const root = here.replace(/[?#].*$/, '').replace(/run\/(index\.html)?$/, '');
  try { return new URL(name, root).href; } catch { return `${root}${name}`; }
}

// ---- The picture on the card.
//
// A phone's lock screen only has one place for buttons like these: the one the music player
// uses. So the run is always shown there as something playing, on an iPhone especially.
// What Pluger Run can decide is what the card looks like, so it draws its own picture: the
// mark, the distance and the time, in gold on black. Then a glance says "run", not "song".

const ART = 512;
let artUrl = null;
let artFor = '';

/** The card's picture for this moment of the run, drawn once and kept until it changes. */
export function runArtwork(view, win = globalThis) {
  // Drawn to the tenth of a kilometre and the minute, not the second: the exact figures are
  // on the line of words beside it, and redrawing this picture every second of an hour's
  // run would cost battery for nothing.
  const far = (Math.round(Number(view.km) * 10) / 10).toFixed(1);
  const mins = Math.floor(Math.max(0, view.seconds ?? 0) / 60);
  const key = `${far}|${mins}|${view.running}`;
  if (key === artFor && artUrl) return artUrl;
  try {
    const canvas = win.document?.createElement?.('canvas');
    const c = canvas?.getContext?.('2d');
    if (!c) return null;
    canvas.width = ART;
    canvas.height = ART;
    const head = '900 1px Archivo, "Arial Black", system-ui, sans-serif';
    const body = '1px Inter, system-ui, sans-serif';
    const font = (base, size) => base.replace('1px', `${size}px`);
    c.fillStyle = '#0E0E0E';
    c.fillRect(0, 0, ART, ART);
    drawRunMark(c, 34, 30, 86);
    c.textBaseline = 'middle';
    c.textAlign = 'left';
    c.fillStyle = '#ffffff';
    c.font = font(head, 44);
    c.fillText('pluger run', 136, 74);
    c.textBaseline = 'alphabetic';
    c.fillStyle = GOLD;
    c.font = font(head, 160);
    c.fillText(far, 32, 300);
    c.fillStyle = '#ffffff';
    c.font = font(head, 34);
    c.fillText('KILOMETRES', 36, 348);
    c.font = font(head, 72);
    c.fillText(mins >= 60 ? `${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}` : String(mins), 32, 450);
    c.fillStyle = '#b3b3b3';
    c.font = font(body, 30);
    c.fillText(mins >= 60 ? 'HOURS' : 'MINUTES', 32, 486);
    if (!view.running) {
      // Said on the picture itself, so a glance at a still phone is not misread as a run.
      c.fillStyle = GOLD;
      c.font = font(head, 34);
      c.textAlign = 'right';
      c.fillText('PAUSED', ART - 32, 486);
      c.textAlign = 'left';
    }
    artUrl = canvas.toDataURL('image/png');
    artFor = key;
    return artUrl;
  } catch { return null; }
}

/**
 * A run has no end, so the card must not show a song's sliding bar. Live media is said to
 * last forever; a phone that will not have that is given the run's own time instead.
 */
function showAsLive(media, view) {
  if (typeof media.setPositionState !== 'function') return;
  try { media.setPositionState({ duration: Number.POSITIVE_INFINITY }); return; } catch { /* older phone */ }
  const ran = Math.max(1, Math.round(view.seconds ?? 0));
  try { media.setPositionState({ duration: ran, position: ran, playbackRate: 1 }); } catch { /* fine */ }
}

/** What the lock screen shows under the app's name: "5.42 km · 28:10" or "Paused · 5.42 km". */
export const lockLine = ({ km, time, running }) => (running ? `${km} km · ${time}` : `Paused · ${km} km`);

// The silent loop, started on a tap and kept for the run. One phone, one player.
let primed = null;
let primedWin = null;

/**
 * Start the silent loop now, on a tap. Phones only let sound start on a tap, and the run
 * begins after a five-second countdown, so Start primes it and the run picks it up.
 * @returns {object | null} the player, or null on a phone that has none
 */
export function primeLockAudio(win = globalThis) {
  if (primed && primedWin === win) {
    try { primed.play?.()?.catch?.(() => {}); } catch { /* already playing */ }
    return primed;
  }
  try {
    const audio = new win.Audio(silentWavUrl(win));
    audio.loop = true;
    audio.muted = false;
    audio.volume = 0.02; // not zero: a phone ignores a player it counts as silent
    audio.preload = 'auto';
    audio.setAttribute?.('playsinline', '');
    audio.play?.()?.catch?.(() => { /* no tap yet; Start or Resume will prime it */ });
    primed = audio;
    primedWin = win;
    return audio;
  } catch { return null; }
}

/** Give the loop back, so nothing plays once the run is over. */
function releaseAudio() {
  try { primed?.pause?.(); } catch { /* fine */ }
  try {
    if (primed?.src?.startsWith?.('blob:')) (primedWin?.URL ?? URL).revokeObjectURL(primed.src);
  } catch { /* fine */ }
  primed = null;
  primedWin = null;
}

/**
 * Put the run on the phone's lock screen.
 * @param {{ onPause, onResume, onEnd, onSos, onSpeak, isRunning }} run what the buttons do
 * @returns {{ update: Function, stop: Function, state: Function, supported: boolean }}
 */
export function lockScreenControls(run, win = globalThis) {
  const media = win.navigator?.mediaSession;
  const supported = typeof media?.setActionHandler === 'function';
  let sosArmedAt = 0;
  const audio = primeLockAudio(win);

  const handlers = {
    play: () => run.onResume?.(),
    pause: () => run.onPause?.(),
    stop: () => run.onEnd?.(),
    previoustrack: () => run.onSpeak?.(),
    nexttrack: () => {
      // Two presses within four seconds, so one knock in a pocket cannot call for help.
      const now = Date.now();
      if (now - sosArmedAt < SOS_WINDOW_MS) { sosArmedAt = 0; run.onSos?.(); return; }
      sosArmedAt = now;
      run.onSosArmed?.();
    },
  };
  if (supported) for (const [action, handler] of Object.entries(handlers)) {
    try { media.setActionHandler(action, handler); } catch { /* this phone has no such button */ }
  }

  function update(view) {
    // Keep the loop going: a phone that paused it takes the card away with it.
    if (audio?.paused) { try { audio.play?.()?.catch?.(() => {}); } catch { /* fine */ } }
    if (!supported) return;
    try {
      const art = runArtwork(view, win);
      if (typeof win.MediaMetadata === 'function') {
        media.metadata = new win.MediaMetadata({
          title: lockLine(view),
          artist: 'Pluger Run',
          album: view.running ? 'Recording your run' : 'Paused',
          artwork: art
            ? [{ src: art, sizes: `${ART}x${ART}`, type: 'image/png' }]
            : [
              { src: iconAt('icons/run-192.png', win), sizes: '192x192', type: 'image/png' },
              { src: iconAt('icons/run-512.png', win), sizes: '512x512', type: 'image/png' },
            ],
        });
      }
      media.playbackState = view.running ? 'playing' : 'paused';
      showAsLive(media, view);
    } catch { /* the phone will show less, and the run carries on */ }
  }

  /** 'on' once the phone has the card, 'waiting' while sound is blocked, 'off' if it cannot. */
  function state() {
    if (!supported || !audio) return 'off';
    return audio.paused ? 'waiting' : 'on';
  }

  function stop() {
    artUrl = null;
    artFor = '';
    if (supported) for (const action of Object.keys(handlers)) {
      try { media.setActionHandler(action, null); } catch { /* fine */ }
    }
    try { if (media) { media.metadata = null; media.playbackState = 'none'; } } catch { /* fine */ }
    releaseAudio();
  }

  return { update, stop, state, supported, handlers };
}
