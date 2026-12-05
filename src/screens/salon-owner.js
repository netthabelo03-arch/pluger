// The salon owner's forms.
//   #/sell/service/new     add a service (the Service side of "Add a product or service")
//   #/sell/service/<id>    change a service
//   #/sell/details         salon details: where clients are seen, private sessions, paying
// Adding a product for a salon stays on #/sell/new, with the same switch on top.

import {
  salonDetails, saveService, getSalonAddress, saveSalonDetails, checkService, checkSalonDetails, cleanPin, durationText, priceLabel, timeLabel,
  BLOCK_DAYS, blockDaysOf, NO_SHOW_LIMIT,
  SERVICE_CATEGORIES, PRICE_TYPES, AFTER_MINUTES, SERVICE_MINUTES, ADDON_MINUTES, MAX_EXTRAS, MAX_SERVICE_PHOTOS, PAY_METHODS, SALON_EXTRAS, PRIVATE_WHERE, todayHoursText,
} from '../market/salon.js';
import { myShop, uploadPhoto, photoUrl } from '../market/api.js';
import { cropPhoto } from '../market/cropper.js';
import { checkPhotoFile, PHOTO_TYPES } from '../market/validate.js';
import { centsToInput } from '../market/money.js';
import { input, select, textArea, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { locateOnce } from '../community/locate.js';
import { project, unproject, tilesAround, ATTRIBUTION } from '../community/runmap.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy } from '../dom.js';

const errorText = (e) => (e?.message && e.code === '22023' ? e.message.replace(/\.?$/, '.') : friendlyAuthError(e));
const back = (href, label) => el('a', { href, class: 'back-link', text: `‹ ${label}` });
const step = (text) => el('span', { class: 'form-step', text });

/** The switch on top of "Add a product or service": two links, one marked as current. */
export function addKindSwitch(active) {
  const seg = (id, text, href) => el('a', { href, class: 'seg__item', ...(active === id ? { 'aria-current': 'page' } : {}), text });
  return el('nav', { class: 'seg', 'aria-label': 'What are you adding?' }, [seg('service', 'Service', '#/sell/service/new'), seg('product', 'Product', '#/sell/new')]);
}

function notSalon(bar) {
  return [bar, el('div', { class: 'empty' }, [
    el('h1', { class: 'empty__title', text: 'This shop isn’t a salon' }),
    el('p', { class: 'empty__text', text: 'Services and salon details are for shops that signed up as salons. If your shop is a salon, ask Pluger to change it.' }),
    el('a', { href: '#/sell', class: 'button button--primary', text: 'Back to My shop' }),
  ]), tabBar('sell')];
}

/** Chips where any number can be on. */
function toggleChips(items, chosen, label, onChange = () => {}) {
  const set = new Set(chosen);
  const node = el('div', { class: 'size-chips', role: 'group', 'aria-label': label }, items.map((item) => {
    const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(set.has(item.id)), text: item.name });
    b.addEventListener('click', () => { set.has(item.id) ? set.delete(item.id) : set.add(item.id); b.setAttribute('aria-pressed', String(set.has(item.id))); onChange(); });
    return b;
  }));
  return { node, get value() { return items.map((i) => i.id).filter((id) => set.has(id)); } };
}

/** Rows of name, time and price for options or add-ons. */
function extrasEditor({ rows, what, minutes, startMinutes, addText, hint }) {
  const list = el('div', { class: 'stack' });
  const add = el('button', { type: 'button', class: 'text-button', text: addText });
  const data = rows.map((r) => ({ name: r.name, minutes: r.minutes, price: centsToInput(r.price_cents) }));
  let changed = () => {};
  function draw() {
    list.replaceChildren(...data.map((row, i) => {
      const name = el('input', { class: 'input', 'aria-label': `${what} ${i + 1} name`, placeholder: what === 'Option' ? 'Like Short, Medium, Long' : 'Like Hair included' });
      name.value = row.name; name.maxLength = 40;
      name.addEventListener('input', () => { row.name = name.value; changed(); });
      const time = el('select', { class: 'input input--small', 'aria-label': `${what} ${i + 1} time` }, minutes.map((m) => el('option', { value: String(m), text: what === 'Option' ? durationText(m) : (m ? `+${durationText(m)}` : 'No extra time') })));
      time.value = String(row.minutes);
      time.addEventListener('change', () => { row.minutes = Number(time.value); changed(); });
      const price = el('input', { class: 'input', inputmode: 'decimal', 'aria-label': `${what} ${i + 1} price in rand`, placeholder: 'R' });
      price.value = row.price;
      price.addEventListener('input', () => { row.price = price.value; changed(); });
      const x = el('button', { type: 'button', class: 'chip-x', 'aria-label': `Remove ${row.name || `${what.toLowerCase()} ${i + 1}`}`, text: '×' });
      x.addEventListener('click', () => { data.splice(i, 1); draw(); changed(); });
      return el('div', { class: 'extra-row' }, [name, time, price, x]);
    }));
    add.hidden = data.length >= MAX_EXTRAS;
  }
  add.addEventListener('click', () => { data.push({ name: '', minutes: startMinutes, price: '' }); draw(); list.lastElementChild?.querySelector('input')?.focus(); });
  draw();
  const error = el('p', { class: 'field__error', role: 'alert' });
  error.hidden = true;
  return {
    node: el('div', { class: 'stack' }, [el('p', { class: 'field__hint', text: hint }), list, add, error]),
    get rows() { return data; },
    setError(text) { error.textContent = text ?? ''; error.hidden = !text; },
    onChange(fn) { changed = fn; },
  };
}

// ---------------------------------------------------------------- a service

export async function renderSalonService({ session, route, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(userId).catch(() => null)]);
  const bar = topBar({ profile, session });
  if (shop?.kind !== 'salon') return notSalon(bar);
  const { services, stylists } = await salonDetails(shop.id, userId);
  const service = route.id ? services.find((s) => s.id === route.id) : null;
  if (route.id && !service) return [bar, el('div', { class: 'empty' }, [el('h1', { class: 'empty__title', text: 'Service not found' }), el('a', { href: '#/sell/salon', class: 'button button--primary', text: 'Your services' })]), tabBar('sell')];
  const message = messageBox();

  // 1 · The service
  const name = input({ id: 'sv-name', label: 'Service name', value: service?.name ?? '', hint: 'Like "Knotless braids" or "Fade and line-up".' });
  let category = service?.category ?? '';
  const catError = el('p', { class: 'field__error', role: 'alert' });
  catError.hidden = true;
  const catRow = el('div', { class: 'size-chips', role: 'group', 'aria-label': 'Type' });
  const drawCats = () => catRow.replaceChildren(...SERVICE_CATEGORIES.map((c) => {
    const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(category === c), text: c });
    b.addEventListener('click', () => { category = c; catError.hidden = true; drawCats(); });
    return b;
  }));
  drawCats();
  const about = textArea({ id: 'sv-about', label: 'What’s included', value: service?.description ?? '', rows: 3, hint: 'What you do, what the client brings, how long it lasts. Up to 300 characters.' });
  about.input.maxLength = 300;

  // 2 · Photos of real work (up to 3)
  const photos = (service?.photos ?? []).map((path) => ({ path, preview: photoUrl(path) }));
  const photoError = el('p', { class: 'field__error', role: 'alert' });
  photoError.hidden = true;
  const picker = el('input', { type: 'file', id: 'sv-photo', accept: PHOTO_TYPES.join(','), class: 'visually-hidden' });
  const strip = el('div', { class: 'work-edit' });
  function drawPhotos() {
    strip.replaceChildren(
      ...photos.map((p, i) => {
        const x = el('button', { type: 'button', class: 'work-edit__x', 'aria-label': `Remove photo ${i + 1}`, text: '×' });
        x.addEventListener('click', () => { photos.splice(i, 1); drawPhotos(); });
        return el('div', { class: 'work-edit__tile' }, [el('img', { src: p.preview, alt: `Your work, photo ${i + 1}` }), x]);
      }),
      ...(photos.length < MAX_SERVICE_PHOTOS ? [el('label', { for: 'sv-photo', class: 'work-edit__add' }, [el('span', { 'aria-hidden': 'true', text: '+' }), el('span', { text: 'Add a photo' })])] : []),
    );
  }
  picker.addEventListener('change', async () => {
    const file = picker.files?.[0];
    picker.value = '';
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) { photoError.textContent = problem; photoError.hidden = false; return; }
    try {
      const blob = await cropPhoto(file, { title: 'Photo of your work', hint: 'Show the finished style. Drag to move, pinch or slide to zoom.' });
      if (blob) { photos.push({ blob, preview: URL.createObjectURL(blob) }); photoError.hidden = true; }
    } catch { photoError.textContent = `"${file.name}" could not be opened. Try another photo.`; photoError.hidden = false; }
    drawPhotos();
  });
  drawPhotos();

  // 3 · Price and time
  let priceType = service?.price_type ?? 'fixed';
  const typeRow = el('div', { class: 'seg', role: 'group', 'aria-label': 'Price type' });
  const typeHint = el('p', { class: 'field__hint' });
  const price = input({ id: 'sv-price', label: 'Price', value: service && service.price_type !== 'free' ? centsToInput(service.price_cents) : '', inputmode: 'decimal', prefix: 'R' });
  const minutes = select({ id: 'sv-min', label: 'How long', options: SERVICE_MINUTES.map((m) => ({ id: String(m), name: durationText(m) })), value: service ? String(service.minutes) : '' });
  const after = select({ id: 'sv-after', label: 'Extra time after (clean-up)', options: AFTER_MINUTES.map((m) => ({ id: String(m), name: m ? durationText(m) : 'None' })), value: String(service?.after_minutes ?? 0), placeholder: 'None' });
  const priceRow = el('div', { class: 'form-row' }, [price.node, minutes.node]);
  const byOptions = el('p', { class: 'notice', text: 'The price and time come from your options below.' });

  // 4 · Options and 5 · add-ons
  const options = extrasEditor({ rows: service?.options ?? [], what: 'Option', minutes: SERVICE_MINUTES, startMinutes: 60, addText: '+ Add an option (like Short, Medium, Long)', hint: 'The same service in different lengths or sizes. Each has its own time and price; clients pick one.' });
  const addons = extrasEditor({ rows: service?.addons ?? [], what: 'Add-on', minutes: ADDON_MINUTES, startMinutes: 0, addText: '+ Add an add-on (like Hair included, Wash)', hint: 'Extras a client can tick when booking. They add to the price and the time.' });

  // 6 · Who does it
  const who = toggleChips(stylists.map((s) => ({ id: s.id, name: s.name })), service?.stylist_ids?.length ? service.stylist_ids : stylists.map((s) => s.id), 'Who does it');
  const bookable = el('input', { type: 'checkbox', id: 'sv-book', class: 'check__box' });
  bookable.checked = service?.bookable !== false;
  const preview = el('span', { class: 'line__meta' });
  const previewName = el('b', { text: 'Your service' });

  const filled = () => options.rows.some((r) => r.name.trim());
  function read() {
    return checkService({
      name: name.input.value, category, description: about.input.value, priceType, price: price.input.value, minutes: minutes.input.value,
      afterMinutes: after.input.value, options: options.rows, addons: addons.rows, bookable: bookable.checked, note: service?.note ?? '',
      stylistIds: stylists.length && who.value.length < stylists.length ? who.value : null,
    });
  }
  function paint() {
    typeRow.replaceChildren(...PRICE_TYPES.map((t) => {
      const b = el('button', { type: 'button', class: 'seg__item', 'aria-pressed': String(priceType === t.id), text: t.name });
      b.addEventListener('click', () => { priceType = t.id; paint(); });
      return b;
    }));
    typeHint.textContent = PRICE_TYPES.find((t) => t.id === priceType).hint;
    const viaOptions = filled();
    priceRow.hidden = viaOptions;
    byOptions.hidden = !viaOptions;
    price.node.hidden = priceType === 'free';
    const priceLabelNode = price.node.querySelector('label');
    if (priceLabelNode) priceLabelNode.textContent = priceType === 'from' ? 'From' : 'Price';
    previewName.textContent = name.input.value.trim() || 'Your service';
    const draft = read();
    preview.textContent = draft.value.minutes && draft.value.price_cents !== null && !draft.errors.options
      ? `${priceLabel(draft.value)} · ${timeLabel(draft.value)}${draft.value.options.length ? ` · ${draft.value.options.map((o) => o.name).join(', ')}` : ''}`
      : 'Fill in the price and time to see how clients will see it.';
  }
  options.onChange(paint);
  addons.onChange(paint);
  [name.input, price.input, minutes.input].forEach((x) => x.addEventListener('input', paint));
  paint();

  const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save service and back to my salon' });
  save.addEventListener('click', () => {
    message.clear();
    const checked = read();
    showErrors({ name, price, minutes, description: about }, checked.errors);
    catError.textContent = checked.errors.category ?? ''; catError.hidden = !checked.errors.category;
    options.setError(checked.errors.options);
    addons.setError(checked.errors.addons);
    if (stylists.length && who.value.length === 0) { message.show('Choose at least one stylist who does this service.'); return; }
    if (!checked.ok) { message.show('Check the highlighted parts above.'); return; }
    whileBusy(save, 'Saving…', async () => {
      try {
        const paths = [];
        for (const p of photos) paths.push(p.path ?? await uploadPhoto(shop.id, p.blob));
        await saveService(userId, shop.id, service?.id ?? null, { ...checked.value, photos: paths });
        navigate('#/sell');
      } catch (e) { message.show(errorText(e)); }
    });
  });

  return [
    bar,
    back('#/sell', 'My salon'),
    el('h1', { class: 'title', text: service ? 'Change a service' : 'Add a product or service' }),
    ...(service ? [] : [addKindSwitch('service')]),
    step('1 · The service'),
    name.node,
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Type' }), catRow, catError]),
    about.node,
    step('2 · Photos of your work'),
    el('p', { class: 'field__hint', text: `Up to ${MAX_SERVICE_PHOTOS} photos of real work you did. Clients book from photos.` }),
    strip, picker, photoError,
    step('3 · Price and time'),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Price' }), typeRow, typeHint]),
    byOptions,
    priceRow,
    after.node,
    el('p', { class: 'field__hint', text: 'Blocked after each booking so you’re not rushed. Clients don’t pay for it.' }),
    step('4 · Options (optional)'),
    options.node,
    step('5 · Add-ons (optional)'),
    addons.node,
    ...(stylists.length ? [step('6 · Who does it'), who.node, el('p', { class: 'field__hint', text: 'Only these stylists can be booked for it.' })] : []),
    el('label', { class: 'check', for: 'sv-book' }, [bookable, el('span', { class: 'check__text' }, [el('span', { class: 'check__label', text: 'Clients can book online' }), el('span', { class: 'check__hint', text: 'Turn off to show it on your menu only ("Call to book").' })])]),
    el('div', { class: 'card-box stack' }, [el('span', { class: 'form-step', text: 'Clients will see' }), previewName, preview]),
    message.node,
    save,
    el('a', { href: '#/sell', class: 'text-link', text: 'Cancel' }),
    tabBar('sell'),
  ];
}

// ---------------------------------------------------------------- salon details

/**
 * "Where is your salon?": a pin on a street map. The owner starts from where they are now
 * (or from a map of South Africa), then taps the map to move the pin and zooms in until it
 * sits on the salon. The pin is always the middle of the map.
 * @returns {{ node: HTMLElement, value: () => ({ lat: number, lng: number } | null), setError: (text: string | null) => void }}
 */
function pinPicker(start) {
  const W = 640;
  const H = 400;
  let pin = cleanPin(start?.lat, start?.lng);
  let centre = pin ?? { lat: -28.6, lng: 24.7 }; // the middle of South Africa, until a pin is set
  let zoom = pin ? 17 : 5;
  const map = el('div', { class: 'run-map pin-map', role: 'application', 'aria-label': 'Map: tap where your salon is' });
  map.style.aspectRatio = `${W} / ${H}`;
  const status = el('p', { class: 'field__hint', role: 'status' });
  const error = el('p', { class: 'field__error', role: 'alert' });
  error.hidden = true;
  const here = el('button', { type: 'button', class: 'button button--quiet', text: 'Use where I am now' });
  const zoomIn = el('button', { type: 'button', class: 'button button--quiet button--small', text: '+ Closer', 'aria-label': 'Zoom in' });
  const zoomOut = el('button', { type: 'button', class: 'button button--quiet button--small', text: '− Further', 'aria-label': 'Zoom out' });

  function draw() {
    const { tiles } = tilesAround(centre.lat, centre.lng, zoom, W, H);
    const layer = el('div', { class: 'run-map__tiles' }, tiles.map((t) => {
      const img = el('img', { src: t.url, alt: '', draggable: 'false', style: `left:${(t.x / W) * 100}%;top:${(t.y / H) * 100}%;width:${(256 / W) * 100}%;height:${(256 / H) * 100}%` });
      img.addEventListener('error', () => { img.style.visibility = 'hidden'; });
      return img;
    }));
    map.replaceChildren(layer, ...(pin ? [el('span', { class: 'pin-map__pin', 'aria-hidden': 'true' })] : []), el('span', { class: 'run-map__credit', text: ATTRIBUTION }));
    zoomIn.disabled = zoom >= 19;
    zoomOut.disabled = zoom <= 5;
    status.textContent = !pin ? 'No pin yet. Press “Use where I am now” while you are at the salon, or tap the map and zoom in until the pin is on your salon.'
      : zoom < 16 ? 'Pin set, but the map is far out. Press “+ Closer” and tap again to put it exactly on your salon.'
        : 'Pin set. Tap the map to move it if it is not exactly on your salon.';
  }
  // A tap moves the pin there, and the map re-centres on it.
  map.addEventListener('click', (event) => {
    const box = map.getBoundingClientRect();
    const c = project(centre.lat, centre.lng, zoom);
    const spot = unproject(c.x + ((event.clientX - box.left) / box.width - 0.5) * W, c.y + ((event.clientY - box.top) / box.height - 0.5) * H, zoom);
    const next = cleanPin(spot.lat, spot.lng);
    if (!next) { error.textContent = 'That is outside South Africa. Tap inside the country.'; error.hidden = false; return; }
    pin = next; centre = next; error.hidden = true;
    if (zoom < 17) zoom = Math.min(17, zoom + 3); // each tap also brings the map closer
    draw();
  });
  zoomIn.addEventListener('click', () => { zoom = Math.min(19, zoom + 1); draw(); });
  zoomOut.addEventListener('click', () => { zoom = Math.max(5, zoom - 1); draw(); });
  here.addEventListener('click', () => whileBusy(here, 'Finding you…', async () => {
    error.hidden = true;
    try {
      const coords = await locateOnce();
      const next = cleanPin(coords.latitude, coords.longitude);
      if (!next) { error.textContent = 'Your location is outside South Africa. Tap the map instead.'; error.hidden = false; return; }
      pin = next; centre = next; zoom = 17;
      draw();
    } catch (e) {
      error.textContent = e?.message ?? 'Could not find your location. Tap the map instead.';
      error.hidden = false;
    }
  }));
  draw();
  const node = el('div', { class: 'field', id: 'd-pin' }, [
    el('span', { class: 'field__label', text: 'Where is your salon? (on the map)' }),
    el('p', { class: 'field__hint', text: 'Booked clients get directions to this exact spot. Like your street address, nobody sees it before they book.' }),
    here,
    map,
    el('div', { class: 'pin-map__zoom' }, [zoomOut, zoomIn]),
    status,
    error,
  ]);
  return { node, value: () => pin, setError(text) { error.textContent = text ?? ''; error.hidden = !text; if (text) node.scrollIntoView({ block: 'center' }); } };
}

export async function renderSalonDetails({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(userId).catch(() => null)]);
  const bar = topBar({ profile, session });
  if (shop?.kind !== 'salon') return notSalon(bar);
  const address = await getSalonAddress(shop.id, userId).catch(() => null);
  const message = messageBox();

  const f = {
    area: input({ id: 'd-area', label: 'Area', value: shop.area ?? '', hint: 'Like Orlando West. Shown with your town.' }),
    whatsapp: input({ id: 'd-wa', label: 'WhatsApp (optional)', value: shop.whatsapp ?? '', type: 'tel', inputmode: 'tel' }),
    street: input({ id: 'd-street', label: 'Street address', value: address?.street ?? '', autocomplete: 'street-address', hint: 'Clients see this only after they book. Before that they see your area and town.' }),
    landmark: input({ id: 'd-land', label: 'How to find you (optional)', value: address?.landmark ?? '', hint: 'Like "Blue gate, next to the spaza shop".' }),
    private_areas: input({ id: 'd-areas', label: 'Areas you travel to', value: shop.private_areas ?? '', hint: 'Like "Soweto, Lenasia, Joburg South".' }),
    private_fee: input({ id: 'd-fee', label: 'Extra fee (optional)', value: shop.private_fee_cents ? centsToInput(shop.private_fee_cents) : '', inputmode: 'decimal', prefix: 'R' }),
    no_show_block_days: select({ id: 'd-block', label: `After ${NO_SHOW_LIMIT} missed bookings in 90 days, block the client for`, options: BLOCK_DAYS.map((d) => ({ id: String(d), name: d === 0 ? 'Don’t block' : `${d} days` })), value: String(blockDaysOf(shop)), placeholder: 'Choose' }),
    private_notice_days: select({ id: 'd-notice', label: 'Notice needed', options: [0, 1, 2, 3, 5, 7].map((d) => ({ id: String(d), name: d === 0 ? 'Same day' : d === 1 ? '1 day' : `${d} days` })), value: String(shop.private_notice_days ?? 2) }),
  };
  let serveSalon = shop.serve_salon !== false;
  let privateOn = shop.private_on === true;
  let where = shop.private_where ?? 'client';
  const waysError = el('p', { class: 'field__error', role: 'alert' });
  waysError.hidden = true;
  const payError = el('p', { class: 'field__error', role: 'alert' });
  payError.hidden = true;
  const waysBox = el('div', { class: 'pick-list', role: 'group', 'aria-label': 'How clients see you' });
  const whereRow = el('div', { class: 'size-chips', role: 'group', 'aria-label': 'Where private sessions happen' });
  const pinBox = pinPicker(address);
  const salonBox = el('div', { class: 'stack' }, [el('span', { class: 'form-step', text: 'Where the salon is' }), f.street.node, f.area.node, f.landmark.node, pinBox.node]);
  const privateBox = el('div', { class: 'card-box card-box--soft stack' }, [
    el('span', { class: 'form-step', text: 'Private sessions' }),
    el('p', { class: 'field__hint', text: 'A client asks for a private session; you say yes or no before it’s booked.' }),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Where' }), whereRow]),
    f.private_areas.node,
    el('div', { class: 'form-row' }, [f.private_fee.node, f.private_notice_days.node]),
    el('p', { class: 'field__hint', text: 'The fee is added to the service price and paid to you on the day.' }),
  ]);
  const way = (on, title, text, toggle) => {
    const b = el('button', { type: 'button', class: 'pick-row pick-row--tall', 'aria-pressed': String(on) }, [
      el('span', { class: 'pick-row__mark pick-row__mark--box', 'aria-hidden': 'true', text: on ? '✓' : '' }),
      el('span', { class: 'pick-row__name' }, [el('b', { text: title }), el('span', { class: 'line__meta', text })]),
    ]);
    b.addEventListener('click', () => { toggle(); waysError.hidden = true; paint(); });
    return b;
  };
  function paint() {
    waysBox.replaceChildren(
      way(serveSalon, 'Clients come to the salon', 'They book a time and come to your address.', () => { serveSalon = !serveSalon; }),
      way(privateOn, 'Private sessions on request', 'One client alone: at their place, or with the salon closed for them.', () => { privateOn = !privateOn; }),
    );
    whereRow.replaceChildren(...PRIVATE_WHERE.map((w) => {
      const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(where === w.id), text: w.name });
      b.addEventListener('click', () => { where = w.id; paint(); });
      return b;
    }));
    salonBox.hidden = !serveSalon && !(privateOn && where === 'closed');
    privateBox.hidden = !privateOn;
    f.private_areas.node.hidden = where !== 'client';
  }
  paint();
  const pays = toggleChips(PAY_METHODS, shop.pay_methods ?? ['cash'], 'Clients can pay with', () => { payError.hidden = true; });
  const extras = toggleChips(SALON_EXTRAS, shop.extras ?? [], 'Good to know');

  const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save and back to my salon' });
  save.addEventListener('click', () => {
    message.clear();
    const needsAddress = serveSalon || (privateOn && where === 'closed');
    const checked = checkSalonDetails({
      area: f.area.input.value, whatsapp: f.whatsapp.input.value, street: f.street.input.value, landmark: f.landmark.input.value,
      lat: pinBox.value()?.lat ?? null, lng: pinBox.value()?.lng ?? null,
      serve_salon: serveSalon, private_on: privateOn, private_where: where, private_areas: f.private_areas.input.value,
      private_fee: f.private_fee.input.value, private_notice_days: Number(f.private_notice_days.input.value), no_show_block_days: f.no_show_block_days.input.value === '' ? NaN : Number(f.no_show_block_days.input.value), pay_methods: pays.value, extras: extras.value,
    });
    if (needsAddress && !serveSalon && checked.address.street.length < 5) checked.errors.street = 'Enter the salon’s street address, for clients who come for a private session.';
    if (needsAddress && !serveSalon && !pinBox.value()) checked.errors.pin = 'Mark where your salon is on the map, so clients get the right directions.';
    pinBox.setError(checked.errors.pin ?? null);
    showErrors(f, checked.errors);
    waysError.textContent = checked.errors.ways ?? ''; waysError.hidden = !checked.errors.ways;
    payError.textContent = checked.errors.pay_methods ?? ''; payError.hidden = !checked.errors.pay_methods;
    if (Object.keys(checked.errors).length) { message.show('Check the highlighted parts above.'); return; }
    whileBusy(save, 'Saving…', async () => {
      try { await saveSalonDetails(userId, shop.id, checked.value, checked.address); navigate('#/sell'); } catch (e) { message.show(errorText(e)); }
    });
  });

  return [
    bar,
    back('#/sell', 'My salon'),
    el('h1', { class: 'title', text: 'Salon details' }),
    el('p', { class: 'lead', text: 'Clients book your services on Pluger and come to you, or ask for a private session. Products you sell are delivered like any shop’s; this page is about where and how you do your services.' }),
    el('div', { class: 'card-box stack' }, [
      el('b', { text: shop.name }),
      el('span', { class: 'line__meta', text: `${shop.city} · ${shop.phone ?? ''}` }),
      el('a', { href: '#/sell/shop', class: 'text-link', text: 'Change the name, about, town or phone' }),
    ]),
    step('How clients see you'),
    waysBox,
    waysError,
    salonBox,
    privateBox,
    f.whatsapp.node,
    step('At your salon'),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Clients can pay with' }), pays.node, payError]),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Good to know' }), extras.node]),
    step('Missed bookings'),
    f.no_show_block_days.node,
    el('p', { class: 'field__hint', text: 'You mark a missed booking with “Didn’t come”. The block counts from the client’s last missed booking, and applies at your salon only.' }),
    el('a', { href: '#/sell/salon', class: 'line line--link' }, [el('div', { class: 'line__body' }, [el('b', { class: 'line__title', text: 'Opening hours' }), el('span', { class: 'line__meta', text: `${todayHoursText(shop)} · change your hours and stylists` })])]),
    message.node,
    save,
    el('a', { href: '#/sell', class: 'text-link', text: 'Cancel' }),
    tabBar('sell'),
  ];
}
