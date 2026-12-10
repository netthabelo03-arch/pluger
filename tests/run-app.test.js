// Pluger Run: Run safe as an app by itself (run/index.html), for iPhone and Android.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { isRunApp, runAppRoute, RUN_APP_SCREENS, shopAddress, isInstalled, isIos } from '../src/mode.js';
import { installAdvice } from '../src/screens/run-app.js';
import { runPage, cspContent, inlineScriptHashes } from '../tools/stamp.mjs';
import { tabs, menuLinks } from '../src/shell.js';
import { parseRoute, hashFor } from '../src/router.js';

const read = (name) => readFileSync(new URL(`../${name}`, import.meta.url), 'utf8');
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';
const IPHONE_CHROME = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A546B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';

test('the page says which app it is', () => {
  assert.equal(isRunApp({ documentElement: { dataset: { app: 'run' } } }), true);
  assert.equal(isRunApp({ documentElement: { dataset: {} } }), false);
  assert.equal(isRunApp(undefined), false);
  assert.equal(shopAddress({ origin: 'https://x.co', pathname: '/pluger/run/' }), 'https://x.co/pluger/');
  assert.equal(shopAddress({ origin: 'https://x.co', pathname: '/pluger/run/index.html' }), 'https://x.co/pluger/');
});

test('in the Run app, Home is Run safe and the shop’s screens are not there', () => {
  assert.deepEqual(runAppRoute({ screen: 'home' }), { screen: 'run' });
  assert.deepEqual(runAppRoute({ screen: 'run-record' }), { screen: 'run-record' });
  assert.deepEqual(runAppRoute({ screen: 'run-activity-one', id: 'x' }), { screen: 'run-activity-one', id: 'x' });
  for (const shop of ['search', 'bag', 'checkout', 'sell', 'admin', 'orders', 'studio', 'shop', 'product']) assert.deepEqual(runAppRoute({ screen: shop }), { screen: 'run' }, shop);
  for (const kept of ['signin', 'signup', 'profile', 'terms', 'privacy', 'run-shoes', 'run-shoe', 'live']) assert.ok(RUN_APP_SCREENS.includes(kept), kept);
  assert.match(read('src/app.js'), /const route = isRunApp\(\) \? \{ \.\.\.resolved, \.\.\.runAppRoute\(resolved\) \} : resolved;/);
});

test('the shop keeps its own tabs and menu (this test runs outside the Run app)', () => {
  assert.deepEqual(tabs().map((t) => t.id), ['home', 'salons', 'bag', 'orders', 'sell']);
  assert.equal(menuLinks(null, false)[0].href, '#/profile');
  const shell = read('src/shell.js');
  assert.match(shell, /\{ id: 'home', text: 'Run', href: '#\/' \},\n\s+\{ id: 'activity', text: 'My runs', href: '#\/run\/activity' \},\n\s+\{ id: 'shoes', text: 'Shoes', href: '#\/run\/shoes' \},\n\s+\{ id: 'contacts', text: 'SOS', href: '#\/run\/contacts' \},\n\s+\{ id: 'profile', text: 'Profile', href: '#\/profile' \},/);
});

test('run/index.html is the same app one folder up, with its own name, icon and policy', () => {
  const index = read('index.html'); const run = read('run/index.html');
  assert.equal(run, runPage(index), 'run/index.html is written by tools/stamp.mjs: run it after any change');
  assert.match(run, /<html lang="en" data-app="run">/);
  assert.match(run, /<title>Pluger Run<\/title>/);
  assert.match(run, /<script type="module">import '\.\.\/src\/app\.js';<\/script>/);
  assert.doesNotMatch(run, /"\.\/src\/|"src\/|href="src\//, 'every address points one folder up');
  const map = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(run)[1]).imports;
  const shopMap = JSON.parse(/<script type="importmap">([\s\S]*?)<\/script>/.exec(index)[1]).imports;
  assert.equal(Object.keys(map).length, Object.keys(shopMap).length);
  for (const [key, value] of Object.entries(map)) { assert.ok(key.startsWith('../src/'), key); assert.equal(shopMap[key.replace('../', './')], value.replace('../', './'), 'the very same versions as the shop'); }
  assert.match(run, /<link rel="modulepreload" href="\.\.\/src\/app\.js\?v=[0-9a-f]{10}">/);
  assert.match(run, /<link rel="stylesheet" href="\.\.\/src\/app\.css\?v=[0-9a-f]{10}">/);
  const screens = JSON.parse(/<script type="application\/json" id="screen-modules">([\s\S]*?)<\/script>/.exec(run)[1]);
  assert.ok(screens.run.every((u) => u.startsWith('../src/')));
  // iPhone: a PNG icon and the tags that make it open full screen from the home screen.
  assert.match(run, /<link rel="apple-touch-icon" href="\.\.\/icons\/run-180\.png">/);
  assert.match(run, /<meta name="apple-mobile-web-app-capable" content="yes">/);
  assert.match(run, /<meta name="apple-mobile-web-app-title" content="Pluger Run">/);
  assert.match(run, /<link rel="manifest" href="manifest\.webmanifest">/);
  // The policy allows exactly this page's own inline scripts.
  assert.ok(run.includes(`content="${cspContent(run)}"`));
  assert.equal(inlineScriptHashes(run).length, inlineScriptHashes(index).length);
});

test('Android: the manifest installs Pluger Run as its own app', () => {
  const m = JSON.parse(read('run/manifest.webmanifest'));
  assert.deepEqual([m.id, m.name, m.short_name, m.start_url, m.scope, m.display], ['pluger-run', 'Pluger Run', 'Pluger Run', './', './', 'standalone']);
  assert.deepEqual(m.icons.map((i) => [i.sizes, i.type, i.purpose]), [['192x192', 'image/png', 'any'], ['512x512', 'image/png', 'any'], ['512x512', 'image/png', 'maskable']]);
  for (const icon of [...m.icons.map((i) => i.src.replace('../', '')), 'icons/run-180.png']) {
    const bytes = readFileSync(new URL(`../${icon}`, import.meta.url));
    assert.equal(bytes.subarray(1, 4).toString(), 'PNG', icon);
  }
  assert.notEqual(JSON.parse(read('manifest.webmanifest')).name, m.name, 'the shop stays its own app');
});

test('one service worker serves both apps, registered from wherever the page is', () => {
  assert.match(read('src/app.js'), /navigator\.serviceWorker\.register\(new URL\('\.\.\/sw\.js', import\.meta\.url\)\.href\)/);
  assert.match(read('sw.js'), /url\.pathname\.endsWith\('\/'\)/, 'the Run app’s page is fetched fresh, with the saved copy as the fallback');
});

test('how to install: iPhone (Safari), iPhone in another browser, Android, and nothing once installed', () => {
  const ios = installAdvice({ runApp: true, installed: false, ios: true, userAgent: IPHONE });
  assert.equal(ios.kind, 'ios');
  assert.match(ios.steps.join(' '), /three dots.*Share.*Add to Home Screen.*Edit Actions.*Open as Web App.*log in once/s);
  assert.equal(installAdvice({ runApp: true, installed: false, ios: true, userAgent: IPHONE_CHROME }).kind, 'ios-other');
  assert.equal(installAdvice({ runApp: true, installed: false, ios: false, canPrompt: true, userAgent: ANDROID }).kind, 'android');
  assert.equal(installAdvice({ runApp: true, installed: false, ios: false, canPrompt: false, userAgent: ANDROID }).kind, 'menu');
  assert.equal(installAdvice({ runApp: true, installed: true, ios: true, userAgent: IPHONE }), null);
  const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  assert.equal(installAdvice({ runApp: true, installed: false, ios: false, canPrompt: false, userAgent: LAPTOP }), null, 'no card on a laptop');
  assert.equal(installAdvice({ runApp: true, installed: false, ios: false, canPrompt: true, userAgent: LAPTOP }), null, 'no card on a laptop, even when it can install');
  assert.equal(installAdvice({ runApp: false, installed: false, ios: true, userAgent: IPHONE }), null, 'never in the shop');
  assert.equal(installAdvice({ runApp: true, installed: false, ios: true, dismissed: true, userAgent: IPHONE }), null);
  assert.equal(isIos({ userAgent: IPHONE }), true);
  assert.equal(isIos({ userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', maxTouchPoints: 5 }), true, 'an iPad');
  assert.equal(isIos({ userAgent: ANDROID }), false);
  assert.equal(isInstalled({ navigator: { standalone: true } }), true);
  assert.equal(isInstalled({ navigator: {}, matchMedia: () => ({ matches: true }) }), true);
  assert.equal(isInstalled({ navigator: {}, matchMedia: () => ({ matches: false }) }), false);
});

test('a shoe tag works on both phones: the pair is kept with the account', () => {
  const shoes = read('src/screens/shoes.js');
  assert.match(shoes, /const ok = route\.code \? await tapShoeTag\(userId, shoe\.id, route\.code\)\.catch\(\(\) => false\) : false;/);
  assert.match(shoes, /if \(isInstalled\(\)\) \{ navigate\('#\/run\/record'\); return \[\]; \}/);
  assert.match(shoes, /Open Pluger Run from your home screen and start your run/);
  assert.match(shoes, /NFC Tools/, 'iPhones are told how to write the tag');
  assert.match(read('src/screens/activity.js'), /const worn = await wornNow\(userId\);/);
});

test('a link opened before logging in is kept: shoes, a shoe tag, the weekly special and the advert', () => {
  for (const hash of ['#/run/shoes', '#/run/shoe/0f8fad5b-d9cb-469f-a165-70867728950e', '#/run/shoe/0f8fad5b-d9cb-469f-a165-70867728950e/0123456789abcdef', '#/sell/special', '#/sell/advert']) {
    assert.equal(hashFor(parseRoute(hash)), hash);
  }
});

test('the shop shows nothing of Run safe and sends its old links to the Pluger Run app', async () => {
  const { runAddress, isRunOnly, RUN_ONLY_SCREENS } = await import('../src/mode.js');
  assert.equal(runAddress({ origin: 'https://x.co', pathname: '/pluger/' }), 'https://x.co/pluger/run/');
  assert.equal(runAddress({ origin: 'https://x.co', pathname: '/pluger/index.html' }), 'https://x.co/pluger/run/');
  const { menuLinks } = await import('../src/shell.js');
  const { featureCards } = await import('../src/screens/home.js');
  assert.equal(menuLinks({}, true).some((l) => /run/i.test(l.text) || /run/.test(l.href)), false);
  assert.equal(featureCards().some((c) => /run/i.test(c.title)), false);
  for (const screen of ['run', 'run-live', 'run-contacts', 'run-activity', 'run-shoes', 'live', 'circle']) assert.ok(isRunOnly(screen), screen);
  for (const screen of ['home', 'salons', 'profile', 'signin', 'terms', 'search', 'bag']) assert.equal(isRunOnly(screen), false, screen);
  assert.ok(RUN_ONLY_SCREENS.length >= 10);
});

// ---- Back to a run that is recording (Sprint 32 fix, 8 Dec 2026).
// A tap on the phone's lock screen opens Pluger wherever the phone chooses, and on an iPhone
// that is often the shop. Nothing then led back to the run.

test('a run is in progress while its draft is fresh, and not once it is old', async () => {
  const { runInProgress, soFar, STALE_MS } = await import('../src/shell.js');
  const store = (draft) => ({ getItem: () => (draft === null ? null : JSON.stringify(draft)) });
  const now = Date.parse('2026-12-08T06:30:00+02:00');
  const going = { startedAt: '2026-12-08T06:00:00+02:00', metres: 4210, resumedAt: now - 1000, savedAt: now - 2000 };
  assert.deepEqual(runInProgress(now, store(going)), { startedAt: going.startedAt, metres: 4210, running: true, touched: now - 2000 });
  assert.equal(runInProgress(now, store({ ...going, resumedAt: null })).running, false, 'paused is still in progress');
  assert.equal(runInProgress(now, store({ ...going, savedAt: now - STALE_MS - 1 })), null, 'left overnight: not a run in progress');
  assert.equal(runInProgress(now, store({ startedAt: null, metres: 0 })), null, 'not started yet');
  assert.equal(runInProgress(now, store(null)), null);
  assert.equal(runInProgress(now, { getItem: () => 'not json' }), null);
  assert.equal(soFar(4210), '4.21 km so far');
  assert.equal(soFar(0), '0.00 km so far');
});

test('the draft records when it was last touched, so a run can be told to be going', () => {
  const screen = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  assert.match(screen, /state\.savedAt = Date\.now\(\);/);
});

test('opening either app while a run records goes to the run, and every other screen leads back', () => {
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /opening && asked\.screen === 'home' && runInProgress\(\)/);
  assert.match(app, /if \(isRunApp\(\)\) \{ navigate\('#\/run\/record'\); return; \}/);
  // The shop hands the runner over to Pluger Run, unless they chose the shop themselves.
  assert.match(app, /if \(!wantsShop\(\)\) \{ window\.location\.replace\(`\$\{runAddress\(\)\}#\/run\/record`\); return; \}/);
  assert.match(app, /runningBanner\(route\.screen\)/);
  const shell = readFileSync(new URL('../src/shell.js', import.meta.url), 'utf8');
  // In the shop the way back crosses to the other app; in Pluger Run it is one screen away.
  assert.match(shell, /isRunApp\(\) \? '#\/run\/record' : `\$\{runAddress\(\)\}#\/run\/record`/);
  assert.match(shell, /if \(screen === 'run-record'\) return \[\];/);
});

test('a Run safe notification opens Pluger Run, not the shop', () => {
  const sw = readFileSync(new URL('../sw.js', import.meta.url), 'utf8');
  const from = sw.indexOf('const RUN_LINK');
  const to = sw.indexOf("self.addEventListener('push'");
  assert.ok(from > 0 && to > from);
  // eslint-disable-next-line no-new-func
  const targetFor = new Function('self', `${sw.slice(from, to)}; return targetFor;`)({ registration: { scope: 'https://x.co/pluger/' } });
  assert.equal(targetFor('#/run/live'), 'https://x.co/pluger/run/#/run/live');
  assert.equal(targetFor('#/live/abc'), 'https://x.co/pluger/run/#/live/abc');
  assert.equal(targetFor('#/circle'), 'https://x.co/pluger/run/#/circle');
  assert.equal(targetFor('#/orders'), 'https://x.co/pluger/#/orders');
  assert.equal(targetFor(), 'https://x.co/pluger/');
  // And it carries the Run app's icon, not the shop bag.
  assert.match(sw, /RUN_LINK\.test\(data\.url \|\| ''\) \? 'icons\/run-192\.png' : 'icons\/shop-192\.png'/);
});

test('notifications register the one worker, which lives at the shop’s root', () => {
  // 'sw.js' from the Run app's page asked for run/sw.js, which is not there, so turning
  // notifications on in Pluger Run failed before it began.
  const notes = readFileSync(new URL('../src/notifications.js', import.meta.url), 'utf8');
  assert.match(notes, /register\(new URL\('\.\.\/sw\.js', import\.meta\.url\)\.href\)/);
  assert.ok(!/register\('sw\.js'\)/.test(notes));
});

test('choosing "Pluger shop" from the Run app leaves the runner in the shop', async () => {
  const { wantsShop, SHOP_MARK } = await import('../src/shell.js');
  // The Run app's own "Pluger shop" link carries the mark, so the choice is not undone.
  const shell = readFileSync(new URL('../src/shell.js', import.meta.url), 'utf8');
  assert.match(shell, /href: `\$\{shopAddress\(\)\}\?\$\{SHOP_MARK\}=1`, text: 'Pluger shop'/);

  const kept = new Map();
  const win = (href) => ({
    location: { href },
    history: { state: null, replaceState(state, title, url) { this.state = state; win.last = url; } },
    sessionStorage: { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v) },
  });
  const marked = win(`https://x.co/pluger/?${SHOP_MARK}=1`);
  assert.equal(wantsShop(marked), true, 'the mark says they chose the shop');
  assert.equal(kept.get('pluger.shopping'), '1', 'remembered for the rest of this tab');
  assert.equal(wantsShop(win('https://x.co/pluger/')), true, 'and still honoured without the mark');
  kept.clear();
  assert.equal(wantsShop(win('https://x.co/pluger/')), false, 'a fresh open is not a choice to shop');
  assert.equal(wantsShop({}), false, 'no storage at all is not a choice either');
});

test('the handover runs before anything else on the page, in both apps', () => {
  // Waiting for the app to boot, for a session and for files to load was too late: the
  // phone had already shown the shop. This is the first script on the page.
  for (const page of ['../index.html', '../run/index.html']) {
    const html = readFileSync(new URL(page, import.meta.url), 'utf8');
    const boot = html.indexOf('pluger.run.draft');
    const theme = html.indexOf('pluger.theme');
    const module = html.indexOf("import './src/app.js'") >= 0 ? html.indexOf("import './src/app.js'") : html.indexOf("import '../src/app.js'");
    assert.ok(boot > 0, `${page}: the handover is on the page`);
    assert.ok(boot < theme, `${page}: before anything else`);
    assert.ok(boot < module, `${page}: long before the app loads`);
    assert.ok(html.includes("if (hash && hash !== '#' && hash !== '#/') return;"), `${page}: only a bare open`);
    assert.ok(html.includes("window.location.search.indexOf('shop=1')"), `${page}: the shop was chosen`);
    assert.ok(html.includes("window.sessionStorage.getItem('pluger.shopping')"), `${page}: and stays chosen`);
    assert.ok(html.includes("2 * 60 * 60 * 1000"), `${page}: an abandoned run is not one in progress`);
  }
  // Pluger Run goes to its own screen; the shop hands over to Pluger Run.
  const run = readFileSync(new URL('../run/index.html', import.meta.url), 'utf8');
  assert.match(run, /dataset\.app === 'run'. \{ window\.history\.replaceState\(null, '', '#\/run\/record'\)/);
  const shop = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(shop, /window\.location\.replace\(window\.location\.pathname\.replace\(\/\(index\\\.html\)\?\$\/, ''\) \+ 'run\/#\/run\/record'\)/);
});

test('an iPhone in Safari is told its saved data can be cleared, and only there', async () => {
  const { safariMayClear } = await import('../src/mode.js');
  const { IPHONE_WHY } = await import('../src/screens/run-app.js');
  const LAPTOP = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
  const tab = (userAgent, { standalone = false, installed = false, maxTouchPoints = 5 } = {}) => ({ navigator: { userAgent, standalone, maxTouchPoints }, matchMedia: () => ({ matches: installed }) });
  // In a Safari tab on an iPhone: at risk. From the Home Screen: not.
  assert.equal(safariMayClear(tab(IPHONE)), true);
  assert.equal(safariMayClear(tab(IPHONE, { standalone: true })), false);
  assert.equal(safariMayClear(tab(IPHONE, { installed: true })), false);
  // Chrome on an iPhone is the same engine and the same rule.
  assert.equal(safariMayClear(tab(IPHONE_CHROME)), true);
  // Android and laptops are not told: the rule is Apple's.
  assert.equal(safariMayClear(tab(ANDROID)), false);
  assert.equal(safariMayClear(tab(LAPTOP, { maxTouchPoints: 0 })), false);

  // The install card says why on an iPhone, in one line, and nowhere else.
  assert.equal(installAdvice({ runApp: true, installed: false, ios: true, userAgent: IPHONE }).why, IPHONE_WHY);
  assert.equal(installAdvice({ runApp: true, installed: false, ios: true, userAgent: IPHONE_CHROME }).why, IPHONE_WHY);
  assert.equal(installAdvice({ runApp: true, installed: false, ios: false, canPrompt: true, userAgent: ANDROID }).why, undefined);
  assert.match(IPHONE_WHY, /7 days/);
  assert.ok(IPHONE_WHY.length < 160, 'one line, not a lecture');

  // A run that could not save is what would be lost, so the warning rides on that message too.
  const recorder = readFileSync(new URL('../src/screens/activity.js', import.meta.url), 'utf8');
  assert.match(recorder, /safariMayClear\(\) \? ' In Safari, iPhone can clear it after 7 days: add Pluger Run to your Home Screen to keep it\.' : ''/);
  // The phone is asked to keep the data, on iPhone only (Firefox elsewhere would ask the person).
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(isIos\(\)\) globalThis\.navigator\?\.storage\?\.persist\?\.\(\)/);
});

