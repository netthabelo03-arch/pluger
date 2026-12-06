// Admin: check and approve shops (ID, selfie, stock photo, a phone call with
// notes), and review products before shoppers see them.

import { adminSpecials } from './special.js';
import { allShops, setShopStatus, getChecks, saveCheckProgress, decideShop, productsToReview, reviewProduct, clearShopLook, photoUrl, videoUrl } from '../market/api.js';
import { SHOP_CHECKLIST, CALL_GUIDE, checklistComplete, brandsMentioned } from '../market/review.js';
import { categoryLabel, AUDIENCES } from '../market/catalog.js';
import { parseRand, formatRand } from '../market/money.js';
import { adminSalonPlans } from './salon.js';
import { productPhoto } from '../market/ui.js';
import { showPhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { isDemo } from '../auth/api.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';
import { designsToReview, reviewDesign, openReports, resolveReport } from '../community/api.js';
import { DESIGN_KINDS, PRIZE_SHARE } from '../community/rules.js';
import { adminStudioRounds, markStudioPrizePaid, studioPrizeMin, setStudioPrizeMin, setStudioPrize } from '../community/api.js';
import { adminOrders, refundShopOrder, adminPayouts, accountNumber, sendPayout, finishPayout, setIdName, adminProblems, decideProblem, launchStatus } from '../market/orders-api.js';
import { reasonLabel } from '../market/problems.js';
import { problemCard, messageThread } from './orders.js';
import { COMPANY, missingCompanyDetails } from '../legal/content.js';
import { launchChecks } from '../launch.js';
import { listTodos, addTodo, setTodoDone, removeTodo, checkTodo } from '../admin-todos.js';
import { SHOP_ORDER_STATUS, BANKS, orderNumber, namesMatch } from '../market/orders.js';
import { goLive, createInvite, listInvites, cancelInvite, userInformation, adminUsage, inviteUrl, inviteMessage, inviteState, usageLevel, sizeText, downloadJson, FREE_PLAN } from '../admin-tools.js';
import { adminTabCounts, refreshTabCounts } from '../admin-counts.js';
import { flaggedReviews, decideReview, starsText, adminProductReviews, decideProductReview, productReviewsToCheck } from '../market/reviews.js';

const TABS = [
  ['admin', '#/admin', 'Shops', 'shops'],
  ['admin-products', '#/admin/products', 'Products', 'products'],
  ['admin-designs', '#/admin/designs', 'Designs', 'designs'],
  ['admin-reports', '#/admin/reports', 'Reports', 'reports'],
  ['admin-money', '#/admin/money', 'Money', 'money'],
  ['admin-finance', '#/admin/finance', 'Finance', null],
  ['admin-people', '#/admin/people', 'People', 'people'],
  ['admin-launch', '#/admin/launch', 'Launch', 'launch'],
];

/** The admin tabs, each with how many items are waiting inside (filled in as they load). */
export function tabs(current) {
  const links = TABS.map(([id, href, name, key]) => {
    // Finance has nothing waiting in it, so it shows no number.
    const count = el('span', { class: 'chip-count', text: key ? '…' : '' });
    const link = el('a', { href, class: 'chip-link', ...(key ? { 'data-count': key } : {}) }, [`${name} `, count]);
    if (id === current) link.setAttribute('aria-current', 'true');
    return { link, count, key };
  });
  refreshTabCounts();
  adminTabCounts().then((counts) => {
    for (const { count, key } of links) {
      if (!key) continue;
      count.textContent = `(${counts[key] ?? 0})`;
      count.classList.toggle('chip-count--waiting', (counts[key] ?? 0) > 0);
    }
  }).catch(() => { for (const { count } of links) count.textContent = ''; });
  return el('nav', { class: 'chips', 'aria-label': 'Admin' }, links.map((l) => l.link));
}

export function locked(bar) {
  return [bar, el('h1', { class: 'title', text: 'Admins only' }), el('p', { class: 'lead', text: isDemo() ? 'In demo mode, sign up with an email starting with admin@ to try this screen.' : 'This screen is for Pluger admins.' }), tabBar('profile')];
}

function errorAfter(button, error) {
  button.parentElement.querySelector('.field__error')?.remove();
  button.parentElement.append(el('p', { class: 'field__error', role: 'alert', text: friendlyAuthError(error) }));
}

// ---------------------------------------------------------------- Shops

async function pendingShopCard(shop, session, redraw) {
  const checks = await getChecks(shop.id).catch(() => null);
  const ticks = { ...(checks?.checklist ?? {}) };

  const proof = checks
    ? el('div', { class: 'proof-grid' }, [['id_photo', 'ID'], ['selfie', 'Selfie with ID'], ['stock_photo', shop.kind === 'salon' ? 'Salon space + note' : 'Products + note']].map(([key, label]) => el('figure', { class: 'proof-grid__item' }, [
      !checks.urls?.[key] ? el('span', { class: 'photo__none', text: 'Missing' })
        : /\.(mp4|webm|mov)(\?|$)|#video$/i.test(String(checks[key] ?? '')) ? el('video', { src: checks.urls[key], controls: '', playsinline: '', preload: 'metadata', 'aria-label': label })
          : el('a', { href: checks.urls[key], target: '_blank', rel: 'noopener' }, [el('img', { src: checks.urls[key], alt: label })]),
      el('figcaption', { text: label }),
    ])))
    : el('p', { class: 'message message--warning', text: 'The seller has not sent their photos yet. They are asked to when they open Sell.' });

  // The name on the ID: payouts only go to a bank account in this name.
  const idName = el('input', { id: `${shop.id}-id-name`, class: 'input', autocomplete: 'off', placeholder: 'As printed on the ID' });
  idName.value = checks?.id_name ?? '';
  idName.disabled = !checks;
  idName.addEventListener('input', () => updateApprove());
  const approve = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Approve shop' });
  const decline = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Decline' });
  // A salon goes live only once its advert fee is paid (supabase/039_salon_signup.sql).
  const salonPaid = shop.kind !== 'salon' || (shop.plan_until && new Date(shop.plan_until) > new Date());
  function updateApprove() { approve.disabled = !checks || !checklistComplete(ticks) || idName.value.trim().split(/\s+/).length < 2 || !salonPaid; }

  const list = el('div', { class: 'stack' }, SHOP_CHECKLIST.map((item) => {
    const box = el('input', { type: 'checkbox', id: `${shop.id}-${item.id}`, class: 'check__box' });
    box.checked = ticks[item.id] === true;
    box.disabled = !checks;
    box.addEventListener('change', () => { ticks[item.id] = box.checked; updateApprove(); saveSoon(); });
    return el('label', { class: 'check', for: box.id }, [box, el('span', { class: 'check__label', text: item.label })]);
  }));

  // The call guide stays on screen while calling, with a box for notes.
  const notes = el('textarea', { id: `${shop.id}-notes`, class: 'input input--area', rows: '4', placeholder: 'What they sell, where it comes from, which courier, anything odd…' });
  notes.value = checks?.call_notes ?? '';
  notes.disabled = !checks;
  const saved = el('span', { class: 'field__hint', 'aria-live': 'polite' });
  let timer = null;
  function saveSoon() {
    if (!checks) return;
    clearTimeout(timer);
    saved.textContent = 'Saving…';
    timer = setTimeout(async () => {
      try {
        await saveCheckProgress(shop.id, { checklist: ticks, callNotes: notes.value });
        saved.textContent = 'Notes saved';
      } catch (error) {
        saved.textContent = friendlyAuthError(error);
      }
    }, 600);
  }
  notes.addEventListener('input', saveSoon);

  const call = el('div', { class: 'call-guide' }, [
    el('div', { class: 'call-guide__head' }, [
      el('b', { text: 'Phone call (about 2 minutes)' }),
      el('a', { href: `tel:${shop.phone}`, class: 'button button--quiet button--small', text: `Call ${showPhone(shop.phone)}` }),
    ]),
    el('ol', { class: 'call-guide__list' }, CALL_GUIDE.map((q) => el('li', { text: q }))),
    el('label', { for: notes.id, class: 'field__label', text: 'Call notes' }),
    notes,
    saved,
  ]);

  approve.addEventListener('click', () => whileBusy(approve, 'Approving…', async () => {
    try {
      clearTimeout(timer);
      await saveCheckProgress(shop.id, { checklist: ticks, callNotes: notes.value });
      await setIdName(shop.id, idName.value.trim().replace(/\s+/g, ' '));
      await decideShop(shop.id, 'approved', session.user.id);
      await redraw();
    } catch (error) { errorAfter(approve, error); }
  }));
  decline.addEventListener('click', () => whileBusy(decline, 'Declining…', async () => {
    try {
      if (checks) {
        clearTimeout(timer);
        await saveCheckProgress(shop.id, { checklist: ticks, callNotes: notes.value });
        await decideShop(shop.id, 'suspended', session.user.id);
      } else {
        await setShopStatus(shop.id, 'suspended');
      }
      await redraw();
    } catch (error) { errorAfter(decline, error); }
  }));
  updateApprove();

  return el('div', { class: 'admin-shop' }, [
    el('b', { class: 'admin-shop__name', text: shop.name }),
    ...(shop.invited ? [el('span', { class: 'status status--approved', text: 'Invited by you' })] : []),
    ...(shop.kind === 'salon' ? [el('span', { class: 'status status--pending', text: 'Salon' })] : []),
    el('span', { class: 'line__meta', text: `${shop.city} · ${showPhone(shop.phone)} · applied ${shop.created_at.slice(0, 10)}` }),
    ...(shop.kind === 'salon' ? [el('p', { class: salonPaid ? 'message message--success' : 'message message--warning' }, salonPaid
      ? ['Advert fee paid: you can approve it once the checks are done.']
      : ['Salon: it can only go live once its advert fee is paid. Choose its plan and mark it paid in ', el('a', { href: '#/admin/money', class: 'text-link', text: 'Money, Salon plans' }), '.'])] : []),
    el('p', { class: 'body-text', text: shop.about }),
    proof,
    call,
    el('div', { class: 'stack' }, [el('b', { text: 'Before approving' }), list]),
    el('div', { class: 'field' }, [el('label', { for: idName.id, class: 'field__label', text: 'Full name on the ID (first and last name)' }), idName, el('p', { class: 'field__hint', text: 'Payouts only go to a bank account in this name. Kept after the ID photos are deleted.' })]),
    el('div', { class: 'line__actions' }, [approve, decline]),
    el('p', { class: 'field__hint', text: 'Approving or declining deletes the ID photo, selfie and stock photo. Your checklist and call notes are kept.' }),
  ]);
}

async function decidedShopCard(shop, actions, redraw) {
  const checks = await getChecks(shop.id).catch(() => null);
  const buttons = actions.map(([status, text]) => {
    const button = el('button', { type: 'button', class: status === 'approved' ? 'button button--primary button--small' : 'button button--quiet button--small', text });
    button.addEventListener('click', () => whileBusy(button, '…', async () => {
      try {
        await setShopStatus(shop.id, status);
        await redraw();
      } catch (error) { errorAfter(button, error); }
    }));
    return button;
  });
  // The shop's logo and feature picture or video (chosen by the seller, not checked first): admins can remove them.
  const look = [shop.logo_path, shop.feature_kind === 'photo' ? shop.feature_path : null].filter(Boolean);
  const video = shop.feature_kind === 'video' ? shop.feature_path : null;
  if (look.length || video) {
    const clear = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Remove logo and feature' });
    clear.addEventListener('click', () => whileBusy(clear, '…', async () => {
      try { await clearShopLook(shop.id); await redraw(); } catch (error) { errorAfter(clear, error); }
    }));
    buttons.push(clear);
  }
  return el('div', { class: 'admin-shop' }, [
    el('b', { class: 'admin-shop__name' }, [el('a', { href: `#/shop/${shop.id}`, class: 'text-link', text: shop.name })]),
    el('span', { class: 'line__meta', text: `${shop.city} · ${showPhone(shop.phone)}${checks?.decided_at ? ` · checked ${checks.decided_at.slice(0, 10)}, ID photos deleted` : ''}` }),
    ...(checks?.call_notes ? [el('p', { class: 'body-text', text: `Call notes: ${checks.call_notes}` })] : []),
    ...(look.length || video ? [el('div', { class: 'admin-look' }, [
      ...look.map((path) => el('img', { src: photoUrl(path), alt: path === shop.logo_path ? 'Shop logo' : 'Shop feature picture' })),
      ...(video ? [el('video', { src: videoUrl(video), controls: '', muted: '', preload: 'metadata', 'aria-label': 'Shop video' })] : []),
    ])] : []),
    el('div', { class: 'line__actions' }, buttons),
  ]);
}

export async function renderAdmin({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });
  const head = el('div');

  async function draw() {
    const [shops, products] = await Promise.all([allShops(), productsToReview()]);
    const pending = shops.filter((s) => s.status === 'pending').sort((a, b) => Number(Boolean(b.invited)) - Number(Boolean(a.invited)));
    head.replaceChildren(tabs('admin'));
    const sections = [
      { title: 'Waiting for approval', list: pending, card: (s) => pendingShopCard(s, session, draw) },
      { title: 'Live', list: shops.filter((s) => s.status === 'approved' && !s.demo), card: (s) => decidedShopCard(s, [['suspended', 'Suspend']], draw) },
      { title: 'Demo shops', list: shops.filter((s) => s.demo), card: (s) => decidedShopCard(s, [], draw) },
      { title: 'Suspended or declined', list: shops.filter((s) => s.status === 'suspended' && !s.demo), card: (s) => decidedShopCard(s, [['approved', 'Restore']], draw) },
    ];
    body.replaceChildren(...await Promise.all(sections.map(async (section) => el('section', { class: 'stack' }, [
      el('h2', { class: 'section-title', text: `${section.title} (${section.list.length})` }),
      ...(section.list.length ? await Promise.all(section.list.map(section.card)) : [el('p', { class: 'lead', text: 'None.' })]),
    ]))));
  }

  await draw();
  return [bar, el('h1', { class: 'title', text: 'Admin' }), head, body, tabBar('profile')];
}

// ---------------------------------------------------------------- Products

function productReviewCard(product, redraw) {
  const brands = brandsMentioned(product.title, product.description);
  const note = el('textarea', { id: `${product.id}-note`, class: 'input input--area', rows: '2', placeholder: 'If rejecting: what must the seller fix?' });
  const message = messageBox();
  const approve = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Approve' });
  const reject = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Reject' });
  approve.addEventListener('click', () => whileBusy(approve, '…', async () => {
    try { await reviewProduct(product.id, 'approved', ''); await redraw(); } catch (error) { message.show(friendlyAuthError(error)); }
  }));
  reject.addEventListener('click', () => whileBusy(reject, '…', async () => {
    if (note.value.trim().length < 5) { message.show('Say what the seller must fix, so they can correct it.'); note.focus(); return; }
    try { await reviewProduct(product.id, 'rejected', note.value.trim()); await redraw(); } catch (error) { message.show(friendlyAuthError(error)); }
  }));
  const audience = AUDIENCES.find((a) => a.id === product.audience)?.name;
  return el('div', { class: 'admin-shop' }, [
    el('div', { class: 'review-photos' }, (product.photos?.length ? product.photos : ['']).map((path, i) => productPhoto(path, `${product.title}, photo ${i + 1}`))),
    el('b', { class: 'admin-shop__name', text: product.title }),
    el('span', { class: 'line__meta', text: `${categoryLabel(product)}${audience ? ` · ${audience}` : ''} · ${formatRand(product.price_cents)} · ${product.stock} in stock` }),
    el('span', { class: 'line__meta', text: `${product.shop?.name ?? ''} (${product.shop?.status === 'approved' ? 'live shop' : 'shop not approved yet'})` }),
    ...(brands.length ? [el('p', { class: 'message message--warning', text: `Mentions ${brands.map((b) => b.toUpperCase()).join(', ')}. Ask the seller for an invoice or reseller letter before approving.` })] : []),
    el('p', { class: 'body-text', text: product.description }),
    el('label', { for: note.id, class: 'field__label', text: 'Note to seller' }),
    note,
    message.node,
    el('div', { class: 'line__actions' }, [approve, reject]),
  ]);
}

export async function renderAdminProducts({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });
  const head = el('div');

  async function draw() {
    const [shops, products] = await Promise.all([allShops(), productsToReview()]);
    head.replaceChildren(tabs('admin-products'));
    body.replaceChildren(...(products.length
      ? [el('p', { class: 'lead', text: 'Check the photos are real and match the description, the price makes sense, and no big brand is being faked.' }), ...products.map((p) => productReviewCard(p, draw))]
      : [el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text: 'Nothing to review. New products and changed listings show up here.' })])]));
  }

  await draw();
  return [bar, el('h1', { class: 'title', text: 'Admin' }), head, body, tabBar('profile')];
}

// ---------------------------------------------------------------- Studio designs

function designReviewCard(design, redraw) {
  const note = el('textarea', { id: `${design.id}-note`, class: 'input input--area', rows: '2', placeholder: 'If rejecting: what must the designer fix?' });
  const message = messageBox();
  const actions = [];
  const act = (text, status, primary, needsNote = false) => {
    const button = el('button', { type: 'button', class: primary ? 'button button--primary button--small' : 'button button--quiet button--small', text });
    button.addEventListener('click', () => whileBusy(button, '…', async () => {
      if (needsNote && note.value.trim().length < 5) { message.show('Say what the designer must fix.'); note.focus(); return; }
      try { await reviewDesign(design.id, status, note.value.trim()); await redraw(); } catch (error) { message.show(friendlyAuthError(error)); }
    }));
    actions.push(button);
  };
  if (design.status === 'pending') { act('Open for votes', 'open', true); act('Reject', 'rejected', false, true); }
  else { act('Take out of the vote', 'rejected', false, true); }
  const kind = DESIGN_KINDS.find((k) => k.id === design.kind)?.name ?? '';
  return el('div', { class: 'admin-shop' }, [
    el('img', { class: 'design__image design__image--large', src: design.image, alt: design.title }),
    el('b', { class: 'admin-shop__name', text: design.title }),
    el('span', { class: 'line__meta', text: `${kind} · by ${design.designer_name} · ${design.status === 'pending' ? 'waiting for review' : `in the monthly vote · ${design.votes} vote${design.votes === 1 ? '' : 's'}`}` }),
    el('p', { class: 'body-text', text: design.about }),
    el('p', { class: 'field__hint', text: 'Check it is original: no copied logos or artwork from other brands.' }),
    note,
    message.node,
    el('div', { class: 'line__actions' }, actions),
  ]);
}

export async function renderAdminDesigns({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });
  async function draw() {
    const designs = await designsToReview();
    const pending = designs.filter((d) => d.status === 'pending');
    const open = designs.filter((d) => d.status === 'open').sort((a, b) => b.votes - a.votes);
    body.replaceChildren(
      el('h2', { class: 'section-title', text: `Waiting for review (${pending.length})` }),
      ...(pending.length ? pending.map((d) => designReviewCard(d, draw)) : [el('p', { class: 'lead', text: 'None.' })]),
      el('h2', { class: 'section-title', text: `Open for votes (${open.length})` }),
      ...(open.length ? open.map((d) => designReviewCard(d, draw)) : [el('p', { class: 'lead', text: 'None.' })]),
    );
  }
  await draw();
  return [bar, el('h1', { class: 'title', text: 'Admin' }), tabs('admin-designs'), body, tabBar('profile')];
}

// ---------------------------------------------------------------- Reports

export async function renderAdminReports({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });
  const head = el('div');
  const kinds = { design: 'Design', crew: 'Crew', route: 'Route' };
  async function draw() {
    const [problems, reports, flagged, itemReviews] = await Promise.all([adminProblems(), openReports(), flaggedReviews().catch(() => []), adminProductReviews().catch(() => [])]);
    head.replaceChildren(tabs('admin-reports'));
    const openProblems = problems.filter((p) => p.status === 'open')
      .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
    const problemCards = openProblems.map((pr) => {
      const part = pr.part ?? {};
      const d = part.order?.delivery ?? {};
      const note = el('input', { class: 'input', placeholder: 'Your decision, shown to buyer and seller', 'aria-label': `Decision for ${orderNumber(part.order_id ?? '')}` });
      const message = messageBox();
      const decide = (outcome, button) => whileBusy(button, '…', async () => {
        if (note.value.trim().length < 5) { message.show('Write your decision first (it is shown to both).'); note.focus(); return; }
        try { await decideProblem(pr.id, outcome, note.value.trim()); await draw(); } catch (error) { message.show(friendlyAuthError(error)); }
      });
      const refund = el('button', { type: 'button', class: 'button button--primary button--small', text: `Refund ${formatRand((part.items_cents ?? 0) + (part.delivery_cents ?? 0))}` });
      refund.addEventListener('click', () => decide('refund', refund));
      const close = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Close, pay the seller' });
      close.addEventListener('click', () => decide('reject', close));
      const waitedDays = Math.floor((Date.now() - Date.parse(pr.created_at)) / 86400000);
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${orderNumber(part.order_id ?? '')} · ${part.shop?.name ?? 'Shop'} · ${reasonLabel(pr.reason)}` }),
        el('span', { class: 'line__meta', text: `${SHOP_ORDER_STATUS[part.status]?.tag ?? part.status}${part.tracking ? ` · ${part.courier} ${part.tracking}` : ''} · open ${waitedDays} day${waitedDays === 1 ? '' : 's'}${waitedDays >= 5 ? ' (decide now: 5 business days promised)' : ''}` }),
        el('span', { class: 'line__meta', text: `Buyer ${part.order?.buyer_email ?? ''}${d.phone ? ` · ${showPhone(d.phone)}` : ''} · Seller ${part.shop?.phone ? showPhone(part.shop.phone) : ''}` }),
        problemCard(pr, 'admin'),
        messageThread({ ...part, messages: part.messages ?? [] }, 'admin', session.user.id, () => draw(), part.shop?.name),
        ...(pr.seller_reply ? [] : [el('p', { class: 'field__hint', text: 'The seller has not answered yet. Call them if it has been 2 business days.' })]),
        note,
        message.node,
        el('div', { class: 'line__actions' }, [refund, close]),
        el('p', { class: 'field__hint', text: pr.reason === 'changed_mind' ? 'Changed mind: refund once the item is back with the seller, unused. The buyer pays to send it back.' : 'Refund records it, takes it off the seller’s wallet and restocks. Return the money in the PayFast or Paystack dashboard.' }),
      ]);
    });

    const reportCards = reports.map((r) => {
      const hide = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Hide it' });
      const keep = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Keep it' });
      for (const [button, hidden] of [[hide, true], [keep, false]]) {
        button.addEventListener('click', () => whileBusy(button, '…', async () => {
          try { await resolveReport(r.kind, r.item_id, hidden); await draw(); } catch (error) { errorAfter(button, error); }
        }));
      }
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${kinds[r.kind]}: ${r.title}` }),
        el('span', { class: 'line__meta', text: `${r.count} report${r.count === 1 ? '' : 's'}${r.hidden ? ' · hidden automatically after 3 reports' : ''}` }),
        el('p', { class: 'body-text', text: [...new Set(r.reasons)].join(', ') }),
        el('div', { class: 'line__actions' }, [hide, keep]),
      ]);
    });
    const reviewCards = flagged.map((r) => {
      const hide = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Hide review' });
      const keep = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Keep it' });
      for (const [button, hidden] of [[hide, true], [keep, false]]) {
        button.addEventListener('click', () => whileBusy(button, '…', async () => {
          try { await decideReview(r.id, hidden); await draw(); } catch (error) { errorAfter(button, error); }
        }));
      }
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${r.shop_name} · ${starsText(r.stars)} · ${String(r.created_at).slice(0, 10)}` }),
        el('p', { class: 'body-text', text: r.comment || '(no comment, stars only)' }),
        ...(r.seller_reply ? [el('p', { class: 'line__meta', text: `Seller answered: ${r.seller_reply}` })] : []),
        el('p', { class: 'message message--warning', text: `Seller says: ${r.flag_reason}` }),
        el('div', { class: 'line__actions' }, [hide, keep]),
        el('p', { class: 'field__hint', text: 'Hide only reviews that are abusive, about something else, or clearly false. A low score on its own is not a reason.' }),
      ]);
    });
    const toCheck = productReviewsToCheck(itemReviews);
    const productReviewCard = (r, { check }) => {
      const hide = el('button', { type: 'button', class: `button ${check ? 'button--primary' : 'button--quiet'} button--small`, text: r.hidden ? 'Show it again' : 'Hide review' });
      hide.addEventListener('click', () => whileBusy(hide, '…', async () => {
        try { await decideProductReview(r.id, !r.hidden); refreshTabCounts(); await draw(); } catch (error) { errorAfter(hide, error); }
      }));
      const keep = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Keep it' });
      keep.addEventListener('click', () => whileBusy(keep, '…', async () => {
        try { await decideProductReview(r.id, false); refreshTabCounts(); await draw(); } catch (error) { errorAfter(keep, error); }
      }));
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name' }, [el('a', { href: `#/product/${r.product_id}`, class: 'text-link', text: r.product_title }), ` · ${r.shop_name}`]),
        el('span', { class: 'line__meta', text: `${starsText(r.stars)} · ${r.reviewer_name} · ${String(r.created_at).slice(0, 10)}${r.hidden ? ' · hidden' : ''}` }),
        el('p', { class: 'body-text', text: r.comment || '(no comment, stars only)' }),
        el('div', { class: 'line__actions' }, check ? [hide, keep] : [hide]),
      ]);
    };
    const recent = itemReviews.filter((r) => !toCheck.includes(r)).slice(0, 30);
    body.replaceChildren(
      el('section', { class: 'stack' }, [
        el('h2', { class: 'section-title', text: `Order disputes (${openProblems.length})` }),
        ...(problemCards.length ? problemCards : [el('p', { class: 'lead', text: 'None. Buyers report problems from their order; the seller\u2019s money is held until you decide.' })]),
      ]),
      el('section', { class: 'stack' }, [
        el('h2', { class: 'section-title', text: `Reviews flagged by sellers (${flagged.length})` }),
        ...(reviewCards.length ? reviewCards : [el('p', { class: 'lead', text: 'None. Sellers can flag a review they think is unfair; you decide whether to hide it.' })]),
      ]),
      el('section', { class: 'stack' }, [
        el('h2', { class: 'section-title', text: `Product reviews to check (${toCheck.length})` }),
        el('p', { class: 'field__hint', text: '1 and 2 star product reviews wait here. Keep them unless they are abusive, about something else, or clearly false; a low score on its own is not a reason to hide.' }),
        ...(toCheck.length ? toCheck.map((r) => productReviewCard(r, { check: true })) : [el('p', { class: 'lead', text: 'None waiting.' })]),
        el('details', { class: 'admin-more' }, [
          el('summary', { text: `Recent product reviews (${recent.length})` }),
          el('div', { class: 'stack' }, recent.length ? recent.map((r) => productReviewCard(r, { check: false })) : [el('p', { class: 'lead', text: 'No product reviews yet.' })]),
        ]),
      ]),
      el('section', { class: 'stack' }, [
        el('h2', { class: 'section-title', text: `Reported designs, crews and routes (${reports.length})` }),
        ...(reportCards.length ? reportCards : [el('p', { class: 'lead', text: 'None. Members can report designs, crews and routes; 3 reports hide an item until you decide.' })]),
      ]),
    );
  }
  await draw();
  return [bar, el('h1', { class: 'title', text: 'Admin' }), head, body, tabBar('profile')];
}

// ---------------------------------------------------------------- Money: refunds and payouts

export async function renderAdminMoney({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const body = el('div', { class: 'stack stack--wide' });

  async function draw() {
    const [orders, payouts, rounds, prizeMin] = await Promise.all([adminOrders(), adminPayouts(), adminStudioRounds().catch(() => []), studioPrizeMin().catch(() => 25000)]);
    const waiting = payouts.filter((p) => ['requested', 'sending'].includes(p.status));

    const payoutCards = waiting.map((p) => {
      const message = messageBox();
      const bankName = BANKS.find((b) => b.code === p.bank?.bank_code)?.name ?? '';
      const matches = p.bank && p.id_name ? namesMatch(p.bank.holder, p.id_name) : false;
      const show = el('button', { type: 'button', class: 'text-button', text: 'Show account number' });
      show.addEventListener('click', () => whileBusy(show, '…', async () => {
        try { show.replaceWith(el('b', { text: await accountNumber(p.shop_id) })); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      const send = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Send with Paystack' });
      send.addEventListener('click', () => whileBusy(send, 'Sending…', async () => {
        try { await sendPayout(p.id); await draw(); } catch (error) { message.show(error?.message ?? friendlyAuthError(error)); }
      }));
      const paid = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'I paid it by EFT' });
      paid.disabled = !matches;
      paid.addEventListener('click', () => whileBusy(paid, '…', async () => {
        try { await finishPayout(p.id, true); await draw(); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      const failed = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Failed' });
      failed.addEventListener('click', () => whileBusy(failed, '…', async () => {
        try { await finishPayout(p.id, false, 'Bank rejected the payment'); await draw(); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${p.shop?.name ?? 'Shop'} · ${formatRand(p.amount)}` }),
        el('span', { class: 'line__meta', text: `Asked ${p.created_at.slice(0, 10)}${p.status === 'sending' ? ' · sending' : ''}` }),
        p.bank ? el('span', { class: 'line__meta' }, [`${bankName} \u2022\u2022\u2022\u2022 ${p.bank.last4} · ${p.bank.holder} · `, show]) : el('span', { class: 'field__error', text: 'No bank account saved.' }),
        el('p', { class: matches ? 'message message--success' : 'message message--warning', text: p.id_name ? (matches ? `Account name matches the ID name (${p.id_name}).` : `Account name "${p.bank?.holder ?? ''}" does not match the ID name "${p.id_name}". Do not pay until it does.`) : 'No ID name on record. Add it on the shop check before paying.' }),
        message.node,
        el('div', { class: 'line__actions' }, [send, paid, failed]),
      ]);
    });

    const refundable = orders.flatMap((o) => o.parts.filter((part) => ['paid', 'shipped', 'delivered'].includes(part.status)).map((part) => ({ order: o, part })));
    const refundCards = refundable.slice(0, 50).map(({ order, part }) => {
      const note = el('input', { class: 'input', placeholder: 'Why? e.g. parcel never arrived', 'aria-label': `Refund reason for ${orderNumber(order.id)}` });
      const message = messageBox();
      const refund = el('button', { type: 'button', class: 'button button--quiet button--small', text: `Refund ${formatRand(part.items_cents + part.delivery_cents)}` });
      refund.addEventListener('click', () => whileBusy(refund, '…', async () => {
        if (note.value.trim().length < 5) { message.show('Say why you are refunding.'); note.focus(); return; }
        try { await refundShopOrder(part.id, note.value.trim()); await draw(); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: `${orderNumber(order.id)} · ${part.shop?.name ?? ''}` }),
        el('span', { class: 'line__meta', text: `${SHOP_ORDER_STATUS[part.status].tag} · ${order.buyer_email} · ${order.method}` }),
        note,
        message.node,
        refund,
        el('p', { class: 'field__hint', text: 'This records the refund, takes it off the seller\u2019s wallet and puts the stock back. Return the money to the buyer in the PayFast or Paystack dashboard.' }),
      ]);
    });

    const sold = orders.filter((o) => o.status === 'paid').reduce((s, o) => s + o.total_cents, 0);
    const commission = orders.flatMap((o) => o.parts).filter((p) => p.status !== 'refunded').reduce((s, p) => s + p.commission_cents, 0);
    body.replaceChildren(
      el('div', { class: 'money-tiles' }, [
        el('div', { class: 'money-tile' }, [el('span', { class: 'money-tile__label', text: 'Paid orders' }), el('b', { class: 'money-tile__value', text: formatRand(sold) }), el('span', { class: 'money-tile__note', text: `${orders.filter((o) => o.status === 'paid').length} orders` })]),
        el('div', { class: 'money-tile' }, [el('span', { class: 'money-tile__label', text: 'Pluger\u2019s 14%' }), el('b', { class: 'money-tile__value', text: formatRand(commission) }), el('span', { class: 'money-tile__note', text: 'Before payment fees and Studio prizes' })]),
      ]),
      el('p', { class: 'field__hint' }, ['Order disputes from buyers are under ', el('a', { href: '#/admin/reports', class: 'text-link', text: 'Reports' }), '.']),
      el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: `Payouts to send (${waiting.length})` }), ...(payoutCards.length ? payoutCards : [el('p', { class: 'lead', text: 'None.' })])]),
      el('section', { class: 'stack' }, [
        el('h2', { class: 'section-title', text: `Studio prizes to pay (${rounds.filter((r) => r.design_id && r.prize_cents > 0 && !r.paid_at).length})` }),
        el('p', { class: 'field__hint', text: `Each month's winning designer earns ${PRIZE_SHARE * 100}% of Pluger's commission on orders delivered that month, but never less than the minimum below. You can change an unpaid prize. Pay them, then mark it paid.` }),
        (() => {
          const amount = el('input', { class: 'input', inputmode: 'decimal', value: (prizeMin / 100).toFixed(2), 'aria-label': 'Minimum prize in rand' });
          const saveMin = el('button', { type: 'submit', class: 'button button--quiet button--small', text: 'Save minimum' });
          const form = el('form', { class: 'prize-row' }, [el('label', { class: 'field__label', text: 'Minimum prize (R)' }), amount, saveMin]);
          form.addEventListener('submit', (event) => {
            event.preventDefault();
            const cents = parseRand(amount.value);
            if (cents === null) { errorAfter(saveMin, { message: 'Enter an amount in rand, like 250.' }); return; }
            whileBusy(saveMin, '…', async () => { try { await setStudioPrizeMin(cents); await draw(); } catch (error) { errorAfter(saveMin, error); } });
          });
          return form;
        })(),
        ...(rounds.length ? rounds.map((r) => {
          const paid = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Mark as paid' });
          paid.addEventListener('click', () => whileBusy(paid, '…', async () => { try { await markStudioPrizePaid(r.month); refreshTabCounts(); await draw(); } catch (error) { errorAfter(paid, error); } }));
          const month = new Date(r.month).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' });
          return el('div', { class: 'admin-shop' }, [
            el('b', { class: 'admin-shop__name', text: r.design_id ? `${month}: ${r.title} by ${r.designer_name}` : `${month}: no winner (no votes)` }),
            el('span', { class: 'line__meta', text: `${r.votes} votes · Pluger's commission ${formatRand(r.commission_cents)} · prize ${formatRand(r.prize_cents)}${r.paid_at ? ` · paid ${String(r.paid_at).slice(0, 10)}` : ''}` }),
            ...(r.design_id && !r.paid_at ? [(() => {
              const amount = el('input', { class: 'input', inputmode: 'decimal', value: (r.prize_cents / 100).toFixed(2), 'aria-label': `Prize for ${month} in rand` });
              const change = el('button', { type: 'submit', class: 'button button--quiet button--small', text: 'Change prize' });
              const form = el('form', { class: 'prize-row' }, [amount, change, ...(r.prize_cents > 0 ? [paid] : [])]);
              form.addEventListener('submit', (event) => {
                event.preventDefault();
                const cents = parseRand(amount.value);
                if (cents === null) { errorAfter(change, { message: 'Enter an amount in rand, like 250.' }); return; }
                whileBusy(change, '…', async () => { try { await setStudioPrize(r.month, cents); refreshTabCounts(); await draw(); } catch (error) { errorAfter(change, error); } });
              });
              return form;
            })()] : []),
          ]);
        }) : [el('p', { class: 'lead', text: 'No monthly votes closed yet. The first closes at midnight at the end of this month.' })]),
      ]),
      await adminSalonPlans(),
      el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: 'Refunds' }), ...(refundCards.length ? refundCards : [el('p', { class: 'lead', text: 'No paid orders yet.' })])]),
    );
  }

  await draw();
  return [bar, el('h1', { class: 'title', text: 'Admin' }), tabs('admin-money'), body, tabBar('profile')];
}

// ---------------------------------------------------------------- Launch checklist

export async function renderAdminLaunch({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  let status;
  try { status = await launchStatus(); } catch (error) { status = { error: friendlyAuthError(error) }; }
  const checks = launchChecks({ status, missing: missingCompanyDetails(COMPANY), reviewed: COMPANY.reviewed, origin: window.location.origin });
  const done = checks.filter((c) => c.ok).length;
  return [
    bar,
    el('h1', { class: 'title', text: 'Admin' }),
    tabs('admin-launch'),
    await todoSection(),
    goLiveSection(status, checks),
    await adminSpecials(),
    await (await import('./advert.js')).adminAdverts(),
    await (await import('./shoes.js')).adminRewards(),
    await usageSection(),
    el('h2', { class: 'section-title', text: 'Launch checklist' }),
    el('p', { class: 'lead', text: `Ready for the pilot: ${done} of ${checks.length}. Read live from the database each time you open this page.` }),
    ...(status.error ? [el('p', { class: 'message message--error', role: 'alert', text: status.error })] : []),
    el('ol', { class: 'checklist' }, checks.map((c) => el('li', { class: `checklist__item checklist__item--${c.ok ? 'ok' : 'todo'}` }, [
      el('span', { class: 'checklist__mark', 'aria-label': c.ok ? 'Done' : 'To do', text: c.ok ? '✓' : '!' }),
      el('span', { class: 'checklist__body' }, [el('b', { text: c.title }), el('span', { class: 'checklist__hint', text: c.ok ? c.done : c.todo })]),
    ]))),
    tabBar('profile'),
  ];
}

/** My to-do list: notes only admins see, ticked off as they go. */
async function todoSection() {
  const box = el('section', { class: 'stack todo' });
  const message = messageBox();
  async function draw() {
    let todos = [];
    try { todos = await listTodos(); } catch (e) { message.show(friendlyAuthError(e)); }
    const open = todos.filter((t) => !t.done).length;
    const rows = todos.map((t) => {
      const box2 = el('input', { type: 'checkbox', id: `todo-${t.id}`, class: 'check__box' });
      box2.checked = t.done;
      box2.addEventListener('change', async () => {
        try { await setTodoDone(t.id, box2.checked); await draw(); } catch (e) { box2.checked = !box2.checked; message.show(friendlyAuthError(e)); }
      });
      const remove = el('button', { type: 'button', class: 'todo__remove', 'aria-label': `Delete: ${t.text}`, text: '×' });
      remove.addEventListener('click', async () => {
        try { await removeTodo(t.id); await draw(); } catch (e) { message.show(friendlyAuthError(e)); }
      });
      return el('li', { class: `todo__item${t.done ? ' todo__item--done' : ''}` }, [
        el('label', { class: 'check', for: `todo-${t.id}` }, [box2, el('span', { class: 'check__label', text: t.text })]),
        remove,
      ]);
    });
    const input = el('input', { class: 'input', id: 'todo-new', placeholder: 'Add a to-do…', maxlength: '300', autocomplete: 'off' });
    const add = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Add' });
    const form = el('form', { class: 'todo__add', novalidate: '' }, [el('label', { class: 'visually-hidden', for: 'todo-new', text: 'New to-do' }), input, add]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const check = checkTodo(input.value);
      if (!check.ok) { message.show(check.error); return; }
      whileBusy(add, '…', async () => {
        try { await addTodo(check.value); message.clear(); await draw(); document.getElementById('todo-new')?.focus(); } catch (e) { message.show(friendlyAuthError(e)); }
      });
    });
    box.replaceChildren(
      el('h2', { class: 'section-title', text: `My to-do list (${open} open)` }),
      el('p', { class: 'field__hint', text: 'Only admins see this. Tick things off as you go.' }),
      el('ul', { class: 'todo__list' }, rows),
      form,
      message.node,
    );
  }
  await draw();
  return box;
}

// ---------------------------------------------------------------- Go live

/** Required before going live: everything on the checklist except the demo shops (the switch hides those). */
function goLiveSection(status, checks) {
  const box = el('section', { class: 'stack go-live' });
  const message = messageBox();
  const live = Boolean(status?.live_at) && status?.test_payments === false;
  const blocking = checks.filter((c) => !c.ok && c.id !== 'demo' && c.id !== 'test');
  const button = el('button', { type: 'button', class: live ? 'button button--quiet' : 'button button--primary', text: live ? 'Back to testing' : 'Go live' });
  const sure = el('input', { type: 'checkbox', id: 'go-live-sure', class: 'check__box' });
  button.disabled = !live && (blocking.length > 0 || !sure.checked);
  sure.addEventListener('change', () => { button.disabled = !live && (blocking.length > 0 || !sure.checked); });
  button.addEventListener('click', () => whileBusy(button, live ? 'Switching back…' : 'Going live…', async () => {
    try {
      await goLive(!live);
      window.location.reload();
    } catch (error) { message.show(friendlyAuthError(error)); }
  }));
  box.append(
    el('h2', { class: 'section-title', text: live ? 'Pluger is live' : 'Go live' }),
    el('p', { class: 'lead', text: live
      ? `Live since ${new Date(status.live_at).toLocaleString('en-ZA', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}. Test payments are off and the demo shops are hidden.`
      : 'One switch: hides the demo shops and turns off test payments, so only real sellers and real payments remain. You can switch back while testing.' }),
    ...(live ? [] : [
      blocking.length
        ? el('div', { class: 'message message--warning' }, [el('b', { text: `Finish these first (${blocking.length}):` }), el('ul', { class: 'plain-list' }, blocking.map((c) => el('li', { text: c.title })))])
        : el('p', { class: 'message message--success', text: 'Everything needed is ready.' }),
      el('label', { class: 'check', for: sure.id }, [sure, el('span', { class: 'check__label', text: 'I tested a real payment and a payout, and the company details are checked.' })]),
    ]),
    message.node,
    button,
  );
  return box;
}

// ---------------------------------------------------------------- Usage

async function usageSection() {
  let u;
  try { u = await adminUsage(); } catch (error) {
    return el('section', { class: 'stack' }, [el('h2', { class: 'section-title', text: 'Usage' }), el('p', { class: 'message message--error', text: friendlyAuthError(error) })]);
  }
  const meter = (label, used, limit, text) => {
    const level = usageLevel(used, limit);
    return el('div', { class: 'meter' }, [
      el('div', { class: 'meter__head' }, [el('b', { text: label }), el('span', { class: 'line__meta', text: `${text} (${level.percent}%)` })]),
      el('div', { class: `meter__bar meter__bar--${level.tone}`, role: 'progressbar', 'aria-valuemin': '0', 'aria-valuemax': '100', 'aria-valuenow': String(level.percent), 'aria-label': label }, [el('span', { style: `width:${Math.max(2, level.percent)}%` })]),
    ]);
  };
  return el('section', { class: 'stack' }, [
    el('h2', { class: 'section-title', text: 'Usage on the free plan' }),
    meter('Database', u.database_bytes, FREE_PLAN.databaseBytes, `${sizeText(u.database_bytes)} of 500 MB`),
    meter('Photos', u.storage_bytes, FREE_PLAN.storageBytes, `${sizeText(u.storage_bytes)} of 1 GB, ${u.photos} photo${u.photos === 1 ? '' : 's'}`),
    meter('Active people (30 days)', u.active_30_days, FREE_PLAN.activeUsers, `${u.active_30_days} of 50 000 (${u.accounts} accounts)`),
    el('p', { class: 'line__meta', text: `${u.shops} real shop${u.shops === 1 ? '' : 's'} live · ${u.products} real product${u.products === 1 ? '' : 's'} · ${u.paid_orders} paid order${u.paid_orders === 1 ? '' : 's'}` }),
    el('p', { class: 'field__hint' }, [
      'Data sent out (egress, 5 GB a month) is only shown in Supabase. It counts every project on the account together: ',
      el('a', { href: 'https://supabase.com/dashboard/org/_/usage', class: 'text-link', target: '_blank', rel: 'noopener', text: 'open Supabase usage' }),
      '.',
    ]),
  ]);
}

// ---------------------------------------------------------------- People: invites and information requests

export async function renderAdminPeople({ session }) {
  const { profile, admin } = await loadViewer(session);
  const bar = topBar({ profile, session });
  if (!admin) return locked(bar);
  const head = el('div');
  const invites = el('section', { class: 'stack' });

  async function drawInvites(fresh = null) {
    head.replaceChildren(tabs('admin-people'));
    let list = [];
    const message = messageBox();
    try { list = await listInvites(); } catch (error) { message.show(friendlyAuthError(error)); }
    const name = el('input', { id: 'invite-name', class: 'input', maxlength: '80', autocomplete: 'off', placeholder: 'Like "Thandi, Kasi Kicks"' });
    const make = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Make invite link' });
    const form = el('form', { class: 'todo__add', novalidate: '' }, [el('label', { class: 'visually-hidden', for: name.id, text: 'Who is the invite for?' }), name, make]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      whileBusy(make, '…', async () => {
        try { const token = await createInvite(name.value); await drawInvites({ token, name: name.value.trim() }); } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    const shareBox = (token, who) => {
      const url = inviteUrl(token);
      const copy = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Copy link' });
      copy.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; } catch { copy.textContent = 'Select and copy the link'; }
      });
      return el('div', { class: 'message message--success' }, [
        el('b', { text: `Invite for ${who}` }),
        el('p', { class: 'invite-link', text: url }),
        el('div', { class: 'line__actions' }, [
          copy,
          el('a', { class: 'button button--quiet button--small', href: `https://wa.me/?text=${encodeURIComponent(inviteMessage(who, url))}`, target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
        ]),
      ]);
    };
    const rows = list.map((i) => {
      const cancel = el('button', { type: 'button', class: 'text-button', text: 'Cancel' });
      cancel.addEventListener('click', () => whileBusy(cancel, '…', async () => {
        try { await cancelInvite(i.token); await drawInvites(); } catch (error) { message.show(friendlyAuthError(error)); }
      }));
      const open = !i.used_at && Date.parse(i.expires_at) >= Date.now();
      const show = el('button', { type: 'button', class: 'text-button', text: 'Show link' });
      const holder = el('div');
      show.addEventListener('click', () => { holder.replaceChildren(shareBox(i.token, i.name)); show.remove(); });
      return el('div', { class: 'admin-shop' }, [
        el('b', { class: 'admin-shop__name', text: i.name }),
        el('span', { class: 'line__meta', text: `${inviteState(i)} · made ${String(i.created_at).slice(0, 10)}` }),
        ...(open ? [el('div', { class: 'line__actions' }, [show, cancel]), holder] : []),
      ]);
    });
    invites.replaceChildren(
      el('h2', { class: 'section-title', text: `Seller invites (${list.length})` }),
      el('p', { class: 'field__hint', text: 'Make a personal link for a seller you trust. They sign up or log in with it, and their shop is marked "Invited by you" and shown first under Shops. Pluger still checks their ID and calls them. Each link works once, for 30 days.' }),
      ...(fresh ? [shareBox(fresh.token, fresh.name)] : []),
      form,
      message.node,
      ...rows,
    );
  }

  const email = el('input', { id: 'info-email', class: 'input', type: 'email', autocomplete: 'off', placeholder: 'Their account email' });
  const get = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Download their information' });
  const infoMessage = messageBox();
  const infoForm = el('form', { class: 'todo__add', novalidate: '' }, [el('label', { class: 'visually-hidden', for: email.id, text: 'Account email' }), email, get]);
  infoForm.addEventListener('submit', (event) => {
    event.preventDefault();
    infoMessage.clear();
    whileBusy(get, 'Preparing…', async () => {
      try {
        const data = await userInformation(email.value.trim());
        downloadJson(data, `pluger-information-${email.value.trim().replace(/[^\w.-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`);
        infoMessage.show('Downloaded. Email the file to the person from the support address within 30 days of their request. This download is logged.', 'success');
      } catch (error) { infoMessage.show(friendlyAuthError(error)); }
    });
  });

  await drawInvites();
  return [
    bar,
    el('h1', { class: 'title', text: 'Admin' }),
    head,
    invites,
    el('section', { class: 'stack' }, [
      el('h2', { class: 'section-title', text: 'Information requests' }),
      el('p', { class: 'field__hint', text: 'When someone emails asking for a copy of their information (their right under POPIA), check the email comes from their account address, then download it here and send it to them.' }),
      infoForm,
      infoMessage.node,
    ]),
    tabBar('profile'),
  ];
}
