// Starts the app: finds out whether someone is signed in, shows the right
// screen for the address, and keeps both in step.

import { parseRoute, resolveRoute, hashFor, PROTECTED_SCREENS, GUEST_SCREENS } from './router.js';
import { currentSession, onAuthChange } from './auth/api.js';
import { saveNext, takeNext } from './next.js';
import { forgetViewer, loadViewer } from './viewer.js';
import { sideNav } from './shell.js';
import { isLowData } from './settings.js';
import { el, brand } from './dom.js';
import { renderHome } from './screens/home.js';
import { renderSignUp } from './screens/signup.js';
import { renderSignIn } from './screens/signin.js';
import { renderForgot } from './screens/forgot.js';
import { renderNewPassword } from './screens/newpassword.js';
import { renderProfile } from './screens/profile.js';
import { renderTerms, renderSellerTerms, renderReturns, renderPrivacy } from './screens/legal.js';
import { renderSearch } from './screens/search.js';
import { renderProduct } from './screens/product.js';
import { renderBag } from './screens/bag.js';
import { renderCheckout } from './screens/checkout.js';
import { renderSell, renderSellShop } from './screens/sell.js';
import { renderProductEdit } from './screens/product-edit.js';
import { renderAdminFinance } from './screens/admin-finance.js';
import { renderAdmin, renderAdminProducts, renderAdminDesigns, renderAdminReports, renderAdminMoney, renderAdminLaunch, renderAdminPeople } from './screens/admin.js';
import { renderInvite } from './screens/invite.js';
import { renderShop } from './screens/shop.js';
import { renderSaved } from './screens/saved.js';
import { renderOrders, renderOrder } from './screens/orders.js';
import { renderSellOrders, renderSellWallet } from './screens/sell-money.js';
import { renderStudio, renderStudioNew } from './screens/studio.js';
import { renderRun, renderRunCrew, renderRunRoute } from './screens/run.js';
import { renderRunContacts, renderCircleInvite } from './screens/contacts.js';
import { renderLive } from './screens/live.js';
import { renderActivity, renderRecord, renderRunDetail } from './screens/activity.js';
import { watchForUpdates } from './update.js';
import { renderBuddy } from './screens/buddy.js';
import { renderSalonService, renderSalonDetails } from './screens/salon-owner.js';
import { renderSpecial } from './screens/special.js';
import { renderBook, renderBooking, renderMyBookings, renderSalonBookings, renderSalonSetup, renderSalonPlan } from './screens/salon.js';

const SCREENS = {
  home: renderHome,
  signup: renderSignUp,
  signin: renderSignIn,
  forgot: renderForgot,
  'new-password': renderNewPassword,
  profile: renderProfile,
  terms: renderTerms,
  'seller-terms': renderSellerTerms,
  returns: renderReturns,
  privacy: renderPrivacy,
  search: renderSearch,
  product: renderProduct,
  bag: renderBag,
  checkout: renderCheckout,
  sell: renderSell,
  'sell-products': renderSell,
  'sell-shop': renderSellShop,
  'sell-new': renderProductEdit,
  'sell-edit': renderProductEdit,
  admin: renderAdmin,
  'admin-products': renderAdminProducts,
  'admin-designs': renderAdminDesigns,
  'admin-reports': renderAdminReports,
  'admin-money': renderAdminMoney,
  'admin-finance': renderAdminFinance,
  'admin-launch': renderAdminLaunch,
  'admin-people': renderAdminPeople,
  invite: renderInvite,
  shop: renderShop,
  saved: renderSaved,
  orders: renderOrders,
  order: renderOrder,
  'sell-orders': renderSellOrders,
  'sell-wallet': renderSellWallet,
  studio: renderStudio,
  'studio-new': renderStudioNew,
  run: renderRun,
  'run-live': renderLive,
  'run-crew': renderRunCrew,
  'run-route': renderRunRoute,
  'run-contacts': renderRunContacts,
  'run-activity': renderActivity,
  'run-record': renderRecord,
  'run-activity-one': renderRunDetail,
  live: renderBuddy,
  circle: renderCircleInvite,
  book: renderBook,
  booking: renderBooking,
  bookings: renderMyBookings,
  'sell-bookings': renderSalonBookings,
  'sell-salon': renderSalonSetup,
  'sell-plan': renderSalonPlan,
  'sell-special': renderSpecial,
  'sell-service': renderSalonService,
  'sell-details': renderSalonDetails,
};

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

async function show() {
  const asked = parseRoute(window.location.hash);
  const signedIn = session !== null;
  const route = resolveRoute(asked, signedIn);
  if (route.screen !== asked.screen) {
    if (!signedIn && PROTECTED_SCREENS.includes(asked.screen)) {
      saveNext(hashFor(asked));
      navigate(hashFor(route));
    } else {
      navigate(takeNext() ?? hashFor(route));
    }
    return;
  }
  document.body.dataset.screen = route.screen;
  document.body.classList.toggle('guest-screen', GUEST_SCREENS.includes(route.screen) || ['live', 'run-live', 'run-record'].includes(route.screen));

  // A slow screen may finish after the person has moved on: only draw the newest.
  const thisRender = ++latestRender;
  const pending = SCREENS[route.screen]({ session, navigate, route });
  if (pending instanceof Promise && root.childElementCount === 0) root.replaceChildren(...loadingScreen());
  let content;
  try {
    content = await pending;
  } catch {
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
  root.replaceChildren(...content);
  root.focus({ preventScroll: true });
  window.scrollTo(0, 0);
}

async function start() {
  document.documentElement.classList.toggle('low-data', isLowData());
  root.replaceChildren(...loadingScreen());
  try {
    session = await currentSession();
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
  }
  window.addEventListener('hashchange', show);
  watchConnection();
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
    navigator.serviceWorker.register('sw.js').catch(() => {});
  });
  // An open tab picks up a new version of Pluger (on the next screen change).
  watchForUpdates();
}
