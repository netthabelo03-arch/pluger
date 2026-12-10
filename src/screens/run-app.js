// Pluger Run, the app: the card that tells a runner how to put it on their phone.
// iPhones have no install button: the runner uses Safari's Share menu. Android (Chrome)
// offers a real Install button, which the browser hands us in "beforeinstallprompt".

import { isRunApp, isInstalled, isIos } from '../mode.js';
import { el } from '../dom.js';

const DISMISS_KEY = 'pluger.run.install.dismissed';
let offered = null; // Android's install offer, kept until the runner presses Install
if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => { event.preventDefault(); offered = event; window.dispatchEvent(new Event('pluger:installable')); });
  window.addEventListener('appinstalled', () => { offered = null; });
}

// Why it matters on an iPhone, in one line. Nothing told an iPhone user this before.
export const IPHONE_WHY = 'In Safari, iPhone can clear a run that has not saved, and your log in, after 7 days without a visit. From the Home Screen they stay.';

/** What to tell this phone. null when there is nothing to say (already installed, dismissed, or not a phone). */
export function installAdvice({ runApp = isRunApp(), installed = isInstalled(), ios = isIos(), canPrompt = Boolean(offered), dismissed = false, userAgent = globalThis.navigator?.userAgent ?? '' } = {}) {
  if (!runApp || installed || dismissed) return null;
  if (ios) {
    // Only Safari can add to the home screen on older iPhones; other browsers there open Safari first.
    const safari = /Safari/.test(userAgent) && !/CriOS|FxiOS|EdgiOS/.test(userAgent);
    return safari
      ? { kind: 'ios', title: 'Put Pluger Run on your iPhone', why: IPHONE_WHY, steps: ['Tap the three dots (•••) at the bottom right of Safari, then tap Share. On an older iPhone, tap the Share button (the square with an arrow) at the bottom.', 'Scroll down the list and tap “Add to Home Screen”. If it is not there, scroll to the end, tap “Edit Actions” and add it.', 'Leave “Open as Web App” on and tap “Add”. Open Pluger Run from your home screen and log in once.'] }
      : { kind: 'ios-other', title: 'Put Pluger Run on your iPhone', why: IPHONE_WHY, steps: ['Open this page in Safari: this browser cannot add it to the home screen. Copy the address, open Safari and paste it.', 'In Safari tap the three dots (•••), then Share, then “Add to Home Screen”, then “Add”.'] };
  }
  // A laptop gets no card: the steps are for phones, and running needs the phone.
  if (!/Android|Mobile/i.test(userAgent)) return null;
  if (canPrompt) return { kind: 'android', title: 'Install Pluger Run', steps: ['One tap puts Pluger Run on your home screen, full screen, like any app.'] };
  return { kind: 'menu', title: 'Put Pluger Run on your phone', steps: ['Open your browser’s menu (⋮).', 'Tap “Install app” or “Add to Home screen”.'] };
}

/** The install card for the top of the Run app's home. Empty when not needed. */
export function installCard() {
  let dismissed = false;
  try { dismissed = localStorage.getItem(DISMISS_KEY) === '1'; } catch { /* private mode */ }
  const advice = installAdvice({ dismissed });
  if (!advice) return [];
  const box = el('div', { class: 'share-card install-card' });
  const draw = () => {
    const now = installAdvice({ dismissed: false });
    if (!now) { box.remove(); return; }
    const later = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Not now' });
    later.addEventListener('click', () => { try { localStorage.setItem(DISMISS_KEY, '1'); } catch { /* fine */ } box.remove(); });
    const install = el('button', { type: 'button', class: 'button button--primary', text: 'Install' });
    install.addEventListener('click', async () => {
      if (!offered) return;
      offered.prompt();
      const choice = await offered.userChoice.catch(() => null);
      offered = null;
      if (choice?.outcome === 'accepted') box.remove(); else draw();
    });
    box.replaceChildren(
      el('b', { class: 'share-card__title', text: now.title }),
      ...(now.why ? [el('span', { class: 'line__meta', text: now.why })] : []),
      now.steps.length > 1 ? el('ol', { class: 'install-card__steps' }, now.steps.map((text) => el('li', { text }))) : el('span', { text: now.steps[0] }),
      el('div', { class: 'link-row' }, [...(now.kind === 'android' ? [install] : []), later]),
    );
  };
  draw();
  window.addEventListener('pluger:installable', draw, { once: true });
  return [box];
}
