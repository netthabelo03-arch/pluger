import { isRunApp } from './mode.js';
// Small helpers for building screens without a framework.

/**
 * Create an element.
 * @param {string} tag
 * @param {Record<string, string>} [attrs] attributes; "class" and "text" are handled specially
 * @param {(Node | string)[]} [children]
 */
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attrs)) {
    if (name === 'text') node.textContent = value;
    // The live site's Content-Security-Policy blocks style="…" attributes; styles set from script are allowed.
    else if (name === 'style') node.style.cssText = value;
    else node.setAttribute(name, value);
  }
  for (const child of children) node.append(child);
  return node;
}

/** A line icon. `paths` is trusted markup from our own code, never from a user. */
export function icon(paths, size = 24) {
  const wrapper = document.createElement('span');
  wrapper.innerHTML = `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  return wrapper.firstElementChild;
}

/** The Pluger mark: a shopping bag with a P (products and services). */
export const LOGO_SVG = '<svg aria-hidden="true" class="brand__mark" width="28" height="28" viewBox="62 74 388 388">'
  + '<path d="M186 204 V176 a70 70 0 0 1 140 0 V204" fill="none" stroke="#C9A227" stroke-width="18" stroke-linecap="round"></path><path d="M152 204 H360 L388 412 H124 Z" fill="#C9A227" stroke="#C9A227" stroke-width="36" stroke-linejoin="round"></path><circle cx="275" cy="290" r="48" fill="#000"></circle><circle cx="275" cy="290" r="16" fill="#C9A227"></circle><rect x="211" y="242" width="35" height="150" rx="10" fill="#000"></rect></svg>';

/** The Pluger Run mark: a map pin that is also a plug, with a heartbeat running into a P. */
export const RUN_LOGO_SVG = '<svg aria-hidden="true" class="brand__mark" width="28" height="28" viewBox="26 26 460 460">'
  + '<rect x="192" y="26" width="38" height="109" rx="13" fill="#C9A227"></rect><rect x="282" y="26" width="38" height="109" rx="13" fill="#C9A227"></rect><path d="M256 486 L134 320 A147 147 0 1 1 378 320 Z" fill="#C9A227"></path><polyline points="128,250 160,250 179,198 205,301 224,250 270,250" fill="none" stroke="#000" stroke-width="18" stroke-linecap="round" stroke-linejoin="round"></polyline><circle cx="320" cy="214" r="48" fill="#000"></circle><circle cx="320" cy="214" r="16" fill="#C9A227"></circle><rect x="262" y="166" width="32" height="147" rx="10" fill="#000"></rect></svg>';

export function brand() {
  const holder = document.createElement('span');
  const run = isRunApp();
  holder.innerHTML = run ? RUN_LOGO_SVG : LOGO_SVG;
  return el('a', { class: 'brand', href: '#/', 'aria-label': run ? 'Pluger Run, go to Home' : 'Pluger, go to Home' }, [holder.firstElementChild, el('span', { class: 'brand__name', text: run ? 'pluger run' : 'pluger' })]);
}

/** A link to another screen of the app, for example linkTo('#/signin', 'Sign in'). */
export function linkTo(hash, text) {
  return el('a', { href: hash, text });
}

/**
 * A labelled text input with room for an error underneath.
 * @returns {{ node: HTMLElement, input: HTMLInputElement, setError: (message: string | null) => void }}
 */
export function field({ id, label, type = 'text', autocomplete = 'off', value = '' }) {
  const input = el('input', { id, name: id, type, autocomplete, class: 'input' });
  input.value = value;
  const error = el('p', { class: 'field__error', id: `${id}-error` });
  error.hidden = true;
  const node = el('div', { class: 'field' }, [el('label', { for: id, class: 'field__label', text: label }), input, error]);
  function setError(message) {
    error.textContent = message ?? '';
    error.hidden = !message;
    if (message) {
      input.setAttribute('aria-invalid', 'true');
      input.setAttribute('aria-describedby', error.id);
    } else {
      input.removeAttribute('aria-invalid');
      input.removeAttribute('aria-describedby');
    }
  }
  return { node, input, setError };
}

/**
 * A box for a message about the whole form (an error or a confirmation).
 * @returns {{ node: HTMLElement, show: (text: string, kind?: 'error' | 'success') => void, clear: () => void }}
 */
export function messageBox() {
  const node = el('p', { class: 'message', role: 'alert' });
  node.hidden = true;
  return {
    node,
    show(text, kind = 'error') {
      node.textContent = text;
      node.className = `message message--${kind}`;
      node.hidden = false;
    },
    clear() {
      node.textContent = '';
      node.hidden = true;
    },
  };
}

/**
 * Run an action while a button shows it is working, so it cannot be pressed twice.
 * @param {HTMLButtonElement} button
 * @param {string} busyText text to show while working
 * @param {() => Promise<void>} action
 */
export async function whileBusy(button, busyText, action) {
  const label = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  try {
    await action();
  } finally {
    button.disabled = false;
    button.textContent = label;
  }
}

/**
 * A checklist under a new-password box that ticks off each rule as the person types.
 * @param {HTMLInputElement} input the password box
 * @param {(value: string) => { id: string, label: string, met: boolean }[]} rulesFor
 * @returns {HTMLElement}
 */
export function passwordChecklist(input, rulesFor) {
  const list = el('ul', { class: 'rules', 'aria-label': 'Password must have' });
  const rows = rulesFor('').map((rule) => {
    const mark = el('span', { class: 'rules__mark', 'aria-hidden': 'true' });
    const status = el('span', { class: 'rules__status' });
    const row = el('li', { class: 'rules__item' }, [mark, el('span', { text: rule.label }), status]);
    list.append(row);
    return { id: rule.id, row, mark, status };
  });
  function update() {
    const rules = rulesFor(input.value);
    for (const { id, row, mark, status } of rows) {
      const met = rules.find((rule) => rule.id === id)?.met === true;
      row.className = met ? 'rules__item rules__item--met' : 'rules__item';
      mark.textContent = met ? '✓' : '•';
      // Read out by screen readers, hidden from view.
      status.textContent = met ? ' (done)' : ' (still needed)';
    }
  }
  input.addEventListener('input', update);
  update();
  return list;
}

/**
 * A pop-up asking the person to confirm before something that is hard to undo.
 * @param {{ title: string, text?: string, confirm?: string, cancel?: string }} options
 * @returns {Promise<boolean>} true when they pressed the confirm button
 */
export function confirmDialog({ title, text = '', confirm = 'Yes', cancel = 'Cancel' }) {
  return new Promise((resolve) => {
    const yes = el('button', { type: 'button', class: 'button button--primary', text: confirm });
    const no = el('button', { type: 'button', class: 'button button--quiet', text: cancel });
    const dialog = el('dialog', { class: 'confirm', 'aria-labelledby': 'confirm-title' }, [
      el('h2', { class: 'confirm__title', id: 'confirm-title', text: title }),
      ...(text ? [el('p', { class: 'confirm__text', text })] : []),
      el('div', { class: 'confirm__buttons' }, [no, yes]),
    ]);
    let answer = false;
    yes.addEventListener('click', () => { answer = true; dialog.close(); });
    no.addEventListener('click', () => dialog.close());
    // Escape and the backdrop both mean "no".
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
    dialog.addEventListener('close', () => { dialog.remove(); resolve(answer); });
    document.body.append(dialog);
    if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    no.focus();
  });
}
