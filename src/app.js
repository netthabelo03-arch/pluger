// Starts the app: finds out whether someone is signed in, shows the right
// screen for the address, and keeps both in step.

import { parseRoute, resolveRoute, hashFor, PROTECTED_SCREENS, GUEST_SCREENS } from './router.js';
import { currentSession, onAuthChange } from './auth/api.js';
import { saveNext, takeNext } from './next.js';
import { forgetViewer, loadViewer } from './viewer.js';
import { sideNav, runningBanner, runInProgress, wantsShop } from './shell.js';
import { followSystem } from './theme.js';
import { isLowData } from './settings.js';
import { el, brand } from './dom.js';
import { watchForUpdates, reloadIfNewer } from './update.js';
import { preloadScreen, watchLinks, saveForLater } from './speed.js';
import { tidyAddress } from './share.js';
import { isRunApp, runAppRoute, isRunOnly, runAddress, isIos } from './mode.js';

// Each screen's code is fetched the first time that screen is opened, so the first visit
// only downloads what Home needs. [file in src/screens, the function that draws the screen]
export const SCREENS = {
  home: ['home', 'renderHome'],
  signup: ['signup', 'renderSignUp'],
  signin: ['signin', 'renderSignIn'],
  forgot: ['forgot', 'renderForgot'],
  'new-password': ['newpassword', 'renderNewPassword'],
  profile: ['profile', 'renderProfile'],
  terms: ['legal', 'renderTerms'],
  'seller-terms': ['legal', 'renderSellerTerms'],
  returns: ['legal', 'renderReturns'],
  privacy: ['legal', 'renderPrivacy'],
  search: ['search', 'renderSearch'],
  product: ['product', 'renderProduct'],
  bag: ['bag', 'renderBag'],
  checkout: ['checkout', 'renderCheckout'],
  sell: ['sell', 'renderSell'],
  'sell-products': ['sell', 'renderSell'],
  'sell-shop': ['sell', 'renderSellShop'],
  'sell-new': ['product-edit', 'renderProductEdit'],
  'sell-edit': ['product-edit', 'renderProductEdit'],
  admin: ['admin', 'renderAdmin'],
  'admin-products': ['admin', 'renderAdminProducts'],
  'admin-designs': ['admin', 'renderAdminDesigns'],
  'admin-reports': ['admin', 'renderAdminReports'],
  'admin-money': ['admin', 'renderAdminMoney'],
  'admin-finance': ['admin-finance', 'renderAdminFinance'],
  'admin-launch': ['admin', 'renderAdminLaunch'],
  'admin-people': ['admin', 'renderAdminPeople'],
  invite: ['invite', 'renderInvite'],
  shop: ['shop', 'renderShop'],
  saved: ['saved', 'renderSaved'],
  orders: ['orders', 'renderOrders'],
  order: ['orders', 'renderOrder'],
  'sell-orders': ['sell-money', 'renderSellOrders'],
  'sell-wallet': ['sell-money', 'renderSellWallet'],
  studio: ['studio', 'renderStudio'],
  'studio-new': ['studio', 'renderStudioNew'],
  run: ['run', 'renderRun'],
  'run-live': ['live', 'renderLive'],
  'run-crew': ['run', 'renderRunCrew'],
  'run-board': ['board', 'renderRunBoard'],
  'run-route': ['run', 'renderRunRoute'],
  'run-contacts': ['contacts', 'renderRunContacts'],
  'run-activity': ['activity', 'renderActivity'],
  'run-record': ['activity', 'renderRecord'],
  'run-activity-one': ['activity', 'renderRunDetail'],
  live: ['buddy', 'renderBuddy'],
  circle: ['contacts', 'renderCircleInvite'],
  book: ['salon', 'renderBook'],
  booking: ['salon', 'renderBooking'],
  bookings: ['salon', 'renderMyBookings'],
  salons: ['salons', 'renderSalons'],
  'sell-bookings': ['salon', 'renderSalonBookings'],
  'sell-salon': ['salon', 'renderSalonSetup'],
  'sell-plan': ['salon', 'renderSalonPlan'],
  'sell-special': ['special', 'renderSpecial'],
  'sell-advert': ['advert', 'renderAdvert'],
  'run-shoes': ['shoes', 'renderShoes'],
  'run-shoe': ['shoes', 'renderShoeTag'],
  'sell-service': ['salon-owner', 'renderSalonService'],
  'sell-details': ['salon-owner', 'renderSalonDetails'],
};

const loaded = new Map();
/** The function that draws a screen, loading its file if this is the first time. */
function screenFor(name) {
  const [file, fn] = SCREENS[name];
  if (!loaded.has(file)) {
    preloadScreen(file);
    loaded.set(file, import(`./screens/${file}.js`).catch((error) => { loaded.delete(file); throw error; }));
  }
  return loaded.get(file).then((module) => module[fn]);
}

const root = document.getElementById('app');
let session = null;
let latestRender = 0;

/** Go to a screen. Going to the screen already showing draws it again (e.g. after opening a shop). */
function navigate(hash) {
  if (window.location.hash === hash) show();
  else window.location.hash = hash;
}

function loadingScreen() {
  return [brand(), el('p', { class: 'lead', role: 'status', text: 'Loading…' })];
}

let firstShow = true;

async function show() {
  const asked = parseRoute(window.location.hash);
  const signedIn = session !== null;
  // Opening Pluger Run while a run is recording goes straight to the run: the phone's lock
  // screen, a notification or the home screen icon all open the app at Home otherwise.
  const opening = firstShow;
  firstShow = false;
  // A phone decides for itself which Pluger it opens, and on an iPhone a tap on the lock
  // screen often opens the shop. While a run is going, both apps open on the run instead:
  // Pluger Run goes to its own run screen, the shop hands the runner over to Pluger Run.
  // Someone who chose "Pluger shop" from the Run app's menu is left where they meant to be.
  if (opening && asked.screen === 'home' && runInProgress()) {
    if (isRunApp()) { navigate('#/run/record'); return; }
    if (!wantsShop()) { window.location.replace(`${runAddress()}#/run/record`); return; }
  }
  // Run safe lives only in the Pluger Run app: an old link to it in the shop opens the same page there.
  if (!isRunApp() && isRunOnly(asked.screen)) { window.location.replace(`${runAddress()}${hashFor(asked)}`); return; }
  const resolved = resolveRoute(asked, signedIn);
  // In the Pluger Run app, Home is Run safe and the shop's screens are not there.
  const route = isRunApp() ? { ...resolved, ...runAppRoute(resolved) } : resolved;
  if (isRunApp() && route.screen !== resolved.screen && asked.screen !== 'home') { navigate('#/'); return; }
  if (resolved.screen !== asked.screen) {
    if (!signedIn && PROTECTED_SCREENS.includes(asked.screen)) {
      saveNext(hashFor(asked));
      navigate(hashFor(resolved));
    } else {
      navigate(takeNext() ?? hashFor(resolved));
    }
    return;
  }
  document.body.dataset.screen = route.screen;
  document.body.classList.toggle('guest-screen', GUEST_SCREENS.includes(route.screen) || ['live', 'run-live', 'run-record'].includes(route.screen));

  // A slow screen may finish after the person has moved on: only draw the newest.
  const thisRender = ++latestRender;
  const pending = screenFor(route.screen).then((render) => render({ session, navigate, route }));
  if (root.childElementCount === 0) root.replaceChildren(...loadingScreen());
  let content;
  try {
    content = await pending;
  } catch {
    // Right after an update this tab may be one version behind and have asked for a file that
    // has changed since: move to the new version instead of showing an error.
    if (await reloadIfNewer()) return;
    const retry = el('button', { type: 'button', class: 'button button--primary', text: 'Try again' });
    retry.addEventListener('click', show);
    content = [
      brand(),
      el('h1', { class: 'title', text: 'This screen could not be shown' }),
      el('p', { class: 'message message--error', role: 'alert', text: navigator.onLine === false ? 'You are offline. Connect to the internet and try again.' : 'Something went wrong while loading it. Check your connection and try again.' }),
      el('div', { class: 'link-row' }, [retry, el('a', { href: '#/', class: 'button button--quiet', text: 'Back to Home' })]),
    ];
  }
  if (thisRender !== latestRender) return;
  // Laptops: the account menu on the left of every signed-in screen (not on full-screen run pages).
  const fullScreen = GUEST_SCREENS.includes(route.screen) || ['live', 'run-live', 'run-record'].includes(route.screen);
  if (signedIn && !fullScreen) {
    const viewer = await loadViewer(session).catch(() => ({ profile: null, admin: false }));
    if (thisRender !== latestRender) return;
    content = [...content, sideNav({ profile: viewer.profile, session, admin: viewer.admin })];
  }
  root.replaceChildren(...runningBanner(route.screen), ...content);
  root.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function start() {
  followSystem(); // light or dark with the phone, from the first moment
  // Ask an iPhone to keep what Pluger stores on it. The phone decides (it says yes to Home Screen
  // apps). iPhone only: elsewhere Firefox would put a permission question in front of the person.
  try { if (isIos()) globalThis.navigator?.storage?.persist?.()?.catch?.(() => {}); } catch { /* not offered */ }
  document.documentElement.classList.toggle('low-data', isLowData());
  root.replaceChildren(...loadingScreen());
  try {
    session = await currentSession();
    tidyAddress(); // the one-time sign-in code has been used: take it out of the address bar
    if (session !== null) {
      const next = takeNext();
      if (next) navigate(next);
    }
    await onAuthChange((event, newSession) => {
      const before = session?.user?.id ?? null;
      const after = newSession?.user?.id ?? null;
      session = newSession;
      // Routine events (such as refreshing the session) must not wipe a half-filled form.
      if (event !== 'PASSWORD_RECOVERY' && before === after) return;
      forgetViewer();
      setTimeout(() => {
        if (event === 'PASSWORD_RECOVERY') navigate('#/new-password');
        else if (before === null && after !== null) navigate(takeNext() ?? '#/');
        else if (after === null) navigate('#/');
        show();
      }, 0);
    });
  } catch {
    // Accounts not reachable: browsing still works.
    session = null;
    tidyAddress();
  }
  window.addEventListener('hashchange', show);
  watchConnection();
  // A tap or a hover on a link starts fetching that screen's code before the screen is asked for.
  watchLinks((hash) => { const screen = resolveRoute(parseRoute(hash), session !== null).screen; if (SCREENS[screen]) preloadScreen(SCREENS[screen][0]); });
  show();
}

/** A bar across the top while offline, so a screen that will not load is not a mystery. */
function watchConnection() {
  const bar = el('p', { class: 'offline-bar', role: 'status', text: 'You are offline. Some things will not load until you are back online.' });
  bar.hidden = navigator.onLine !== false;
  document.body.prepend(bar);
  window.addEventListener('offline', () => { bar.hidden = false; });
  window.addEventListener('online', () => { bar.hidden = true; });
}

start();
window.__hambaStarted = true;
try {
  sessionStorage.removeItem('hamba.reloaded');
} catch {
  // private mode: nothing to clear
}

// Offline support only where it can work (not inside a preview frame).
if ('serviceWorker' in navigator && window.isSecureContext && window.top === window.self) {
  window.addEventListener('load', () => {
    // One service worker for both apps: it sits beside the shop's page, one folder above src/.
    navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).then(() => saveForLater({ lowData: isLowData() })).catch(() => {});
  });
  // An open tab picks up a new version of Pluger (on the next screen change).
  watchForUpdates();
}
