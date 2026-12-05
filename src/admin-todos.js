// The admin to-do list (Admin, Launch). In the database for the live app,
// in this browser for demo mode.

import { getClient } from './auth/client.js';
import { isConfigured } from './config.js';

const KEY = 'pluger.admin-todos.v1';
const STARTER = [
  'Turn on notifications on my phone (Profile) and tap "Send me a test".',
  'Invite a second account into my safety circle, share a run and press SOS.',
  'Add the 4 PayFast sandbox secrets in Supabase, then switch PayFast on and test an order.',
  'Replace the demo company details with the real ones.',
  'Invite 2 or 3 trusted sellers.',
  'Get a short Pluger web address (a domain) to print on shop adverts. Until then adverts say: Search “shop name” on Pluger.',
];

export function checkTodo(text) {
  const value = String(text ?? '').trim().replace(/\s+/g, ' ');
  if (value.length < 3) return { ok: false, error: 'Write at least 3 characters.', value };
  if (value.length > 300) return { ok: false, error: 'Keep it under 300 characters.', value };
  return { ok: true, error: null, value };
}

/** Open first (in order), then done (most recently done first). */
export function sortTodos(todos) {
  return [...todos].sort((a, b) => (a.done - b.done)
    || (a.done ? String(b.done_at).localeCompare(String(a.done_at)) : (a.position - b.position) || String(a.created_at).localeCompare(String(b.created_at))));
}

export function createDemoTodos(storage = globalThis.localStorage) {
  const load = () => {
    try {
      const saved = JSON.parse(storage.getItem(KEY));
      if (Array.isArray(saved)) return saved;
    } catch { /* fall through to the starter list */ }
    return STARTER.map((text, i) => ({ id: `t${i + 1}`, text, done: false, position: i + 1, created_at: new Date().toISOString(), done_at: null }));
  };
  const save = (list) => storage.setItem(KEY, JSON.stringify(list));
  return {
    async list() { return sortTodos(load()); },
    async add(text) {
      const check = checkTodo(text);
      if (!check.ok) throw { code: '22023', message: check.error };
      const list = load();
      list.push({ id: crypto.randomUUID(), text: check.value, done: false, position: Math.max(0, ...list.map((t) => t.position)) + 1, created_at: new Date().toISOString(), done_at: null });
      save(list);
    },
    async setDone(id, done) {
      const list = load();
      const item = list.find((t) => t.id === id);
      if (item) Object.assign(item, { done, done_at: done ? new Date().toISOString() : null });
      save(list);
    },
    async remove(id) { save(load().filter((t) => t.id !== id)); },
  };
}

const supabaseTodos = {
  async list() {
    const client = await getClient();
    const { data, error } = await client.from('admin_todos').select('id, text, done, position, created_at, done_at');
    if (error) throw error;
    return sortTodos(data);
  },
  async add(text) {
    const check = checkTodo(text);
    if (!check.ok) throw { code: '22023', message: check.error };
    const client = await getClient();
    const { data: { user } } = await client.auth.getUser();
    const { data: last } = await client.from('admin_todos').select('position').order('position', { ascending: false }).limit(1);
    const { error } = await client.from('admin_todos').insert({ text: check.value, position: (last?.[0]?.position ?? 0) + 1, created_by: user?.id ?? null });
    if (error) throw error;
  },
  async setDone(id, done) {
    const client = await getClient();
    const { error } = await client.from('admin_todos').update({ done, done_at: done ? new Date().toISOString() : null }).eq('id', id);
    if (error) throw error;
  },
  async remove(id) {
    const client = await getClient();
    const { error } = await client.from('admin_todos').delete().eq('id', id);
    if (error) throw error;
  },
};

let demo;
const use = () => (isConfigured() ? supabaseTodos : (demo ??= createDemoTodos()));
export const listTodos = () => use().list();
export const addTodo = (text) => use().add(text);
export const setTodoDone = (id, done) => use().setDone(id, done);
export const removeTodo = (id) => use().remove(id);
