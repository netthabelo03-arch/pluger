// The run's controls on the phone's own lock screen (src/community/lockcontrols.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockScreenControls, lockLine, silentWav, silentWavUrl, iconAt, runArtwork, primeLockAudio, LOOP_SECONDS, SOS_WINDOW_MS } from '../src/community/lockcontrols.js';

function fakePhone() {
  const set = new Map();
  const played = [];
  const media = {
    metadata: null, playbackState: 'none',
    setActionHandler: (action, handler) => { if (handler) set.set(action, handler); else set.delete(action); },
  };
  class Audio {
    constructor(src) { this.src = src; this.paused = true; played.push(this); }
    play() { this.playing = true; this.paused = false; return Promise.resolve(); }
    pause() { this.playing = false; this.paused = true; }
    setAttribute() { /* a real audio element has one */ }
  }
  class MediaMetadata { constructor(data) { Object.assign(this, data); } }
  return { navigator: { mediaSession: media }, Audio, MediaMetadata, document: { baseURI: 'https://x.co/pluger/run/' }, media, set, played };
}

test('a silent loop plays, so the phone shows Pluger Run on its lock screen', () => {
  const win = fakePhone();
  const controls = lockScreenControls({}, win);
  assert.equal(controls.supported, true);
  assert.equal(win.played.length, 1);
  assert.match(win.played[0].src, /^data:audio\/wav;base64,/);
  assert.equal(win.played[0].loop, true);
  assert.equal(win.played[0].playing, true);
  assert.ok(silentWav().length > 100);
  controls.stop();
  assert.equal(win.played[0].playing, false, 'the loop stops with the run');
});

test('the lock screen buttons run the run', () => {
  const win = fakePhone();
  const done = [];
  const controls = lockScreenControls({
    onPause: () => done.push('pause'), onResume: () => done.push('resume'),
    onEnd: () => done.push('end'), onSpeak: () => done.push('speak'),
    onSos: () => done.push('sos'), onSosArmed: () => done.push('armed'),
  }, win);
  assert.deepEqual([...win.set.keys()].sort(), ['nexttrack', 'pause', 'play', 'previoustrack', 'stop']);
  win.set.get('pause')(); win.set.get('play')(); win.set.get('stop')(); win.set.get('previoustrack')();
  assert.deepEqual(done, ['pause', 'resume', 'end', 'speak']);
  controls.stop();
  assert.equal(win.set.size, 0, 'the buttons are given back when the run ends');
  assert.equal(win.media.playbackState, 'none');
});

test('SOS needs two presses, so one knock in a pocket cannot call for help', () => {
  const win = fakePhone();
  const done = [];
  lockScreenControls({ onSos: () => done.push('sos'), onSosArmed: () => done.push('armed') }, win);
  const press = win.set.get('nexttrack');
  press();
  assert.deepEqual(done, ['armed'], 'one press only arms it');
  press();
  assert.deepEqual(done, ['armed', 'sos']);
  press();
  assert.deepEqual(done, ['armed', 'sos', 'armed'], 'it arms again, never twice in a row');
  assert.equal(SOS_WINDOW_MS, 4000);
});

test('the lock screen shows the distance and time, and says when the run is paused', () => {
  const win = fakePhone();
  const controls = lockScreenControls({}, win);
  controls.update({ km: '5.42', time: '28:10', running: true });
  assert.equal(win.media.metadata.title, '5.42 km · 28:10');
  assert.equal(win.media.metadata.artist, 'Pluger Run');
  assert.equal(win.media.playbackState, 'playing');
  // The Run app's page sits in run/, one level under the icons: the card asked for a
  // picture that is not there, so the phone showed no icon at all.
  assert.deepEqual(win.media.metadata.artwork.map((a) => a.src), [
    'https://x.co/pluger/icons/run-192.png',
    'https://x.co/pluger/icons/run-512.png',
  ]);
  controls.update({ km: '5.42', time: '28:10', running: false });
  assert.equal(win.media.metadata.title, 'Paused · 5.42 km');
  assert.equal(win.media.playbackState, 'paused');
  assert.equal(lockLine({ km: '0.00', time: '0:00', running: true }), '0.00 km · 0:00');
});

test('a phone without these controls still records the run', () => {
  const bare = { navigator: {}, document: { baseURI: 'https://x.co/' } };
  const controls = lockScreenControls({ onEnd() {} }, bare);
  assert.equal(controls.supported, false);
  controls.update({ km: '1.00', time: '5:00', running: true });
  controls.stop();
});

test('holding a button never raises the phone’s copy or select menu', async () => {
  const { readFileSync } = await import('node:fs');
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  const rule = css.slice(css.indexOf('button, .button, .switch'), css.indexOf('button, .button, .switch') + 320);
  for (const want of ['-webkit-user-select: none', 'user-select: none', '-webkit-touch-callout: none', '-webkit-tap-highlight-color: transparent']) {
    assert.ok(rule.includes(want), want);
  }
  for (const who of ['.lock__btn', '.lock__slide', '.tabbar__tab', '.seg__tab']) assert.ok(rule.includes(who), who);
  const screen = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  assert.match(screen, /button\.addEventListener\('contextmenu', \(event\) => event\.preventDefault\(\)\)/);
});

test('the loop is long enough for a phone to show it, and starts on the tap', () => {
  // Phones hide the lock screen player for sound shorter than about five seconds.
  const wav = silentWav();
  const bytes = Buffer.from(wav.slice(wav.indexOf(',') + 1), 'base64');
  const rate = bytes.readUInt32LE(24);
  const data = bytes.readUInt32LE(40);
  assert.ok(LOOP_SECONDS >= 6, 'well over the five seconds a phone wants');
  assert.equal(data / rate, LOOP_SECONDS);

  // Start primes the loop on the tap; the run then picks up that same player, because
  // the countdown means the run itself begins five seconds after the tap.
  const win = fakePhone();
  const first = primeLockAudio(win);
  assert.equal(first.playing, true);
  const controls = lockScreenControls({}, win);
  assert.equal(win.played.length, 1, 'the tap\u2019s player is kept, not a second one');
  assert.equal(controls.state(), 'on');
  controls.stop();
  assert.equal(first.paused, true);
  assert.equal(lockScreenControls({}, fakePhone()).state(), 'on');
});

test('icons are asked for from the shop folder, whichever app is open', () => {
  assert.equal(iconAt('icons/run-512.png', { document: { baseURI: 'https://x.co/pluger/run/' } }), 'https://x.co/pluger/icons/run-512.png');
  // The screen's own address is part of the page address, and would otherwise be left in.
  assert.equal(iconAt('icons/run-512.png', { document: { baseURI: 'https://x.co/pluger/run/#/run/record' } }), 'https://x.co/pluger/icons/run-512.png');
  assert.equal(iconAt('icons/run-512.png', { location: { origin: 'https://x.co', pathname: '/pluger/run/' }, document: { baseURI: 'https://x.co/pluger/run/#/run/record' } }), 'https://x.co/pluger/icons/run-512.png');
  assert.equal(iconAt('icons/run-512.png', { document: { baseURI: 'https://x.co/pluger/' } }), 'https://x.co/pluger/icons/run-512.png');
  assert.equal(iconAt('icons/run-512.png', { document: { baseURI: 'https://x.co/pluger/run/index.html' } }), 'https://x.co/pluger/icons/run-512.png');
});

test('the score card carries the Pluger Run mark, not the old dot', async () => {
  const { readFileSync } = await import('node:fs');
  const card = readFileSync(new URL('../src/community/scorecard.js', import.meta.url), 'utf8');
  assert.match(card, /drawRunMark\(c, 50, 54, 84\)/);
  assert.ok(!card.includes('c.arc(92, 96, 30'), 'the old gold dot is gone');
  // One mark, drawn in one place, used by the card and by the lock screen alike.
  const mark = readFileSync(new URL('../src/community/runmark.js', import.meta.url), 'utf8');
  for (const part of ['box(192, 26, 38, 109, 13)', 'box(282, 26, 38, 109, 13)', 'c.moveTo(at(256), at(486))', '[179, 198]', 'box(262, 166, 32, 147, 10)']) {
    assert.ok(mark.includes(part), part);
  }
  assert.ok(!mark.includes('import '), 'the mark pulls nothing else in with it');
});

test('the card on the lock screen is drawn as a run, not left looking like a song', () => {
  const drawn = [];
  const canvas = {
    width: 0, height: 0,
    getContext: () => ({
      fillRect() {}, beginPath() {}, closePath() {}, arc() {}, rect() {}, roundRect() {}, fill() {}, stroke() {},
      moveTo() {}, lineTo() {}, save() {}, restore() {}, translate() {},
      fillText: (t) => drawn.push(t),
    }),
    toDataURL: () => 'data:image/png;base64,ART',
  };
  const win = { document: { createElement: () => canvas } };
  const url = runArtwork({ km: '5.42', time: '28:10', running: true, seconds: 1690 }, win);
  assert.equal(url, 'data:image/png;base64,ART');
  assert.deepEqual(drawn, ['pluger run', '5.4', 'KILOMETRES', '28', 'MINUTES']);
  // The same tenth of a kilometre in the same minute is not drawn twice.
  drawn.length = 0;
  runArtwork({ km: '5.44', time: '28:40', running: true, seconds: 1720 }, win);
  assert.deepEqual(drawn, [], 'drawn once a minute at most, not once a second');
  // Over an hour it counts in hours.
  runArtwork({ km: '12.00', time: '1:05:00', running: true, seconds: 3900 }, win);
  assert.ok(drawn.includes('1:05') && drawn.includes('HOURS'));
  // Paused says so on the picture itself.
  drawn.length = 0;
  runArtwork({ km: '5.42', time: '28:10', running: false, seconds: 1690 }, win);
  assert.ok(drawn.includes('PAUSED'));
  // A phone that cannot draw still gets the app's icon.
  assert.equal(runArtwork({ km: '1.00', time: '5:00', running: true, seconds: 300 }, { document: {} }), null);
});

test('the card shows the run as live, so there is no song’s sliding bar', () => {
  const win = fakePhone();
  const asked = [];
  win.navigator.mediaSession.setPositionState = (state) => asked.push(state);
  const controls = lockScreenControls({}, win);
  controls.update({ km: '5.42', time: '28:10', running: true, seconds: 1690 });
  assert.equal(asked.at(-1).duration, Number.POSITIVE_INFINITY);
  // A phone that refuses that is given the run's own time instead of the loop's ten seconds.
  const old = fakePhone();
  const got = [];
  old.navigator.mediaSession.setPositionState = (state) => {
    if (state.duration === Number.POSITIVE_INFINITY) throw new TypeError('no live media here');
    got.push(state);
  };
  lockScreenControls({}, old).update({ km: '5.42', time: '28:10', running: true, seconds: 1690 });
  assert.deepEqual(got, [{ duration: 1690, position: 1690, playbackRate: 1 }]);
});

test('the loop plays from a blob address, which the security policy allows', async () => {
  // A data address is refused by Pluger's own policy, so the loop never played and the
  // phone showed no lock screen at all. This is what that fix rests on.
  const made = [];
  const win = {
    Blob: class { constructor(parts, opts) { this.parts = parts; this.type = opts?.type; } },
    URL: { createObjectURL: (blob) => { made.push(blob); return 'blob:x/1'; }, revokeObjectURL: () => {} },
  };
  assert.equal(silentWavUrl(win), 'blob:x/1');
  assert.equal(made[0].type, 'audio/wav');
  assert.ok(made[0].parts[0].length > 8000 * 6, 'over five seconds of sound');
  // A phone with no blobs still gets the loop, the old way.
  assert.match(silentWavUrl({}), /^data:audio\/wav;base64,/);

  const { readFileSync } = await import('node:fs');
  for (const page of ['../index.html', '../run/index.html']) {
    const html = readFileSync(new URL(page, import.meta.url), 'utf8');
    const media = html.match(/media-src[^;]*/)[0];
    assert.ok(media.includes('blob:'), `${page}: blob: sound`);
    assert.ok(media.includes('data:'), `${page}: data: sound`);
  }
});
