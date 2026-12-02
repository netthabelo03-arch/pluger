// Picks up a new version of Pluger in a tab that was already open.
// A page load always gets the newest files, but an open tab keeps running the
// code it started with. So when the person comes back to the tab, or moves to
// another screen, check whether index.html lists different file versions.
// If it does: reload on the next screen change (nothing typed is lost there),
// and show a bar with "Update now" in the meantime.

const CHECK_EVERY_MS = 2 * 60 * 1000;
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
  const load = fetchPage ?? (() => win.fetch('./', { cache: 'no-cache' }).then((r) => (r.ok ? r.text() : '')));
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

  async function check() {
    if (ready || Date.now() - lastCheck < CHECK_EVERY_MS) return;
    lastCheck = Date.now();
    try {
      if (isNewer(current, versionOf(await load()))) {
        ready = true;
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
  win.addEventListener('focus', check);
}
