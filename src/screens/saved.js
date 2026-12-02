// #/saved: products I saved for later and shops I follow.

import { getProductsById, getShop } from '../market/api.js';
import { isLive } from '../market/catalog.js';
import { savedIds, setSaved, followedIds } from '../market/saved.js';
import { productGrid } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { topBar, tabBar } from '../shell.js';
import { el, whileBusy } from '../dom.js';

export async function renderSaved({ session, navigate }) {
  const userId = session.user.id;
  const [{ profile }, ids, shopIds] = await Promise.all([loadViewer(session), savedIds(userId).catch(() => []), followedIds(userId).catch(() => [])]);
  const byId = await getProductsById(ids).catch(() => new Map());
  // Keep the order they were saved in; items no longer for sale are listed apart.
  const products = ids.map((id) => byId.get(id)).filter(Boolean);
  const live = products.filter(isLive);
  const gone = ids.filter((id) => !live.some((p) => p.id === id));
  const shops = (await Promise.all(shopIds.map((id) => getShop(id).catch(() => null)))).filter((s) => s && s.status === 'approved');

  const clear = el('button', { type: 'button', class: 'text-button', text: `Remove ${gone.length} no longer for sale` });
  clear.addEventListener('click', () => whileBusy(clear, '…', async () => {
    try { for (const id of gone) await setSaved(id, userId, false); navigate('#/saved'); } catch (e) { clear.after(el('p', { class: 'field__error', text: friendlyAuthError(e) })); }
  }));

  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: 'Saved' }),
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: `Saved items (${live.length})` })]),
    live.length ? productGrid(live) : el('p', { class: 'lead', text: 'Nothing saved yet. Tap ♡ Save on a product to find it here later.' }),
    ...(gone.length ? [clear] : []),
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: `Shops you follow (${shops.length})` })]),
    ...(shops.length
      ? [el('div', { class: 'stack' }, shops.map((s) => el('a', { href: `#/shop/${s.id}`, class: 'shop-box shop-box--link' }, [
        el('span', { class: 'shop-box__name', text: s.name }),
        el('span', { class: 'shop-box__city', text: `Sends from ${s.city}` }),
      ])))]
      : [el('p', { class: 'lead', text: 'You don’t follow any shops yet. Follow one from its page to hear when it adds something new.' })]),
    tabBar('profile'),
  ];
}
