// Orders, payments, wallets and payouts for the screens. Supabase once
// config.js is filled in; demo data in this browser until then.

import { runningSpecials, withSpecialPrice } from './specials.js';
import { getClient } from '../auth/client.js';
import { isConfigured, SUPABASE_URL } from '../config.js';
import { splitShopOrder, isEstablished, withinSalesLimit, maskAccount } from './orders.js';
import { DELIVERY_FEE_CENTS } from './money.js';
import { isLive, stampSoldOut } from './catalog.js';
import { choiceStock, hasChoiceStock } from './options.js';
import { SAMPLE_SHOPS, SAMPLE_PRODUCTS } from './seed.js';
import { problemOptions, checkProblem, openProblem } from './problems.js';
import { checkMessage } from './messages.js';

const ORDER_COLUMNS = 'id, buyer_id, buyer_email, status, method, total_cents, reward_cents, reward_pct, delivery, provider_ref, created_at, paid_at, parts:shop_orders(id, shop_id, status, items_cents, delivery_cents, commission_cents, seller_earns_cents, courier, tracking, delivery_method, delivery_note, shipped_at, delivered_at, auto_confirmed, refunded_at, refund_note, shop:shops(name, city), messages:order_messages(id, sender_role, body, created_at), lines:order_lines(id, product_id, title, photo, price_cents, qty, choice), problems:order_problems(id, reason, details, status, seller_reply, decision_note, created_at, closed_at))';
const PART_COLUMNS = 'id, order_id, shop_id, status, items_cents, delivery_cents, commission_cents, seller_earns_cents, courier, tracking, delivery_method, delivery_note, shipped_at, delivered_at, auto_confirmed, refunded_at, refund_note, messages:order_messages(id, sender_role, body, created_at), lines:order_lines(id, product_id, title, photo, price_cents, qty, choice), order:orders(id, created_at, delivery, buyer_email, status), problems:order_problems(id, reason, details, status, seller_reply, decision_note, created_at, closed_at)';

function fail(error) {
  if (error) throw error;
}

// ---------------------------------------------------------------- Supabase

const supabaseOrders = {
  async settings() {
    const client = await getClient();
    const { data, error } = await client.from('app_settings').select('test_payments, payfast_on, paystack_on').maybeSingle();
    fail(error);
    return data ?? { test_payments: false, payfast_on: false, paystack_on: false };
  },
  async placeOrder(_userId, items, delivery, method) {
    const client = await getClient();
    const { data, error } = await client.rpc('place_order', { items: items.map((i) => ({ product_id: i.productId, qty: i.qty, ...(i.choice ? { choice: i.choice } : {}) })), delivery, pay_method: method });
    fail(error);
    return data;
  },
  async useReward(orderId) {
    const client = await getClient();
    const { data, error } = await client.rpc('use_runner_reward', { target: orderId });
    fail(error);
    return data ?? 0;
  },
  async payTest(orderId) {
    const client = await getClient();
    const { error } = await client.rpc('pay_order_test', { test_order: orderId });
    fail(error);
  },
  async startPayment(orderId) {
    const client = await getClient();
    const { data, error } = await client.functions.invoke('pay', { body: { order_id: orderId } });
    if (error) throw { message: data?.error ?? error.message };
    if (data?.error) throw { message: data.error };
    return data;
  },
  async myOrders(userId) {
    const client = await getClient();
    const { data, error } = await client.from('orders').select(ORDER_COLUMNS).eq('buyer_id', userId).order('created_at', { ascending: false }).limit(50);
    fail(error);
    return data;
  },
  async getOrder(orderId) {
    const client = await getClient();
    const { data, error } = await client.from('orders').select(ORDER_COLUMNS).eq('id', orderId).maybeSingle();
    fail(error);
    return data;
  },
  async shopOrders(shopId) {
    const client = await getClient();
    const { data, error } = await client.from('shop_orders').select(PART_COLUMNS).eq('shop_id', shopId).neq('status', 'awaiting_payment').neq('status', 'cancelled').order('id', { ascending: false }).limit(100);
    fail(error);
    return data.sort((a, b) => String(b.order?.created_at).localeCompare(String(a.order?.created_at)));
  },
  async ship(partId, { method = 'courier', courier = '', tracking = '', note = '' }) {
    const client = await getClient();
    const { error } = await client.rpc('send_shop_order', { shop_order: partId, method, courier_name: courier, tracking_number: tracking, note });
    fail(error);
    client.functions.invoke('notify', { body: { event: 'shipped', shop_order_id: partId } }).catch(() => {});
  },
  async sendMessage(partId, body) {
    const client = await getClient();
    const { error } = await client.rpc('send_order_message', { shop_order: partId, body });
    fail(error);
    client.functions.invoke('notify', { body: { event: 'message', shop_order_id: partId } }).catch(() => {});
  },
  async confirmDelivery(partId) {
    const client = await getClient();
    const { error } = await client.rpc('confirm_delivery', { shop_order: partId });
    fail(error);
    client.functions.invoke('notify', { body: { event: 'delivered', shop_order_id: partId } }).catch(() => {});
  },
  async wallet(shopId) {
    const client = await getClient();
    const [ledger, payouts, bank, parts] = await Promise.all([
      client.from('ledger').select('kind, amount, released, cancelled, payable_from, created_at, shop_order_id').eq('shop_id', shopId).order('created_at', { ascending: false }),
      client.from('payouts').select('id, amount, status, note, created_at, paid_at').eq('shop_id', shopId).order('created_at', { ascending: false }),
      client.from('bank_accounts').select('bank_code, last4, holder, name_matches').eq('shop_id', shopId).maybeSingle(),
      client.from('shop_orders').select('status, items_cents').eq('shop_id', shopId),
    ]);
    for (const r of [ledger, payouts, bank, parts]) fail(r.error);
    return walletFrom(ledger.data, payouts.data, bank.data, parts.data);
  },
  async saveBank(_shopId, { bank_code, account_number, holder }) {
    const client = await getClient();
    const { error } = await client.rpc('save_bank_account', { bank: bank_code, account_number, account_holder: holder });
    fail(error);
  },
  async requestPayout() {
    const client = await getClient();
    const { error } = await client.rpc('request_payout');
    fail(error);
  },
  async adminOrders() {
    const client = await getClient();
    const { data, error } = await client.from('orders').select(ORDER_COLUMNS).neq('status', 'awaiting_payment').order('created_at', { ascending: false }).limit(100);
    fail(error);
    return data;
  },
  async refund(partId, note) {
    const client = await getClient();
    const { error } = await client.rpc('refund_shop_order', { shop_order: partId, note });
    fail(error);
  },
  async adminPayouts() {
    const client = await getClient();
    const { data, error } = await client.from('payouts').select('id, shop_id, amount, status, note, created_at, paid_at, shop:shops(name)').order('created_at', { ascending: false }).limit(100);
    fail(error);
    const banks = await client.from('bank_accounts').select('shop_id, bank_code, last4, holder');
    const checks = await client.from('shop_checks').select('shop_id, id_name');
    const bankBy = new Map((banks.data ?? []).map((b) => [b.shop_id, b]));
    const nameBy = new Map((checks.data ?? []).map((c) => [c.shop_id, c.id_name]));
    return data.map((p) => ({ ...p, bank: bankBy.get(p.shop_id) ?? null, id_name: nameBy.get(p.shop_id) ?? '' }));
  },
  async accountNumber(shopId) {
    const client = await getClient();
    const { data, error } = await client.rpc('bank_account_number', { shop: shopId });
    fail(error);
    return data;
  },
  async sendPayout(payoutId) {
    const client = await getClient();
    const { data, error } = await client.functions.invoke('send-payout', { body: { payout_id: payoutId } });
    if (error || data?.error) throw { message: data?.error ?? error.message };
  },
  async finishPayout(payoutId, success, note) {
    const client = await getClient();
    const { error } = await client.rpc('finish_payout', { payout: payoutId, success, ref: null, why: note ?? '' });
    fail(error);
  },
  async setIdName(shopId, name) {
    const client = await getClient();
    const { error } = await client.rpc('admin_set_id_name', { shop: shopId, name_on_id: name });
    fail(error);
  },
  async reportProblem(partId, reason, details) {
    const client = await getClient();
    const { error } = await client.rpc('report_problem', { shop_order: partId, why: reason, details });
    fail(error);
    client.functions.invoke('notify', { body: { event: 'problem', shop_order_id: partId } }).catch(() => {});
  },
  async withdrawProblem(problemId) {
    const client = await getClient();
    const { error } = await client.rpc('withdraw_problem', { problem: problemId });
    fail(error);
  },
  async replyProblem(problemId, reply) {
    const client = await getClient();
    const { error } = await client.rpc('reply_problem', { problem: problemId, reply });
    fail(error);
  },
  async adminProblems() {
    const client = await getClient();
    const { data, error } = await client.from('order_problems')
      .select('id, reason, details, status, seller_reply, decision_note, created_at, closed_at, part:shop_orders(id, status, items_cents, delivery_cents, courier, tracking, delivery_method, delivery_note, messages:order_messages(id, sender_role, body, created_at), shipped_at, delivered_at, auto_confirmed, order_id, shop:shops(name, phone), order:orders(buyer_email, delivery, created_at))')
      .order('created_at', { ascending: false }).limit(100);
    fail(error);
    return data;
  },
  async decideProblem(problemId, outcome, note) {
    const client = await getClient();
    const { error } = await client.rpc('decide_problem', { problem: problemId, outcome, note });
    fail(error);
  },
  async launchStatus() {
    const client = await getClient();
    const { data, error } = await client.rpc('launch_status');
    fail(error);
    return data;
  },
};

/** Wallet numbers from raw rows (shared by Supabase and demo). */
function walletFrom(ledger, payouts, bank, parts) {
  const delivered = parts.filter((p) => p.status === 'delivered').length;
  const established = isEstablished(delivered);
  const sold = parts.filter((p) => ['paid', 'shipped', 'delivered'].includes(p.status)).reduce((s, p) => s + p.items_cents, 0);
  return { ledger, payouts, bank: bank ? { ...bank, masked: maskAccount(`xxxx${bank.last4}`) } : null, delivered, established, soldCents: sold };
}

// ---------------------------------------------------------------- Demo

const MARKET_KEY = 'hamba.market.v1';
const ORDERS_KEY = 'hamba.orders.v1';

function pickStore() {
  try {
    const s = globalThis.localStorage;
    s.setItem('hamba.test', '1');
    s.removeItem('hamba.test');
    return s;
  } catch {
    const data = new Map();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  }
}

/** @param {Storage} [store] @param {(userId: string) => boolean} [isAdminUser] */
export function createDemoOrders(store = pickStore(), isAdminUser = () => false) {
  const now = () => new Date().toISOString();
  const read = (key, empty) => { try { return JSON.parse(store.getItem(key) ?? 'null') ?? empty; } catch { return empty; } };
  // The demo shops live in the market store; before anything is saved there, use the samples.
  const market = () => read(MARKET_KEY, null) ?? { shops: structuredClone(SAMPLE_SHOPS), products: structuredClone(SAMPLE_PRODUCTS), delivery: {} };
  const saveMarket = (m) => store.setItem(MARKET_KEY, JSON.stringify(m));
  const load = () => read(ORDERS_KEY, { orders: [], ledger: [], payouts: [], banks: {}, idNames: {} });
  const save = (d) => store.setItem(ORDERS_KEY, JSON.stringify(d));
  const withParts = (d, order) => ({ ...order, parts: order.parts.map((p) => ({ ...p, shop: shopOf(p.shop_id) })) });
  const shopOf = (id) => { const s = market()?.shops.find((x) => x.id === id); return s ? { name: s.name, city: s.city } : null; };
  const findPart = (d, partId) => { for (const o of d.orders) { const p = o.parts.find((x) => x.id === partId); if (p) return { order: o, part: p }; } return {}; };
  const addSold = (lines, sign) => {
    const m = market();
    for (const l of lines) { const p = m.products.find((x) => x.id === l.product_id); if (p) p.sold_count = Math.max(0, (p.sold_count ?? 0) + sign * l.qty); }
    saveMarket(m);
  };
  // "Size: M" on an order line → put back (or take) that many in size M.
  const giveBackChoice = (p, lineChoice, qty) => {
    if (!hasChoiceStock(p) || !lineChoice) return;
    const value = lineChoice.slice(lineChoice.indexOf(': ') + 2);
    if (value in p.options.stock) p.options.stock[value] = Math.max(0, p.options.stock[value] + qty);
  };
  const restock = (lines) => {
    const m = market();
    for (const l of lines) { const p = m.products.find((x) => x.id === l.product_id); if (p) { p.stock += l.qty; giveBackChoice(p, l.choice, l.qty); stampSoldOut(p); } }
    saveMarket(m);
  };
  const shopParts = (d, shopId) => d.orders.flatMap((o) => o.parts.filter((p) => p.shop_id === shopId));

  const api = {
    async settings() {
      return { test_payments: true, payfast_on: false, paystack_on: false };
    },
    async placeOrder(userId, items, delivery, method, email = '') {
      if (method !== 'test') throw { code: '22023', message: 'Only test payments work in demo mode.' };
      const m = market();
      const d = load();
      const specials = await runningSpecials();
      const byShop = new Map();
      for (const item of items) {
        const product = m.products.find((p) => p.id === item.productId);
        const shop = product && m.shops.find((s) => s.id === product.shop_id);
        if (!product || !isLive({ ...product, shop })) throw { code: '22023', message: `${product?.title ?? 'An item'} is no longer available.` };
        if (product.stock < item.qty) throw { code: '22023', message: `Only ${product.stock} of ${product.title} left.` };
        if (product.options?.values?.length && !product.options.values.includes(item.choice)) throw { code: '22023', message: `Choose a ${product.options.label.toLowerCase()} for ${product.title}.` };
        const wanted = items.filter((i) => i.productId === product.id && (i.choice ?? null) === (item.choice ?? null)).reduce((n, i) => n + i.qty, 0);
        if (hasChoiceStock(product) && choiceStock(product, item.choice) < wanted) throw { code: '22023', message: `Only ${choiceStock(product, item.choice)} of ${product.title} left in ${product.options.label.toLowerCase()} ${item.choice}.` };
        if (!byShop.has(shop.id)) byShop.set(shop.id, []);
        byShop.get(shop.id).push({ id: `l-${crypto.randomUUID()}`, product_id: product.id, title: product.title, photo: product.photos?.[0] ?? null, price_cents: withSpecialPrice(product, specials).price_cents, qty: item.qty, design_id: product.design_id ?? null, choice: product.options ? `${product.options.label}: ${item.choice}` : null });
      }
      for (const [shopId, lines] of byShop) {
        const parts = shopParts(d, shopId);
        const established = isEstablished(parts.filter((p) => p.status === 'delivered').length);
        const sold = parts.filter((p) => ['paid', 'shipped', 'delivered'].includes(p.status)).reduce((s, p) => s + p.items_cents, 0);
        if (!withinSalesLimit({ established, soldCents: sold }, splitShopOrder(lines).items)) throw { code: '22023', message: 'One of the shops in your bag has reached its limit for new sellers. Remove its items to continue.' };
      }
      for (const lines of byShop.values()) for (const l of lines) { const p = m.products.find((x) => x.id === l.product_id); p.stock -= l.qty; giveBackChoice(p, l.choice, -l.qty); stampSoldOut(p); }
      saveMarket(m);
      const id = crypto.randomUUID();
      const parts = [...byShop].map(([shopId, lines]) => {
        const split = splitShopOrder(lines);
        return { id: crypto.randomUUID(), order_id: id, shop_id: shopId, status: 'awaiting_payment', items_cents: split.items, delivery_cents: DELIVERY_FEE_CENTS, commission_cents: split.commission, seller_earns_cents: split.sellerEarns, courier: null, tracking: null, shipped_at: null, delivered_at: null, refunded_at: null, refund_note: '', lines };
      });
      d.orders.unshift({ id, buyer_id: userId, buyer_email: email, status: 'awaiting_payment', method, total_cents: parts.reduce((s, p) => s + p.items_cents + p.delivery_cents, 0), delivery, provider_ref: null, created_at: now(), paid_at: null, parts });
      save(d);
      return id;
    },
    /** Demo: take the runner's reward off an unpaid order. Pluger pays: never more than its commission. */
    async useReward(orderId, userId) {
      const { demoRewards, rewardCents } = await import('../community/rewards.js'); // only when a reward is used
      const rewards = demoRewards();
      const mine = await rewards.mine(userId);
      const d = load();
      const order = d.orders.find((o) => o.id === orderId && o.buyer_id === userId);
      if (!order || order.status !== 'awaiting_payment' || order.reward_cents || !mine.on || !mine.pct || mine.used) return 0;
      const items = order.parts.reduce((s, p) => s + p.items_cents, 0); const commission = order.parts.reduce((s, p) => s + p.commission_cents, 0);
      const off = rewardCents(items, commission, mine.pct, order.total_cents);
      if (off <= 0) return 0;
      Object.assign(order, { reward_cents: off, reward_pct: mine.pct, total_cents: order.total_cents - off });
      save(d);
      await rewards.markUsed(userId, orderId);
      return off;
    },
    async payTest(orderId) {
      const d = load();
      const order = d.orders.find((o) => o.id === orderId);
      if (!order || order.status !== 'awaiting_payment') throw { code: '22023', message: 'This order is not waiting for payment.' };
      order.status = 'paid';
      order.paid_at = now();
      order.provider_ref = `TEST-${orderId.slice(0, 8)}`;
      for (const part of order.parts) {
        part.status = 'paid';
        d.ledger.unshift({ id: crypto.randomUUID(), shop_id: part.shop_id, shop_order_id: part.id, kind: 'sale', amount: part.seller_earns_cents, released: false, cancelled: false, created_at: now() });
      }
      save(d);
      addSold(order.parts.flatMap((part) => part.lines), 1);
    },
    async startPayment() {
      throw { message: 'Only test payments work in demo mode.' };
    },
    async myOrders(userId) {
      const d = load();
      return d.orders.filter((o) => o.buyer_id === userId).map((o) => withParts(d, o));
    },
    async getOrder(orderId, userId) {
      const d = load();
      const order = d.orders.find((o) => o.id === orderId);
      if (!order) return null;
      const m = market();
      const mine = order.buyer_id === userId || isAdminUser(userId) || order.parts.some((p) => m?.shops.find((s) => s.id === p.shop_id)?.owner_id === userId);
      return mine ? withParts(d, order) : null;
    },
    async shopOrders(shopId) {
      const d = load();
      return d.orders.flatMap((o) => o.parts.filter((p) => p.shop_id === shopId && !['awaiting_payment', 'cancelled'].includes(p.status)).map((p) => ({ ...p, order: { id: o.id, created_at: o.created_at, delivery: o.delivery, buyer_email: o.buyer_email, status: o.status } })));
    },
    async ship(partId, { method = 'courier', courier = '', tracking = '', note = '' }) {
      const d = load();
      const { part } = findPart(d, partId);
      if (!part || part.status !== 'paid') throw { code: '22023', message: 'This order cannot be shipped now.' };
      Object.assign(part, { status: 'shipped', delivery_method: method, courier: method === 'courier' ? courier : null, tracking: method === 'courier' ? tracking : null, delivery_note: method === 'courier' ? '' : note, shipped_at: now() });
      save(d);
    },
    async sendMessage(partId, body, userId) {
      const d = load();
      const { order, part } = findPart(d, partId);
      if (!part) throw { code: '42501' };
      const check = checkMessage(body);
      if (!check.ok) throw { code: '22023', message: check.error };
      if (['awaiting_payment', 'cancelled'].includes(part.status)) throw { code: '22023', message: 'Messages open once the order is paid.' };
      const owner = market()?.shops.find((x) => x.id === part.shop_id)?.owner_id;
      const role = order.buyer_id === userId ? 'buyer' : owner === userId || !owner ? 'shop' : 'admin';
      part.messages = [...(part.messages ?? []), { id: crypto.randomUUID(), sender_role: role, body: check.value, created_at: now() }];
      save(d);
    },
    async confirmDelivery(partId) {
      const d = load();
      const { part } = findPart(d, partId);
      if (!part || part.status !== 'shipped') throw { code: '22023', message: 'This order is not on its way.' };
      Object.assign(part, { status: 'delivered', delivered_at: now() });
      if (!openProblem(part)) for (const e of d.ledger) if (e.shop_order_id === partId && e.kind === 'sale' && !e.cancelled) e.released = true;
      save(d);
    },
    async wallet(shopId) {
      const d = load();
      const bank = d.banks[shopId] ? { bank_code: d.banks[shopId].bank_code, last4: d.banks[shopId].last4, holder: d.banks[shopId].holder, name_matches: false } : null;
      return walletFrom(d.ledger.filter((e) => e.shop_id === shopId), d.payouts.filter((p) => p.shop_id === shopId), bank, shopParts(d, shopId));
    },
    async saveBank(shopId, { bank_code, account_number, holder }) {
      const d = load();
      // Demo only: the number is kept in this browser; on Supabase it is encrypted.
      d.banks[shopId] = { bank_code, last4: account_number.slice(-4), holder, account_number };
      save(d);
    },
    async requestPayout(shopId) {
      const d = load();
      const w = await api.wallet(shopId);
      if (!w.established) throw { code: '22023', message: 'Your money is released after your first 2 successful orders.' };
      if (!d.banks[shopId]) throw { code: '22023', message: 'Add your bank account first.' };
      if (d.payouts.some((p) => p.shop_id === shopId && ['requested', 'sending'].includes(p.status))) throw { code: '22023', message: 'Your last payout is still being sent.' };
      const earned = d.ledger.filter((e) => e.shop_id === shopId).reduce((s, e) => s + (e.kind === 'sale' && e.released && !e.cancelled ? e.amount : e.kind === 'refund' ? -e.amount : 0), 0);
      const paid = d.ledger.filter((e) => e.shop_id === shopId).reduce((s, e) => s + (e.kind === 'payout' ? e.amount : e.kind === 'payout_failed' ? -e.amount : 0), 0);
      const amount = earned - paid;
      if (amount < 10000) throw { code: '22023', message: 'You can be paid out from R100.' };
      const id = crypto.randomUUID();
      d.payouts.unshift({ id, shop_id: shopId, amount, status: 'requested', note: '', created_at: now(), paid_at: null });
      d.ledger.unshift({ id: crypto.randomUUID(), shop_id: shopId, payout_id: id, kind: 'payout', amount, released: true, cancelled: false, created_at: now() });
      save(d);
    },
    async adminOrders() {
      const d = load();
      return d.orders.filter((o) => o.status !== 'awaiting_payment').map((o) => withParts(d, o));
    },
    async refund(partId, note) {
      if (String(note ?? '').trim().length < 5) throw { code: '22023', message: 'Say why.' };
      const d = load();
      const { part } = findPart(d, partId);
      if (!part || !['paid', 'shipped', 'delivered'].includes(part.status)) throw { code: '22023', message: 'This order cannot be refunded.' };
      for (const e of d.ledger.filter((x) => x.shop_order_id === partId && x.kind === 'sale' && !x.cancelled)) {
        if (e.released) d.ledger.unshift({ id: crypto.randomUUID(), shop_id: e.shop_id, shop_order_id: partId, kind: 'refund', amount: e.amount, released: true, cancelled: false, created_at: now() });
        else e.cancelled = true;
      }
      Object.assign(part, { status: 'refunded', refunded_at: now(), refund_note: note.trim() });
      save(d);
      restock(part.lines);
      addSold(part.lines, -1);
    },
    async adminPayouts() {
      const d = load();
      return d.payouts.map((p) => ({ ...p, shop: shopOf(p.shop_id), bank: d.banks[p.shop_id] ? { bank_code: d.banks[p.shop_id].bank_code, last4: d.banks[p.shop_id].last4, holder: d.banks[p.shop_id].holder } : null, id_name: d.idNames[p.shop_id] ?? '' }));
    },
    async accountNumber(shopId) {
      return load().banks[shopId]?.account_number ?? '';
    },
    async sendPayout() {
      throw { message: 'Paystack is not set up yet. Pay by EFT and mark it as paid.' };
    },
    async finishPayout(payoutId, success, note) {
      const d = load();
      const p = d.payouts.find((x) => x.id === payoutId);
      if (!p || ['paid', 'failed'].includes(p.status)) return;
      if (success) Object.assign(p, { status: 'paid', paid_at: now() });
      else {
        Object.assign(p, { status: 'failed', note: note ?? '' });
        d.ledger.unshift({ id: crypto.randomUUID(), shop_id: p.shop_id, payout_id: p.id, kind: 'payout_failed', amount: p.amount, released: true, cancelled: false, created_at: now() });
      }
      save(d);
    },
    async setIdName(shopId, name) {
      const d = load();
      d.idNames[shopId] = name;
      save(d);
    },
    async reportProblem(partId, reason, details, userId) {
      const d = load();
      const { order, part } = findPart(d, partId);
      if (!part || order.buyer_id !== userId) throw { code: '42501' };
      const allowed = problemOptions(part, order.paid_at).reasons;
      const check = checkProblem({ reason, details }, allowed);
      if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
      part.problems = [...(part.problems ?? []), { id: crypto.randomUUID(), reason, details: check.value.details, status: 'open', seller_reply: '', decision_note: '', created_at: now(), closed_at: null }];
      for (const e of d.ledger) if (e.shop_order_id === partId && e.kind === 'sale' && !e.cancelled) e.released = false;
      save(d);
    },
    async withdrawProblem(problemId, userId) {
      const d = load();
      const hit = findProblem(d, problemId);
      if (!hit || hit.order.buyer_id !== userId || hit.problem.status !== 'open') throw { code: '22023', message: 'This report is already closed.' };
      closeProblem(d, hit, 'withdrawn', '');
      save(d);
    },
    async replyProblem(problemId, reply) {
      const d = load();
      const hit = findProblem(d, problemId);
      const text = String(reply ?? '').trim();
      if (!hit || hit.problem.status !== 'open') throw { code: '22023', message: 'This report is already closed.' };
      if (text.length < 5 || text.length > 1000) throw { code: '22023', message: 'Write 5 to 1 000 characters.' };
      hit.problem.seller_reply = text;
      save(d);
    },
    async adminProblems() {
      const d = load();
      return d.orders.flatMap((o) => o.parts.flatMap((part) => (part.problems ?? []).map((pr) => ({ ...pr, part: { ...part, order_id: o.id, shop: (() => { const s = market()?.shops.find((x) => x.id === part.shop_id); return s ? { name: s.name, phone: s.phone } : null; })(), order: { buyer_email: o.buyer_email, delivery: o.delivery, created_at: o.created_at } } }))))
        .sort((a, b) => b.created_at.localeCompare(a.created_at));
    },
    async decideProblem(problemId, outcome, note) {
      const d0 = load();
      const hit = findProblem(d0, problemId);
      if (!hit || hit.problem.status !== 'open') throw { code: '22023', message: 'This report is already closed.' };
      if (String(note ?? '').trim().length < 5) throw { code: '22023', message: 'Say why.' };
      if (outcome === 'refund') {
        await api.refund(hit.part.id, `Problem: ${note.trim()}`);
        const d = load();
        closeProblem(d, findProblem(d, problemId), 'refunded', note.trim());
        save(d);
      } else {
        closeProblem(d0, hit, 'rejected', note.trim());
        save(d0);
      }
    },
    async launchStatus() {
      return { demo: true, test_payments: true, payfast_on: false, paystack_on: false, payout_key: true, rls_off_tables: [], cron_jobs: [], admins: 1, approved_shops: market().shops.filter((s) => s.status === 'approved').length, open_problems: load().orders.flatMap((o) => o.parts.flatMap((p) => (p.problems ?? []).filter((x) => x.status === 'open'))).length };
    },
  };
  function findProblem(d, problemId) {
    for (const order of d.orders) for (const part of order.parts) for (const problem of part.problems ?? []) if (problem.id === problemId) return { order, part, problem };
    return null;
  }
  function closeProblem(d, { part, problem }, status, note) {
    Object.assign(problem, { status, decision_note: note, closed_at: now() });
    if (status !== 'refunded' && part.status === 'delivered') for (const e of d.ledger) if (e.shop_order_id === part.id && e.kind === 'sale' && !e.cancelled) e.released = true;
  }
  return api;
}

// ---------------------------------------------------------------- Public

let backend = null;
function use() {
  if (backend === null) backend = isConfigured() ? supabaseOrders : createDemoOrders(undefined, (id) => demoAdmins.has(id));
  return backend;
}
const demoAdmins = new Set();
/** Demo mode: the app tells this module who is an admin (emails starting with admin@). */
export function markDemoAdmin(userId) { demoAdmins.add(userId); }

export const paymentSettings = () => use().settings();
export const placeOrder = (userId, items, delivery, method, email) => use().placeOrder(userId, items, delivery, method, email);
/** Take this month's runner reward off an order that is not yet paid. Returns the cents taken off. */
export const useRunnerReward = (orderId, userId) => use().useReward(orderId, userId);
export const payTest = (orderId) => use().payTest(orderId);
export const startPayment = (orderId) => use().startPayment(orderId);
export const myOrders = (userId) => use().myOrders(userId);
export const getOrder = (orderId, userId) => use().getOrder(orderId, userId);
export const shopOrders = (shopId) => use().shopOrders(shopId);
export const shipOrder = (partId, details) => use().ship(partId, details);
export const sendOrderMessage = (partId, body, userId) => use().sendMessage(partId, body, userId);
export const confirmDelivery = (partId) => use().confirmDelivery(partId);
export const wallet = (shopId) => use().wallet(shopId);
export const saveBank = (shopId, bank) => use().saveBank(shopId, bank);
export const requestPayout = (shopId) => use().requestPayout(shopId);
export const adminOrders = () => use().adminOrders();
export const refundShopOrder = (partId, note) => use().refund(partId, note);
export const adminPayouts = () => use().adminPayouts();
export const accountNumber = (shopId) => use().accountNumber(shopId);
export const sendPayout = (payoutId) => use().sendPayout(payoutId);
export const finishPayout = (payoutId, success, note) => use().finishPayout(payoutId, success, note);
export const setIdName = (shopId, name) => use().setIdName(shopId, name);
export const reportProblem = (partId, reason, details, userId) => use().reportProblem(partId, reason, details, userId);
export const withdrawProblem = (problemId, userId) => use().withdrawProblem(problemId, userId);
export const replyProblem = (problemId, reply) => use().replyProblem(problemId, reply);
export const adminProblems = () => use().adminProblems();
export const decideProblem = (problemId, outcome, note) => use().decideProblem(problemId, outcome, note);
export const launchStatus = () => use().launchStatus();

/** Send the buyer to PayFast by posting its form (PayFast needs a form post). */
export function postToPayFast({ url, fields }) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.append(input);
  }
  document.body.append(form);
  form.submit();
}

export { SUPABASE_URL };
