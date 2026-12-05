// Add or edit a product: photos of four sides (front required; back, left and right optional; each cropped), name, description,
// department and type (or the seller's own words), who it is for, price
// (with what the seller keeps) and stock. New products, and changes to what
// shoppers read or see, wait for an admin's review.

import { myShop, getProductRaw as getProduct, saveProduct, uploadPhoto, photoUrl, shopProducts } from '../market/api.js';
import { checkProduct, checkPhotoFile, PHOTO_TYPES } from '../market/validate.js';
import { CATEGORIES, AUDIENCES, OTHER, typesFor } from '../market/catalog.js';
import { optionKind, checkOptions, splitChoices, readCount, BEAUTY_LABELS, BEAUTY_PRESETS } from '../market/options.js';
import { PRODUCT_STATUS, brandsMentioned, canAddProduct, NEW_SELLER } from '../market/review.js';
import { formatRand, parseRand, sellerShare, centsToInput } from '../market/money.js';
import { cropPhoto } from '../market/cropper.js';
import { input, textArea, select, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { addKindSwitch } from './salon-owner.js';
import { el, messageBox, whileBusy } from '../dom.js';

export async function renderProductEdit({ session, route, navigate }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(session.user.id)]);
  const bar = topBar({ profile, session });
  if (!shop || shop.status === 'suspended') {
    navigate('#/sell');
    return [];
  }
  const editing = route.screen === 'sell-edit';
  const salon = shop.kind === 'salon'; // a salon also sells take-home products, delivered like any shop's
  const product = editing ? await getProduct(route.id, session.user.id) : null;
  if (editing && (!product || product.shop_id !== shop.id)) {
    return [bar, el('p', { class: 'message message--error', role: 'alert', text: 'This product was not found in your shop.' }), el('a', { href: '#/sell', class: 'text-link', text: 'Back to your shop' }), tabBar('sell')];
  }
  if (!editing) {
    const room = canAddProduct(await shopProducts(shop.id));
    if (!room.ok) {
      return [bar, el('h1', { class: 'title', text: 'Product limit reached' }), el('p', { class: 'lead', text: `New sellers can list up to ${NEW_SELLER.maxProducts} products until they have ${NEW_SELLER.ordersToGraduate} successful orders. Hide or edit an existing product instead.` }), el('a', { href: '#/sell', class: 'button button--primary', text: 'Back to your shop' }), tabBar('sell')];
    }
  }

  // ---- Photos: four sides of the product. Front is required; back, left and
  // right are optional. Saved ones are kept by path; new ones are cropped blobs.
  const SIDES = [
    { id: 'front', name: 'Front', hint: 'Required' },
    { id: 'back', name: 'Back', hint: 'Optional' },
    { id: 'left', name: 'Left side', hint: 'Optional' },
    { id: 'right', name: 'Right side', hint: 'Optional' },
  ];
  /** @type {Record<string, { path: string } | { blob: Blob, preview: string } | null>} */
  const slots = { front: null, back: null, left: null, right: null };
  (product?.photos ?? []).forEach((path, i) => {
    const side = product?.photo_sides?.[i] ?? SIDES[i]?.id;
    if (side && !slots[side]) slots[side] = { path };
  });
  const photoError = el('p', { class: 'field__error', id: 'photos-error', role: 'alert' });
  photoError.hidden = true;
  const strip = el('div', { class: 'photo-strip' });
  const pickers = Object.fromEntries(SIDES.map((side) => {
    const input = el('input', { type: 'file', id: `photo-${side.id}`, accept: PHOTO_TYPES.join(','), class: 'visually-hidden' });
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      const problem = checkPhotoFile(file);
      if (problem) { photoError.textContent = problem; photoError.hidden = false; return; }
      try {
        const blob = await cropPhoto(file, { title: `${side.name} of the product`, hint: `Show the ${side.name.toLowerCase()} of the product. The whole photo shows, so nothing is cut off; zoom in only if you want to crop.`, startWhole: true });
        if (blob) { slots[side.id] = { blob, preview: URL.createObjectURL(blob) }; photoError.hidden = true; }
      } catch { photoError.textContent = `"${file.name}" could not be opened. Try another photo.`; photoError.hidden = false; }
      drawPhotos();
    });
    return [side.id, input];
  }));

  function drawPhotos() {
    strip.replaceChildren(...SIDES.map((side) => {
      const photo = slots[side.id];
      if (!photo) {
        return el('label', { for: `photo-${side.id}`, class: `photo-tile photo-tile--add${side.id === 'front' ? ' photo-tile--needed' : ''}` }, [
          el('span', { text: '+' }), el('span', { class: 'photo-tile__side', text: side.name }), el('span', { class: 'photo-tile__hint', text: side.hint }),
        ]);
      }
      const remove = el('button', { type: 'button', class: 'photo-tile__remove', 'aria-label': `Remove the ${side.name.toLowerCase()} photo`, text: '×' });
      remove.addEventListener('click', () => { slots[side.id] = null; drawPhotos(); });
      const change = el('label', { for: `photo-${side.id}`, class: 'photo-tile__make-main', text: 'Change' });
      return el('div', { class: 'photo-tile' }, [
        el('img', { src: 'blob' in photo ? photo.preview : photoUrl(photo.path), alt: `${side.name} of the product` }),
        el('span', { class: 'photo-tile__main photo-tile__label', text: side.name }),
        change, remove,
      ]);
    }));
  }
  drawPhotos();

  // ---- Department, type, or the seller's own words.
  const startType = product ? (product.category === OTHER || typesFor(product.category).includes(product.subcategory) ? product.subcategory : OTHER) : '';
  const fields = {
    title: input({ id: 'p-title', label: 'Product name', value: product?.title ?? '' }),
    description: textArea({ id: 'p-description', label: 'Description', value: product?.description ?? '', rows: 5, hint: 'Sizes, colours, materials and anything a buyer should know.' }),
    category: select({ id: 'p-category', label: 'Category', options: salon ? CATEGORIES.filter((c) => c.id === 'beauty' || c.id === product?.category) : CATEGORIES, value: product?.category ?? (salon ? 'beauty' : '') }),
    type: select({ id: 'p-type', label: 'Type', options: [], value: '' }),
    ownType: input({ id: 'p-own-type', label: 'What kind of product is it?', value: product && startType === OTHER ? product.subcategory : (product?.category === OTHER ? product.subcategory : ''), hint: 'In your own words, e.g. "Beaded keyrings" or "Braiding hair".' }),
    audience: select({ id: 'p-audience', label: 'Who is it for? (optional)', options: AUDIENCES, value: product?.audience ?? '', placeholder: 'Anyone' }),
    price: input({ id: 'p-price', label: 'Price', inputmode: 'decimal', prefix: 'R', value: product ? centsToInput(product.price_cents) : '' }),
    stock: input({ id: 'p-stock', label: 'How many you have', inputmode: 'numeric', value: product ? String(product.stock) : '' }),
  };
  function fillTypes(keep) {
    const department = fields.category.input.value;
    const types = typesFor(department);
    const options = [el('option', { value: '', text: 'Choose…' }), ...types.map((t) => el('option', { value: t, text: t })), el('option', { value: OTHER, text: 'Something else (type your own)' })];
    fields.type.input.replaceChildren(...options);
    fields.type.input.value = keep && [...types, OTHER].includes(keep) ? keep : '';
    fields.type.node.hidden = !department || department === OTHER;
    syncOwn();
  }
  function syncOwn() {
    const department = fields.category.input.value;
    fields.ownType.node.hidden = !(department === OTHER || (department && fields.type.input.value === OTHER));
  }
  fields.category.input.addEventListener('change', () => fillTypes(''));
  fields.type.input.addEventListener('change', syncOwn);
  fillTypes(startType);

  // ---- Sizes (clothing and shoes, required) or choices (beauty, optional).
  const counts = {};
  let picked = new Set(product?.options?.values ?? []);
  if (product?.options?.values?.length && !product.options.stock) product.options.values.forEach((v, i) => { counts[v] = i === 0 ? String(product.stock ?? 0) : ''; });
  let beautyLabel = product?.category === 'beauty' ? (product?.options?.label ?? '') : '';
  // How many of each size or option. Older products kept one count for all
  // sizes, so their first size starts with that count to adjust.
  for (const [v, n] of Object.entries(product?.options?.stock ?? {})) counts[v] = String(n);
  const countsBox = el('div', { class: 'size-counts-wrap' });
  const totalLine = el('p', { class: 'size-total', 'aria-live': 'polite' });
  function syncTotal() {
    const list = [...picked];
    fields.stock.node.hidden = list.length > 0;
    if (!list.length) { totalLine.textContent = ''; return; }
    const nums = list.map((v) => readCount(counts[v]));
    const total = nums.reduce((a, n) => a + (n ?? 0), 0);
    totalLine.textContent = `Total: ${total} in stock`;
    if (nums.every((n) => n !== null)) fields.stock.input.value = String(total);
  }
  function drawCounts() {
    const list = [...picked];
    if (!list.length) { countsBox.replaceChildren(); syncTotal(); return; }
    const label = optionKind(fields.category.input.value)?.kind === 'sizes' ? 'size' : (beautyLabel || 'choice').toLowerCase();
    countsBox.replaceChildren(
      el('span', { class: 'field__label', id: 'counts-label', text: `How many you have in each ${label}` }),
      el('p', { class: 'field__hint', text: 'Enter 0 for one you have run out of. Buyers cannot order more than you have.' }),
      el('div', { class: 'size-counts', role: 'group', 'aria-labelledby': 'counts-label' }, list.map((v) => {
        const box = el('input', { class: 'input', id: `count-${list.indexOf(v)}`, inputmode: 'numeric', 'aria-label': `How many in ${v}`, placeholder: '0' });
        box.value = counts[v] ?? '';
        box.addEventListener('input', () => { counts[v] = box.value; box.closest('.size-count').classList.remove('size-count--bad'); optionsError.hidden = true; syncTotal(); });
        return el('div', { class: 'size-count', 'data-choice': v }, [el('span', { class: 'size-count__name', text: v }), box]);
      })),
      totalLine,
    );
    syncTotal();
  }
  const optionsError = el('p', { class: 'field__error', role: 'alert' });
  optionsError.hidden = true;
  const optionsBox = el('div', { class: 'field options-field' });
  function drawOptions() {
    const kind = optionKind(fields.category.input.value);
    optionsBox.hidden = !kind;
    if (!kind) { optionsBox.replaceChildren(); return; }
    if (kind.kind === 'sizes') {
      const chips = kind.sizes.map((size) => {
        const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(picked.has(size)), text: size });
        b.addEventListener('click', () => { picked.has(size) ? picked.delete(size) : picked.add(size); b.setAttribute('aria-pressed', String(picked.has(size))); optionsError.hidden = true; drawCounts(); });
        return b;
      });
      const all = el('button', { type: 'button', class: 'text-button', text: 'Select all' });
      all.addEventListener('click', () => { kind.sizes.filter((x) => x !== 'One size').forEach((x) => picked.add(x)); drawOptions(); });
      optionsBox.replaceChildren(
        el('span', { class: 'field__label', id: 'sizes-label', text: 'Sizes you have' }),
        el('p', { class: 'field__hint', text: fields.category.input.value === 'shoes' ? 'Tap every UK size you can send. Buyers must pick one.' : 'Tap every size you can send. Buyers must pick one.' }),
        el('div', { class: 'size-chips', role: 'group', 'aria-labelledby': 'sizes-label' }, chips),
        all, countsBox, optionsError,
      );
      drawCounts();
      return;
    }
    // Beauty: what buyers choose (optional), then the choices.
    const labelSelect = el('select', { class: 'input', id: 'p-choice-label', 'aria-label': 'What buyers choose' }, [
      el('option', { value: '', text: 'No choices (one product)' }),
      ...BEAUTY_LABELS.map((l) => el('option', { value: l, text: l === 'Size' ? 'Size (like 50 ml or 100 ml)' : l })),
    ]);
    labelSelect.value = beautyLabel;
    labelSelect.addEventListener('change', () => { beautyLabel = labelSelect.value; picked = new Set(); drawOptions(); });
    const parts = [el('label', { class: 'field__label', for: 'p-choice-label', text: 'What do buyers choose? (optional)' }), labelSelect];
    if (beautyLabel) {
      const typed = el('input', { class: 'input', id: 'p-choices', 'aria-label': `${beautyLabel}s`, placeholder: beautyLabel === 'Shade' ? 'Ivory, Sand, Caramel, Espresso' : beautyLabel === 'Scent' ? 'Vanilla, Rose, Unscented' : 'Separate with commas' });
      typed.value = [...picked].join(', ');
      typed.addEventListener('input', () => { picked = new Set(splitChoices(typed.value)); optionsError.hidden = true; drawCounts(); });
      const presets = (BEAUTY_PRESETS[beautyLabel] ?? []).map((v) => {
        const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(picked.has(v)), text: v });
        b.addEventListener('click', () => { picked.has(v) ? picked.delete(v) : picked.add(v); typed.value = [...picked].join(', '); b.setAttribute('aria-pressed', String(picked.has(v))); drawCounts(); });
        return b;
      });
      parts.push(el('label', { class: 'field__label', for: 'p-choices', text: `${beautyLabel}s you have` }), typed, el('p', { class: 'field__hint', text: 'Separate them with commas. Buyers must pick one.' }), ...(presets.length ? [el('div', { class: 'size-chips' }, presets)] : []));
    }
    if (beautyLabel) parts.push(countsBox);
    parts.push(optionsError);
    optionsBox.replaceChildren(...parts);
    drawCounts();
  }
  fields.category.input.addEventListener('change', () => { picked = new Set(); beautyLabel = ''; drawOptions(); syncTotal(); });
  drawOptions();

  const youGet = el('p', { class: 'field__hint', 'aria-live': 'polite' });
  const updateYouGet = () => {
    const cents = parseRand(fields.price.input.value);
    youGet.textContent = cents ? `You get ${formatRand(sellerShare(cents))} after Pluger's 14%.` : '';
  };
  fields.price.input.addEventListener('input', updateYouGet);
  updateYouGet();
  fields.price.node.append(youGet);

  // ---- A gentle warning when the listing names a big brand.
  const brandWarning = el('p', { class: 'message message--warning', role: 'status' });
  const checkBrands = () => {
    const brands = brandsMentioned(fields.title.input.value, fields.description.input.value);
    brandWarning.hidden = brands.length === 0;
    brandWarning.textContent = brands.length ? `Your listing mentions ${brands.map((b) => b.toUpperCase()).join(', ')}. Pluger only allows big-brand products with proof you may sell them (an invoice or a reseller letter). The reviewer will ask for it. If it is your own design, remove the brand name.` : '';
  };
  fields.title.input.addEventListener('input', checkBrands);
  fields.description.input.addEventListener('input', checkBrands);
  checkBrands();

  const hidden = el('input', { type: 'checkbox', id: 'p-hidden', class: 'check__box' });
  hidden.checked = product?.hidden === true;
  const message = messageBox();
  const save = el('button', { type: 'submit', class: 'button button--primary', text: editing ? 'Save changes' : salon ? 'Save product and back to my salon' : 'Send for review' });

  const statusBox = [];
  if (product) {
    const status = PRODUCT_STATUS[product.status ?? 'approved'];
    statusBox.push(el('div', { class: `review-box review-box--${product.status}` }, [
      el('b', { text: status.tag }),
      el('span', { text: product.status === 'rejected' && product.review_note ? `Reviewer: "${product.review_note}". ${status.about}` : status.about }),
    ]));
  }

  const form = el('form', { class: 'form', novalidate: '' }, [
    ...statusBox,
    el('div', { class: 'field' }, [
      el('span', { class: 'field__label', text: 'Photos: the four sides of the product' }),
      el('p', { class: 'field__hint', text: 'The front is required. Add the back and both sides too, so buyers can see the whole product.' }),
      strip, ...Object.values(pickers), photoError,
    ]),
    fields.title.node,
    fields.description.node,
    brandWarning,
    fields.category.node,
    fields.type.node,
    fields.ownType.node,
    fields.audience.node,
    optionsBox,
    fields.price.node,
    fields.stock.node,
    el('label', { class: 'check check--tall', for: 'p-hidden' }, [hidden, el('span', { class: 'check__text' }, [el('span', { class: 'check__label', text: 'Hide from shoppers' }), el('span', { class: 'check__hint', text: 'Keep it in your shop without showing it, for example while you restock.' })])]),
    el('p', { class: 'field__hint', text: editing ? 'Changing the name, description, category, photos or price sends the product back for a quick review. Stock and hiding change straight away.' : 'Pluger checks every new product before shoppers see it, usually within a day.' }),
    message.node,
    save,
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const values = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.input.value]));
    const choiceCheck = checkOptions(values.category, { label: values.category === 'beauty' ? beautyLabel : 'Size', values: [...picked], counts });
    if (choiceCheck.ok && choiceCheck.value) values.stock = String(choiceCheck.total);
    if (!choiceCheck.ok && picked.size) values.stock = '0'; // the error shows on the sizes instead
    const { ok, errors, value } = checkProduct(values);
    showErrors(fields, errors);
    if (!slots.front) {
      photoError.textContent = 'Add a photo of the front of the product.';
      photoError.hidden = false;
    }
    countsBox.querySelectorAll('.size-count').forEach((row) => row.classList.toggle('size-count--bad', row.dataset.choice === choiceCheck.missing));
    optionsError.textContent = choiceCheck.error ?? '';
    optionsError.hidden = choiceCheck.ok;
    if (!ok || !slots.front || !choiceCheck.ok) { if (!choiceCheck.ok) optionsBox.scrollIntoView({ block: 'center' }); return; }
    await whileBusy(save, 'Saving…', async () => {
      try {
        const filled = SIDES.filter((side) => slots[side.id]);
        const paths = [];
        for (const [i, side] of filled.entries()) {
          const photo = slots[side.id];
          save.textContent = 'blob' in photo ? `Uploading photo ${i + 1} of ${filled.length}…` : 'Saving…';
          const path = 'blob' in photo ? await uploadPhoto(shop.id, photo.blob) : photo.path;
          slots[side.id] = { path };
          paths.push(path);
        }
        const saved = await saveProduct(shop.id, product?.id ?? null, { ...value, options: choiceCheck.value, photos: paths, photo_sides: filled.map((side) => side.id), hidden: hidden.checked });
        navigate(salon && !editing ? '#/sell' : `#/product/${saved.id}`);
      } catch (error) {
        message.show(error?.message === 'Could not read that photo' ? 'One of the photos could not be read. Try another.' : friendlyAuthError(error));
      }
    });
  });

  return [
    bar,
    el('h1', { class: 'title', text: editing ? 'Edit product' : salon ? 'Add a product or service' : 'Add a product' }),
    ...(salon && !editing ? [addKindSwitch('product'), el('p', { class: 'lead', text: 'Things clients take home, like edge control or hair food. Clients pay on Pluger, and you deliver it to them (courier, or they collect at the salon), like any shop. Pluger checks each new product before clients see it.' })] : []),
    form,
    el('a', { href: '#/sell', class: 'text-link', text: salon ? 'Back to my salon' : 'Back to your shop' }),
    tabBar('sell'),
  ];
}
