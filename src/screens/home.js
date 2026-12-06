// The Shop tab: the first page after log in. Products only; salons have their own tab.

import { specialsRow } from './special.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar, demoStrip } from '../shell.js';
import { greetingLine } from './greet.js';
import { el, icon } from '../dom.js';
import { listProducts } from '../market/api.js';
import { CATEGORIES } from '../market/catalog.js';
import { productGrid, sampleNote } from '../market/ui.js';
import { isDemo } from '../auth/api.js';
import { quickly } from '../quick.js';
import { listBoosted } from '../market/salon.js';
import { boostRow, premiumBanner } from './salon.js';

const SEARCH_ICON = '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>';

/** The feature card under the categories. Run safe is not here: it is only in the Pluger Run app. */
export function featureCards() {
  return [
    { title: 'Studio', about: 'Vote on member designs', href: '#/studio' },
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
  // Nothing here waits for the database: the page shows at once with the products seen last
  // time, and each part is filled in or refreshed when its answer arrives.
  const { profile } = await loadViewer(session);
  const slot = () => el('div', { class: 'slot' });
  const specialsSlot = slot();
  const advertSlot = slot();
  const boostSlot = slot();
  const productsSlot = slot();
  specialsRow({ salons: false }).then((nodes) => specialsSlot.replaceChildren(...nodes)).catch(() => {});
  listBoosted().then((all) => {
    const boosted = all.filter((s) => s.kind !== 'salon');
    advertSlot.replaceChildren(...[premiumBanner(boosted)].filter(Boolean));
    boostSlot.replaceChildren(...boostRow(boosted));
  }).catch(() => {});

  const search = el('a', { href: '#/search', class: 'search search--link' }, [
    icon(SEARCH_ICON, 18),
    el('span', { text: 'Search products' }),
  ]);
  const chips = el('div', { class: 'chips' }, CATEGORIES.filter((c) => c.id !== 'other').slice(0, 8).map((c) => el('a', { href: `#/search/${c.id}`, class: 'chip-link', text: c.name })));

  const cards = el('div', { class: 'feature-cards' }, featureCards().map((card) => el('a', { href: card.href, class: 'feature-card feature-card--wide' }, [
    el('b', { class: 'feature-card__title', text: card.title }),
    el('span', { class: 'feature-card__about', text: card.about }),
  ])));

  const empty = emptyState(session, profile);
  const helloBox = greetingLine(session, profile);
  const greeting = session ? helloBox : el('div', { class: 'stack' }, [el('h1', { class: 'hero', text: 'Local brands. Your streets.' }), helloBox]);

  function drawProducts(list, fresh) {
    if (list?.length) return productsSlot.replaceChildren(productGrid(list), ...sampleNote(isDemo()));
    // Nothing kept and nothing loaded yet: say so. An empty shop is only said once the fresh answer is in.
    if (!fresh) return productsSlot.replaceChildren(el('p', { class: 'lead', role: 'status', text: 'Loading products…' }));
    return productsSlot.replaceChildren(el('div', { class: 'empty' }, [
      el('h3', { class: 'empty__title', text: empty.heading }),
      el('p', { class: 'empty__text', text: empty.text }),
      el('a', { href: empty.action.href, class: 'button button--primary', text: empty.action.text }),
    ]));
  }
  drawProducts(null, false);
  quickly(isDemo() ? 'demo.home.products' : 'home.products', () => listProducts({ sort: 'popular' }, 8), (list, fresh) => drawProducts(list ?? [], fresh));

  return [
    topBar({ profile, session }),
    ...demoStrip(),
    greeting,
    search,
    chips,
    specialsSlot,
    advertSlot,
    cards,
    boostSlot,
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: 'Popular now' }), el('a', { href: '#/search', class: 'see-all', text: 'See all' })]),
    productsSlot,
    ...(!session ? [el('a', { href: '#/signup', class: 'button button--quiet', text: 'Create a free account' })] : []),
    el('p', { class: 'footer-links' }, [el('a', { href: '#/terms', text: 'Terms' }), ' · ', el('a', { href: '#/returns', text: 'Returns' }), ' · ', el('a', { href: '#/privacy', text: 'Privacy' })]),
    tabBar('home'),
  ];
}
