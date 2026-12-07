// Speed guards. These fail when a change would make the first visit heavier or undo the
// things that keep Pluger quick, so slowness is caught before it reaches a phone.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { neededBy } from '../tools/stamp.mjs';
import { SCREENS_FOR_TEST } from './speed-screens.js';
import { screenModules, preloadScreen, appFiles, watchLinks, saveForLater } from '../src/speed.js';
import { PROTECTED_SCREENS, parseRoute } from '../src/router.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const kb = (paths) => Math.round(paths.reduce((sum, p) => sum + statSync(p).size, 0) / 1024);

// The budget for the first visit (the app itself plus Home). Raise it only on purpose.
const FIRST_VISIT_FILES = 42;
const FIRST_VISIT_KB = 400;
const ONE_SCREEN_KB = 400;

test('the first visit loads only the app and Home, within the budget', () => {
  const core = neededBy(ROOT, 'src/app.js');
  const first = [...new Set([...core, ...neededBy(ROOT, 'src/screens/home.js')])];
  assert.ok(first.length <= FIRST_VISIT_FILES, `first visit needs ${first.length} files (budget ${FIRST_VISIT_FILES})`);
  assert.ok(kb(first) <= FIRST_VISIT_KB, `first visit is ${kb(first)} KB before compression (budget ${FIRST_VISIT_KB})`);
  for (const heavy of ['admin', 'admin-finance', 'activity', 'salon-owner', 'studio', 'checkout', 'sell']) {
    assert.ok(!first.some((p) => p.endsWith(`/screens/${heavy}.js`)), `${heavy} must not load on the first visit`);
  }
});

test('the app itself imports no screen: every screen is loaded when it is opened', () => {
  const app = read('src/app.js');
  assert.doesNotMatch(app, /^import .* from '\.\/screens\//m);
  assert.match(app, /import\(`\.\/screens\/\$\{file\}\.js`\)/);
  const core = neededBy(ROOT, 'src/app.js');
  assert.ok(!core.some((p) => p.includes('/screens/')), 'nothing the app starts with pulls in a screen');
  assert.ok(core.length <= 35, `the app starts with ${core.length} files (budget 35)`);
  assert.ok(kb(core) <= 230, `the app starts with ${kb(core)} KB (budget 230)`);
  assert.ok(!core.some((p) => p.endsWith('/legal/content.js')), 'the full legal text is not needed to start');
});

test('every screen has a file and a draw function, and no screen is over the size budget', async () => {
  for (const [name, [file, fn]] of Object.entries(SCREENS_FOR_TEST)) {
    const path = `src/screens/${file}.js`;
    assert.match(read(path), new RegExp(`export (async function|function|const) ${fn}\\b`), `${name}: ${fn} in ${path}`);
    const extra = neededBy(ROOT, path).filter((p) => !neededBy(ROOT, 'src/app.js').includes(p));
    assert.ok(kb(extra) <= ONE_SCREEN_KB, `${name} needs ${kb(extra)} KB more (budget ${ONE_SCREEN_KB})`);
  }
  for (const screen of PROTECTED_SCREENS) assert.ok(SCREENS_FOR_TEST[screen], `${screen} has a screen`);
  assert.ok(SCREENS_FOR_TEST[parseRoute('#/').screen]);
});

test('index.html fetches the first files side by side and lists every screen’s files', () => {
  const html = read('index.html');
  const preloads = [...html.matchAll(/<link rel="modulepreload" href="([^"]+)">/g)].map((m) => m[1]);
  assert.ok(preloads.some((u) => u.startsWith('src/app.js?v=')));
  assert.ok(preloads.some((u) => u.startsWith('src/screens/home.js?v=')));
  assert.ok(preloads.every((u) => /^src\/[\w./-]+\.js\?v=[0-9a-f]{10}$/.test(u)), 'versioned addresses, so the saved copies are used');
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(html)[1]).imports;
  for (const u of preloads) assert.equal(map[`./${u.split('?')[0]}`], `./${u}`, 'the same address the app will ask for');
  const screens = JSON.parse(/<script type="application\/json" id="screen-modules">([\s\S]*?)<\/script>/.exec(html)[1]);
  for (const [file] of Object.values(SCREENS_FOR_TEST)) assert.ok(Array.isArray(screens[file]) && screens[file].length > 0, `${file} is listed`);
  for (const host of ['supabase.co', 'cdn.jsdelivr.net', 'fonts.gstatic.com']) assert.match(html, new RegExp(`<link rel="preconnect" href="https://[^"]*${host.replace('.', '\\.')}"`));
});

test('the service worker answers versioned files from the phone and never waits long for the page', () => {
  const sw = read('sw.js');
  assert.match(sw, /if \(url\.searchParams\.has\('v'\)\) event\.respondWith\(savedFirst\(request\)\)/);
  assert.match(sw, /const PAGE_WAIT_MS = 3000;/);
  assert.match(sw, /fetch\(`\$\{key\}\?sw=\$\{Date\.now\(\)\}`, \{ cache: 'no-store'/, 'the page itself is always checked, so updates still arrive');
  assert.match(sw, /event\.data\?\.type !== 'save-app'/);
  assert.doesNotMatch(sw, /supabase\.co/, 'the database and photos are never answered from a saved copy');
  assert.match(sw, /if \(request\.method !== 'GET'\) return;/);
});

test('speed helpers: a screen’s files are asked for once, links are watched, the app is saved when idle', () => {
  const made = [];
  const doc = {
    head: { append: (link) => made.push(link.href) },
    createElement: () => ({}),
    getElementById: () => ({ textContent: '{"shop":["src/a.js?v=1","src/b.js?v=2"]}' }),
    querySelector: () => ({ textContent: '{"imports":{"../src/a.js":"../src/a.js?v=1"}}' }),
    baseURI: 'https://x.co/pluger/run/',
    querySelectorAll: () => [{ getAttribute: () => '../src/app.css?v=3' }],
    listeners: {}, addEventListener(type, fn) { this.listeners[type] = fn; },
  };
  assert.deepEqual(screenModules(doc).shop, ['src/a.js?v=1', 'src/b.js?v=2']);
  assert.deepEqual(preloadScreen('shop', doc), ['src/a.js?v=1', 'src/b.js?v=2']);
  assert.deepEqual(preloadScreen('shop', doc), [], 'only once');
  assert.deepEqual(made, ['src/a.js?v=1', 'src/b.js?v=2']);
  assert.deepEqual(appFiles(doc), ['https://x.co/pluger/src/a.js?v=1', 'https://x.co/pluger/src/app.css?v=3'], 'full addresses, right from the Run app’s folder too');
  const hits = [];
  watchLinks((hash) => hits.push(hash), doc);
  const link = { getAttribute: () => '#/shop/1' };
  doc.listeners.pointerdown({ target: { closest: () => link } });
  doc.listeners.mouseover({ target: { closest: () => link } });
  doc.listeners.pointerdown({ target: { closest: () => null } });
  assert.deepEqual(hits, ['#/shop/1']);
  const sent = [];
  const win = (extra = {}) => ({ document: doc, setTimeout: (fn) => fn(), navigator: { serviceWorker: { ready: Promise.resolve({ active: { postMessage: (m) => sent.push(m) } }) }, ...extra } });
  assert.equal(saveForLater({ lowData: true, win: win() }), false, 'not in low-data mode');
  assert.equal(saveForLater({ win: win({ connection: { saveData: true } }) }), false, 'not when the phone is saving data');
  assert.equal(saveForLater({ win: win() }), true);
});

test('quick: what was seen last is kept, shown first, then replaced by the fresh answer', async () => {
  const { recall, remember, forget, quickly } = await import('../src/quick.js');
  const store = new Map();
  const storage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) };
  const now = 1_000_000;
  assert.equal(recall('x', { storage, now }), null);
  const seen = [];
  await quickly('x', async () => ['fresh'], (data, fresh) => seen.push([data, fresh]), { storage, now });
  assert.deepEqual(seen, [[['fresh'], true]], 'first visit: only the fresh answer');
  seen.length = 0;
  await quickly('x', async () => ['newer'], (data, fresh) => seen.push([data, fresh]), { storage, now });
  assert.deepEqual(seen, [[['fresh'], false], [['newer'], true]], 'next visit: kept first, then fresh');
  seen.length = 0;
  await quickly('x', async () => { throw new Error('offline'); }, (data, fresh) => seen.push([data, fresh]), { storage, now });
  assert.deepEqual(seen, [[['newer'], false]], 'offline: the kept copy stays');
  seen.length = 0;
  await quickly('y', async () => { throw new Error('offline'); }, (data, fresh) => seen.push([data, fresh]), { storage, now });
  assert.deepEqual(seen, [[null, true]], 'offline with nothing kept: the screen is told');
  assert.equal(recall('x', { storage, now: now + 8 * 24 * 3600 * 1000 }), null, 'too old is not used');
  forget('x', { storage });
  assert.equal(recall('x', { storage, now }), null);
  remember('z', { a: 1 }, { storage: { setItem() { throw new Error('full'); } }, now });
});

test('the service worker opens the saved page at once and still checks fresh for updates', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /request\.mode === 'navigate'\) event\.respondWith\(savedPage\(/);
  assert.match(sw, /endsWith\('\/index\.html'\)\) event\.respondWith\(freshFirst\(/);
});

test('update: reloads once for a newer version right after opening, never twice', async () => {
  const { reloadOnce } = await import('../src/update.js');
  const kept = new Map(); let reloads = 0;
  const win = { sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, location: { hash: '#/', reload: () => { reloads += 1; } }, document: { querySelector: () => null } };
  assert.equal(reloadOnce('v2', win), true);
  assert.equal(reloadOnce('v2', win), false);
  assert.equal(reloads, 1);
  assert.equal(reloadOnce('v3', { ...win, location: { hash: '#/run/live', reload: () => { reloads += 1; } } }), false, 'not during a live run');
  assert.equal(reloadOnce('v4', { ...win, document: { querySelector: () => ({}) } }), false, 'not while typing');
  assert.equal(reloads, 1);
});

test('update: the fresh page is asked for past every saved copy, and a failed screen moves to a newer version', async () => {
  const { freshPage, reloadIfNewer } = await import('../src/update.js');
  const asked = [];
  const text = await freshPage({ fetch: async (url, options) => { asked.push([url, options.cache]); return { ok: true, text: async () => 'page' }; } });
  assert.equal(text, 'page');
  assert.match(asked[0][0], /^\.\/\?fresh=\d+$/, 'the address carries the time');
  assert.equal(asked[0][1], 'no-store');

  const page = (v) => `<html><script type="importmap">{"imports":{"a":"a.js?v=${v}"}}</script></html>`;
  const kept = new Map(); let reloads = 0;
  const win = { sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) }, location: { hash: '#/salons', reload: () => { reloads += 1; } }, document: { querySelector: () => ({}) } };
  const doc = { documentElement: { outerHTML: page(1) } };
  assert.equal(await reloadIfNewer({ win, doc, fetchPage: async () => page(1) }), false, 'the same version: show the error');
  assert.equal(await reloadIfNewer({ win, doc, fetchPage: async () => page(2) }), true, 'a newer version: move to it, even with a box in focus');
  assert.equal(await reloadIfNewer({ win, doc, fetchPage: async () => page(2) }), false, 'never twice for the same version');
  assert.equal(await reloadIfNewer({ win, doc, fetchPage: async () => { throw new Error('offline'); } }), false);
  assert.equal(reloads, 1);

  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  assert.match(sw, /fetch\(`\$\{key\}\?sw=\$\{Date\.now\(\)\}`, \{ cache: 'no-store'/, 'the service worker also asks past saved copies');
  assert.match(sw, /cache\.put\(key, response\.clone\(\)\)/, 'and keeps the page under its own address');
  assert.match(sw, /\.then\(dropOldPages\)/, 'extra copies of the page from earlier versions are removed');
  assert.doesNotMatch(sw, /ignoreSearch/, 'the page is never looked up by a loose match');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(await reloadIfNewer\(\)\) return;/);
});
