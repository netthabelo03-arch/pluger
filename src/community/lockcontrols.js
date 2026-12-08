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
// On Android this also keeps the page awake with the screen off, so GPS keeps recording.
// On an iPhone the buttons appear, but the browser may still freeze the page while the
// screen is off; the run then carries on from where it froze when the phone is woken.

export const SOS_WINDOW_MS = 4000;

/** A silent loop, as a data address: one second of quiet WAV. */
export function silentWav() {
  const seconds = 1;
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
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return `data:audio/wav;base64,${btoa(binary)}`;
}

/** What the lock screen shows under the app's name: "5.42 km · 28:10" or "Paused · 5.42 km". */
export const lockLine = ({ km, time, running }) => (running ? `${km} km · ${time}` : `Paused · ${km} km`);

/**
 * Put the run on the phone's lock screen.
 * @param {{ onPause, onResume, onEnd, onSos, onSpeak, isRunning }} run what the buttons do
 * @returns {{ update: (view: {km: string, time: string, running: boolean}) => void, stop: () => void, supported: boolean }}
 */
export function lockScreenControls(run, win = globalThis) {
  const media = win.navigator?.mediaSession;
  const supported = typeof media?.setActionHandler === 'function';
  let audio = null;
  let sosArmedAt = 0;

  try {
    audio = new win.Audio(silentWav());
    audio.loop = true;
    audio.volume = 0.0001; // not quite zero: some phones ignore a silent player
    audio.play?.().catch(() => { /* the phone may want a tap first; the run still records */ });
  } catch { audio = null; }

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
    if (!supported) return;
    try {
      if (typeof win.MediaMetadata === 'function') {
        media.metadata = new win.MediaMetadata({
          title: lockLine(view),
          artist: 'Pluger Run',
          album: view.running ? 'Recording your run' : 'Paused',
          artwork: [{ src: new URL('icons/run-512.png', win.document.baseURI).href, sizes: '512x512', type: 'image/png' }],
        });
      }
      media.playbackState = view.running ? 'playing' : 'paused';
    } catch { /* the phone will show less, and the run carries on */ }
  }

  function stop() {
    if (supported) for (const action of Object.keys(handlers)) {
      try { media.setActionHandler(action, null); } catch { /* fine */ }
    }
    try { if (media) { media.metadata = null; media.playbackState = 'none'; } } catch { /* fine */ }
    try { audio?.pause?.(); } catch { /* fine */ }
    audio = null;
  }

  return { update, stop, supported, handlers };
}
