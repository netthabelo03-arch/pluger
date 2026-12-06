// The Salons tab: only salons. Search, salon specials, your next booking, and the salons to book.

import { specialsRow } from './special.js';
import { greetingLine } from './greet.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar, demoStrip } from '../shell.js';
import { el, icon } from '../dom.js';
import { listSalons, listBoosted, searchSalons, myBookings, sast, todayHoursText } from '../market/salon.js';
import { premiumBanner } from './salon.js';
import { friendlyAuthError } from '../auth/errors.js';
import { isDemo } from '../auth/api.js';
import { quickly } from '../quick.js';

const SEARCH_ICON = '<circle cx="11" cy="11" r="7"></circle><path d="M20 20l-4-4"></path>';
const initials = (name) => String(name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';

/** "Tue 8 Dec", in South African time. */
export const dayText = (when) => new Date(when).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Johannesburg' });

/** The booking that comes up next (booked or asked for, not yet over), or null. */
export function nextBooking(bookings, now = Date.now()) {
  return [...(bookings ?? [])]
    .filter((b) => ['booked', 'requested'].includes(b.status) && new Date(b.ends_at).getTime() > now)
    .sort((a, b) => String(a.starts_at).localeCompare(String(b.starts_at)))[0] ?? null;
}

/** One salon in the list: logo, name, where and when it is open, and Book. */
export function salonLine(shop) {
  const featured = ['featured', 'premium'].includes(shop.plan);
  const hours = todayHoursText(shop);
  return el('a', { href: `#/shop/${shop.id}`, class: 'salon-line' }, [
    el('span', { class: 'salon-card__logo', 'aria-hidden': 'true', text: initials(shop.name) }),
    el('span', { class: 'salon-line__text' }, [
      el('span', { class: 'salon-line__name' }, [el('b', { text: shop.name }), ...(featured ? [el('span', { class: 'salon-card__badge', text: 'Featured' })] : [])]),
      el('span', { class: 'line__meta', text: shop.city }),
      el('span', { class: /^closed/i.test(hours) ? 'line__meta' : 'salon-line__hours', text: hours }),
    ]),
    el('span', { class: 'salon-line__go', text: 'Book' }),
  ]);
}

export async function renderSalons({ session }) {
  // The page shows at once with the salons seen last time; each part fills in when its answer arrives.
  const { profile } = await loadViewer(session);
  const slot = () => el('div', { class: 'slot' });
  const specialsSlot = slot();
  const nextSlot = slot();
  const advertSlot = slot();
  let salons = null; // null until the first answer (kept or fresh)

  const box = el('input', { type: 'search', id: 'salon-q', class: 'search__input', placeholder: 'Search salons or a style', 'aria-label': 'Search salons', autocomplete: 'off', enterkeyhint: 'search' });
  const form = el('form', { class: 'search', role: 'search' }, [icon(SEARCH_ICON, 18), box]);
  const status = el('p', { class: 'result-count', role: 'status' });
  status.hidden = true;
  const list = el('div', { class: 'salon-list' });
  const empty = (text) => el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text })]);
  const draw = (items, none) => list.replaceChildren(...(items.length ? items.map(salonLine) : [empty(none)]));
  const NONE = 'No salons are on Pluger yet. Own a salon? Open it from the Sell tab.';
  const drawAll = () => (salons === null ? list.replaceChildren(el('p', { class: 'lead', role: 'status', text: 'Loading salons…' })) : draw(salons, NONE));
  drawAll();
  quickly(isDemo() ? 'demo.salons.list' : 'salons.list', () => listSalons(), (items) => {
    salons = items ?? [];
    // Leave a search the person is in the middle of alone.
    if (box.value.trim().length < 2) drawAll();
  });
  specialsRow({ salons: true }).then((nodes) => specialsSlot.replaceChildren(...nodes)).catch(() => {});
  listBoosted().then((all) => advertSlot.replaceChildren(...[premiumBanner(all.filter((s) => s.kind === 'salon'))].filter(Boolean))).catch(() => {});
  if (session) myBookings(session.user.id).then((bookings) => {
    const next = nextBooking(bookings);
    nextSlot.replaceChildren(...(next ? [el('a', { href: `#/booking/${next.id}`, class: 'reminder next-booking' }, [
      el('span', { class: 'next-booking__tag', text: 'Your next booking' }),
      el('b', { text: `${dayText(next.starts_at)} at ${sast(next.starts_at).time} · ${next.service_name}` }),
      el('span', { text: next.shop?.name ?? 'The salon' }),
    ])] : []));
  }).catch(() => {});

  let latest = 0;
  async function run() {
    const words = box.value.trim();
    const mine = ++latest;
    if (words.length < 2) { status.hidden = true; return drawAll(); }
    status.hidden = false;
    status.textContent = 'Searching…';
    try {
      const found = await searchSalons(words);
      if (mine !== latest) return;
      status.textContent = `${found.length} salon${found.length === 1 ? '' : 's'}`;
      draw(found, `No salon matches “${words}”. Try a style, like braids or fade.`);
    } catch (error) {
      if (mine !== latest) return;
      status.textContent = friendlyAuthError(error);
    }
  }
  let timer = null;
  box.addEventListener('input', () => { clearTimeout(timer); timer = setTimeout(run, 300); });
  form.addEventListener('submit', (event) => { event.preventDefault(); box.blur(); run(); });

  const helloBox = greetingLine(session, profile);
  return [
    topBar({ profile, session }),
    ...demoStrip(),
    helloBox,
    form,
    specialsSlot,
    nextSlot,
    advertSlot,
    el('div', { class: 'section-head' }, [el('h1', { class: 'section-title', text: 'Book a salon' }), ...(session ? [el('a', { href: '#/bookings', class: 'see-all', text: 'My bookings' })] : [])]),
    status,
    list,
    tabBar('salons'),
  ];
}
