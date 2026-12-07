// Picks up a new version of Pluger in a tab that was already open.
// Opening the app shows the saved page at once, which may be one version behind, and an
// open tab keeps running the code it started with. So when the person comes back to the tab, or moves to
// another screen, check whether index.html lists different file versions.
// If it does: reload on the next screen change (nothing typed is lost there),
// and show a bar with "Update now" in the meantime.

const CHECK_EVERY_MS = 2 * 60 * 1000;
const OPENING_CHECK_MS = 1500;
const RELOADED_KEY = 'pluger.update.reloaded';
// Screens where a reload would interrupt something live: only the bar shows.
const NO_AUTO_RELOAD = ['#/run/live', '#/live/'];

/** The import map in a page (the list of versioned files), or '' if none. */
export function versionOf(html) {
  const m = /<script type="importmap">([\s\S]*?)<\/script>/.exec(String(html ?? ''));
  return m ? m[1].replace(/\s+/g, '') : '';
}

/** True when the server's page lists different file versions from this tab's. */
export function isNewer(current, latest) {
  return Boolean(current && latest && current !== latest);
}

export function canAutoReload(hash) {
  return !NO_AUTO_RELOAD.some((start) => String(hash ?? '').startsWith(start));
}

export function watchForUpdates({ win = window, doc = document, fetchPage } = {}) {
  const current = versionOf(doc.documentElement.outerHTML);
  if (!current) return;
  const load = fetchPage ?? (() => freshPage(win));
  let lastCheck = 0;
  let ready = false;
  let bar = null;

  function showBar() {
    if (bar) return;
    bar = doc.createElement('p');
    bar.className = 'update-bar';
    bar.setAttribute('role', 'status');
    bar.textContent = 'A newer version of Pluger is ready. ';
    const button = doc.createElement('button');
    button.type = 'button';
    button.textContent = 'Update now';
    button.addEventListener('click', () => win.location.reload());
    bar.append(button);
    doc.body.prepend(bar);
  }

  async function check({ opening = false } = {}) {
    if (ready || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    try {
      const latest = versionOf(await load());
      if (isNewer(current, latest)) {
        ready = true;
        // The app opens from the saved page, which may be one version behind. Right after
        // opening, move to the newest once by itself (never twice for the same version).
        if (opening && reloadOnce(latest, win)) return;
        showBar();
      }
    } catch {
      // offline or the host is busy: try again later
    }
  }

  win.addEventListener('hashchange', () => {
    if (ready && canAutoReload(win.location.hash)) {
      win.location.reload();
      return;
    }
    check();
  });
  doc.addEventListener('visibilitychange', () => {
    if (doc.visibilityState === 'visible') check();
  });
  win.addEventListener('focus', () => check());
  win.setTimeout(() => check({ opening: true }), OPENING_CHECK_MS);
}

/**
 * The page as the server has it right now. The address carries the time, so no saved copy in
 * between (the host's own, or the browser's) can answer with an older page.
 */
export function freshPage(win = window) {
  return win.fetch(`./?fresh=${Date.now()}`, { cache: 'no-store' }).then((r) => (r.ok ? r.text() : ''));
}

/**
 * A screen failed to load. The usual cause right after an update: this tab is running the
 * saved page, one version behind, and asked for a file that has since changed. If the server
 * has a newer page, move to it (once). True when reloading.
 */
export async function reloadIfNewer({ win = window, doc = document, fetchPage } = {}) {
  try {
    const current = versionOf(doc.documentElement.outerHTML);
    const latest = versionOf(await (fetchPage ?? (() => freshPage(win)))());
    return isNewer(current, latest) ? reloadOnce(latest, win, { evenWhileTyping: true }) : false;
  } catch { return false; }
}

/** Reload for this version if that has not been tried yet in this tab. True when reloading. */
export function reloadOnce(latest, win = window, { evenWhileTyping = false } = {}) {
  try {
    const mark = String(latest).length + ':' + String(latest).slice(-80);
    if (win.sessionStorage.getItem(RELOADED_KEY) === mark) return false;
    if (!canAutoReload(win.location.hash) || (!evenWhileTyping && win.document?.querySelector?.('input:focus, textarea:focus'))) return false;
    win.sessionStorage.setItem(RELOADED_KEY, mark);
    win.location.reload();
    return true;
  } catch { return false; }
}
