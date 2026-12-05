import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LANGUAGES, greeting, partOfDay, nextTurn } from '../src/greetings.js';

const at = (time) => new Date(`2026-12-05T${time}:00+02:00`);

test('the time of day follows South African time', () => {
  assert.equal(partOfDay(at('04:59')), 'evening');
  assert.equal(partOfDay(at('05:00')), 'morning');
  assert.equal(partOfDay(at('11:59')), 'morning');
  assert.equal(partOfDay(at('12:00')), 'afternoon');
  assert.equal(partOfDay(at('17:59')), 'afternoon');
  assert.equal(partOfDay(at('18:00')), 'evening');
  assert.equal(partOfDay(at('03:07')), 'evening');
});

test('every official written language is there, each with a word for morning, afternoon and evening', () => {
  assert.deepEqual(LANGUAGES.map((l) => l.name).sort(), ['Afrikaans', 'English', 'Sepedi', 'Sesotho', 'Setswana', 'Tshivenḓa', 'Xitsonga', 'isiNdebele', 'isiXhosa', 'isiZulu', 'siSwati']);
  for (const lang of LANGUAGES) {
    for (const part of ['morning', 'afternoon', 'evening']) assert.ok(lang.time[part], `${lang.name} ${part}`);
    assert.ok(lang.hello || lang.greet, lang.name);
  }
});

test('Tshivenḓa greets by the time of day; isiZulu keeps one greeting and names the time', () => {
  assert.deepEqual(greeting({ name: 'tf', turn: 0, now: at('08:00') }), { id: 've', language: 'Tshivenḓa', line: 'Ndi matsheloni, tf.', time: 'matsheloni', meaning: 'Good morning', part: 'morning', signed: true });
  assert.equal(greeting({ name: 'tf', turn: 0, now: at('14:00') }).line, 'Ndi masiari, tf.');
  assert.equal(greeting({ name: 'tf', turn: 0, now: at('21:00') }).line, 'Ndi madekwana, tf.');
  assert.deepEqual(greeting({ name: 'tf', turn: 1, now: at('21:00') }), { id: 'zu', language: 'isiZulu', line: 'Sawubona kusihlwa, tf.', time: 'kusihlwa', meaning: 'Good evening', part: 'evening', signed: false });
  assert.equal(greeting({ turn: 3, now: at('08:00') }).line, 'Goeiemôre.');
  assert.equal(greeting({ name: 'tf', turn: 10, now: at('08:00') }).meaning, '', 'English needs no translation');
});

test('every language greets for the time of day, never with one all-day greeting', () => {
  const at3 = ['08:00', '14:00', '21:00'].map(at);
  for (let turn = 0; turn < LANGUAGES.length; turn += 1) {
    const lines = at3.map((now) => greeting({ turn, now }).line);
    assert.equal(new Set(lines).size, 3, lines.join(' / '));
  }
  assert.equal(greeting({ name: 'tf', turn: 6, now: at('08:00') }).line, 'Dumela hoseng, tf.');
  assert.equal(greeting({ name: 'tf', turn: 8, now: at('08:00') }).line, 'Kusile, tf.');
});

test('each visit moves to the next language and wraps round', () => {
  const data = new Map();
  const store = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  const seen = [];
  for (let i = 0; i < 12; i += 1) seen.push(greeting({ turn: nextTurn(store) }).language);
  assert.equal(new Set(seen.slice(0, 11)).size, 11);
  assert.equal(seen[11], seen[0]);
  assert.equal(greeting({ turn: -1 }).language, 'English');
});
