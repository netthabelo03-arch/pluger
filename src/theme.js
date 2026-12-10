// Light or dark. Pluger follows the phone: when the phone goes dark in the evening, so does
// Pluger. The button flips it for now, and that flip holds until the phone itself next
// changes; then Pluger follows the phone again.
// index.html applies the same rule before the page paints, so it never flashes.

export const THEME_KEY = 'pluger.theme';
export const THEMES = ['light', 'dark'];
const DARK_QUERY = '(prefers-color-scheme: dark)';

/** What the phone itself is set to. */
export function systemTheme(win = globalThis) {
  try { return win.matchMedia?.(DARK_QUERY)?.matches ? 'dark' : 'light'; } catch { return 'light'; }
}

/**
 * The person's own flip, if it still stands. It is kept as "choice@phone": what they chose,
 * and what the phone was set to when they chose it. Once the phone has changed since, the
 * flip is over. A bare "light" or "dark" is from before Pluger followed the phone, and no
 * longer counts: everyone starts out following their phone.
 */
export function chosenTheme(storage = globalThis.localStorage, win = globalThis) {
  try {
    const [choice, phone] = String(storage?.getItem(THEME_KEY) ?? '').split('@');
    return THEMES.includes(choice) && phone === systemTheme(win) ? choice : null;
  } catch { return null; }
}

/** The theme to show: the person's flip while it stands, otherwise the phone's. */
export function savedTheme(storage = globalThis.localStorage, win = globalThis) {
  return chosenTheme(storage, win) ?? systemTheme(win);
}

export function applyTheme(theme, doc = globalThis.document) {
  const t = theme === 'dark' ? 'dark' : 'light';
  doc.documentElement.dataset.theme = t;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#000000' : '#FFFFFF');
  // The light/dark button listens for this, so it shows the right way to flip.
  try { doc.dispatchEvent?.(new Event('pluger:theme')); } catch { /* nothing is listening */ }
  return t;
}

/** Flip it for now, and remember against what the phone is set to. Returns the new theme. */
export function toggleTheme(storage = globalThis.localStorage, doc = globalThis.document, win = globalThis) {
  const next = (doc.documentElement.dataset.theme === 'dark') ? 'light' : 'dark';
  const phone = systemTheme(win);
  try {
    // Flipping back to what the phone is set to is simply following the phone again.
    if (next === phone) storage?.removeItem(THEME_KEY);
    else storage?.setItem(THEME_KEY, `${next}@${phone}`);
  } catch { /* private mode: still switch for now */ }
  return applyTheme(next, doc);
}

/**
 * Follow the phone from now on: when it changes, at sunset or by hand, Pluger changes with
 * it there and then, and any flip is over. Returns a function that stops following.
 */
export function followSystem(win = globalThis, doc = globalThis.document, storage = globalThis.localStorage) {
  applyTheme(savedTheme(storage, win), doc);
  let query = null;
  try { query = win.matchMedia?.(DARK_QUERY) ?? null; } catch { query = null; }
  if (!query) return () => {};
  const onChange = () => {
    try { storage?.removeItem(THEME_KEY); } catch { /* fine */ }
    applyTheme(systemTheme(win), doc);
  };
  if (typeof query.addEventListener === 'function') query.addEventListener('change', onChange);
  else if (typeof query.addListener === 'function') query.addListener(onChange); // older Safari
  return () => {
    if (typeof query.removeEventListener === 'function') query.removeEventListener('change', onChange);
    else if (typeof query.removeListener === 'function') query.removeListener(onChange);
  };
}
