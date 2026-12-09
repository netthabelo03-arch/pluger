// The voice coach and screen lock choices of the run recorder (src/community/coach.js).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { coachPrefs, saveCoachPrefs, spokenTime, spokenPace, kmAnnouncement, kmCrossed, nextKm, voiceSupported, speak, HOLD_MS } from '../src/community/coach.js';

test('voice: time and pace as a person would say them', () => {
  assert.equal(spokenTime(1690), '28 minutes 10');
  assert.equal(spokenTime(1680), '28 minutes');
  assert.equal(spokenTime(60), '1 minute');
  assert.equal(spokenTime(45), '45 seconds');
  assert.equal(spokenTime(1), '1 second');
  assert.equal(spokenTime(3725), '1 hour 2 minutes 5');
  assert.equal(spokenTime(7200), '2 hours 0 minutes');
  assert.equal(spokenPace(338), '5 minutes 38');
  assert.equal(spokenPace(0), '');
  assert.equal(spokenPace(Infinity), '');
});

test('voice: what is said at each kilometre', () => {
  assert.equal(kmAnnouncement({ km: 5, seconds: 1690, lastKmSeconds: 331 }), '5 kilometres. Time, 28 minutes 10. Last kilometre, 5 minutes 31. Average pace, 5 minutes 38 per kilometre.');
  assert.equal(kmAnnouncement({ km: 1, seconds: 345, lastKmSeconds: 345 }), '1 kilometre. Time, 5 minutes 45. Average pace, 5 minutes 45 per kilometre.', 'the first kilometre does not repeat itself');
  assert.equal(kmAnnouncement({ km: 2, seconds: 700 }), '2 kilometres. Time, 11 minutes 40. Average pace, 5 minutes 50 per kilometre.');
});

test('voice: which kilometres were just passed, and how far the next one is', () => {
  assert.deepEqual(kmCrossed(990, 1004), [1]);
  assert.deepEqual(kmCrossed(1004, 1500), []);
  assert.deepEqual(kmCrossed(4990, 6010), [5, 6], 'a jump over two marks says both');
  assert.deepEqual(kmCrossed(0, 999), []);
  assert.deepEqual(kmCrossed(1000, 1000), []);
  assert.deepEqual(nextKm(5420), { km: 6, metres: 580, part: 0.42 });
  assert.deepEqual(nextKm(0), { km: 1, metres: 1000, part: 0 });
  assert.equal(nextKm(999.6).metres, 0);
});

test('choices: voice, screen lock and phone controls are on until turned off, and are remembered', () => {
  const kept = new Map();
  const storage = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) };
  assert.deepEqual(coachPrefs(storage), { voice: true, lock: true, phone: true, activity: 'run' });
  saveCoachPrefs({ voice: false, lock: true, phone: true, activity: 'run' }, storage);
  assert.deepEqual(coachPrefs(storage), { voice: false, lock: true, phone: true, activity: 'run' });
  saveCoachPrefs({ voice: true, lock: false, phone: false, activity: 'run' }, storage);
  assert.deepEqual(coachPrefs(storage), { voice: true, lock: false, phone: false, activity: 'run' });
  assert.deepEqual(coachPrefs({ getItem: () => '{broken' }), { voice: true, lock: true, phone: true, activity: 'run' });
  assert.equal(HOLD_MS, 2000);
});

test('speaking: uses the phone voice, prefers South African English, never queues, and copes without one', () => {
  assert.equal(voiceSupported({}), false);
  assert.equal(speak('hello', {}), false);
  const said = []; let cancelled = 0;
  class Utterance { constructor(text) { this.text = text; } }
  const win = { SpeechSynthesisUtterance: Utterance, speechSynthesis: { getVoices: () => [{ lang: 'en-US', name: 'us' }, { lang: 'en-ZA', name: 'za' }, { lang: 'af-ZA', name: 'af' }], cancel: () => { cancelled += 1; }, speak: (u) => said.push(u) } };
  assert.equal(speak('1 kilometre.', win), true);
  assert.deepEqual([said[0].text, said[0].voice.name, said[0].lang, cancelled], ['1 kilometre.', 'za', 'en-ZA', 1]);
  const none = { SpeechSynthesisUtterance: Utterance, speechSynthesis: { getVoices: () => [], cancel() {}, speak: (u) => said.push(u) } };
  assert.equal(speak('x', none), true);
  assert.equal(said[1].lang, 'en-ZA');
  assert.equal(speak('x', { SpeechSynthesisUtterance: Utterance, speechSynthesis: { cancel() { throw new Error('no'); }, speak() {} } }), false);
});

test('countdown: the numbers, then Go', async () => {
  const { countWord, COUNT_FROM } = await import('../src/community/coach.js');
  assert.equal(COUNT_FROM, 5);
  assert.deepEqual([5, 4, 3, 2, 1, 0].map(countWord), ['5', '4', '3', '2', '1', 'Go']);
});
