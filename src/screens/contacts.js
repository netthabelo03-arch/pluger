// Emergency contacts (#/run/contacts): your safety circle (Pluger members who
// get an app alert when you press SOS, added by invite link) and up to 3
// phone numbers to text. Also #/circle/<code>, where an invite is accepted.

import { myContacts, addContact, removeContact, smsOn, createCircleInvite, circleInviteInfo, acceptCircleInvite, myCircle, leaveCircle } from '../community/api.js';
import { checkContact, contactLabel, MAX_CONTACTS, MAX_CIRCLE, circleInviteUrl, circleInviteMessage } from '../community/safety.js';
import { phoneStatus, STATUS_TEXT, turnOn, turnOff, sendTest } from '../notifications.js';
import { loadViewer } from '../viewer.js';
import { displayName as rawName } from '../shell.js';

const displayName = (profile, session) => { const n = rawName(profile, session); return n.charAt(0).toUpperCase() + n.slice(1); };
import { screenHead } from '../community/ui.js';
import { input, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

/** Notifications on this phone: status, turn on or off, send a test. */
export async function notificationsCard({ compact = false } = {}) {
  const box = el('div', { class: 'stack settings' });
  const message = messageBox();
  async function draw() {
    const status = await phoneStatus().catch(() => 'unsupported');
    const parts = [el('h2', { class: 'section-title', text: 'Notifications on this phone' }), el('p', { class: 'field__hint', text: STATUS_TEXT[status] })];
    if (status === 'off') {
      const on = el('button', { type: 'button', class: 'button button--primary', text: 'Turn on notifications' });
      on.addEventListener('click', () => whileBusy(on, 'Turning on…', async () => {
        try { await turnOn(); message.show('Notifications are on.', 'success'); await draw(); } catch (e) { message.show(friendlyAuthError(e)); await draw(); }
      }));
      parts.push(on);
      if (!compact) parts.push(el('p', { class: 'field__hint', text: 'You’ll get SOS alerts from people whose safety circle you’re in, and news about your orders and crews.' }));
    }
    if (status === 'on') {
      const test = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Send me a test' });
      test.addEventListener('click', () => whileBusy(test, 'Sending…', async () => {
        try { const r = await sendTest(); message.show(r?.sent ? 'Sent. It should pop up in a few seconds.' : 'Too many tests today. Try again tomorrow.', r?.sent ? 'success' : 'error'); } catch (e) { message.show(friendlyAuthError(e)); }
      }));
      const off = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Turn off on this phone' });
      off.addEventListener('click', () => whileBusy(off, '…', async () => {
        try { await turnOff(); message.clear(); await draw(); } catch (e) { message.show(friendlyAuthError(e)); }
      }));
      parts.push(el('div', { class: 'line__actions' }, [test, off]));
    }
    box.replaceChildren(...parts, message.node);
  }
  await draw();
  return box;
}

/** People I alert, the circles I'm in, and the invite link. */
async function circleSection(session, navigate) {
  const userId = session.user.id;
  const { profile } = await loadViewer(session);
  const myName = displayName(profile, session);
  const circle = await myCircle(userId);
  const message = messageBox();

  const members = circle.members.length
    ? circle.members.map((m) => {
      const remove = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Remove', 'aria-label': `Remove ${m.name}` });
      remove.addEventListener('click', () => whileBusy(remove, '…', async () => {
        try { await leaveCircle(userId, m.id); navigate('#/run/contacts'); } catch (e) { message.show(friendlyAuthError(e)); }
      }));
      const note = m.phones ? 'Gets an app alert' : 'Notifications not on yet: ask them to turn them on in Pluger';
      return el('div', { class: 'crew' }, [el('div', { class: 'line__body' }, [el('b', { text: m.name }), el('span', { class: 'line__meta', text: note })]), remove]);
    })
    : [el('p', { class: 'lead', text: 'Nobody yet. Invite a friend or family member who uses Pluger, or who will join.' })];

  const inviteBox = el('div', { class: 'stack' });
  if (circle.members.length < MAX_CIRCLE) {
    const invite = el('button', { type: 'button', class: 'button button--primary', text: 'Invite someone' });
    invite.addEventListener('click', () => whileBusy(invite, 'Making a link…', async () => {
      try {
        const token = await createCircleInvite(userId, myName);
        const url = circleInviteUrl(token);
        const link = el('input', { class: 'input', value: url, readonly: '', 'aria-label': 'Invite link' });
        const copy = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Copy' });
        copy.addEventListener('click', async () => { try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; } catch { link.select(); } });
        inviteBox.replaceChildren(
          el('div', { class: 'share-card' }, [
            el('span', { text: 'Send this link to one person. It works once, for 7 days.' }),
            el('div', { class: 'copy-row' }, [link, copy]),
            el('a', { href: `https://wa.me/?text=${encodeURIComponent(circleInviteMessage(myName, url))}`, target: '_blank', rel: 'noopener', class: 'button button--primary', text: 'Send on WhatsApp' }),
          ]),
        );
      } catch (e) { message.show(friendlyAuthError(e)); }
    }));
    inviteBox.append(invite);
  } else {
    inviteBox.append(el('p', { class: 'field__hint', text: `That’s the most (${MAX_CIRCLE}). Remove someone to invite another person.` }));
  }

  const theirs = circle.circles.map((c) => {
    const leave = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Leave', 'aria-label': `Leave ${c.name}'s circle` });
    leave.addEventListener('click', () => whileBusy(leave, '…', async () => {
      try { await leaveCircle(c.id, userId); navigate('#/run/contacts'); } catch (e) { message.show(friendlyAuthError(e)); }
    }));
    return el('div', { class: 'crew' }, [el('div', { class: 'line__body' }, [el('b', { text: c.name }), el('span', { class: 'line__meta', text: 'You get their SOS alerts' })]), leave]);
  });

  return el('div', { class: 'stack' }, [
    el('h2', { class: 'section-title', text: `Safety circle (${circle.members.length} of ${MAX_CIRCLE})` }),
    el('p', { class: 'field__hint', text: 'Pluger members who get an app alert with your live location when you press SOS. Free, no SMS needed.' }),
    ...members,
    inviteBox,
    ...(theirs.length ? [el('h2', { class: 'section-title', text: 'Circles you’re in' }), ...theirs] : []),
    message.node,
  ]);
}

export async function renderRunContacts({ session, navigate }) {
  const userId = session.user.id;
  const [contacts, serverTexts, circle, phone] = await Promise.all([myContacts(userId), smsOn().catch(() => false), circleSection(session, navigate), notificationsCard({ compact: true })]);

  const list = el('div', { class: 'stack' }, contacts.length
    ? contacts.map((c) => {
      const remove = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Remove', 'aria-label': `Remove ${c.name}` });
      const error = el('p', { class: 'field__error', role: 'alert' });
      error.hidden = true;
      remove.addEventListener('click', () => whileBusy(remove, '…', async () => {
        try { await removeContact(c.id); navigate('#/run/contacts'); } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
      }));
      return el('div', { class: 'crew' }, [el('div', { class: 'line__body' }, [el('b', { text: c.name }), el('span', { class: 'line__meta', text: contactLabel(c).split(' · ')[1] }), error]), remove]);
    })
    : [el('p', { class: 'lead', text: 'No contacts yet. Add someone who will answer at any time of day.' })]);

  const form = (() => {
    if (contacts.length >= MAX_CONTACTS) return el('p', { class: 'field__hint', text: `That’s the most (${MAX_CONTACTS}). Remove one to add someone else.` });
    const fields = {
      name: input({ id: 'ec-name', label: 'Name', hint: 'Like Mom, or your partner’s name.' }),
      phone: input({ id: 'ec-phone', label: 'Cell number', type: 'tel', inputmode: 'tel', hint: 'A South African cell number, like 082 123 4567.' }),
    };
    const message = messageBox();
    const save = el('button', { type: 'submit', class: 'button button--primary', text: 'Add contact' });
    const f = el('form', { class: 'form', novalidate: '' }, [fields.name.node, fields.phone.node, message.node, save]);
    f.addEventListener('submit', (event) => {
      event.preventDefault();
      const { ok, errors, value } = checkContact({ name: fields.name.input.value, phone: fields.phone.input.value }, contacts);
      showErrors(fields, errors);
      if (!ok) return;
      whileBusy(save, 'Saving…', async () => {
        try { await addContact(userId, value); navigate('#/run/contacts'); } catch (e) { message.show(friendlyAuthError(e)); }
      });
    });
    return el('div', { class: 'stack' }, [el('h3', { class: 'field__label', text: 'Add a number' }), f]);
  })();

  return [
    screenHead('Emergency contacts', '#/run'),
    el('p', { class: 'lead', text: 'When you press SOS while sharing a run, these people get your live location.' }),
    circle,
    el('div', { class: 'stack' }, [
      el('h2', { class: 'section-title', text: 'By text message' }),
      el('p', { class: 'field__hint', text: serverTexts
        ? 'For people without Pluger: Pluger texts them your live location link straight away.'
        : 'For people without Pluger: your phone opens a text to them with your live location link, ready to send.' }),
      list,
      form,
    ]),
    phone,
    el('p', { class: 'field__hint', text: 'Tell your contacts you added them and what a Pluger SOS means. Only you can see this list; Pluger uses it only for SOS.' }),
    tabBar('home'),
  ];
}

/** #/circle/<code>: accept an invite into someone's safety circle. */
export async function renderCircleInvite({ route, session, navigate }) {
  const userId = session.user.id;
  const { profile } = await loadViewer(session);
  const info = await circleInviteInfo(route.id, userId);
  if (!info.ok) {
    return [
      screenHead('Safety circle', '#/run'),
      el('p', { class: 'lead', text: info.reason }),
      el('a', { href: '#/run/contacts', class: 'button button--quiet', text: 'Your emergency contacts' }),
      tabBar('home'),
    ];
  }
  const message = messageBox();
  const accept = el('button', { type: 'button', class: 'button button--primary', text: `Join ${info.owner_name}’s safety circle` });
  const holder = el('div', { class: 'stack' }, [accept]);
  accept.addEventListener('click', () => whileBusy(accept, 'Joining…', async () => {
    try {
      const owner = await acceptCircleInvite(route.id, userId, displayName(profile, session));
      holder.replaceChildren(
        el('p', { class: 'message message--success', role: 'status', text: `You’re in ${owner}’s safety circle.` }),
        await notificationsCard(),
        el('a', { href: '#/run', class: 'button button--quiet', text: 'Go to Run safe' }),
      );
    } catch (e) { message.show(friendlyAuthError(e)); }
  }));
  return [
    screenHead('Safety circle', '#/run'),
    el('p', { class: 'lead', text: `${info.owner_name} wants you in their safety circle.` }),
    el('ul', { class: 'plain-list' }, [
      el('li', { text: 'If they press SOS on a run, you get an alert on this phone with their live location.' }),
      el('li', { text: 'Keep Pluger notifications on so the alert reaches you, day or night.' }),
      el('li', { text: 'You can leave at any time under Run safe, Emergency contacts.' }),
    ]),
    holder,
    message.node,
    tabBar('home'),
  ];
}
