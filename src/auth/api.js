// Everything the screens need from the accounts service, in one place.
// Uses Supabase once config.js is filled in, and demo accounts (kept in this
// browser) until then. Each function throws on failure; screens show
// friendlyAuthError(error).

import { getClient } from './client.js';
import { createDemoBackend } from './demo.js';
import { cleanEmail, normalizePhone, cleanAnswer } from './validate.js';
import { isConfigured } from '../config.js';
import { LEGAL_VERSION } from '../legal/version.js';

const PROFILE_COLUMNS = 'id, full_name, role, run_role, board_hidden, username, phone, email_notifications';

/** The address people are sent back to from an email link. */
function appUrl() {
  return window.location.origin + window.location.pathname;
}

const supabaseBackend = {
  demo: false,
  async currentSession() {
    const client = await getClient();
    const { data, error } = await client.auth.getSession();
    if (error) throw error;
    return data.session;
  },
  async onAuthChange(listener) {
    const client = await getClient();
    client.auth.onAuthStateChange((event, session) => listener(event, session));
  },
  async signUp({ email, password, phone, question, answer }) {
    const client = await getClient();
    // One number, one profile: say so plainly before creating anything.
    const taken = await client.rpc('cell_number_taken', { cell: phone });
    if (taken.error) throw taken.error;
    if (taken.data === true) throw { code: 'cell_taken' };
    // The security answer travels with the sign-up; the database keeps only a hash of it
    // and takes it out of the account's details (042_cell_number.sql).
    const { data, error } = await client.auth.signUp({
      email,
      password,
      options: { data: { role: 'buyer', terms_version: LEGAL_VERSION, phone, security_question: question, security_answer: answer }, emailRedirectTo: appUrl() },
    });
    if (error) throw error;
    // An email that is already registered comes back with no identities, so
    // that accounts are not revealed to strangers. Treat it as "already exists".
    if (data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
      throw { code: 'user_already_exists' };
    }
    return { needsEmailConfirmation: data.session === null };
  },
  async signIn({ email, password }) {
    const client = await getClient();
    const { error } = await client.auth.signInWithPassword({ email, password });
    if (error) throw error;
  },
  async signOut() {
    const client = await getClient();
    const { error } = await client.auth.signOut();
    if (error) throw error;
  },
  async requestPasswordReset(email) {
    const client = await getClient();
    const { error } = await client.auth.resetPasswordForEmail(email, { redirectTo: appUrl() });
    if (error) throw error;
    return { demoLinkOpened: false };
  },
  async setNewPassword(password) {
    const client = await getClient();
    const { error } = await client.auth.updateUser({ password });
    if (error) throw error;
  },
  async getProfile(userId) {
    const client = await getClient();
    const { data, error } = await client.from('profiles').select(PROFILE_COLUMNS).eq('id', userId).maybeSingle();
    if (error) throw error;
    return data;
  },
  async updateProfile(userId, changes) {
    const client = await getClient();
    const { data, error } = await client.from('profiles').update(changes).eq('id', userId).select(PROFILE_COLUMNS).single();
    if (error) throw error;
    return data;
  },
  async usernameFree(name) {
    const client = await getClient();
    const { data, error } = await client.rpc('username_free', { name });
    if (error) throw error;
    return data === true;
  },
  async securityQuestion() {
    const client = await getClient();
    const { data, error } = await client.rpc('my_security_question');
    if (error) throw error;
    return data ?? null;
  },
  async setSecurityQuestion(question, answer) {
    const client = await getClient();
    const { data, error } = await client.rpc('set_security_question', { q: question, answer });
    if (error) throw error;
    return data;
  },
  async setMyCell(phone) {
    const client = await getClient();
    const { data, error } = await client.rpc('set_my_cell', { cell: phone });
    if (error) throw error;
    return data;
  },
  /** Step 1: the security answer and the new number. When both are right, a code is emailed. */
  async startCellChange(answer, phone) {
    const client = await getClient();
    const { data, error } = await client.rpc('start_cell_change', { answer, cell: phone });
    if (error) throw error;
    if (data !== 'ok') return { status: data };
    const { data: who } = await client.auth.getUser();
    const sent = await client.auth.signInWithOtp({ email: who.user.email, options: { shouldCreateUser: false } });
    if (sent.error) throw sent.error;
    return { status: 'ok' };
  },
  /** Step 2: the code from the email proves the person holds the registered address. */
  async finishCellChange(code) {
    const client = await getClient();
    const { data: who } = await client.auth.getUser();
    const proof = await client.auth.verifyOtp({ email: who.user.email, token: code, type: 'email' });
    if (proof.error) return { status: 'wrong_code' };
    const { data, error } = await client.rpc('finish_cell_change');
    if (error) throw error;
    return { status: data };
  },
  async isAdmin() {
    const client = await getClient();
    const { data, error } = await client.rpc('is_admin');
    if (error) throw error;
    return data === true;
  },
  async acceptTerms(doc) {
    const client = await getClient();
    const { error } = await client.rpc('accept_terms', { doc, version: LEGAL_VERSION });
    if (error) throw error;
  },
  async myInformation() {
    const client = await getClient();
    const { data, error } = await client.rpc('my_information');
    if (error) throw error;
    const [contacts, circle] = await Promise.all([client.rpc('my_emergency_contacts'), client.rpc('my_circle')]);
    return { ...data, ...(contacts.error ? {} : { emergency_contacts: contacts.data }), ...(circle.error ? {} : { safety_circle: circle.data }) };
  },
  async deleteMyAccount() {
    const client = await getClient();
    const { error } = await client.rpc('delete_my_account');
    if (error) throw error;
    // The account's sessions are already gone on the server; clear this browser too.
    await client.auth.signOut({ scope: 'local' }).catch(() => {});
  },
};

let backend = null;
function use() {
  if (backend === null) backend = isConfigured() ? supabaseBackend : createDemoBackend();
  return backend;
}

/** Whether accounts are demo accounts kept in this browser. */
export function isDemo() {
  return use().demo === true;
}

/** @returns {Promise<object | null>} the signed-in session, or null */
export function currentSession() {
  return use().currentSession();
}

/** Call `listener(event, session)` on sign-in, sign-out and "PASSWORD_RECOVERY". */
export function onAuthChange(listener) {
  return use().onAuthChange(listener);
}

/** @returns {Promise<{ needsEmailConfirmation: boolean }>} */
export function signUp({ email, password, phone, question, answer }) {
  return use().signUp({ email: cleanEmail(email), password, phone: normalizePhone(phone), question, answer: cleanAnswer(answer) });
}

export function signIn({ email, password }) {
  return use().signIn({ email: cleanEmail(email), password });
}

export function signOut() {
  return use().signOut();
}

/** Email a link for choosing a new password (in demo mode, open it straight away). */
export function requestPasswordReset(email) {
  return use().requestPasswordReset(cleanEmail(email));
}

export function setNewPassword(password) {
  return use().setNewPassword(password);
}

/** @returns {Promise<{ id: string, full_name: string, role: string, phone: string | null, email_notifications: boolean } | null>} */
export function getProfile(userId) {
  return use().getProfile(userId);
}

/** Name, role, runner or trainer, and email setting. The cell number has its own, guarded steps below. */
export function updateProfile(userId, { fullName, role, runRole, boardHidden, username, emailNotifications = true }) {
  return use().updateProfile(userId, {
    full_name: String(fullName ?? '').trim(),
    role,
    // Runner or trainer: only sent from the Pluger Run app, where it is chosen.
    ...(runRole === undefined ? {} : { run_role: runRole === 'trainer' ? 'trainer' : 'runner' }),
    // Stay off the all-runners scoreboard: also only sent from the Pluger Run app.
    ...(boardHidden === undefined ? {} : { board_hidden: Boolean(boardHidden) }),
    // The user name for the scoreboards (null clears it). The database refuses one that is taken.
    ...(username === undefined ? {} : { username: username || null }),
    email_notifications: Boolean(emailNotifications),
  });
}

/** Is this user name free for the signed-in person to take? (The database decides again when saving.) */
export function usernameFree(name) {
  return use().usernameFree(name);
}

/** The signed-in person's security question id, or null when none is set yet. */
export function securityQuestion() {
  return use().securityQuestion();
}

/** Set the question once (accounts made before it was asked at sign-up). @returns {Promise<string>} 'ok' or why not */
export function setSecurityQuestion(question, answer) {
  return use().setSecurityQuestion(question, cleanAnswer(answer));
}

/** Add a first cell number to an account that has none. @returns {Promise<string>} 'ok', 'cell_taken', … */
export function setMyCell(phone) {
  return use().setMyCell(normalizePhone(phone));
}

/**
 * Changing the number, step 1: the security answer and the new number.
 * @returns {Promise<{ status: string, demoCode?: string }>} 'ok' means a code was emailed
 */
export function startCellChange(answer, phone) {
  return use().startCellChange(cleanAnswer(answer), normalizePhone(phone));
}

/** Step 2: the 6-digit code from the email. @returns {Promise<{ status: string }>} */
export function finishCellChange(code) {
  return use().finishCellChange(code);
}

/** Whether the signed-in person is an admin (admins approve shops from Sprint 1). */
export function isAdmin() {
  return use().isAdmin();
}

/** Record that the signed-in person agreed to a legal page ('terms', 'privacy' or 'seller'). */
export function acceptTerms(doc) {
  return use().acceptTerms(doc);
}

/** Everything Pluger keeps about the signed-in person (POPIA), as one object. */
export function myInformation() {
  return use().myInformation();
}

/** Remove the signed-in person's personal information and close the account. */
export function deleteMyAccount() {
  return use().deleteMyAccount();
}
