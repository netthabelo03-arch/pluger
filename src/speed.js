// Keeps Pluger quick.
//
//   * Screens are loaded only when opened (see SCREENS in app.js). index.html lists, for
//     every screen, the files it needs ("screen-modules", written by tools/stamp.mjs), so
//     they can all be fetched side by side instead of one after another.
//   * A tap or a hover on a link starts fetching that screen before it is asked for.
//   * Once the first screen is up and the phone is idle, the service worker saves the rest
//     of the app, so every later screen opens from the phone's own storage.
//
// Nothing here changes what a screen shows; if any of it fails the app works as before.

let graph = null;
const asked = new Set();

/** The files each screen needs, from index.html. {} when the list is missing. */
export function screenModules(doc = globalThis.document) {
  if (graph) return graph;
  try { graph = JSON.parse(doc.getElementById('screen-modules')?.textContent ?? '{}'); } catch { graph = {}; }
  return graph;
}

/** Start fetching a screen's files (once). `file` is the name in src/screens, without ".js". */
export function preloadScreen(file, doc = globalThis.document) {
  if (!doc?.head || asked.has(file)) return [];
  asked.add(file);
  const urls = screenModules(doc)[file] ?? [];
  for (const href of urls) doc.head.append(Object.assign(doc.createElement('link'), { rel: 'modulepreload', href }));
  return urls;
}

/** Calls `onIntent(hash)` when someone presses, touches or points at a link to another screen. */
export function watchLinks(onIntent, doc = globalThis.document) {
  const seen = new Set();
  const handle = (event) => {
    const link = event.target?.closest?.('a[href^="#/"]');
    const hash = link?.getAttribute('href');
    if (!hash || seen.has(hash)) return;
    seen.add(hash);
    try { onIntent(hash); } catch { /* never in the way of the tap itself */ }
  };
  for (const type of ['pointerdown', 'touchstart', 'mouseover', 'focusin']) doc.addEventListener(type, handle, { passive: true, capture: true });
}

/** A file's full address, whichever folder the page is in. */
const absolute = (url, doc) => { try { return new URL(url, doc.baseURI).href; } catch { return url.replace(/^\.\//, ''); } };

/** Every versioned app file listed in index.html, as full addresses. */
export function appFiles(doc = globalThis.document) {
  const files = new Set();
  try {
    const map = JSON.parse(doc.querySelector('script[type="importmap"]')?.textContent ?? '{}');
    for (const url of Object.values(map.imports ?? {})) files.add(absolute(url, doc));
  } catch { /* no list: nothing to save */ }
  for (const link of doc.querySelectorAll('link[rel="stylesheet"][href*="src/"]')) files.add(absolute(link.getAttribute('href'), doc));
  return [...files];
}

/**
 * When the phone is idle, ask the service worker to save the whole app for later screens.
 * Skipped in low-data mode and when the phone asks websites to save data.
 */
export function saveForLater({ lowData = false, win = globalThis.window } = {}) {
  const nav = win?.navigator;
  if (!nav?.serviceWorker || lowData || nav.connection?.saveData) return false;
  const send = () => nav.serviceWorker.ready
    .then((reg) => reg.active?.postMessage({ type: 'save-app', files: appFiles(win.document) }))
    .catch(() => {});
  if (win.requestIdleCallback) win.requestIdleCallback(send, { timeout: 8000 }); else win.setTimeout(send, 4000);
  return true;
}
