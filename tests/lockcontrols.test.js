// The run's controls on the phone's own lock screen (src/community/lockcontrols.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lockScreenControls, lockLine, silentWav, SOS_WINDOW_MS } from '../src/community/lockcontrols.js';

function fakePhone() {
  const set = new Map();
  const played = [];
  const media = {
    metadata: null, playbackState: 'none',
    setActionHandler: (action, handler) => { if (handler) set.set(action, handler); else set.delete(action); },
  };
  class Audio {
    constructor(src) { this.src = src; played.push(this); }
    play() { this.playing = true; return Promise.resolve(); }
    pause() { this.playing = false; }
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
  assert.match(win.media.metadata.artwork[0].src, /icons\/run-512\.png$/);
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
