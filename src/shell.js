// The frame around every screen: the bar at the top (logo, and Log in or the
// menu button) and the tab bar at the bottom, as in the Pluger screens.

import { toggleTheme } from './theme.js';
import { el, icon, brand, whileBusy } from './dom.js';
import { isDemo, signOut } from './auth/api.js';
import { friendlyAuthError } from './auth/errors.js';
import { loadViewer } from './viewer.js';
import { readBag, bagCount } from './market/bag.js';

const ICONS = {
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"></path>',
  search: '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>',
  bag: '<path d="M5 8h14l-1 12H6z"></path><path d="M9 8V6a3 3 0 0 1 6 0v2"></path>',
  orders: '<path d="M3 7l9-4 9 4v10l-9 4-9-4z"></path><path d="M3 7l9 4 9-4M12 11v10"></path>',
  sell: '<path d="M4 9l1-5h14l1 5"></path><path d="M4 9h16v11H4z"></path><path d="M10 20v-6h4v6"></path>',
  sun: '<circle cx="12" cy="12" r="4"></circle><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"></path>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"></path>',
};

/**
 * The tabs at the bottom. Tabs for features still to come are shown greyed
 * out (href null), so the layout people learn now stays the same as they arrive.
 * @returns {{ id: string, text: string, href: string | null, sprint?: number }[]}
 */
export function tabs() {
  return [
    { id: 'home', text: 'Home', href: '#/' },
    { id: 'search', text: 'Search', href: '#/search' },
    { id: 'bag', text: 'Bag', href: '#/bag' },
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

/** The letter in the round account button. */
export function initial(profile, session) {
  return displayName(profile, session).charAt(0).toUpperCase() || '?';
}

/**
 * The links in the account menu, above Log out. Admins also get Admin.
 * @returns {{ href: string, text: string }[]}
 */
export function menuLinks(profile, admin) {
  const links = [{ href: '#/profile', text: 'Profile' }];
  // "My shop" only for people who chose "Shop and sell" in their profile.
  if (profile?.role === 'seller' && profile.shop_kind === 'salon') {
    // A salon gets its own menu: only what a salon uses.
    links.push(
      { href: '#/sell', text: 'My salon' },
      { href: '#/sell/bookings', text: 'Bookings' },
      { href: '#/sell/service/new', text: 'Add product or service' },
      { href: '#/sell/salon', text: 'Services, stylists, hours' },
      { href: '#/sell/details', text: 'Salon details' },
      { href: '#/sell/plan', text: 'Advert plan' },
      { href: '#/sell/shop', text: 'Salon page look' },
      { href: '#/sell/wallet', text: 'Wallet' },
    );
  } else if (profile?.role === 'seller') links.push({ href: '#/sell', text: 'My shop' }, { href: '#/sell/wallet', text: 'Wallet' });
  links.push({ href: '#/orders', text: 'My orders' }, { href: '#/bookings', text: 'My bookings' }, { href: '#/saved', text: 'Saved' });
  links.push(
    { href: '#/studio', text: 'Studio' },
    { href: '#/run', text: 'Run safe' },
  );
  if (admin === true) links.push({ href: '#/admin', text: 'Admin' });
  return links;
}

/** The page a menu link points to, or a page inside it (#/sell for #/sell/orders). */
const matches = (href) => window.location.hash === href || (href !== '#/' && window.location.hash.startsWith(`${href}/`));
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

/**
 * On laptops the account menu sits on the left of every signed-in screen,
 * always open (app.js adds it; CSS shows it from 1024 px wide, where the
 * round button's dropdown is hidden).
 */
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
      el('span', { text: session.user?.email ?? '' }),
    ]),
    el('div', { class: 'side-nav__items' }, menuLinks(profile, admin === true).map(({ href, text }, _i, all) => {
      const link = el('a', { href, class: 'user-menu__item', text });
      if (isCurrent(href, all.map((l) => l.href))) link.setAttribute('aria-current', 'page');
      return link;
    })),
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
    return el('header', { class: 'topbar' }, [brand(), el('a', { href: '#/signin', class: 'button button--primary button--small', text: 'Log in' })]);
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
    items.replaceChildren(...menuLinks(profile, isAdmin).map(({ href, text }, _i, all) => {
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

  return el('header', { class: 'topbar' }, [brand(), menu]);
}

/** A strip saying accounts are demo accounts, while Supabase is not connected. */
export function demoStrip() {
  if (!isDemo()) return [];
  return [el('p', { class: 'demo-strip', role: 'note', text: 'Demo mode: accounts are kept only in this browser until Pluger is connected to its database.' })];
}

/** The tab bar at the bottom, with the current tab marked. */
export function tabBar(current) {
  return el('nav', { class: 'tabbar', 'aria-label': 'Main' }, tabs().map((tab) => {
    const content = [icon(ICONS[tab.id], 24), el('span', { text: tab.text })];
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
  }).concat(themeButton()));
}

/** Light or dark, the last item of the bottom bar. Shows the look you'd switch to. */
function themeButton() {
  const button = el('button', { type: 'button', class: 'tabbar__tab tabbar__theme' });
  const draw = () => {
    const dark = document.documentElement.dataset.theme === 'dark';
    button.replaceChildren(icon(ICONS[dark ? 'sun' : 'moon'], 24), el('span', { text: dark ? 'Light' : 'Dark' }));
    button.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    button.setAttribute('aria-pressed', String(dark));
  };
  button.addEventListener('click', () => { toggleTheme(); draw(); });
  draw();
  return button;
}
