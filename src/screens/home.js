// Home, as in the Pluger screens. In Sprint 0 there are no shops yet, so it
// shows what is coming and invites people to join (or, for sellers, to get ready).

import { specialsRow } from './special.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar, demoStrip, displayName } from '../shell.js';
import { greeting as greetingFor, nextTurn, GREETING_EVERY_MS } from '../greetings.js';
import { el, icon } from '../dom.js';
import { listProducts } from '../market/api.js';
import { CATEGORIES } from '../market/catalog.js';
import { productGrid, sampleNote } from '../market/ui.js';
import { isDemo } from '../auth/api.js';
import { listSalons, listBoosted, myBookings } from '../market/salon.js';
import { salonRow, boostRow, premiumBanner, reminderBox } from './salon.js';

const SEARCH_ICON = '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>';

/** The two feature cards under the search box. */
export function featureCards() {
  return [
    { title: 'Studio', about: 'Vote on member designs', href: '#/studio' },
    { title: 'Run safe', about: 'Crews, safe routes, SOS', href: '#/run' },
  ];
}

/** What the empty "New in" section says, by who is looking. */
export function emptyState(session, profile) {
  if (!session) {
    return {
      heading: 'The first shops open soon',
      text: 'Local sneaker, fashion, beauty and craft brands, all in one place. Join now and be first in.',
      action: { href: '#/signup', text: 'Create a free account' },
    };
  }
  if (profile?.role === 'seller') {
    return {
      heading: 'Open your shop',
      text: 'Apply to sell, add your products with photos, and go live once Pluger approves your shop.',
      action: { href: '#/sell', text: 'Go to Sell' },
    };
  }
  return {
    heading: 'No products yet',
    text: 'The first shops open soon. Want to sell too? Open a shop from the Sell tab.',
    action: { href: '#/sell', text: 'Open a shop' },
  };
}

export async function renderHome({ session }) {
  const [{ profile }, latest, salons, boosted, bookings] = await Promise.all([
    loadViewer(session),
    listProducts({ sort: 'popular' }, 4).catch(() => []),
    listSalons().catch(() => []),
    listBoosted().catch(() => []),
    session ? myBookings(session.user.id).catch(() => []) : [],
  ]);

  const search = el('a', { href: '#/search', class: 'search search--link' }, [
    icon(SEARCH_ICON, 18),
    el('span', { text: 'Search sneakers, beauty, salons' }),
  ]);
  const chips = el('div', { class: 'chips' }, CATEGORIES.filter((c) => c.id !== 'other').slice(0, 8).map((c) => el('a', { href: `#/search/${c.id}`, class: 'chip-link', text: c.name })));

  const cards = el('div', { class: 'feature-cards' }, featureCards().map((card) => el('a', { href: card.href, class: 'feature-card' }, [
    el('b', { class: 'feature-card__title', text: card.title }),
    el('span', { class: 'feature-card__about', text: card.about }),
  ])));

  const empty = emptyState(session, profile);
  const specials = await specialsRow().catch(() => []);
  // A greeting in one of South Africa's languages, for the time of day, on one line. It starts
  // with the next language each visit, then moves through the whole list, one every 3 seconds.
  // Only the Tshivenḓa greeting is signed: "Ndi matsheloni @ (stick) Masigwena".
  const who = session ? displayName(profile, session) : '';
  const helloBox = el('p', { class: 'greet', 'aria-live': 'off' });
  const showHello = (turn) => {
    const hello = greetingFor({ name: who, turn });
    helloBox.className = hello.signed ? 'greet greet--signed' : 'greet';
    helloBox.dataset.lang = hello.id;
    helloBox.title = [hello.language, hello.meaning].filter(Boolean).join(' · ');
    helloBox.replaceChildren(
      el('span', { class: 'greet__line', text: hello.signed ? hello.line.replace(/\.$/, '') : hello.line }),
      ...(hello.signed ? [' ', el('span', { class: 'greet__from' }, ['@ ', stickIcon(), ' Masigwena'])] : []),
    );
  };
  let helloTurn = nextTurn();
  showHello(helloTurn);
  let helloSeen = false;
  const helloTimer = setInterval(() => {
    // Stop once Home has been left (the line is no longer on the page).
    if (helloBox.isConnected) helloSeen = true;
    else if (helloSeen) return clearInterval(helloTimer);
    else return;
    helloTurn += 1;
    showHello(helloTurn);
  }, GREETING_EVERY_MS);
  const greeting = session ? helloBox : el('div', { class: 'stack' }, [el('h1', { class: 'hero', text: 'Local brands. Your streets.' }), helloBox]);

  return [
    topBar({ profile, session }),
    ...demoStrip(),
    greeting,
    ...[reminderBox(bookings)].filter(Boolean),
    search,
    chips,
    ...[premiumBanner([...salons, ...boosted])].filter(Boolean),
    cards,
    ...specials,
    ...boostRow(boosted),
    ...salonRow(salons),
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: 'Popular now' }), ...(latest.length ? [el('a', { href: '#/search', class: 'see-all', text: 'See all' })] : [])]),
    ...(latest.length ? [productGrid(latest), ...sampleNote(isDemo())] : [el('div', { class: 'empty' }, [
      el('h3', { class: 'empty__title', text: empty.heading }),
      el('p', { class: 'empty__text', text: empty.text }),
      el('a', { href: empty.action.href, class: 'button button--primary', text: empty.action.text }),
    ])]),
    ...(!session ? [el('a', { href: '#/signup', class: 'button button--quiet', text: 'Create a free account' })] : []),
    el('p', { class: 'footer-links' }, [el('a', { href: '#/terms', text: 'Terms' }), ' · ', el('a', { href: '#/returns', text: 'Returns' }), ' · ', el('a', { href: '#/privacy', text: 'Privacy' })]),
    tabBar('home'),
  ];
}

/** A small bare stick with twigs, drawn in the text colour so it sits in the line with no background. */
function stickIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'greet__stick');
  svg.setAttribute('aria-hidden', 'true');
  const stroke = (d, width) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', String(width));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  };
  svg.append(
    stroke('M3 20.5 C9 16.5 16 11 21.5 4.5', 2.6),
    stroke('M12.6 12.4 C13.4 9 14 6 14.6 2', 1.5),
    stroke('M13.5 7.6 L10.8 5', 1.3),
    stroke('M9.6 17.6 C11 17 12.4 17 13.4 17.2 M12 17.1 L14 20', 1.3),
  );
  return svg;
}
