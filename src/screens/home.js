// The Shop tab: the first page after log in. Products only; salons have their own tab.

import { specialsRow } from './special.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar, demoStrip } from '../shell.js';
import { greetingLine } from './greet.js';
import { el, icon } from '../dom.js';
import { runAddress } from '../mode.js';
import { listProducts } from '../market/api.js';
import { CATEGORIES } from '../market/catalog.js';
import { productGrid, sampleNote } from '../market/ui.js';
import { isDemo } from '../auth/api.js';
import { listBoosted } from '../market/salon.js';
import { boostRow, premiumBanner } from './salon.js';

const SEARCH_ICON = '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>';

/** The two feature cards under the search box. */
export function featureCards() {
  return [
    { title: 'Studio', about: 'Vote on member designs', href: '#/studio' },
    // Run safe opens in its own app, Pluger Run (there it asks to be put on the phone).
    { title: 'Run safe', about: 'Opens the Pluger Run app', href: runAddress() },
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
  // Products only: salons have their own tab (screens/salons.js).
  const [{ profile }, latest, boostedAll, specials] = await Promise.all([
    loadViewer(session),
    listProducts({ sort: 'popular' }, 8).catch(() => []),
    listBoosted().catch(() => []),
    specialsRow({ salons: false }).catch(() => []),
  ]);
  const boosted = boostedAll.filter((s) => s.kind !== 'salon');

  const search = el('a', { href: '#/search', class: 'search search--link' }, [
    icon(SEARCH_ICON, 18),
    el('span', { text: 'Search products' }),
  ]);
  const chips = el('div', { class: 'chips' }, CATEGORIES.filter((c) => c.id !== 'other').slice(0, 8).map((c) => el('a', { href: `#/search/${c.id}`, class: 'chip-link', text: c.name })));

  const cards = el('div', { class: 'feature-cards' }, featureCards().map((card) => el('a', { href: card.href, class: 'feature-card' }, [
    el('b', { class: 'feature-card__title', text: card.title }),
    el('span', { class: 'feature-card__about', text: card.about }),
  ])));

  const empty = emptyState(session, profile);
  const helloBox = greetingLine(session, profile);
  const greeting = session ? helloBox : el('div', { class: 'stack' }, [el('h1', { class: 'hero', text: 'Local brands. Your streets.' }), helloBox]);

  return [
    topBar({ profile, session }),
    ...demoStrip(),
    greeting,
    search,
    chips,
    ...specials,
    ...[premiumBanner(boosted)].filter(Boolean),
    cards,
    ...boostRow(boosted),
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
