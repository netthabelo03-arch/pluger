// Sizes and options. Clothing and shoes must list the sizes the seller has;
// beauty products can list one kind of choice (shade, size, scent or type).
// Buyers pick one before adding to the bag, and the order keeps it.
// Sellers say how many they have of each one (options.stock), so a buyer
// cannot order a size that has run out. The product's stock is the total.

export const CLOTHING_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL', '4XL', '5XL', 'One size'];
export const SHOE_SIZES = ['3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13'].map((n) => `UK ${n}`);
export const BEAUTY_LABELS = ['Shade', 'Size', 'Scent', 'Type'];
export const BEAUTY_PRESETS = { Size: ['30 ml', '50 ml', '100 ml', '200 ml', '500 ml'], Type: ['Normal skin', 'Dry skin', 'Oily skin', 'All hair types'] };
export const MAX_CHOICES = 30;
export const MAX_CHOICE_LENGTH = 40;
export const MAX_PER_CHOICE = 9999;

/** What kind of choice a product gets: sizes (required), beauty (optional), or none. */
export function optionKind(category) {
  if (category === 'clothing') return { kind: 'sizes', label: 'Size', sizes: CLOTHING_SIZES, required: true };
  if (category === 'shoes') return { kind: 'sizes', label: 'Size', sizes: SHOE_SIZES, required: true };
  if (category === 'beauty') return { kind: 'beauty', required: false };
  return null;
}

/** Splits "Ivory, Sand ,Caramel" into clean, unique choices. */
export function splitChoices(text) {
  const seen = new Set();
  return String(text ?? '').split(/[,\n]/).map((v) => v.trim().replace(/\s+/g, ' ')).filter((v) => v && !seen.has(v.toLowerCase()) && seen.add(v.toLowerCase()));
}

/** Reads a typed count: a whole number from 0 to MAX_PER_CHOICE, or null. */
export function readCount(text) {
  const t = String(text ?? '').trim();
  if (!/^\d+$/.test(t)) return null;
  const n = Number(t);
  return n <= MAX_PER_CHOICE ? n : null;
}

/**
 * Checks the choices for a product's category, with how many of each the
 * seller has (counts: { M: "3", L: "0" }). Counts are required for every choice.
 * @returns {{ ok: boolean, error?: string, value: null | { label: string, values: string[], stock: Record<string, number> }, total?: number }}
 */
export function checkOptions(category, { label = '', values = [], counts = {} } = {}) {
  const kind = optionKind(category);
  if (!kind) return { ok: true, value: null };
  const clean = values.map((v) => String(v).trim()).filter(Boolean);
  let picked;
  if (kind.kind === 'sizes') {
    picked = kind.sizes.filter((s) => clean.includes(s));
    if (!picked.length) return { ok: false, error: 'Choose the sizes you have.', value: null };
    label = 'Size';
  } else {
    if (!label) return { ok: true, value: null }; // beauty: choices are optional
    if (!BEAUTY_LABELS.includes(label)) return { ok: false, error: 'Choose what buyers pick: shade, size, scent or type.', value: null };
    if (!clean.length) return { ok: false, error: `Add at least one ${label.toLowerCase()}, or choose "No choices".`, value: null };
    if (clean.length > MAX_CHOICES) return { ok: false, error: `Up to ${MAX_CHOICES} choices.`, value: null };
    if (clean.some((v) => v.length > MAX_CHOICE_LENGTH)) return { ok: false, error: `Keep each choice under ${MAX_CHOICE_LENGTH} characters.`, value: null };
    picked = clean;
  }
  const stock = {};
  for (const v of picked) {
    const n = readCount(counts[v]);
    if (n === null) return { ok: false, error: `Enter how many you have in ${label.toLowerCase()} ${v}, as a whole number (0 if none).`, value: null, missing: v };
    stock[v] = n;
  }
  return { ok: true, value: { label, values: picked, stock }, total: Object.values(stock).reduce((a, b) => a + b, 0) };
}

/** Does this product keep a count for each size or option? */
export const hasChoiceStock = (product) => !!product?.options?.stock && typeof product.options.stock === 'object';

/** How many are left in one size or option (or the product's stock when it keeps no counts per choice). */
export function choiceStock(product, choice) {
  if (!product) return 0;
  if (!hasChoiceStock(product) || choice == null) return product.stock ?? 0;
  return Math.max(0, Math.min(Number(product.options.stock[choice] ?? 0), product.stock ?? 0));
}

/** Does a product need the buyer to pick something first? */
export const needsChoice = (product) => Array.isArray(product?.options?.values) && product.options.values.length > 0;

/** "Size: M" for the bag and orders. */
export const choiceText = (label, choice) => (choice ? `${label || 'Choice'}: ${choice}` : '');
