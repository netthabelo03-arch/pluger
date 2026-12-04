// Checkout: delivery details (remembered for next time), the order summary,
// and paying with PayFast or Paystack (or a test payment while testing).

import { getProductsById, getDelivery, saveDelivery } from '../market/api.js';
import { readBag, priceBag } from '../market/bag.js';
import { checkDelivery, PROVINCES } from '../market/validate.js';
import { formatRand } from '../market/money.js';
import { input, select, showErrors } from '../market/ui.js';
import { showPhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar } from '../shell.js';
import { el, messageBox, whileBusy } from '../dom.js';
import { paymentSettings, placeOrder, payTest, startPayment, postToPayFast } from '../market/orders-api.js';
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

  // Salon products are collected at the salon: when the whole bag is from salons, no address is needed.
  const collectOnly = bag.groups.every((g) => g.shop.kind === 'salon');
  const anyCollect = bag.groups.some((g) => g.shop.kind === 'salon');
  const start = saved ?? { name: profile?.full_name ?? '', phone: profile?.phone ?? '' };
  const fields = {
    name: input({ id: 'd-name', label: collectOnly ? 'Name of the person collecting it' : 'Name of the person receiving it', autocomplete: 'name', value: start.name ?? '' }),
    phone: input({ id: 'd-phone', label: collectOnly ? 'Your cell number' : 'Cell number for the courier', type: 'tel', autocomplete: 'tel', value: start.phone ? showPhone(start.phone) : '' }),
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

  const message = messageBox();
  const pay = el('button', { type: 'submit', class: 'button button--primary', text: `Pay ${formatRand(bag.total)}` });
  pay.disabled = !method;
  const form = el('form', { class: 'form', novalidate: '' }, [
    ...(saved && !collectOnly ? [el('p', { class: 'message message--success', text: 'Your last delivery details are filled in. Change anything that is different.' })] : []),
    ...(collectOnly ? [el('p', { class: 'notice', text: 'You collect this at the salon, so there is no delivery address. The salon will message you when it is ready.' })] : anyCollect ? [el('p', { class: 'notice', text: 'Items from a salon are collected at the salon. The address is for the other shops.' })] : []),
    ...Object.entries(fields).filter(([k]) => !collectOnly || ['name', 'phone'].includes(k)).map(([, f]) => f.node),
    el('h2', { class: 'section-title', text: 'How do you want to pay?' }),
    methods.length ? el('div', { class: 'role-options', role: 'group', 'aria-label': 'How to pay' }, methodButtons) : el('p', { class: 'message message--warning', text: 'Paying is not switched on yet. Please try again later.' }),
    message.node,
    pay,
    el('p', { class: 'field__hint', text: 'You pay on PayFast’s or Paystack’s own secure page. Pluger never sees your card.' }),
    el('p', { class: 'field__hint' }, ['By paying you agree to the ', el('a', { href: '#/terms', class: 'text-link', text: 'Terms' }), ' and the ', el('a', { href: '#/returns', class: 'text-link', text: 'Returns policy' }), '. You can change your mind within 7 days of receiving your order.']),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const values = Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.input.value]));
    let { ok, errors, value } = checkDelivery(values);
    if (collectOnly) {
      errors = Object.fromEntries(Object.entries(errors).filter(([k]) => ['name', 'phone'].includes(k)));
      if (errors.name) errors.name = 'Enter the name of the person collecting it.';
      if (errors.phone) errors.phone = 'Enter a South African cell number, like 082 123 4567.';
      ok = Object.keys(errors).length === 0;
      value = { name: value.name, phone: value.phone, street: 'Collect at the salon', suburb: '', city: '', postal_code: '', province: '', collect: true };
    }
    showErrors(fields, errors);
    if (!ok || !method) return;
    await whileBusy(pay, 'Placing your order…', async () => {
      try {
        if (!collectOnly) await saveDelivery(userId, value).catch(() => {});
        const lines = bag.groups.flatMap((g) => g.lines.map((l) => ({ productId: l.product.id, qty: l.qty, ...(l.choice ? { choice: l.choice } : {}) })));
        const orderId = await placeOrder(userId, lines, value, method, session.user.email);
        writeBag([]); // the stock is held for this order now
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
    el('div', { class: 'sum-row sum-row--total' }, [el('span', { text: 'Total' }), el('span', { text: formatRand(bag.total) })]),
  ]);

  return [
    bar,
    el('h1', { class: 'title', text: 'Checkout' }),
    el('h2', { class: 'section-title', text: 'Your order' }),
    summary,
    el('a', { href: '#/bag', class: 'text-link', text: 'Change your bag' }),
    el('h2', { class: 'section-title', text: collectOnly ? 'Your details' : 'Delivery details' }),
    form,
  ];
}
