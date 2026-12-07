// Profile: name, shop or sell (in the Run app: runner or trainer), emails, the cell number (screens/cell.js), low-data mode and log out.

import { updateProfile, usernameFree, signOut, deleteMyAccount } from '../auth/api.js';
import { notificationsCard } from './contacts.js';
import { loadViewer, forgetViewer } from '../viewer.js';
import { ROLES, RUN_ROLES, runRole as savedRunRole, runRoleName, checkOptionalName, checkUsername } from '../auth/validate.js';
import { isRunApp } from '../mode.js';
import { cellSection } from './cell.js';
import { friendlyAuthError } from '../auth/errors.js';
import { isLowData, setLowData } from '../settings.js';
import { topBar, tabBar, demoStrip } from '../shell.js';
import { el, field, messageBox, whileBusy, linkTo } from '../dom.js';

function checkbox(id, label, hint, checked) {
  const box = el('input', { type: 'checkbox', id, class: 'check__box' });
  box.checked = checked;
  const row = el('label', { class: 'check check--tall', for: id }, [
    box,
    el('span', { class: 'check__text' }, [el('span', { class: 'check__label', text: label }), el('span', { class: 'check__hint', text: hint })]),
  ]);
  return { box, row };
}

/** POPIA: where to read what Pluger keeps, and deleting the account. */
export function informationSection() {
  const message = messageBox();
  const confirmBox = el('input', { id: 'delete-confirm', class: 'input', autocomplete: 'off', 'aria-describedby': 'delete-hint' });
  const remove = el('button', { type: 'button', class: 'button button--danger', text: 'Delete my account' });
  remove.disabled = true;
  confirmBox.addEventListener('input', () => { remove.disabled = confirmBox.value.trim().toUpperCase() !== 'DELETE'; });
  remove.addEventListener('click', () => whileBusy(remove, 'Deleting…', async () => {
    message.clear();
    try {
      await deleteMyAccount();
      forgetViewer();
      window.location.hash = '#/';
    } catch (error) {
      message.show(friendlyAuthError(error));
    }
  }));

  return el('div', { class: 'stack settings' }, [
    el('h2', { class: 'section-title', text: 'Your information' }),
    el('p', { class: 'field__hint' }, ['What Pluger keeps and why is in the ', linkTo('#/privacy', 'Privacy policy'), '. For a copy of your information, email us; the address is in the policy.']),
    el('details', { class: 'danger-zone' }, [
      el('summary', { text: 'Delete my account' }),
      el('div', { class: 'stack' }, [
        el('p', { class: 'field__hint', id: 'delete-hint', text: 'This removes your name, cell number, email, votes, crews, routes and designs that were not made. Order records stay for 5 years, as the tax law requires, without your details. Finish any open orders, and as a seller empty your wallet, first. This cannot be undone.' }),
        el('label', { class: 'field__label', for: 'delete-confirm', text: 'Type DELETE to confirm' }),
        confirmBox,
        remove,
      ]),
    ]),
    message.node,
  ]);
}

const USERNAME_HELP = '3 to 20 letters, numbers or underscores, starting with a letter. It shows on the scoreboards in place of your name.';
const TAKEN = 'That user name is taken. Try another.';

export async function renderProfile({ session }) {
  const message = messageBox();
  const { profile, admin } = await loadViewer(session);
  // In the Pluger Run app the profile says what the person is there: a runner or a trainer.
  const inRunApp = isRunApp();
  const badge = el('span', { class: 'run-role-badge', text: runRoleName(profile) });
  badge.dataset.role = savedRunRole(profile);
  const heading = el('div', { class: 'stack' }, [
    el('h1', { class: 'title' }, ['Profile', ...(inRunApp && profile ? [' ', badge] : [])]),
    el('p', { class: 'lead', text: session.user.email ?? '' }),
  ]);

  const logOut = el('button', { type: 'button', class: 'button button--quiet', text: 'Log out' });
  const logOutError = messageBox();
  logOut.addEventListener('click', () => whileBusy(logOut, 'Logging out…', async () => {
    logOutError.clear();
    try {
      await signOut();
    } catch (error) {
      logOutError.show(friendlyAuthError(error));
    }
  }));

  if (profile === null) {
    message.show('Your profile was not found. The database setup script may not have been run yet.');
    return [topBar({ profile: null, session }), heading, message.node, logOut, logOutError.node, tabBar('profile')];
  }

  let bar = topBar({ profile, session });
  let role = profile.role;
  let runRole = savedRunRole(profile);
  const choices = inRunApp ? RUN_ROLES : ROLES;
  const chosen = () => (inRunApp ? runRole : role);
  const options = choices.map((item) => {
    const button = el('button', { type: 'button', class: 'role-option' }, [
      el('span', { class: 'role-option__name', text: item.name }),
      el('span', { class: 'role-option__about', text: item.about }),
    ]);
    button.addEventListener('click', () => {
      if (inRunApp) runRole = item.id; else role = item.id;
      updateRole();
    });
    return { item, button };
  });
  function updateRole() {
    for (const { item, button } of options) button.setAttribute('aria-pressed', String(item.id === chosen()));
  }
  updateRole();

  const name = field({ id: 'full-name', label: 'Your name (optional)', autocomplete: 'name', value: profile.full_name });
  // Pluger Run only: the user name shown on the scoreboards. No two runners can have the same one.
  const username = field({ id: 'username', label: 'User name for the scoreboard (optional)', autocomplete: 'nickname', value: profile.username ?? '' });
  username.input.setAttribute('maxlength', '21');
  username.input.setAttribute('autocapitalize', 'none');
  username.input.setAttribute('spellcheck', 'false');
  const usernameHint = el('p', { class: 'field__hint', id: 'username-hint', role: 'status', text: USERNAME_HELP });
  username.input.setAttribute('aria-describedby', 'username-hint');
  username.node.append(usernameHint);
  let askedFor = '';
  async function checkFree() {
    const check = checkUsername(username.input.value);
    username.setError(check.error);
    usernameHint.textContent = USERNAME_HELP;
    if (!check.ok || !check.value || check.value.toLowerCase() === String(profile.username ?? '').toLowerCase()) return;
    askedFor = check.value;
    try {
      const free = await usernameFree(check.value);
      if (askedFor !== check.value || checkUsername(username.input.value).value !== check.value) return;
      if (free) usernameHint.textContent = `“${check.value}” is free.`;
      else username.setError(TAKEN);
    } catch { /* the database checks again when saving */ }
  }
  username.input.addEventListener('blur', checkFree);
  username.input.addEventListener('input', () => { username.setError(null); usernameHint.textContent = USERNAME_HELP; });
  // Pluger Run only: a runner may stay off the board of all runners (crew boards still show them).
  const onBoard = checkbox('on-board', 'Show me on the scoreboard of all runners', 'Other runners see your user name (or, without one, your first name and the first letter of your surname), your kilometres and your runs. Your crews’ scoreboards always show you.', profile.board_hidden !== true);
  const emails = checkbox('email-notifications', 'Email me about my orders', 'Order paid, shipped and delivered, and payouts for sellers.', profile.email_notifications !== false);
  const lowData = checkbox('low-data', 'Low-data mode (this phone)', 'Loads no web fonts and, from Sprint 1, shows product photos only when you tap them.', isLowData());
  // Low-data mode is a setting of this phone, so it applies at once without saving.
  lowData.box.addEventListener('change', () => setLowData(lowData.box.checked));

  const save = el('button', { type: 'submit', class: 'button button--primary', text: 'Save changes' });
  const form = el('form', { class: 'form', novalidate: '' }, [
    name.node,
    el('div', { class: 'field' }, [
      el('span', { class: 'field__label', id: 'role-label', text: inRunApp ? 'On Pluger Run I am a' : 'I am here to' }),
      el('div', { class: 'role-options', role: 'group', 'aria-labelledby': 'role-label' }, options.map(({ button }) => button)),
    ]),
    ...(inRunApp ? [username.node, onBoard.row] : []),
    emails.row,
    message.node,
    el('div', { class: 'push-down' }, [save]),
  ]);

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const nameError = checkOptionalName(name.input.value);
    name.setError(nameError);
    const picked = inRunApp ? checkUsername(username.input.value) : { ok: true, value: undefined, error: null };
    if (inRunApp) username.setError(picked.error);
    if (nameError || !picked.ok) return;
    await whileBusy(save, 'Saving…', async () => {
      try {
        const saved = await updateProfile(session.user.id, { fullName: name.input.value, role, ...(inRunApp ? { runRole, boardHidden: !onBoard.box.checked, username: picked.value ?? '' } : {}), emailNotifications: emails.box.checked });
        name.input.value = saved.full_name;
        emails.box.checked = saved.email_notifications !== false;
        onBoard.box.checked = saved.board_hidden !== true;
        username.input.value = saved.username ?? '';
        usernameHint.textContent = USERNAME_HELP;
        Object.assign(profile, { username: saved.username ?? null });
        role = saved.role;
        runRole = savedRunRole(saved);
        badge.textContent = runRoleName(saved);
        badge.dataset.role = runRole;
        updateRole();
        forgetViewer();
        const fresh = topBar({ profile: saved, session });
        bar.replaceWith(fresh);
        bar = fresh;
        message.show('Saved.', 'success');
      } catch (error) {
        // The database refuses a user name someone else has (whatever the capitals).
        if (String(error?.code) === '23505' && inRunApp) { username.setError(TAKEN); username.input.focus(); } else if (String(error?.code) === '23514' && inRunApp) { username.setError('That user name is not allowed. Choose another.'); username.input.focus(); } else message.show(friendlyAuthError(error));
      }
    });
  });

  return [
    bar,
    ...demoStrip(),
    heading,
    ...(admin ? [el('a', { href: '#/admin', class: 'button button--quiet', text: 'Admin: approve shops' })] : []),
    form,
    await cellSection({ session, profile, onChanged: () => forgetViewer() }),
    el('div', { class: 'stack settings' }, [el('h2', { class: 'section-title', text: 'This phone' }), lowData.row]),
    await notificationsCard(),
    informationSection(),
    el('div', { class: 'stack' }, [logOut, logOutError.node]),
    tabBar('profile'),
  ];
}
