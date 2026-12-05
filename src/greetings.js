// The greeting on Home, in South Africa's official written languages. It changes with the
// time of day (South African time) and moves to the next language each time Home opens,
// so every language gets its turn.
//
// Every line greets for the time of day. A language with set phrases for it (English,
// Afrikaans, Tshivenḓa, Xitsonga, siSwati, isiNdebele) uses them. In isiZulu, isiXhosa,
// Sesotho, Setswana and Sepedi one greeting serves the whole day, so the line is that
// greeting joined to the word for the time of day ("Sawubona ekuseni").
// These words should be checked by a speaker of each language before launch: they are all
// in this one list so they are easy to correct.

export const LANGUAGES = [
  { id: 've', name: 'Tshivenḓa', hello: null, greet: { morning: 'Ndi matsheloni', afternoon: 'Ndi masiari', evening: 'Ndi madekwana' }, time: { morning: 'matsheloni', afternoon: 'masiari', evening: 'madekwana' } },
  { id: 'zu', name: 'isiZulu', hello: 'Sawubona', time: { morning: 'ekuseni', afternoon: 'ntambama', evening: 'kusihlwa' } },
  { id: 'xh', name: 'isiXhosa', hello: 'Molo', time: { morning: 'kusasa', afternoon: 'emva kwemini', evening: 'ngokuhlwa' } },
  { id: 'af', name: 'Afrikaans', hello: 'Hallo', greet: { morning: 'Goeiemôre', afternoon: 'Goeiemiddag', evening: 'Goeienaand' }, time: { morning: 'môre', afternoon: 'middag', evening: 'aand' } },
  { id: 'nso', name: 'Sepedi', hello: 'Thobela', time: { morning: 'mesong', afternoon: 'mosegare', evening: 'mantšiboa' } },
  { id: 'tn', name: 'Setswana', hello: 'Dumela', time: { morning: 'mo mosong', afternoon: 'motshegare', evening: 'maitseboa' } },
  { id: 'st', name: 'Sesotho', hello: 'Dumela', time: { morning: 'hoseng', afternoon: 'motsheare', evening: 'mantsiboya' } },
  { id: 'ts', name: 'Xitsonga', hello: null, greet: { morning: 'Avuxeni', afternoon: 'Inhlekani', evening: 'Riperile' }, time: { morning: 'mixo', afternoon: 'nhlikanhi', evening: 'madyambu' } },
  { id: 'ss', name: 'siSwati', hello: 'Sawubona', greet: { morning: 'Kusile', afternoon: 'Sawubona emini', evening: 'Lishonile' }, time: { morning: 'ekuseni', afternoon: 'emini', evening: 'kusihlwa' } },
  { id: 'nr', name: 'isiNdebele', hello: 'Lotjhani', greet: { morning: 'Lotjhani ekuseni', afternoon: 'Litjhingile', evening: 'Kuhlwile' }, time: { morning: 'ekuseni', afternoon: 'emini', evening: 'ntambama' } },
  { id: 'en', name: 'English', hello: 'Hello', greet: { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' }, time: { morning: 'morning', afternoon: 'afternoon', evening: 'evening' } },
];

/** Home moves to the next language this often. */
export const GREETING_EVERY_MS = 3000;

const ENGLISH = { morning: 'Good morning', afternoon: 'Good afternoon', evening: 'Good evening' };

/** Morning from 05:00, afternoon from 12:00, evening and night from 18:00 (South African time, always UTC+2). */
export function partOfDay(now = new Date()) {
  const hour = new Date(new Date(now).getTime() + 2 * 3600000).getUTCHours();
  return hour >= 5 && hour < 12 ? 'morning' : hour >= 12 && hour < 18 ? 'afternoon' : 'evening';
}

/**
 * @param {{ name?: string, turn?: number, now?: Date }} options `turn` picks the language (it wraps round)
 * @returns {{ id: string, language: string, line: string, time: string, meaning: string, part: string, signed: boolean }} `signed`: the Tshivenḓa line carries the signature
 */
export function greeting({ name = '', turn = 0, now = new Date() } = {}) {
  const lang = LANGUAGES[((Math.trunc(turn) % LANGUAGES.length) + LANGUAGES.length) % LANGUAGES.length];
  const part = partOfDay(now);
  // Always a greeting for the time of day: a set phrase where the language has one, otherwise
  // the greeting joined to the word for that time of day ("Sawubona ekuseni").
  const words = lang.greet?.[part] ?? `${lang.hello} ${lang.time[part]}`;
  const who = String(name ?? '').trim();
  return {
    id: lang.id,
    language: lang.name,
    line: who ? `${words}, ${who}.` : `${words}.`,
    time: lang.time[part],
    meaning: lang.id === 'en' ? '' : ENGLISH[part],
    part,
    signed: lang.id === 've',
  };
}

/** Which language's turn it is: one further each time Home opens, kept on this device. */
export function nextTurn(store = globalThis.localStorage) {
  let turn = 0;
  try {
    turn = (Number(store.getItem('pluger.greeting.turn')) || 0) + 1;
    store.setItem('pluger.greeting.turn', String(turn % (LANGUAGES.length * 1000)));
  } catch { turn = Math.floor(Date.now() / 60000); }
  return turn - 1;
}
