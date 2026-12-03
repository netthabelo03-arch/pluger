// Pure helpers for the shop page (#/shop/<id>): initials for a shop without a
// logo, the shop's own categories, sorting, the best seller, the review
// breakdown and the review to highlight.

import { popularFirst } from './catalog.js';

export const SHOP_SORTS = [
  { id: 'popular', name: 'Most popular' },
  { id: 'new', name: 'Newest' },
  { id: 'price-low', name: 'Price: low to high' },
  { id: 'price-high', name: 'Price: high to low' },
];

/** "KK" for "Kasi Kicks", "K" for "klop". */
export function shopInitials(name) {
  const words = String(name ?? '').replace(/\(demo\)/i, '').trim().split(/\s+/).filter(Boolean);
  return (words.length > 1 ? words[0][0] + words[1][0] : (words[0] ?? '?').slice(0, 1)).toUpperCase();
}

/** The shop's types (like Sneakers), most used first; only worth showing with 2 or more. */
export function shopCategories(products) {
  const counts = new Map();
  for (const p of products) {
    const type = String(p.subcategory ?? '').trim();
    if (type) counts.set(type, (counts.get(type) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([name, count]) => ({ name, count }));
}

export function sortShopProducts(products, sort = 'popular', type = '') {
  const list = products.filter((p) => !type || p.subcategory === type);
  const newest = (a, b) => String(b.created_at ?? '').localeCompare(String(a.created_at ?? ''));
  const by = {
    popular: popularFirst,
    new: newest,
    'price-low': (a, b) => a.price_cents - b.price_cents || newest(a, b),
    'price-high': (a, b) => b.price_cents - a.price_cents || newest(a, b),
  }[sort] ?? popularFirst;
  return [...list].sort(by);
}

/** The product sold most, if any sold at all. */
export function bestSellerId(products) {
  const top = [...products].sort(popularFirst)[0];
  return top && (top.sold_count ?? 0) > 0 ? top.id : null;
}

/** How many reviews gave 5, 4, 3, 2 and 1 stars, with each share of the total. */
export function starBreakdown(reviews) {
  const total = reviews.length;
  return [5, 4, 3, 2, 1].map((stars) => {
    const count = reviews.filter((r) => r.stars === stars).length;
    return { stars, count, percent: total ? Math.round((count / total) * 100) : 0 };
  });
}

/** The review to show on About: with words, most stars, newest. */
export function highlightReview(reviews) {
  return [...reviews].filter((r) => String(r.comment ?? '').trim())
    .sort((a, b) => b.stars - a.stars || String(b.created_at).localeCompare(String(a.created_at)))[0] ?? null;
}

/** Short advert lines for the moving shop cover. */
export const AD_LINES = [
  'Ready for every event',
  'Made to be noticed',
  'Step out in style',
  'Your new favourite',
  'Turn heads today',
  'Comfort meets style',
  'Wear it your way',
  'Own the moment',
  'Everyday, elevated',
  'Local made, world ready',
  'Fresh look, fresh you',
  'Dressed for the weekend',
];
/** Each advert line gets its own look: font, size and colours. */
export const AD_STYLES = ['script', 'serif', 'bold', 'tall', 'type'];

/** Lines for beauty and care products. */
export const BEAUTY_AD_LINES = [
  'Glow like you mean it',
  'Your skin, your rules',
  'Beauty in every drop',
  'Soft, smooth, radiant',
  'Made for your glow',
  'Self-care, sorted',
  'Pretty is a mood',
  'Fresh face, full confidence',
  'Love the skin you’re in',
  'Treat yourself today',
  'Shine from within',
  'Your daily glow-up',
];
/** Lines for men's products. */
export const MEN_AD_LINES = [
  'Built for the bold',
  'Sharp. Clean. Ready.',
  'Stand tall, stand out',
  'Made for real men',
  'Command the room',
  'Strong look, strong man',
  'Gear up, step up',
  'Confidence, tailored',
  'Dress like the boss',
  'No limits, just style',
  'Rugged and ready',
  'Own every street',
];

/** Which set of lines fits a product: men's, beauty, or everyday. */
export function adKind(product) {
  if (product?.audience === 'men' || /men.s grooming/i.test(product?.subcategory ?? '')) return 'men';
  if (product?.category === 'beauty') return 'beauty';
  return 'general';
}
const LINES_FOR = { general: AD_LINES, beauty: BEAUTY_AD_LINES, men: MEN_AD_LINES };

/** The advert for the n-th write-up in the strip: a line that fits the product, and a different look each time. */
export function adFor(n, product) {
  const i = Math.abs(Math.trunc(n));
  const lines = LINES_FOR[adKind(product)];
  return { text: lines[(i * 5) % lines.length], style: AD_STYLES[i % AD_STYLES.length] };
}
