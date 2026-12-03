// For sellers: orders to send (with a tracked courier), and the wallet
// (earnings, payouts, bank account).

import { reviewsForParts, replyReview, flagReview, checkReply, checkFlag, starsText } from '../market/reviews.js';
import { reviewCard } from './shop.js';
import { myShop } from '../market/api.js';
import { shopOrders, shipOrder, wallet, saveBank, requestPayout, replyProblem } from '../market/orders-api.js';
import { openProblem } from '../market/problems.js';
import { problemCard, messageThread } from './orders.js';
import { SHOP_ORDER_STATUS, COURIERS, BANKS, checkSend, checkBank, walletTotals, payoutBlocked, orderNumber, autoConfirmAt, DELIVERY_METHODS, sentText, isEstablished, sendMethodsFor } from '../market/orders.js';
import { NEW_SELLER } from '../market/review.js';
import { formatRand } from '../market/money.js';
import { input, select, showErrors, productPhoto } from '../market/ui.js';
import { showPhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

const day = (iso) => new Date(iso).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short' });

async function shopOrBack(session, navigate) {
  const [{ profile }, shop] = await Promise.all([loadViewer(session), myShop(session.user.id)]);
  if (!shop || shop.status !== 'approved') { navigate('#/sell'); return null; }
  return { profile, shop };
}

// The order just marked as sent, for a short confirmation on the next draw.
let justSent = '';
const messageCount = (part) => (part.messages?.length ? `${part.messages.length} message${part.messages.length === 1 ? '' : 's'}` : '');

export async function renderSellOrders({ session, navigate }) {
  const found = await shopOrBack(session, navigate);
  if (!found) return [];
  const { profile, shop } = found;
  const parts = await shopOrders(shop.id);
  const reviews = await reviewsForParts(parts.filter((p) => p.status === 'delivered').map((p) => p.id)).catch(() => []);
  // New sellers: courier or collection until 2 successful orders; then own delivery too.
  const established = isEstablished(parts.filter((p) => p.status === 'delivered').length);
  const toSend = parts.filter((p) => p.status === 'paid' && !openProblem(p));
  const rest = parts.filter((p) => p.status !== 'paid' && !openProblem(p));

  function card(part) {
    const d = part.order?.delivery ?? {};
    const info = SHOP_ORDER_STATUS[part.status];
    const body = [
      el('b', { class: 'admin-shop__name', text: `${orderNumber(part.order_id)} · ${formatRand(part.items_cents)}` }),
      el('span', { class: `status status--${part.status === 'delivered' ? 'approved' : part.status === 'refunded' ? 'suspended' : 'pending'}`, text: info.tag }),
      el('span', { class: 'line__meta', text: `${day(part.order?.created_at)} · you earn ${formatRand(part.seller_earns_cents)} (items less 14%)` }),
      ...part.lines.map((l) => el('div', { class: 'line' }, [
        el('div', { class: 'line__photo' }, [productPhoto(l.photo, l.title)]),
        el('div', { class: 'line__body' }, [el('span', { class: 'line__title', text: l.title }), ...(l.choice ? [el('span', { class: 'bag-choice', text: l.choice })] : []), el('span', { class: 'line__meta', text: `Qty ${l.qty}` })]),
      ])),
      el('div', { class: 'summary' }, [
        el('b', { text: 'Send to' }),
        el('span', { text: d.name ?? '' }),
        el('span', { class: 'line__meta', text: [d.street, d.suburb, d.city, d.postal_code, d.province].filter(Boolean).join(', ') }),
        el('span', { class: 'line__meta', text: d.phone ? `Cell ${showPhone(d.phone)}` : '' }),
      ]),
    ];
    if (part.status === 'paid') {
      const methods = sendMethodsFor(established);
      const fields = {
        method: select({ id: `${part.id}-method`, label: 'How did it go out?', options: methods, value: 'courier', placeholder: 'Choose…' }),
        courier: select({ id: `${part.id}-courier`, label: 'Courier (tracked only)', options: COURIERS.map((c) => ({ id: c, name: c })) }),
        tracking: input({ id: `${part.id}-tracking`, label: 'Tracking number', hint: 'From the courier slip or app.' }),
        note: input({ id: `${part.id}-note`, label: 'Where and when', hint: 'Like "Collected at Menlyn Park, 2 Dec".' }),
      };
      const showFor = () => {
        const courier = fields.method.input.value !== 'collection' && fields.method.input.value !== 'own';
        fields.courier.node.hidden = !courier;
        fields.tracking.node.hidden = !courier;
        fields.note.node.hidden = courier;
      };
      fields.method.input.addEventListener('change', showFor);
      showFor();
      const message = messageBox();
      const ship = el('button', { type: 'submit', class: 'button button--primary', text: 'Mark as sent' });
      const form = el('form', { class: 'form', novalidate: '' }, [
        fields.method.node, fields.courier.node, fields.tracking.node, fields.note.node,
        ...(established ? [] : [el('p', { class: 'field__hint', text: `New sellers send with a tracked courier, or the buyer collects (they confirm with \u201cI got it\u201d). Delivering it yourself opens up after your first ${NEW_SELLER.ordersToGraduate} successful orders.` })]),
        message.node, ship,
      ]);
      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const { ok, errors, value } = checkSend({ method: fields.method.input.value, courier: fields.courier.input.value, tracking: fields.tracking.input.value, note: fields.note.input.value }, { established });
        showErrors(fields, errors);
        if (!ok) { if (errors.method) message.show(errors.method); return; }
        await whileBusy(ship, 'Saving…', async () => {
          try { await shipOrder(part.id, value); justSent = orderNumber(part.order_id); navigate('#/sell/orders'); } catch (error) { message.show(friendlyAuthError(error)); }
        });
      });
      body.push(form);
    } else if (part.status === 'shipped') {
      body.push(el('p', { class: 'line__meta', text: `${sentText(part)}. Counts as delivered on ${day(autoConfirmAt(part.shipped_at))} if the buyer doesn’t confirm sooner.` }));
    } else if (part.status === 'refunded') {
      body.push(el('p', { class: 'line__meta', text: `Refunded by Pluger${part.refund_note ? `: ${part.refund_note}` : ''}` }));
    }
    const review = reviews.find((r) => r.shop_order_id === part.id);
    if (review) body.push(sellerReviewBox(review, session.user.id, () => navigate('#/sell/orders'), shop.name));
    body.push(messageThread(part, 'shop', session.user.id, () => navigate('#/sell/orders'), shop.name));
    for (const problem of part.problems ?? []) body.push(problemCard(problem, 'seller'));
    const open = openProblem(part);
    if (open) {
      const reply = el('textarea', { id: `${part.id}-reply`, class: 'input', rows: '3', maxlength: '1000' });
      reply.value = open.seller_reply ?? '';
      const message = messageBox();
      const send = el('button', { type: 'submit', class: 'button button--primary', text: open.seller_reply ? 'Update your answer' : 'Send your answer' });
      const form = el('form', { class: 'form', novalidate: '' }, [el('label', { class: 'field__label', for: `${part.id}-reply`, text: 'Your answer to the buyer and Pluger' }), reply, message.node, send]);
      form.addEventListener('submit', (event) => {
        event.preventDefault();
        whileBusy(send, 'Sending…', async () => {
          try { await replyProblem(open.id, reply.value); navigate('#/sell/orders'); } catch (error) { message.show(friendlyAuthError(error)); }
        });
      });
      body.push(form);
    }
    // Sent and done orders fold away: tap to see items, address and messages.
    if (part.status !== 'paid' && !open) {
      const [title, tag, ...details] = body;
      const stars = reviews.find((r) => r.shop_order_id === part.id)?.stars;
      const short = part.status === 'shipped' ? sentText(part) : part.status === 'delivered' ? `Delivered ${day(part.delivered_at)}${stars ? ` · rated ${starsText(stars)}` : ''}` : '';
      return el('details', { class: 'admin-shop order-fold' }, [
        el('summary', { class: 'order-fold__head' }, [title, tag, el('span', { class: 'line__meta', text: [short, messageCount(part)].filter(Boolean).join(' · ') })]),
        el('div', { class: 'order-fold__body' }, details),
      ]);
    }
    return el('div', { class: 'admin-shop' }, body);
  }
  const withProblem = parts.filter((p) => openProblem(p));

  const sent = justSent;
  justSent = '';
  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: 'Orders to send' }),
    ...(sent ? [el('p', { class: 'message message--success', role: 'status', text: `${sent} marked as sent. The buyer can see it, and it is under Sent and done.` })] : []),
    ...(withProblem.length ? [el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: `Problems to answer (${withProblem.length})` }), ...withProblem.map(card)])] : []),
    el('p', { class: 'lead', text: 'Pack each order well and send it within 3 working days with a tracked courier, or hand it to the buyer as you agreed in the messages. Then mark it as sent.' }),
    el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: `To send (${toSend.length})` }), ...(toSend.length ? toSend.map(card) : [el('p', { class: 'lead', text: 'Nothing to send right now.' })])]),
    el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: 'Sent and done' }), ...(rest.length ? rest.map(card) : [el('p', { class: 'lead', text: 'None yet.' })])]),
    el('a', { href: '#/sell', class: 'text-link', text: 'Back to your shop' }),
    tabBar('sell'),
  ];
}

export async function renderSellWallet({ session, navigate }) {
  const found = await shopOrBack(session, navigate);
  if (!found) return [];
  const { profile, shop } = found;
  const w = await wallet(shop.id);
  const totals = walletTotals(w.ledger, w.established);
  const openPayout = w.payouts.some((p) => ['requested', 'sending'].includes(p.status));
  const blocked = w.established ? payoutBlocked({ available: totals.available, hasBank: Boolean(w.bank), openPayout }) : `Your money is released after your first ${NEW_SELLER.ordersToGraduate} successful orders (you have ${w.delivered}).`;

  const message = messageBox();
  const payout = el('button', { type: 'button', class: 'button button--primary', text: `Pay me ${formatRand(totals.available)}` });
  payout.disabled = Boolean(blocked);
  payout.addEventListener('click', () => whileBusy(payout, 'Asking…', async () => {
    try { await requestPayout(shop.id); navigate('#/sell/wallet'); } catch (error) { message.show(friendlyAuthError(error)); }
  }));

  const tiles = el('div', { class: 'money-tiles' }, [
    ['Available', totals.available, 'Ready to pay out'],
    ['Held', totals.held, w.established ? '' : `Released after ${NEW_SELLER.ordersToGraduate} successful orders`],
    ['Soon', totals.soon, totals.soonFrom ? `From ${day(totals.soonFrom)}: the buyer didn\u2019t tap \u201cI got it\u201d, so it waits 7 days` : ''],
    ['Pending', totals.pending, 'Waiting for delivery'],
    ['Paid out', totals.paidOut, 'To your bank so far'],
  ].filter(([label, cents, note]) => (label !== 'Held' || note) && (label !== 'Soon' || cents > 0)).map(([label, cents, note]) => el('div', { class: 'money-tile' }, [el('span', { class: 'money-tile__label', text: label }), el('b', { class: 'money-tile__value', text: formatRand(cents) }), el('span', { class: 'money-tile__note', text: note })])));

  // Bank account: saved encrypted; only the last 4 digits are shown back.
  const fields = {
    bankCode: select({ id: 'b-bank', label: 'Bank', options: BANKS.map((b) => ({ id: b.code, name: b.name })), value: w.bank?.bank_code ?? '' }),
    accountNumber: input({ id: 'b-account', label: w.bank ? `Account number (now ${w.bank.masked})` : 'Account number', inputmode: 'numeric', autocomplete: 'off' }),
    holder: input({ id: 'b-holder', label: 'Account holder', value: w.bank?.holder ?? '', hint: 'Must be your own account, in the name on your ID.' }),
  };
  const bankMessage = messageBox();
  const saveBankButton = el('button', { type: 'submit', class: 'button button--quiet', text: w.bank ? 'Change bank account' : 'Save bank account' });
  const bankForm = el('form', { class: 'form', novalidate: '' }, [...Object.values(fields).map((f) => f.node), bankMessage.node, saveBankButton]);
  bankForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { ok, errors, value } = checkBank({ bankCode: fields.bankCode.input.value, accountNumber: fields.accountNumber.input.value, holder: fields.holder.input.value });
    showErrors(fields, errors);
    if (!ok) return;
    await whileBusy(saveBankButton, 'Saving…', async () => {
      try { await saveBank(shop.id, value); navigate('#/sell/wallet'); } catch (error) { bankMessage.show(friendlyAuthError(error)); }
    });
  });

  const history = w.payouts.length
    ? w.payouts.map((p) => el('div', { class: 'sum-row' }, [el('span', { text: `${day(p.created_at)} · ${{ requested: 'Asked for', sending: 'Sending', paid: 'Paid', failed: 'Failed' }[p.status]}${p.note ? ` (${p.note})` : ''}` }), el('span', { text: formatRand(p.amount) })]))
    : [el('p', { class: 'line__meta', text: 'No payouts yet.' })];

  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: 'Wallet' }),
    tiles,
    ...(blocked ? [el('p', { class: 'field__hint', text: blocked })] : []),
    payout,
    message.node,
    el('p', { class: 'field__hint', text: 'Pluger sends payouts to your bank account, usually within 1 working day. Only accounts in the name on your ID can be paid.' }),
    el('h2', { class: 'section-title', text: 'Bank account' }),
    ...(w.bank ? [el('p', { class: 'lead', text: `${BANKS.find((b) => b.code === w.bank.bank_code)?.name ?? ''} ${w.bank.masked} · ${w.bank.holder}` })] : []),
    bankForm,
    el('h2', { class: 'section-title', text: 'Payouts' }),
    el('div', { class: 'summary' }, history),
    el('a', { href: '#/sell', class: 'text-link', text: 'Back to your shop' }),
    tabBar('sell'),
  ];
}

/** The buyer's review on a delivered order: answer once, or flag it to Pluger. */
function sellerReviewBox(review, userId, refresh, shopName) {
  const box = el('div', { class: 'review-box' }, [el('b', { text: 'The buyer’s review' }), reviewCard(review, shopName)]);
  if (review.hidden) { box.append(el('p', { class: 'field__hint', text: 'Pluger hid this review.' })); return box; }
  const error = el('p', { class: 'field__error', role: 'alert' });
  error.hidden = true;
  const fail = (e) => { error.textContent = typeof e === 'string' ? e : friendlyAuthError(e); error.hidden = false; };
  if (!review.replied_at) {
    const reply = el('textarea', { class: 'input', rows: '2', maxlength: '500', 'aria-label': 'Your answer', placeholder: 'Thank the buyer, or explain kindly. Shown under the review; you can answer once.' });
    const send = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Answer' });
    const form = el('form', { class: 'review-form', novalidate: '' }, [reply, send]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const check = checkReply(reply.value);
      if (!check.ok) { fail(check.error); return; }
      whileBusy(send, '…', async () => { try { await replyReview(review.id, check.value, userId, review.shop_order_id); refresh(); } catch (e) { fail(e); } });
    });
    box.append(form);
  }
  if (review.flagged) {
    box.append(el('p', { class: 'field__hint', text: 'You flagged this review. Pluger will look at it.' }));
  } else {
    const why = el('input', { class: 'input', maxlength: '300', 'aria-label': 'Why is this review unfair?', placeholder: 'Why is it unfair or abusive?' });
    const flag = el('button', { type: 'button', class: 'text-button', text: 'Flag to Pluger' });
    flag.addEventListener('click', () => {
      const check = checkFlag(why.value);
      if (!check.ok) { fail(check.error); why.focus(); return; }
      whileBusy(flag, '…', async () => { try { await flagReview(review.id, check.value, userId); refresh(); } catch (e) { fail(e); } });
    });
    box.append(el('details', { class: 'review-flag' }, [el('summary', { text: 'Unfair or abusive?' }), why, flag]));
  }
  box.append(error);
  return box;
}
