// Demo accounts, kept only in this browser. Used while Pluger is not yet
// connected to Supabase, so every account screen can be tried and tested.
// Nothing leaves the device. Passwords are stored as SHA-256 fingerprints,
// never as typed, but this is still a demo: real accounts live in Supabase.

const KEY = 'hamba.demo.v1';

function memoryStore() {
  let value = null;
  return { getItem: () => value, setItem: (_key, next) => { value = next; }, removeItem: () => { value = null; } };
}

function pickStore() {
  try {
    const store = globalThis.localStorage;
    store.setItem('hamba.test', '1');
    store.removeItem('hamba.test');
    return store;
  } catch {
    return memoryStore();
  }
}

/** @param {Storage} [store] where to keep the demo data (tests pass their own) */
export function createDemoBackend(store = pickStore()) {
  const listeners = new Set();

  function load() {
    try {
      const data = JSON.parse(store.getItem(KEY) ?? 'null');
      if (data && typeof data === 'object' && data.users) return data;
    } catch { /* start fresh */ }
    return { users: {}, session: null };
  }
  function save(data) {
    store.setItem(KEY, JSON.stringify(data));
  }
  function emit(event, session) {
    for (const listener of listeners) listener(event, session);
  }
  async function fingerprint(email, password) {
    const bytes = new TextEncoder().encode(`hamba-demo:${email}:${password}`);
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  function sessionFor(user) {
    return { user: { id: user.id, email: user.email }, demo: true };
  }
  function findById(data, id) {
    return Object.values(data.users).find((user) => user.id === id) ?? null;
  }
  const me = (data) => (data.session ? findById(data, data.session) : null);
  const now = () => Date.now();
  const phoneTaken = (data, phone) => Object.values(data.users).some((user) => user.profile?.phone === phone);

  return {
    demo: true,
    async currentSession() {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      return user ? sessionFor(user) : null;
    },
    async onAuthChange(listener) {
      listeners.add(listener);
    },
    async signUp({ email, password, phone = null, question = null, answer = '' }) {
      const data = load();
      if (data.users[email]) throw { code: 'user_already_exists' };
      if (phone && phoneTaken(data, phone)) throw { code: 'cell_taken' };
      const user = {
        id: globalThis.crypto.randomUUID(),
        email,
        hash: await fingerprint(email, password),
        profile: { full_name: '', role: 'buyer', phone, email_notifications: true },
        security: question && answer ? { question, answer, tries: 0, lockedUntil: 0 } : null,
        accepted: [{ doc: 'terms', accepted_at: new Date().toISOString() }, { doc: 'privacy', accepted_at: new Date().toISOString() }],
      };
      data.users[email] = user;
      data.session = user.id;
      save(data);
      emit('SIGNED_IN', sessionFor(user));
      return { needsEmailConfirmation: false };
    },
    async signIn({ email, password }) {
      const data = load();
      const user = data.users[email];
      if (!user || user.hash !== await fingerprint(email, password)) throw { code: 'invalid_credentials' };
      data.session = user.id;
      save(data);
      emit('SIGNED_IN', sessionFor(user));
    },
    async signOut() {
      const data = load();
      data.session = null;
      save(data);
      emit('SIGNED_OUT', null);
    },
    /** No email in demo mode: if the account exists, go straight to choosing a new password. */
    async requestPasswordReset(email) {
      const data = load();
      const user = data.users[email];
      if (!user) return { demoLinkOpened: false };
      data.session = user.id;
      save(data);
      emit('PASSWORD_RECOVERY', sessionFor(user));
      return { demoLinkOpened: true };
    },
    async setNewPassword(password) {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      if (!user) throw { code: 'session_not_found' };
      const hash = await fingerprint(user.email, password);
      if (hash === user.hash) throw { code: 'same_password' };
      user.hash = hash;
      save(data);
    },
    async getProfile(userId) {
      const user = findById(load(), userId);
      return user ? { id: user.id, ...user.profile } : null;
    },
    async updateProfile(userId, changes) {
      const data = load();
      const user = findById(data, userId);
      if (!user) throw { code: 42501 };
      // As on the server: the cell number cannot be changed with a plain profile update.
      const { phone: _ignored, ...allowed } = changes;
      // As on the server: no two people can have the same user name, whatever the capitals.
      if (allowed.username && Object.values(data.users).some((u) => u.id !== userId && String(u.profile?.username ?? '').toLowerCase() === allowed.username.toLowerCase())) throw { code: '23505', message: 'duplicate key value violates unique constraint "profiles_username_unique"' };
      user.profile = { ...user.profile, ...allowed };
      save(data);
      return { id: user.id, ...user.profile };
    },
    async usernameFree(name) {
      const data = load();
      const mine = me(data)?.id;
      return !Object.values(data.users).some((u) => u.id !== mine && String(u.profile?.username ?? '').toLowerCase() === String(name ?? '').trim().toLowerCase());
    },
    async securityQuestion() {
      return me(load())?.security?.question ?? null;
    },
    async setSecurityQuestion(question, answer) {
      const data = load();
      const user = me(data);
      if (!user) throw { code: 'session_not_found' };
      if (user.security) return 'already_set';
      user.security = { question, answer, tries: 0, lockedUntil: 0 };
      save(data);
      return 'ok';
    },
    async setMyCell(phone) {
      const data = load();
      const user = me(data);
      if (!user) throw { code: 'session_not_found' };
      if (!phone) return 'bad_phone';
      if (user.profile.phone) return 'has_number';
      if (phoneTaken(data, phone)) return 'cell_taken';
      user.profile.phone = phone;
      save(data);
      return 'ok';
    },
    /** No email in demo mode: the code is handed back so the screen can show it. */
    async startCellChange(answer, phone) {
      const data = load();
      const user = me(data);
      if (!user) throw { code: 'session_not_found' };
      const sec = user.security;
      if (!sec) return { status: 'no_question' };
      if (sec.lockedUntil > now()) return { status: 'locked' };
      if (answer !== sec.answer) {
        sec.tries = (sec.tries ?? 0) + 1;
        const locked = sec.tries >= 5;
        if (locked) { sec.tries = 0; sec.lockedUntil = now() + 30 * 60000; }
        save(data);
        return { status: locked ? 'locked' : 'wrong_answer' };
      }
      sec.tries = 0;
      sec.lockedUntil = 0;
      let status = 'ok';
      if (!phone) status = 'bad_phone';
      else if (user.profile.phone === phone) status = 'same';
      else if (phoneTaken(data, phone)) status = 'cell_taken';
      if (status !== 'ok') { save(data); return { status }; }
      const code = String(Math.floor(100000 + Math.random() * 900000));
      user.cellChange = { phone, code, at: now() };
      save(data);
      return { status: 'ok', demoCode: code };
    },
    async finishCellChange(code) {
      const data = load();
      const user = me(data);
      if (!user) throw { code: 'session_not_found' };
      const ask = user.cellChange;
      if (!ask) return { status: 'nothing' };
      if (now() - ask.at > 15 * 60000) { delete user.cellChange; save(data); return { status: 'expired' }; }
      if (code !== ask.code) return { status: 'wrong_code' };
      delete user.cellChange;
      if (phoneTaken(data, ask.phone)) { save(data); return { status: 'cell_taken' }; }
      user.profile.phone = ask.phone;
      save(data);
      return { status: 'ok' };
    },
    async acceptTerms(doc) {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      if (!user) throw { code: 'session_not_found' };
      user.accepted = [...(user.accepted ?? []), { doc, accepted_at: new Date().toISOString() }];
      save(data);
    },
    async myInformation() {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      if (!user) throw { code: 'session_not_found' };
      return { exported_at: new Date().toISOString(), account: { id: user.id, email: user.email }, profile: user.profile, terms_accepted: user.accepted ?? [], note: 'Demo mode: orders and shops are kept in this browser only.' };
    },
    async deleteMyAccount() {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      if (!user) throw { code: 'session_not_found' };
      delete data.users[user.email];
      data.session = null;
      save(data);
      emit('SIGNED_OUT', null);
    },
    /** In demo mode, accounts whose email starts with "admin@" are admins, to try shop approval. */
    async isAdmin() {
      const data = load();
      const user = data.session ? findById(data, data.session) : null;
      return Boolean(user && user.email.startsWith('admin@'));
    },
  };
}
