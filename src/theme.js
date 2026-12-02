// Light (default) or dark, chosen in the bottom bar and kept on this phone.
// index.html applies the saved choice before the page paints, so it never flashes.

export const THEME_KEY = 'pluger.theme';
export const THEMES = ['light', 'dark'];

export function savedTheme(storage = globalThis.localStorage) {
  try { return storage?.getItem(THEME_KEY) === 'dark' ? 'dark' : 'light'; } catch { return 'light'; }
}

export function applyTheme(theme, doc = globalThis.document) {
  const t = theme === 'dark' ? 'dark' : 'light';
  doc.documentElement.dataset.theme = t;
  doc.querySelector('meta[name="theme-color"]')?.setAttribute('content', t === 'dark' ? '#000000' : '#FFFFFF');
  return t;
}

/** Switch and remember. Returns the new theme. */
export function toggleTheme(storage = globalThis.localStorage, doc = globalThis.document) {
  const next = (doc.documentElement.dataset.theme === 'dark') ? 'light' : 'dark';
  try { storage?.setItem(THEME_KEY, next); } catch { /* private mode: still switch for now */ }
  return applyTheme(next, doc);
}
