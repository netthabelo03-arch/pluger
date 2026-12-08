// Gives every app file a versioned address in index.html, so a phone always
// loads one matching set of files after an update (defect D-012).
//
// Each file's address gets ?v=<first 10 characters of its SHA-256>. A file
// that did not change keeps its address and stays cached; a changed file gets
// a new address, which no cache has seen.
//
// Run before every deploy:   node tools/stamp.mjs
// The tests fail if index.html is out of date.

import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));

function walk(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

export function fileVersion(text) {
  return createHash('sha256').update(text).digest('hex').slice(0, 10);
}

/** The app files a file needs before it can run: everything it imports, and what those import. Dynamic import() is left out. */
export function neededBy(root, entry) {
  const seen = new Set();
  const visit = (path) => {
    if (seen.has(path)) return;
    seen.add(path);
    const text = readFileSync(path, 'utf8');
    for (const m of text.matchAll(/(?:^|\n)\s*(?:import|export)\b[^'"`;]*?from\s*['"](\.[^'"]+)['"]|(?:^|\n)\s*import\s*['"](\.[^'"]+)['"]/g)) {
      visit(join(path, '..', m[1] ?? m[2]));
    }
  };
  visit(join(root, entry));
  return [...seen].sort();
}

/** The block that goes between the version markers in index.html. */
export function versionBlock(root = ROOT) {
  const files = walk(join(root, 'src')).filter((p) => /\.(js|css)$/.test(p)).sort();
  const address = (path) => `./${relative(root, path).split(sep).join('/')}`;
  const version = (path) => fileVersion(readFileSync(path));
  const imports = {};
  for (const path of files.filter((p) => p.endsWith('.js'))) imports[address(path)] = `${address(path)}?v=${version(path)}`;
  const css = ['src/theme/tokens.css', 'src/app.css']
    .map((name) => `  <link rel="stylesheet" href="${name}?v=${version(join(root, name))}">`);
  const map = JSON.stringify({ imports }, null, 2).split('\n').map((line) => `  ${line}`).join('\n');
  // Speed: the files the app and Home need are fetched side by side straight away, and each
  // other screen's files are listed so the app can fetch them together when that screen opens.
  const served = (path) => `${address(path).slice(2)}?v=${version(path)}`;
  const core = neededBy(root, 'src/app.js');
  const first = [...new Set([...core, ...neededBy(root, 'src/screens/home.js')])].sort();
  const preload = first.map((path) => `  <link rel="modulepreload" href="${served(path)}">`);
  const screens = {};
  for (const path of files.filter((p) => /[\\/]screens[\\/][^\\/]+\.js$/.test(p))) {
    const name = relative(join(root, 'src', 'screens'), path).replace(/\.js$/, '');
    screens[name] = neededBy(root, relative(root, path)).filter((p) => !core.includes(p)).map(served);
  }
  return [
    ...css,
    '  <script type="importmap">',
    map,
    '  </script>',
    ...preload,
    `  <script type="application/json" id="screen-modules">${JSON.stringify(screens)}</script>`,
  ].join('\n');
}

const START = '<!-- version:start (written by tools/stamp.mjs) -->';
const END = '<!-- version:end -->';

export function stampedIndex(html, block) {
  const from = html.indexOf(START);
  const to = html.indexOf(END);
  if (from < 0 || to < from) throw new Error('index.html has no version markers');
  return `${html.slice(0, from + START.length)}\n${block}\n  ${html.slice(to)}`;
}

// Content Security Policy: only Pluger's own files, Supabase, the Supabase
// library, Google Fonts, PayFast (form posts) and the OpenStreetMap frame may
// load. Inline scripts are allowed by their SHA-256, worked out here, so the
// policy stays right after every change.
export function inlineScriptHashes(html) {
  const found = [...html.matchAll(/<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  return found.map((text) => `'sha256-${createHash('sha256').update(text).digest('base64')}'`);
}

export function cspContent(html) {
  return [
    "default-src 'self'",
    `script-src 'self' https://cdn.jsdelivr.net ${inlineScriptHashes(html).join(' ')}`,
    "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: blob: https://*.supabase.co https://tile.openstreetmap.org",
    // blob: is how Pluger Run plays its silent loop, so a run can show its controls on
    // the phone's own lock screen; data: is the fallback for a phone without blobs.
    "media-src 'self' blob: data: https://*.supabase.co",
    "connect-src 'self' https://*.supabase.co wss://*.supabase.co https://cdn.jsdelivr.net",
    'frame-src https://www.openstreetmap.org',
    "form-action 'self' https://www.payfast.co.za https://sandbox.payfast.co.za",
    "base-uri 'self'",
    "object-src 'none'",
  ].join('; ');
}

const CSP = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;

/** index.html with the versions and the security policy brought up to date. */
export function stampIndex(html, block = versionBlock()) {
  const stamped = stampedIndex(html, block);
  if (!CSP.test(stamped)) throw new Error('index.html has no Content-Security-Policy meta tag');
  return stamped.replace(CSP, `<meta http-equiv="Content-Security-Policy" content="${cspContent(stamped)}">`);
}

/**
 * The Run app's page (run/index.html): the same app, started in "run" mode from its own
 * folder so it installs as its own app with its own name and icon. Every address points
 * one folder up, and the security policy is worked out again for this page.
 */
export function runPage(indexHtml) {
  const swap = (text, pairs) => pairs.reduce((t, [from, to]) => t.split(from).join(to), text);
  const page = swap(indexHtml, [
    ['<html lang="en">', '<html lang="en" data-app="run">'],
    ['"./src/', '"../src/'], ['"src/', '"../src/'], ["import './src/app.js'", "import '../src/app.js'"],
    ['href="icons/icon.svg"', 'href="../icons/run.svg"'],
    ['  <link rel="apple-touch-icon" href="icons/shop-180.png">\n', ''],
    ['<title>Pluger</title>', '<title>Pluger Run</title>'],
    ['content="Pluger: shop South African brands and makers, vote on new designs, and run safe."', 'content="Pluger Run: record your runs, share your live location, SOS, crews and safe routes."'],
    ['<link rel="manifest" href="manifest.webmanifest">', [
      '<link rel="manifest" href="manifest.webmanifest">',
      '  <link rel="apple-touch-icon" href="../icons/run-180.png">',
      '  <meta name="apple-mobile-web-app-capable" content="yes">',
      '  <meta name="mobile-web-app-capable" content="yes">',
      '  <meta name="apple-mobile-web-app-title" content="Pluger Run">',
      '  <meta name="apple-mobile-web-app-status-bar-style" content="default">',
    ].join('\n')],
    ['<noscript>Pluger needs JavaScript to run.</noscript>', '<noscript>Pluger Run needs JavaScript to run.</noscript>'],
  ]);
  if (!page.includes('data-app="run"') || !page.includes("import '../src/app.js'") || page.includes('"./src/')) throw new Error('run/index.html could not be made from index.html');
  return page.replace(CSP, `<meta http-equiv="Content-Security-Policy" content="${cspContent(page)}">`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const path = join(ROOT, 'index.html');
  const before = readFileSync(path, 'utf8');
  const after = stampIndex(before);
  if (after !== before) writeFileSync(path, after);
  console.log(after === before ? 'index.html already up to date' : 'index.html stamped');
  const runPath = join(ROOT, 'run', 'index.html');
  const run = runPage(after);
  let runBefore = '';
  try { runBefore = readFileSync(runPath, 'utf8'); } catch { /* first time */ }
  if (run !== runBefore) writeFileSync(runPath, run);
}
