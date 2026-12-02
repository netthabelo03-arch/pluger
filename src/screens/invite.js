// #/invite/<code>: a trusted seller's personal invite link. Logging in first
// is handled by the router; this marks the person (and their shop) as invited.

import { claimInvite } from '../admin-tools.js';
import { myShop } from '../market/api.js';
import { friendlyAuthError } from '../auth/errors.js';
import { screenHead } from '../community/ui.js';
import { tabBar } from '../shell.js';
import { el } from '../dom.js';

export async function renderInvite({ route, session }) {
  const head = screenHead('Sell on Pluger', '#/');
  let name;
  try {
    name = await claimInvite(route.id, session.user.id);
  } catch (error) {
    return [head, el('p', { class: 'message message--error', role: 'alert', text: friendlyAuthError(error) }), el('a', { href: '#/sell', class: 'button button--quiet', text: 'Go to Sell' }), tabBar('sell')];
  }
  const shop = await myShop(session.user.id).catch(() => null);
  return [
    head,
    el('p', { class: 'message message--success', role: 'status', text: `Welcome, ${name}. Your invite is saved.` }),
    el('p', { class: 'lead', text: shop
      ? 'Your shop is marked as invited, so Pluger checks it first.'
      : 'Open your shop next. Invited shops are checked first.' }),
    el('ul', { class: 'plain-list' }, [
      el('li', { text: 'Pluger still checks your ID, a selfie and a photo of your stock, and calls you.' }),
      el('li', { text: 'Then add your products. Each one is checked before shoppers see it.' }),
    ]),
    el('a', { href: shop ? '#/sell' : '#/sell', class: 'button button--primary', text: shop ? 'Go to your shop' : 'Open your shop' }),
    tabBar('sell'),
  ];
}
