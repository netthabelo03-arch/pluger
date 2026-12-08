// Service worker: makes the app installable, quick on every visit after the first, and
// able to open when offline.
//
// Every app file has a versioned address (?v=<hash of its contents>, written by
// tools/stamp.mjs). A file at such an address never changes, so:
//   * versioned files are answered straight from the phone's saved copy (no network at all);
//   * opening the app answers with the saved page at once and fetches the fresh one behind it
//     (the page then checks for a newer version itself and reloads once, see src/update.js);
//     when the page asks for itself to check for a newer version, that is fetched fresh;
//   * icons, the manifest, the Supabase library and the fonts are answered from the saved
//     copy at once and refreshed in the background.
// The page can also ask for the whole app to be saved ("save-app"), so screens that have
// never been opened are already on the phone.

const CACHE = 'pluger-shell-v2';
// sw 4: the page opens from the saved copy at once; a fresh page is always fetched past the host's saved copies.
const PAGE_WAIT_MS = 3000;
const OUTSIDE = ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name !== CACHE).map((name) => caches.delete(name))))
      .then(dropOldPages)
      .then(() => self.clients.claim()),
  );
});

/**
 * Earlier versions kept a copy of the page for every address it was asked by ("?…"), and could
 * then answer with the oldest one. Only the copy under the page's plain address is kept.
 */
async function dropOldPages() {
  const cache = await caches.open(CACHE);
  for (const request of await cache.keys()) {
    const url = new URL(request.url);
    const isPage = url.pathname.endsWith('/') || url.pathname.endsWith('/index.html');
    if (url.origin === self.location.origin && isPage && url.search) await cache.delete(request);
  }
}

/** Save a good answer. For a versioned file, drop the older versions of the same file. */
async function keep(request, response) {
  if (!response || !(response.ok || response.type === 'opaque')) return;
  const cache = await caches.open(CACHE);
  await cache.put(request, response);
  const url = new URL(request.url);
  if (!url.searchParams.has('v')) return;
  for (const old of await cache.keys()) {
    const oldUrl = new URL(old.url);
    if (oldUrl.origin === url.origin && oldUrl.pathname === url.pathname && oldUrl.search !== url.search) await cache.delete(old);
  }
}

/** A versioned file: the saved copy if there is one, otherwise the network (then saved). */
async function savedFirst(request) {
  const saved = await caches.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  keep(request, response.clone()).catch(() => {});
  return response;
}

/** The saved copy at once, refreshed in the background; the network when nothing is saved. */
async function savedThenRefresh(request, event) {
  const saved = await caches.match(request);
  const fresh = fetch(request).then((response) => { keep(request, response.clone()).catch(() => {}); return response; });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

/** The page's own address, without anything after "?": every copy of the page is kept under it. */
const pageKey = (request) => { const url = new URL(request.url); return url.origin + url.pathname; };

/**
 * The page as the server has it right now. The address carries the time, so the host's own
 * saved copy cannot answer with an older page; the answer is kept under the page's address.
 */
function fetchPage(request) {
  const key = pageKey(request);
  return fetch(`${key}?sw=${Date.now()}`, { cache: 'no-store', credentials: 'same-origin' }).then(async (response) => {
    if (response.ok) {
      const cache = await caches.open(CACHE);
      await cache.put(key, response.clone());
    }
    return response;
  });
}

/** The page asked for by the app itself (to check for a newer version): fresh, or the saved copy when the network is slow or down. */
async function freshFirst(request) {
  const saved = await caches.match(pageKey(request));
  const fresh = fetchPage(request);
  if (!saved) return fresh;
  const slow = new Promise((resolve) => { setTimeout(() => resolve(null), PAGE_WAIT_MS); });
  const first = await Promise.race([fresh.catch(() => null), slow]);
  if (first && first.ok) return first;
  fresh.catch(() => {});
  return saved;
}

/** Opening the app: the saved page at once (refreshed behind), or the network when nothing is saved. */
async function savedPage(request, event) {
  const saved = await caches.match(pageKey(request));
  const fresh = fetchPage(request);
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => {}));
  return saved;
}

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin === self.location.origin) {
    if (url.searchParams.has('v')) event.respondWith(savedFirst(request));
    else if (request.mode === 'navigate') event.respondWith(savedPage(request, event).catch(() => caches.match(pageKey(request)).then((saved) => saved ?? Response.error())));
    else if (url.pathname.endsWith('/') || url.pathname.endsWith('/index.html')) event.respondWith(freshFirst(request).catch(() => caches.match(pageKey(request)).then((saved) => saved ?? Response.error())));
    else event.respondWith(savedThenRefresh(request, event).catch(() => Response.error()));
    return;
  }
  // The Supabase library and the fonts. Everything else outside Pluger (the database, photos, maps) is left alone.
  if (OUTSIDE.includes(url.origin)) event.respondWith(savedThenRefresh(request, event).catch(() => Response.error()));
});

// The page asks for the rest of the app to be saved once the first screen is showing.
self.addEventListener('message', (event) => {
  if (event.data?.type !== 'save-app' || !Array.isArray(event.data.files)) return;
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    for (const file of event.data.files.slice(0, 400)) {
      const url = new URL(file, self.registration.scope);
      if (url.origin !== self.location.origin || !url.searchParams.has('v')) continue;
      if (await cache.match(url.href)) continue;
      try { await keep(new Request(url.href), await fetch(url.href)); } catch { /* try again on the next visit */ }
    }
  })());
});

// ---------------------------------------------------------------- Notifications
// Pluger's server sends { title, body, url, tag, urgent }. Tapping opens the
// address in Pluger (or focuses Pluger if it is already open).

/**
 * Run safe's screens live in the Pluger Run app (run/), the rest in the shop. The worker's
 * own scope is the shop, so without this every notification opened the shop — a runner who
 * tapped a crew message or an SOS landed in the shop instead of in the run.
 */
const RUN_LINK = /^#\/(run|live|circle)\b/;
function targetFor(link) {
  const where = link || './';
  const base = RUN_LINK.test(where) ? new URL('run/', self.registration.scope).href : self.registration.scope;
  return new URL(where, base).href;
}

self.addEventListener('push', (event) => {
  let data = {};
  try { data = event.data ? event.data.json() : {}; } catch { data = { body: event.data?.text() ?? '' }; }
  const title = data.title || 'Pluger';
  const options = {
    body: data.body || '',
    icon: RUN_LINK.test(data.url || '') ? 'icons/run-192.png' : 'icons/shop-192.png',
    badge: 'icons/icon.svg',
    tag: data.tag || undefined,
    renotify: Boolean(data.tag),
    requireInteraction: Boolean(data.urgent),
    vibrate: data.urgent ? [400, 150, 400, 150, 400] : [120],
    data: { url: data.url || './' },
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const target = targetFor(event.notification.data?.url);
  const app = target.split('#')[0];
  event.waitUntil((async () => {
    const open = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    // The window of the right app first; any Pluger window rather than none.
    const best = open.find((client) => client.url.split('#')[0] === app) ?? open.find((client) => client.url.startsWith(self.registration.scope));
    if (best && 'focus' in best) {
      await best.focus();
      if ('navigate' in best) await best.navigate(target).catch(() => {});
      return;
    }
    await self.clients.openWindow(target);
  })());
});
