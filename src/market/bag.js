// The bag: what a shopper wants to buy, kept on this phone until checkout.
// Items from several shops can share one bag. Pluger adds no delivery fee:
// each seller arranges delivery with the buyer outside Pluger.

import { DELIVERY_FEE_CENTS } from './money.js';
import { isLive } from './catalog.js';
import { needsChoice, choiceStock, hasChoiceStock } from './options.js';

const KEY = 'hamba.bag.v1';
export const MAX_PER_ITEM = 10;

function store() {
  try {
    return globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** @returns {{ productId: string, qty: number, choice?: string }[]} a size or option is kept per line */
export function readBag(s = store()) {
  try {
    const items = JSON.parse(s?.getItem(KEY) ?? '[]');
    return Array.isArray(items) ? items.filter((i) => typeof i?.productId === 'string' && Number.isInteger(i.qty) && i.qty > 0 && (i.choice == null || typeof i.choice === 'string')) : [];
  } catch {
    return [];
  }
}

export function writeBag(items, s = store()) {
  s?.setItem(KEY, JSON.stringify(items));
  globalThis.dispatchEvent?.(new Event('hamba:bag'));
}

export function bagCount(items = readBag()) {
  return items.reduce((sum, item) => sum + item.qty, 0);
}

const same = (item, productId, choice) => item.productId === productId && (item.choice ?? null) === (choice ?? null);
const inBag = (items, productId) => items.filter((i) => i.productId === productId).reduce((n, i) => n + i.qty, 0);

/**
 * Add a product (in one size or option), never beyond its stock (or 10 of one
 * thing). Each size has its own count when the seller keeps one; never more
 * than 10 of one product across its sizes.
 * @returns {{ items: object[], added: number, limit: number }} limit is the most allowed
 */
export function addToBag(items, product, qty = 1, choice = null) {
  const sizeLeft = choiceStock(product, choice);
  const limit = Math.min(product.stock, MAX_PER_ITEM, sizeLeft);
  const inThis = items.find((i) => same(i, product.id, choice))?.qty ?? 0;
  const room = Math.max(0, Math.min(Math.min(product.stock, MAX_PER_ITEM) - inBag(items, product.id), sizeLeft - inThis));
  const added = Math.min(qty, room);
  if (added === 0) return { items, added, limit };
  const line = items.find((i) => same(i, product.id, choice));
  const next = line
    ? items.map((i) => (i === line ? { ...i, qty: i.qty + added } : i))
    : [...items, choice == null ? { productId: product.id, qty: added } : { productId: product.id, qty: added, choice }];
  return { items: next, added, limit };
}

/** Change how many of one line; 0 removes it. Never beyond stock. */
export function setQty(items, product, qty, choice = null) {
  const limit = Math.min(product?.stock ?? 0, MAX_PER_ITEM);
  const others = inBag(items, product.id) - (items.find((i) => same(i, product.id, choice))?.qty ?? 0);
  const next = Math.max(0, Math.min(Math.floor(qty), limit - others, choiceStock(product, choice)));
  if (next === 0) return items.filter((i) => !same(i, product.id, choice));
  return items.map((i) => (same(i, product.id, choice) ? { ...i, qty: next } : i));
}

/** Remove one line (one size), or every line of a product when no size is given. */
export function removeFromBag(items, productId, choice) {
  return choice === undefined ? items.filter((i) => i.productId !== productId) : items.filter((i) => !same(i, productId, choice));
}

/**
 * The bag worked out per shop, with what can and cannot be bought now.
 * @param {{ productId: string, qty: number }[]} items
 * @param {Map<string, object>} products by id, each with { price_cents, stock, hidden, shop: { id, name, status } }
 */
export function priceBag(items, products) {
  const shops = new Map();
  const problems = [];
  for (const item of items) {
    const product = products.get(item.productId);
    if (!isLive(product)) {
      problems.push({ productId: item.productId, reason: 'gone', text: 'No longer available' });
      continue;
    }
    if (product.stock === 0) {
      problems.push({ productId: item.productId, reason: 'sold-out', text: 'Sold out', product });
      continue;
    }
    if (needsChoice(product) && !product.options.values.includes(item.choice)) {
      problems.push({ productId: item.productId, choice: item.choice ?? null, reason: 'choose', text: item.choice ? `${product.options.label} ${item.choice} is no longer available. Remove it and choose another.` : `Choose a ${product.options.label.toLowerCase()}: remove it and add it again from the product page.`, product });
      continue;
    }
    const left = choiceStock(product, item.choice);
    if (left === 0) {
      problems.push({ productId: item.productId, choice: item.choice ?? null, reason: 'sold-out', text: `${product.options.label} ${item.choice} is sold out`, product });
      continue;
    }
    const qty = Math.min(item.qty, left, MAX_PER_ITEM);
    if (qty < item.qty) problems.push({ productId: item.productId, choice: item.choice ?? null, reason: 'less-stock', text: `Only ${left} left${hasChoiceStock(product) ? ` in ${product.options.label.toLowerCase()} ${item.choice}` : ''}, so your bag has ${qty}`, product });
    const shopId = product.shop.id;
    if (!shops.has(shopId)) shops.set(shopId, { shop: product.shop, lines: [], subtotal: 0, delivery: DELIVERY_FEE_CENTS });
    const group = shops.get(shopId);
    const lineTotal = product.price_cents * qty;
    group.lines.push({ product, qty, lineTotal, choice: needsChoice(product) ? item.choice : null });
    group.subtotal += lineTotal;
  }
  const groups = [...shops.values()];
  const subtotal = groups.reduce((sum, g) => sum + g.subtotal, 0);
  const delivery = groups.reduce((sum, g) => sum + g.delivery, 0);
  return { groups, problems, subtotal, delivery, total: subtotal + delivery, count: groups.reduce((n, g) => n + g.lines.reduce((m, l) => m + l.qty, 0), 0) };
}
