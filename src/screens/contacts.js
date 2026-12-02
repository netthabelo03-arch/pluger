// Emergency contacts (#/run/contacts): up to 3 people who get a text with
// your live location when you press SOS. Only you can see them.

import { myContacts, addContact, removeContact, smsOn } from '../community/api.js';
import { checkContact, contactLabel, MAX_CONTACTS } from '../community/safety.js';
import { screenHead } from '../community/ui.js';
import { input, showErrors } from '../market/ui.js';
import { friendlyAuthError } from '../auth/errors.js';
import { tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

export async function renderRunContacts({ session, navigate }) {
  const userId = session.user.id;
  const [contacts, serverTexts] = await Promise.all([myContacts(userId), smsOn().catch(() => false)]);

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
    return el('div', { class: 'stack' }, [el('h2', { class: 'section-title', text: 'Add a contact' }), f]);
  })();

  return [
    screenHead('Emergency contacts', '#/run'),
    el('p', { class: 'lead', text: serverTexts
      ? 'When you press SOS while sharing a run, Pluger texts them your live location link straight away.'
      : 'When you press SOS while sharing a run, your phone opens a text to them with your live location link, ready to send.' }),
    el('ul', { class: 'plain-list' }, [
      el('li', { text: 'Tell them you added them, and what a Pluger SOS text means.' }),
      el('li', { text: 'Only you can see this list. Pluger uses the numbers only for SOS.' }),
    ]),
    list,
    form,
    tabBar('home'),
  ];
}
