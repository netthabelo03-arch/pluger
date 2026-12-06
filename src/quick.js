// Quick again on every visit: what a screen showed last time is kept on the phone, shown at
// once, and replaced as soon as the fresh answer arrives. Only public lists (products, salons)
// and the person's own profile are kept. Nothing here is trusted for prices at checkout:
// the bag, checkout and booking always ask the database.

const KEY = 'pluger.quick.v1.';
const MAX_AGE_MS = 7 * 24 * 3600 * 1000;

/** What was kept under this name, or null (nothing kept, too old, or storage is off). */
export function recall(name, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  try {
    const kept = JSON.parse(storage.getItem(KEY + name));
    if (!kept || typeof kept.at !== 'number' || now - kept.at > MAX_AGE_MS) return null;
    return kept.data ?? null;
  } catch { return null; }
}

/** Keep this for the next visit. Never throws (a full or private storage just keeps nothing). */
export function remember(name, data, { storage = globalThis.localStorage, now = Date.now() } = {}) {
  try { storage.setItem(KEY + name, JSON.stringify({ at: now, data })); } catch { /* fine */ }
}

/** Forget one kept thing (after the person changes it, or logs out). */
export function forget(name, { storage = globalThis.localStorage } = {}) {
  try { storage.removeItem(KEY + name); } catch { /* fine */ }
}

/**
 * Show the kept answer at once, then the fresh one.
 * draw(data, fresh): fresh is false for the kept copy. If nothing was kept and the load
 * fails, draw(null, true) is called so the screen can say so.
 */
export function quickly(name, load, draw, options) {
  const kept = recall(name, options);
  if (kept !== null) draw(kept, false);
  return Promise.resolve().then(load).then((fresh) => {
    remember(name, fresh, options);
    draw(fresh, true);
    return fresh;
  }).catch(() => { if (kept === null) draw(null, true); return kept; });
}
