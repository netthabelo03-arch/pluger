// Shared pieces for the Studio and Run safe screens.

import { isRunApp } from '../mode.js';
import { el, whileBusy } from '../dom.js';
import { report } from './api.js';
import { REPORT_REASONS } from './rules.js';
import { friendlyAuthError } from '../auth/errors.js';
import { saveNext } from '../next.js';

/** Send a signed-out person to log in, then back here. */
export function needLogin(navigate) {
  saveNext(window.location.hash || '#/');
  navigate('#/signin');
}

/** A small "Report" link that opens a reason picker under it. */
export function reportControl({ kind, itemId, session, navigate }) {
  const open = el('button', { type: 'button', class: 'text-button text-button--quiet', text: 'Report' });
  const holder = el('div', { class: 'report' });
  open.addEventListener('click', () => {
    if (!session) { needLogin(navigate); return; }
    if (holder.childElementCount) { holder.replaceChildren(); return; }
    const reason = el('select', { class: 'input input--small', 'aria-label': 'Why are you reporting this?' }, [el('option', { value: '', text: 'Why?' }), ...REPORT_REASONS.map((r) => el('option', { value: r, text: r }))]);
    const send = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Send report' });
    const note = el('span', { class: 'field__hint', role: 'status' });
    send.addEventListener('click', () => whileBusy(send, '…', async () => {
      if (!reason.value) { note.textContent = 'Choose a reason.'; return; }
      try {
        await report(kind, itemId, session.user.id, reason.value);
        holder.replaceChildren(el('span', { class: 'field__hint', text: 'Thanks. Pluger will look at it.' }));
      } catch (error) {
        note.textContent = friendlyAuthError(error);
      }
    }));
    holder.replaceChildren(reason, send, note);
  });
  return { button: open, holder };
}

/** A back arrow and title, as in the Studio and Run safe screens. */
export function screenHead(title, back = '#/', action = null) {
  const arrow = el('a', { href: back, class: 'back', 'aria-label': 'Back' });
  arrow.innerHTML = '<svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"></path></svg>';
  // In the Pluger Run app, Run safe is home: there is nowhere to go back to.
  const home = isRunApp() && back === '#/';
  return el('div', { class: 'screen-head' }, [...(home ? [] : [arrow]), el('h1', { class: 'title', text: title }), ...(action ? [action] : [])]);
}

/** The picture for each activity: the same on the home's Start button and in the recorder. */
const ACTIVITY_ICON = {
  run: '<circle cx="15" cy="4" r="2"></circle><path d="M9 21l2-5 3-2-1-5-4 2-1 3"></path><path d="M13 14l3 3 1 4"></path><path d="M13 7l4 2 3-1"></path>',
  walk: '<circle cx="13" cy="4" r="2"></circle><path d="M10 21l2-6 2-2-1-5-3 2-1 3"></path><path d="M14 13l2 4v4"></path>',
  cycle: '<circle cx="5" cy="17" r="3.5"></circle><circle cx="19" cy="17" r="3.5"></circle><circle cx="14" cy="4" r="1.6"></circle><path d="M5 17l4-6h5l-3-3"></path><path d="M14 11l5 6"></path>',
};
export function activityIcon(activity, size = 26) {
  const holder = el('span', { class: 'act-icon', 'aria-hidden': 'true' });
  holder.innerHTML = `<svg viewBox="0 0 24 24" width="${Number(size)}" height="${Number(size)}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ACTIVITY_ICON[activity] ?? ACTIVITY_ICON.run}</svg>`;
  return holder;
}
