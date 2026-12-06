// Admin, Finance: money received, money used, profit, and the money held for sellers.
// The sums live in market/finance.js; this file lays them out.

import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { tabs, locked } from './admin.js';
import { friendlyAuthError } from '../auth/errors.js';
import { formatRand, parseRand, centsToInput } from '../market/money.js';
import { buildXlsx } from '../market/xlsx.js';
import { COST_KINDS, PERIODS, financeRows, financeSummary, financeSheets, testState, shortDay, checkCost, parsePercent, addCost, deleteCost, setFeeRates } from '../market/finance.js';
import { el, field, messageBox, whileBusy } from '../dom.js';

const SVG = 'http://www.w3.org/2000/svg';
function svg(tag, attrs = {}, children = []) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value));
  node.append(...children);
  return node;
}

/** Whole rands for the big numbers: "R18 422". Cents show in the lists. */
const rands = (cents) => formatRand(Math.round(cents / 100) * 100).replace(/\.00$/, '');
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

function tile(label, value, note, modifier = '') {
  return el('div', { class: `fin-tile${modifier ? ` fin-tile--${modifier}` : ''}` }, [
    el('span', { class: 'fin-tile__label', text: label }),
    el('b', { class: 'fin-tile__value', text: value }),
    el('span', { class: 'fin-tile__note', text: note }),
  ]);
}

function line(name, about, cents) {
  return el('div', { class: 'fin-line' }, [
    el('div', { class: 'fin-line__text' }, [el('span', { class: 'fin-line__name', text: name }), el('span', { class: 'fin-line__about', text: about })]),
    el('b', { class: 'fin-line__amount', text: formatRand(cents) }),
  ]);
}

/** Received and used, side by side, for the last 6 months. */
function chart(months) {
  const top = Math.max(1, ...months.flatMap((m) => [m.received, m.used]));
  const H = 120;
  const bars = months.flatMap((m, i) => {
    const x = 12 + i * 56;
    const h = (cents) => Math.max(cents > 0 ? 2 : 0, Math.round((cents / top) * H));
    return [
      svg('rect', { x, y: H - h(m.received), width: 18, height: h(m.received), rx: 3, class: 'fin-bar fin-bar--in' }),
      svg('rect', { x: x + 22, y: H - h(m.used), width: 18, height: h(m.used), rx: 3, class: 'fin-bar fin-bar--out' }),
      svg('text', { x: x + 20, y: H + 18, 'text-anchor': 'middle', class: 'fin-bar__label' }, [m.label]),
    ];
  });
  const words = months.map((m) => `${m.label}: received ${rands(m.received)}, used ${rands(m.used)}`).join('. ');
  return svg('svg', { viewBox: `0 0 ${12 + months.length * 56} ${H + 26}`, class: 'fin-chart', role: 'img', 'aria-label': `Received and used, last 6 months. ${words}.` }, bars);
}

function download(bytes, fileName) {
  const url = URL.createObjectURL(new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

export async function renderAdminFinance({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });
  let period = 'month';
  let filter = 'all';
  let includeTest = null; // decided from the rows the first time: count test money only when there is no real money yet
  let rows = null;

  function costForm(redraw) {
    const label = field({ id: 'cost-label', label: 'What was it for?' });
    label.input.setAttribute('placeholder', 'Supabase (database), December');
    const amount = field({ id: 'cost-amount', label: 'Amount (R)' });
    amount.input.setAttribute('inputmode', 'decimal');
    const today = checkCost({}).today;
    const date = field({ id: 'cost-date', label: 'Date paid', type: 'date', value: today });
    date.input.setAttribute('max', today);
    let kind = 'hosting';
    const kinds = COST_KINDS.map((k) => {
      const button = el('button', { type: 'button', class: 'tag-chip', text: k.name, 'aria-pressed': String(k.id === kind) });
      button.addEventListener('click', () => { kind = k.id; for (const other of kinds) other.setAttribute('aria-pressed', String(other === button)); });
      return button;
    });
    const message = messageBox();
    const save = el('button', { type: 'submit', class: 'button button--primary', text: 'Save cost' });
    const form = el('form', { class: 'form fin-cost', novalidate: '' }, [
      label.node,
      el('div', { class: 'fin-cost__row' }, [amount.node, date.node]),
      el('div', { class: 'field' }, [el('span', { class: 'field__label', id: 'cost-kind', text: 'Kind' }), el('div', { class: 'tag-row', role: 'group', 'aria-labelledby': 'cost-kind' }, kinds)]),
      message.node,
      save,
    ]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const cost = { label: label.input.value, kind, cents: parseRand(amount.input.value), paidOn: date.input.value };
      const { ok, errors } = checkCost(cost);
      label.setError(errors.label ?? null);
      amount.setError(errors.amount ?? null);
      date.setError(errors.paidOn ?? null);
      if (!ok) return;
      whileBusy(save, 'Saving…', async () => {
        message.clear();
        try { await addCost(cost); await redraw(); } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    return form;
  }

  function ratesForm(redraw) {
    const r = rows.rates ?? { payfast: { bp: 0, fixed: 0 }, paystack: { bp: 0, fixed: 0 } };
    const box = (id, text, value) => { const f = field({ id, label: text, value }); f.input.setAttribute('inputmode', 'decimal'); return f; };
    const fields = {
      payfastPct: box('fee-pf-pct', 'PayFast: % of each payment', String(r.payfast.bp / 100)),
      payfastFixed: box('fee-pf-fixed', 'PayFast: plus fixed (R)', centsToInput(r.payfast.fixed)),
      paystackPct: box('fee-ps-pct', 'Paystack: % of each payment', String(r.paystack.bp / 100)),
      paystackFixed: box('fee-ps-fixed', 'Paystack: plus fixed (R)', centsToInput(r.paystack.fixed)),
    };
    const message = messageBox();
    const save = el('button', { type: 'submit', class: 'button button--quiet', text: 'Save fee rates' });
    const form = el('form', { class: 'form', novalidate: '' }, [
      el('p', { class: 'field__hint', text: 'Type what PayFast and Paystack charge you, from your accounts with them (include VAT). Pluger uses these to work out the payment fee on every paid order.' }),
      el('div', { class: 'fin-cost__row' }, [fields.payfastPct.node, fields.payfastFixed.node]),
      el('div', { class: 'fin-cost__row' }, [fields.paystackPct.node, fields.paystackFixed.node]),
      message.node,
      save,
    ]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const pct = (f) => { const v = parsePercent(f.input.value); f.setError(v === null ? 'Enter a percentage from 0 to 20.' : null); return v; };
      const fixed = (f) => { const v = parseRand(f.input.value || '0'); const bad = v === null || v > 10000; f.setError(bad ? 'Enter an amount from R0 to R100.' : null); return bad ? null : v; };
      const next = { payfast: { bp: pct(fields.payfastPct), fixed: fixed(fields.payfastFixed) }, paystack: { bp: pct(fields.paystackPct), fixed: fixed(fields.paystackFixed) } };
      if ([next.payfast.bp, next.payfast.fixed, next.paystack.bp, next.paystack.fixed].includes(null)) return;
      whileBusy(save, 'Saving…', async () => {
        message.clear();
        try { await setFeeRates(next); await redraw(); } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    return form;
  }

  function paint() {
    const state = testState(rows);
    if (includeTest === null) includeTest = state.hasTest && !state.hasReal;
    const s = financeSummary(rows, { period, includeTest });
    const before = period === 'month' ? financeSummary(rows, { period: 'last', includeTest }) : null;
    const change = (now, then, word) => {
      if (!before) return word;
      const diff = now - then;
      return diff === 0 ? 'Same as last month' : `${diff > 0 ? '▲' : '▼'} ${rands(Math.abs(diff))} ${diff > 0 ? 'more' : 'less'} than last month`;
    };
    const redraw = async () => { rows = await financeRows(); paint(); };

    const periodButtons = PERIODS.map((p) => {
      const button = el('button', { type: 'button', class: 'seg__option', text: p.name, 'aria-pressed': String(p.id === period) });
      button.addEventListener('click', () => { period = p.id; paint(); });
      return button;
    });
    const csv = el('button', { type: 'button', class: 'button button--quiet fin-head__csv', text: 'Download spreadsheet' });
    csv.addEventListener('click', () => download(buildXlsx(financeSheets(s, { includeTest })), `Pluger finance ${s.range.label}.xlsx`));

    const testBox = el('input', { type: 'checkbox', id: 'fin-test', class: 'check__box' });
    testBox.checked = includeTest;
    testBox.addEventListener('change', () => { includeTest = testBox.checked; paint(); });

    const plans = s.received.plans;
    const ratesSet = ['payfast', 'paystack'].some((k) => (rows.rates?.[k]?.bp ?? 0) > 0 || (rows.rates?.[k]?.fixed ?? 0) > 0);
    const addButton = el('button', { type: 'button', class: 'button button--primary fin-add', text: '+ Add a cost' });
    const costBox = el('div', { class: 'fin-card fin-card--form', id: 'fin-cost' }, [el('h2', { class: 'fin-card__title', text: 'Add a cost' }), costForm(redraw)]);
    costBox.hidden = true;
    addButton.addEventListener('click', () => { costBox.hidden = !costBox.hidden; if (!costBox.hidden) { costBox.scrollIntoView({ block: 'center' }); costBox.querySelector('input')?.focus(); } });

    const shown = s.entries.filter((e) => filter === 'all' || (filter === 'in') === (e.type === 'in')).slice(0, 60);
    const filterButtons = [['all', 'All'], ['in', 'Received'], ['out', 'Used']].map(([id, text]) => {
      const button = el('button', { type: 'button', class: 'tag-chip', text, 'aria-pressed': String(id === filter) });
      button.addEventListener('click', () => { filter = id; paint(); });
      return button;
    });
    const entryRow = (e) => {
      const remove = e.kind === 'cost' ? el('button', { type: 'button', class: 'text-button', text: 'Remove', 'aria-label': `Remove ${e.what}` }) : null;
      remove?.addEventListener('click', () => whileBusy(remove, '…', async () => { try { await deleteCost(e.id); await redraw(); } catch { remove.textContent = 'Try again'; } }));
      return el('tr', {}, [
        el('td', { class: 'fin-table__date', text: shortDay(e.at) }),
        el('td', {}, [e.what, ...(e.kind === 'commission' ? [el('span', { class: 'fin-table__about', text: ` (${formatRand(e.sold)} sold)` })] : []), ...(remove ? [' ', remove] : [])]),
        el('td', {}, [el('span', { class: `fin-chip fin-chip--${e.type}`, text: e.type === 'in' ? 'Received' : 'Used' })]),
        el('td', { class: `fin-table__amount fin-table__amount--${e.type}`, text: `${e.type === 'in' ? '+' : '−'} ${formatRand(e.cents)}` }),
      ]);
    };
    const step = (label, value, note) => el('div', { class: 'fin-step' }, [el('span', { class: 'fin-step__label', text: label }), el('b', { text: value }), el('span', { class: 'fin-step__note', text: note })]);
    const f = s.flow;

    body.replaceChildren(
      el('div', { class: 'fin-head' }, [
        el('div', { class: 'stack fin-head__text' }, [
          el('h1', { class: 'title', text: 'Money received and money used' }),
          el('p', { class: 'lead', text: 'Pluger’s own money only. Money held for sellers is shown separately below.' }),
        ]),
        el('div', { class: 'fin-head__tools' }, [el('div', { class: 'seg', role: 'group', 'aria-label': 'Period' }, periodButtons), csv]),
      ]),
      ...(state.hasTest ? [el('div', { class: 'message message--warning fin-test' }, [
        el('label', { class: 'check', for: 'fin-test' }, [testBox, el('span', { class: 'check__label', text: 'Count test payments' })]),
        el('span', { text: includeTest ? 'Test payments are counted below. They are not real money: untick this once real payments start.' : 'Test payments are left out. Only real money is counted.' }),
      ])] : []),
      el('div', { class: 'fin-tiles' }, [
        tile('Money received', rands(s.received.total), change(s.received.total, before?.received.total, s.range.label)),
        tile('Money used', rands(s.used.total), change(s.used.total, before?.used.total, s.range.label)),
        tile(s.profit < 0 ? 'Loss' : 'Profit', rands(Math.abs(s.profit)), s.profit < 0 ? 'Used more than received' : 'Received minus used', 'dark'),
        tile('Held for sellers', rands(f.held), 'Not Pluger’s money · right now'),
      ]),
      el('div', { class: 'fin-cards' }, [
        el('div', { class: 'fin-card' }, [
          el('div', { class: 'fin-card__head' }, [el('h2', { class: 'fin-card__title', text: 'Last 6 months' }), el('span', { class: 'fin-legend' }, [el('span', { class: 'fin-legend__in', text: 'Received' }), el('span', { class: 'fin-legend__out', text: 'Used' })])]),
          chart(s.months),
        ]),
        el('div', { class: 'fin-card' }, [
          el('div', { class: 'fin-card__head' }, [el('h2', { class: 'fin-card__title', text: 'Money received' }), el('b', { class: 'fin-card__total fin-card__total--in', text: formatRand(s.received.total) })]),
          line('Commission on products', `14% of ${formatRand(s.received.sold)} sold · ${plural(s.received.orders, 'delivered order')}`, s.received.commission),
          line('Adverts: salon fees and shop boosts', `${plural(s.received.salons, 'payment')} (${s.received.boosts} from shops) · ${plans.basic} Basic, ${plans.featured} Featured, ${plans.premium} Premium`, s.received.salon),
          el('p', { class: 'fin-card__note', text: 'Counted when an order is delivered, and when an advert fee or boost is paid.' }),
        ]),
        el('div', { class: 'fin-card' }, [
          el('div', { class: 'fin-card__head' }, [el('h2', { class: 'fin-card__title', text: 'Money used' }), el('b', { class: 'fin-card__total', text: formatRand(s.used.total) })]),
          line('Payment fees', ratesSet ? 'PayFast and Paystack, on every paid order' : 'Not set yet: add your fee rates below', s.used.fees),
          line('Studio prize', '1.5% of commission, to the winning designer', s.used.prize),
          line('Runner rewards', `${plural(s.used.rewardCount, 'order')} paid with a reward`, s.used.rewards),
          line('Running costs', `${plural(s.used.costCount, 'cost')} you added`, s.used.costs),
          addButton,
        ]),
      ]),
      costBox,
      el('div', { class: 'fin-flow' }, [
        el('div', { class: 'fin-card__head' }, [el('h2', { class: 'fin-card__title', text: 'Money passing through Pluger (sellers’ money)' }), el('span', { class: 'fin-card__note', text: 'All time, as it stands now. This is not income.' })]),
        el('div', { class: 'fin-steps' }, [
          step('Buyers paid', rands(f.paid), plural(f.orders, 'order')),
          step('Refunded to buyers', rands(f.refunded), plural(f.refunds, 'refund')),
          step('Pluger’s commission', rands(f.commissionEarned + f.commissionPending), f.commissionPending > 0 ? `${rands(f.commissionPending)} not yet delivered` : 'All delivered'),
          step('Sellers’ share', rands(f.sellersShare), '86% of sales'),
          step('Paid out to sellers', rands(f.paidOut), plural(f.payouts, 'payout')),
          step('Still held', rands(f.held), 'Waiting for delivery or payout'),
        ]),
      ]),
      el('div', { class: 'fin-card' }, [
        el('div', { class: 'fin-card__head' }, [el('h2', { class: 'fin-card__title', text: `Entries · ${s.range.label}` }), el('div', { class: 'tag-row', role: 'group', 'aria-label': 'Show' }, filterButtons)]),
        shown.length
          ? el('div', { class: 'fin-table-wrap' }, [el('table', { class: 'fin-table' }, [
            el('thead', {}, [el('tr', {}, [el('th', { text: 'Date' }), el('th', { text: 'What' }), el('th', { text: 'Type' }), el('th', { class: 'fin-table__amount', text: 'Amount' })])]),
            el('tbody', {}, shown.map(entryRow)),
          ])])
          : el('p', { class: 'field__hint', text: 'Nothing in this period yet.' }),
        ...(s.entries.length > shown.length && filter === 'all' ? [el('p', { class: 'field__hint', text: `Showing the newest ${shown.length} of ${s.entries.length}. Download the spreadsheet for all of them.` })] : []),
      ]),
      el('details', { class: 'fin-card' }, [el('summary', { class: 'fin-card__title', text: 'Payment fee rates' }), ratesForm(redraw)]),
    );
  }

  try {
    rows = await financeRows();
    paint();
  } catch (error) {
    body.replaceChildren(el('h1', { class: 'title', text: 'Finance' }), el('p', { class: 'message', role: 'alert', text: friendlyAuthError(error) }));
  }
  return [bar, tabs('admin-finance'), body, tabBar('profile')];
}
