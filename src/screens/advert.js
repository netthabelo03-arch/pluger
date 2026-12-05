// #/sell/advert: the owner makes an advert picture to post on social media.
// adminAdverts: the button on Admin › Launch that puts adverts online.

import { myShop, shopListing, photoUrl } from '../market/api.js';
import { salonDetails, priceLabel } from '../market/salon.js';
import { shopStats } from '../market/reviews.js';
import { runningSpecials } from '../market/specials.js';
import { formatRand } from '../market/money.js';
import { LOOKS, SHAPES, WORDS_MAX, advertContent, advertText, advertFileName, drawAdvert, advertFile, advertsOn, setAdvertsOn } from '../market/advert.js';
import { cleanLink } from '../share.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy, confirmDialog } from '../dom.js';

/** Admin › Launch: one button puts adverts online for every shop and salon, or takes them offline. */
export async function adminAdverts() {
  const on = await advertsOn();
  const message = messageBox();
  const button = el('button', { type: 'button', class: on ? 'button button--quiet' : 'button button--primary', text: on ? 'Take adverts offline' : 'Put adverts online' });
  button.addEventListener('click', async () => {
    const yes = await confirmDialog(on
      ? { title: 'Take adverts offline?', text: 'Owners no longer see “Make an advert”. Adverts already posted on social media stay where they are.', confirm: 'Take offline' }
      : { title: 'Put adverts online?', text: 'Every approved shop and salon can then make advert pictures for WhatsApp, Instagram, Facebook and TikTok. It is free for them.', confirm: 'Put online' });
    if (!yes) return;
    whileBusy(button, on ? 'Taking offline…' : 'Putting online…', async () => {
      try { await setAdvertsOn(!on, { admin: true }); window.location.reload(); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  return el('section', { class: 'stack go-live' }, [
    el('h2', { class: 'section-title', text: on ? 'Shop adverts are online' : 'Shop adverts' }),
    el('p', { class: 'lead', text: on
      ? 'Shops and salons can make advert pictures to post on social media. Free and unlimited.'
      : 'Offline. Owners do not see “Make an advert”. Press the button when you are ready.' }),
    message.node,
    button,
  ]);
}

export async function renderAdvert({ session, navigate }) {
  const [{ profile }, shop, on] = await Promise.all([loadViewer(session), myShop(session.user.id), advertsOn()]);
  const bar = topBar({ profile, session });
  if (!shop) { navigate('#/sell'); return [bar]; }
  const salon = shop.kind === 'salon';
  const head = [
    el('a', { href: '#/sell', class: 'back-link', text: salon ? '‹ My salon' : '‹ My shop' }),
    el('p', { class: 'eyebrow', text: `${salon ? 'My salon' : 'My shop'} · Advert` }),
    el('h1', { class: 'title', text: 'Make an advert' }),
  ];
  if (!on) return [bar, ...head, el('p', { class: 'message message--warning', text: 'Adverts are not open yet. Pluger will switch them on, and this page will then make pictures you can post on social media.' }), tabBar('sell')];
  if (shop.status !== 'approved') return [bar, ...head, el('p', { class: 'message message--warning', text: `Your ${salon ? 'salon' : 'shop'} must be approved before you can make an advert.` }), tabBar('sell')];

  const [products, details, stats, specials] = await Promise.all([
    shopListing(shop.id).catch(() => []),
    salon ? salonDetails(shop.id, session.user.id).catch(() => ({ services: [] })) : { services: [] },
    shopStats(shop.id).catch(() => null),
    runningSpecials().catch(() => []),
  ]);
  const special = specials.find((s) => s.shop_id === shop.id) ?? null;
  // Everything that can be advertised: services first for a salon, then products.
  const items = [
    ...details.services.filter((s) => !s.hidden).map((s) => ({ id: s.id, name: s.name, priceText: priceLabel(s), wasText: s.special_pct ? priceLabel({ ...s, special_pct: 0 }).replace(/^From /, '') : '', photo: s.photos?.[0] ?? null, onSpecial: Boolean(s.special_pct) })),
    ...products.map((p) => ({ id: p.id, name: p.title, priceText: formatRand(p.price_cents).replace(/\.00$/, ''), wasText: p.special_pct ? formatRand(p.was_cents).replace(/\.00$/, '') : '', photo: p.photos?.[0] ?? null, onSpecial: Boolean(p.special_pct) })),
  ];
  const kinds = [['shop', salon ? 'My salon' : 'My shop'], ...(items.length ? [['item', salon ? 'A service or product' : 'A product']] : []), ...(special ? [['special', 'Weekly special']] : [])];
  const state = { kind: special ? 'special' : items.length ? 'item' : 'shop', itemId: (items.find((i) => i.onSpecial) ?? items[0])?.id ?? null, look: 'studio', shape: 'square' };

  const message = messageBox();
  const kindButtons = kinds.map(([id, name]) => el('button', { type: 'button', class: 'seg__item', 'data-id': id, text: name }));
  const picker = el('select', { id: 'ad-item', class: 'input', 'aria-label': 'Which one' }, items.map((i) => el('option', { value: i.id, text: `${i.name} · ${i.priceText}` })));
  if (state.itemId) picker.value = state.itemId;
  const lookButtons = LOOKS.map((l) => el('button', { type: 'button', class: `advert-look advert-look--${l.id}`, 'data-id': l.id }, [el('span', { class: 'advert-look__swatch', 'aria-hidden': 'true' }), el('span', { text: l.name })]));
  const shapeButtons = SHAPES.map((s) => el('button', { type: 'button', class: 'seg__item', 'data-id': s.id, text: s.name }));
  const words = el('input', { id: 'ad-words', class: 'input', type: 'text', maxlength: String(WORDS_MAX), autocomplete: 'off', placeholder: 'New drop' });
  const preview = el('img', { class: 'advert-preview', alt: 'Your advert' });
  const caption = el('p', { class: 'advert-caption__text' });
  const copy = el('button', { type: 'button', class: 'text-link', text: 'Copy the words' });
  const share = el('button', { type: 'button', class: 'button button--primary', text: 'Share' });
  const save = el('button', { type: 'button', class: 'button button--quiet', text: 'Save picture' });
  const link = cleanLink(`#/shop/${shop.id}`);
  let file = null; let text = ''; let turn = 0;

  async function make() {
    const mine = ++turn;
    for (const b of kindButtons) b.setAttribute('aria-pressed', String(b.dataset.id === state.kind));
    for (const b of lookButtons) b.setAttribute('aria-pressed', String(b.dataset.id === state.look));
    for (const b of shapeButtons) b.setAttribute('aria-pressed', String(b.dataset.id === state.shape));
    picker.hidden = state.kind === 'shop' || items.length === 0;
    const item = items.find((i) => i.id === state.itemId) ?? null;
    const content = advertContent({ shop, kind: state.kind, item: state.kind === 'shop' ? (items.find((i) => i.photo) ?? null) : item, special, words: words.value, rating: Number(stats?.reviews ?? 0) ? Number(stats.rating) : 0 });
    text = advertText(content, link);
    caption.textContent = text;
    preview.classList.add('advert-preview--busy');
    preview.dataset.shape = state.shape;
    try {
      const canvas = await drawAdvert(content, { look: state.look, shape: state.shape, photoUrl: photoUrl(content.photo || '') });
      const made = await advertFile(canvas, advertFileName(shop, state.shape));
      if (mine !== turn) return;
      file = made;
      if (preview.src) URL.revokeObjectURL(preview.src);
      preview.src = URL.createObjectURL(file);
      message.hide?.();
    } catch {
      if (mine === turn) { file = null; message.show('The advert could not be made on this phone. Try another look, or a product with a different photo.'); }
    }
    preview.classList.remove('advert-preview--busy');
  }
  const choose = (buttons, key) => buttons.forEach((b) => b.addEventListener('click', () => { state[key] = b.dataset.id; make(); }));
  choose(kindButtons, 'kind'); choose(lookButtons, 'look'); choose(shapeButtons, 'shape');
  picker.addEventListener('change', () => { state.itemId = picker.value; make(); });
  let typing = null;
  words.addEventListener('input', () => { clearTimeout(typing); typing = setTimeout(make, 350); });

  share.addEventListener('click', () => whileBusy(share, 'Opening…', async () => {
    if (!file) await make();
    if (!file) return;
    const data = { files: [file], title: shop.name, text };
    if (navigator.canShare?.(data)) {
      try { await navigator.share(data); } catch (e) { if (e?.name !== 'AbortError') message.show('Sharing did not work. Use Save picture, then post it from your gallery.'); }
    } else {
      message.show('This browser cannot share pictures straight to apps. Use Save picture, then post it from your gallery or computer.');
    }
  }));
  save.addEventListener('click', async () => {
    if (!file) await make();
    if (!file) return;
    const a = el('a', { href: URL.createObjectURL(file), download: file.name });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(text); copy.textContent = 'Copied'; } catch { copy.textContent = 'Press and hold the words to copy'; }
    setTimeout(() => { copy.textContent = 'Copy the words'; }, 2500);
  });
  make();

  const step = (title, hint = '') => el('div', { class: 'special-form__step' }, [el('b', { text: title }), ...(hint ? [el('span', { class: 'field__hint', text: hint })] : [])]);
  return [
    bar, ...head,
    el('p', { class: 'lead', text: 'A picture for WhatsApp, Instagram, Facebook and TikTok. Free, as many as you like.' }),
    el('div', { class: 'stack special-form' }, [
      step('What is it for?'),
      el('div', { class: 'seg', role: 'group', 'aria-label': 'What is it for' }, kindButtons),
      picker,
      step('Look'),
      el('div', { class: 'advert-looks', role: 'group', 'aria-label': 'Look' }, lookButtons),
      step('Shape'),
      el('div', { class: 'seg', role: 'group', 'aria-label': 'Shape' }, shapeButtons),
      step('Your words', `Up to ${WORDS_MAX} letters, shown big on the advert. Leave it empty and Pluger chooses.`),
      words,
      step('Your advert'),
      preview,
      message.node,
      el('div', { class: 'link-row' }, [save, share]),
      el('div', { class: 'advert-caption' }, [el('b', { text: 'Goes with the picture' }), caption, copy]),
    ]),
    tabBar('sell'),
  ];
}
