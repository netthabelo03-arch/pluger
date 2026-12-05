// Salons: the Services tab on a salon's page, booking a time, the booking
// itself, My bookings, and the salon owner's screens (bookings, set-up, plan).
//   #/book/<shopId>/<serviceId>   choose a stylist, a day and a time
//   #/booking/<id>       one booking (client or salon)
//   #/bookings           my bookings
//   #/sell/bookings      the salon's bookings by day, block a time
//   #/sell/salon         services, stylists and opening hours
//   #/sell/plan          the monthly advert plan

import {
  salonDetails, getFreeTimes, bookSalon, getBooking, myBookings, cancelBooking, markBooking, blockTime, salonBookings,
  saveService, removeService, addStylist, removeStylist, setSalon, planPrices, payPlanTest, planPayments, setOffer,
  PLANS, SERVICE_CATEGORIES, DAY_NAMES, DEFAULT_HOURS, bookingDays, durationText, whenText, hoursOf, todayHoursText, checkHours,
  checkClientName, canClientCancel, nextReminder, planStatus, planName, takesBookings, sast, sastMoment, startTimes,
  priceLabel, timeLabel, quoteService, answerRequest, PAY_METHODS, SALON_EXTRAS,
  plansFor, pricesFor, isBoosted, choosePlan, monthEndAfter, directionsUrl,
} from '../market/salon.js';
import { getShop, myShop, photoUrl } from '../market/api.js';
import { formatRand, centsToInput } from '../market/money.js';
import { input, select, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy, confirmDialog } from '../dom.js';
import { saveNext } from '../next.js';

const STATUS = {
  booked: { tag: 'Booked', tone: 'warning' },
  arrived: { tag: 'Arrived', tone: 'success' },
  no_show: { tag: 'Did not come', tone: 'danger' },
  cancelled: { tag: 'Cancelled', tone: 'muted' },
  blocked: { tag: 'Blocked', tone: 'muted' },
  requested: { tag: 'Waiting for the salon', tone: 'warning' },
  declined: { tag: 'Declined', tone: 'muted' },
};
/** "Knotless braids · Long (waist) + Wash" */
export const bookingWhat = (b) => [b.service_name, b.option_name].filter(Boolean).join(' · ') + ((b.addon_names ?? []).length ? ` + ${b.addon_names.join(', ')}` : '');
const names = (list, ids) => list.filter((x) => (ids ?? []).includes(x.id)).map((x) => x.name);
const statusTag = (b) => el('span', { class: `status status--${STATUS[b.status].tone}`, text: STATUS[b.status].tag });
const back = (href, label) => el('a', { href, class: 'back-link', text: `‹ ${label}` });
const errorText = (e) => e?.message && e.code === '22023' ? e.message.replace(/\.?$/, '.') : friendlyAuthError(e);

// ---------------------------------------------------------------- the salon page

/** The Services tab, an offer and a short line for a salon's page. */
export async function salonPanels(shop, { userId, own }) {
  const { services, stylists } = await salonDetails(shop.id, userId).catch(() => ({ services: [], stylists: [] }));
  const open = takesBookings(shop);
  const cats = [...new Set(services.filter((s) => !s.hidden).map((s) => s.category))];
  let cat = '';
  const list = el('div', { class: 'svc-list' });
  const chips = el('div', { class: 'chips shop-chips', role: 'group', 'aria-label': 'Service types' });
  function draw() {
    chips.replaceChildren(...['', ...cats].map((c) => {
      const b = el('button', { type: 'button', class: 'chip-link', 'aria-pressed': String(cat === c), text: c || 'All' });
      b.addEventListener('click', () => { cat = c; draw(); });
      return b;
    }));
    list.replaceChildren(...services.filter((s) => (own || !s.hidden) && (!cat || s.category === cat)).map((s) => el('div', { class: 'svc' }, [
      ...(s.photos?.length ? [el('img', { class: 'svc__photo', src: photoUrl(s.photos[0]), alt: '', loading: 'lazy' })] : []),
      el('div', { class: 'svc__body' }, [
        el('b', { class: 'svc__name', text: s.name }),
        el('span', { class: 'line__meta', text: [timeLabel(s), s.options?.length ? `${s.options.length} options` : '', s.note, s.hidden ? 'Hidden' : ''].filter(Boolean).join(' · ') }),
        ...(s.description ? [el('span', { class: 'svc__about', text: s.description })] : []),
        s.special_pct
          ? el('b', { class: 'svc__price' }, [el('span', { class: 'special-price', text: priceLabel(s) }), ' ', el('s', { class: 'was-price', text: priceLabel({ ...s, special_pct: 0 }).replace(/^From /, '') }), ' ', el('span', { class: 'tag tag--special', text: `−${s.special_pct}% this week` })])
          : el('b', { class: 'svc__price', text: priceLabel(s) }),
      ]),
      own ? el('a', { href: `#/sell/service/${s.id}`, class: 'text-link', text: 'Change' })
        : open && !s.hidden && s.bookable !== false ? el('a', { href: `#/book/${shop.id}/${s.id}`, class: 'button button--primary svc__book', text: 'Book' })
          : s.bookable === false ? el('span', { class: 'line__meta', text: 'Call to book' }) : el('span'),
    ])));
  }
  draw();
  const ways = [shop.serve_salon !== false ? 'at the salon' : '', shop.private_on ? 'private sessions on request' : ''].filter(Boolean).join(', or ');
  const pays = names(PAY_METHODS, shop.pay_methods);
  const extras = names(SALON_EXTRAS, shop.extras);
  const panel = el('div', { class: 'stack' }, [
    ...(shop.offer_text && shop.plan === 'premium' ? [el('p', { class: 'salon-offer' }, [el('b', { text: 'This week: ' }), shop.offer_text])] : []),
    ...(!open ? [el('p', { class: 'notice', text: own ? 'Clients can’t book yet: your salon goes live once its advert fee is paid.' : 'This salon isn’t taking bookings on Pluger right now. Call them to book.' })] : []),
    ...(cats.length > 1 ? [chips] : []),
    services.length ? list : el('p', { class: 'lead', text: own ? 'No services yet. Add your first one.' : 'No services listed yet.' }),
    el('div', { class: 'salon-how' }, [
      el('b', { text: 'How booking works' }),
      el('span', { text: `Booking is free. Choose a time here and pay the salon on the day${pays.length ? ` (${pays.join(', ').toLowerCase()})` : ''}. Move or cancel up to 24 hours before.` }),
      ...(shop.private_on ? [el('span', { text: `Private sessions: ${shop.private_where === 'closed' ? 'the salon closes for you alone' : `at your place${shop.private_areas ? ` in ${shop.private_areas}` : ''}`}${shop.private_fee_cents ? `, ${formatRand(shop.private_fee_cents)} extra` : ''}. The salon answers each request.` })] : []),
    ]),
    ...(extras.length ? [el('div', { class: 'chip-list' }, extras.map((x) => el('span', { class: 'tag-chip', text: x })))] : []),
    ...(stylists.length ? [el('p', { class: 'line__meta', text: `Stylists: ${stylists.map((x) => x.name).join(', ')}` })] : []),
    ...(own ? [el('div', { class: 'link-row' }, [el('a', { href: '#/sell/service/new', class: 'button button--primary', text: 'Add a product or service' }), el('a', { href: '#/sell', class: 'button button--quiet', text: 'My salon' })])] : []),
  ]);
  const place = [shop.area, shop.city].filter(Boolean).join(', ');
  return { panel, services, count: services.filter((x) => !x.hidden).length, line: `Salon · ${place} · ${todayHoursText(shop)}`, ways };
}

// ---------------------------------------------------------------- booking a time

export async function renderBook({ session, route, navigate }) {
  const userId = session?.user?.id ?? null;
  const { profile } = await loadViewer(session);
  const bar = topBar({ profile, session });
  // Find the service through its salon.
  const shopId = route.shop ?? null;
  let service = null; let shop = null; let stylists = [];
  const found = await findService(route.id, shopId);
  if (found) ({ service, shop, stylists } = found);
  if (!service || !shop || !takesBookings(shop) || service.bookable === false) {
    return [bar, el('div', { class: 'empty' }, [
      el('h1', { class: 'empty__title', text: 'This service can’t be booked' }),
      el('p', { class: 'empty__text', text: 'The salon may have changed it, or isn’t taking bookings on Pluger right now.' }),
      el('a', { href: shop ? `#/shop/${shop.id}` : '#/', class: 'button button--primary', text: shop ? 'Back to the salon' : 'Back to Home' }),
    ]), tabBar('search')];
  }

  const days = bookingDays().filter((d) => hoursOf(shop)[d.dow]);
  let day = days[0]?.date ?? null;
  let stylist = null;
  let time = null;
  // Only the stylists who do this service.
  const can = service.stylist_ids?.length && stylists.some((x) => service.stylist_ids.includes(x.id)) ? stylists.filter((x) => service.stylist_ids.includes(x.id)) : stylists;
  const options = service.options ?? [];
  const addons = service.addons ?? [];
  let option = options.length === 1 ? options[0].name : null;
  const picked = new Set();
  const canSalon = shop.serve_salon !== false;
  const canPrivate = shop.private_on === true;
  let isPrivate = !canSalon && canPrivate;
  const atClient = (shop.private_where ?? 'client') === 'client';

  const message = messageBox();
  const name = input({ id: 'b-name', label: 'Your name', value: profile?.full_name ?? '', autocomplete: 'name', hint: 'So the salon knows who is coming.' });
  const note = input({ id: 'b-note', label: `Anything ${can[0]?.name ?? 'the salon'} should know? (optional)`, hint: 'For example: waist length, colour 1B.' });
  note.input.maxLength = 140;
  const place = input({ id: 'b-place', label: 'Address for your private session', autocomplete: 'street-address', hint: shop.private_areas ? `The salon travels to: ${shop.private_areas}.` : 'Street, area and town.' });
  place.input.maxLength = 160;
  const timesBox = el('div', { class: 'time-grid', role: 'group', 'aria-label': 'Times' });
  const timeNote = el('p', { class: 'line__meta' });
  const summary = el('div', { class: 'summary' });
  const go = el('button', { type: 'button', class: 'button button--primary' });

  const chip = (label, on, onClick, extra = {}) => {
    const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(on), text: label, ...extra });
    b.addEventListener('click', onClick);
    return b;
  };
  const changed = () => { time = null; drawChoices(); drawTimes(); };

  // Options (one) and add-ons (any).
  const optionBox = el('div', { class: 'pick-list', role: 'group', 'aria-label': 'Options' });
  const addonBox = el('div', { class: 'pick-list', role: 'group', 'aria-label': 'Add-ons' });
  const whereBox = el('div', { class: 'size-chips', role: 'group', 'aria-label': 'Where' });
  const placeBox = el('div', {}, [place.node]);
  const stylistRow = el('div', { class: 'size-chips', role: 'group', 'aria-label': 'Stylist' });
  const row = (item, on, onClick, mark) => {
    const b = el('button', { type: 'button', class: 'pick-row', 'aria-pressed': String(on) }, [
      el('span', { class: `pick-row__mark pick-row__mark--${mark}`, 'aria-hidden': 'true', text: on ? '✓' : '' }),
      el('span', { class: 'pick-row__name', text: item.name }),
      el('span', { class: 'line__meta', text: mark === 'box' ? (item.minutes ? `+${durationText(item.minutes)}` : '') : durationText(item.minutes) }),
      el('b', { text: `${mark === 'box' ? '+' : ''}${formatRand(item.price_cents)}` }),
    ]);
    b.addEventListener('click', onClick);
    return b;
  };
  function quote() {
    try { return quoteService(service, option, [...picked], isPrivate ? (shop.private_fee_cents ?? 0) : 0); } catch { return null; }
  }
  function drawChoices() {
    optionBox.replaceChildren(...options.map((o) => row(o, option === o.name, () => { option = o.name; changed(); }, 'dot')));
    addonBox.replaceChildren(...addons.map((a) => row(a, picked.has(a.name), () => { picked.has(a.name) ? picked.delete(a.name) : picked.add(a.name); changed(); }, 'box')));
    whereBox.replaceChildren(
      ...(canSalon ? [chip('At the salon', !isPrivate, () => { isPrivate = false; changed(); })] : []),
      ...(canPrivate ? [chip(`Private session${shop.private_fee_cents ? ` (+${formatRand(shop.private_fee_cents)})` : ''}`, isPrivate, () => { isPrivate = true; changed(); })] : []),
    );
    placeBox.hidden = !(isPrivate && atClient);
    stylistRow.replaceChildren(...[{ id: null, name: 'Anyone' }, ...can].map((x) => chip(x.name, stylist === x.id, () => { stylist = x.id; changed(); })));
    const q = quote();
    summary.replaceChildren(...(q ? [
      el('div', { class: 'sum-row' }, [el('span', { text: [service.name, q.option_name].filter(Boolean).join(', ') }), el('span', { text: formatRand(q.price_cents - q.fee_cents - addons.filter((a) => q.addon_names.includes(a.name)).reduce((n, a) => n + a.price_cents, 0)) })]),
      ...addons.filter((a) => q.addon_names.includes(a.name)).map((a) => el('div', { class: 'sum-row' }, [el('span', { text: a.name }), el('span', { text: `+${formatRand(a.price_cents)}` })])),
      ...(q.fee_cents ? [el('div', { class: 'sum-row' }, [el('span', { text: 'Private session' }), el('span', { text: `+${formatRand(q.fee_cents)}` })])] : []),
      el('div', { class: 'sum-row' }, [el('span', { text: 'Takes about' }), el('span', { text: durationText(q.minutes) })]),
      el('div', { class: 'sum-row' }, [el('span', { text: 'Booking on Pluger' }), el('b', { text: 'Free' })]),
      el('div', { class: 'sum-row sum-row--total' }, [el('span', { text: isPrivate ? 'Pay the stylist on the day' : 'Pay at the salon' }), el('span', { text: `${service.price_type === 'from' && !options.length ? 'From ' : ''}${formatRand(q.price_cents)}` })]),
    ] : [el('p', { class: 'line__meta', text: 'Choose an option to see the price and time.' })]));
  }
  const dayRow = el('div', { class: 'day-row', role: 'group', 'aria-label': 'Day' });
  function drawDays() {
    dayRow.replaceChildren(...days.map((d) => {
      const b = el('button', { type: 'button', class: 'day-chip', 'aria-pressed': String(day === d.date), 'aria-label': d.label }, [el('span', { text: d.short }), el('b', { text: String(d.num) })]);
      b.addEventListener('click', () => { day = d.date; time = null; drawDays(); drawTimes(); });
      return b;
    }));
  }
  let drawn = 0;
  async function drawTimes() {
    const mine = ++drawn;
    paintButton();
    if (options.length && !option) { timesBox.replaceChildren(); timeNote.textContent = 'Choose an option first: the times depend on how long it takes.'; return; }
    timesBox.replaceChildren(el('p', { class: 'line__meta', text: 'Loading times…' }));
    let times = [];
    try { times = day ? await getFreeTimes(service.id, day, stylist, { option, addons: [...picked], isPrivate }) : []; } catch (e) { message.show(errorText(e)); }
    if (mine !== drawn) return;
    const d = days.find((x) => x.date === day);
    timeNote.textContent = times.some((t) => t.isFree) ? `${d?.label ?? ''}: crossed-out times are taken. Times end by closing.`
      : `${d?.label ?? ''}: no free times. ${isPrivate ? `Private sessions need ${shop.private_notice_days ?? 2} days’ notice. ` : ''}Try another day${can.length ? ' or stylist' : ''}.`;
    timesBox.replaceChildren(...times.map((t) => chip(t.slot, time === t.slot, () => { if (!t.isFree) return; time = time === t.slot ? null : t.slot; drawTimes(); }, t.isFree ? {} : { disabled: '', class: 'size-chip size-chip--gone', 'aria-label': `${t.slot}, taken` })));
    paintButton();
  }
  function paintButton() {
    const d = days.find((x) => x.date === day);
    go.textContent = !userId ? 'Log in to book' : options.length && !option ? 'Choose an option' : time ? `${isPrivate ? 'Ask for a private session' : 'Book'} · ${d?.short} ${d?.num} ${d?.month}, ${time}` : 'Choose a time';
    go.disabled = !!userId && !time;
  }
  go.addEventListener('click', () => {
    if (!userId) { saveNext(window.location.hash); navigate('#/signin'); return; }
    message.clear();
    const who = checkClientName(name.input.value);
    name.setError(who.ok ? null : who.error);
    const where = place.input.value.trim();
    const needPlace = isPrivate && atClient;
    place.setError(needPlace && where.length < 5 ? 'Enter the address for your private session.' : null);
    if (!who.ok || !time || (needPlace && where.length < 5)) return;
    whileBusy(go, isPrivate ? 'Sending…' : 'Booking…', async () => {
      try {
        const id = await bookSalon(userId, { serviceId: service.id, startsAt: sastMoment(day, time).toISOString(), stylistId: stylist, name: who.value, note: note.input.value, option, addons: [...picked], isPrivate, place: needPlace ? where : '' });
        navigate(`#/booking/${id}`);
      } catch (e) {
        message.show(errorText(e));
        time = null;
        drawTimes();
      }
    });
  });
  drawChoices();
  drawDays();
  drawTimes();

  return [
    bar,
    back(`#/shop/${shop.id}`, shop.name),
    el('h1', { class: 'title', text: 'Book a service' }),
    ...(service.photos?.length ? [el('div', { class: 'work-photos' }, service.photos.map((path) => el('img', { src: photoUrl(path), alt: `${service.name}: the salon’s work`, loading: 'lazy' })))] : []),
    el('div', { class: 'svc svc--card' }, [el('div', { class: 'svc__body' }, [
      el('b', { class: 'svc__name', text: service.name }),
      el('span', { class: 'line__meta', text: `${shop.name} · ${priceLabel(service)} · ${timeLabel(service)}${service.note ? ` · ${service.note}` : ''}` }),
      ...(service.description ? [el('span', { class: 'svc__about', text: service.description })] : []),
    ])]),
    ...(options.length ? [el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Choose one' }), optionBox])] : []),
    ...(addons.length ? [el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Add-ons (optional)' }), addonBox])] : []),
    ...(canPrivate ? [el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Where' }), whereBox,
      el('span', { class: 'field__hint', text: atClient ? 'Private session: the stylist comes to you. The salon answers your request first.' : 'Private session: the salon closes for you alone. The salon answers your request first.' }), placeBox])] : []),
    ...(can.length ? [el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Who would you like?' }), stylistRow])] : []),
    days.length ? el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Day' }), dayRow]) : el('p', { class: 'notice', text: 'The salon has no open days in the next two weeks.' }),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Time' }), timesBox, timeNote]),
    name.node,
    note.node,
    summary,
    el('p', { class: 'field__hint', text: 'Move or cancel up to 24 hours before. If you miss two bookings at a salon without cancelling, you can’t book there for 30 days.' }),
    message.node,
    go,
    tabBar('search'),
  ];
}

/** A service with its salon and stylists (services are read through their salon). */
async function findService(serviceId, shopId) {
  const shop = shopId ? await getShop(shopId).catch(() => null) : null;
  if (!shop) return null;
  const { services, stylists } = await salonDetails(shop.id).catch(() => ({ services: [], stylists: [] }));
  const service = services.find((s) => s.id === serviceId && !s.hidden);
  return service ? { service, shop, stylists } : null;
}

// ---------------------------------------------------------------- one booking

function icsFile(b) {
  const stamp = (iso) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const text = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Pluger//Salon//EN', 'BEGIN:VEVENT', `UID:${b.id}@pluger`, `DTSTAMP:${stamp(new Date().toISOString())}`,
    `DTSTART:${stamp(b.starts_at)}`, `DTEND:${stamp(b.ends_at)}`, `SUMMARY:${b.service_name} at ${b.shop?.name ?? 'the salon'}`.replace(/[,;]/g, ' '),
    `LOCATION:${(b.shop?.city ?? '').replace(/[,;]/g, ' ')}`, 'END:VEVENT', 'END:VCALENDAR'].join('\r\n');
  return URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
}

export async function renderBooking({ session, route, navigate }) {
  const userId = session.user.id;
  const [{ profile }, b] = await Promise.all([loadViewer(session), getBooking(route.id, userId).catch(() => null)]);
  const bar = topBar({ profile, session });
  if (!b) return [bar, el('div', { class: 'empty' }, [el('h1', { class: 'empty__title', text: 'Booking not found' }), el('a', { href: '#/bookings', class: 'button button--primary', text: 'My bookings' })]), tabBar('profile')];
  const salonSide = b.shop?.owner_id === userId;
  const message = messageBox();
  const cancel = el('button', { type: 'button', class: 'text-button text-button--danger', text: 'Cancel booking' });
  cancel.addEventListener('click', () => whileBusy(cancel, 'Cancelling…', async () => {
    try { await cancelBooking(userId, b.id); navigate(`#/booking/${b.id}`); } catch (e) { message.show(errorText(e)); }
  }));
  const s = sast(new Date(new Date(b.starts_at).getTime() - 24 * 3600000));
  const freeUntil = `${DAY_NAMES[s.dow].slice(0, 3)} ${s.d} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][s.m]}, ${s.time}`;
  const isPrivate = b.kind === 'private';
  const street = b.address?.street ?? '';
  const whereSalon = [street, b.shop?.area, b.shop?.city].filter(Boolean).join(', ');
  const maps = directionsUrl({ address: b.address, shop: b.shop }); // the salon's map pin when it has one
  const recent = Date.now() - new Date(b.created_at).getTime() < 10 * 60000 && !salonSide;
  const fresh = b.status === 'booked' && recent && !isPrivate;
  const asked = b.status === 'requested';
  const answer = (text, accept, cls) => {
    const btn = el('button', { type: 'button', class: cls, text });
    btn.addEventListener('click', () => whileBusy(btn, '…', async () => { try { await answerRequest(userId, b.id, accept); navigate(`#/booking/${b.id}`); } catch (e) { message.show(errorText(e)); } }));
    return btn;
  };
  const pays = names(PAY_METHODS, b.shop?.pay_methods).join(', ').toLowerCase() || 'cash';
  const head = fresh ? [el('div', { class: 'booked-head' }, [el('span', { class: 'booked-head__tick', 'aria-hidden': 'true', text: '✓' }), el('h1', { class: 'title', text: 'You’re booked' }), el('p', { class: 'line__meta', text: `The salon can see your booking now. Pay ${formatRand(b.price_cents)} at the salon on the day.` })])]
    : asked && !salonSide ? [el('div', { class: 'booked-head' }, [el('h1', { class: 'title', text: 'Request sent' }), el('p', { class: 'line__meta', text: 'The salon will say yes or no to your private session. You’ll see the answer here and in My bookings. The time is held for you meanwhile.' })])]
      : asked ? [el('h1', { class: 'title', text: 'Private session request' })]
        : [el('h1', { class: 'title', text: b.service_name })];
  return [
    bar,
    back(salonSide ? '#/sell/bookings' : '#/bookings', salonSide ? 'Bookings' : 'My bookings'),
    ...head,
    el('div', { class: 'booking-card' }, [
      el('div', { class: 'booking-card__top' }, [el('span', { class: 'booking-card__ref', text: `${isPrivate ? 'PRIVATE SESSION' : 'BOOKING'} ${b.id.slice(-6).toUpperCase()}` }), statusTag(b)]),
      el('b', { class: 'booking-card__when', text: whenText(b) }),
      el('span', { text: `${bookingWhat(b)}${b.stylist_name ? ` · with ${b.stylist_name}` : ''}` }),
      ...(salonSide ? [el('span', { class: 'booking-card__where', text: `Client: ${b.client_name}` })] : []),
      el('span', { class: 'booking-card__where', text: isPrivate ? (b.place ? `At: ${b.place}` : `Private, at ${b.shop?.name ?? 'the salon'} (closed for you)`) : `${b.shop?.name ?? ''}, ${whereSalon || b.shop?.city || ''}` }),
      ...(!isPrivate && b.address?.landmark && !salonSide ? [el('span', { class: 'booking-card__where', text: `How to find it: ${b.address.landmark}` })] : []),
      ...(b.note ? [el('span', { class: 'booking-card__where', text: `Note: “${b.note}”` })] : []),
      el('div', { class: 'booking-card__line' }),
      ...(b.fee_cents ? [el('div', { class: 'sum-row' }, [el('span', { text: 'Includes private session fee' }), el('span', { text: formatRand(b.fee_cents) })])] : []),
      el('div', { class: 'sum-row' }, [el('span', { text: `${isPrivate ? 'Pay the stylist on the day' : 'Pay at the salon'} (${pays})` }), el('b', { text: formatRand(b.price_cents) })]),
    ]),
    ...(asked && salonSide ? [el('div', { class: 'button-grid' }, [answer('Accept', true, 'button button--primary'), answer('Decline', false, 'button button--quiet')]), el('p', { class: 'line__meta', text: 'Accepting books the time. Declining frees it and tells the client.' })] : []),
    ...(b.status === 'declined' && !salonSide ? [el('p', { class: 'notice', text: 'The salon couldn’t take this private session. Try another day, or book a time at the salon.' }), el('a', { href: `#/shop/${b.shop_id}`, class: 'button button--primary', text: 'Back to the salon' })] : []),
    ...(b.status === 'booked' && !salonSide ? [
      el('div', { class: 'button-grid' }, [
        el('a', { href: icsFile(b), download: 'pluger-booking.ics', class: 'button button--quiet', text: 'Add to calendar' }),
        ...(isPrivate && b.place ? [] : [el('a', { href: maps, target: '_blank', rel: 'noopener', class: 'button button--quiet', text: 'Directions' })]),
        el('a', { href: `tel:${b.shop?.phone ?? ''}`, class: 'button button--quiet', text: 'Call the salon' }),
        el('a', { href: `#/shop/${b.shop_id}`, class: 'button button--quiet', text: 'Salon page' }),
      ]),
      el('p', { class: 'salon-how', text: canClientCancel(b) ? `You’ll see a reminder on Pluger the day before. Free to cancel until ${freeUntil}.` : 'It’s less than 24 hours before: to cancel or move, call the salon.' }),
      ...(canClientCancel(b) ? [cancel] : []),
      el('p', { class: 'field__hint', text: 'Can’t find the salon, or a problem with your booking? Call the salon. Bookings and services are sorted out between you and the salon, not by Pluger.' }),
    ] : []),
    ...(asked && !salonSide ? [cancel] : []),
    ...(b.status === 'booked' && salonSide ? [cancel] : []),
    message.node,
    ...(fresh ? [el('a', { href: `#/shop/${b.shop_id}`, class: 'button button--primary', text: 'Back to the salon page' })] : []),
    tabBar('profile'),
  ];
}

// ---------------------------------------------------------------- my bookings

function bookingLine(b, salonSide = false) {
  return el('a', { href: `#/booking/${b.id}`, class: 'line line--link' }, [
    el('div', { class: 'line__body' }, [
      el('b', { class: 'line__title', text: salonSide ? b.client_name : bookingWhat(b) }),
      el('span', { class: 'line__meta', text: whenText(b) }),
      el('span', { class: 'line__meta', text: salonSide ? `${bookingWhat(b)}${b.stylist_name ? ` · ${b.stylist_name}` : ''}` : `${b.kind === 'private' ? 'Private session · ' : ''}${b.shop?.name ?? ''}${b.stylist_name ? ` · with ${b.stylist_name}` : ''}` }),
      statusTag(b),
    ]),
  ]);
}

/** "Tomorrow at 09:00: Knotless braids at Nandi's" for Home and My bookings. */
export function reminderBox(bookings) {
  const b = nextReminder(bookings);
  if (!b) return null;
  const today = sast(new Date()).date === sast(b.starts_at).date;
  return el('a', { href: `#/booking/${b.id}`, class: 'reminder' }, [
    el('b', { text: `${today ? 'Today' : 'Tomorrow'} at ${sast(b.starts_at).time}` }),
    el('span', { text: `${b.service_name} at ${b.shop?.name ?? 'the salon'}` }),
  ]);
}

export async function renderMyBookings({ session }) {
  const userId = session.user.id;
  const [{ profile }, list] = await Promise.all([loadViewer(session), myBookings(userId).catch(() => [])]);
  const now = Date.now();
  const coming = list.filter((b) => ['booked', 'requested'].includes(b.status) && new Date(b.ends_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
  const past = list.filter((b) => !coming.includes(b));
  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: 'My bookings' }),
    ...[reminderBox(list)].filter(Boolean),
    el('h2', { class: 'section-title', text: `Coming up (${coming.length})` }),
    coming.length ? el('div', { class: 'stack' }, coming.map((b) => bookingLine(b))) : el('p', { class: 'lead' }, ['Nothing booked. ', el('a', { href: '#/', text: 'Find a salon on Home' }), '.']),
    ...(past.length ? [el('h2', { class: 'section-title', text: 'Past and cancelled' }), el('div', { class: 'stack' }, past.slice(0, 30).map((b) => bookingLine(b)))] : []),
    tabBar('profile'),
  ];
}

// ---------------------------------------------------------------- the salon's bookings

async function ownSalon(session) {
  const shop = await myShop(session.user.id).catch(() => null);
  return shop;
}
function notSalon(bar) {
  return [bar, el('div', { class: 'empty' }, [
    el('h1', { class: 'empty__title', text: 'This shop isn’t a salon' }),
    el('p', { class: 'empty__text', text: 'Bookings are for shops that signed up as salons. If your shop is a salon, ask Pluger to change it.' }),
    el('a', { href: '#/sell', class: 'button button--primary', text: 'Back to My shop' }),
  ]), tabBar('sell')];
}

export async function renderSalonBookings({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop] = await Promise.all([loadViewer(session), ownSalon(session)]);
  const bar = topBar({ profile, session });
  if (shop?.kind !== 'salon') return notSalon(bar);
  const days = bookingDays(new Date(), 8);
  const from = sastMoment(days[0].date, '00:00').toISOString();
  const to = sastMoment(days[days.length - 1].date, '23:59').toISOString();
  const far = sastMoment(bookingDays(new Date(), 17)[16].date, '23:59').toISOString();
  const [{ stylists }, all] = await Promise.all([salonDetails(shop.id, userId), salonBookings(userId, shop.id, from, far).catch(() => [])]);
  const list = all.filter((b) => b.starts_at < to);
  const requests = all.filter((b) => b.status === 'requested');
  const live = list.filter((b) => !['cancelled', 'declined'].includes(b.status));
  let day = days[0].date;
  const listBox = el('div', { class: 'stack' });
  const dayRow = el('div', { class: 'day-row', role: 'group', 'aria-label': 'Day' });
  const message = messageBox();
  const status = planStatus(shop);

  function drawDays() {
    dayRow.replaceChildren(...days.map((d) => {
      const n = live.filter((b) => sast(b.starts_at).date === d.date && b.status !== 'blocked').length;
      const b = el('button', { type: 'button', class: 'day-chip', 'aria-pressed': String(day === d.date), 'aria-label': `${d.label}, ${n} bookings` }, [el('span', { text: d.short }), el('b', { text: String(d.num) }), ...(n ? [el('i', { class: 'day-chip__count', text: String(n) })] : [])]);
      b.addEventListener('click', () => { day = d.date; drawDays(); drawList(); drawBlock(); });
      return b;
    }));
  }
  function action(text, fn, cls = 'text-button') {
    const b = el('button', { type: 'button', class: cls, text });
    b.addEventListener('click', () => whileBusy(b, '…', async () => { message.clear(); try { await fn(); navigate('#/sell/bookings'); } catch (e) { message.show(errorText(e)); } }));
    return b;
  }
  function drawList() {
    const rows = list.filter((b) => sast(b.starts_at).date === day && !['cancelled', 'declined'].includes(b.status));
    const cancelled = list.filter((b) => sast(b.starts_at).date === day && b.status === 'cancelled');
    const clients = rows.filter((b) => b.status !== 'blocked').length;
    const dayName = (() => { const d = days.find((x) => x.date === day); return d ? `${DAY_NAMES[d.dow]} ${Number(day.slice(8))}` : day; })();
    listBox.replaceChildren(el('h2', { class: 'section-title appt-day', text: `${dayName} · ${clients} booking${clients === 1 ? '' : 's'}` }), ...(rows.length ? rows.map((b) => {
      const soon = new Date(b.starts_at).getTime() <= Date.now() + 3600000;
      const acts = [];
      const main = 'button button--primary button--small';
      const quiet = 'button button--quiet button--small';
      const danger = 'button button--quiet button--small appt__danger';
      if (b.status === 'booked' && soon) acts.push(action('Arrived', () => markBooking(userId, b.id, 'arrived'), main), action('Didn’t come', () => markBooking(userId, b.id, 'no_show'), danger));
      if (['arrived', 'no_show'].includes(b.status)) acts.push(action('Undo', () => markBooking(userId, b.id, 'booked'), quiet));
      if (b.status === 'booked' && !soon) acts.push(action('Cancel booking', () => cancelBooking(userId, b.id), danger));
      if (b.status === 'requested') acts.push(action('Accept', () => answerRequest(userId, b.id, true), main), action('Decline', () => answerRequest(userId, b.id, false), danger));
      if (b.status === 'blocked') acts.push(action('Remove', () => cancelBooking(userId, b.id), danger));
      const blocked = b.status === 'blocked';
      // Each booking is its own card: the time in a dark block, who and what beside it, the price on the right.
      return el('div', { class: `appt appt--card appt--${b.status}` }, [
        el('div', { class: 'appt__time' }, [el('b', { text: sast(b.starts_at).time }), el('span', { text: `to ${sast(b.ends_at).time}` })]),
        el('div', { class: 'appt__body' }, [
          el('div', { class: 'appt__head' }, [
            blocked ? el('b', { class: 'appt__name', text: `Blocked${b.stylist_name ? ` · ${b.stylist_name}` : ' · whole salon'}` }) : el('a', { href: `#/booking/${b.id}`, class: 'appt__name', text: b.client_name }),
            ...(blocked ? [] : [el('b', { class: 'appt__price', text: formatRand(b.price_cents) })]),
          ]),
          ...(blocked ? [] : [el('span', { class: 'appt__what', text: `${bookingWhat(b)}${b.stylist_name ? ` · with ${b.stylist_name}` : ''} · ${durationText(Math.round((new Date(b.ends_at) - new Date(b.starts_at)) / 60000))}` }),
            ...(b.kind === 'private' ? [el('span', { class: 'line__meta', text: `Private session${b.place ? ` at ${b.place}` : ' (salon closed for them)'}` })] : [])]),
          ...(b.note ? [el('span', { class: 'appt__note', text: `“${b.note}”` })] : []),
          el('div', { class: 'appt__acts' }, [statusTag(b), ...acts]),
        ]),
      ]);
    }) : [el('p', { class: 'lead', text: hoursOf(shop)[days.find((d) => d.date === day).dow] ? 'No bookings on this day yet.' : 'Closed on this day.' })]),
    ...(cancelled.length ? [el('p', { class: 'line__meta', text: `${cancelled.length} cancelled: ${cancelled.map((b) => `${b.client_name} ${sast(b.starts_at).time}`).join(', ')}` })] : []));
  }

  // Block a time on the chosen day.
  const blockBox = el('div', { class: 'stack' });
  function drawBlock() {
    const times = startTimes(hoursOf(shop), day, 15).filter((t, i, a) => i === 0 || t.endsWith('00') || t.endsWith('30'));
    if (!times.length) { blockBox.replaceChildren(); return; }
    const start = select({ id: 'blk-start', label: 'From', options: times.map((t) => ({ id: t, name: t })), value: times[0], placeholder: 'Time' });
    const length = select({ id: 'blk-len', label: 'For', options: [30, 60, 90, 120, 180, 240, 480].map((m) => ({ id: String(m), name: durationText(m) })), value: '60', placeholder: 'How long' });
    const who = select({ id: 'blk-who', label: 'Who', options: stylists.map((s) => ({ id: s.id, name: s.name })), value: '', placeholder: 'Whole salon' });
    const note = input({ id: 'blk-note', label: 'Note (optional)', hint: 'For example: walk-in, lunch.' });
    const go = el('button', { type: 'button', class: 'button button--quiet', text: 'Block this time' });
    go.addEventListener('click', () => whileBusy(go, 'Blocking…', async () => {
      message.clear();
      try {
        await blockTime(userId, { startsAt: sastMoment(day, start.input.value).toISOString(), minutes: Number(length.input.value), stylistId: who.input.value || null, note: note.input.value });
        navigate('#/sell/bookings');
      } catch (e) { message.show(errorText(e)); }
    }));
    blockBox.replaceChildren(
      el('h2', { class: 'section-title', text: 'Block a time' }),
      el('p', { class: 'line__meta', text: 'For walk-ins and breaks: clients can’t book a blocked time.' }),
      el('div', { class: 'form-row' }, [start.node, length.node]), ...(stylists.length ? [who.node] : []), note.node, go,
    );
  }
  drawDays();
  drawList();
  drawBlock();

  const todayCount = live.filter((b) => sast(b.starts_at).date === days[0].date && b.status !== 'blocked').length;
  const weekCount = live.filter((b) => b.status !== 'blocked').length;
  return [
    bar,
    back('#/sell', 'My salon'),
    el('p', { class: 'eyebrow', text: shop.name }),
    el('h1', { class: 'title', text: 'Bookings' }),
    el('div', { class: 'mini-stats' }, [
      el('div', {}, [el('b', { text: String(todayCount) }), el('span', { text: 'Today' })]),
      el('div', {}, [el('b', { text: String(weekCount) }), el('span', { text: 'Next 7 days' })]),
      el('div', {}, [el('b', { text: String(requests.length) }), el('span', { text: 'Private requests' })]),
      el('div', {}, [el('b', { text: planName(shop.plan) || '—' }), el('span', { text: 'Plan' })]),
    ]),
    el('a', { href: '#/sell/service/new', class: 'button button--primary', text: '+ Add product or service' }),
    ...(status === 'active' ? [] : [el('a', { href: '#/sell/plan', class: 'notice notice--link', text: status === 'none' ? 'Clients can’t book you yet: choose an advert plan ›' : status === 'grace' ? 'Your plan is unpaid: bookings pause in a few days. Pay now ›' : 'Your plan is paused, so clients can’t book. Pay to show again ›' })]),
    ...(requests.length ? [
      el('h2', { class: 'section-title', text: `Private session requests (${requests.length})` }),
      el('div', { class: 'stack' }, requests.map((b) => el('div', { class: 'appt appt--ask' }, [
        el('div', { class: 'appt__body' }, [
          el('a', { href: `#/booking/${b.id}`, class: 'line__title', text: `${b.client_name} · ${whenText(b)}` }),
          el('span', { class: 'line__meta', text: `${bookingWhat(b)}${b.stylist_name ? ` · ${b.stylist_name}` : ''} · ${formatRand(b.price_cents)}` }),
          el('span', { class: 'line__meta', text: b.place ? `At ${b.place}` : 'Salon closed for them' }),
          el('div', { class: 'appt__acts' }, [action('Accept', () => answerRequest(userId, b.id, true), 'button button--primary button--small'), action('Decline', () => answerRequest(userId, b.id, false), 'text-button text-button--danger')]),
        ]),
      ]))),
    ] : []),
    dayRow,
    listBox,
    message.node,
    blockBox,
    tabBar('sell'),
  ];
}

// ---------------------------------------------------------------- salon set-up

export async function renderSalonSetup({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop] = await Promise.all([loadViewer(session), ownSalon(session)]);
  const bar = topBar({ profile, session });
  if (!shop) return [bar, el('div', { class: 'empty' }, [el('h1', { class: 'empty__title', text: 'Open a shop first' }), el('a', { href: '#/sell', class: 'button button--primary', text: 'Go to Sell' })]), tabBar('sell')];
  const message = messageBox();
  const refresh = () => navigate('#/sell/salon');

  if (shop.kind !== 'salon') {
    return [bar, back('#/sell', 'My shop'), el('h1', { class: 'title', text: 'Salon set-up' }),
      el('p', { class: 'lead', text: 'Salon bookings are for shops that signed up as salons. If your shop is a salon, ask Pluger to change it.' }), tabBar('sell')];
  }

  const { services, stylists } = await salonDetails(shop.id, userId);
  // The menu's Stylists and Opening hours links open this page at that part.
  const part = window.location.hash.split('?')[1];
  if (part) setTimeout(() => document.getElementById(`salon-${part}`)?.scrollIntoView({ block: 'start' }), 80);

  // Services (added and changed on their own screen)
  const serviceRows = services.map((s) => {
    const edit = el('a', { href: `#/sell/service/${s.id}`, class: 'text-link', text: 'Change' });
    const hide = el('button', { type: 'button', class: 'text-button', text: s.hidden ? 'Show' : 'Hide' });
    hide.addEventListener('click', () => whileBusy(hide, '…', async () => { try { await saveService(userId, shop.id, s.id, { hidden: !s.hidden }); refresh(); } catch (e) { message.show(errorText(e)); } }));
    const del = el('button', { type: 'button', class: 'text-button text-button--danger', text: 'Remove' });
    del.addEventListener('click', () => whileBusy(del, '…', async () => { try { await removeService(userId, shop.id, s.id); refresh(); } catch (e) { message.show(errorText(e)); } }));
    return el('div', { class: 'svc' }, [el('div', { class: 'svc__body' }, [
      el('b', { class: 'svc__name', text: s.name }),
      el('span', { class: 'line__meta', text: [s.category, timeLabel(s), priceLabel(s), s.options?.length ? `${s.options.length} options` : '', s.addons?.length ? `${s.addons.length} add-ons` : '', s.bookable === false ? 'Not bookable online' : '', s.hidden ? 'Hidden' : ''].filter(Boolean).join(' · ') }),
      el('div', { class: 'appt__acts' }, [edit, hide, del]),
    ])]);
  });

  // Stylists
  const newStylist = input({ id: 'st-name', label: 'Add a stylist', hint: 'First names are enough. With no stylists, Pluger books one client at a time.' });
  const addSt = el('button', { type: 'button', class: 'button button--quiet', text: 'Add' });
  addSt.addEventListener('click', () => whileBusy(addSt, '…', async () => { try { await addStylist(userId, shop.id, newStylist.input.value); refresh(); } catch (e) { message.show(errorText(e)); } }));
  const stylistChips = stylists.map((s) => {
    const x = el('button', { type: 'button', class: 'chip-x', 'aria-label': `Remove ${s.name}`, text: '×' });
    x.addEventListener('click', () => whileBusy(x, '…', async () => { try { await removeStylist(userId, shop.id, s.id); refresh(); } catch (e) { message.show(errorText(e)); } }));
    return el('span', { class: 'chip-removable' }, [s.name, x]);
  });

  // Opening hours
  const hours = { ...hoursOf(shop) };
  const halfHours = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`).filter((t) => t >= '05:00' && t <= '22:00').map((t) => ({ id: t, name: t }));
  const hourRows = [1, 2, 3, 4, 5, 6, 0].map((i) => {
    const open = el('input', { type: 'checkbox', id: `h-${i}`, class: 'check__box' });
    open.checked = !!hours[i];
    const from = el('select', { class: 'input input--small', 'aria-label': `${DAY_NAMES[i]} opens` }, halfHours.map((o) => el('option', { value: o.id, text: o.name })));
    const till = el('select', { class: 'input input--small', 'aria-label': `${DAY_NAMES[i]} closes` }, halfHours.map((o) => el('option', { value: o.id, text: o.name })));
    from.value = hours[i]?.[0] ?? '08:00';
    till.value = hours[i]?.[1] ?? '17:00';
    const sync = () => { from.disabled = !open.checked; till.disabled = !open.checked; hours[i] = open.checked ? [from.value, till.value] : null; };
    [open, from, till].forEach((x) => x.addEventListener('change', sync));
    sync();
    return el('div', { class: 'hours-row' }, [el('label', { class: 'hours-row__day', for: `h-${i}` }, [open, DAY_NAMES[i]]), from, el('span', { text: '–' }), till]);
  });
  const saveHours = el('button', { type: 'button', class: 'button button--quiet', text: 'Save hours' });
  const hoursMsg = el('p', { class: 'field__error', role: 'alert' });
  hoursMsg.hidden = true;
  saveHours.addEventListener('click', () => {
    const checked = checkHours(hours);
    hoursMsg.textContent = checked.error ?? '';
    hoursMsg.hidden = checked.ok;
    if (!checked.ok) return;
    whileBusy(saveHours, 'Saving…', async () => { try { await setSalon(userId, shop.id, { hours: checked.value }); refresh(); } catch (e) { message.show(errorText(e)); } });
  });

  return [
    bar,
    back('#/sell', 'My salon'),
    el('h1', { class: 'title', text: 'Services, stylists and hours' }),
    message.node,
    el('h2', { class: 'section-title', text: `Services (${services.length})` }),
    ...(services.length ? serviceRows : [el('p', { class: 'lead', text: 'Add the services clients can book.' })]),
    el('a', { href: '#/sell/service/new', class: 'button button--primary', text: 'Add a product or service' }),
    el('h2', { class: 'section-title', id: 'salon-stylists', text: `Stylists (${stylists.length})` }),
    ...(stylists.length ? [el('div', { class: 'chip-list' }, stylistChips)] : []),
    el('div', { class: 'form-row form-row--end' }, [newStylist.node, addSt]),
    el('h2', { class: 'section-title', id: 'salon-hours', text: 'Opening hours' }),
    el('div', { class: 'stack' }, hourRows),
    hoursMsg,
    saveHours,
    el('div', { class: 'link-row' }, [el('a', { href: '#/sell/bookings', class: 'button button--quiet', text: 'Bookings' }), el('a', { href: '#/sell/details', class: 'button button--quiet', text: 'Salon details' }), el('a', { href: `#/shop/${shop.id}`, class: 'button button--quiet', text: shop.status === 'approved' ? 'See your salon page' : 'Preview your salon page' })]),
    tabBar('sell'),
  ];
}

// ---------------------------------------------------------------- the advert plan

export async function renderSalonPlan({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop, prices] = await Promise.all([loadViewer(session), ownSalon(session), planPrices().catch(() => ({}))]);
  const bar = topBar({ profile, session });
  const salon = shop?.kind === 'salon';
  // A salon pays for its advert plan; a shop that sells products can pay for a boost once it is approved.
  if (!shop || (!salon && shop.status !== 'approved')) return notSalon(bar);
  const payments = await planPayments(userId, shop.id).catch(() => []);
  const status = planStatus(shop);
  const message = messageBox();
  const chosen = shop.plan_requested ?? shop.plan ?? null;
  const mine = pricesFor(prices, shop); // a salon's plan prices, or a shop's own boost prices
  const priceText = (id) => (mine[id] == null ? 'Price coming soon' : `${formatRand(mine[id])} / month`);
  const until = shop.plan_until ? new Date(shop.plan_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' }) : '';
  const live = shop.status === 'approved';

  // The plans. The owner chooses one; it starts once its fee is paid.
  function chooseButton(p) {
    const running = shop.plan === p.id && status === 'active' && !shop.plan_requested;
    const waitingFor = shop.plan_requested === p.id;
    const button = el('button', { type: 'button', class: `button ${p.id === 'premium' ? 'button--primary' : 'button--quiet'} plan-card__choose`, text: running ? 'Your plan now' : waitingFor ? 'Chosen: waiting for payment' : `Choose ${p.name}` });
    button.disabled = running || waitingFor || mine[p.id] == null;
    button.addEventListener('click', () => whileBusy(button, 'Choosing…', async () => {
      message.clear();
      try { await choosePlan(userId, p.id); navigate('#/sell/plan'); } catch (e) { message.show(errorText(e)); message.node.scrollIntoView({ block: 'center' }); }
    }));
    return button;
  }
  const cards = el('div', { class: 'plan-cards' }, plansFor(shop).map((p) => el('div', { class: `plan-card${p.id === 'premium' ? ' plan-card--dark' : ''}`, 'aria-current': String(chosen === p.id) }, [
    el('span', { class: 'plan-card__head' }, [el('b', { class: 'plan-card__name', text: p.name }),
      ...(p.tag || !salon ? [el('span', { class: 'plan-card__tag', text: p.id === 'featured' ? `${prices.featured_spots ?? 10} per city` : p.id === 'premium' ? `${prices.premium_spots ?? 3} per city` : p.tag })] : []),
      ...(chosen === p.id ? [el('span', { class: 'plan-card__tag plan-card__tag--now', text: shop.plan === p.id && status === 'active' && !shop.plan_requested ? 'Your plan' : 'Chosen' })] : [])]),
    el('span', { class: 'plan-card__about', text: p.about }),
    el('b', { class: 'plan-card__price', text: priceText(p.id) }),
    el('span', { class: 'plan-card__perks' }, p.perks.map((k) => el('span', { class: 'plan-card__perk', text: k }))),
    chooseButton(p),
  ])));

  const payTest = el('button', { type: 'button', class: 'button button--quiet', text: 'Pay (test)' });
  payTest.addEventListener('click', () => whileBusy(payTest, 'Paying…', async () => { try { await payPlanTest(userId); navigate('#/sell/plan'); } catch (e) { message.show(errorText(e)); } }));

  const statusCard = el('div', { class: 'booking-card' }, [
    el('div', { class: 'booking-card__top' }, [el('span', { class: 'booking-card__ref', text: salon ? 'YOUR ADVERT PLAN' : 'YOUR BOOST' }),
      el('span', { class: `status status--${status === 'active' ? 'success' : status === 'none' ? 'muted' : 'danger'}`, text: { active: 'Active', grace: 'Unpaid', paused: 'Paused', none: 'Not started' }[status] })]),
    el('b', { class: 'booking-card__when', text: shop.plan ? `${planName(shop.plan)}${shop.plan_price_cents != null ? ` · ${formatRand(shop.plan_price_cents)} / month` : ''}` : salon ? 'No plan yet' : 'No boost yet' }),
    el('span', { class: 'booking-card__where', text: status === 'active' ? `Paid until ${until}. Plans run to the end of the month: pay again by month end to renew.` : status === 'grace' ? (salon ? `It ran out on ${until}. Clients can still book for a few days: pay to keep showing.` : `It ran out on ${until}. Your boost shows for a few more days: pay to keep it.`) : status === 'paused' ? (salon ? 'Your advert and Book buttons are paused. Your page, reviews and bookings already made stay.' : 'Your boost has ended. Your shop and products stay on Pluger as before.') : chosen ? (salon ? `You chose ${planName(chosen)}. Pay it to go live.` : `You chose a ${planName(chosen)} boost. Pay it to start.`) : salon ? 'Choose a plan below. Your salon goes live once it is paid and Pluger approves it.' : 'Your shop is listed free. Choose a boost below to advertise it.' }),
  ]);

  const due = shop.plan_requested || (shop.plan && status !== 'active') ? chosen : null;
  const waiting = due ? el('div', { class: 'card-box stack' }, [
    el('b', { text: `Next: pay for ${planName(due)} (${priceText(due)})` }),
    el('p', { class: 'line__meta', text: `Pluger will send you how to pay (EFT for now). Once your payment arrives, Pluger marks it paid to the end of the month${live ? ' and your advert shows straight away' : ', then approves your salon and it goes live'}.` }),
    ...(prices.test_payments ? [payTest, el('p', { class: 'field__hint', text: 'Test payments are on: this pays without real money.' })] : []),
  ]) : null;

  // Premium: one offer a week.
  const offerParts = [];
  if (shop.plan === 'premium' && status === 'active') {
    const box = input({ id: 'offer', label: 'Your offer this week', value: shop.offer_text ?? '', hint: 'Shown on your page and in the Home banner. One new offer a week, up to 140 characters.' });
    box.input.maxLength = 140;
    const post = el('button', { type: 'button', class: 'button button--quiet', text: 'Post offer' });
    post.addEventListener('click', () => whileBusy(post, 'Posting…', async () => { try { await setOffer(userId, box.input.value); navigate('#/sell/plan'); } catch (e) { message.show(errorText(e)); } }));
    offerParts.push(el('h2', { class: 'section-title', text: 'Weekly offer' }), box.node, post);
  }

  return [
    bar,
    back(salon ? '#/sell/bookings' : '#/sell', salon ? 'Bookings' : 'My shop'),
    el('h1', { class: 'title', text: salon ? 'Advert plans' : 'Boost your shop' }),
    ...(salon ? [] : [el('p', { class: 'lead', text: 'Your shop is already on Pluger for free. A boost is a paid advert for a month: it puts your shop in front of more shoppers. Choose one below and Pluger tells you how to pay.' })]),
    ...(salon ? [el('p', { class: 'lead', text: live ? 'Your salon shows on Pluger while your monthly advert fee is paid. Clients book free and pay you at the salon: Pluger takes no cut on your services.' : 'Your salon goes live once its advert fee is paid and Pluger approves it. Meanwhile, add your services and preview your page.' })] : []),
    statusCard,
    ...[waiting].filter(Boolean),
    message.node,
    el('h2', { class: 'section-title', text: salon ? 'The plans' : 'The boosts' }),
    cards,
    el('p', { class: 'field__hint', text: 'You choose your plan; Pluger sets the prices. If you’re already paying, you keep your price for 30 days after a change. Featured and Premium have limited spots in each city. You can choose a different plan at any time: it starts once it is paid.' }),
    ...offerParts,
    ...(payments.length ? [el('h2', { class: 'section-title', text: 'Payments' }), el('div', { class: 'stack' }, payments.map((p) => el('div', { class: 'sum-row' }, [
      el('span', { text: `${new Date(p.created_at).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' })} · ${planName(p.plan)}${p.method === 'test' ? ' (test)' : ''}` }),
      el('b', { text: formatRand(p.amount_cents) }),
    ])))] : []),
    tabBar('sell'),
  ];
}

// ---------------------------------------------------------------- salons on Home and in Search

const initials = (name) => name.split(/\s+/).filter((w) => /[A-Za-z0-9]/.test(w[0] ?? '')).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || 'S';

/** One salon as a card: name, plan badge, town and today's hours. */
export function salonCard(shop) {
  return el('a', { href: `#/shop/${shop.id}`, class: 'salon-card' }, [
    el('span', { class: 'salon-card__top' }, [
      el('span', { class: 'salon-card__logo', 'aria-hidden': 'true', text: initials(shop.name) }),
      ...(['featured', 'premium'].includes(shop.plan) ? [el('span', { class: 'salon-card__badge', text: 'Featured' })] : [el('span', { class: 'salon-card__badge salon-card__badge--ad', text: 'Advert' })]),
    ]),
    el('b', { class: 'salon-card__name', text: shop.name }),
    el('span', { class: 'line__meta', text: `${shop.city} · ${todayHoursText(shop)}` }),
    el('span', { class: 'salon-card__go', text: 'See services ›' }),
  ]);
}

/** Premium salons take turns in the big banner: a different one each day. */
export function premiumBanner(adverts, now = new Date()) {
  const premium = adverts.filter((s) => s.plan === 'premium');
  if (!premium.length) return null;
  const day = Math.floor((now.getTime() + 2 * 3600000) / 86400000);
  const shop = premium[day % premium.length];
  const salon = shop.kind === 'salon';
  return el('a', { href: `#/shop/${shop.id}`, class: 'salon-banner' }, [
    el('span', { class: 'salon-banner__tag', text: salon ? 'Advert · Salon' : 'Advert · Shop' }),
    el('b', { class: 'salon-banner__name', text: shop.name }),
    el('span', { class: 'salon-banner__offer', text: shop.offer_text || shop.about }),
    el('span', { class: 'salon-banner__meta', text: salon ? `${shop.city} · ${todayHoursText(shop, now)}` : shop.city }),
    el('span', { class: 'salon-banner__go', text: salon ? 'Book a time' : 'Shop now' }),
  ]);
}

/** "Featured shops": product shops with a paid boost, Premium first. */
export function boostRow(shops, title = 'Featured shops') {
  if (!shops.length) return [];
  return [
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: title })]),
    el('div', { class: 'salon-row' }, shops.slice(0, 12).map((shop) => el('a', { href: `#/shop/${shop.id}`, class: 'salon-card' }, [
      el('span', { class: 'salon-card__top' }, [
        el('span', { class: 'salon-card__logo', 'aria-hidden': 'true', text: initials(shop.name) }),
        el('span', { class: 'salon-card__badge', text: 'Featured' }),
      ]),
      el('b', { class: 'salon-card__name', text: shop.name }),
      el('span', { class: 'line__meta', text: shop.offer_text && shop.plan === 'premium' ? shop.offer_text : shop.city }),
      el('span', { class: 'salon-card__go', text: 'See the shop ›' }),
    ]))),
  ];
}

/** What a boosted shop's page shows under its name: the badge, and a Premium shop's weekly offer. */
export function boostBadges(shop) {
  if (!isBoosted(shop)) return [];
  return [
    el('span', { class: 'badge-featured', text: shop.plan === 'premium' ? 'Premium shop' : 'Featured shop' }),
    ...(shop.offer_text && shop.plan === 'premium' ? [el('p', { class: 'salon-offer' }, [el('b', { text: 'This week: ' }), shop.offer_text])] : []),
  ];
}

/** "Salons near you": Premium and Featured first. */
export function salonRow(salons, title = 'Salons near you') {
  if (!salons.length) return [];
  return [
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: title })]),
    el('div', { class: 'salon-row' }, salons.slice(0, 12).map(salonCard)),
  ];
}

// ---------------------------------------------------------------- Admin: salon plans

/** Admin, Money: prices for the three plans, spots per city, and salons to mark paid. */
export async function adminSalonPlans() {
  const { adminSalons, setPlanPrices, setBoostPrices, markPlanPaid, adminSetPlan } = await import('../market/salon.js');
  const { parseRand } = await import('../market/money.js');
  const box = el('section', { class: 'stack', 'aria-label': 'Salon plans' });
  async function draw() {
    const [prices, salons] = await Promise.all([planPrices().catch(() => ({})), adminSalons().catch(() => [])]);
    const message = messageBox();
    const money = (id, label) => input({ id: `sp-${id}`, label, value: prices[id] == null ? '' : centsToInput(prices[id]), inputmode: 'decimal', prefix: 'R', hint: prices[id] == null ? 'Not set: salons can’t choose this plan yet.' : '' });
    const f = { basic: money('basic', 'Basic, per month'), featured: money('featured', 'Featured, per month'), premium: money('premium', 'Premium, per month') };
    const fSpots = input({ id: 'sp-fs', label: 'Featured spots per city', value: String(prices.featured_spots ?? 10), inputmode: 'numeric' });
    const pSpots = input({ id: 'sp-ps', label: 'Premium spots per city', value: String(prices.premium_spots ?? 3), inputmode: 'numeric' });
    const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save prices' });
    save.addEventListener('click', () => {
      const cents = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.input.value.trim() === '' ? null : parseRand(x.input.value)]));
      const bad = Object.entries(f).find(([k, x]) => x.input.value.trim() !== '' && cents[k] === null);
      if (bad) { bad[1].setError('Enter an amount in rand, like 199.'); return; }
      whileBusy(save, 'Saving…', async () => {
        try { await setPlanPrices({ ...cents, featured_spots: Number(fSpots.input.value), premium_spots: Number(pSpots.input.value) }); await draw(); } catch (e) { message.show(errorText(e)); }
      });
    });
    // Shop boosts have their own prices: shops already pay commission on what they sell.
    const boostMoney = (id, label) => input({ id: `bp-${id}`, label, value: prices[`boost_${id}`] == null ? '' : centsToInput(prices[`boost_${id}`]), inputmode: 'decimal', prefix: 'R', hint: prices[`boost_${id}`] == null ? 'Not set: shops can’t choose this boost yet.' : '' });
    const bf = { featured: boostMoney('featured', 'Featured boost, per month'), premium: boostMoney('premium', 'Premium boost, per month') };
    const boostMessage = messageBox();
    const saveBoost = el('button', { type: 'button', class: 'button button--primary', text: 'Save boost prices' });
    saveBoost.addEventListener('click', () => {
      const cents = Object.fromEntries(Object.entries(bf).map(([k, x]) => [k, x.input.value.trim() === '' ? null : parseRand(x.input.value)]));
      const bad = Object.entries(bf).find(([k, x]) => x.input.value.trim() !== '' && cents[k] === null);
      if (bad) { bad[1].setError('Enter an amount in rand, like 149.'); return; }
      whileBusy(saveBoost, 'Saving…', async () => {
        try { await setBoostPrices(cents); await draw(); } catch (e) { boostMessage.show(errorText(e)); }
      });
    });
    const count = (id) => salons.filter((s) => s.plan === id && planStatus(s) !== 'paused').length;
    const rows = salons.map((s) => {
      const st = planStatus(s);
      const pick = el('select', { class: 'input input--small', 'aria-label': `Plan for ${s.name}` }, [el('option', { value: '', text: 'Choose plan' }), ...plansFor(s).map((p) => el('option', { value: p.id, text: `${p.name}${pricesFor(prices, s)[p.id] == null ? ' (no price)' : ` · ${formatRand(pricesFor(prices, s)[p.id])}`}` }))]);
      pick.value = s.plan_requested ?? s.plan ?? '';
      const setPlan = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Set plan' });
      setPlan.addEventListener('click', () => { if (!pick.value) return; whileBusy(setPlan, '…', async () => { try { await adminSetPlan(s.id, pick.value); await draw(); } catch (e) { message.show(errorText(e)); } }); });
      const paid = el('button', { type: 'button', class: 'button button--primary button--small', text: `Mark paid · ${planName(s.plan_requested ?? s.plan) || 'no plan'}` });
      paid.disabled = !(s.plan_requested ?? s.plan);
      paid.addEventListener('click', async () => {
        // Each press records a payment and adds a month, so ask first.
        const plan = s.plan_requested ?? s.plan;
        const price = pricesFor(prices, s)[plan];
        const runsTo = monthEndAfter(Math.max(s.plan_until ? new Date(s.plan_until).getTime() : 0, Date.now())).toLocaleDateString('en-ZA', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' });
        const sure = await confirmDialog({
          title: `Mark ${s.name} as paid?`,
          text: `${planName(plan)}${price == null ? '' : ` · about ${formatRand(price)}`}. This records a payment and runs ${s.kind === 'salon' ? 'the plan' : 'the boost'} to ${runsTo}. Only confirm once the money has arrived.`,
          confirm: 'Yes, mark paid',
        });
        if (!sure) return;
        whileBusy(paid, '…', async () => { try { await markPlanPaid(s.id); await draw(); } catch (e) { message.show(errorText(e)); } });
      });
      const until = s.plan_until ? new Date(s.plan_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' }) : '';
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${s.name} · ${s.city} · ${s.kind === 'salon' ? 'Salon' : 'Shop (boost)'}` }),
        el('span', { class: 'line__meta', text: [
          s.plan ? `${planName(s.plan)} · ${{ active: `paid until ${until}`, grace: `unpaid since ${until}`, paused: `paused since ${until}`, none: '' }[st]}`   : s.kind === 'salon' ? 'No plan yet' : 'No boost',
          s.plan_requested ? `${planName(s.plan_requested)} chosen: waiting for payment` : '',
          s.kind === 'salon' && s.status !== 'approved' ? (st === 'active' ? 'paid: approve it in Shops to go live' : 'not live yet: set its plan, then mark paid when it pays') : '',
          s.last_payment ? `last paid ${formatRand(s.last_payment.amount_cents)}${s.last_payment.method === 'test' ? ' (test)' : ''}` : '',
        ].filter(Boolean).join(' · ') }),
        el('div', { class: 'prize-row' }, [pick, setPlan, paid]),
      ]);
    });
    box.replaceChildren(
      el('h2', { class: 'section-title', text: 'Adverts: salon plans and shop boosts' }),
      el('div', { class: 'mini-stats' }, PLANS.map((p) => el('div', {}, [el('b', { text: String(count(p.id)) }), el('span', { text: p.name })]))),
      el('p', { class: 'field__hint', text: 'Salons pay monthly to advertise; Pluger takes no cut on services. Choose each salon’s plan (its fee); when its payment arrives, mark it paid: it then runs to the end of that month, and paying again adds the next month. Everyone renews at month end. A new salon can only be approved once it has paid. Salons already paying keep their price for 30 days after a price change. A shop that sells products is listed free and can pay for a boost (Featured or Premium), at its own prices below.' }),
      el('div', { class: 'card-box stack' }, [el('b', { text: 'Salon plan prices' }), f.basic.node, f.featured.node, f.premium.node, el('div', { class: 'form-row' }, [fSpots.node, pSpots.node]), save]),
      el('div', { class: 'card-box stack' }, [el('b', { text: 'Shop boost prices' }), el('p', { class: 'field__hint', text: 'For shops that sell products. They already pay 14% on sales, so a boost has its own price. The spots per city above apply to shops too, counted apart from salons.' }), bf.featured.node, bf.premium.node, boostMessage.node, saveBoost]),
      message.node,
      ...(rows.length ? rows : [el('p', { class: 'lead', text: 'No salons or approved shops yet.' })]),
    );
  }
  await draw();
  return box;
}
