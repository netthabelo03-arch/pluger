// Checkout: delivery details (remembered for next time), the order summary,
// and paying with PayFast or Paystack (or a test payment while testing).

import { getProductsById, getDelivery, saveDelivery } from '../market/api.js';
import { readBag, priceBag } from '../market/bag.js';
import { checkDelivery, PROVINCES } from '../market/validate.js';
import { formatRand, COMMISSION_RATE } from '../market/money.js';
import { input, select, showErrors } from '../market/ui.js';
import { showPhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar } from '../shell.js';
import { el, messageBox, whileBusy } from '../dom.js';
import { paymentSettings, placeOrder, payTest, startPayment, postToPayFast, useRunnerReward } from '../market/orders-api.js';
import { myReward, rewardCents } from '../community/rewards.js';
import { RUN_EXTRAS_OPEN } from '../community/shoes.js';
import { PAYMENT_METHODS } from '../market/orders.js';
import { writeBag } from '../market/bag.js';

export async function renderCheckout({ session }) {
  const userId = session.user.id;
  const items = readBag();
  const [{ profile }, products, saved, settings] = await Promise.all([
    loadViewer(session),
    getProductsById(items.map((i) => i.productId)),
    getDelivery(userId).catch(() => null),
    paymentSettings().catch(() => ({ test_payments: false, payfast_on: false, paystack_on: false })),
  ]);
  const bar = topBar({ profile, session });
  const bag = priceBag(items, products);
  if (bag.groups.length === 0) {
    return [bar, el('div', { class: 'empty' }, [
      el('h1', { class: 'empty__title', text: 'Nothing to check out' }),
      el('p', { class: 'empty__text', text: 'Your bag is empty, or what was in it is no longer available.' }),
      el('a', { href: '#/search', class: 'button button--primary', text: 'Start shopping' }),
    ])];
  }

  const start = saved ?? { name: profile?.full_name ?? '', phone: profile?.phone ?? '' };
  const fields = {
    name: input({ id: 'd-name', label: 'Name of the person receiving it', autocomplete: 'name', value: start.name ?? '' }),
    phone: input({ id: 'd-phone', label: 'Cell number for the courier', type: 'tel', autocomplete: 'tel', value: start.phone ? showPhone(start.phone) : '' }),
    street: input({ id: 'd-street', label: 'Street address', autocomplete: 'address-line1', value: start.street ?? '', hint: 'House or unit number and street, e.g. 12 Vilakazi St' }),
    suburb: input({ id: 'd-suburb', label: 'Suburb or township', autocomplete: 'address-level3', value: start.suburb ?? '' }),
    city: input({ id: 'd-city', label: 'Town or city', autocomplete: 'address-level2', value: start.city ?? '' }),
    postalCode: input({ id: 'd-postal', label: 'Postal code', autocomplete: 'postal-code', inputmode: 'numeric', value: start.postal_code ?? '' }),
    province: select({ id: 'd-province', label: 'Province', options: PROVINCES.map((p) => ({ id: p, name: p })), value: start.province ?? '' }),
  };
  // How to pay: the ways switched on in Supabase (app_settings).
  const methods = [
    ...PAYMENT_METHODS.filter((m) => settings[`${m.id}_on`]),
    ...(settings.test_payments ? [{ id: 'test', name: 'Test payment', about: 'For testing only: no real money moves' }] : []),
  ];
  let method = methods[0]?.id ?? null;
  const methodButtons = methods.map((m) => {
    const button = el('button', { type: 'button', class: 'role-option' }, [el('span', { class: 'role-option__name', text: m.name }), el('span', { class: 'role-option__about', text: m.about })]);
    button.addEventListener('click', () => { method = m.id; for (const b of methodButtons) b.setAttribute('aria-pressed', String(b === button)); });
    button.setAttribute('aria-pressed', String(m.id === method));
    return button;
  });

  // Runner reward: last month's kilometres, as a percentage off this order (Pluger pays; the shop earns the same).
  const reward = RUN_EXTRAS_OPEN ? await myReward(userId) : null;
  const rewardOff = reward?.pct && !reward.used ? rewardCents(bag.subtotal, bag.groups.reduce((sum, g) => sum + Math.round(g.subtotal * COMMISSION_RATE), 0), reward.pct, bag.total) : 0;
  const useReward = el('input', { type: 'checkbox', id: 'use-reward', class: 'check__box' });
  useReward.checked = rewardOff > 0;
  const due = () => bag.total - (useReward.checked ? rewardOff : 0);
  const message = messageBox();
  const pay = el('button', { type: 'submit', class: 'button button--primary', text: `Pay ${formatRand(due())}` });
  const rewardRow = el('div', { class: 'sum-row reward-row' }, [el('span', { text: `Runner reward (${reward?.pct ?? 0}%)` }), el('span', { text: `− ${formatRand(rewardOff)}` })]);
  const totalValue = el('span', { text: formatRand(due()) });
  useReward.addEventListener('change', () => { pay.textContent = `Pay ${formatRand(due())}`; totalValue.textContent = formatRand(due()); rewardRow.hidden = !useReward.checked; });
  pay.disabled = !method;
  const form = el('form', { class: 'form', novalidate: '' }, [
    ...(saved ? [el('p', { class: 'message message--success', text: 'Your last delivery details are filled in. Change anything that is different.' })] : []),
    ...Object.values(fields).map((f) => f.node),
    el('h2', { class: 'section-title', text: 'How do you want to pay?' }),
    methods.length ? el('div', { class: 'role-options', role: 'group', 'aria-label': 'How to pay' }, methodButtons) : el('p', { class: 'message message--warning', text: 'Paying is not switched on yet. Please try again later.' }),
    ...(rewardOff > 0 ? [el('label', { class: 'check reward-check', for: 'use-reward' }, [useReward, el('span', {}, [el('b', { text: `Use my runner reward: ${reward.pct}% off (− ${formatRand(rewardOff)})` }), el('span', { class: 'field__hint', text: 'One order a month. Untick to keep it for another order this month.' })])])] : []),
    message.node,
    pay,
    el('p', { class: 'field__hint', text: 'You pay on PayFast’s or Paystack’s own secure page. Pluger never sees your card.' }),
    el('p', { class: 'field__hint' }, ['By paying you agree to the ', el('a', { href: '#/terms', class: 'text-link', text: 'Terms' }), ' and the ', el('a', { href: '#/returns', class: 'text-link', text: 'Returns policy' }), '. You can change your mind within 7 days of receiving your order.']),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const values = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.input.value]));
    const { ok, errors, value } = checkDelivery(values);
    showErrors(fields, errors);
    if (!ok || !method) return;
    await whileBusy(pay, 'Placing your order…', async () => {
      try {
        await saveDelivery(userId, value).catch(() => {});
        const lines = bag.groups.flatMap((g) => g.lines.map((l) => ({ productId: l.product.id, qty: l.qty, ...(l.choice ? { choice: l.choice } : {}) })));
        const orderId = await placeOrder(userId, lines, value, method, session.user.email);
        writeBag([]); // the stock is held for this order now
        if (rewardOff > 0 && useReward.checked) await useRunnerReward(orderId, userId).catch(() => 0); // the order still goes through at full price if this fails
        if (method === 'test') {
          await payTest(orderId);
          window.location.hash = `#/orders/${orderId}`;
          return;
        }
        pay.textContent = 'Opening the payment page…';
        const next = await startPayment(orderId);
        if (next.redirect) window.location.href = next.redirect;
        else if (next.post) postToPayFast(next.post);
      } catch (error) {
        message.show(error?.message && !error.code ? error.message : friendlyAuthError(error));
      }
    });
  });

  const summary = el('div', { class: 'summary' }, [
    ...bag.groups.map((g) => el('div', { class: 'sum-row' }, [
      el('span', { text: `${g.shop.name}: ${g.lines.reduce((n, l) => n + l.qty, 0)} item${g.lines.reduce((n, l) => n + l.qty, 0) === 1 ? '' : 's'}` }),
      el('span', { text: formatRand(g.subtotal + g.delivery) }),
    ])),
    ...(rewardOff > 0 ? [rewardRow] : []),
    el('div', { class: 'sum-row sum-row--total' }, [el('span', { text: 'Total' }), totalValue]),
  ]);

  return [
    bar,
    el('h1', { class: 'title', text: 'Checkout' }),
    el('h2', { class: 'section-title', text: 'Your order' }),
    summary,
    el('a', { href: '#/bag', class: 'text-link', text: 'Change your bag' }),
    el('h2', { class: 'section-title', text: 'Delivery details' }),
    form,
  ];
}
