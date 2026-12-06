// The greeting line at the top of the Shop and Salons pages.

import { displayName } from '../shell.js';
import { greeting as greetingFor, nextTurn, GREETING_EVERY_MS } from '../greetings.js';
import { el } from '../dom.js';

/**
 * A greeting in one of South Africa's languages, for the time of day, on one line. It starts
 * with the next language each visit, then moves through the whole list, one every 3 seconds.
 * Only the Tshivenḓa greeting is signed: "Ndi matsheloni @ (stick) Masigwena".
 */
export function greetingLine(session, profile) {
  const who = session ? displayName(profile, session) : '';
  const helloBox = el('p', { class: 'greet', 'aria-live': 'off' });
  const showHello = (turn) => {
    const hello = greetingFor({ name: who, turn });
    helloBox.className = hello.signed ? 'greet greet--signed' : 'greet';
    helloBox.dataset.lang = hello.id;
    helloBox.title = [hello.language, hello.meaning].filter(Boolean).join(' · ');
    helloBox.replaceChildren(
      el('span', { class: 'greet__line', text: hello.signed ? hello.line.replace(/\.$/, '') : hello.line }),
      ...(hello.signed ? [' ', el('span', { class: 'greet__from' }, ['@ ', stickIcon(), ' Masigwena'])] : []),
    );
  };
  let helloTurn = nextTurn();
  showHello(helloTurn);
  let helloSeen = false;
  const helloTimer = setInterval(() => {
    // Stop once the page has been left (the line is no longer on it).
    if (helloBox.isConnected) helloSeen = true;
    else if (helloSeen) return clearInterval(helloTimer);
    else return;
    helloTurn += 1;
    showHello(helloTurn);
  }, GREETING_EVERY_MS);
  return helloBox;
}

/** A small bare stick with twigs, drawn in the text colour so it sits in the line with no background. */
function stickIcon() {
  const NS = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('class', 'greet__stick');
  svg.setAttribute('aria-hidden', 'true');
  const stroke = (d, width) => {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('d', d);
    path.setAttribute('fill', 'none');
    path.setAttribute('stroke', 'currentColor');
    path.setAttribute('stroke-width', String(width));
    path.setAttribute('stroke-linecap', 'round');
    path.setAttribute('stroke-linejoin', 'round');
    return path;
  };
  svg.append(
    stroke('M3 20.5 C9 16.5 16 11 21.5 4.5', 2.6),
    stroke('M12.6 12.4 C13.4 9 14 6 14.6 2', 1.5),
    stroke('M13.5 7.6 L10.8 5', 1.3),
    stroke('M9.6 17.6 C11 17 12.4 17 13.4 17.2 M12 17.1 L14 20', 1.3),
  );
  return svg;
}
