// Sample shops and products for demo mode, so browsing, the bag and checkout
// can be tried before real sellers join. Pictures are simple drawings in the
// style of the Pluger screens. Clearly marked as sample data on screen.

function svg(body) {
  return `data:image/svg+xml;utf8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 200"><rect width="200" height="200" fill="#d4d4d1"/><rect y="120" width="200" height="80" fill="#c2c2be"/>${body}</svg>`)}`;
}

const SHOE = (fill, stripe) => svg(`<ellipse cx="104" cy="160" rx="66" ry="7" fill="#9b9b97"/><polygon points="38,133 46,96 73,91 93,73 116,80 144,109 169,122 167,142 38,142" fill="${fill}" stroke="#0d0d0d" stroke-width="3"/><rect x="36" y="142" width="135" height="13" fill="#f2f2f2" stroke="#0d0d0d" stroke-width="3"/><rect x="36" y="148" width="135" height="3" fill="${stripe}"/>`);
const TEE = (fill, stripe) => svg(`<ellipse cx="100" cy="160" rx="56" ry="6" fill="#9b9b97"/><polygon points="73,44 89,40 100,49 111,40 127,44 156,64 142,82 131,76 131,153 69,153 69,76 58,82 44,64" fill="${fill}" stroke="#0d0d0d" stroke-width="3"/><rect x="69" y="142" width="62" height="5" fill="${stripe}"/>`);
const JAR = (fill, lid) => svg(`<ellipse cx="100" cy="160" rx="44" ry="6" fill="#9b9b97"/><rect x="66" y="78" width="68" height="78" rx="12" fill="${fill}" stroke="#0d0d0d" stroke-width="3"/><rect x="72" y="60" width="56" height="22" rx="5" fill="${lid}" stroke="#0d0d0d" stroke-width="3"/><rect x="78" y="104" width="44" height="22" rx="3" fill="#f2f2f2"/>`);
const CAP = (fill, peak) => svg(`<ellipse cx="100" cy="150" rx="60" ry="6" fill="#9b9b97"/><path d="M48 128 Q52 70 100 68 Q148 70 150 128 Z" fill="${fill}" stroke="#0d0d0d" stroke-width="3"/><path d="M120 126 Q168 124 178 138 L118 140 Z" fill="${peak}" stroke="#0d0d0d" stroke-width="3"/>`);
const BASKET = (fill, band) => svg(`<ellipse cx="100" cy="160" rx="62" ry="7" fill="#9b9b97"/><path d="M44 84 L156 84 L142 156 L58 156 Z" fill="${fill}" stroke="#0d0d0d" stroke-width="3"/><rect x="50" y="106" width="100" height="10" fill="${band}"/><rect x="54" y="128" width="92" height="8" fill="#0d0d0d"/>`);

export const SAMPLE_SHOPS = [
  { id: 'shop-kasi', owner_id: 'sample', name: 'Kasi Kicks', about: 'Hand-finished sneakers and slides, made in Soweto.', city: 'Soweto', phone: '+27821110001', status: 'approved', created_at: '2026-11-01T08:00:00Z' },
  { id: 'shop-runjozi', owner_id: 'sample', name: 'Run Jozi', about: 'Running kit for Joburg streets: quick-dry tees, caps and reflective gear.', city: 'Johannesburg', phone: '+27821110002', status: 'approved', created_at: '2026-11-02T08:00:00Z' },
  { id: 'shop-glow', owner_id: 'sample', name: 'Glow Durban', about: 'Small-batch shea butter, body oils and lip balm from Durban.', city: 'Durban', phone: '+27821110003', status: 'approved', created_at: '2026-11-03T08:00:00Z' },
  { id: 'shop-weave', owner_id: 'sample', name: 'Ilala Weave', about: 'Woven ilala palm baskets and homeware from KwaZulu-Natal.', city: 'Eshowe', phone: '+27821110004', status: 'approved', created_at: '2026-11-04T08:00:00Z' },
  // Salons: services to book (free) and pay at the salon; they pay Pluger monthly to advertise.
  { id: 'shop-nandi', owner_id: 'sample', name: "Nandi's Hair Lounge", about: 'Braids, silk presses, nails and lashes in Orlando West. Book online and pay at the salon.', city: 'Soweto', phone: '+27821110005', status: 'approved', created_at: '2026-11-05T08:00:00Z',
    kind: 'salon', hours: { 0: null, 1: null, 2: ['08:00', '18:00'], 3: ['08:00', '18:00'], 4: ['08:00', '18:00'], 5: ['08:00', '18:00'], 6: ['08:00', '15:00'] },
    area: 'Orlando West', whatsapp: '+27821110005', serve_salon: true, private_on: true, private_where: 'client', private_areas: 'Soweto, Lenasia, Joburg South', private_fee_cents: 15000, private_notice_days: 2, pay_methods: ['cash', 'card'], extras: ['parking', 'kids'],
    plan: 'premium', plan_until: '2099-12-31T22:00:00Z', plan_price_cents: 79900, offer_text: '20% off knotless braids on weekdays this week', offer_at: '2026-12-01T08:00:00Z' },
  { id: 'shop-kasicuts', owner_id: 'sample', name: 'Kasi Cuts Barbershop', about: 'Fades, chiskop and beard trims in Soweto. Walk in or book a time.', city: 'Soweto', phone: '+27821110006', status: 'approved', created_at: '2026-11-06T08:00:00Z',
    kind: 'salon', hours: null, plan: 'featured', plan_until: '2099-12-31T22:00:00Z', plan_price_cents: 39900, offer_text: '', offer_at: null },
];

const P = (id, shop_id, title, [category, subcategory, audience], rands, stock, photo, day, description, options = null) => ({
  id, shop_id, title, category, subcategory, audience, status: 'approved', price_cents: rands * 100, stock, photos: Array.isArray(photo) ? photo : [photo], hidden: false,
  photo_sides: Array.isArray(photo) ? ['front', 'back', 'right'].slice(0, photo.length) : ['front'],
  created_at: `2026-11-${String(day).padStart(2, '0')}T09:00:00Z`, description, options,
});

export const SAMPLE_PRODUCTS = [
  P('p-runner', 'shop-kasi', 'Township Runner', ['shoes', 'Sneakers', 'unisex'], 899, 6, SHOE('#1f1f1f', '#c9a227'), 22, 'Black runner with a gold stripe. Sizes 4 to 11. Cushioned sole for tar and gravel.'),
  P('p-white', 'shop-kasi', 'Vilakazi Low, white', ['shoes', 'Sneakers', 'unisex'], 1199, 3, [SHOE('#f2f2f2', '#0d0d0d'), SHOE('#e6e6e6', '#c9a227'), SHOE('#dcdcdc', '#555555')], 19, 'Clean white leather low-top. Sizes 5 to 10.', { label: 'Size', values: ['UK 5', 'UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10'], stock: { 'UK 5': 0, 'UK 6': 0, 'UK 7': 0, 'UK 8': 2, 'UK 9': 1, 'UK 10': 0 } }),
  P('p-slides', 'shop-kasi', 'Kasi slides', ['shoes', 'Sandals & slides', 'unisex'], 249, 12, SHOE('#c9a227', '#0d0d0d'), 12, 'Gold pool slides with a soft footbed. Sizes 4 to 12.'),
  P('p-tee', 'shop-runjozi', 'Quick-dry running tee', ['sport', 'Running gear', 'unisex'], 329, 20, TEE('#1f1f1f', '#c9a227'), 21, 'Light, quick-dry tee for hot Joburg runs. S to XXL.'),
  P('p-tee-pink', 'shop-runjozi', 'Night run tee, reflective', ['sport', 'Reflective & safety gear', 'women'], 389, 0, TEE('#c9a227', '#f2f2f2'), 15, 'Gold tee with reflective print for early-morning runs. Back in stock soon.'),
  P('p-cap', 'shop-runjozi', 'Run Jozi cap', ['bags', 'Caps & hats', 'unisex'], 199, 15, CAP('#1f1f1f', '#c9a227'), 18, 'Breathable running cap, one size, adjustable.'),
  P('p-shea', 'shop-glow', 'Whipped shea butter', ['beauty', 'Body care', 'unisex'], 145, 30, JAR('#f6e7d0', '#c9a227'), 20, '250 ml whipped shea butter with coconut oil. For skin and hair.', { label: 'Size', values: ['100 ml', '250 ml'], stock: { '100 ml': 12, '250 ml': 18 } }),
  P('p-oil', 'shop-glow', 'Marula body oil', ['beauty', 'Body care', 'women'], 185, 8, JAR('#e8c36a', '#1f1f1f'), 14, '100 ml cold-pressed marula oil.'),
  P('p-edge', 'shop-nandi', 'Edge control, strong hold', ['beauty', 'Hair care', 'women'], 89, 20, JAR('#2b2b2b', '#c9a227'), 18, '100 ml edge control for sleek edges and braids. Sold at Nandi\'s Hair Lounge.'),
  P('p-basket', 'shop-weave', 'Ilala palm basket', ['home', 'Baskets & storage', null], 450, 4, BASKET('#d9b36c', '#c9a227'), 17, 'Hand-woven ilala palm basket, about 30 cm wide. Each one is different.'),
  P('p-bowl', 'shop-weave', 'Woven fruit bowl', ['crafts', 'Weaving', null], 320, 2, BASKET('#c99b52', '#1f1f1f'), 10, 'Small woven bowl, about 22 cm wide.'),
];
