// Sell: apply to open a shop (with the trust checks), wait for approval, then
// manage products. Also the shop details form (#/sell/shop).

import { specialsOn } from '../market/specials.js';
import { advertsOn } from '../market/advert.js';
import { myShop, openShop, updateShop, shopProducts, setHidden, submitChecks, getChecks, uploadPhoto, uploadVideo, photoUrl, checkShopVideo, VIDEO_TYPES } from '../market/api.js';
import { shopInitials } from '../market/shop-page.js';
import { cropPhoto } from '../market/cropper.js';
import { trimVideo, clock } from '../market/video-editor.js';
import { clipVideo } from '../market/clip.js';
import { checkShop, checkApplicationPhotos, PHOTO_TYPES, SPACE_VIDEO_TYPES, isVideoFile } from '../market/validate.js';
import { formatRand, sellerShare, COMMISSION_RATE } from '../market/money.js';
import { PRODUCT_STATUS, NEW_SELLER, canAddProduct } from '../market/review.js';
import { popularityText } from '../market/catalog.js';
import { input, textArea, showErrors, productPhoto } from '../market/ui.js';
import { showPhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer, forgetViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy, linkTo } from '../dom.js';
import { acceptTerms } from '../auth/api.js';

const STATUS_TEXT = {
  pending: { tag: 'Waiting for approval', text: 'We check your ID and photos and call you on your shop number, usually within 2 working days. You can add products now; they go live once your shop and each product are approved.' },
  approved: { tag: 'Live', text: 'Shoppers can see your shop. Each new product is checked before it shows.' },
  suspended: { tag: 'Suspended', text: 'Your shop is hidden from shoppers. Contact Pluger support to find out why and what to fix.' },
};

const PHOTO_FIELDS = [
  { key: 'idPhoto', label: 'Photo of your ID', hint: 'Green ID book, smart ID card or passport. All 4 corners in the photo, nothing covered.' },
  { key: 'selfie', label: 'Selfie holding your ID', hint: 'Hold the ID next to your face, in good light.' },
  { key: 'stockPhoto', label: 'Photo of your products', hint: 'Your real products next to a piece of paper with "Pluger" and today’s date written on it.' },
];

/** A photo picker with a preview, for the application. The salon box also takes a short video. */
function photoPicker({ key, label, hint }) {
  const id = `c-${key}`;
  const picker = el('input', { type: 'file', id, accept: PHOTO_TYPES.join(','), class: 'visually-hidden' });
  const preview = el('span', { class: 'proof__preview', text: '+' });
  const labelText = el('span', { class: 'check__label', text: label });
  const hintText = el('span', { class: 'check__hint', text: hint });
  const error = el('p', { class: 'field__error', id: `${id}-error` });
  error.hidden = true;
  let file = null;
  const showFile = () => {
    if (!file) { preview.replaceChildren('+'); return; }
    const url = URL.createObjectURL(file);
    preview.replaceChildren(isVideoFile(file) ? el('video', { src: url, muted: '', playsinline: '', 'aria-label': 'Your video' }) : el('img', { src: url, alt: '' }));
  };
  picker.addEventListener('change', () => { file = picker.files[0] ?? null; error.hidden = true; showFile(); });
  const node = el('div', { class: 'field' }, [
    el('label', { for: id, class: 'proof' }, [preview, el('span', { class: 'check__text' }, [labelText, hintText])]),
    picker,
    error,
  ]);
  return {
    key, node,
    get file() { return file; },
    setError(message) { error.textContent = message ?? ''; error.hidden = !message; },
    /** Swap what the box asks for (salon: photo or video of the work space). */
    ask({ label: l, hint: h, video }) {
      labelText.textContent = l;
      hintText.textContent = h;
      picker.accept = [...PHOTO_TYPES, ...(video ? SPACE_VIDEO_TYPES : [])].join(',');
      if (file && isVideoFile(file) && !video) { file = null; picker.value = ''; showFile(); }
    },
  };
}

const SALON_SPACE = { label: 'Photo or video of your salon', hint: 'Show your work space, chairs and tools (and products, if you sell them), with a piece of paper with "Pluger" and today’s date. A short video (up to 25 MB) works best.' };

function photoSection({ salon = false } = {}) {
  const pickers = PHOTO_FIELDS.map(photoPicker);
  let isSalon = false;
  const stock = pickers.find((p) => p.key === 'stockPhoto');
  const setSalon = (yes) => {
    isSalon = yes;
    const field = PHOTO_FIELDS.find((f) => f.key === 'stockPhoto');
    stock.ask(yes ? { ...SALON_SPACE, video: true } : { label: field.label, hint: field.hint, video: false });
  };
  setSalon(salon);
  const node = el('div', { class: 'stack' }, [
    el('h2', { class: 'section-title', text: 'Prove it’s you' }),
    el('p', { class: 'field__hint', text: 'Only Pluger admins can see these photos. We delete them as soon as your shop is approved or declined.' }),
    ...pickers.map((p) => p.node),
  ]);
  return {
    node,
    setSalon,
    check() {
      const files = Object.fromEntries(pickers.map((p) => [p.key, p.file]));
      const { ok, errors } = checkApplicationPhotos(files, { salon: isSalon });
      for (const p of pickers) p.setError(errors[p.key] ?? null);
      return { ok, files };
    },
  };
}

function shopForm({ shop, profile, session, onSaved, withPhotos }) {
  const fields = {
    name: input({ id: 's-name', label: 'Shop name', value: shop?.name ?? '' }),
    about: textArea({ id: 's-about', label: 'What you sell', value: shop?.about ?? '', rows: 3 }),
    city: input({ id: 's-city', label: 'Town or city you send from', autocomplete: 'address-level2', value: shop?.city ?? '' }),
    phone: input({ id: 's-phone', label: 'Shop cell number', type: 'tel', autocomplete: 'tel', value: showPhone(shop?.phone ?? profile?.phone ?? ''), hint: 'Pluger calls this number before approving your shop. Buyers do not see it.' }),
  };
  const photos = withPhotos ? photoSection() : null;
  // Asked when applying: a salon takes bookings and pays a monthly advert fee to go live.
  const kindError = el('p', { class: 'field__error', role: 'alert' });
  kindError.hidden = true;
  const salonNote = el('p', { class: 'message message--warning', text: 'Salons go live once they pay a monthly advert fee. Pluger checks your salon; you choose your advert plan and pay its fee. Meanwhile you can add your services and preview your page. Clients book for free and pay you at the salon; Pluger takes no cut on services.' });
  salonNote.hidden = true;
  const kindOpt = (value, title, about) => {
    const radio = el('input', { type: 'radio', name: 's-kind', value });
    radio.addEventListener('change', () => { kindError.hidden = true; salonNote.hidden = value !== 'salon'; photos?.setSalon(value === 'salon'); });
    return el('label', { class: 'kind-choice__opt' }, [radio, el('span', {}, [el('b', { text: title }), el('span', { text: about })])]);
  };
  const kindRow = shop ? null : el('fieldset', { class: 'field' }, [
    el('legend', { class: 'field__label', text: 'Is your shop a salon?' }),
    el('p', { class: 'field__hint', text: 'Hair, nails, lashes, barbers and makeup: clients book a time with you.' }),
    el('div', { class: 'kind-choice' }, [kindOpt('salon', 'Yes, a salon', 'Services clients book, and products if you like'), kindOpt('shop', 'No, a shop', 'Products only')]),
    kindError,
    salonNote,
  ]);
  // Applying means agreeing to the Seller terms (recorded with their version).
  const agree = el('input', { type: 'checkbox', id: 's-agree', class: 'check__box' });
  const agreeError = el('p', { class: 'field__error' });
  agreeError.hidden = true;
  const agreeRow = shop ? null : el('div', { class: 'field' }, [
    el('label', { class: 'check', for: 's-agree' }, [agree, el('span', { class: 'check__label' }, ['I agree to the ', linkTo('#/seller-terms', 'Seller terms'), ' and the ', linkTo('#/returns', 'Returns policy')])]),
    agreeError,
  ]);
  const message = messageBox();
  const save = el('button', { type: 'submit', class: 'button button--primary', text: shop ? 'Save shop details' : 'Apply to sell' });
  const form = el('form', { class: 'form', novalidate: '' }, [...(kindRow ? [kindRow] : []), ...Object.values(fields).map((f) => f.node), ...(photos ? [photos.node] : []), ...(agreeRow ? [agreeRow] : []), message.node, save]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const values = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.input.value]));
    const { ok, errors, value } = checkShop(values);
    showErrors(fields, errors);
    const proof = photos ? photos.check() : { ok: true };
    const agreed = shop || agree.checked;
    agreeError.textContent = agreed ? '' : 'Please agree to the Seller terms to sell on Pluger.';
    agreeError.hidden = Boolean(agreed);
    const kind = form.querySelector('input[name="s-kind"]:checked')?.value ?? null;
    if (kindRow && !kind) { kindError.textContent = 'Choose whether your shop is a salon.'; kindError.hidden = false; }
    if (!ok || !proof.ok || !agreed || (kindRow && !kind)) { if (kindRow && !kind) kindRow.scrollIntoView({ block: 'center' }); return; }
    await whileBusy(save, 'Saving…', async () => {
      try {
        if (!shop) await acceptTerms('seller');
        const saved = shop ? await updateShop(shop.id, value) : await openShop(session.user.id, { ...value, ...(kind === 'salon' ? { kind: 'salon' } : {}) });
        if (!shop) forgetViewer(); // the menu now knows whether this is a shop or a salon
        if (photos) {
          save.textContent = 'Sending your photos…';
          await submitChecks(session.user.id, saved.id, proof.files);
        }
        onSaved(saved, message);
      } catch (error) {
        message.show(friendlyAuthError(error));
      }
    });
  });
  return form;
}

/** For a shop opened without its photos (or before the checks existed): send them now. */
function sendChecksForm({ shop, session, navigate }) {
  const photos = photoSection({ salon: shop.kind === 'salon' });
  const message = messageBox();
  const send = el('button', { type: 'submit', class: 'button button--primary', text: 'Send photos' });
  const form = el('form', { class: 'form', novalidate: '' }, [photos.node, message.node, send]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const proof = photos.check();
    if (!proof.ok) return;
    await whileBusy(send, 'Sending…', async () => {
      try {
        await submitChecks(session.user.id, shop.id, proof.files);
        navigate('#/sell');
      } catch (error) {
        message.show(friendlyAuthError(error));
      }
    });
  });
  return form;
}

export async function renderSell({ session, navigate, route }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(session.user.id)]);
  const bar = topBar({ profile, session });

  if (!shop) {
    return [
      bar,
      el('h1', { class: 'title', text: 'Sell on Pluger' }),
      el('ul', { class: 'plain-list' }, [
        el('li', { text: 'Free to open a shop. Pluger keeps 14% of each sale; you keep the rest.' }),
        el('li', { text: 'You arrange delivery with each buyer yourself (courier or collection) and agree any delivery cost with them outside Pluger. Pluger adds no delivery fee.' }),
        el('li', { text: 'Every shop and every product is checked before it goes live, to keep fakes off Pluger. We will call you.' }),
      ]),
      shopForm({ shop: null, profile, session, withPhotos: true, onSaved: () => navigate('#/sell') }),
      tabBar('sell'),
    ];
  }

  const [products, checks] = await Promise.all([shopProducts(shop.id), shop.status === 'pending' ? getChecks(shop.id).catch(() => null) : null]);
  const status = STATUS_TEXT[shop.status] ?? STATUS_TEXT.pending;
  const room = canAddProduct(products);
  const salon = shop.kind === 'salon';
  // A salon that takes clients at the salon must have its spot on the map, for Directions.
  let needsPin = false;
  if (salon && shop.status !== 'suspended' && shop.serve_salon !== false) {
    const { getSalonAddress, cleanPin } = await import('../market/salon.js');
    const address = await getSalonAddress(shop.id, session.user.id).catch(() => undefined);
    needsPin = address !== undefined && !cleanPin(address?.lat, address?.lng);
  }
  const [specialsOpen, advertsOpen] = await Promise.all([specialsOn(), advertsOn()]);
  const menuCard = (href, title, about, wide = false) => el('a', { href, class: `feature-card${wide ? ' feature-card--wide' : ''}` }, [el('b', { class: 'feature-card__title', text: title }), el('span', { class: 'feature-card__about', text: about })]);

  if (shop.status === 'pending' && !checks) {
    return [bar, el('h1', { class: 'title', text: shop.name }), el('p', { class: 'status status--pending', text: 'Photos needed' }), el('p', { class: 'lead', text: 'Send these 3 photos so Pluger can check your shop.' }), sendChecksForm({ shop, session, navigate }), tabBar('sell')];
  }

  function sellerRow(product) {
    const toggle = el('button', { type: 'button', class: 'text-button', text: product.hidden ? 'Show' : 'Hide' });
    const review = PRODUCT_STATUS[product.status ?? 'approved'];
    const tone = product.status === 'approved' ? 'approved' : product.status === 'rejected' ? 'suspended' : 'pending';
    const row = el('div', { class: product.hidden ? 'line line--muted' : 'line' }, [
      el('a', { href: `#/product/${product.id}`, class: 'line__photo' }, [productPhoto(product.photos?.[0], product.title)]),
      el('div', { class: 'line__body' }, [
        el('a', { href: `#/sell/edit/${product.id}`, class: 'line__title', text: product.title }),
        el('span', { class: `status status--${tone}`, text: review.tag }),
        ...(product.status === 'rejected' && product.review_note ? [el('span', { class: 'line__meta', text: `To fix: ${product.review_note}` })] : []),
        el('span', { class: 'line__meta', text: `${formatRand(product.price_cents)} · you get ${formatRand(sellerShare(product.price_cents))}` }),
        el('span', { class: 'line__meta', text: popularityText(product) }),
        el('span', { class: product.stock === 0 ? 'line__meta stock--out' : 'line__meta', text: `${product.stock === 0 ? 'Sold out' : `${product.stock} in stock`}${product.hidden ? ' · Hidden' : ''}` }),
        ...(product.options?.stock && product.stock > 0 ? [el('span', { class: 'line__meta', text: product.options.values.map((v) => `${v}: ${product.options.stock[v] ?? 0}`).join(' · ') })] : []),
        el('div', { class: 'line__actions' }, [el('a', { href: `#/sell/edit/${product.id}`, class: 'text-link', text: 'Edit' }), toggle]),
      ]),
    ]);
    toggle.addEventListener('click', () => whileBusy(toggle, '…', async () => {
      try {
        await setHidden(product.id, !product.hidden);
        product.hidden = !product.hidden;
        row.replaceWith(sellerRow(product));
      } catch (error) {
        toggle.after(el('span', { class: 'field__error', text: friendlyAuthError(error) }));
      }
    }));
    return row;
  }

  const list = products.length
    ? el('div', { class: 'stack' }, products.map(sellerRow))
    : el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text: 'No products yet. Add your first one with a clear photo, an honest description and how many you have.' })]);

  const limits = el('div', { class: 'limits' }, [
    el('b', { text: 'New seller limits' }),
    el('ul', { class: 'plain-list' }, [
      el('li', { text: `Up to ${NEW_SELLER.maxProducts} products (you have ${room.used}).` }),
      el('li', { text: `Up to ${formatRand(NEW_SELLER.maxSalesCents)} in sales.` }),
      el('li', { text: 'Send every order with a tracked courier and add the tracking number, or let the buyer collect it.' }),
      el('li', { text: `Your money is released after your first ${NEW_SELLER.ordersToGraduate} successful orders (delivered, no complaints).` }),
    ]),
    el('span', { class: 'field__hint', text: `The limits lift after ${NEW_SELLER.ordersToGraduate} successful orders.` }),
  ]);


  if (salon && shop.status === 'approved') {
    if (route?.screen === 'sell-products') {
      return [
        bar,
        el('a', { href: '#/sell', class: 'back-link', text: '‹ My salon' }),
        el('h1', { class: 'title', text: `Products I sell (${products.length})` }),
        el('p', { class: 'lead', text: 'Only if your salon also sells things, like edge control. You deliver them to buyers like any shop (courier, or they collect).' }),
        ...(room.ok ? [el('a', { href: '#/sell/new', class: 'button button--primary', text: 'Add a product' })] : []),
        list,
        el('div', { class: 'link-row' }, [el('a', { href: '#/sell/orders', class: 'button button--quiet', text: 'Orders to send' }), el('a', { href: '#/sell/wallet', class: 'button button--quiet', text: 'Wallet' })]),
        el('p', { class: 'field__hint', text: `Pluger takes no cut on your services. On products it keeps ${Math.round(COMMISSION_RATE * 100)}% of the price.` }),
        tabBar('sell'),
      ];
    }
  }

  return [
    bar,
    el('div', { class: 'stack' }, [
      el('h1', { class: 'title', text: shop.name }),
      el('p', { class: `status status--${shop.status}`, text: status.tag }),
      el('p', { class: 'lead', text: salon && shop.status === 'approved' ? 'Clients can see your salon and book. Pick what you want to do.' : status.text }),
      el('div', { class: 'link-row' }, [
        el('a', { href: '#/sell/shop', class: 'text-link', text: shop.kind === 'salon' ? 'Edit name, about and phone' : 'Edit shop details' }),
        el('a', { href: `#/shop/${shop.id}`, class: 'text-link', text: shop.kind === 'salon' ? 'See your salon page and reviews' : 'See your shop page and reviews' }),
      ]),
    ]),
    ...(salon && shop.status === 'pending' ? [el('p', { class: 'message message--warning', text: 'Your salon goes live once its advert fee is paid and Pluger approves it. Choose your plan under Advert fee. Meanwhile, add your services and preview your page.' })] : []),
    ...(needsPin ? [el('a', { href: '#/sell/details', class: 'message message--warning', text: 'Mark where your salon is on the map (Salon details), so booked clients get the right directions. ›' })] : []),
    ...(salon && shop.status !== 'suspended' ? [el('div', { class: 'feature-cards' }, (shop.status === 'approved' ? [
      ['#/sell/bookings', 'Bookings', 'Today, arrivals, private requests'],
      ['#/sell/service/new', 'Add a product or service', 'With photos, options and add-ons'],
      ['#/sell/salon', 'Services and prices', 'Change, hide or remove'],
      ['#/sell/salon?stylists', 'Stylists', 'Who works here'],
      ['#/sell/details', 'Salon details', 'Address, private sessions, paying'],
      ['#/sell/salon?hours', 'Opening hours', 'When you open'],
      ['#/sell/plan', 'Advert plan', 'Your plan and how to pay'],
      ...(specialsOpen ? [['#/sell/special', 'Weekly special', 'Take a percentage off for a week']] : []),
      ...(advertsOpen ? [['#/sell/advert', 'Make an advert', 'A picture to post on social media']] : []),
      ['#/sell/shop', 'Salon page look', 'Logo, and a picture or video'],
      ['#/sell/products', 'Products I sell', `${products.length} product${products.length === 1 ? '' : 's'}`],
      ['#/sell/orders', 'Orders to send', 'Add tracking numbers'],
      ['#/sell/wallet', 'Wallet', 'Money from products'],
      [`#/shop/${shop.id}`, 'See your salon page', 'As clients see it, with reviews'],
    ] : [
      ['#/sell/service/new', 'Add a service', 'With photos, options and add-ons'],
      ['#/sell/details', 'Salon details', 'Address, private sessions, paying'],
      ['#/sell/salon', 'Stylists and hours', 'Who works, and when you open'],
      ['#/sell/plan', 'Advert fee', 'Your plan and how to pay'],
      [`#/shop/${shop.id}`, 'Preview your salon page', 'Only you can see it until it goes live'],
    ]).map(([href, title, about]) => menuCard(href, title, about)))] : []),
    ...(salon && shop.status === 'approved' ? [
    ] : [
    ...(shop.status === 'approved' ? [el('div', { class: 'feature-cards' }, [
      menuCard('#/sell/orders', 'Orders to send', 'Add tracking numbers'),
      menuCard('#/sell/wallet', 'Wallet', 'Earnings and payouts'),
      menuCard('#/sell/shop', 'Shop page look', 'Logo, and a picture or video', true),
      menuCard('#/sell/plan', 'Boost your shop', 'A paid advert on Home for a month'),
      ...(specialsOpen ? [menuCard('#/sell/special', 'Weekly special', 'Take a percentage off for a week')] : []),
      ...(advertsOpen ? [menuCard('#/sell/advert', 'Make an advert', 'A picture to post on social media')] : []),
    ])] : [el('a', { href: '#/sell/shop', class: 'text-link', text: 'Add your logo, and a picture or video' })]),
    ...(shop.status === 'suspended' || salon ? [] : room.ok
      ? [el('a', { href: '#/sell/new', class: 'button button--primary', text: 'Add a product' })]
      : [el('p', { class: 'message message--warning', text: `You have reached the ${NEW_SELLER.maxProducts}-product limit for new sellers.` })]),
    ...(salon ? [] : [limits]),
    ...(salon ? [] : [el('h2', { class: 'section-title', text: `Your products (${products.length})` }), list,
      el('p', { class: 'field__hint', text: `Pluger keeps ${Math.round(COMMISSION_RATE * 100)}% of the price. "You get" is what is paid to you after a sale is delivered.` })]),
    ]),
    tabBar('sell'),
  ];
}

export async function renderSellShop({ session, navigate }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(session.user.id)]);
  if (!shop) {
    navigate('#/sell');
    return [];
  }
  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: 'Shop details' }),
    shopLook(shop),
    el('h2', { class: 'section-title', text: 'Details' }),
    shopForm({ shop, profile, session, withPhotos: false, onSaved: (_saved, message) => message.show('Saved.', 'success') }),
    el('div', { class: 'link-row' }, [
      el('a', { href: '#/sell', class: 'text-link', text: 'Back to your shop' }),
      el('a', { href: `#/shop/${shop.id}`, class: 'text-link', text: 'See your shop page' }),
    ]),
    tabBar('sell'),
  ];
}

/** Logo and a feature picture or video for the shop page; saved as soon as they are chosen. */
function shopLook(shop) {
  const message = messageBox();
  const piece = (key, label, hint, preview) => {
    const id = `look-${key}`;
    const picker = el('input', { type: 'file', id, accept: PHOTO_TYPES.join(','), class: 'visually-hidden' });
    const choose = el('label', { for: id, class: 'button button--quiet button--small', text: shop[`${key}_path`] ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}` });
    const remove = el('button', { type: 'button', class: 'text-button', text: 'Remove' });
    remove.hidden = !shop[`${key}_path`];
    const box = el('div', { class: `look-preview look-preview--${key}` });
    const draw = () => box.replaceChildren(preview());
    draw();
    const save = async (path) => {
      const saved = await updateShop(shop.id, { [`${key}_path`]: path });
      Object.assign(shop, { [`${key}_path`]: saved?.[`${key}_path`] ?? path });
      draw();
      remove.hidden = !shop[`${key}_path`];
    };
    const relabel = () => { choose.textContent = shop[`${key}_path`] ? `Change ${label.toLowerCase()}` : `Add ${label.toLowerCase()}`; };
    picker.addEventListener('change', () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (!file) return;
      if (!PHOTO_TYPES.includes(file.type)) { message.show('Choose a JPG, PNG or WebP photo.'); return; }
      if (file.size > 8 * 1024 * 1024) { message.show('That photo is too big. Choose one under 8 MB.'); return; }
      cropPhoto(file, { title: `Edit your ${label.toLowerCase()}`, hint: 'Drag to move, pinch or slide to zoom, rotate, and try a filter.' }).catch(() => null).then((edited) => {
        if (!edited) return;
        whileBusy(choose, 'Uploading…', async () => {
          try { await save(await uploadPhoto(shop.id, edited)); message.show(`${label} saved. It shows on your shop page now.`, 'success'); } catch (e) { message.show(friendlyAuthError(e)); }
        }).then(relabel);
      });
    });
    remove.addEventListener('click', () => whileBusy(remove, '…', async () => {
      try { await save(null); message.show(`${label} removed.`, 'success'); } catch (e) { message.show(friendlyAuthError(e)); }
    }).then(relabel));
    return el('div', { class: 'look-piece' }, [
      el('b', { text: label }),
      box,
      el('p', { class: 'field__hint', text: hint }),
      el('div', { class: 'line__actions' }, [choose, remove]),
      picker,
    ]);
  };
  // Feature: one picture or one short video, shown next to the shop name.
  const feature = (() => {
    const id = 'look-feature';
    const picker = el('input', { type: 'file', id, accept: [...PHOTO_TYPES, ...VIDEO_TYPES].join(','), class: 'visually-hidden' });
    const label = () => (shop.feature_path ? 'Change picture or video' : 'Add picture or video');
    const choose = el('label', { for: id, class: 'button button--quiet button--small', text: label() });
    const remove = el('button', { type: 'button', class: 'text-button', text: 'Remove' });
    const box = el('div', { class: 'look-preview look-preview--feature' });
    const draw = () => {
      remove.hidden = !shop.feature_path;
      choose.textContent = label();
      box.replaceChildren(!shop.feature_path ? el('span', { class: 'look-empty', text: 'Nothing yet' })
        : shop.feature_kind === 'video' ? clipVideo(shop, { 'aria-label': 'Your shop video' })
          : el('img', { src: photoUrl(shop.feature_path), alt: 'Your feature picture' }));
      const v = box.querySelector('video'); if (v) { v.muted = true; v.play?.().catch(() => {}); }
    };
    draw();
    const save = async (path, kind, clip = null) => {
      const fields = { feature_path: path, feature_kind: kind, feature_start: clip?.start ?? null, feature_end: clip?.end ?? null };
      const saved = await updateShop(shop.id, fields);
      Object.assign(shop, { ...fields, ...(saved ? { feature_path: saved.feature_path, feature_kind: saved.feature_kind, feature_start: saved.feature_start ?? fields.feature_start, feature_end: saved.feature_end ?? fields.feature_end } : {}) });
      draw();
    };
    picker.addEventListener('change', async () => {
      const file = picker.files?.[0];
      picker.value = '';
      if (!file) return;
      if (file.type.startsWith('video/')) {
        const first = checkShopVideo({ type: file.type, size: file.size });
        if (!first.ok) { message.show(first.error); return; }
        const clip = await trimVideo(file);
        if (!clip) return;
        const known = clip.duration > 0;
        const check = checkShopVideo({ type: file.type, size: file.size, seconds: known ? clip.end - clip.start : null });
        if (!check.ok) { message.show(check.error); return; }
        whileBusy(choose, 'Uploading…', async () => {
          try {
            await save(await uploadVideo(shop.id, file), 'video', known ? { start: clip.start, end: clip.end } : null);
            message.show(known ? `Video saved (${clock(clip.start)} to ${clock(clip.end)}). It shows next to your shop name now.` : 'Video saved. It shows next to your shop name now.', 'success');
          } catch (e) { message.show(friendlyAuthError(e)); }
        }).then(draw);
        return;
      }
      if (!PHOTO_TYPES.includes(file.type)) { message.show('Choose a JPG, PNG or WebP photo, or an MP4, WebM or MOV video.'); return; }
      if (file.size > 8 * 1024 * 1024) { message.show('That photo is too big. Choose one under 8 MB.'); return; }
      const edited = await cropPhoto(file, { aspect: 16 / 9, title: 'Edit your picture', hint: 'Drag to move, pinch or slide to zoom, rotate, and try a filter. It shows wide, next to your shop name.' }).catch(() => null);
      if (!edited) return;
      whileBusy(choose, 'Uploading…', async () => {
        try { await save(await uploadPhoto(shop.id, edited), 'photo'); message.show('Picture saved. It shows next to your shop name now.', 'success'); } catch (e) { message.show(friendlyAuthError(e)); }
      }).then(draw);
    });
    remove.addEventListener('click', () => whileBusy(remove, '…', async () => {
      try { await save(null, null); message.show('Picture or video removed.', 'success'); } catch (e) { message.show(friendlyAuthError(e)); }
    }).then(draw));
    return el('div', { class: 'look-piece look-piece--wide' }, [
      el('b', { text: 'Feature picture or video' }),
      box,
      el('p', { class: 'field__hint', text: 'Shows next to your shop name (under it on a phone). A photo you can crop, rotate and filter, or a video up to 25 MB (MP4, WebM or MOV) that you trim to 1 minute or less. Videos play on mute and loop.' }),
      el('div', { class: 'line__actions' }, [choose, remove]),
      picker,
    ]);
  })();

  return el('section', { class: 'stack look', id: 'look' }, [
    el('h2', { class: 'section-title', text: 'How your shop page looks' }),
    el('p', { class: 'field__hint', text: 'A logo and a feature picture or video make your shop page feel like your own brand. The feature picture or video shows on laptops and tablets, not on phones. The top of your page shows your products moving with short advert lines. Only use photos and videos you own; Pluger removes ones that break the rules.' }),
    el('div', { class: 'look-grid' }, [
      piece('logo', 'Logo', 'Square works best. Without one, your initials show.', () => (shop.logo_path
        ? el('img', { src: photoUrl(shop.logo_path), alt: 'Your logo' })
        : el('span', { class: 'look-initials', text: shopInitials(shop.name) }))),
      feature,
    ]),
    message.node,
  ]);
}
