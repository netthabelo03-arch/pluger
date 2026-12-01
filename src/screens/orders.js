// Orders (the Orders tab): the buyer's orders, and one order with each
// shop's part, tracking, and "I got it" to confirm delivery.

import { myOrders, getOrder, confirmDelivery, startPayment, postToPayFast } from '../market/orders-api.js';
import { SHOP_ORDER_STATUS, orderNumber, autoConfirmAt } from '../market/orders.js';
import { formatRand } from '../market/money.js';
import { productPhoto } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric' });

/** One word for the whole order, from its parts. */
export function orderSummaryStatus(order) {
  if (order.status === 'awaiting_payment') return 'awaiting_payment';
  if (order.status === 'cancelled') return 'cancelled';
  const statuses = order.parts.map((p) => p.status);
  for (const s of ['paid', 'shipped']) if (statuses.includes(s)) return s;
  if (statuses.every((s) => s === 'refunded')) return 'refunded';
  return 'delivered';
}

function tone(status) {
  return { delivered: 'approved', refunded: 'suspended', cancelled: 'suspended' }[status] ?? 'pending';
}

export async function renderOrders({ session }) {
  const [{ profile }, orders] = await Promise.all([loadViewer(session), myOrders(session.user.id)]);
  const list = orders.length
    ? el('div', { class: 'stack' }, orders.map((order) => {
      const status = orderSummaryStatus(order);
      const lines = order.parts.flatMap((p) => p.lines);
      return el('a', { href: `#/orders/${order.id}`, class: 'order-row' }, [
        productPhoto(lines[0]?.photo, lines[0]?.title ?? ''),
        el('div', { class: 'line__body' }, [
          el('b', { text: `${orderNumber(order.id)} · ${formatRand(order.total_cents)}` }),
          el('span', { class: 'line__meta', text: `${day(order.created_at)} · ${lines.reduce((n, l) => n + l.qty, 0)} item${lines.length === 1 && lines[0].qty === 1 ? '' : 's'} from ${order.parts.length} shop${order.parts.length === 1 ? '' : 's'}` }),
          el('span', { class: `status status--${tone(status)}`, text: SHOP_ORDER_STATUS[status].tag }),
        ]),
      ]);
    }))
    : el('div', { class: 'empty' }, [el('h2', { class: 'empty__title', text: 'No orders yet' }), el('p', { class: 'empty__text', text: 'When you buy something, you can follow it here.' }), el('a', { href: '#/search', class: 'button button--primary', text: 'Start shopping' })]);
  return [topBar({ profile, session }), el('h1', { class: 'title', text: 'Orders' }), list, tabBar('orders')];
}

export async function renderOrder({ session, route, navigate }) {
  const [{ profile }, order] = await Promise.all([loadViewer(session), getOrder(route.id, session.user.id)]);
  const bar = topBar({ profile, session });
  if (!order) return [bar, el('p', { class: 'message message--error', role: 'alert', text: 'This order was not found.' }), el('a', { href: '#/orders', class: 'text-link', text: 'Your orders' }), tabBar('orders')];

  const message = messageBox();
  const head = [
    el('h1', { class: 'title', text: orderNumber(order.id) }),
    el('p', { class: 'lead', text: `${day(order.created_at)} · ${formatRand(order.total_cents)}${order.method === 'test' ? ' · test payment' : ''}` }),
  ];

  if (order.status === 'awaiting_payment') {
    const payNow = el('button', { type: 'button', class: 'button button--primary', text: 'Finish paying' });
    payNow.addEventListener('click', () => whileBusy(payNow, 'Opening…', async () => {
      try {
        const next = await startPayment(order.id);
        if (next.redirect) window.location.href = next.redirect;
        else if (next.post) postToPayFast(next.post);
      } catch (error) { message.show(error?.message ?? friendlyAuthError(error)); }
    }));
    head.push(el('p', { class: 'message message--warning', text: 'Waiting for your payment. If you just paid, this page updates within a minute. Unpaid orders are cancelled after 30 minutes.' }), payNow);
  }
  if (order.status === 'cancelled') head.push(el('p', { class: 'message message--warning', text: SHOP_ORDER_STATUS.cancelled.buyer }));

  const parts = order.parts.map((part) => {
    const info = SHOP_ORDER_STATUS[part.status];
    const actions = [];
    if (part.status === 'shipped') {
      const got = el('button', { type: 'button', class: 'button button--primary', text: 'I got it' });
      got.addEventListener('click', () => whileBusy(got, 'Saving…', async () => {
        try { await confirmDelivery(part.id); navigate(`#/orders/${order.id}`); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      actions.push(got, el('p', { class: 'field__hint', text: `If you don’t tap this, the order counts as delivered on ${day(autoConfirmAt(part.shipped_at))}. Something wrong? Contact Pluger before then.` }));
    }
    return el('section', { class: 'bag-shop' }, [
      el('h2', { class: 'bag-shop__name' }, [part.shop?.name ?? 'Shop', el('span', { class: 'bag-shop__city', text: part.shop?.city ? ` · ${part.shop.city}` : '' })]),
      el('span', { class: `status status--${tone(part.status)}`, text: info.tag }),
      el('p', { class: 'line__meta', text: info.buyer }),
      ...(part.tracking ? [el('p', { class: 'line__meta', text: `${part.courier} · tracking ${part.tracking}` })] : []),
      ...(part.status === 'refunded' && part.refund_note ? [el('p', { class: 'line__meta', text: part.refund_note })] : []),
      ...part.lines.map((l) => el('div', { class: 'line' }, [
        el('a', { href: `#/product/${l.product_id}`, class: 'line__photo' }, [productPhoto(l.photo, l.title)]),
        el('div', { class: 'line__body' }, [el('span', { class: 'line__title', text: l.title }), el('span', { class: 'line__meta', text: `${l.qty} × ${formatRand(l.price_cents)}` })]),
      ])),
      el('div', { class: 'sum-row sum-row--small' }, [el('span', { text: 'Delivery' }), el('span', { text: formatRand(part.delivery_cents) })]),
      ...actions,
    ]);
  });

  const d = order.delivery ?? {};
  return [
    bar,
    ...head,
    message.node,
    ...parts,
    el('div', { class: 'summary' }, [
      el('b', { text: 'Delivering to' }),
      el('span', { class: 'line__meta', text: [d.name, d.street, d.suburb, d.city, d.postal_code, d.province].filter(Boolean).join(', ') }),
    ]),
    el('a', { href: '#/orders', class: 'text-link', text: 'All your orders' }),
    tabBar('orders'),
  ];
}
