// Adverts a shop or salon can post on social media: one picture made on the phone (a canvas),
// for WhatsApp Status, Instagram, Facebook and TikTok. Free for every approved shop.
//
// The whole feature is switched on by an admin ("Put adverts online" on Admin › Launch).
// Three looks, two shapes. Every advert carries the shop's badge and the Pluger mark, and
// the words shared with it carry the clean link to the shop (see share.js).

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';

export const LOOKS = [
  { id: 'studio', name: 'Studio' },
  { id: 'gold', name: 'Black and gold' },
  { id: 'bold', name: 'Bold' },
];
export const SHAPES = [
  { id: 'square', name: 'Square post', width: 1080, height: 1080 },
  { id: 'story', name: 'Story / Status', width: 1080, height: 1920 },
];
export const WORDS_MAX = 20;
export const ADVERTS_KEY = 'pluger.adverts.v1';

const INK = '#0D0D0D'; const GOLD = '#CEA22A'; const RED = '#D92D12'; const PAPER = '#F1EADB';
const HEAD = '900 1px Archivo, "Arial Black", system-ui, sans-serif';
const BODY = '1px Inter, system-ui, sans-serif';
const SERIF = 'italic 700 1px "Playfair Display", Georgia, serif';
const font = (base, size) => base.replace('1px', `${Math.round(size)}px`);

/** The owner's own words: trimmed, single spaces, at most 20 letters. */
export function cleanWords(text) {
  return String(text ?? '').trim().replace(/\s+/g, ' ').slice(0, WORDS_MAX);
}

/**
 * What an advert says, from what the owner picked.
 * @param {{ shop: object, kind: 'shop'|'item'|'special', item?: object|null, special?: object|null, words?: string, rating?: number }} pick
 *   item: { name, priceText, wasText?, photo? } (a product or a salon service)
 */
export function advertContent({ shop, kind = 'shop', item = null, special = null, words = '', rating = 0 }) {
  const salon = shop.kind === 'salon';
  const own = cleanWords(words);
  const base = {
    shopName: shop.name, city: shop.city ?? '', rating: rating ? Number(rating).toFixed(1) : '', checked: shop.status === 'approved' && !shop.demo,
    cta: salon ? 'Book on Pluger' : 'Order on Pluger', find: `Search “${shop.name}” on Pluger`,
  };
  if (kind === 'special' && special) {
    return { ...base, headline: own || 'Weekly special', title: item?.name ?? `${special.percent}% off this week`, price: item?.priceText ?? '', was: item?.wasText ?? '',
      photo: special.poster || item?.photo || null, percent: special.percent, note: 'Ends Sunday 23:59' };
  }
  if (kind === 'item' && item) {
    return { ...base, headline: own || 'New in', title: item.name, price: item.priceText, was: item.wasText ?? '', photo: item.photo ?? null, percent: 0, note: '' };
  }
  return { ...base, headline: own || (salon ? 'Book your look' : 'Shop local'), title: String(shop.about ?? '').split(/[.!?]/)[0].slice(0, 60), price: '', was: '', photo: item?.photo ?? null, percent: 0, note: '' };
}

/** The words that go with the picture when it is shared. `link` is the clean link to the shop. */
export function advertText(content, link) {
  const what = content.price ? `${content.title}, ${content.price}${content.was ? ` (was ${content.was})` : ''}` : content.title;
  const lead = content.percent ? `${content.percent}% off this week at ${content.shopName}` : `${content.headline} at ${content.shopName}`;
  return `${lead}${what ? `: ${what}` : ''}. ${content.cta}: ${link}`;
}

export const advertFileName = (shop, shape) => `pluger-${String(shop.name).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'shop'}-${shape}.png`;

// ---------------------------------------------------------------- drawing

function loadImage(url) {
  return new Promise((resolve) => {
    if (!url) { resolve(null); return; }
    const img = new Image();
    if (!url.startsWith('data:') && !url.startsWith('blob:')) img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}
/** The largest size at which `text` fits in `width`. */
function fit(c, text, base, size, width, squeeze = 1) {
  let s = size;
  for (; s > 12; s -= 2) { c.font = font(base, s); if (c.measureText(text).width * squeeze <= width) break; }
  return s;
}
/** Break text into lines that fit. */
function lines(c, text, width, squeeze = 1) {
  const out = []; let line = '';
  for (const word of String(text).split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && c.measureText(next).width * squeeze > width) { out.push(line); line = word; } else line = next;
  }
  if (line) out.push(line);
  return out;
}
/** Tall, narrow capitals (the poster type), drawn by squeezing the heading font. */
function tall(c, text, x, y, size, width, color, align = 'left') {
  const squeeze = 0.66;
  c.save();
  c.font = font(HEAD, size);
  const rows = lines(c, text.toUpperCase(), width, squeeze);
  let s = size;
  while (s > 24 && rows.some((r) => { c.font = font(HEAD, s); return c.measureText(r).width * squeeze > width; })) s -= 4;
  c.font = font(HEAD, s); c.fillStyle = color; c.textBaseline = 'top'; c.textAlign = align;
  rows.forEach((r, i) => { c.save(); c.translate(x, y + i * s * 0.9); c.scale(squeeze, 1); c.fillText(r, 0, 0); c.restore(); });
  c.restore();
  return rows.length * s * 0.9;
}
function photoIn(c, img, x, y, w, h, { blend = false } = {}) {
  if (!img) return;
  const scale = Math.min(w / img.width, h / img.height);
  const dw = img.width * scale; const dh = img.height * scale;
  c.save();
  if (blend) c.globalCompositeOperation = 'multiply';
  c.drawImage(img, x + (w - dw) / 2, y + (h - dh), dw, dh);
  c.restore();
}
/** The shop's badge: its first word on red, the rest on black. */
function badge(c, name, x, y, size) {
  const [first, ...rest] = String(name).trim().toUpperCase().split(/\s+/);
  c.save(); c.font = font(HEAD, size); c.textBaseline = 'middle'; c.textAlign = 'left';
  const pad = size * 0.5; const h = size * 1.5;
  [[first, RED], [rest.join(' '), INK]].filter(([t]) => t).forEach(([t, bg], i) => {
    const w = c.measureText(t).width + pad * 2;
    c.fillStyle = bg; c.fillRect(x, y + i * h, w, h);
    c.fillStyle = '#fff'; c.fillText(t, x + pad, y + i * h + h / 2 + size * 0.04);
  });
  c.restore();
}
function plugerMark(c, x, y, size, color) {
  c.save();
  c.fillStyle = GOLD; c.beginPath(); c.arc(x + size / 2, y, size / 2, 0, Math.PI * 2); c.fill();
  c.fillStyle = INK; c.fillRect(x + size * 0.25, y + size * 0.04, size * 0.5, size * 0.16);
  c.fillStyle = color; c.font = font(HEAD, size); c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillText('pluger', x + size * 1.3, y + size * 0.04);
  c.restore();
}
function foot(c, a, W, H, color, line) {
  const y = H - 70;
  c.save();
  c.fillStyle = line; c.fillRect(56, y - 46, W - 112, 2);
  plugerMark(c, 56, y, 38, color);
  c.fillStyle = color; c.font = font(BODY.replace('1px', '600 1px'), 26); c.textBaseline = 'middle'; c.textAlign = 'right';
  c.fillText(a.find, W - 56, y + 2);
  c.restore();
}
function place(c, a, x, y, color, align = 'left') {
  const text = [a.city, a.rating ? `★ ${a.rating}` : '', a.checked ? '✓ Checked by Pluger' : ''].filter(Boolean).join('  ·  ').toUpperCase();
  c.save(); c.fillStyle = color; c.font = font(BODY.replace('1px', '700 1px'), 22); c.textBaseline = 'middle'; c.textAlign = align;
  c.fillText(text, x, y); c.restore();
}
function priceBlock(c, a, x, y, wanted, color, wasColor, align = 'left', room = Infinity) {
  if (!a.price) return;
  c.save();
  // The price and the old price together must fit in the room there is.
  let size = wanted;
  for (; size > 28; size -= 4) {
    c.font = font(HEAD, size); const w = c.measureText(a.price).width;
    c.font = font(BODY.replace('1px', '500 1px'), size * 0.38);
    if (w + (a.was ? 16 + c.measureText(a.was).width : 0) <= room) break;
  }
  c.textBaseline = 'alphabetic'; c.textAlign = align; c.fillStyle = color; c.font = font(HEAD, size);
  c.fillText(a.price, x, y);
  if (a.was) {
    const w = c.measureText(a.price).width;
    c.font = font(BODY.replace('1px', '500 1px'), size * 0.38); c.fillStyle = wasColor;
    const wx = align === 'right' ? x - w - 16 : x + w + 16; const text = a.was;
    c.textAlign = align; c.fillText(text, wx, y - size * 0.08);
    const tw = c.measureText(text).width; c.fillRect(align === 'right' ? wx - tw : wx, y - size * 0.2, tw, 3);
  }
  c.restore();
}
function button(c, text, x, y, size, bg, color) {
  c.save(); c.font = font(HEAD, size); const w = c.measureText(text.toUpperCase()).width + size * 2; const h = size * 2.6;
  c.fillStyle = bg; c.fillRect(x, y, w, h); c.fillStyle = color; c.textBaseline = 'middle'; c.textAlign = 'left';
  c.fillText(text.toUpperCase(), x + size, y + h / 2 + 2); c.restore();
  return w;
}

function drawStudio(c, a, img, W, H) {
  const g = c.createLinearGradient(0, 0, 0, H);
  g.addColorStop(0, '#E4E4E6'); g.addColorStop(0.55, '#EFEFF0'); g.addColorStop(0.78, '#F7F7F8'); g.addColorStop(1, '#DADADC');
  c.fillStyle = g; c.fillRect(0, 0, W, H);
  badge(c, a.shopName, 56, 56, 34);
  place(c, a, W - 56, 82, INK, 'right');
  const top = 170; const bottom = H - 150;
  const mid = top + (bottom - top) * 0.46;
  photoIn(c, img, W * 0.27, top, W * 0.46, bottom - top, { blend: true });
  tall(c, a.headline, 56, mid, H > W ? 150 : 124, img ? W * 0.3 : W - 112, RED);
  if (a.title) {
    c.save(); c.fillStyle = INK; c.font = font(HEAD, 40); c.textAlign = 'right'; c.textBaseline = 'top';
    const rows = lines(c, a.title.toUpperCase(), img ? W * 0.27 : W - 112).slice(0, 3);
    const ty = img ? mid : mid + 300;
    rows.forEach((r, i) => c.fillText(i === rows.length - 1 ? r.replace(/[,;:]$/, '') : r, W - 56, ty + i * 44));
    c.restore();
    priceBlock(c, a, W - 56, (img ? mid : mid + 300) + rows.length * 44 + 84, 84, a.percent ? RED : INK, '#52525B', 'right', img ? W * 0.3 : W - 112);
  }
  if (a.note) { c.save(); c.fillStyle = RED; c.font = font(BODY.replace('1px', '700 1px'), 24); c.textAlign = 'left'; c.fillText(a.note.toUpperCase(), 56, H - 136); c.restore(); }
  foot(c, a, W, H, INK, INK);
}

function drawGold(c, a, img, W, H) {
  c.fillStyle = INK; c.fillRect(0, 0, W, H);
  c.save(); c.font = font(HEAD, 520); c.strokeStyle = 'rgba(206,162,42,.28)'; c.lineWidth = 3; c.textBaseline = 'top'; c.translate(W * 0.36, -70); c.scale(0.66, 1);
  c.strokeText(String(a.shopName).split(/\s+/)[0].toUpperCase(), 0, 0); c.restore();
  place(c, a, 56, 78, GOLD);
  c.save(); c.fillStyle = '#fff'; const s = fit(c, a.shopName, HEAD, 96, W - 112); c.font = font(HEAD, s); c.textBaseline = 'top'; c.fillText(a.shopName, 56, 110); c.restore();
  const story = H > W; const top = 280;
  const boxW = story ? W - 112 : 500; const boxH = story ? H * 0.46 : 580; const k = story ? 1.5 : 1;
  if (img) { c.fillStyle = PAPER; c.fillRect(56, top, boxW, boxH); photoIn(c, img, 76, top + 20, boxW - 40, boxH - 40, { blend: true }); }
  const tx = story || !img ? 56 : 56 + boxW + 44; let ty = story && img ? top + boxH + 70 : top + 10; const tw = story || !img ? W - 112 : W - tx - 56;
  c.save(); c.font = font(SERIF, 64 * k); c.fillStyle = '#fff'; c.textBaseline = 'top';
  const rows = lines(c, a.headline, tw).slice(0, 3);
  rows.forEach((r, i) => { c.fillStyle = i === rows.length - 1 ? GOLD : '#fff'; c.fillText(r, tx, ty + i * 70 * k); });
  ty += rows.length * 70 * k + 24;
  if (a.title) { c.font = font(BODY, 30 * k); c.fillStyle = '#D4D4D8'; const t = lines(c, a.title, tw).slice(0, 2); t.forEach((r, i) => c.fillText(r, tx, ty + i * 38 * k)); ty += t.length * 38 * k + 20; }
  c.restore();
  if (a.price) { priceBlock(c, a, tx, ty + 92 * k, 96 * k, GOLD, '#A1A1AA', 'left', tw); ty += 124 * k; }
  button(c, a.cta, tx, ty + 10, 26 * k, GOLD, INK);
  if (a.note) { c.save(); c.fillStyle = GOLD; c.font = font(BODY.replace('1px', '700 1px'), 24); c.fillText(a.note.toUpperCase(), 56, H - 136); c.restore(); }
  foot(c, a, W, H, '#fff', '#3F3F46');
}

function drawBold(c, a, img, W, H) {
  c.fillStyle = RED; c.fillRect(0, 0, W, H);
  const story = H > W;
  if (a.percent) { c.save(); c.font = font(HEAD, story ? 620 : 520); c.strokeStyle = 'rgba(255,255,255,.3)'; c.lineWidth = 3; c.textBaseline = 'top'; c.translate(-10, story ? 190 : 110); c.scale(0.66, 1); c.strokeText(`−${a.percent}%`, 0, 0); c.restore(); }
  badge(c, a.shopName, 56, 56, 34);
  place(c, a, W - 56, 82, '#fff', 'right');
  const used = tall(c, a.headline, 56, story ? 290 : 190, story ? 250 : 190, W - 112, '#fff');
  const top = (story ? 290 : 190) + used + 20; const bottom = H - (story ? 560 : 300);
  const r = Math.max(120, Math.min((bottom - top) / 2, W * 0.36));
  if (img) {
    c.fillStyle = PAPER; c.beginPath(); c.arc(W / 2, top + r, r, 0, Math.PI * 2); c.fill();
    c.save(); c.beginPath(); c.arc(W / 2, top + r, r, 0, Math.PI * 2); c.clip(); photoIn(c, img, W / 2 - r * 0.86, top + r * 0.14, r * 1.72, r * 1.72, { blend: true }); c.restore();
    if (a.percent) {
      c.save(); c.translate(W / 2 + r * 0.8, top + r * 0.3); c.rotate(-0.2); c.fillStyle = INK; c.beginPath(); c.arc(0, 0, 110, 0, Math.PI * 2); c.fill();
      c.fillStyle = GOLD; c.font = font(HEAD, 78); c.textAlign = 'center'; c.textBaseline = 'middle'; c.scale(0.8, 1); c.fillText(`−${a.percent}%`, 0, -8);
      c.font = font(BODY.replace('1px', '700 1px'), 20); c.fillText('THIS WEEK', 0, 46); c.restore();
    }
  }
  const y = H - (story ? 470 : 240);
  c.save(); c.fillStyle = '#fff'; c.font = font(BODY.replace('1px', '600 1px'), 32); c.textBaseline = 'alphabetic';
  if (a.title) c.fillText(lines(c, a.title, W - 112)[0], 56, y);
  c.restore();
  c.save(); c.font = font(HEAD, story ? 34 : 26); const bw = c.measureText(a.cta.toUpperCase()).width + (story ? 68 : 52); c.restore();
  priceBlock(c, a, 56, y + (story ? 150 : 124), story ? 150 : 124, '#fff', 'rgba(255,255,255,.85)', 'left', story ? W - 112 : W - 112 - bw - 30);
  if (story) button(c, a.cta, 56, y + (a.price ? 190 : 30), 34, '#fff', INK);
  else button(c, a.cta, W - 56 - bw, y + (a.price ? 56 : 20), 26, '#fff', INK);
  if (a.note) { c.save(); c.fillStyle = '#fff'; c.font = font(BODY.replace('1px', '700 1px'), 24); c.fillText(a.note.toUpperCase(), 56, H - 136); c.restore(); }
  foot(c, a, W, H, '#fff', 'rgba(255,255,255,.4)');
}

const DRAW = { studio: drawStudio, gold: drawGold, bold: drawBold };

/**
 * Draws the advert.
 * @returns {Promise<HTMLCanvasElement>}
 */
export async function drawAdvert(content, { look = 'studio', shape = 'square', photoUrl = '' } = {}) {
  if (document.fonts?.ready) await document.fonts.ready.catch(() => {});
  const size = SHAPES.find((s) => s.id === shape) ?? SHAPES[0];
  const canvas = document.createElement('canvas');
  canvas.width = size.width; canvas.height = size.height;
  const c = canvas.getContext('2d');
  const img = await loadImage(photoUrl);
  (DRAW[look] ?? drawStudio)(c, content, img, size.width, size.height);
  return canvas;
}

/** The advert as a PNG file, ready to save or share. */
export function advertFile(canvas, name) {
  return new Promise((resolve, reject) => {
    try { canvas.toBlob((blob) => (blob ? resolve(new File([blob], name, { type: 'image/png' })) : reject(new Error('Could not make the picture'))), 'image/png'); } catch (e) { reject(e); }
  });
}

// ---------------------------------------------------------------- the admin switch
const demoStore = (store = globalThis.localStorage) => ({
  async isOn() { try { return JSON.parse(store.getItem(ADVERTS_KEY) ?? '{}').on === true; } catch { return false; } },
  async setOn(on, { admin = false } = {}) {
    if (!admin) throw { code: '42501', message: 'Admins only' };
    store.setItem(ADVERTS_KEY, JSON.stringify({ on: Boolean(on) }));
  },
});
export const createDemoAdverts = demoStore;
const live = {
  async isOn() {
    const client = await getClient();
    const { data } = await client.from('app_settings').select('adverts_on').maybeSingle();
    return Boolean(data?.adverts_on);
  },
  async setOn(on) {
    const client = await getClient();
    const { error } = await client.rpc('set_adverts_on', { turn_on: Boolean(on) });
    if (error) throw error;
  },
};
let backend = null;
const use = () => (backend ??= isConfigured() ? live : demoStore());
export const advertsOn = () => Promise.resolve().then(() => use().isOn()).catch(() => false);
export const setAdvertsOn = (on, options) => use().setOn(on, options);
