// The frame around every screen: the bar at the top (logo, and Log in or the
// menu button) and the tab bar at the bottom, as in the Pluger screens.

import { isRunApp, shopAddress, runAddress } from './mode.js';
import { toggleTheme } from './theme.js';
import { el, icon, brand, whileBusy } from './dom.js';
import { isDemo, signOut } from './auth/api.js';
import { runRole, runRoleName } from './auth/validate.js';
import { friendlyAuthError } from './auth/errors.js';
import { loadViewer } from './viewer.js';
import { readBag, bagCount } from './market/bag.js';

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"></path>',
  shop: '<path d="M5 8h14l-1 12H6z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path>',
  salons: '<circle cx="7" cy="7" r="2.5"></circle><circle cx="7" cy="17" r="2.5"></circle><path d="M9 8.5L20 18M9 15.5L20 6"></path>',
  cart: '<path d="M3 4h2l2.5 11h10L20 7H6.2"></path><circle cx="9" cy="19" r="1.4"></circle><circle cx="17" cy="19" r="1.4"></circle>',
  search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>',
  bag: '<path d="M5 8h14l-1 12H6z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path>',
  orders: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"></path><path d="M3 7l9 4 9-4M12 11v10"></path>',
  sell: '<path d="M4 9l1-5h14l1 5"></path><path d="M4 9h16v11H4z"></path><path d="M10 20v-6h4v6"></path>',
  activity: '<path d="M3 12h4l3-8 4 16 3-8h4"></path>',
  shoes: '<path d="M3 17h18v-2c0-2-2-3-5-4l-3-4-3 1v5H3z"></path><path d="M3 20h18"></path>',
  contacts: '<path d="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z"></path><path d="M12 8v5M12 16v.5"></path>',
  profile: '<circle cx="12" cy="8" r="4"></circle><path d="M4 21c1-4 4-6 8-6s7 2 8 6"></path>',
  sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"></path>',
};

/**
 * The tabs at the bottom. Tabs for features still to come are shown greyed
 * out (href null), so the layout people learn now stays the same as they arrive.
 * @returns {{ id: string, text: string, href: string | null, sprint?: number }[]}
 */
export function tabs() {
  // Pluger Run: Run safe is home; the shop's tabs are not there.
  if (isRunApp()) {
    return [
      { id: 'home', text: 'Run', href: '#/' },
      { id: 'activity', text: 'My runs', href: '#/run/activity' },
      { id: 'shoes', text: 'Shoes', href: '#/run/shoes' },
      { id: 'contacts', text: 'SOS', href: '#/run/contacts' },
      { id: 'profile', text: 'Profile', href: '#/profile' },
    ];
  }
  return [
    // Shop is the first page (products only); salons have their own tab. Search sits at the top of each.
    { id: 'home', text: 'Shop', href: '#/', icon: 'shop' },
    { id: 'salons', text: 'Salons', href: '#/salons' },
    { id: 'bag', text: 'Bag', href: '#/bag', icon: 'cart' },
    { id: 'orders', text: 'Orders', href: '#/orders' },
    { id: 'sell', text: 'Sell', href: '#/sell' },
  ];
}

/** The name to greet someone by: first name, else the email name, else "there". */
export function displayName(profile, session) {
  const first = String(profile?.full_name ?? '').trim().split(/\s+/)[0];
  if (first) return first;
  const emailName = String(session?.user?.email ?? '').split('@')[0];
  return emailName || 'there';
}

/**
 * The name in the greeting on Home: the first name when Pluger has one, else just the person's
 * initial (the letter in their round account button). Never the name part of their email.
 */
export function greetName(profile, session) {
  const first = String(profile?.full_name ?? '').trim().split(/\s+/)[0];
  if (first) return first;
  return String(session?.user?.email ?? '').trim().charAt(0).toUpperCase();
}

/** The letter in the round account button. */
export function initial(profile, session) {
  return displayName(profile, session).charAt(0).toUpperCase() || '?';
}

/**
 * The links in the account menu, above Log out. Admins also get Admin.
 * @returns {{ href: string, text: string }[]}
 */
export function menuLinks(profile, admin) {
  // Pluger Run has no shop: just the runner's own pages and a way back to the shop.
  if (isRunApp()) return [{ href: '#/profile', text: 'Profile' }, { href: '#/run/shoes', text: 'My shoes' }, { href: `${shopAddress()}?${SHOP_MARK}=1`, text: 'Pluger shop' }];
  const links = [{ href: '#/profile', text: 'Profile' }];
  // "My shop" only for people who chose "Shop and sell" in their profile.
  if (profile?.role === 'seller' && profile.shop_kind === 'salon') {
    // A salon gets its own menu: "My salon" opens it, with only what a salon uses underneath.
    links.push(
      { href: '#/sell', text: 'My salon', group: 'salon-home' },
      { href: '#/sell/bookings', text: 'Bookings', group: 'salon', icon: 'calendar', count: 'today' },
      { href: '#/sell/salon', text: 'Services and prices', group: 'salon', icon: 'scissors', count: 'services' },
      { href: '#/sell/salon?stylists', text: 'Stylists', group: 'salon', icon: 'person', count: 'stylists' },
      { href: '#/sell/details', text: 'Salon details', group: 'salon', icon: 'home' },
      { href: '#/sell/salon?hours', text: 'Opening hours', group: 'salon', icon: 'clock' },
      { href: '#/sell/plan', text: 'Advert plan', group: 'salon', icon: 'star', count: 'plan' },
      { href: '#/sell/shop', text: 'Salon page look', group: 'salon', icon: 'look' },
      ...(profile.shop_id ? [{ href: `#/shop/${profile.shop_id}`, text: 'Reviews', group: 'salon', icon: 'chat', count: 'reviews' }] : []),
      { href: '#/sell/products', text: 'Products I sell', group: 'products', icon: 'orders', count: 'products' },
      { href: '#/sell/orders', text: 'Orders to send', group: 'products', icon: 'bag' },
      { href: '#/sell/wallet', text: 'Wallet', group: 'products', icon: 'wallet' },
    );
  } else if (profile?.role === 'seller') links.push({ href: '#/sell', text: 'My shop' }, { href: '#/sell/wallet', text: 'Wallet' });
  links.push({ href: '#/orders', text: 'My orders' }, { href: '#/bookings', text: 'My bookings' }, { href: '#/saved', text: 'Saved' });
  links.push(
    { href: '#/studio', text: 'Studio' },
  );
  if (admin === true) links.push({ href: '#/admin', text: 'Admin' });
  return links;
}

/** The page a menu link points to, or a page inside it (#/sell for #/sell/orders). */
/** Pages without a menu link of their own count as the nearest one (adding a service is part of Services). */
function here() {
  const hash = window.location.hash;
  if (hash.startsWith('#/sell/service')) return '#/sell/salon';
  if (hash.startsWith('#/sell/new') || hash.startsWith('#/sell/edit')) return '#/sell/products';
  return hash;
}
const matches = (href) => here() === href || (href !== '#/' && here().startsWith(`${href}/`));
/** Only the closest link is marked (Bookings, not also My salon, on #/sell/bookings). */
const isCurrent = (href, all = [href]) => matches(href) && !all.some((other) => other !== href && other.length > href.length && matches(other));

function logOutButton(button, error, after = () => {}) {
  button.addEventListener('click', () => whileBusy(button, 'Logging out…', async () => {
    error.hidden = true;
    try {
      await signOut();
      after();
    } catch (problem) {
      error.textContent = friendlyAuthError(problem);
      error.hidden = false;
    }
  }));
}

const MENU_ICONS = {
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"></rect><path d="M4 10h16M9 3v4M15 3v4"></path>',
  scissors: '<circle cx="7" cy="7" r="2.5"></circle><circle cx="7" cy="17" r="2.5"></circle><path d="M9 8.5L20 18M9 15.5L20 6"></path>',
  person: '<circle cx="12" cy="8" r="4"></circle><path d="M4 21a8 8 0 0 1 16 0"></path>',
  clock: '<circle cx="12" cy="12" r="8.5"></circle><path d="M12 7v5l3 2"></path>',
  star: '<path d="M12 3l2.7 5.6 6.1.8-4.5 4.2 1.2 6-5.5-3-5.5 3 1.2-6L3.2 9.4l6.1-.8z"></path>',
  look: '<rect x="4" y="5" width="16" height="14" rx="2"></rect><path d="M10 5v14"></path>',
  chat: '<path d="M5 5h14v10H10l-5 4z"></path>',
  wallet: '<rect x="3" y="6" width="18" height="13" rx="2"></rect><path d="M16 12.5h2"></path>',
};

/** The side menu's links: a salon's pages grouped under "My salon" with counts, then the person's own pages. */
function navGroups(links, session) {
  const all = links.map((l) => l.href);
  const item = ({ href, text, icon: glyph, count }) => {
    const link = el('a', { href, class: 'user-menu__item' }, [
      ...(glyph ? [icon(MENU_ICONS[glyph] ?? ICONS[glyph], 18)] : []),
      el('span', { class: 'side-nav__text', text }),
      ...(count ? [el('span', { class: 'side-nav__count', 'data-count': count })] : []),
    ]);
    if (isCurrent(href, all)) link.setAttribute('aria-current', 'page');
    return link;
  };
  const of = (group) => links.filter((l) => l.group === group);
  const salon = of('salon');
  if (!salon.length) return [el('div', { class: 'side-nav__items' }, links.map(item))];
  // "My salon" opens and closes the menu: its pages show underneath. The arrow, or pressing
  // My salon again on its own page, closes it; the choice is kept while the tab is open.
  const home = of('salon-home')[0];
  const KEY = 'pluger.salonmenu';
  const saved = (() => { try { return sessionStorage.getItem(KEY); } catch { return null; } })();
  const remember = (value) => { try { sessionStorage.setItem(KEY, value); } catch { /* still works for this page */ } };
  let open = saved ? saved === 'open' : here().startsWith('#/sell') || salon.some((l) => l.href === here());
  const arrow = el('button', { type: 'button', class: 'side-nav__chevron', text: '›' });
  const parent = el('a', { href: home.href, class: 'user-menu__item side-nav__parent' }, [el('span', { class: 'side-nav__text', text: home.text })]);
  if (isCurrent(home.href, all)) parent.setAttribute('aria-current', 'page');
  const box = el('div', { class: 'side-nav__items side-nav__items--salon' }, salon.map(item));
  const products = el('div', { class: 'side-nav__items side-nav__items--salon' }, of('products').map(item));
  const under = el('div', { class: 'side-nav__under', id: 'salon-menu' }, [
    box,
    el('div', { class: 'side-nav__rule' }),
    products,
    el('span', { class: 'side-nav__hint', text: 'Only if your salon also sells things, like edge control.' }),
  ]);
  arrow.setAttribute('aria-controls', 'salon-menu');
  let filled = false;
  function draw() {
    under.hidden = !open;
    arrow.setAttribute('aria-expanded', String(open));
    arrow.setAttribute('aria-label', open ? 'Close the My salon menu' : 'Open the My salon menu');
    if (open && !filled) { filled = true; fillSalonCounts(session, [box, products]); }
  }
  const set = (value) => { open = value; remember(open ? 'open' : 'closed'); draw(); };
  arrow.addEventListener('click', () => set(!open));
  parent.addEventListener('click', (event) => {
    // Already on My salon: pressing it again closes (or opens) the menu. From elsewhere it opens.
    if (window.location.hash === home.href) { event.preventDefault(); set(!open); } else remember('open');
  });
  draw();
  return [
    el('div', { class: 'side-nav__row' }, [parent, arrow]),
    under,
    el('div', { class: 'side-nav__rule' }),
    el('div', { class: 'side-nav__items' }, links.filter((l) => !l.group).map(item)),
  ];
}

let countsCache = { userId: null, at: 0, counts: null };
/** Fills the numbers beside the salon's menu links (today's bookings, services, stylists, plan, reviews, products). */
async function fillSalonCounts(session, boxes) {
  const userId = session?.user?.id;
  if (!userId) return;
  try {
    if (countsCache.userId !== userId || Date.now() - countsCache.at > 20000 || !countsCache.counts) {
      const { salonMenuCounts } = await import('./market/salon.js');
      countsCache = { userId, at: Date.now(), counts: await salonMenuCounts(userId) };
    }
    for (const box of boxes) {
      for (const span of box.querySelectorAll('[data-count]')) {
        const value = countsCache.counts[span.dataset.count];
        span.textContent = value === 0 || value ? String(value) : '';
      }
    }
  } catch { /* the menu works without numbers */ }
}
/** After a change (a new booking, service…), the next menu draws fresh numbers. */
export function refreshSalonCounts() { countsCache = { userId: null, at: 0, counts: null }; }

/**
 * On laptops the account menu sits on the left of every signed-in screen,
 * always open (app.js adds it; CSS shows it from 1024 px wide, where the
 * round button's dropdown is hidden).
 */
/** In the Pluger Run app the menu says "Runner" or "Trainer" under the name. */
function runRoleLine(profile) {
  if (!isRunApp() || !profile) return [];
  const badge = el('span', { class: 'run-role-badge', text: runRoleName(profile) });
  badge.dataset.role = runRole(profile);
  return [badge];
}

export function sideNav({ profile, session, admin = false }) {
  const name = displayName(profile, session);
  const logOut = el('button', { type: 'button', class: 'user-menu__item user-menu__item--danger side-nav__logout', text: 'Log out' });
  const error = el('p', { class: 'user-menu__error', role: 'alert' });
  error.hidden = true;
  logOutButton(logOut, error);
  return el('nav', { class: 'side-nav', 'aria-label': 'Your account' }, [
    el('div', { class: 'user-menu__head side-nav__head' }, [
      el('span', { class: 'avatar side-nav__avatar', 'aria-hidden': 'true', text: initial(profile, session) }),
      el('b', { text: profile?.full_name?.trim() || name }),
      ...runRoleLine(profile),
      el('span', { text: session.user?.email ?? '' }),
    ]),
    ...navGroups(menuLinks(profile, admin === true), session),
    logOut,
    error,
  ]);
}

/**
 * The top bar. Signed out: Log in. Signed in: the round button with the
 * person's initial, which opens a small menu (as in Pulsespot) with their
 * pages and Log out.
 */
export function topBar({ profile, session, admin = null }) {
  if (!session) {
    return el('header', { class: 'topbar' }, [brand(), topRight(el('a', { href: '#/signin', class: 'button button--primary button--small', text: 'Log in' }))]);
  }
  const name = displayName(profile, session);
  const button = el('button', {
    type: 'button',
    class: 'avatar',
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'aria-label': `Menu for ${name}`,
    text: initial(profile, session),
  });

  const head = el('div', { class: 'user-menu__head' }, [
    el('b', { text: profile?.full_name?.trim() || name }),
    ...runRoleLine(profile),
    el('span', { text: session.user?.email ?? '' }),
  ]);
  const items = el('div', { class: 'user-menu__items' });
  const logOut = el('button', { type: 'button', class: 'user-menu__item user-menu__item--danger', role: 'menuitem', text: 'Log out' });
  const error = el('p', { class: 'user-menu__error', role: 'alert' });
  error.hidden = true;
  const list = el('div', { class: 'user-menu__list', role: 'menu' }, [head, items, logOut, error]);
  list.hidden = true;
  const menu = el('div', { class: 'user-menu' }, [button, list]);

  function drawLinks(isAdmin) {
    items.replaceChildren(...menuLinks(profile, isAdmin).filter((l) => !['salon', 'products'].includes(l.group)).map(({ href, text }, _i, all) => {
      const link = el('a', { href, class: 'user-menu__item', role: 'menuitem', text });
      if (isCurrent(href, all.map((l) => l.href))) link.setAttribute('aria-current', 'page');
      link.addEventListener('click', close);
      return link;
    }));
  }
  drawLinks(admin === true);
  // Most screens do not pass "admin": look it up (it is remembered) and add Admin if so.
  if (admin === null) loadViewer(session).then((viewer) => { if (viewer.admin) drawLinks(true); }).catch(() => {});

  function onOutsideClick(event) {
    if (!menu.contains(event.target)) close();
  }
  function onKey(event) {
    if (event.key === 'Escape') { close(); button.focus(); }
  }
  function open() {
    list.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', onOutsideClick);
    document.addEventListener('keydown', onKey);
    items.querySelector('a')?.focus();
  }
  function close() {
    list.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', onOutsideClick);
    document.removeEventListener('keydown', onKey);
  }
  button.addEventListener('click', () => (list.hidden ? open() : close()));
  logOutButton(logOut, error, close);

  return el('header', { class: 'topbar' }, [brand(), topRight(menu)]);
}

/** The right side of the top bar: in the shop, the light or dark button sits before the account button. */
function topRight(last) {
  return isRunApp() ? last : el('div', { class: 'topbar__right' }, [themeButton({ top: true }), last]);
}

// ---- A run in progress.
//
// A run being recorded is not only on the Run screen. The phone goes in a pocket, the screen
// locks, a tap on the lock screen opens Pluger somewhere else — on an iPhone it often opens
// the shop rather than the run. So every screen of both apps can ask whether a run is going.
// This lives here, with the shell, rather than in a file of its own: it is wanted on the very
// first screen, and the first visit pays for every extra file it has to fetch.

const DRAFT_KEY = 'pluger.run.draft';
/** A run untouched for this long is not in progress any more: it was abandoned. */
export const STALE_MS = 2 * 60 * 60 * 1000;

/**
 * The run being recorded right now, if there is one.
 * @returns {{ startedAt: string, metres: number, running: boolean, touched: number } | null}
 */
export function runInProgress(now = Date.now(), storage = globalThis.localStorage) {
  try {
    const draft = JSON.parse(storage?.getItem(DRAFT_KEY) ?? 'null');
    if (!draft?.startedAt) return null;
    const touched = Number(draft.savedAt) || Date.parse(draft.startedAt);
    if (!Number.isFinite(touched) || now - touched > STALE_MS) return null;
    return {
      startedAt: draft.startedAt,
      metres: Number(draft.metres) || 0,
      running: draft.resumedAt !== null && draft.resumedAt !== undefined,
      touched,
    };
  } catch { return null; }
}

/** "4.21 km so far" — what the way back says it is holding. */
export const soFar = (metres) => `${(Math.max(0, metres) / 1000).toFixed(2)} km so far`;

/** The mark the Run app's own "Pluger shop" link carries, so that choice is not undone. */
export const SHOP_MARK = 'shop';
const SHOPPING_KEY = 'pluger.shopping';

/**
 * Did the person mean to be in the shop? While a run is recording the shop hands them back
 * to the run, and this is what stops it doing that to someone who chose the shop themselves.
 * The choice is remembered for the rest of this tab, so they are not sent away a second time.
 */
export function wantsShop(win = globalThis) {
  let asked = false;
  try {
    const url = new URL(win.location.href);
    asked = url.searchParams.get(SHOP_MARK) === '1';
    if (asked) {
      url.searchParams.delete(SHOP_MARK);
      win.history?.replaceState?.(win.history.state, '', url.toString());
      win.sessionStorage?.setItem(SHOPPING_KEY, '1');
    }
  } catch { /* private mode: the mark in the address still counts */ }
  if (asked) return true;
  try { return win.sessionStorage?.getItem(SHOPPING_KEY) === '1'; } catch { return false; }
}

/**
 * While a run is recording, the way straight back to it, from any other screen of either app.
 * A tap on the phone's lock screen can open Pluger anywhere — in the shop, most often on an
 * iPhone — and this is what takes the runner back to the run instead of leaving them there.
 */
export function runningBanner(screen, now = Date.now()) {
  if (screen === 'run-record') return [];
  const run = runInProgress(now);
  if (!run) return [];
  const here = isRunApp() ? '#/run/record' : `${runAddress()}#/run/record`;
  return [el('a', { class: 'running-banner', href: here }, [
    el('span', { class: `running-banner__dot${run.running ? ' running-banner__dot--live' : ''}`, 'aria-hidden': 'true' }),
    el('span', { class: 'running-banner__text' }, [
      el('b', { text: run.running ? 'A run is recording' : 'A run is paused' }),
      el('span', { text: soFar(run.metres) }),
    ]),
    el('span', { class: 'running-banner__go', text: 'Back to your run ›' }),
  ])];
}

/** A strip saying accounts are demo accounts, while Supabase is not connected. */
export function demoStrip() {
  if (!isDemo()) return [];
  return [el('p', { class: 'demo-strip', role: 'note', text: 'Demo mode: accounts are kept only in this browser until Pluger is connected to its database.' })];
}

/** The tab bar at the bottom, with the current tab marked. */
export function tabBar(current) {
  // Product search and product pages belong to the Shop tab.
  if (current === 'search' && !isRunApp()) current = 'home';
  return el('nav', { class: 'tabbar', 'aria-label': 'Main' }, tabs().map((tab) => {
    const content = [icon(ICONS[tab.icon ?? tab.id], 24), el('span', { text: tab.text })];
    if (!tab.href) {
      return el('span', { class: 'tabbar__tab tabbar__tab--soon', title: `Coming in Sprint ${tab.sprint}`, 'aria-disabled': 'true' }, content);
    }
    const link = el('a', { href: tab.href, class: 'tabbar__tab' }, content);
    if (tab.id === current) link.setAttribute('aria-current', 'page');
    if (tab.id === 'bag') {
      const badge = el('span', { class: 'tabbar__badge' });
      const update = () => {
        const count = bagCount(readBag());
        badge.textContent = count > 9 ? '9+' : String(count);
        badge.hidden = count === 0;
        link.setAttribute('aria-label', count ? `Bag, ${count} item${count === 1 ? '' : 's'}` : 'Bag');
      };
      update();
      // Keep the count right after adding from any screen (only one tab bar is ever shown).
      window.removeEventListener('hamba:bag', window.__hambaBagBadge);
      window.__hambaBagBadge = update;
      window.addEventListener('hamba:bag', update);
      link.append(badge);
    }
    return link;
  }).concat(isRunApp() ? [themeButton()] : []));
}

/**
 * Light or dark. Shows the look you'd switch to. In the shop it is the round button at the
 * top right, next to the account button; in Pluger Run it is the last item of the bottom bar.
 */
function themeButton({ top = false } = {}) {
  const button = el('button', { type: 'button', class: top ? 'theme-toggle' : 'tabbar__tab tabbar__theme' });
  const draw = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    button.replaceChildren(icon(ICONS[dark ? 'sun' : 'moon'], top ? 20 : 24), ...(top ? [] : [el('span', { text: dark ? 'Light' : 'Dark' })]));
    button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    button.setAttribute('aria-pressed', String(dark));
  };
  button.addEventListener('click', () => { toggleTheme(); draw(); });
  // The phone can change under the button (sunset, or the person's own settings): redraw
  // then too, and stop listening once this button is off the page.
  const onTheme = () => { if (button.isConnected) draw(); else document.removeEventListener('pluger:theme', onTheme); };
  document.addEventListener('pluger:theme', onTheme);
  draw();
  return button;
}
