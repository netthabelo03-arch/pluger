// #/shop/<id>: one shop's page for buyers, laid out like a storefront: cover
// and logo, "Checked by Pluger", a stats card, Follow and Share, then tabs for
// Products (types and sorting), Reviews (with the star breakdown) and About
// (the trust strip and a highlighted review).

import { getShop, shopListing, photoUrl } from '../market/api.js';
import { clipVideo } from '../market/clip.js';
import { shopStats, shopReviews, starsText } from '../market/reviews.js';
import { followedIds, setFollow, savedIds, setSaved } from '../market/saved.js';
import { shopInitials, shopCategories, sortShopProducts, bestSellerId, starBreakdown, highlightReview, adFor, SHOP_SORTS } from '../market/shop-page.js';
import { productCard, productPhoto } from '../market/ui.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el } from '../dom.js';
import { saveNext } from '../next.js';
import { cleanLink } from '../share.js';
import { salonPanels, boostBadges } from './salon.js';
import { runningSpecials, timeLeft } from '../market/specials.js';
import { specialPoster, specialButton } from './special.js';

const CHECK = '<svg viewBox="0 0 16 16" aria-hidden="true" width="14" height="14"><path d="M3 8.5l3 3 7-7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const SHARE = '<svg viewBox="0 0 24 24" aria-hidden="true" width="20" height="20"><path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const icon = (svg) => { const span = el('span', { class: 'icon' }); span.innerHTML = svg; return span; };
const monthYear = (iso) => new Date(iso).toLocaleDateString('en-ZA', { month: 'short', year: 'numeric' });

export function reviewCard(review, shopName) {
  return el('article', { class: 'review' }, [
    el('div', { class: 'review__head' }, [
      el('b', { class: 'review__who', text: review.reviewer_name || 'A Pluger buyer' }),
      el('span', { class: 'review__stars', 'aria-label': `${review.stars} out of 5 stars`, text: starsText(review.stars) }),
      el('span', { class: 'line__meta', text: `Verified buyer · ${new Date(review.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })}` }),
    ]),
    ...(review.comment ? [el('p', { class: 'body-text', text: review.comment })] : []),
    ...(review.seller_reply ? [el('p', { class: 'review__reply' }, [el('b', { text: `${shopName} answered: ` }), review.seller_reply])] : []),
  ]);
}

/** The top of every shop page: the shop's products drift across with short advert lines. Sellers cannot change it. */
/** Products for the live cover: each one with a photo, mixed, repeated to fill the strip. */
export function coverProducts(products, count = 10) {
  const list = products.filter((p) => p.photos?.[0]);
  if (!list.length) return [];
  let seed = 7; let last = -1;
  return Array.from({ length: count }, () => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    let pick = seed % list.length;
    if (list.length > 1 && pick === last) pick = (pick + 1) % list.length;
    last = pick; return list[pick];
  });
}

function cover(shop, products) {
  const items = coverProducts(products);
  if (!items.length) return el('div', { class: 'shop-cover shop-cover--plain', 'aria-hidden': 'true' });
  // A picture, then a short write-up about it, then the next product, and so on.
  const half = () => el('div', { class: 'live-strip__half' }, items.flatMap((p, i) => {
    const ad = adFor(i, p);
    return [
      el('div', { class: 'live-strip__photo' }, [productPhoto(p.photos[0], '')]),
      el('div', { class: `live-strip__ad live-strip__ad--${ad.style}` }, [el('span', { text: ad.text })]),
    ];
  }));
  return el('div', { class: 'shop-cover shop-cover--live', 'aria-hidden': 'true' }, [el('div', { class: 'live-strip' }, [half(), half()])]);
}

/** The seller's feature picture or video, next to the shop name. */
function feature(shop) {
  if (!shop.feature_path) return null;
  // Bigger screens only: on a phone it pushed the services and products too far down (and costs data).
  if (!window.matchMedia?.('(min-width: 760px)').matches) return null;
  if (shop.feature_kind === 'video') {
    const v = clipVideo(shop, { class: 'shop-feature__media', controls: '', 'aria-label': `${shop.name} video` });
    if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) v.removeAttribute('autoplay');
    return el('div', { class: 'shop-feature' }, [v]);
  }
  return el('div', { class: 'shop-feature' }, [el('img', { class: 'shop-feature__media', src: photoUrl(shop.feature_path), alt: `${shop.name}`, loading: 'lazy' })]);
}

function logo(shop) {
  if (shop.logo_path) return el('div', { class: 'shop-logo' }, [el('img', { src: photoUrl(shop.logo_path), alt: `${shop.name} logo` })]);
  return el('div', { class: 'shop-logo shop-logo--initials', 'aria-hidden': 'true', text: shopInitials(shop.name) });
}

export async function renderShop({ session, route, navigate }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), getShop(route.id).catch(() => null)]);
  const bar = topBar({ profile, session });
  if (!shop || (shop.status !== 'approved' && shop.owner_id !== session?.user?.id)) {
    return [bar, el('div', { class: 'empty' }, [
      el('h1', { class: 'empty__title', text: 'This shop is not open' }),
      el('p', { class: 'empty__text', text: 'It may be waiting for Pluger’s check, or it has closed.' }),
      el('a', { href: '#/search', class: 'button button--primary', text: 'Keep shopping' }),
    ]), tabBar('search')];
  }
  const userId = session?.user?.id ?? null;
  const [stats, products, reviews, followed, saved] = await Promise.all([
    shopStats(shop.id).catch(() => null),
    shopListing(shop.id).catch(() => []),
    shopReviews(shop.id, 50).catch(() => []),
    userId ? followedIds(userId).catch(() => []) : [],
    userId ? savedIds(userId).catch(() => []) : [],
  ]);
  const own = shop.owner_id === userId;
  const salon = shop.kind === 'salon' ? await salonPanels(shop, { userId, own }) : null;
  // This week's special: a poster on top, then the products on special in a row of their own.
  const special = shop.status === 'approved' ? (await runningSpecials()).find((s) => s.shop_id === shop.id) ?? null : null;
  const onSpecial = special ? products.filter((p) => p.special_pct) : [];
  const servicesOnSpecial = special && salon ? (salon.services ?? []).filter((s) => s.special_pct) : [];
  const posterPhoto = onSpecial.find((p) => p.photos?.[0])?.photos[0] ?? servicesOnSpecial.find((s) => s.photos?.[0])?.photos[0] ?? null;
  const specialTop = special ? specialButton({ id: 'shop-special', title: `Weekly special · ${special.percent}% off`, about: `${timeLeft(special)} · ends Sunday 23:59`, content: [
    specialPoster(shop, special, { photo: posterPhoto, count: onSpecial.length + servicesOnSpecial.length }),
    ...(onSpecial.length ? [
      el('div', { class: 'section-head' }, [el('h2', { class: 'section-title special-title' }, ['On special ', el('span', { text: 'this week' })]), el('span', { class: 'line__meta', text: 'Prices go back on Monday' })]),
      el('div', { class: 'grid' }, onSpecial.slice(0, 4).map(productCard)),
    ] : []),
    ...(servicesOnSpecial.length ? [el('p', { class: 'message message--success', text: `${servicesOnSpecial.length} service${servicesOnSpecial.length === 1 ? ' is' : 's are'} ${special.percent}% off this week: ${servicesOnSpecial.slice(0, 3).map((s) => s.name).join(', ')}${servicesOnSpecial.length > 3 ? ' and more' : ''}. Book before Sunday 23:59.` })] : []),
    ...(own ? [el('a', { href: '#/sell/special', class: 'text-link', text: 'Change your weekly special' })] : []),
  ] }) : [];
  const checked = shop.status === 'approved' && !shop.demo;
  const reviewCount = Number(stats?.reviews ?? reviews.length);
  const rating = Number(stats?.rating ?? 0);
  const needLogin = () => { saveNext(window.location.hash); navigate('#/signin'); };

  // ---- Stats card and Follow
  let followers = Number(stats?.followers ?? 0);
  let following = followed.includes(shop.id);
  const followersValue = el('b', { class: 'shop-stats__value' });
  const followersLabel = el('span', { class: 'shop-stats__label' });
  const follow = el('button', { type: 'button', 'aria-pressed': 'false' });
  const paintFollow = () => {
    follow.textContent = following ? 'Following' : 'Follow';
    follow.className = `button ${following ? 'button--quiet' : 'button--primary'} shop-actions__main`;
    follow.setAttribute('aria-pressed', String(following));
    followersValue.textContent = String(followers);
    followersLabel.textContent = followers === 1 ? 'follower' : 'followers';
  };
  paintFollow();
  follow.addEventListener('click', async () => {
    if (!userId) { needLogin(); return; }
    following = !following;
    followers += following ? 1 : -1;
    paintFollow();
    try { await setFollow(shop.id, userId, following); } catch { following = !following; followers += following ? 1 : -1; paintFollow(); }
  });
  const stat = (value, label) => el('div', { class: 'shop-stats__item' }, [value, label]);
  const statsCard = el('div', { class: 'shop-stats' }, [
    stat(el('b', { class: 'shop-stats__value', text: reviewCount ? `${rating.toFixed(1)} ★` : 'New' }), el('span', { class: 'shop-stats__label', text: reviewCount ? `${reviewCount} review${reviewCount === 1 ? '' : 's'}` : 'no reviews yet' })),
    stat(el('b', { class: 'shop-stats__value', text: String(stats?.delivered ?? 0) }), el('span', { class: 'shop-stats__label', text: 'delivered' })),
    stat(followersValue, followersLabel),
  ]);

  // ---- Share
  const shared = el('span', { class: 'line__meta', role: 'status' });
  const share = el('button', { type: 'button', class: 'button button--quiet shop-actions__share', 'aria-label': `Share ${shop.name}` }, [icon(SHARE)]);
  share.addEventListener('click', async () => {
    const url = cleanLink(`#/shop/${shop.id}`); // never the address bar: it can hold a sign-in code
    try {
      if (navigator.share) await navigator.share({ title: `${shop.name} on Pluger`, text: shop.about.slice(0, 120), url });
      else { await navigator.clipboard.writeText(url); shared.textContent = 'Link copied.'; }
    } catch { /* the share sheet was closed */ }
  });

  // ---- Products tab
  const types = shopCategories(products);
  let sort = 'popular';
  let type = '';
  const best = bestSellerId(products);
  const grid = el('div', { class: 'grid shop-grid' });
  const countLine = el('span', { class: 'line__meta' });
  const chips = el('div', { class: 'chips shop-chips', role: 'group', 'aria-label': 'Types' });
  function drawChips() {
    chips.replaceChildren(...[{ name: 'All', value: '' }, ...types.map((t) => ({ name: t.name, value: t.name }))].map((t) => {
      const b = el('button', { type: 'button', class: 'chip-link', 'aria-pressed': String(type === t.value), text: t.name });
      if (type === t.value) b.setAttribute('aria-current', 'true');
      b.addEventListener('click', () => { type = t.value; drawChips(); drawProducts(); });
      return b;
    }));
  }
  const sortSelect = el('select', { class: 'input input--small', 'aria-label': 'Sort products' }, SHOP_SORTS.map((s) => el('option', { value: s.id, text: s.name })));
  sortSelect.addEventListener('change', () => { sort = sortSelect.value; drawProducts(); });
  function drawProducts() {
    const list = sortShopProducts(products, sort, type);
    countLine.textContent = `${list.length} product${list.length === 1 ? '' : 's'}`;
    grid.replaceChildren(...list.map((p) => {
      let on = saved.includes(p.id);
      const heart = el('button', { type: 'button', class: 'card-heart', 'aria-label': `Save ${p.title}`, 'aria-pressed': String(on), text: on ? '♥' : '♡' });
      const paint = () => { heart.textContent = on ? '♥' : '♡'; heart.setAttribute('aria-pressed', String(on)); heart.classList.toggle('card-heart--on', on); };
      paint();
      heart.addEventListener('click', async () => {
        if (!userId) { needLogin(); return; }
        on = !on;
        paint();
        try {
          await setSaved(p.id, userId, on);
          if (on) saved.push(p.id); else saved.splice(saved.indexOf(p.id), 1);
        } catch { on = !on; paint(); }
      });
      return el('div', { class: 'card-wrap' }, [
        productCard(p),
        ...(p.id === best ? [el('span', { class: 'card-tag', text: 'Best seller' })] : []),
        ...(own ? [] : [heart]),
      ]);
    }));
  }
  if (types.length > 1) drawChips();
  drawProducts();
  const productsPanel = el('div', { class: 'stack' }, products.length ? [
    ...(types.length > 1 ? [chips] : []),
    el('div', { class: 'shop-sortbar' }, [countLine, sortSelect]),
    grid,
  ] : [el('p', { class: 'lead', text: own ? 'No products showing yet. Add them from Sell; each one shows here once Pluger approves it.' : 'Nothing for sale right now. Follow the shop to hear when something new is added.' })]);

  // ---- Reviews tab
  const reviewsPanel = el('div', { class: 'stack' }, reviews.length ? [
    el('div', { class: 'review-summary' }, [
      el('div', { class: 'review-summary__score' }, [
        el('b', { text: rating.toFixed(1) }),
        el('span', { class: 'review__stars', 'aria-hidden': 'true', text: starsText(rating) }),
        el('span', { class: 'line__meta', text: `${reviewCount} review${reviewCount === 1 ? '' : 's'}` }),
      ]),
      el('div', { class: 'review-summary__bars' }, starBreakdown(reviews).map((b) => el('div', { class: 'review-bar', 'aria-label': `${b.stars} stars: ${b.count}` }, [
        el('span', { 'aria-hidden': 'true', text: `${b.stars} ★` }),
        el('span', { class: 'review-bar__track', 'aria-hidden': 'true' }, [el('span', { class: 'review-bar__fill', style: `width:${b.percent}%` })]),
        el('span', { 'aria-hidden': 'true', text: String(b.count) }),
      ]))),
    ]),
    ...reviews.map((r) => reviewCard(r, shop.name)),
  ] : [el('p', { class: 'lead', text: 'No reviews yet. Buyers can review a shop once their order is delivered.' })]);

  // ---- About tab: trust strip and a highlighted review
  const highlight = highlightReview(reviews);
  const trustItem = (iconEl, title, line) => el('div', { class: 'trust-strip__item' }, [iconEl, el('b', { text: title }), el('span', { text: line })]);
  const aboutPanel = el('div', { class: 'stack' }, [
    el('div', { class: 'trust-strip' }, [
      ...(checked ? [trustItem(el('span', { class: 'trust-strip__icon trust-strip__icon--ok' }, [icon(CHECK)]), 'Checked', 'ID and a call by Pluger')] : []),
      trustItem(el('span', { class: 'trust-strip__icon trust-strip__icon--star', text: '★' }), reviewCount ? `${rating.toFixed(1)} rating` : 'New shop', reviewCount ? `${reviewCount} review${reviewCount === 1 ? '' : 's'}` : 'no reviews yet'),
      trustItem(el('span', { class: 'trust-strip__icon trust-strip__icon--count', text: String(stats?.delivered ?? 0) }), 'Delivered', stats?.since ? `since ${monthYear(stats.since)}` : 'orders'),
    ]),
    el('h2', { class: 'section-title', text: `About ${shop.name}` }),
    el('p', { class: 'body-text', text: shop.about }),
    el('p', { class: 'line__meta', text: salon ? `${[shop.area, shop.city].filter(Boolean).join(', ')}${stats?.since ? ` · On Pluger since ${monthYear(stats.since)}` : ''} · You go to the salon${shop.private_on ? ' or ask for a private session' : ''}. Products are delivered: delivery is arranged with the salon in the order messages.` : `Sends from ${shop.city}${stats?.since ? ` · On Pluger since ${monthYear(stats.since)}` : ''} · Delivery is arranged with the seller in the order messages.` }),
    ...(highlight ? [el('h2', { class: 'section-title', text: 'What buyers say' }), reviewCard(highlight, shop.name)] : []),
  ]);

  // ---- Tabs
  const panels = { services: salon?.panel, products: productsPanel, reviews: reviewsPanel, about: aboutPanel };
  const tabDefs = [...(salon ? [['services', 'Services', salon.count]] : []), ['products', 'Products', products.length], ['reviews', 'Reviews', reviewCount], ['about', 'About', null]];
  const panelBox = el('div', { class: 'shop-panel', role: 'tabpanel' });
  const tabs = tabDefs.map(([id, label, count]) => {
    const t = el('button', { type: 'button', role: 'tab', class: 'shop-tab', id: `shop-tab-${id}`, 'aria-selected': 'false' }, [label, ...(count === null ? [] : [el('span', { class: 'shop-tab__count', text: String(count) })])]);
    t.addEventListener('click', () => pick(id));
    return t;
  });
  function pick(id) {
    tabs.forEach((t, i) => t.setAttribute('aria-selected', String(tabDefs[i][0] === id)));
    panelBox.setAttribute('aria-labelledby', `shop-tab-${id}`);
    panelBox.replaceChildren(panels[id]);
  }
  pick(salon ? 'services' : 'products');

  return [
    bar,
    ...specialTop,
    el('section', { class: `shop-hero${shop.feature_path ? ' shop-hero--feature' : ''}` }, [
      cover(shop, products),
      el('div', { class: 'shop-hero__body' }, [
        logo(shop),
        el('div', { class: 'shop-hero__name' }, [
          el('h1', { class: 'title', text: shop.name }),
          ...(checked ? [el('span', { class: 'badge-checked' }, [icon(CHECK), 'Checked by Pluger'])] : []),
        ]),
        el('p', { class: 'line__meta', text: salon ? salon.line : `${shop.city}${stats?.since ? ` · On Pluger since ${monthYear(stats.since)}` : ''}` }),
        ...(salon && ['featured', 'premium'].includes(shop.plan) ? [el('span', { class: 'badge-featured', text: shop.plan === 'premium' ? 'Premium salon' : 'Featured salon' })] : []),
        ...boostBadges(shop),
        ...(shop.demo ? [el('p', { class: 'notice', text: 'Demo shop for trying Pluger, not a real seller.' })] : []),
        ...(shop.status !== 'approved' ? [el('p', { class: 'notice', text: 'Only you can see this page until Pluger approves your shop.' })] : []),
        el('div', { class: 'shop-actions' }, [
          ...(own ? [el('a', { href: '#/sell/shop', class: 'button button--quiet shop-actions__main', text: 'Edit your shop' })] : [follow]),
          share,
        ]),
        shared,
        el('p', { class: 'body-text shop-hero__about', text: shop.about }),
      ]),
      ...[feature(shop)].filter(Boolean),
    ]),
    el('div', { class: 'shop-tabs', role: 'tablist', 'aria-label': shop.name }, tabs),
    panelBox,
    tabBar(shop.kind === 'salon' ? 'salons' : 'home'),
  ];
}
