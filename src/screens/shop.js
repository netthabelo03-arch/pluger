// #/shop/<id>: one shop's page for buyers: about, where it sends from, how
// long it has been on Pluger, delivered orders, rating, reviews and products.

import { getShop, shopListing } from '../market/api.js';
import { shopStats, shopReviews, ratingText, starsText, shopFacts } from '../market/reviews.js';
import { productGrid } from '../market/ui.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el } from '../dom.js';

export function reviewCard(review, shopName) {
  return el('article', { class: 'review' }, [
    el('div', { class: 'review__head' }, [
      el('span', { class: 'review__stars', 'aria-label': `${review.stars} out of 5 stars`, text: starsText(review.stars) }),
      el('span', { class: 'line__meta', text: `Verified buyer · ${new Date(review.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}` }),
    ]),
    ...(review.comment ? [el('p', { class: 'body-text', text: review.comment })] : []),
    ...(review.seller_reply ? [el('p', { class: 'review__reply' }, [el('b', { text: `${shopName} answered: ` }), review.seller_reply])] : []),
  ]);
}

export async function renderShop({ session, route }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), getShop(route.id).catch(() => null)]);
  const bar = topBar({ profile, session });
  if (!shop || (shop.status !== 'approved' && shop.owner_id !== session?.user?.id)) {
    return [bar, el('div', { class: 'empty' }, [
      el('h1', { class: 'empty__title', text: 'This shop is not open' }),
      el('p', { class: 'empty__text', text: 'It may be waiting for Pluger’s check, or it has closed.' }),
      el('a', { href: '#/search', class: 'button button--primary', text: 'Keep shopping' }),
    ]), tabBar('search')];
  }
  const [stats, products, reviews] = await Promise.all([
    shopStats(shop.id).catch(() => null),
    shopListing(shop.id).catch(() => []),
    shopReviews(shop.id, 20).catch(() => []),
  ]);
  const own = shop.owner_id === session?.user?.id;
  return [
    bar,
    el('section', { class: 'shop-head' }, [
      el('h1', { class: 'title', text: shop.name }),
      el('p', { class: 'shop-head__rating', text: ratingText(stats) }),
      el('p', { class: 'line__meta', text: `Sends from ${shop.city}` }),
      el('p', { class: 'line__meta', text: shopFacts(stats) }),
      ...(shop.demo ? [el('p', { class: 'notice', text: 'Demo shop for trying Pluger, not a real seller.' })] : []),
      ...(shop.status !== 'approved' ? [el('p', { class: 'notice', text: 'Only you can see this page until Pluger approves your shop.' })] : []),
      el('p', { class: 'body-text', text: shop.about }),
      ...(own ? [el('a', { href: '#/sell/shop', class: 'button button--quiet', text: 'Edit your shop' })] : []),
    ]),
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: `Products (${products.length})` })]),
    products.length ? productGrid(products) : el('p', { class: 'lead', text: 'Nothing for sale right now.' }),
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: `Reviews (${stats?.reviews ?? reviews.length})` })]),
    ...(reviews.length
      ? reviews.map((r) => reviewCard(r, shop.name))
      : [el('p', { class: 'lead', text: 'No reviews yet. Buyers can review a shop once their order is delivered.' })]),
    tabBar('search'),
  ];
}
