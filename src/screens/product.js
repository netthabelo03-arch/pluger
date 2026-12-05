// One product: photos, price, shop, stock, and Add to bag.

import { getProduct, countView } from '../market/api.js';
import { addToBag, readBag, writeBag, bagCount, MAX_PER_ITEM } from '../market/bag.js';
import { needsChoice, choiceStock, hasChoiceStock } from '../market/options.js';
import { formatRand, DELIVERY_NOTE } from '../market/money.js';
import { categoryLabel } from '../market/catalog.js';
import { PRODUCT_STATUS } from '../market/review.js';
import { productPhoto, stepper } from '../market/ui.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox } from '../dom.js';
import { shopStats, ratingText, productReviews, averageStars, starsText } from '../market/reviews.js';
import { reviewCard } from './shop.js';
import { savedIds, setSaved } from '../market/saved.js';
import { saveNext } from '../next.js';

export async function renderProduct({ session, route, navigate }) {
  const [{ profile }, product] = await Promise.all([loadViewer(session), getProduct(route.id, session?.user?.id ?? null)]);
  const bar = topBar({ profile, session });
  if (!product) {
    return [bar, el('div', { class: 'empty' }, [
      el('h1', { class: 'empty__title', text: 'This product is not available' }),
      el('p', { class: 'empty__text', text: 'It may have sold out for good or been taken down by the shop.' }),
      el('a', { href: '#/search', class: 'button button--primary', text: 'Keep shopping' }),
    ]), tabBar('search')];
  }

  const own = product.shop?.owner_id && product.shop.owner_id === session?.user?.id;
  const rating = el('span', { class: 'shop-box__rating', text: '' });
  shopStats(product.shop_id).then((stats) => { rating.textContent = ratingText(stats); }).catch(() => {});

  // Product reviews: a short score under the price, and every review under the product.
  const productScore = el('a', { class: 'product-score', href: '#product-reviews' });
  productScore.hidden = true;
  productScore.addEventListener('click', (event) => { event.preventDefault(); reviewsBox.scrollIntoView({ behavior: 'smooth' }); });
  const reviewsBox = el('section', { class: 'stack product-reviews', id: 'product-reviews', 'aria-label': 'Product reviews' }, [
    el('h2', { class: 'section-title', text: 'Product reviews' }),
    el('p', { class: 'line__meta', text: 'Loading reviews…' }),
  ]);
  const FIRST = 3;
  function firstReviews(list) {
    const cards = list.map((r) => reviewCard(r, product.shop?.name ?? 'The shop'));
    if (cards.length <= FIRST) return cards;
    const more = el('button', { type: 'button', class: 'button button--quiet button--small', text: `Show all ${cards.length} reviews` });
    const rest = cards.slice(FIRST);
    rest.forEach((c) => { c.hidden = true; });
    more.addEventListener('click', () => { rest.forEach((c) => { c.hidden = false; }); more.remove(); });
    return [...cards, more];
  }
  productReviews(product.id).then((list) => {
    const avg = averageStars(list);
    if (avg !== null) {
      productScore.textContent = `${starsText(Math.round(avg))} ${avg.toFixed(1)} · ${list.length} review${list.length === 1 ? '' : 's'}`;
      productScore.hidden = false;
    }
    reviewsBox.replaceChildren(
      el('h2', { class: 'section-title', text: list.length ? `Product reviews (${list.length})` : 'Product reviews' }),
      ...(list.length
        ? [el('p', { class: 'review-summary__line' }, [el('b', { text: avg.toFixed(1) }), ` ${starsText(Math.round(avg))} from ${list.length} buyer${list.length === 1 ? '' : 's'}`]), ...firstReviews(list)]
        : [el('p', { class: 'line__meta', text: 'No reviews for this product yet. Buyers can review it once their order is delivered.' })]),
    );
  }).catch(() => { reviewsBox.hidden = true; });
  // Counts towards "Most popular" (once a day per person, never the shop's owner).
  if (!own && product.status === 'approved') countView(product.id, session?.user?.id ?? null);
  // Photos: swipe, or use the arrows or dots, to see each side of the product.
  const SIDE_NAMES = { front: 'Front', back: 'Back', left: 'Left side', right: 'Right side' };
  const paths = product.photos?.length ? product.photos : [''];
  const sideOf = (i) => SIDE_NAMES[product.photo_sides?.[i]] ?? `Photo ${i + 1}`;
  const photos = paths.map((path, i) => el('div', { class: 'gallery__item' }, [productPhoto(path, `${product.title}: ${sideOf(i).toLowerCase()}`, { large: true })]));
  const track = el('div', { class: 'gallery', tabindex: '0', 'aria-label': `Photos of ${product.title}. Swipe or use the arrow keys.` }, photos);
  let current = 0;
  const caption = el('span', { class: 'gallery__caption', 'aria-live': 'polite' });
  const dots = paths.map((_, i) => {
    const d = el('button', { type: 'button', class: 'gallery__dot', 'aria-label': `Show ${sideOf(i).toLowerCase()}` });
    d.addEventListener('click', () => go(i));
    return d;
  });
  const prev = el('button', { type: 'button', class: 'gallery__arrow gallery__arrow--prev', 'aria-label': 'Previous photo', text: '‹' });
  const next = el('button', { type: 'button', class: 'gallery__arrow gallery__arrow--next', 'aria-label': 'Next photo', text: '›' });
  // Every photo as a small picture under the big one, so buyers see them all at a glance.
  const thumbs = paths.map((path, i) => {
    const t = el('button', { type: 'button', class: 'gallery__thumb', 'aria-label': `Show ${sideOf(i).toLowerCase()}` }, [productPhoto(path, '')]);
    t.addEventListener('click', () => go(i));
    return t;
  });
  function show(i) {
    current = i;
    dots.forEach((d, j) => d.setAttribute('aria-current', String(j === i)));
    thumbs.forEach((t, j) => t.setAttribute('aria-current', String(j === i)));
    caption.textContent = paths.length > 1 ? `${sideOf(i)} · ${i + 1} of ${paths.length}` : '';
    prev.hidden = i === 0;
    next.hidden = i === paths.length - 1;
  }
  function go(i) {
    const to = Math.max(0, Math.min(paths.length - 1, i));
    track.scrollTo({ left: to * track.clientWidth, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    show(to);
  }
  prev.addEventListener('click', () => go(current - 1));
  next.addEventListener('click', () => go(current + 1));
  track.addEventListener('scroll', () => { const i = Math.round(track.scrollLeft / Math.max(1, track.clientWidth)); if (i !== current) show(i); }, { passive: true });
  track.addEventListener('keydown', (event) => {
    if (event.key === 'ArrowRight') { event.preventDefault(); go(current + 1); }
    if (event.key === 'ArrowLeft') { event.preventDefault(); go(current - 1); }
  });
  show(0);
  const gallery = el('div', { class: 'gallery-wrap' }, [
    track,
    ...(paths.length > 1 ? [prev, next, el('div', { class: 'gallery__bar' }, [el('div', { class: 'gallery__thumbs' }, thumbs), caption])] : []),
  ]);

  const message = messageBox();
  const inBag = () => readBag().filter((i) => i.productId === product.id).reduce((n, i) => n + i.qty, 0);
  // Size or option: the buyer picks one before adding to the bag.
  const choices = needsChoice(product) ? product.options : null;
  let choice = null;
  const pickError = el('p', { class: 'field__error', role: 'alert' });
  pickError.hidden = true;
  const choiceButtons = (choices?.values ?? []).map((value) => {
    const gone = choiceStock(product, value) === 0;
    const b = el('button', { type: 'button', class: gone ? 'size-chip size-chip--gone' : 'size-chip', 'aria-pressed': 'false', text: value, ...(gone ? { 'aria-label': `${value}, sold out`, title: 'Sold out', disabled: '' } : {}) });
    b.addEventListener('click', () => {
      choice = choice === value ? null : value; // tap the chosen size again to unselect it
      choiceButtons.forEach((x) => x.setAttribute('aria-pressed', String(x === b && choice !== null)));
      pickError.hidden = true;
      draw();
    });
    return b;
  });
  const picker = choices ? el('div', { class: 'size-picker' }, [
    el('span', { class: 'field__label', id: 'pick-label', text: `${choices.label}${choice ? '' : ': choose one'}` }),
    el('div', { class: 'size-chips', role: 'group', 'aria-labelledby': 'pick-label' }, choiceButtons),
    pickError,
  ]) : null;
  let qty = 1;
  const holder = el('div');
  const add = el('button', { type: 'button', class: 'button button--primary' });
  const view = el('a', { href: '#/bag', class: 'button button--quiet', text: 'View bag' });
  view.hidden = inBag() === 0;

  const inBagChoice = () => readBag().filter((i) => i.productId === product.id && (i.choice ?? null) === choice).reduce((n, i) => n + i.qty, 0);
  function draw() {
    const room = Math.max(0, Math.min(Math.min(product.stock, MAX_PER_ITEM) - inBag(), choiceStock(product, choice) - inBagChoice()));
    qty = Math.max(1, Math.min(qty, room || 1));
    add.textContent = product.stock === 0 ? 'Sold out' : room === 0 ? 'All in your bag' : `Add ${qty}${choice ? ` (${choices.label.toLowerCase()} ${choice})` : ''} to bag · ${formatRand(product.price_cents * qty)}`;
    const left = choice ? choiceStock(product, choice) : 0;
    if (picker) picker.querySelector('#pick-label').textContent = choice ? `${choices.label}: ${choice}${hasChoiceStock(product) && left <= 3 ? ` (only ${left} left)` : ''}` : `${choices.label}: choose one`;
    add.disabled = product.stock === 0 || room === 0 || own;
    holder.replaceChildren(...(product.stock > 0 && room > 0 ? [stepper({ value: qty, max: room, label: product.title, onChange: (n) => { qty = Math.max(1, n); draw(); } })] : []));
  }
  add.addEventListener('click', () => {
    if (choices && !choice) { pickError.textContent = `Choose a ${choices.label.toLowerCase()} first.`; pickError.hidden = false; return; }
    const result = addToBag(readBag(), product, qty, choice);
    if (result.added === 0) {
      message.show(`You already have the most you can add (${result.limit}).`);
    } else {
      writeBag(result.items);
      message.clear();
      addedToast(product.title, `${choice ? `${choices.label} ${choice} · ` : ''}${result.added} added · ${bagCount()} in your bag`);
      view.hidden = false;
      // Clear the choice so the button is ready for the next one.
      choice = null;
      choiceButtons.forEach((x) => x.setAttribute('aria-pressed', 'false'));
    }
    qty = 1;
    draw();
  });
  draw();

  // Save for later (a heart). Signed-out people are asked to log in first.
  const heart = el('button', { type: 'button', class: 'save-button', 'aria-pressed': 'false', text: '♡ Save' });
  let saved = false;
  const paintHeart = () => { heart.textContent = saved ? '♥ Saved' : '♡ Save'; heart.setAttribute('aria-pressed', String(saved)); heart.classList.toggle('save-button--on', saved); };
  if (session) savedIds(session.user.id).then((ids) => { saved = ids.includes(product.id); paintHeart(); }).catch(() => {});
  heart.addEventListener('click', async () => {
    if (!session) { saveNext(window.location.hash); navigate('#/signin'); return; }
    saved = !saved;
    paintHeart();
    try { await setSaved(product.id, session.user.id, saved); } catch (e) { saved = !saved; paintHeart(); message.show(e?.message ?? 'Could not save. Try again.'); }
  });

  const stockText = product.stock === 0 ? 'Sold out' : product.stock <= 3 ? `Only ${product.stock} left` : 'In stock';

  return [
    bar,
    el('div', { class: 'product-media' }, [gallery, reviewsBox]),
    el('div', { class: 'stack' }, [
      ...(product.hidden ? [el('p', { class: 'notice', text: 'Hidden: only you can see this product.' })] : []),
      ...(product.shop?.status !== 'approved' ? [el('p', { class: 'notice', text: 'Your shop is not approved yet, so shoppers cannot see this.' })] : []),
      ...(own && product.status && product.status !== 'approved' ? [el('p', { class: 'notice', text: `${PRODUCT_STATUS[product.status].tag}${product.status === 'rejected' && product.review_note ? `: ${product.review_note}` : ''}. ${PRODUCT_STATUS[product.status].about}` })] : []),
      el('p', { class: 'eyebrow', text: categoryLabel(product) }),
      el('div', { class: 'title-row' }, [el('h1', { class: 'title', text: product.title }), ...(own ? [] : [heart])]),
      product.special_pct
        ? el('p', { class: 'price' }, [el('span', { class: 'special-price', text: formatRand(product.price_cents) }), ' ', el('s', { class: 'was-price', text: formatRand(product.was_cents) }), ' ', el('span', { class: 'tag tag--special', text: `−${product.special_pct}% this week` })])
        : el('p', { class: 'price', text: formatRand(product.price_cents) }),
      productScore,
      el('p', { class: product.stock === 0 ? 'stock stock--out' : product.stock <= 3 ? 'stock stock--low' : 'stock', text: stockText }),
    ]),
    el('div', { class: 'stack' }, [...(picker && product.stock > 0 && !own ? [picker] : []), ...(picker && own ? [el('p', { class: 'line__meta', text: `${choices.label}s: ${choices.values.join(', ')}` })] : []), holder, add, message.node, view]),
    ...(own ? [el('a', { href: `#/sell/edit/${product.id}`, class: 'button button--quiet', text: 'Edit this product' })] : []),
    el('p', { class: 'body-text', text: product.description }),
    el('a', { class: 'shop-box shop-box--link', href: `#/shop/${product.shop_id}` }, [
      el('span', { class: 'shop-box__name', text: product.shop?.name ?? '' }),
      rating,
      el('span', { class: 'shop-box__city', text: product.shop?.kind === 'salon' ? `Salon in ${product.shop?.city ?? ''}` : `Sends from ${product.shop?.city ?? ''}` }),
      el('span', { class: 'shop-box__city', text: product.shop?.kind === 'salon' ? 'Delivered to you, or collect at the salon. Delivery is arranged with the salon, outside Pluger.' : DELIVERY_NOTE }),
      el('span', { class: 'shop-box__more', text: 'See the shop and its reviews' }),
    ]),
    tabBar('search'),
  ];
}

/** A short pop-up after adding to the bag, with a link to it. Goes by itself after 5 seconds. */
function addedToast(title, detail) {
  document.querySelector('.toast')?.remove();
  const close = el('button', { type: 'button', class: 'toast__close', 'aria-label': 'Close', text: '×' });
  const toast = el('div', { class: 'toast', role: 'status', 'aria-live': 'polite' }, [
    el('span', { class: 'toast__tick', 'aria-hidden': 'true', text: '✓' }),
    el('div', { class: 'toast__body' }, [
      el('b', { class: 'toast__title', text: 'Added to your bag' }),
      el('span', { class: 'toast__detail', text: `${title} · ${detail}` }),
    ]),
    el('a', { href: '#/bag', class: 'toast__link', text: 'View bag' }),
    close,
  ]);
  const gone = () => { toast.classList.add('toast--out'); setTimeout(() => toast.remove(), 250); };
  close.addEventListener('click', gone);
  toast.querySelector('.toast__link').addEventListener('click', () => toast.remove());
  window.addEventListener('hashchange', () => toast.remove(), { once: true });
  document.body.append(toast);
  setTimeout(gone, 5000);
}
