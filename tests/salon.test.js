// Salons: hours and free times, booking rules, plans and prices (demo mode).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  createDemoSalon, freeTimes, startTimes, pickStylist, durationText, checkService, checkHours, planStatus, takesBookings,
  sortSalons, canClientCancel, blockedUntil, nextReminder, sast, sastMoment, bookingDays, whenText, DEFAULT_HOURS,
  pricesFor, monthEndAfter, cleanPin, directionsUrl,
} from '../src/market/salon.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v), removeItem: (k) => data.delete(k) };
}
const H = 3600000;
// Wed 9 Dec 2026, 07:00 in South Africa.
const NOW = new Date('2026-12-09T05:00:00Z');

test('South African time and booking days', () => {
  assert.equal(sast('2026-12-09T05:00:00Z').time, '07:00');
  assert.equal(sastMoment('2026-12-10', '09:00').toISOString(), '2026-12-10T07:00:00.000Z');
  const days = bookingDays(NOW);
  assert.equal(days.length, 15);
  assert.deepEqual(days.slice(0, 2).map((d) => d.label), ['Today', 'Tomorrow']);
  assert.equal(days[2].label, 'Fri 11 Dec');
  assert.equal(whenText({ starts_at: '2026-12-11T07:00:00Z', ends_at: '2026-12-11T12:00:00Z' }), 'Fri 11 Dec · 09:00–14:00');
  assert.equal(durationText(90), '1½ hours');
  assert.equal(durationText(300), '5 hours');
  assert.equal(durationText(45), '45 min');
  assert.equal(durationText(135), '2 h 15 min');
});

test('start times end by closing, and taken times are not free', () => {
  assert.deepEqual(startTimes(DEFAULT_HOURS, '2026-12-10', 300), ['08:00', '08:30', '09:00', '09:30', '10:00', '10:30', '11:00', '11:30', '12:00']);
  assert.deepEqual(startTimes(DEFAULT_HOURS, '2026-12-13', 60), [], 'Sunday closed');
  const stylists = [{ id: 'a', name: 'Nandi' }, { id: 'b', name: 'Zinhle' }];
  const at = (t, mins, stylist) => ({ status: 'booked', stylist_id: stylist, starts_at: sastMoment('2026-12-10', t).toISOString(), ends_at: new Date(sastMoment('2026-12-10', t).getTime() + mins * 60000).toISOString() });
  const bookings = [at('09:00', 120, 'a'), at('09:00', 60, 'b')];
  const times = freeTimes({ hours: DEFAULT_HOURS, day: '2026-12-10', minutes: 60, stylists, bookings, now: NOW });
  assert.equal(times.find((t) => t.slot === '09:00').isFree, false, 'both stylists busy');
  assert.equal(times.find((t) => t.slot === '10:00').isFree, true, 'Zinhle is free from 10:00');
  assert.equal(freeTimes({ hours: DEFAULT_HOURS, day: '2026-12-10', minutes: 60, stylists, bookings, wanted: 'a', now: NOW }).find((t) => t.slot === '10:00').isFree, false, 'Nandi is busy until 11:00');
  assert.equal(freeTimes({ hours: DEFAULT_HOURS, day: '2026-12-09', minutes: 60, now: NOW }).find((t) => t.slot === '07:30'), undefined);
  assert.equal(freeTimes({ hours: DEFAULT_HOURS, day: '2026-12-09', minutes: 60, now: new Date(NOW.getTime() + 60000) }).find((t) => t.slot === '08:00').isFree, false, 'within the hour');
  const blocked = [{ status: 'blocked', stylist_id: null, starts_at: sastMoment('2026-12-10', '12:00').toISOString(), ends_at: sastMoment('2026-12-10', '13:00').toISOString() }];
  assert.equal(pickStylist(stylists, blocked, null, sastMoment('2026-12-10', '12:30'), sastMoment('2026-12-10', '13:30')).ok, false, 'a whole-salon block blocks everyone');
  assert.equal(pickStylist([], [at('09:00', 60, null)], null, sastMoment('2026-12-10', '09:30'), sastMoment('2026-12-10', '10:30')).ok, false, 'no stylists: one client at a time');
});

test('checks for services and hours', () => {
  assert.equal(checkService({ name: 'Silk press', category: 'Natural hair', minutes: '120', price: 'R350' }).value.price_cents, 35000);
  const bad = checkService({ name: 'x', category: 'Cars', minutes: '7', price: 'abc' });
  assert.deepEqual(Object.keys(bad.errors).sort(), ['category', 'minutes', 'name', 'price']);
  assert.equal(checkHours({ 1: ['09:00', '08:00'] }).ok, false);
  assert.equal(checkHours({}).ok, false, 'open at least one day');
  assert.deepEqual(checkHours({ 2: ['08:00', '18:00'] }).value[2], ['08:00', '18:00']);
});

test('plans, order of salons, cancelling and missed bookings', () => {
  assert.equal(planStatus({ plan: 'basic', plan_until: new Date(NOW.getTime() + H).toISOString() }, NOW), 'active');
  assert.equal(planStatus({ plan: 'basic', plan_until: new Date(NOW.getTime() - 2 * 24 * H).toISOString() }, NOW), 'grace');
  assert.equal(planStatus({ plan: 'basic', plan_until: new Date(NOW.getTime() - 4 * 24 * H).toISOString() }, NOW), 'paused');
  assert.equal(takesBookings({ kind: 'salon', status: 'approved', plan: null }, NOW), false);
  assert.deepEqual(sortSalons([{ name: 'B', plan: 'basic' }, { name: 'P', plan: 'premium' }, { name: 'F', plan: 'featured' }]).map((s) => s.name), ['P', 'F', 'B']);
  assert.equal(canClientCancel({ status: 'booked', starts_at: new Date(NOW.getTime() + 25 * H).toISOString() }, NOW), true);
  assert.equal(canClientCancel({ status: 'booked', starts_at: new Date(NOW.getTime() + 23 * H).toISOString() }, NOW), false);
  const missed = (days) => ({ status: 'no_show', starts_at: new Date(NOW.getTime() - days * 24 * H).toISOString() });
  assert.equal(blockedUntil([missed(5)], NOW), null);
  assert.equal(blockedUntil([missed(5), missed(40), missed(50)], NOW), null, 'three missed bookings do not block');
  assert.equal(blockedUntil([missed(5), missed(40), missed(50), missed(60)], NOW).toISOString(), new Date(NOW.getTime() + 25 * 24 * H).toISOString());
  assert.equal(blockedUntil([missed(5), missed(40), missed(50), missed(95)], NOW), null, 'only the last 90 days count');
  assert.equal(blockedUntil([missed(35), missed(40), missed(50), missed(60)], NOW), null, '30 days after the last have passed');
  // The salon chooses how long the block lasts; 0 means it never blocks.
  const four = [missed(35), missed(40), missed(50), missed(60)];
  assert.equal(blockedUntil(four, NOW, 60).toISOString(), new Date(NOW.getTime() + 25 * 24 * H).toISOString());
  assert.equal(blockedUntil(four, NOW, 14), null);
  assert.equal(blockedUntil([missed(1), missed(2), missed(3), missed(4)], NOW, 0), null);
  assert.equal(blockedUntil([missed(1), missed(2), missed(3), missed(4)], NOW, 7).toISOString(), new Date(NOW.getTime() + 6 * 24 * H).toISOString());
  const tomorrow = { status: 'booked', starts_at: sastMoment('2026-12-10', '09:00').toISOString() };
  assert.equal(nextReminder([tomorrow, { ...tomorrow, starts_at: sastMoment('2026-12-12', '09:00').toISOString() }], NOW), tomorrow);
});

test('demo: plans, prices and spots', async () => {
  const store = memory();
  let now = NOW;
  const api = createDemoSalon(store, { clock: () => now });
  const owner = 'owner-1';
  // Kasi Kicks (Soweto) becomes a salon.
  const shops = JSON.parse(JSON.stringify((await import('../src/market/seed.js')).SAMPLE_SHOPS));
  shops.find((s) => s.id === 'shop-kasi').owner_id = owner;
  store.setItem('hamba.market.v1', JSON.stringify({ shops, products: [], delivery: {} }));
  // A shop that sells products can be boosted, but only to Featured or Premium.
  await assert.rejects(api.adminSetPlan('shop-kasi', 'basic'), { message: /Featured or Premium/ });
  await api.adminSetKind('shop-kasi', 'salon');
  await api.setPlanPrices({ basic: 19900, featured: 39900, premium: 79900, featured_spots: 10, premium_spots: 1 });
  await assert.rejects(api.adminSetPlan('shop-kasi', 'premium'), { message: /Premium is full in Soweto \(1 salons\)/ }, "Nandi's has the one Premium spot");
  await assert.rejects(api.payPlanTest(owner), { message: /not chosen a plan/ }, 'Pluger chooses the plan first');
  await api.adminSetPlan('shop-kasi', 'featured');
  assert.equal((await api.listSalons()).some((s) => s.id === 'shop-kasi'), false, 'not shown until paid');
  await api.payPlanTest(owner);
  let shop = (await api.listSalons()).find((s) => s.id === 'shop-kasi');
  assert.equal(shop.plan, 'featured');
  assert.equal(shop.plan_until, '2026-12-31T21:59:59.000Z');
  assert.equal(shop.plan_price_cents, 39900);
  // Price goes up: a salon already paying keeps its price for 30 days.
  await api.setPlanPrices({ basic: 19900, featured: 49900, premium: 79900, featured_spots: 10, premium_spots: 1 });
  await api.markPlanPaid('shop-kasi');
  shop = (await api.adminSalons()).find((s) => s.id === 'shop-kasi');
  assert.equal(shop.plan_price_cents, 39900);
  assert.equal(shop.plan_until, '2027-01-31T21:59:59.000Z', 'the next month added after the paid month');
  assert.deepEqual((await api.planPayments(owner, 'shop-kasi')).map((p) => p.method), ['admin', 'test']);
  now = new Date(NOW.getTime() + 40 * 24 * H);
  await api.markPlanPaid('shop-kasi');
  assert.equal((await api.adminSalons()).find((s) => s.id === 'shop-kasi').plan_price_cents, 49900, 'new price after 30 days');
  assert.deepEqual((await api.searchSalons('braids')).map((s) => s.id), ['shop-nandi']);
  assert.deepEqual((await api.searchSalons('fade')).map((s) => s.id), ['shop-kasicuts']);
});

test('demo: booking, double booking, cancelling, no-shows and blocks', async () => {
  const store = memory();
  let now = NOW;
  const api = createDemoSalon(store, { clock: () => now });
  const shops = JSON.parse(JSON.stringify((await import('../src/market/seed.js')).SAMPLE_SHOPS));
  shops.find((s) => s.id === 'shop-nandi').owner_id = 'nandi';
  store.setItem('hamba.market.v1', JSON.stringify({ shops, products: [], delivery: {} }));
  const at = (day, t) => sastMoment(day, t).toISOString();
  // Nandi's is closed Monday and Sunday; Thursday 10 Dec 08:00–18:00.
  await assert.rejects(api.book('c1', { serviceId: 'svc-silk', startsAt: at('2026-12-14', '09:00'), name: 'Thandi' }), { message: /closed then/ });
  await assert.rejects(api.book('c1', { serviceId: 'svc-silk', startsAt: at('2026-12-10', '09:15'), name: 'Thandi' }), { message: /closed then|times shown/ });
  await assert.rejects(api.book('c1', { serviceId: 'svc-silk', startsAt: at('2026-12-10', '09:00'), name: 'T' }), { message: /Enter your name/ });
  await assert.rejects(api.book('nandi', { serviceId: 'svc-silk', startsAt: at('2026-12-10', '09:00'), name: 'Nandi' }), { message: /own salon/ });
  const ids = [];
  for (const c of ['c1', 'c2', 'c3']) ids.push(await api.book(c, { serviceId: 'svc-silk', startsAt: at('2026-12-10', '09:00'), name: `Client ${c}` }));
  await assert.rejects(api.book('c4', { serviceId: 'svc-silk', startsAt: at('2026-12-10', '09:00'), name: 'Client 4' }), { message: /Someone just booked/ }, '3 stylists, 3 bookings');
  const stylists = await Promise.all(ids.map(async (id) => (await api.getBooking(id, 'nandi')).stylist_name));
  assert.deepEqual(stylists, ['Nandi', 'Palesa', 'Zinhle']);
  assert.equal((await api.freeTimes('svc-silk', '2026-12-10')).find((t) => t.slot === '09:00').isFree, false);
  // Cancel: free until 24 hours before.
  await api.cancelBooking('c3', ids[2]);
  assert.equal((await api.getBooking(ids[2], 'c3')).status, 'cancelled');
  await assert.rejects(api.cancelBooking('c2', ids[0]), { message: /Not your booking/ });
  now = new Date(sastMoment('2026-12-10', '08:30').getTime());
  await assert.rejects(api.cancelBooking('c1', ids[0]), { message: /less than 24 hours.*\+27821110005/ });
  // The salon marks arrived / didn't come from an hour before.
  await api.markBooking('nandi', ids[0], 'arrived');
  await api.markBooking('nandi', ids[1], 'no_show');
  await assert.rejects(api.markBooking('c1', ids[0], 'booked'), { message: /Not your salon/ });
  // A second and a third no-show still leave the client free to book; the fourth blocks them for 30 days.
  const late = await api.book('c2', { serviceId: 'svc-cornrows', startsAt: at('2026-12-11', '10:00'), name: 'Client c2' });
  const third = await api.book('c2', { serviceId: 'svc-cornrows', startsAt: at('2026-12-12', '09:00'), name: 'Client c2' });
  now = new Date(sastMoment('2026-12-12', '09:30').getTime());
  await api.markBooking('nandi', late, 'no_show');
  await api.markBooking('nandi', third, 'no_show');
  const fourth = await api.book('c2', { serviceId: 'svc-cornrows', startsAt: at('2026-12-12', '13:00'), name: 'Client c2' });
  now = new Date(sastMoment('2026-12-12', '13:30').getTime());
  await api.markBooking('nandi', fourth, 'no_show');
  await assert.rejects(api.book('c2', { serviceId: 'svc-cornrows', startsAt: at('2026-12-15', '10:00'), name: 'Client c2' }), { message: /missed 4 bookings.*book here again from 11 Jan/ });
  // Blocks: a whole-salon break.
  await api.blockTime('nandi', { startsAt: at('2026-12-15', '12:00'), minutes: 60 });
  assert.equal((await api.freeTimes('svc-gel', '2026-12-15')).find((t) => t.slot === '12:00').isFree, false);
  assert.equal((await api.freeTimes('svc-gel', '2026-12-15')).find((t) => t.slot === '13:00').isFree, true);
  const day = await api.salonBookings('nandi', 'shop-nandi', at('2026-12-15', '00:00'), at('2026-12-15', '23:59'));
  assert.equal(day[0].status, 'blocked');
  await assert.rejects(api.salonBookings('c1', 'shop-nandi', at('2026-12-15', '00:00'), at('2026-12-15', '23:59')), { message: /Not your salon/ });
  assert.equal((await api.myBookings('c1')).length, 1);
});

test('a salon can apply, set up and preview, but goes live only once its fee is paid', async () => {
  const store = memory();
  const { createDemoMarket } = await import('../src/market/api.js');
  const market = createDemoMarket(store);
  const salon = createDemoSalon(store);
  const shop = await market.openShop('s1', { name: 'Lerato Lashes', about: 'Lash extensions and brows in Tembisa.', city: 'Tembisa', phone: '+27821234567', kind: 'salon' });
  assert.equal(shop.kind, 'salon');
  assert.equal(shop.status, 'pending');
  await salon.saveService('s1', shop.id, null, { name: 'Classic lashes', category: 'Lashes and brows', minutes: 90, price_cents: 30000, note: '' });
  assert.equal((await salon.salonDetails(shop.id, 's1')).services.length, 1, 'set up while waiting');
  await assert.rejects(market.decideShop(shop.id, 'approved', 'admin'), { message: /must pay its advert fee/ });
  await salon.adminSetPlan(shop.id, 'basic');
  await salon.markPlanPaid(shop.id);
  await market.decideShop(shop.id, 'approved', 'admin');
  assert.equal((await market.getShop(shop.id)).status, 'approved');
  assert.ok((await salon.listSalons()).some((s) => s.id === shop.id), 'live and listed');
  const plain = await market.openShop('s2', { name: 'Plain Shop', about: 'Just products, nothing to book.', city: 'Durban', phone: '+27821234568' });
  await market.decideShop(plain.id, 'approved', 'admin');
  assert.equal((await market.getShop(plain.id)).kind ?? 'shop', 'shop', 'shops need no fee');
});

test('a salon proves its work space with a photo or a short video', async () => {
  const { checkApplicationPhotos } = await import('../src/market/validate.js');
  const photo = { type: 'image/jpeg', size: 200000, name: 'a.jpg' };
  const video = { type: 'video/mp4', size: 10 * 1024 * 1024, name: 'salon.mp4' };
  assert.equal(checkApplicationPhotos({ idPhoto: photo, selfie: photo, stockPhoto: video }, { salon: true }).ok, true, 'video allowed for salons');
  assert.equal(checkApplicationPhotos({ idPhoto: photo, selfie: photo, stockPhoto: video }).ok, false, 'shops send a photo of products');
  assert.match(checkApplicationPhotos({ idPhoto: photo, selfie: photo, stockPhoto: { ...video, size: 30 * 1024 * 1024 } }, { salon: true }).errors.stockPhoto, /under 25 MB/);
  assert.match(checkApplicationPhotos({ idPhoto: photo, selfie: photo }, { salon: true }).errors.stockPhoto, /work space, chairs and tools/);
});

test('sharing my location needs the phone’s location switched on', async () => {
  const { locateOnce, locationProblem } = await import('../src/community/locate.js');
  const geo = (ok, code) => ({ getCurrentPosition: (yes, no) => (ok ? yes({ coords: { latitude: -26.2, longitude: 27.9, accuracy: 8 } }) : no({ code })) });
  assert.equal((await locateOnce({ geo: geo(true) })).latitude, -26.2);
  await assert.rejects(locateOnce({ geo: geo(false, 2) }), { code: 'location_off', message: /location is switched off/ });
  await assert.rejects(locateOnce({ geo: geo(false, 1) }), { message: /blocked for Pluger/ });
  await assert.rejects(locateOnce({ geo: null }), { message: /can’t share location/ });
  assert.match(locationProblem(3), /Can’t find your location yet/);
});

test('services: price labels, options, add-ons and checks', async () => {
  const m = await import('../src/market/salon.js');
  const braids = { name: 'Knotless braids', minutes: 240, price_cents: 55000, price_type: 'from',
    options: [{ name: 'Short', minutes: 240, price_cents: 55000 }, { name: 'Long', minutes: 360, price_cents: 80000 }],
    addons: [{ name: 'Hair included', minutes: 0, price_cents: 15000 }, { name: 'Wash', minutes: 30, price_cents: 8000 }] };
  assert.equal(m.priceLabel(braids), 'From R550');
  assert.equal(m.timeLabel(braids), '4–6 hours');
  assert.equal(m.priceLabel({ price_type: 'fixed', price_cents: 35000, options: [] }), 'R350');
  assert.equal(m.priceLabel({ price_type: 'free', price_cents: 0, options: [] }), 'Free');
  assert.deepEqual(m.quoteService(braids, 'Long', ['Wash', 'Hair included'], 15000), { minutes: 390, price_cents: 118000, option_name: 'Long', addon_names: ['Wash', 'Hair included'], fee_cents: 15000 });
  assert.throws(() => m.quoteService(braids, null, []), { message: /Choose one of the options/ });
  assert.throws(() => m.quoteService(braids, 'Short', ['Massage']), { message: /add-on is not offered/ });
  const ok = m.checkService({ name: 'Knotless braids', category: 'Braids', priceType: 'from', afterMinutes: 15, description: 'Wash and braid.',
    options: [{ name: 'Short', minutes: 240, price: '550' }, { name: 'Long', minutes: 360, price: 'R800' }, { name: '', minutes: 60, price: '' }],
    addons: [{ name: 'Hair included', minutes: 0, price: '150' }], stylistIds: ['a'] });
  assert.equal(ok.ok, true);
  assert.equal(ok.value.minutes, 240, 'the smallest option');
  assert.equal(ok.value.price_cents, 55000);
  assert.equal(ok.value.options.length, 2, 'empty rows are dropped');
  assert.match(m.checkService({ name: 'X1', category: 'Braids', options: [{ name: 'A', minutes: 60, price: '1' }, { name: 'a', minutes: 60, price: '2' }] }).errors.options, /twice/);
  assert.equal(m.checkService({ name: 'Patch test', category: 'Lashes and brows', minutes: '15', priceType: 'free' }).value.price_cents, 0);
  assert.ok(m.checkService({ name: 'Silk press', category: 'Natural hair', minutes: '120', price: '' }).errors.price);
});

test('salon details: where clients are seen, private sessions, paying', async () => {
  const { checkSalonDetails } = await import('../src/market/salon.js');
  const base = { area: 'Orlando West', street: '1123 Vilakazi Street', serve_salon: true, private_on: false, pay_methods: ['cash'], extras: ['parking', 'x'], lat: -26.23837, lng: 27.90826 };
  const ok = checkSalonDetails(base);
  assert.equal(ok.ok, true);
  assert.deepEqual(ok.value.extras, ['parking']);
  assert.deepEqual(ok.address, { street: '1123 Vilakazi Street', landmark: '', lat: -26.23837, lng: 27.90826 });
  assert.match(checkSalonDetails({ ...base, serve_salon: false }).errors.ways, /at least one/);
  assert.ok(checkSalonDetails({ ...base, street: '' }).errors.street);
  assert.ok(checkSalonDetails({ ...base, pay_methods: [] }).errors.pay_methods);
  const priv = checkSalonDetails({ ...base, serve_salon: false, street: '', area: '', private_on: true, private_where: 'client', private_areas: 'Soweto, Lenasia', private_fee: 'R150', private_notice_days: 2 });
  assert.equal(priv.ok, true, 'a private-only stylist needs no salon address');
  assert.equal(priv.value.private_fee_cents, 15000);
  assert.ok(checkSalonDetails({ ...base, private_on: true, private_areas: '' }).errors.private_areas);
});

test('demo: options, buffer after, who does it, and private session requests', async () => {
  const store = memory();
  let now = NOW;
  const api = createDemoSalon(store, { clock: () => now });
  const shops = JSON.parse(JSON.stringify((await import('../src/market/seed.js')).SAMPLE_SHOPS));
  shops.find((s) => s.id === 'shop-nandi').owner_id = 'nandi';
  store.setItem('hamba.market.v1', JSON.stringify({ shops, products: [], delivery: {} }));
  const at = (day, t) => sastMoment(day, t).toISOString();
  await assert.rejects(api.book('c1', { serviceId: 'svc-knotless', startsAt: at('2026-12-11', '09:00'), name: 'Thandi' }), { message: /Choose one of the options/ });
  assert.equal(await api.getAddress('shop-nandi', 'c1'), null, 'the street address is private before booking');
  const id1 = await api.book('c1', { serviceId: 'svc-knotless', startsAt: at('2026-12-11', '09:00'), name: 'Thandi', option: 'Long (waist)', addons: ['Wash and blow-dry'] });
  const b1 = await api.getBooking(id1, 'c1');
  assert.equal(b1.minutes, 390);
  assert.equal(b1.price_cents, 88000);
  assert.equal(b1.option_name, 'Long (waist)');
  assert.equal(sast(b1.busy_until).time, '15:45', '15 minutes of clean-up after');
  assert.equal(b1.address.street, '1123 Vilakazi Street', 'booked clients see the address');
  await api.book('c2', { serviceId: 'svc-knotless', startsAt: at('2026-12-11', '09:00'), name: 'Client 2', option: 'Short (shoulder)' });
  await assert.rejects(api.book('c3', { serviceId: 'svc-knotless', startsAt: at('2026-12-11', '09:00'), name: 'Client 3', option: 'Short (shoulder)' }), { message: /Someone just booked/ }, 'only Nandi and Zinhle do braids');
  assert.equal((await api.freeTimes('svc-gel', '2026-12-11')).find((t) => t.slot === '09:00').isFree, true, 'Palesa is still free for nails');
  // Private session: needs notice and an address, and waits for the salon's answer.
  await assert.rejects(api.book('c3', { serviceId: 'svc-silk', startsAt: at('2026-12-10', '10:00'), name: 'Client 3', isPrivate: true, place: '12 Main Rd, Lenasia' }), { message: /2 days' notice/ });
  await assert.rejects(api.book('c3', { serviceId: 'svc-silk', startsAt: at('2026-12-12', '10:00'), name: 'Client 3', isPrivate: true }), { message: /address for your private session/ });
  const id2 = await api.book('c3', { serviceId: 'svc-silk', startsAt: at('2026-12-12', '10:00'), name: 'Client 3', isPrivate: true, place: '12 Main Rd, Lenasia' });
  let b2 = await api.getBooking(id2, 'nandi');
  assert.equal(b2.status, 'requested');
  assert.equal(b2.price_cents, 50000, 'R350 plus the R150 private fee');
  await assert.rejects(api.answerRequest('c3', id2, true), { message: /Not your salon/ });
  await api.answerRequest('nandi', id2, true);
  b2 = await api.getBooking(id2, 'c3');
  assert.equal(b2.status, 'booked');
  const id3 = await api.book('c3', { serviceId: 'svc-silk', startsAt: at('2026-12-15', '10:00'), name: 'Client 3', isPrivate: true, place: '12 Main Rd, Lenasia' });
  await api.answerRequest('nandi', id3, false);
  assert.equal((await api.getBooking(id3, 'c3')).status, 'declined');
});

test('a salon owner gets the salon menu, a shop owner the shop menu', async () => {
  const { menuLinks } = await import('../src/shell.js');
  const links = menuLinks({ role: 'seller', shop_kind: 'salon', shop_id: 's1' }, false);
  const salon = links.map((l) => l.text);
  assert.deepEqual(links.filter((l) => l.group === 'salon').map((l) => l.text), ['Bookings', 'Services and prices', 'Stylists', 'Salon details', 'Opening hours', 'Advert plan', 'Salon page look', 'Reviews']);
  assert.deepEqual(links.filter((l) => l.group === 'products').map((l) => l.text), ['Products I sell', 'Orders to send', 'Wallet']);
  assert.equal(links.find((l) => l.text === 'My salon').href, '#/sell', 'My salon opens the salon home');
  assert.equal(links.find((l) => l.text === 'Bookings').href, '#/sell/bookings');
  assert.equal(salon.includes('My shop'), false);
  const shop = menuLinks({ role: 'seller', shop_kind: 'shop' }, false).map((l) => l.text);
  assert.deepEqual(shop.slice(0, 3), ['Profile', 'My shop', 'Wallet']);
});

test('shops can be boosted: Featured or Premium only, once approved, and show apart from salons', async () => {
  const { isBoosted, plansFor, BOOSTS } = await import('../src/market/salon.js');
  assert.deepEqual(BOOSTS.map((b) => b.id), ['featured', 'premium']);
  assert.deepEqual(plansFor({ kind: 'shop' }).map((p) => p.id), ['featured', 'premium']);
  assert.deepEqual(plansFor({ kind: 'salon' }).map((p) => p.id), ['basic', 'featured', 'premium']);
  const soon = new Date(Date.now() + 5 * 86400000).toISOString();
  const past = new Date(Date.now() - 10 * 86400000).toISOString();
  assert.equal(isBoosted({ kind: 'shop', status: 'approved', plan: 'featured', plan_until: soon }), true);
  assert.equal(isBoosted({ kind: 'shop', status: 'approved', plan: 'featured', plan_until: past }), false);
  assert.equal(isBoosted({ kind: 'shop', status: 'pending', plan: 'featured', plan_until: soon }), false);
  assert.equal(isBoosted({ kind: 'salon', status: 'approved', plan: 'featured', plan_until: soon }), false);
  assert.equal(isBoosted({ kind: 'shop', status: 'approved', plan: 'basic', plan_until: soon }), false);
});

test('a salon chooses its own plan; a shop its boost; spots and prices still apply', async () => {
  const store = memory();
  const api = createDemoSalon(store, { clock: () => NOW });
  const shops = JSON.parse(JSON.stringify((await import('../src/market/seed.js')).SAMPLE_SHOPS));
  const kasi = shops.find((s) => s.id === 'shop-kasi');
  kasi.owner_id = 'owner-1';
  store.setItem('hamba.market.v1', JSON.stringify({ shops, products: [], delivery: {} }));
  await assert.rejects(api.choosePlan('nobody', 'basic'), { message: /Open a shop first/ });
  await api.setPlanPrices({ basic: 19900, featured: 39900, premium: 79900, featured_spots: 10, premium_spots: 1 });
  // Shops have their own boost prices, apart from the salon plan prices.
  await api.setBoostPrices({ featured: null, premium: 25000 });
  assert.deepEqual(pricesFor(await api.planPrices(), { kind: 'shop' }), { featured: null, premium: 25000 });
  assert.deepEqual(pricesFor(await api.planPrices(), { kind: 'salon' }), { basic: 19900, featured: 39900, premium: 79900 });

  // As a shop that sells products: Featured or Premium only.
  await assert.rejects(api.choosePlan('owner-1', 'basic'), { message: /Featured or Premium/ });
  await assert.rejects(api.choosePlan('owner-1', 'featured'), { message: /hasn't set a price/ });
  await api.choosePlan('owner-1', 'premium');
  assert.equal((await api.adminSalons()).find((s) => s.id === 'shop-kasi').plan_requested, 'premium');
  assert.equal((await api.listBoosted()).length, 0, 'a choice shows nothing until it is paid');
  await api.markPlanPaid('shop-kasi');
  assert.deepEqual((await api.listBoosted()).map((s) => s.id), ['shop-kasi']);
  assert.equal((await api.listBoosted())[0].plan_price_cents, 25000, 'paid at the boost price, not the salon Premium price');
  await api.choosePlan('owner-1', 'premium');
  assert.equal((await api.adminSalons()).find((s) => s.id === 'shop-kasi').plan_requested, null, 'choosing the running plan asks for nothing new');

  // As a salon: all three plans, with the per-city spots (Nandi's already holds the one Premium salon spot).
  await api.adminSetKind('shop-kasi', 'salon');
  await assert.rejects(api.choosePlan('owner-1', 'gold'), { message: /Basic, Featured or Premium/ });
  await api.setPlanPrices({ basic: 19900, featured: 39900, premium: 79900, featured_spots: 10, premium_spots: 1 });
  const before = (await api.adminSalons()).find((s) => s.id === 'shop-kasi');
  if (before.plan !== 'premium') await assert.rejects(api.choosePlan('owner-1', 'premium'), { message: /Premium is full in Soweto/ });
  await api.choosePlan('owner-1', 'basic');
  assert.equal((await api.adminSalons()).find((s) => s.id === 'shop-kasi').plan_requested, 'basic');
});

test('plans run to the end of the month and renew at month end', () => {
  const end = (text) => monthEndAfter(Date.parse(text)).toISOString();
  // Paid on 5 December (any time): runs to 31 December, 23:59:59 South African time.
  assert.equal(end('2026-12-05T02:22:00+02:00'), '2026-12-31T21:59:59.000Z');
  assert.equal(end('2026-12-01T00:00:00+02:00'), '2026-12-31T21:59:59.000Z');
  assert.equal(end('2026-12-31T23:00:00+02:00'), '2026-12-31T21:59:59.000Z');
  // Already paid to 31 December: paying again covers January; then February (28 days in 2027).
  assert.equal(end('2026-12-31T21:59:59.000Z'), '2027-01-31T21:59:59.000Z');
  assert.equal(end('2027-01-31T21:59:59.000Z'), '2027-02-28T21:59:59.000Z');
  // 00:30 on 1 January in South Africa is still December in UTC: it belongs to January.
  assert.equal(end('2027-01-01T00:30:00+02:00'), '2027-01-31T21:59:59.000Z');
});

test('a salon must mark its spot on the map, and Directions goes there', async () => {
  const { checkSalonDetails } = await import('../src/market/salon.js');
  const good = { area: 'Orlando West', street: '1123 Vilakazi Street', serve_salon: true, pay_methods: ['cash'], lat: -26.238374, lng: 27.908263 };
  const ok = checkSalonDetails(good);
  assert.deepEqual(ok.errors, {});
  assert.deepEqual([ok.address.lat, ok.address.lng], [-26.23837, 27.90826]);
  assert.match(checkSalonDetails({ ...good, lat: null, lng: null }).errors.pin, /on the map/);
  assert.match(checkSalonDetails({ ...good, lat: 51.5, lng: -0.12 }).errors.pin, /on the map/, 'London is not in South Africa');
  // Private sessions at the client's place only: no pin needed.
  assert.equal(checkSalonDetails({ ...good, serve_salon: false, private_on: true, private_where: 'client', private_areas: 'Soweto', lat: null, lng: null }).errors.pin, undefined);
  assert.equal(cleanPin('', ''), null);
  assert.equal(cleanPin(-26.2, 'x'), null);
  const shop = { name: 'Nandi’s', area: 'Orlando West', city: 'Soweto' };
  assert.equal(directionsUrl({ address: ok.address, shop }), 'https://www.google.com/maps/dir/?api=1&destination=-26.23837,27.90826');
  assert.match(directionsUrl({ address: { street: '1123 Vilakazi Street' }, shop }), /maps\/search\/\?api=1&query=1123%20Vilakazi%20Street%2C%20Orlando%20West%2C%20Soweto$/);
  const { project, unproject } = await import('../src/community/runmap.js');
  const p = project(-26.23837, 27.90826, 17);
  const back = unproject(p.x, p.y, 17);
  assert.ok(Math.abs(back.lat + 26.23837) < 1e-6 && Math.abs(back.lng - 27.90826) < 1e-6);
});
