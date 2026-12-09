// The voice coach and the screen lock of the run recorder (screens/activity.js).
//   * Voice: at every whole kilometre the phone says the distance, the time, the last
//     kilometre and the average pace, with the phone's own voice (earphones or speaker).
//   * Lock: the recorder turns into a black screen with only Pause or Resume, End and SOS.
//     It is the app's own lock: the phone's screen stays on, so GPS keeps recording.
// Both choices are remembered on the phone.

const PREFS_KEY = 'pluger.run.prefs';
export const HOLD_MS = 2000; // End and SOS need a 2-second hold on the locked screen
export const COUNT_FROM = 5; // Start counts down 5, 4, 3, 2, 1 before the run begins

/** What the runner chose last time: the three switches, and which activity they picked. */
export function coachPrefs(storage = globalThis.localStorage) {
  try {
    const kept = JSON.parse(storage.getItem(PREFS_KEY) ?? 'null') ?? {};
    return { voice: kept.voice !== false, lock: kept.lock !== false, phone: kept.phone !== false, activity: kept.activity ?? 'run' };
  } catch { return { voice: true, lock: true, phone: true, activity: 'run' }; }
}

export function saveCoachPrefs(prefs, storage = globalThis.localStorage) {
  try { storage.setItem(PREFS_KEY, JSON.stringify({ voice: prefs.voice !== false, lock: prefs.lock !== false, phone: prefs.phone !== false, activity: prefs.activity ?? 'run' })); } catch { /* fine */ }
}

/** "28 minutes 10", "1 hour 2 minutes 5", "45 seconds": a length of time, as spoken. */
export function spokenTime(seconds) {
  const total = Math.max(0, Math.round(seconds));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h === 0 && m === 0) return `${s} second${s === 1 ? '' : 's'}`;
  const parts = [];
  if (h) parts.push(`${h} hour${h === 1 ? '' : 's'}`);
  if (m || h) parts.push(`${m} minute${m === 1 ? '' : 's'}`);
  if (s) parts.push(String(s));
  return parts.join(' ');
}

/** "5 minutes 38" from seconds per kilometre, or '' when there is no pace to say. */
export function spokenPace(secondsPerKm) {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0 || secondsPerKm > 3600) return '';
  return spokenTime(secondsPerKm);
}

/** "26 kilometres an hour" — how a ride is said out loud, where a run gets its pace. */
export function spokenSpeed(secondsPerKm) {
  if (!Number.isFinite(secondsPerKm) || secondsPerKm <= 0) return '';
  const kmh = 3600 / secondsPerKm;
  if (kmh > 200) return '';
  return `${kmh.toFixed(1).replace(/\.0$/, '')} kilometres an hour`;
}

/**
 * What the voice says at a whole kilometre.
 * "5 kilometres. Time, 28 minutes 10. Last kilometre, 5 minutes 31. Average pace, 5 minutes 38 per kilometre."
 * On a bike it is speed instead: "Average speed, 26.2 kilometres an hour." Nobody rides to a pace.
 */
export function kmAnnouncement({ km, seconds, lastKmSeconds = null, shows = 'pace' }) {
  const speed = shows === 'speed';
  const average = speed ? spokenSpeed(seconds / km) : spokenPace(seconds / km);
  const last = km > 1 && lastKmSeconds ? (speed ? spokenSpeed(lastKmSeconds) : spokenPace(lastKmSeconds)) : '';
  return [
    `${km} kilometre${km === 1 ? '' : 's'}.`,
    `Time, ${spokenTime(seconds)}.`,
    ...(last ? [speed ? `Last kilometre at ${last}.` : `Last kilometre, ${last}.`] : []),
    ...(average ? [speed ? `Average speed, ${average}.` : `Average pace, ${average} per kilometre.`] : []),
  ].join(' ');
}

/** The whole kilometres passed when the distance went from `before` to `after` metres: [5] or [5, 6]. */
export function kmCrossed(before, after) {
  const from = Math.floor(Math.max(0, before) / 1000);
  const to = Math.floor(Math.max(0, after) / 1000);
  const out = [];
  for (let km = from + 1; km <= to; km += 1) out.push(km);
  return out;
}

/** The next whole kilometre and how far it is: { km: 6, metres: 580, part: 0.42 } (part of the current km done). */
export function nextKm(metres) {
  const done = Math.max(0, metres);
  const km = Math.floor(done / 1000) + 1;
  const into = done - (km - 1) * 1000;
  return { km, metres: Math.max(0, Math.round(1000 - into)), part: Math.min(1, into / 1000) };
}

/** What the voice says during the countdown: the numbers, then "Go". */
export const countWord = (left) => (left > 0 ? String(left) : 'Go');

export const voiceSupported = (win = globalThis) => typeof win.speechSynthesis?.speak === 'function' && typeof win.SpeechSynthesisUtterance === 'function';

/** Say something with the phone's voice (English, South African if the phone has it). False when it cannot. */
export function speak(text, win = globalThis) {
  if (!voiceSupported(win)) return false;
  try {
    const say = new win.SpeechSynthesisUtterance(text);
    const voices = win.speechSynthesis.getVoices?.() ?? [];
    const voice = voices.find((v) => /^en[-_]ZA/i.test(v.lang)) ?? voices.find((v) => /^en[-_]GB/i.test(v.lang)) ?? voices.find((v) => /^en/i.test(v.lang));
    if (voice) say.voice = voice;
    say.lang = voice?.lang ?? 'en-ZA';
    say.rate = 1;
    win.speechSynthesis.cancel(); // never let updates pile up
    win.speechSynthesis.speak(say);
    return true;
  } catch { return false; }
}
