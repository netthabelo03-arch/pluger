// Light/dark theme, the full-width bottom bar, and the admin to-do list.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { THEME_KEY, savedTheme, chosenTheme, systemTheme, applyTheme, toggleTheme, followSystem } from '../src/theme.js';
import { createDemoTodos, checkTodo, sortTodos } from '../src/admin-todos.js';

function memory() {
  const data = new Map();
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)), removeItem: (k) => data.delete(k) };
}
function fakeDoc() {
  const meta = { content: '', setAttribute(name, v) { this[name] = v; } };
  return { documentElement: { dataset: {} }, querySelector: () => meta, meta };
}

test('Pluger follows the phone; a flip holds until the phone next changes', () => {
  const phone = (dark) => ({ matchMedia: () => ({ matches: dark }) });
  const storage = memory();
  // Nothing chosen: whatever the phone is set to.
  assert.equal(savedTheme(storage, phone(false)), 'light');
  assert.equal(savedTheme(storage, phone(true)), 'dark');
  assert.equal(systemTheme({}), 'light', 'a browser that cannot say is light');

  // The button flips it for now, and remembers what the phone was set to at the time.
  const doc = fakeDoc();
  applyTheme(savedTheme(storage, phone(true)), doc);
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(doc.meta.content, '#000000');
  assert.equal(toggleTheme(storage, doc, phone(true)), 'light');
  assert.equal(storage.getItem(THEME_KEY), 'light@dark');
  assert.equal(doc.meta.content, '#FFFFFF');
  assert.equal(savedTheme(storage, phone(true)), 'light', 'the flip survives a reload');

  // The phone itself changes (dawn): the flip is over, Pluger follows the phone again.
  assert.equal(chosenTheme(storage, phone(false)), null);
  assert.equal(savedTheme(storage, phone(false)), 'light');
  storage.setItem(THEME_KEY, 'dark@light');
  assert.equal(savedTheme(storage, phone(true)), 'dark', 'a flip made against another setting no longer counts');

  // Flipping back to what the phone says is simply following the phone again.
  storage.setItem(THEME_KEY, 'light@dark');
  doc.documentElement.dataset.theme = 'light';
  assert.equal(toggleTheme(storage, doc, phone(true)), 'dark');
  assert.equal(storage.getItem(THEME_KEY), null);

  // A choice from before Pluger followed the phone no longer counts: everyone starts by following.
  storage.setItem(THEME_KEY, 'light');
  assert.equal(savedTheme(storage, phone(true)), 'dark');
  assert.equal(savedTheme({ getItem() { throw new Error('private mode'); } }, phone(false)), 'light');
});

test('when the phone changes while Pluger is open, Pluger changes there and then', () => {
  let dark = false;
  let onChange = null;
  const win = { matchMedia: () => ({ get matches() { return dark; }, addEventListener: (_n, fn) => { onChange = fn; }, removeEventListener: () => { onChange = null; } }) };
  const storage = memory();
  const doc = fakeDoc();
  const stop = followSystem(win, doc, storage);
  assert.equal(doc.documentElement.dataset.theme, 'light', 'starts as the phone is');
  toggleTheme(storage, doc, win); // the person flips to dark at midday
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  dark = true; onChange(); // sunset: the phone goes dark itself
  assert.equal(doc.documentElement.dataset.theme, 'dark');
  assert.equal(storage.getItem(THEME_KEY), null, 'and the flip is forgotten');
  dark = false; onChange(); // morning
  assert.equal(doc.documentElement.dataset.theme, 'light');
  stop();
  assert.equal(onChange, null);
  // The page's own first paint follows the same rule, so it never flashes the wrong way.
  for (const page of ['../index.html', '../run/index.html']) {
    const html = readFileSync(new URL(page, import.meta.url), 'utf8');
    assert.match(html, /prefers-color-scheme: dark/, `${page}: asks the phone`);
    assert.match(html, /kept\[1\] === phone/, `${page}: a flip only while the phone has not changed`);
  }
});

test('both themes define every colour, and pink links are readable on white', () => {
  const css = readFileSync(new URL('../src/theme/tokens.css', import.meta.url), 'utf8');
  const light = css.slice(css.indexOf(':root {'), css.indexOf(':root[data-theme="dark"]'));
  const dark = css.slice(css.indexOf(':root[data-theme="dark"]'));
  const names = (block) => [...block.matchAll(/(--color-[\w-]+):/g)].map((m) => m[1]).sort();
  assert.deepEqual(names(dark), names(light));
  assert.match(light, /--color-ground: #FFFFFF/);
  // WCAG contrast of the light-theme link colour on white must be at least 4.5:1.
  const hex = /--color-link: #([0-9A-F]{6})/.exec(light)[1];
  const lum = (h) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, i) => s + c * [0.2126, 0.7152, 0.0722][i], 0);
  assert.ok(1.05 / (lum(hex) + 0.05) >= 4.5, `contrast ${(1.05 / (lum(hex) + 0.05)).toFixed(2)}`);
});

test('the saved theme is applied before the page paints', () => {
  const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  const theme = html.indexOf("localStorage.getItem('pluger.theme')");
  assert.ok(theme > 0 && theme < html.indexOf('<link rel="stylesheet"'), 'theme script comes before the styles');
});

test('the bottom bar fills the width on phones and computers', () => {
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  assert.doesNotMatch(css, /\.tabbar \{ left: 50%/, 'no floating bar on big screens');
  assert.match(css, /\.tabbar__tab \{\n\s*flex: 1 1 0;/);
  assert.match(readFileSync(new URL('../src/shell.js', import.meta.url), 'utf8'), /themeButton\(\{ top: true \}\)/);
});

test('admin to-dos: add, tick, untick, delete; open ones first', async () => {
  const todos = createDemoTodos(memory());
  const start = await todos.list();
  assert.equal(start.length, 6);
  await todos.add('  Call   the klop shop  ');
  await assert.rejects(todos.add('x'), { message: /3 characters/ });
  let list = await todos.list();
  assert.equal(list.at(-1).text, 'Call the klop shop');
  await todos.setDone(list[0].id, true);
  list = await todos.list();
  assert.equal(list.at(-1).done, true, 'done items sink to the bottom');
  assert.equal(list.filter((t) => !t.done).length, 6);
  await todos.setDone(list.at(-1).id, false);
  await todos.remove(list[0].id);
  assert.equal((await todos.list()).length, 6);
});

test('to-do text checks and order', () => {
  assert.equal(checkTodo('x'.repeat(301)).ok, false);
  const sorted = sortTodos([
    { id: 'a', done: true, done_at: '2026-12-01', position: 1 },
    { id: 'b', done: false, position: 2 },
    { id: 'c', done: false, position: 1 },
    { id: 'd', done: true, done_at: '2026-12-02', position: 3 },
  ]);
  assert.deepEqual(sorted.map((t) => t.id), ['c', 'b', 'd', 'a']);
});

test('the to-do table is for admins only', () => {
  const sql = readFileSync(new URL('../supabase/009_admin_todos.sql', import.meta.url), 'utf8');
  assert.match(sql, /using \(\(select public\.is_admin\(\)\)\) with check \(\(select public\.is_admin\(\)\)\)/);
  assert.doesNotMatch(sql, /to anon/);
  assert.match(sql, /where not exists \(select 1 from public\.admin_todos\)/, 'starter list added once');
});

test('laptops get the account menu as a left sidebar on every signed-in screen', () => {
  const css = readFileSync(new URL('../src/app.css', import.meta.url), 'utf8');
  const laptop = css.slice(css.indexOf('@media (min-width: 1024px) {\n  .topbar .user-menu'));
  assert.match(laptop, /\.topbar \.user-menu \{ display: none; \}/);
  assert.match(laptop, /position: fixed; top: 0; bottom: 0; left: 0;/);
  assert.match(laptop, /body:has\(\.side-nav\) \{ padding-left: 248px; \}/);
  assert.match(css, /^\.side-nav \{ display: none; \}/m, 'hidden on phones and tablets');
  const app = readFileSync(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.match(app, /if \(signedIn && !fullScreen\)/);
});
