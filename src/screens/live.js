// Sharing my run: a private link for a buddy, my live location while this
// screen is open, SOS, and ending (which deletes my location).

import { startShare, myShare, sendLocation, setSos, endShare, myContacts, smsOn, sendSosTexts, myCircle, sendSosPush } from '../community/api.js';
import { sosText, smsLink, sosPushNote } from '../community/safety.js';
import { SOS_NOW_KEY } from '../community/sos-button.js';
import { EMERGENCY, SEND_EVERY_MS, whatsappLink, shouldSend, ago, shareEnded } from '../community/rules.js';
import { screenHead } from '../community/ui.js';
import { locateOnce } from '../community/locate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { displayName } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

/** The buddy link for a share code. */
export function buddyUrl(token) {
  return `${window.location.origin}${window.location.pathname}#/live/${token}`;
}

let stopWatching = () => {};

export async function renderLive({ session, navigate }) {
  stopWatching();
  const { profile } = await loadViewer(session);
  const raw = displayName(profile, session);
  const name = raw.charAt(0).toUpperCase() + raw.slice(1);
  let share = await myShare(session.user.id);
  if (shareEnded(share)) share = null;
  // SOS from beside Start a run: start sharing if needed, then turn SOS on.
  let sosNow = false;
  try { sosNow = sessionStorage.getItem(SOS_NOW_KEY) === '1'; sessionStorage.removeItem(SOS_NOW_KEY); } catch { /* no storage */ }
  // Sharing only starts once the phone's location is on.
  let locationOff = null;
  if (sosNow && !share) {
    try { await locateOnce(); await startShare(session.user.id, name); share = await myShare(session.user.id); } catch (e) { if (e?.code === 'location_off') locationOff = e.message; }
  }

  const message = messageBox();
  if (!share) {
    const start = el('button', { type: 'button', class: 'button button--primary', text: 'Start sharing' });
    start.addEventListener('click', () => whileBusy(start, 'Checking your location…', async () => {
      message.clear();
      try {
        await locateOnce();
        await startShare(session.user.id, name);
        navigate('#/run/live');
      } catch (e) { message.show(e?.code === 'location_off' ? e.message : friendlyAuthError(e)); }
    }));
    if (locationOff) message.show(`SOS couldn’t start: ${locationOff}`);
    return [
      screenHead('Share my location', '#/run'),
      el('ul', { class: 'plain-list' }, [
        el('li', { text: 'Turn on Location on your phone first: sharing only starts once Pluger can see where you are.' }),
        el('li', { text: 'You get a private link to send to a buddy on WhatsApp.' }),
        el('li', { text: 'Your buddy sees where you are, updated every 15 seconds while this screen is open.' }),
        el('li', { text: 'SOS alerts your buddy and your emergency contacts, with the emergency numbers.' }),
        el('li', { text: 'When you end sharing, your location is deleted. Shares end by themselves after 4 hours.' }),
      ]),
      message.node,
      ...(locationOff ? [el('p', { class: 'sos-note' }, ['In danger? Call ', ...EMERGENCY.flatMap((e, i) => [i ? ' · ' : '', `${e.name} `, el('a', { href: `tel:${e.number}`, text: e.number })])])] : []),
      start,
      el('a', { href: '#/run/contacts', class: 'text-link', text: 'Set up emergency contacts for SOS' }),
    ];
  }
  const [contacts, serverTexts, circle] = await Promise.all([
    myContacts(session.user.id).catch(() => []),
    smsOn().catch(() => false),
    myCircle(session.user.id).catch(() => ({ members: [], circles: [] })),
  ]);
  const members = circle.members;
  let pushNote = '';

  const url = buddyUrl(share.token);
  const link = el('input', { class: 'input', value: url, readonly: '', 'aria-label': 'Share link' });
  const copy = el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Copy' });
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(url); copy.textContent = 'Copied'; } catch { link.select(); copy.textContent = 'Select and copy'; }
  });

  const dot = el('span', { class: 'live-dot', 'aria-hidden': 'true' });
  const statusTitle = el('b', { text: 'Waiting for your location…' });
  const statusText = el('span', { class: 'line__meta', text: 'Allow location when your phone asks.' });
  const status = el('div', { class: 'live-status' }, [dot, el('div', { class: 'line__body' }, [statusTitle, statusText])]);

  let sos = share.sos === true;
  let textNote = '';
  const sosBox = el('div');
  const textLink = () => el('a', { href: smsLink(contacts.map((c) => c.phone), sosText(name, url)), class: 'button button--primary', text: contacts.length === 1 ? `Text ${contacts[0].name}` : 'Text my emergency contacts' });
  function drawSos() {
    if (sos) {
      const off = el('button', { type: 'button', class: 'button button--quiet', text: 'I’m safe, turn SOS off' });
      off.addEventListener('click', () => toggleSos(false, off));
      const contactPart = [
        ...(pushNote ? [el('span', { text: pushNote })] : []),
        ...(contacts.length
          ? [...(textNote ? [el('span', { text: textNote })] : []), ...(textNote.startsWith('Texted') ? [] : [textLink()])]
          : members.length ? [] : [el('a', { href: '#/run/contacts', class: 'text-link', text: 'Add emergency contacts so SOS reaches them' })]),
      ];
      sosBox.replaceChildren(el('div', { class: 'sos-on', role: 'alert' }, [
        el('b', { text: 'SOS is on' }),
        el('span', { text: 'Your buddy sees an alert and your last location.' }),
        ...contactPart,
        el('span', {}, ['Call: ', ...EMERGENCY.flatMap((e, i) => [i ? ' · ' : '', `${e.name} `, el('a', { href: `tel:${e.number}`, text: e.number })])]),
        off,
      ]));
    } else {
      const on = el('button', { type: 'button', class: 'sos', text: 'SOS' });
      on.addEventListener('click', () => toggleSos(true, on));
      const alerted = ['your buddy', ...members.map((m) => m.name)];
      const who = `${alerted.length > 1 ? `${alerted.slice(0, -1).join(', ')} and ${alerted.at(-1)}` : alerted[0]}${contacts.length ? `${alerted.length > 1 ? ',' : ''} and texts ${contacts.map((c) => c.name).join(', ')}` : ''}`;
      sosBox.replaceChildren(on, el('p', { class: 'field__hint sos-note', text: `Alerts ${who}. It doesn’t call emergency services.` }));
    }
  }
  async function toggleSos(next, button) {
    await whileBusy(button, '…', async () => {
      try {
        await setSos(share.token, next);
        sos = next;
        last = last ? { ...last, sos: next } : last;
        textNote = '';
        pushNote = '';
        if (next && members.length) {
          try { pushNote = sosPushNote(await sendSosPush(share.token), members); } catch { pushNote = 'Couldn’t alert your safety circle on Pluger. Call or text them.'; }
        }
        if (next && contacts.length && serverTexts) {
          try {
            const result = await sendSosTexts(share.token);
            textNote = result?.sent ? `Texted ${contacts.map((c) => c.name).join(', ')}.` : 'Couldn’t text them from Pluger. Send it from your phone:';
          } catch { textNote = 'Couldn’t text them from Pluger. Send it from your phone:'; }
        } else if (next && contacts.length) {
          textNote = 'Tap to send them your live location from your phone:';
        }
        drawSos();
      } catch (e) { message.show(friendlyAuthError(e)); }
    });
  }
  drawSos();
  if (sosNow && !sos) {
    const button = sosBox.querySelector('.sos');
    if (button) toggleSos(true, button);
  }

  const end = el('button', { type: 'button', class: 'button button--quiet', text: 'End sharing and delete my location' });
  end.addEventListener('click', () => whileBusy(end, 'Ending…', async () => {
    try { stopWatching(); await endShare(share.token); navigate('#/run'); } catch (e) { message.show(friendlyAuthError(e)); }
  }));

  // Watch the location while this screen is open, and keep the screen awake.
  let last = null;
  let watchId = null;
  let wakeLock = null;
  let timer = null;
  function showSent(position) {
    statusTitle.textContent = 'Sharing live';
    statusText.textContent = `Last sent ${new Date().toLocaleTimeString('en-ZA', { hour: '2-digit', minute: '2-digit' })} · accurate to about ${Math.round(position.accuracy)} m`;
    dot.classList.add('live-dot--on');
  }
  async function send(position, force = false) {
    const next = { lat: position.latitude, lng: position.longitude, accuracy: position.accuracy, sos };
    if (!force && !shouldSend(last, next)) return;
    try {
      await sendLocation(share.token, next);
      last = { ...next, sentAt: Date.now() };
      showSent(position);
    } catch (e) {
      statusTitle.textContent = 'Could not send your location';
      statusText.textContent = `${friendlyAuthError(e)} Pluger keeps trying.`;
    }
  }
  if (!('geolocation' in navigator)) {
    statusTitle.textContent = 'This browser cannot share location';
    statusText.textContent = 'Open Pluger in Chrome or Safari on your phone.';
  } else {
    let latest = null;
    watchId = navigator.geolocation.watchPosition(
      (p) => { latest = p.coords; send(p.coords); },
      (error) => {
        statusTitle.textContent = error.code === 1 ? 'Location is blocked' : 'Finding your location…';
        statusText.textContent = error.code === 1 ? 'Allow location for Pluger in your browser settings, then reopen this screen. (Previews inside Claude cannot share location; use the live app.)' : 'Move to an open area if this takes long.';
      },
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 },
    );
    // Send at least every 15 seconds even when standing still, so the buddy knows the phone is on.
    timer = setInterval(() => { if (latest) send(latest, Date.now() - (last?.sentAt ?? 0) >= SEND_EVERY_MS); }, SEND_EVERY_MS);
  }
  try { wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: fine */ }
  stopWatching = () => {
    if (watchId !== null) navigator.geolocation.clearWatch(watchId);
    clearInterval(timer);
    wakeLock?.release?.().catch(() => {});
    watchId = null;
  };
  const leave = () => { if (!window.location.hash.startsWith('#/run/live')) { stopWatching(); window.removeEventListener('hashchange', leave); } };
  window.addEventListener('hashchange', leave);

  return [
    screenHead('Sharing my location', '#/run'),
    el('div', { class: 'share-card' }, [
      el('span', { text: 'Send this private link to your buddy:' }),
      el('div', { class: 'copy-row' }, [link, copy]),
      el('a', { href: whatsappLink(url, name), class: 'button button--primary', target: '_blank', rel: 'noopener', text: 'Send on WhatsApp' }),
    ]),
    status,
    el('p', { class: 'field__hint', text: `Keep this screen open while you run; phones stop sharing location from closed screens. Started ${ago(share.started_at)}.` }),
    sosBox,
    message.node,
    end,
  ];
}
