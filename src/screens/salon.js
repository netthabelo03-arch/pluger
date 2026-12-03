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
  saveService, removeService, addStylist, removeStylist, setSalon, planPrices, choosePlan, payPlanTest, planPayments, setOffer,
  PLANS, SERVICE_CATEGORIES, DAY_NAMES, DEFAULT_HOURS, bookingDays, durationText, whenText, hoursOf, todayHoursText, checkHours,
  checkService, checkClientName, canClientCancel, nextReminder, planStatus, planName, takesBookings, sast, sastMoment, startTimes,
} from '../market/salon.js';
import { getShop, myShop } from '../market/api.js';
import { formatRand, centsToInput } from '../market/money.js';
import { input, select, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy } from '../dom.js';
import { saveNext } from '../next.js';

const STATUS = {
  booked: { tag: 'Booked', tone: 'warning' },
  arrived: { tag: 'Arrived', tone: 'success' },
  no_show: { tag: 'Did not come', tone: 'danger' },
  cancelled: { tag: 'Cancelled', tone: 'muted' },
  blocked: { tag: 'Blocked', tone: 'muted' },
};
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
      el('div', { class: 'svc__body' }, [
        el('b', { class: 'svc__name', text: s.name }),
        el('span', { class: 'line__meta', text: [durationText(s.minutes), s.note, s.hidden ? 'Hidden' : ''].filter(Boolean).join(' · ') }),
        el('b', { class: 'svc__price', text: formatRand(s.price_cents) }),
      ]),
      open && !own && !s.hidden ? el('a', { href: `#/book/${shop.id}/${s.id}`, class: 'button button--primary svc__book', text: 'Book' }) : el('span'),
    ])));
  }
  draw();
  const panel = el('div', { class: 'stack' }, [
    ...(shop.offer_text && shop.plan === 'premium' ? [el('p', { class: 'salon-offer' }, [el('b', { text: 'This week: ' }), shop.offer_text])] : []),
    ...(!open ? [el('p', { class: 'notice', text: own ? 'Clients can’t book yet: choose and pay for an advert plan in Sell, Plan.' : 'This salon isn’t taking bookings on Pluger right now. Call them to book.' })] : []),
    ...(cats.length > 1 ? [chips] : []),
    services.length ? list : el('p', { class: 'lead', text: own ? 'No services yet. Add them in Sell, Salon set-up.' : 'No services listed yet.' }),
    el('div', { class: 'salon-how' }, [
      el('b', { text: 'How booking works' }),
      el('span', { text: 'Booking is free. Choose a time here and pay the salon on the day. Move or cancel up to 24 hours before.' }),
    ]),
    ...(stylists.length ? [el('p', { class: 'line__meta', text: `Stylists: ${stylists.map((s) => s.name).join(', ')}` })] : []),
    ...(own ? [el('div', { class: 'link-row' }, [el('a', { href: '#/sell/bookings', class: 'button button--quiet', text: 'Bookings' }), el('a', { href: '#/sell/salon', class: 'button button--quiet', text: 'Salon set-up' })])] : []),
  ]);
  return { panel, count: services.filter((s) => !s.hidden).length, line: `Salon · ${shop.city} · ${todayHoursText(shop)}` };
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
  if (!service || !shop || !takesBookings(shop)) {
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
  const message = messageBox();
  const name = input({ id: 'b-name', label: 'Your name', value: profile?.full_name ?? '', autocomplete: 'name', hint: 'So the salon knows who is coming.' });
  const note = input({ id: 'b-note', label: `Anything ${stylists[0]?.name ?? 'the salon'} should know? (optional)`, hint: 'For example: waist length, colour 1B.' });
  note.input.maxLength = 140;
  const timesBox = el('div', { class: 'time-grid', role: 'group', 'aria-label': 'Times' });
  const timeNote = el('p', { class: 'line__meta' });
  const go = el('button', { type: 'button', class: 'button button--primary' });

  const chip = (label, on, onClick, extra = {}) => {
    const b = el('button', { type: 'button', class: 'size-chip', 'aria-pressed': String(on), text: label, ...extra });
    b.addEventListener('click', onClick);
    return b;
  };
  const stylistRow = el('div', { class: 'size-chips', role: 'group', 'aria-label': 'Stylist' });
  function drawStylists() {
    stylistRow.replaceChildren(...[{ id: null, name: 'Anyone' }, ...stylists].map((s) => chip(s.name, stylist === s.id, () => { stylist = s.id; time = null; drawStylists(); drawTimes(); })));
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
    timesBox.replaceChildren(el('p', { class: 'line__meta', text: 'Loading times…' }));
    paintButton();
    let times = [];
    try { times = day ? await getFreeTimes(service.id, day, stylist) : []; } catch (e) { message.show(errorText(e)); }
    if (mine !== drawn) return;
    const d = days.find((x) => x.date === day);
    timeNote.textContent = times.some((t) => t.isFree) ? `${d?.label ?? ''}: crossed-out times are taken. Times end by closing.` : `${d?.label ?? ''}: no free times. Try another day${stylists.length ? ' or stylist' : ''}.`;
    timesBox.replaceChildren(...times.map((t) => chip(t.slot, time === t.slot, () => { if (!t.isFree) return; time = time === t.slot ? null : t.slot; drawTimes(); }, t.isFree ? {} : { disabled: '', class: 'size-chip size-chip--gone', 'aria-label': `${t.slot}, taken` })));
    paintButton();
  }
  function paintButton() {
    const d = days.find((x) => x.date === day);
    go.textContent = !userId ? 'Log in to book' : time ? `Book · ${d?.short} ${d?.num} ${d?.month}, ${time}` : 'Choose a time';
    go.disabled = !!userId && !time;
  }
  go.addEventListener('click', () => {
    if (!userId) { saveNext(window.location.hash); navigate('#/signin'); return; }
    message.clear();
    const who = checkClientName(name.input.value);
    name.setError(who.ok ? null : who.error);
    if (!who.ok || !time) return;
    whileBusy(go, 'Booking…', async () => {
      try {
        const id = await bookSalon(userId, { serviceId: service.id, startsAt: sastMoment(day, time).toISOString(), stylistId: stylist, name: who.value, note: note.input.value });
        navigate(`#/booking/${id}`);
      } catch (e) {
        message.show(errorText(e));
        time = null;
        drawTimes();
      }
    });
  });
  drawStylists();
  drawDays();
  drawTimes();

  return [
    bar,
    back(`#/shop/${shop.id}`, shop.name),
    el('h1', { class: 'title', text: 'Book a service' }),
    el('div', { class: 'svc svc--card' }, [el('div', { class: 'svc__body' }, [
      el('b', { class: 'svc__name', text: service.name }),
      el('span', { class: 'line__meta', text: `${shop.name} · ${durationText(service.minutes)}${service.note ? ` · ${service.note}` : ''}` }),
      el('b', { class: 'svc__price', text: formatRand(service.price_cents) }),
    ])]),
    ...(stylists.length ? [el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Who would you like?' }), stylistRow])] : []),
    days.length ? el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Day' }), dayRow]) : el('p', { class: 'notice', text: 'The salon has no open days in the next two weeks.' }),
    el('div', { class: 'field' }, [el('span', { class: 'field__label', text: 'Time' }), timesBox, timeNote]),
    name.node,
    note.node,
    el('div', { class: 'summary' }, [
      el('div', { class: 'sum-row' }, [el('span', { text: 'Booking on Pluger' }), el('b', { text: 'Free' })]),
      el('div', { class: 'sum-row sum-row--total' }, [el('span', { text: 'Pay at the salon' }), el('span', { text: formatRand(service.price_cents) })]),
    ]),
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
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${b.shop?.name ?? ''} ${b.shop?.city ?? ''}`)}`;
  const fresh = b.status === 'booked' && Date.now() - new Date(b.created_at).getTime() < 10 * 60000 && !salonSide;
  return [
    bar,
    back(salonSide ? '#/sell/bookings' : '#/bookings', salonSide ? 'Bookings' : 'My bookings'),
    ...(fresh ? [el('div', { class: 'booked-head' }, [el('span', { class: 'booked-head__tick', 'aria-hidden': 'true', text: '✓' }), el('h1', { class: 'title', text: 'You’re booked' }), el('p', { class: 'line__meta', text: `The salon can see your booking now. Pay ${formatRand(b.price_cents)} at the salon on the day.` })])] : [el('h1', { class: 'title', text: b.service_name })]),
    el('div', { class: 'booking-card' }, [
      el('div', { class: 'booking-card__top' }, [el('span', { class: 'booking-card__ref', text: `BOOKING ${b.id.slice(-6).toUpperCase()}` }), statusTag(b)]),
      el('b', { class: 'booking-card__when', text: whenText(b) }),
      el('span', { text: `${b.service_name}${b.stylist_name ? ` · with ${b.stylist_name}` : ''}` }),
      el('span', { class: 'booking-card__where', text: salonSide ? `Client: ${b.client_name}` : `${b.shop?.name ?? ''}, ${b.shop?.city ?? ''}` }),
      ...(b.note ? [el('span', { class: 'booking-card__where', text: `Note: “${b.note}”` })] : []),
      el('div', { class: 'booking-card__line' }),
      el('div', { class: 'sum-row' }, [el('span', { text: 'Pay at the salon (cash or card)' }), el('b', { text: formatRand(b.price_cents) })]),
    ]),
    ...(b.status === 'booked' && !salonSide ? [
      el('div', { class: 'button-grid' }, [
        el('a', { href: icsFile(b), download: 'pluger-booking.ics', class: 'button button--quiet', text: 'Add to calendar' }),
        el('a', { href: maps, target: '_blank', rel: 'noopener', class: 'button button--quiet', text: 'Directions' }),
        el('a', { href: `tel:${b.shop?.phone ?? ''}`, class: 'button button--quiet', text: 'Call the salon' }),
        el('a', { href: `#/shop/${b.shop_id}`, class: 'button button--quiet', text: 'Salon page' }),
      ]),
      el('p', { class: 'salon-how', text: canClientCancel(b) ? `You’ll see a reminder on Pluger the day before. Free to cancel until ${freeUntil}.` : 'It’s less than 24 hours before: to cancel or move, call the salon.' }),
      ...(canClientCancel(b) ? [cancel] : []),
    ] : []),
    ...(b.status === 'booked' && salonSide ? [cancel] : []),
    message.node,
    ...(fresh ? [el('a', { href: `#/shop/${b.shop_id}`, class: 'button button--primary', text: 'Shop the salon’s products' })] : []),
    tabBar('profile'),
  ];
}

// ---------------------------------------------------------------- my bookings

function bookingLine(b, salonSide = false) {
  return el('a', { href: `#/booking/${b.id}`, class: 'line line--link' }, [
    el('div', { class: 'line__body' }, [
      el('b', { class: 'line__title', text: salonSide ? b.client_name : b.service_name }),
      el('span', { class: 'line__meta', text: whenText(b) }),
      el('span', { class: 'line__meta', text: salonSide ? `${b.service_name}${b.stylist_name ? ` · ${b.stylist_name}` : ''}` : `${b.shop?.name ?? ''}${b.stylist_name ? ` · with ${b.stylist_name}` : ''}` }),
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
  const coming = list.filter((b) => b.status === 'booked' && new Date(b.ends_at).getTime() > now).sort((a, b) => a.starts_at.localeCompare(b.starts_at));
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
    el('h1', { class: 'empty__title', text: 'Turn on salon bookings first' }),
    el('p', { class: 'empty__text', text: 'If your shop is a salon, turn on bookings in Salon set-up.' }),
    el('a', { href: '#/sell/salon', class: 'button button--primary', text: 'Salon set-up' }),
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
  const [{ stylists }, list] = await Promise.all([salonDetails(shop.id, userId), salonBookings(userId, shop.id, from, to).catch(() => [])]);
  const live = list.filter((b) => b.status !== 'cancelled');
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
    const rows = list.filter((b) => sast(b.starts_at).date === day && b.status !== 'cancelled');
    const cancelled = list.filter((b) => sast(b.starts_at).date === day && b.status === 'cancelled');
    listBox.replaceChildren(...(rows.length ? rows.map((b) => {
      const soon = new Date(b.starts_at).getTime() <= Date.now() + 3600000;
      const acts = [];
      if (b.status === 'booked' && soon) acts.push(action('Arrived', () => markBooking(userId, b.id, 'arrived')), action('Didn’t come', () => markBooking(userId, b.id, 'no_show'), 'text-button text-button--danger'));
      if (['arrived', 'no_show'].includes(b.status)) acts.push(action('Undo', () => markBooking(userId, b.id, 'booked')));
      if (b.status === 'booked' && !soon) acts.push(action('Cancel', () => cancelBooking(userId, b.id), 'text-button text-button--danger'));
      if (b.status === 'blocked') acts.push(action('Remove', () => cancelBooking(userId, b.id), 'text-button text-button--danger'));
      return el('div', { class: 'appt' }, [
        el('div', { class: 'appt__time' }, [el('b', { text: sast(b.starts_at).time }), el('span', { text: sast(b.ends_at).time })]),
        el('div', { class: 'appt__body' }, [
          b.status === 'blocked' ? el('b', { text: `Blocked${b.stylist_name ? ` · ${b.stylist_name}` : ' · whole salon'}` }) : el('a', { href: `#/booking/${b.id}`, class: 'line__title', text: b.client_name }),
          ...(b.status === 'blocked' ? [] : [el('span', { class: 'line__meta', text: `${b.service_name}${b.stylist_name ? ` · ${b.stylist_name}` : ''} · ${formatRand(b.price_cents)}` })]),
          ...(b.note ? [el('span', { class: 'line__meta', text: `“${b.note}”` })] : []),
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
    back('#/sell', 'My shop'),
    el('p', { class: 'eyebrow', text: shop.name }),
    el('h1', { class: 'title', text: 'Bookings' }),
    el('div', { class: 'mini-stats' }, [
      el('div', {}, [el('b', { text: String(todayCount) }), el('span', { text: 'Today' })]),
      el('div', {}, [el('b', { text: String(weekCount) }), el('span', { text: 'Next 7 days' })]),
      el('div', {}, [el('b', { text: planName(shop.plan) || '—' }), el('span', { text: 'Plan' })]),
    ]),
    ...(status === 'active' ? [] : [el('a', { href: '#/sell/plan', class: 'notice notice--link', text: status === 'none' ? 'Clients can’t book you yet: choose an advert plan ›' : status === 'grace' ? 'Your plan is unpaid: bookings pause in a few days. Pay now ›' : 'Your plan is paused, so clients can’t book. Pay to show again ›' })]),
    dayRow,
    listBox,
    message.node,
    blockBox,
    el('div', { class: 'link-row' }, [el('a', { href: '#/sell/salon', class: 'button button--quiet', text: 'Services, stylists, hours' }), el('a', { href: '#/sell/plan', class: 'button button--quiet', text: 'Advert plan' })]),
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
    const on = el('button', { type: 'button', class: 'button button--primary', text: 'Turn on salon bookings' });
    on.addEventListener('click', () => whileBusy(on, 'Turning on…', async () => { try { await setSalon(userId, shop.id, { kind: 'salon', hours: DEFAULT_HOURS }); refresh(); } catch (e) { message.show(errorText(e)); } }));
    return [bar, back('#/sell', 'My shop'), el('h1', { class: 'title', text: 'Is your shop a salon?' }),
      el('p', { class: 'lead', text: 'Hair, nails, lashes, barbers: list your services with times and prices, and clients book a time for free and pay you at the salon. You can keep selling products too.' }),
      el('ul', { class: 'plain-list' }, [
        el('li', { text: 'Pluger takes no cut on your services.' }),
        el('li', { text: 'You pay a monthly advert plan to show your salon and take bookings. Products keep Pluger’s usual 14%.' }),
      ]),
      message.node, on, tabBar('sell')];
  }

  const { services, stylists } = await salonDetails(shop.id, userId);

  // Services
  let editing = null;
  const formBox = el('div', { class: 'stack' });
  function drawForm(service = null) {
    editing = service;
    const f = {
      name: input({ id: 's-name', label: 'Service', value: service?.name ?? '', hint: 'Like "Knotless braids, medium" or "Fade and line-up".' }),
      category: select({ id: 's-cat', label: 'Type', options: SERVICE_CATEGORIES.map((c) => ({ id: c, name: c })), value: service?.category ?? '' }),
      minutes: select({ id: 's-min', label: 'How long it takes', options: [15, 30, 45, 60, 75, 90, 120, 150, 180, 240, 300, 360, 420, 480, 600].map((m) => ({ id: String(m), name: durationText(m) })), value: service ? String(service.minutes) : '' }),
      price: input({ id: 's-price', label: 'Price', value: service ? centsToInput(service.price_cents) : '', inputmode: 'decimal', prefix: 'R' }),
      note: input({ id: 's-note', label: 'Short note (optional)', value: service?.note ?? '', hint: 'Like "Hair included" or "Wash included".' }),
    };
    const save = el('button', { type: 'button', class: 'button button--primary', text: service ? 'Save service' : 'Add service' });
    save.addEventListener('click', () => {
      const checked = checkService({ name: f.name.input.value, category: f.category.input.value, minutes: f.minutes.input.value, price: f.price.input.value, note: f.note.input.value });
      showErrors(f, checked.errors);
      if (!checked.ok) return;
      whileBusy(save, 'Saving…', async () => { try { await saveService(userId, shop.id, editing?.id ?? null, checked.value); refresh(); } catch (e) { message.show(errorText(e)); } });
    });
    const cancelEdit = el('button', { type: 'button', class: 'text-button', text: 'Cancel' });
    cancelEdit.addEventListener('click', () => drawForm(null));
    formBox.replaceChildren(el('h3', { class: 'subhead', text: service ? `Change “${service.name}”` : 'Add a service' }), f.name.node, el('div', { class: 'form-row' }, [f.category.node, f.minutes.node]), f.price.node, f.note.node, save, ...(service ? [cancelEdit] : []));
  }
  drawForm(null);
  const serviceRows = services.map((s) => {
    const edit = el('button', { type: 'button', class: 'text-button', text: 'Change' });
    edit.addEventListener('click', () => { drawForm(s); formBox.scrollIntoView({ block: 'start' }); });
    const hide = el('button', { type: 'button', class: 'text-button', text: s.hidden ? 'Show' : 'Hide' });
    hide.addEventListener('click', () => whileBusy(hide, '…', async () => { try { await saveService(userId, shop.id, s.id, { hidden: !s.hidden }); refresh(); } catch (e) { message.show(errorText(e)); } }));
    const del = el('button', { type: 'button', class: 'text-button text-button--danger', text: 'Remove' });
    del.addEventListener('click', () => whileBusy(del, '…', async () => { try { await removeService(userId, shop.id, s.id); refresh(); } catch (e) { message.show(errorText(e)); } }));
    return el('div', { class: 'svc' }, [el('div', { class: 'svc__body' }, [
      el('b', { class: 'svc__name', text: s.name }),
      el('span', { class: 'line__meta', text: `${s.category} · ${durationText(s.minutes)} · ${formatRand(s.price_cents)}${s.hidden ? ' · Hidden' : ''}` }),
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
  const off = el('button', { type: 'button', class: 'text-button text-button--danger', text: 'Turn off salon bookings' });
  off.addEventListener('click', () => whileBusy(off, '…', async () => { try { await setSalon(userId, shop.id, { kind: 'shop' }); navigate('#/sell'); } catch (e) { message.show(errorText(e)); } }));

  return [
    bar,
    back('#/sell', 'My shop'),
    el('h1', { class: 'title', text: 'Salon set-up' }),
    message.node,
    el('h2', { class: 'section-title', text: `Services (${services.length})` }),
    ...(services.length ? serviceRows : [el('p', { class: 'lead', text: 'Add the services clients can book.' })]),
    el('div', { class: 'card-box' }, [formBox]),
    el('h2', { class: 'section-title', text: `Stylists (${stylists.length})` }),
    ...(stylists.length ? [el('div', { class: 'chip-list' }, stylistChips)] : []),
    el('div', { class: 'form-row form-row--end' }, [newStylist.node, addSt]),
    el('h2', { class: 'section-title', text: 'Opening hours' }),
    el('div', { class: 'stack' }, hourRows),
    hoursMsg,
    saveHours,
    el('div', { class: 'link-row' }, [el('a', { href: '#/sell/bookings', class: 'button button--quiet', text: 'Bookings' }), el('a', { href: '#/sell/plan', class: 'button button--quiet', text: 'Advert plan' }), el('a', { href: `#/shop/${shop.id}`, class: 'button button--quiet', text: 'See your salon page' })]),
    off,
    tabBar('sell'),
  ];
}

// ---------------------------------------------------------------- the advert plan

export async function renderSalonPlan({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, shop, prices] = await Promise.all([loadViewer(session), ownSalon(session), planPrices().catch(() => ({}))]);
  const bar = topBar({ profile, session });
  if (shop?.kind !== 'salon') return notSalon(bar);
  const payments = await planPayments(userId, shop.id).catch(() => []);
  const status = planStatus(shop);
  const message = messageBox();
  let picked = shop.plan_requested ?? shop.plan ?? 'featured';
  const priceText = (id) => (prices[id] == null ? 'Price coming soon' : `${formatRand(prices[id])} / month`);
  const until = shop.plan_until ? new Date(shop.plan_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' }) : '';

  const cards = el('div', { class: 'plan-cards' });
  const choose = el('button', { type: 'button', class: 'button button--primary' });
  function draw() {
    cards.replaceChildren(...PLANS.map((p) => {
      const b = el('button', { type: 'button', class: `plan-card${p.id === 'premium' ? ' plan-card--dark' : ''}`, 'aria-pressed': String(picked === p.id) }, [
        el('span', { class: 'plan-card__head' }, [el('b', { class: 'plan-card__name', text: p.name }), ...(p.tag ? [el('span', { class: 'plan-card__tag', text: p.id === 'featured' ? `${prices.featured_spots ?? 10} per city` : p.id === 'premium' ? `${prices.premium_spots ?? 3} per city` : p.tag })] : []), ...(shop.plan === p.id && status !== 'none' ? [el('span', { class: 'plan-card__tag plan-card__tag--now', text: 'Your plan' })] : [])]),
        el('span', { class: 'plan-card__about', text: p.about }),
        el('b', { class: 'plan-card__price', text: priceText(p.id) }),
        el('span', { class: 'plan-card__perks' }, p.perks.map((k) => el('span', { class: 'plan-card__perk', text: k }))),
      ]);
      b.addEventListener('click', () => { picked = p.id; draw(); });
      return b;
    }));
    const same = picked === shop.plan && status === 'active' && !shop.plan_requested;
    choose.textContent = same ? `You’re on ${planName(picked)}` : prices[picked] == null ? `${planName(picked)}: price coming soon` : `Choose ${planName(picked)} · ${priceText(picked)}`;
    choose.disabled = same || prices[picked] == null;
  }
  choose.addEventListener('click', () => whileBusy(choose, 'Choosing…', async () => {
    message.clear();
    try { await choosePlan(userId, picked); navigate('#/sell/plan'); } catch (e) { message.show(errorText(e)); }
  }));
  draw();

  const payTest = el('button', { type: 'button', class: 'button button--quiet', text: 'Pay (test)' });
  payTest.addEventListener('click', () => whileBusy(payTest, 'Paying…', async () => { try { await payPlanTest(userId); navigate('#/sell/plan'); } catch (e) { message.show(errorText(e)); } }));

  const statusCard = el('div', { class: 'booking-card' }, [
    el('div', { class: 'booking-card__top' }, [el('span', { class: 'booking-card__ref', text: 'YOUR ADVERT PLAN' }),
      el('span', { class: `status status--${status === 'active' ? 'success' : status === 'none' ? 'muted' : 'danger'}`, text: { active: 'Active', grace: 'Unpaid', paused: 'Paused', none: 'Not started' }[status] })]),
    el('b', { class: 'booking-card__when', text: shop.plan ? `${planName(shop.plan)}${shop.plan_price_cents != null ? ` · ${formatRand(shop.plan_price_cents)} / month` : ''}` : 'No plan yet' }),
    el('span', { class: 'booking-card__where', text: status === 'active' ? `Paid until ${until}. Plans don’t renew by themselves: pay each month to keep showing.` : status === 'grace' ? `It ran out on ${until}. Clients can still book for a few days: pay to keep showing.` : status === 'paused' ? 'Your advert and Book buttons are paused. Your page, reviews and bookings already made stay.' : 'Choose a plan below. Once it’s paid, clients can find and book you.' }),
  ]);

  const waiting = shop.plan_requested ? el('div', { class: 'card-box stack' }, [
    el('b', { text: `Next: pay for ${planName(shop.plan_requested)} (${priceText(shop.plan_requested)})` }),
    el('p', { class: 'line__meta', text: 'Pluger will send you how to pay (EFT for now). Once your payment arrives, Pluger marks it paid and your plan starts straight away, for a month.' }),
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
    back('#/sell/bookings', 'Bookings'),
    el('h1', { class: 'title', text: 'Advert plans' }),
    el('p', { class: 'lead', text: 'Pay monthly to show your salon on Pluger. Clients book free and pay you at the salon: Pluger takes no cut on your services.' }),
    statusCard,
    ...[waiting].filter(Boolean),
    message.node,
    cards,
    el('p', { class: 'field__hint', text: 'Prices are set by Pluger and can change; if you’re already paying, you keep your price for 30 days after a change. Featured and Premium have limited spots in each city.' }),
    choose,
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
export function premiumBanner(salons, now = new Date()) {
  const premium = salons.filter((s) => s.plan === 'premium');
  if (!premium.length) return null;
  const day = Math.floor((now.getTime() + 2 * 3600000) / 86400000);
  const shop = premium[day % premium.length];
  return el('a', { href: `#/shop/${shop.id}`, class: 'salon-banner' }, [
    el('span', { class: 'salon-banner__tag', text: 'Advert · Salon' }),
    el('b', { class: 'salon-banner__name', text: shop.name }),
    el('span', { class: 'salon-banner__offer', text: shop.offer_text || shop.about }),
    el('span', { class: 'salon-banner__meta', text: `${shop.city} · ${todayHoursText(shop, now)}` }),
    el('span', { class: 'salon-banner__go', text: 'Book a time' }),
  ]);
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
  const { adminSalons, setPlanPrices, markPlanPaid } = await import('../market/salon.js');
  const { parseRand } = await import('../market/money.js');
  const box = el('section', { class: 'stack', 'aria-label': 'Salon plans' });
  async function draw() {
    const [prices, salons] = await Promise.all([planPrices().catch(() => ({})), adminSalons().catch(() => [])]);
    const message = messageBox();
    const money = (id, label) => input({ id: `sp-${id}`, label, value: prices[id] == null ? '' : centsToInput(prices[id]), inputmode: 'decimal', prefix: 'R', hint: prices[id] == null ? 'Not set: salons can’t choose this plan yet.' : '' });
    const f = { basic: money('basic', 'Basic, per month'), featured: money('featured', 'Featured, per month'), premium: money('premium', 'Premium, per month') };
    const fSpots = input({ id: 'sp-fs', label: 'Featured salons per city', value: String(prices.featured_spots ?? 10), inputmode: 'numeric' });
    const pSpots = input({ id: 'sp-ps', label: 'Premium salons per city', value: String(prices.premium_spots ?? 3), inputmode: 'numeric' });
    const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save prices' });
    save.addEventListener('click', () => {
      const cents = Object.fromEntries(Object.entries(f).map(([k, x]) => [k, x.input.value.trim() === '' ? null : parseRand(x.input.value)]));
      const bad = Object.entries(f).find(([k, x]) => x.input.value.trim() !== '' && cents[k] === null);
      if (bad) { bad[1].setError('Enter an amount in rand, like 199.'); return; }
      whileBusy(save, 'Saving…', async () => {
        try { await setPlanPrices({ ...cents, featured_spots: Number(fSpots.input.value), premium_spots: Number(pSpots.input.value) }); await draw(); } catch (e) { message.show(errorText(e)); }
      });
    });
    const count = (id) => salons.filter((s) => s.plan === id && planStatus(s) !== 'paused').length;
    const rows = salons.map((s) => {
      const st = planStatus(s);
      const paid = el('button', { type: 'button', class: 'button button--quiet button--small', text: `Mark paid · ${planName(s.plan_requested ?? s.plan) || 'no plan'}` });
      paid.disabled = !(s.plan_requested ?? s.plan);
      paid.addEventListener('click', () => whileBusy(paid, '…', async () => { try { await markPlanPaid(s.id); await draw(); } catch (e) { message.show(errorText(e)); } }));
      const until = s.plan_until ? new Date(s.plan_until).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' }) : '';
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${s.name} · ${s.city}` }),
        el('span', { class: 'line__meta', text: [
          s.plan ? `${planName(s.plan)} · ${{ active: `paid until ${until}`, grace: `unpaid since ${until}`, paused: `paused since ${until}`, none: '' }[st]}` : 'No plan yet',
          s.plan_requested ? `wants ${planName(s.plan_requested)}: waiting for payment` : '',
          s.last_payment ? `last paid ${formatRand(s.last_payment.amount_cents)}${s.last_payment.method === 'test' ? ' (test)' : ''}` : '',
        ].filter(Boolean).join(' · ') }),
        paid,
      ]);
    });
    box.replaceChildren(
      el('h2', { class: 'section-title', text: 'Salon plans' }),
      el('div', { class: 'mini-stats' }, PLANS.map((p) => el('div', {}, [el('b', { text: String(count(p.id)) }), el('span', { text: p.name })]))),
      el('p', { class: 'field__hint', text: 'Salons pay monthly to advertise; Pluger takes no cut on services. New prices apply to new payments; salons already paying keep their price for 30 days. When a salon’s payment arrives, mark it paid: that adds a month.' }),
      el('div', { class: 'card-box stack' }, [f.basic.node, f.featured.node, f.premium.node, el('div', { class: 'form-row' }, [fSpots.node, pSpots.node]), save]),
      message.node,
      ...(rows.length ? rows : [el('p', { class: 'lead', text: 'No salons yet. A shop becomes a salon in Sell, Salon set-up.' })]),
    );
  }
  await draw();
  return box;
}
