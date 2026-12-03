// A quick SOS button (on the run screen, once a run is started). Two taps, so a pocket tap does not
// alert anyone: the first asks "Tap again for SOS", the second opens Share my
// location, starts sharing if needed, and turns SOS on.

import { el } from '../dom.js';

export const SOS_NOW_KEY = 'pluger.sos.now';

export function sosButton(navigate, { className = 'sos sos--small' } = {}) {
  const button = el('button', { type: 'button', class: className, text: 'SOS', 'aria-label': 'SOS: alert my buddy, safety circle and emergency contacts' });
  let armed = false;
  let timer = null;
  button.addEventListener('click', () => {
    if (!armed) {
      armed = true;
      button.textContent = 'Tap again';
      button.classList.add('sos--armed');
      timer = setTimeout(() => { armed = false; button.textContent = 'SOS'; button.classList.remove('sos--armed'); }, 4000);
      return;
    }
    clearTimeout(timer);
    try { sessionStorage.setItem(SOS_NOW_KEY, '1'); } catch { /* still opens the screen */ }
    navigate('#/run/live');
  });
  return button;
}
