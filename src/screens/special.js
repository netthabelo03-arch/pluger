// Weekly specials on screen:
//   #/sell/special   the owner chooses the percent off, what it covers, the poster photo and the week
//   specialPoster    the poster at the top of a shop page while its special runs
//   specialsRow      Home: small posters of every shop and salon on special this week
//   adminSpecials    Admin › Launch: the button that puts weekly specials online

import { myShop, shopProducts, uploadPhoto, photoUrl, getShop } from '../market/api.js';
import { salonDetails } from '../market/salon.js';
import { formatRand, COMMISSION_RATE } from '../market/money.js';
import {
  PERCENT_CHOICES, MIN_PERCENT, MAX_PERCENT, LINE_MAX, DEFAULT_LEFT, checkSpecial, specialPrice, specialWeek, weekText, timeLeft,
  isRunning, isComing, specialsOn, setSpecialsOn, mySpecial, saveSpecial, endSpecial, runningSpecials,
} from '../market/specials.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy, confirmDialog } from '../dom.js';

const dayMonth = (iso) => new Date(iso).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Johannesburg' });

/**
 * The poster: a plain studio background, one tall photo in the middle, a short line each side.
 * @param {object} shop
 * @param {object} special
 * @param {{ photo?: string|null, count?: number, small?: boolean, href?: string|null }} options
 */
export function specialPoster(shop, special, { photo = null, count = 0, small = false, href = null } = {}) {
  const [first, ...rest] = shop.name.trim().split(/\s+/);
  const picture = photoUrl(special.poster || photo || '');
  const box = el(href ? 'a' : 'section', { class: `special-poster${small ? ' special-poster--small' : ''}`, ...(href ? { href } : {}), 'aria-label': `${shop.name}: ${special.line_left}, ${special.line_right}` }, [
    el('span', { class: 'special-poster__shop' }, [el('span', { text: first }), ...(rest.length ? [el('span', { text: rest.join(' ') })] : [])]),
    ...(small ? [] : [el('span', { class: 'special-poster__when' }, [weekText(special), el('b', { text: timeLeft(special) })])]),
    el('span', { class: 'special-poster__left', text: special.line_left || DEFAULT_LEFT }),
    ...(picture ? [el('img', { class: 'special-poster__photo', src: picture, alt: '', loading: 'lazy' })] : []),
    el('span', { class: 'special-poster__right', text: special.line_right || `${special.percent}% off is live` }),
    ...(small ? [] : [el('span', { class: 'special-poster__foot' }, [
      el('span', { text: 'Ends Sunday 23:59' }),
      el('span', { class: 'special-poster__name', text: `${shop.name} · Pluger` }),
      el('span', { text: count ? `${count} on special` : `${special.percent}% off` }),
    ])]),
  ]);
  if (!picture) box.classList.add('special-poster--plain');
  return box;
}

/**
 * One button that opens and closes the special, so the page stays tidy until someone asks for it.
 * @returns {Node[]} the button and the (closed) box holding `content`
 */
export function specialButton({ title, about, content, id }) {
  const box = el('div', { class: 'special-more', id }, content);
  box.hidden = true;
  const arrow = el('span', { class: 'special-button__arrow', 'aria-hidden': 'true', text: '›' });
  const button = el('button', { type: 'button', class: 'special-button', 'aria-expanded': 'false', 'aria-controls': id }, [
    el('span', { class: 'special-button__tag', text: '%' }),
    el('span', { class: 'special-button__text' }, [el('b', { text: title }), el('span', { text: about })]),
    arrow,
  ]);
  button.addEventListener('click', () => {
    const open = box.hidden;
    box.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    if (open) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  });
  return [button, box];
}

/** Home: one "On special this week" button that opens a small poster per shop or salon. Empty when nothing is on special. */
export async function specialsRow({ salons = null } = {}) {
  const specials = (await runningSpecials()).slice(0, 24);
  if (!specials.length) return [];
  const shops = await Promise.all(specials.map((s) => getShop(s.shop_id).catch(() => null)));
  // salons: true = only salons (the Salons tab), false = only shops (the Shop tab), null = both.
  const posters = specials.map((s, i) => [s, shops[i]]).filter(([, shop]) => shop?.status === 'approved' && (salons === null || (shop.kind === 'salon') === salons))
    .slice(0, 8).map(([s, shop]) => specialPoster(shop, s, { small: true, href: `#/shop/${shop.id}` }));
  if (!posters.length) return [];
  const word = salons ? 'salon' : 'shop';
  return specialButton({
    id: 'home-specials', title: salons ? 'Salon specials this week' : 'On special this week',
    about: `${posters.length} ${word}${posters.length === 1 ? '' : 's'} · ends Sunday 23:59`,
    content: [el('div', { class: 'special-row' }, posters)],
  });
}

/** Admin › Launch: one button puts weekly specials online for every shop and salon, or takes them offline. */
export async function adminSpecials() {
  const on = await specialsOn();
  const message = messageBox();
  const button = el('button', { type: 'button', class: on ? 'button button--quiet' : 'button button--primary', text: on ? 'Take weekly specials offline' : 'Put weekly specials online' });
  button.addEventListener('click', async () => {
    const yes = await confirmDialog(on
      ? { title: 'Take weekly specials offline?', text: 'Every special stops showing and all prices go back to normal straight away. Owners keep what they set up.', confirm: 'Take offline' }
      : { title: 'Put weekly specials online?', text: 'Every approved shop and salon can then take a percentage off for a week, and buyers see the special prices and posters.', confirm: 'Put online' });
    if (!yes) return;
    whileBusy(button, on ? 'Taking offline…' : 'Putting online…', async () => {
      try { await setSpecialsOn(!on, { admin: true }); window.location.reload(); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  return el('section', { class: 'stack go-live' }, [
    el('h2', { class: 'section-title', text: on ? 'Weekly specials are online' : 'Weekly specials' }),
    el('p', { class: 'lead', text: on
      ? 'Shops and salons can run a weekly special, and buyers see the special prices and the poster on the shop page.'
      : 'Offline. Owners cannot start a special and buyers see normal prices. Press the button when you are ready.' }),
    message.node,
    button,
  ]);
}

// ---------------------------------------------------------------- the owner's screen

export async function renderSpecial({ session, navigate }) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(session.user.id)]);
  const bar = topBar({ profile, session });
  const salon = shop?.kind === 'salon';
  const back = el('a', { href: '#/sell', class: 'back-link', text: salon ? '‹ My salon' : '‹ My shop' });
  if (!shop) { navigate('#/sell'); return [bar]; }
  const [on, existing, allProducts, details] = await Promise.all([
    specialsOn(), mySpecial(shop.id).catch(() => null), shopProducts(shop.id).catch(() => []),
    salon ? salonDetails(shop.id, session.user.id).catch(() => ({ services: [] })) : { services: [] },
  ]);
  const head = [back, el('p', { class: 'eyebrow', text: `${salon ? 'My salon' : 'My shop'} · Weekly special` }), el('h1', { class: 'title', text: 'This week’s special' })];
  if (!on) {
    return [bar, ...head, el('p', { class: 'message message--warning', text: 'Weekly specials are not open yet. Pluger will switch them on, and this page will then let you take a percentage off for a week.' }), tabBar('sell')];
  }
  if (shop.status !== 'approved') {
    return [bar, ...head, el('p', { class: 'message message--warning', text: `Your ${salon ? 'salon' : 'shop'} must be approved before you can run a special.` }), tabBar('sell')];
  }
  const products = allProducts.filter((p) => !p.hidden && (p.status ?? 'approved') === 'approved');
  const services = details.services.filter((s) => !s.hidden && s.price_type !== 'free').map(({ special_pct, ...s }) => s);
  if (products.length + services.length === 0) {
    return [bar, ...head, el('p', { class: 'message message--warning', text: `Add a ${salon ? 'service or product' : 'product'} first, then come back to put it on special.` }), tabBar('sell')];
  }

  const state = {
    percent: existing?.percent ?? 30,
    everything: existing ? existing.everything : true,
    picked: new Set([...(existing?.product_ids ?? []), ...(existing?.service_ids ?? [])]),
    poster: existing?.poster ?? null,
    nextWeek: existing ? isComing(existing) : false,
  };
  const message = messageBox();
  const error = (id) => el('p', { class: 'field__error', id });
  const errors = { percent: error('sp-percent-error'), items: error('sp-items-error'), left: error('sp-left-error'), right: error('sp-right-error') };

  // ---- How much off
  const percentBox = el('input', { id: 'sp-percent', class: 'input special-form__percent', type: 'text', inputmode: 'numeric', autocomplete: 'off', 'aria-describedby': 'sp-percent-error' });
  percentBox.value = String(state.percent);
  const chips = PERCENT_CHOICES.map((p) => el('button', { type: 'button', class: 'size-chip', 'aria-pressed': 'false', text: `${p}%` }));
  const paintPercent = () => chips.forEach((c, i) => c.setAttribute('aria-pressed', String(PERCENT_CHOICES[i] === Number(percentBox.value))));
  chips.forEach((c, i) => c.addEventListener('click', () => { percentBox.value = String(PERCENT_CHOICES[i]); refresh(); }));
  percentBox.addEventListener('input', () => refresh());

  // ---- On what
  const scopeAll = el('button', { type: 'button', class: 'seg__item', text: 'Everything' });
  const scopePick = el('button', { type: 'button', class: 'seg__item', text: 'I choose' });
  scopeAll.addEventListener('click', () => { state.everything = true; refresh(); });
  scopePick.addEventListener('click', () => { state.everything = false; refresh(); });
  const rows = [...services.map((s) => ({ id: s.id, name: s.name, cents: (s.options?.length ? Math.min(...s.options.map((o) => o.price_cents)) : s.price_cents), from: s.price_type === 'from' || (s.options?.length ?? 0) > 1, what: 'service' })),
    ...products.map((p) => ({ id: p.id, name: p.title, cents: p.price_cents, from: false, what: 'product' }))];
  const list = el('div', { class: 'special-form__list' });

  // ---- Poster photo
  const file = el('input', { type: 'file', id: 'sp-photo', accept: 'image/jpeg,image/png,image/webp', class: 'visually-hidden' });
  const thumb = el('span', { class: 'special-form__thumb' });
  const photoLine = el('span', { class: 'line__meta' });
  const pickPhoto = el('label', { for: 'sp-photo', class: 'button button--quiet', text: 'Choose a photo' });
  const dropPhoto = el('button', { type: 'button', class: 'text-link', text: 'Remove' });
  dropPhoto.addEventListener('click', () => { state.poster = null; refresh(); });
  file.addEventListener('change', async () => {
    const chosen = file.files?.[0];
    if (!chosen) return;
    photoLine.textContent = 'Adding the photo…';
    try { state.poster = await uploadPhoto(shop.id, chosen); message.hide?.(); } catch (e) { message.show(friendlyAuthError(e)); }
    file.value = '';
    refresh();
  });

  // ---- Words on the poster
  const words = (id, value, placeholder) => { const box = el('input', { id, class: 'input', type: 'text', maxlength: String(LINE_MAX), placeholder, autocomplete: 'off' }); box.value = value; box.addEventListener('input', () => refresh()); return box; };
  const left = words('sp-left', existing?.line_left ?? '', DEFAULT_LEFT);
  const right = words('sp-right', existing && existing.line_right !== `${existing.percent}% off is live` ? existing.line_right : '', '30% off is live');

  // ---- When
  const week = (next) => specialWeek(new Date(), next);
  const thisWeek = el('button', { type: 'button', class: 'special-form__week' });
  const nextWeekBtn = el('button', { type: 'button', class: 'special-form__week' });
  thisWeek.addEventListener('click', () => { state.nextWeek = false; refresh(); });
  nextWeekBtn.addEventListener('click', () => { state.nextWeek = true; refresh(); });

  const earn = el('div', { class: 'special-form__earn' });
  const preview = el('div', { class: 'special-form__preview' });
  const save = el('button', { type: 'button', class: 'button button--primary', text: existing ? 'Save changes' : 'Start the special' });

  function current() {
    const ids = [...state.picked];
    return checkSpecial({
      percent: percentBox.value, everything: state.everything,
      productIds: ids.filter((id) => products.some((p) => p.id === id)), serviceIds: ids.filter((id) => services.some((s) => s.id === id)),
      poster: state.poster, left: left.value, right: right.value, nextWeek: state.nextWeek,
    });
  }
  function refresh() {
    const checked = current();
    const pct = checked.errors.percent ? 0 : checked.value.percent;
    paintPercent();
    scopeAll.setAttribute('aria-pressed', String(state.everything));
    scopePick.setAttribute('aria-pressed', String(!state.everything));
    list.replaceChildren(...rows.map((row) => {
      const onIt = state.everything || state.picked.has(row.id);
      const box = el('input', { type: 'checkbox', class: 'check__box', id: `sp-${row.id}` });
      box.checked = onIt; box.disabled = state.everything;
      box.addEventListener('change', () => { if (box.checked) state.picked.add(row.id); else state.picked.delete(row.id); refresh(); });
      return el('label', { class: 'special-form__row', for: box.id }, [
        box,
        el('span', { class: 'special-form__name' }, [row.name, el('span', { class: 'line__meta', text: row.what === 'service' ? 'Service' : 'Product' })]),
        el('span', { class: 'special-form__price' }, onIt && pct
          ? [el('b', { text: `${row.from ? 'From ' : ''}${formatRand(specialPrice(row.cents, pct))}` }), el('s', { text: formatRand(row.cents) })]
          : [formatRand(row.cents)]),
      ]);
    }));
    const url = photoUrl(state.poster || '');
    thumb.replaceChildren(...(url ? [el('img', { src: url, alt: 'Your poster photo' })] : []));
    photoLine.textContent = url ? 'This photo fills the top of your page for the week.' : `No photo yet: the poster shows a photo from one of your ${salon ? 'services or products' : 'products'}.`;
    pickPhoto.textContent = url ? 'Change photo' : 'Choose a photo';
    dropPhoto.hidden = !url;
    const a = week(false); const b = week(true);
    thisWeek.setAttribute('aria-pressed', String(!state.nextWeek));
    nextWeekBtn.setAttribute('aria-pressed', String(state.nextWeek));
    thisWeek.replaceChildren(el('b', { text: 'This week' }), el('span', { text: `now – ${dayMonth(a.ends_at)}` }));
    nextWeekBtn.replaceChildren(el('b', { text: 'Next week' }), el('span', { text: `${dayMonth(b.starts_at)} – ${dayMonth(b.ends_at)}` }));
    // What the owner earns on the first product on special (products pay commission; services are paid at the salon).
    const sample = products.find((p) => state.everything || state.picked.has(p.id));
    if (sample && pct) {
      const price = specialPrice(sample.price_cents, pct); const fee = Math.round(price * COMMISSION_RATE);
      const line = (label, value, strong = false) => el('div', { class: `sum-row${strong ? ' sum-row--total' : ''}` }, [el('span', { text: label }), el('span', { text: value })]);
      earn.hidden = false;
      earn.replaceChildren(
        el('b', { text: `What you earn on ${sample.title}` }),
        line('Special price', formatRand(price)),
        line(`Pluger commission (${Math.round(COMMISSION_RATE * 100)}%)`, `− ${formatRand(fee)}`),
        line('You get', formatRand(price - fee), true),
        el('span', { class: 'line__meta', text: `The normal price pays you ${formatRand(sample.price_cents - Math.round(sample.price_cents * COMMISSION_RATE))}.` }),
      );
    } else { earn.hidden = true; }
    const cover = products.find((p) => (state.everything || state.picked.has(p.id)) && p.photos?.[0])?.photos[0]
      ?? services.find((s) => (state.everything || state.picked.has(s.id)) && s.photos?.[0])?.photos[0] ?? null;
    preview.replaceChildren(specialPoster(shop, { ...checked.value, ...week(state.nextWeek) }, { photo: cover, count: state.everything ? rows.length : state.picked.size }));
    return checked;
  }

  save.addEventListener('click', () => {
    const checked = refresh();
    for (const [key, node] of Object.entries(errors)) node.textContent = checked.errors[key] ?? '';
    if (!checked.ok) { message.show('Fix what is marked above, then try again.'); return; }
    whileBusy(save, 'Saving…', async () => {
      try {
        await saveSpecial(shop, checked.value);
        navigate(`#/shop/${shop.id}`);
      } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });
  const end = el('button', { type: 'button', class: 'button button--quiet', text: 'End the special now' });
  end.addEventListener('click', async () => {
    if (!(await confirmDialog({ title: 'End the special now?', text: 'Your prices go back to normal straight away and the poster comes off your page.', confirm: 'End it' }))) return;
    whileBusy(end, 'Ending…', async () => {
      try { await endSpecial(shop.id); window.location.reload(); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });
  refresh();

  const step = (title, hint = '') => el('div', { class: 'special-form__step' }, [el('b', { text: title }), ...(hint ? [el('span', { class: 'field__hint', text: hint })] : [])]);
  return [
    bar, ...head,
    el('p', { class: 'lead', text: `Choose how much comes off. Your ${salon ? 'salon' : 'shop'} page opens with your poster for the week, and prices go back by themselves on Sunday at 23:59.` }),
    ...(existing ? [el('p', { class: 'message message--success', text: isRunning(existing) ? `Your special is running: ${existing.percent}% off, ${timeLeft(existing).toLowerCase()}.` : `Your special starts on ${dayMonth(existing.starts_at)}: ${existing.percent}% off.` })] : []),
    el('div', { class: 'stack special-form' }, [
      step('How much off?', `From ${MIN_PERCENT}% to ${MAX_PERCENT}%.`),
      el('div', { class: 'size-chips' }, chips),
      el('label', { class: 'special-form__type', for: 'sp-percent' }, ['or type it', percentBox, el('span', { 'aria-hidden': 'true', text: '%' })]),
      errors.percent,
      step('On what?'),
      el('div', { class: 'seg', role: 'group', 'aria-label': 'On what' }, [scopeAll, scopePick]),
      list, errors.items,
      step('Poster photo', 'One tall photo of the outfit or the style, on a plain background. It shows best when the person or product fills the picture from top to bottom.'),
      el('div', { class: 'special-form__photo' }, [thumb, el('div', { class: 'stack' }, [photoLine, el('div', { class: 'link-row' }, [pickPhoto, dropPhoto]), file])]),
      step('Words on the poster', `Two short lines, one each side of the photo. ${LINE_MAX} letters each.`),
      el('div', { class: 'special-form__words' }, [el('div', {}, [el('label', { class: 'field__label', for: 'sp-left', text: 'Left, in red' }), left, errors.left]), el('div', {}, [el('label', { class: 'field__label', for: 'sp-right', text: 'Right' }), right, errors.right])]),
      step('Runs', 'A special always ends on Sunday at 23:59. Prices go back by themselves.'),
      el('div', { class: 'special-form__weeks' }, [thisWeek, nextWeekBtn]),
      earn,
      step('How it will look'),
      preview,
      message.node,
      save,
      ...(existing ? [end] : []),
    ]),
    tabBar('sell'),
  ];
}
