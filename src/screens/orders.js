// Orders (the Orders tab): the buyer's orders, and one order with each
// shop's part, tracking, and "I got it" to confirm delivery.

import { myOrders, getOrder, confirmDelivery, startPayment, postToPayFast, reportProblem, withdrawProblem, sendOrderMessage } from '../market/orders-api.js';
import { checkMessage, canMessage, sortMessages, senderLabel, offPlatformWarning, MESSAGE_TIP } from '../market/messages.js';
import { PROBLEM_REASONS, PROBLEM_STATUS, problemOptions, checkProblem, reasonLabel } from '../market/problems.js';
import { SHOP_ORDER_STATUS, orderNumber, autoConfirmAt, sentText } from '../market/orders.js';
import { formatRand } from '../market/money.js';
import { productPhoto } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';
import { reviewTargets, reviewsForParts, productReviewsForParts, leaveReview, leaveProductReview, reviewWindow, checkReview, checkReviewName, starsText, STAR_WORDS } from '../market/reviews.js';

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
  const partIds = order.parts.map((p) => p.id);
  const [reviews, itemReviews] = await Promise.all([reviewsForParts(partIds).catch(() => []), productReviewsForParts(partIds).catch(() => [])]);
  const head = [
    el('h1', { class: 'title', text: orderNumber(order.id) }),
    el('p', { class: 'lead', text: `${day(order.created_at)} · ${formatRand(order.total_cents)}${order.method === 'test' ? ' · test payment' : ''}` }),
    ...(order.reward_cents ? [el('p', { class: 'message message--success', text: `Runner reward: ${order.reward_pct}% off, ${formatRand(order.reward_cents)} taken off this order.` })] : []),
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
      actions.push(got, el('p', { class: 'field__hint', text: `If you don’t tap this, the order counts as delivered on ${day(autoConfirmAt(part.shipped_at))}, unless you report a problem.` }));
    }
    const problems = (part.problems ?? []).map((pr) => problemCard(pr, 'buyer', () => withdrawProblem(pr.id, session.user.id).then(() => navigate(`#/orders/${order.id}`))));
    const reportBox = order.status === 'paid' ? problemForm(part, order, session, navigate) : null;
    return el('section', { class: 'bag-shop' }, [
      el('h2', { class: 'bag-shop__name' }, [part.shop?.name ?? 'Shop', el('span', { class: 'bag-shop__city', text: part.shop?.city ? ` · ${part.shop.city}` : '' })]),
      el('span', { class: `status status--${tone(part.status)}`, text: info.tag }),
      el('p', { class: 'line__meta', text: info.buyer }),
      ...(part.shipped_at ? [el('p', { class: 'line__meta', text: sentText(part) })] : []),
      ...(part.status === 'refunded' && part.refund_note ? [el('p', { class: 'line__meta', text: part.refund_note })] : []),
      ...part.lines.map((l) => el('div', { class: 'line' }, [
        el('a', { href: `#/product/${l.product_id}`, class: 'line__photo' }, [productPhoto(l.photo, l.title)]),
        el('div', { class: 'line__body' }, [el('span', { class: 'line__title', text: l.title }), ...(l.choice ? [el('span', { class: 'bag-choice', text: l.choice })] : []), el('span', { class: 'line__meta', text: `${l.qty} × ${formatRand(l.price_cents)}` })]),
      ])),
      ...(part.delivery_cents ? [el('div', { class: 'sum-row sum-row--small' }, [el('span', { text: 'Delivery' }), el('span', { text: formatRand(part.delivery_cents) })])] : [el('p', { class: 'line__meta', text: 'Delivery: arranged with the seller in the messages below.' })]),
      ...actions,
      ...(canMessage(part) ? [messageThread(part, 'buyer', session.user.id, () => navigate(`#/orders/${order.id}`), part.shop?.name)] : []),
      ...(part.status === 'delivered' ? [reviewBox(part, reviews.find((r) => r.shop_order_id === part.id), session, () => navigate(`#/orders/${order.id}`), itemReviews.filter((r) => r.shop_order_id === part.id))] : []),
      ...problems,
      ...(reportBox ? [reportBox] : []),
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

/** A reported problem, as the buyer, seller or admin sees it. */
export function problemCard(problem, who, onWithdraw) {
  const info = PROBLEM_STATUS[problem.status] ?? PROBLEM_STATUS.open;
  const card = el('div', { class: `problem${problem.status === 'open' ? '' : ' problem--closed'}` }, [
    el('b', { text: `${info.tag}: ${reasonLabel(problem.reason)}` }),
    el('span', { class: 'line__meta', text: `${day(problem.created_at)} · “${problem.details}”` }),
    ...(problem.seller_reply ? [el('p', { class: 'problem__reply', text: `Seller: ${problem.seller_reply}` })] : []),
    ...(problem.decision_note ? [el('p', { class: 'problem__reply', text: `Pluger: ${problem.decision_note}` })] : []),
    ...(who !== 'admin' ? [el('p', { class: 'field__hint', text: info[who] })] : []),
  ]);
  if (who === 'buyer' && problem.status === 'open' && onWithdraw) {
    const message = messageBox();
    const close = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'It’s sorted, close this report' });
    close.addEventListener('click', () => whileBusy(close, 'Closing…', async () => {
      try { await onWithdraw(); } catch (error) { message.show(friendlyAuthError(error)); }
    }));
    card.append(close, message.node);
  }
  return card;
}

function problemForm(part, order, session, navigate) {
  const { reasons, why } = problemOptions(part, order.paid_at);
  if (!reasons.length) return why ? el('p', { class: 'field__hint', text: why }) : null;
  const message = messageBox();
  let chosen = null;
  const buttons = PROBLEM_REASONS.filter((r) => reasons.includes(r.id)).map((r) => {
    const b = el('button', { type: 'button', class: 'role-option' }, [el('span', { class: 'role-option__name', text: r.label }), ...(r.hint ? [el('span', { class: 'role-option__about', text: r.hint })] : [])]);
    b.setAttribute('aria-pressed', 'false');
    b.addEventListener('click', () => { chosen = r.id; for (const x of buttons) x.setAttribute('aria-pressed', String(x === b)); });
    return b;
  });
  const details = el('textarea', { id: `problem-${part.id}`, class: 'input', rows: '3', maxlength: '1000', placeholder: 'What happened? Add the courier’s answer if you asked them.' });
  const send = el('button', { type: 'submit', class: 'button button--primary', text: 'Send report' });
  const form = el('form', { class: 'form', novalidate: '' }, [
    el('div', { class: 'role-options', role: 'group', 'aria-label': 'What went wrong' }, buttons),
    el('label', { class: 'field__label', for: `problem-${part.id}`, text: 'Tell us more' }),
    details,
    el('p', { class: 'field__hint' }, ['The seller’s payment is held while Pluger looks at it. See the ', el('a', { href: '#/returns', class: 'text-link', text: 'Returns policy' }), '.']),
    message.node,
    send,
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    message.clear();
    const { ok, errors, value } = checkProblem({ reason: chosen, details: details.value }, reasons);
    if (!ok) { message.show(errors.reason ?? errors.details); return; }
    whileBusy(send, 'Sending…', async () => {
      try { await reportProblem(part.id, value.reason, value.details, session.user.id); navigate(`#/orders/${order.id}`); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  return el('details', { class: 'danger-zone' }, [el('summary', { text: 'Report a problem' }), form]);
}

/**
 * The private messages on one shop order, between the buyer and the shop
 * (Pluger's admins can read and write too). Opens automatically when there are
 * messages or the order still has to be sent.
 */
export function messageThread(part, reader, userId, refresh, shopName = 'The shop') {
  const messages = sortMessages(part.messages);
  const list = el('ol', { class: 'thread__list' }, messages.length
    ? messages.map((m) => el('li', { class: `thread__msg${m.sender_role === reader ? ' thread__msg--mine' : ''}${m.sender_role === 'admin' ? ' thread__msg--pluger' : ''}` }, [
      el('span', { class: 'thread__who', text: `${senderLabel(m, reader, shopName)} · ${new Date(m.created_at).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` }),
      el('span', { class: 'thread__body', text: m.body }),
    ]))
    : [el('li', { class: 'thread__empty', text: reader === 'shop' ? 'No messages yet. Say hello and agree how to get the order to the buyer.' : 'No messages yet. The seller will message you here to arrange delivery, or you can start.' })]);
  const box = el('textarea', { id: `msg-${part.id}`, class: 'input', rows: '2', maxlength: '1000', placeholder: reader === 'shop' ? 'Like: I can send with Pargo tomorrow, or you can collect in Hatfield.' : 'Like: Can I collect on Saturday?' });
  const warn = el('p', { class: 'field__hint thread__warn' });
  warn.hidden = true;
  box.addEventListener('input', () => { const w = offPlatformWarning(box.value); warn.textContent = w ?? ''; warn.hidden = !w; });
  const message = messageBox();
  const send = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Send' });
  const form = el('form', { class: 'thread__form', novalidate: '' }, [el('label', { class: 'visually-hidden', for: `msg-${part.id}`, text: 'Message' }), box, send]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const check = checkMessage(box.value);
    if (!check.ok) { message.show(check.error); return; }
    whileBusy(send, 'Sending…', async () => {
      try { await sendOrderMessage(part.id, check.value, userId); refresh(); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  const details = el('details', { class: 'thread' }, [
    el('summary', { text: `Messages${messages.length ? ` (${messages.length})` : ''}` }),
    el('p', { class: 'field__hint', text: MESSAGE_TIP }),
    list,
    form,
    warn,
    message.node,
  ]);
  if (messages.length || part.status === 'paid') details.open = true;
  return details;
}

/** Rate the shop once the order is delivered (or change it for 7 days). */
export function reviewBox(part, review, session, refresh, productReviewsList = []) {
  const shopName = part.shop?.name ?? 'the shop';
  const targets = reviewTargets(part);
  const existingFor = (t) => (t.kind === 'shop' ? review : productReviewsList.find((r) => r.product_id === t.id));
  const mine = targets.map((t) => ({ t, r: existingFor(t) })).filter((x) => x.r);

  const shown = mine.map(({ t, r }) => el('div', { class: 'review review--mine' }, [
    el('span', { class: 'line__meta', text: t.kind === 'shop' ? `Shop review: ${t.label}` : `Product review: ${t.label}` }),
    el('div', { class: 'review__head' }, [el('b', { class: 'review__who', text: r.reviewer_name || 'A Pluger buyer' }), el('span', { class: 'review__stars', 'aria-label': `${r.stars} out of 5 stars`, text: starsText(r.stars) })]),
    ...(r.comment ? [el('p', { class: 'body-text', text: r.comment })] : []),
    ...(r.hidden ? [el('p', { class: 'field__hint', text: 'Pluger hid this review.' })] : []),
    ...(r.seller_reply ? [el('p', { class: 'review__reply' }, [el('b', { text: `${shopName} answered: ` }), r.seller_reply])] : []),
  ]));

  let target = null;
  let stars = 0;
  const buttons = [1, 2, 3, 4, 5].map((n) => {
    const b = el('button', { type: 'button', class: 'star', 'aria-label': `${n} star${n === 1 ? '' : 's'}: ${STAR_WORDS[n]}`, 'aria-pressed': 'false', text: '★' });
    b.addEventListener('click', () => { stars = n; paint(); });
    return b;
  });
  const word = el('span', { class: 'line__meta' });
  function paint() {
    buttons.forEach((b, i) => { b.classList.toggle('star--on', i < stars); b.setAttribute('aria-pressed', String(i < stars)); });
    word.textContent = stars ? STAR_WORDS[stars] : 'Tap the stars';
  }
  const nameInput = el('input', { class: 'input', type: 'text', maxlength: '80', autocomplete: 'name', 'aria-label': 'Your name', placeholder: 'Your name, e.g. Thabo Mokoena' });
  const named = mine.find((x) => x.r.reviewer_name && x.r.reviewer_name !== 'A Pluger buyer');
  nameInput.value = named ? named.r.reviewer_name : '';
  const comment = el('textarea', { class: 'input', rows: '3', maxlength: '500', 'aria-label': 'Your review', placeholder: 'Optional: what did you like or not like?' });
  const error = el('p', { class: 'field__error', role: 'alert' });
  error.hidden = true;
  const closed = el('p', { class: 'field__hint' });
  closed.hidden = true;
  const send = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Send review' });
  const fields = el('div', { class: 'review-form__fields' }, [
    el('div', { class: 'stars', role: 'group', 'aria-label': 'Stars' }, [...buttons, word]),
    el('label', { class: 'field__label', text: 'Your name' }), nameInput,
    comment, error, send,
    el('p', { class: 'field__hint', text: 'Shown as your first name and last initial (like "Thabo M.") with "Verified buyer". You can change it for 7 days.' }),
  ]);
  fields.hidden = true;

  const choices = targets.map((t, i) => {
    const input = el('input', { type: 'radio', name: `review-target-${part.id}`, value: String(i) });
    input.addEventListener('change', () => pick(t));
    return el('label', { class: 'review-choice' }, [input, el('span', {}, [el('b', { text: t.kind === 'shop' ? 'The shop' : 'Product' }), el('span', { class: 'line__meta', text: t.label })])]);
  });
  function pick(t) {
    target = t;
    const r = existingFor(t);
    const win = reviewWindow(part, r);
    stars = r?.stars ?? 0;
    comment.value = r?.comment ?? '';
    comment.placeholder = t.kind === 'shop' ? 'Optional: how were the packing, the messages and the seller?' : 'Optional: how is the product? Size, quality, does it look like the photos?';
    send.textContent = r ? 'Update review' : 'Send review';
    error.hidden = true;
    paint();
    fields.hidden = !win.open;
    closed.hidden = win.open;
    closed.textContent = win.why ?? '';
  }

  const form = el('form', { class: 'review-form', novalidate: '' }, [
    el('fieldset', { class: 'review-choices' }, [el('legend', { class: 'field__label', text: 'What are you reviewing?' }), ...choices]),
    closed, fields,
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!target) { error.textContent = 'Choose the shop or a product to review.'; error.hidden = false; return; }
    const check = checkReview({ stars, comment: comment.value });
    if (!check.ok) { error.textContent = Object.values(check.errors)[0]; error.hidden = false; return; }
    const nameCheck = checkReviewName(nameInput.value);
    if (!nameCheck.ok) { error.textContent = nameCheck.error; error.hidden = false; nameInput.focus(); return; }
    whileBusy(send, 'Sending…', async () => {
      try {
        if (target.kind === 'shop') await leaveReview(part.id, check.value.stars, check.value.comment, session.user.id, nameCheck.value);
        else await leaveProductReview(part.id, target.id, check.value.stars, check.value.comment, session.user.id, nameCheck.value);
        refresh();
      } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
    });
  });
  const open = mine.length < targets.length;
  return el('details', { class: 'review-box', ...(open ? { open: '' } : {}) }, [
    el('summary', { text: mine.length ? `Your reviews (${mine.length}) · write or change one` : `Review this order` }),
    ...shown,
    form,
  ]);
}
