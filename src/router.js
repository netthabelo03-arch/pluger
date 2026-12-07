// Turns the part of the address after "#" into a screen to show, and decides
// which screens need a signed-in person.
//
// Anyone can browse, search, open products and fill a bag. Checkout, selling,
// admin and the profile need an account: a signed-out person is sent to log
// in and brought back afterwards.
//
// Addresses:
//   #/                     Home
//   #/search               search all products
//   #/search/<category>    one category, e.g. #/search/sneakers
//   #/product/<id>         one product
//   #/bag                  the bag
//   #/checkout             delivery details (payment arrives in Sprint 2)
//   #/sell                 your shop: apply, wait for approval, or your products
//   #/sell/shop            edit your shop's details
//   #/sell/new             add a product
//   #/sell/edit/<id>       edit a product
//   #/admin                check, approve and suspend shops (admins only)
//   #/admin/products       review new and changed products (admins only)
//   #/admin/designs        review Studio designs; mark winners as made (admins only)
//   #/admin/reports        order disputes, and reported designs, crews and routes (admins only)
//   #/admin/money          payouts to send and refunds (admins only)
//   #/admin/finance        money received, money used and profit (admins only)
//   #/admin/launch         to-dos, go live, usage and the launch checklist (admins only)
//   #/admin/people         invite sellers; a person's information when they ask (admins only)
//   #/orders               my orders
//   #/orders/<id>          one order
//   #/sell/orders          orders my shop must send
//   #/sell/wallet          my shop's earnings, bank account and payouts
//   #/studio               Studio: vote on member designs
//   #/studio/new           submit a design
//   #/run                  Run safe: share my run, crews, routes
//   #/run/live             sharing my run (location and SOS)
//   #/run/crew             start a crew
//   #/run/route            add a route
//   #/run/activity         my past runs, this week, personal bests
//   #/run/record           record a run with GPS
//   #/run/activity/<id>    one past run: route, pace, splits
//   #/live/<code>          a buddy's view of a shared run (no account needed)
//   #/circle/<code>        accept an invite into someone's safety circle
//   #/invite/<code>        a trusted seller's personal invite link
//   #/shop/<id>            a shop's page: about, rating, reviews and products
//   #/saved                products I saved and shops I follow
//   #/book/<shop>/<service> book a salon service (choose stylist, day, time)
//   #/booking/<id>         one salon booking
//   #/salons               the Salons tab: only salons, with their own search
//   #/bookings             my salon bookings
//   #/sell/service/new|<id> add or change a salon service; #/sell/details salon details
//   #/sell/advert          make an advert picture to post on social media
//   #/sell/special         this week's special: percent off, poster (shops and salons)
//   #/sell/bookings        my salon's bookings; #/sell/salon services, stylists, hours; #/sell/plan advert plan
//   #/signup #/signin #/forgot #/new-password #/profile #/terms #/seller-terms
//   #/returns #/privacy #/admin/launch

import { isCategory } from './market/catalog.js';

const HOME = { screen: 'home' };

const SINGLE_SCREENS = ['signup', 'signin', 'forgot', 'new-password', 'profile', 'terms', 'seller-terms', 'returns', 'privacy', 'search', 'bag', 'checkout', 'sell', 'admin', 'studio', 'run', 'orders', 'saved', 'bookings', 'salons'];
const ID = /^[\w-]{1,64}$/;

/** Screens that only a signed-in person may open. */
export const PROTECTED_SCREENS = ['profile', 'new-password', 'checkout', 'sell', 'sell-shop', 'sell-new', 'sell-edit', 'admin', 'admin-products', 'admin-designs', 'admin-reports', 'admin-money', 'admin-finance', 'admin-launch', 'admin-people', 'orders', 'order', 'sell-orders', 'sell-wallet', 'studio-new', 'run-live', 'run-crew', 'run-route', 'run-contacts', 'run-activity', 'run-record', 'run-activity-one', 'circle', 'invite', 'saved', 'bookings', 'booking', 'sell-bookings', 'sell-salon', 'sell-plan', 'sell-details', 'sell-service', 'sell-products', 'sell-special', 'sell-advert', 'run-shoes', 'run-shoe', 'run-board'];

/** Screens that make no sense once signed in. */
export const GUEST_SCREENS = ['signup', 'signin', 'forgot'];

/** @returns {{ screen: string, id?: string, category?: string }} */
export function parseRoute(hash) {
  // Anything after '?' is dropped (payment pages add ?reference=… when they send people back).
  const parts = String(hash ?? '').replace(/^#/, '').split('?')[0].split('/').filter(Boolean);
  const [first, second, third] = parts;
  if (parts.length === 1 && SINGLE_SCREENS.includes(first)) return { screen: first };
  if (parts.length === 2 && first === 'search' && isCategory(second)) return { screen: 'search', category: second };
  if (parts.length === 2 && first === 'product' && ID.test(second)) return { screen: 'product', id: second };
  if (parts.length === 2 && first === 'shop' && ID.test(second)) return { screen: 'shop', id: second };
  if (parts.length === 2 && first === 'sell' && second === 'shop') return { screen: 'sell-shop' };
  if (parts.length === 2 && first === 'sell' && ['orders', 'wallet', 'bookings', 'salon', 'plan', 'details', 'products', 'special', 'advert'].includes(second)) return { screen: `sell-${second}` };
  if (parts.length === 3 && first === 'sell' && second === 'service' && (third === 'new' || ID.test(third))) return { screen: 'sell-service', id: third === 'new' ? null : third };
  if (parts.length === 3 && first === 'book' && ID.test(second) && ID.test(third)) return { screen: 'book', shop: second, id: third };
  if (parts.length === 2 && first === 'booking' && ID.test(second)) return { screen: 'booking', id: second };
  if (parts.length === 2 && first === 'orders' && ID.test(second)) return { screen: 'order', id: second };
  if (parts.length === 2 && first === 'admin' && ['products', 'designs', 'reports', 'money', 'finance', 'launch', 'people'].includes(second)) return { screen: `admin-${second}` };
  if (parts.length === 2 && first === 'studio' && second === 'new') return { screen: 'studio-new' };
  if (parts.length === 2 && first === 'run' && ['live', 'crew', 'route', 'contacts', 'activity', 'record', 'shoes', 'board'].includes(second)) return { screen: `run-${second}` };
  if ((parts.length === 3 || parts.length === 4) && first === 'run' && second === 'shoe' && ID.test(third) && (parts.length === 3 || /^[0-9a-f]{8,32}$/.test(parts[3]))) return { screen: 'run-shoe', id: third, ...(parts[3] ? { code: parts[3] } : {}) };
  if (parts.length === 3 && first === 'run' && second === 'activity' && ID.test(third)) return { screen: 'run-activity-one', id: third };
  if (parts.length === 2 && first === 'live' && ID.test(second)) return { screen: 'live', id: second };
  if (parts.length === 2 && first === 'circle' && ID.test(second)) return { screen: 'circle', id: second };
  if (parts.length === 2 && first === 'invite' && ID.test(second)) return { screen: 'invite', id: second };
  if (parts.length === 2 && first === 'sell' && second === 'new') return { screen: 'sell-new' };
  if (parts.length === 3 && first === 'sell' && second === 'edit' && ID.test(third)) return { screen: 'sell-edit', id: third };
  // Anything unknown falls back to Home instead of a blank page.
  return HOME;
}

/**
 * A signed-out person asking for a protected screen is sent to log in;
 * a signed-in person asking for a log-in screen goes Home.
 */
export function resolveRoute(route, signedIn) {
  if (!signedIn && PROTECTED_SCREENS.includes(route.screen)) return { screen: 'signin' };
  if (signedIn && GUEST_SCREENS.includes(route.screen)) return HOME;
  return route;
}

/** @returns {string} the address hash for a route */
export function hashFor(route) {
  switch (route.screen) {
    case 'home': return '#/';
    case 'search': return route.category ? `#/search/${route.category}` : '#/search';
    case 'product': return `#/product/${route.id}`;
    case 'shop': return `#/shop/${route.id}`;
    case 'sell-shop': return '#/sell/shop';
    case 'admin-products': return '#/admin/products';
    case 'admin-designs': return '#/admin/designs';
    case 'admin-reports': return '#/admin/reports';
    case 'admin-money': return '#/admin/money';
    case 'admin-finance': return '#/admin/finance';
    case 'admin-launch': return '#/admin/launch';
    case 'admin-people': return '#/admin/people';
    case 'order': return `#/orders/${route.id}`;
    case 'sell-orders': return '#/sell/orders';
    case 'sell-wallet': return '#/sell/wallet';
    case 'sell-bookings': return '#/sell/bookings';
    case 'sell-salon': return '#/sell/salon';
    case 'sell-plan': return '#/sell/plan';
    case 'sell-details': return '#/sell/details';
    case 'sell-products': return '#/sell/products';
    case 'sell-service': return `#/sell/service/${route.id ?? 'new'}`;
    case 'book': return `#/book/${route.shop}/${route.id}`;
    case 'booking': return `#/booking/${route.id}`;
    case 'studio-new': return '#/studio/new';
    case 'run-live': return '#/run/live';
    case 'run-crew': return '#/run/crew';
    case 'run-board': return '#/run/board';
    case 'run-route': return '#/run/route';
    case 'run-contacts': return '#/run/contacts';
    case 'run-activity': return '#/run/activity';
    case 'run-record': return '#/run/record';
    case 'run-shoes': return '#/run/shoes';
    case 'run-shoe': return `#/run/shoe/${route.id}${route.code ? `/${route.code}` : ''}`;
    case 'sell-special': return '#/sell/special';
    case 'sell-advert': return '#/sell/advert';
    case 'run-activity-one': return `#/run/activity/${route.id}`;
    case 'live': return `#/live/${route.id}`;
    case 'circle': return `#/circle/${route.id}`;
    case 'invite': return `#/invite/${route.id}`;
    case 'sell-new': return '#/sell/new';
    case 'sell-edit': return `#/sell/edit/${route.id}`;
    default: return `#/${route.screen}`;
  }
}
