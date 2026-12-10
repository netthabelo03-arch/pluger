// Run safe: start a run, the top three of the scoreboard, crews to run with, and routes rated by runners.
// Also the forms to start a crew (#/run/crew) and add a route (#/run/route).

import { installCard } from './run-app.js';
import { rewardCard } from './shoes.js';
import { crewBoardPanel, boardPreview } from './board.js';
import { listCrews, requestCrew, leaveCrew, crewPeople, decideCrew, createCrew, listRoutes, rateRoute, addRoute, crewMessages, sendCrewMessage, removeCrewMessage, crewUnread, markCrewChatRead } from '../community/api.js';
import { crewSchedule, feltSafe, checkCrew, checkRoute, WEEKDAYS, mostJoinedFirst, crewJoinState, checkCrewNote, CREW_NOTE_MAX, checkChatMessage, chatTime, CHAT_MAX } from '../community/rules.js';
import { cleanPoint, nearestFirst, routeStart, crewMeet, awayText, directionsLink, crewCalendar, checkMeetPoint } from '../community/safety.js';
import { needLogin, reportControl, screenHead, activityIcon } from '../community/ui.js';
import { ACTIVITY_RULES, ACTIVITIES, DEFAULT_ACTIVITY } from '../community/board.js';
import { coachPrefs, saveCoachPrefs } from '../community/coach.js';
import { input, showErrors, sampleNote } from '../market/ui.js';
import { isDemo } from '../auth/api.js';
import { friendlyAuthError } from '../auth/errors.js';
import { tabBar } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

let areaFilter = '';
let here = null; // the viewer's location for "Near me" (kept only in this tab, never sent)

/** Ask the phone where it is, once. Resolves to a point or throws a message. */
export function whereAmI() {
  return new Promise((resolve, reject) => {
    if (!('geolocation' in navigator)) { reject(new Error('This browser can’t find your location.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => {
        const point = cleanPoint(p.coords.latitude, p.coords.longitude);
        if (point) resolve(point); else reject(new Error('That location is outside South Africa.'));
      },
      (e) => reject(new Error(e.code === 1 ? 'Location is blocked. Allow it for Pluger in your browser settings.' : 'Couldn’t find your location. Try again outside.')),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 60000 },
    );
  });
}

/** "Use where I am now": an optional map pin for a form. */
function pinControl({ label, hint }) {
  let point = null;
  const status = el('p', { class: 'field__hint', text: hint });
  const button = el('button', { type: 'button', class: 'button button--quiet button--small', text: label });
  const clear = el('button', { type: 'button', class: 'text-link', text: 'Remove pin' });
  clear.hidden = true;
  button.addEventListener('click', () => whileBusy(button, 'Finding you…', async () => {
    try {
      point = await whereAmI();
      status.replaceChildren('Pinned. ', el('a', { href: directionsLink(point), target: '_blank', rel: 'noopener', class: 'text-link', text: 'Check it on the map' }));
      clear.hidden = false;
    } catch (e) { status.textContent = e.message; }
  }));
  clear.addEventListener('click', () => { point = null; status.textContent = hint; clear.hidden = true; });
  return { node: el('div', { class: 'field' }, [el('div', { class: 'line__actions' }, [button, clear]), status]), get point() { return point; } };
}

/** Download a crew's calendar file (repeats on its run days, reminder 1 hour before). */
function calendarLink(crew) {
  const a = el('a', { href: '#', class: 'text-link', text: 'Add to calendar' });
  a.addEventListener('click', (event) => {
    event.preventDefault();
    const ics = crewCalendar(crew, { url: `${window.location.origin}${window.location.pathname}#/run` });
    if (!ics) return;
    const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar' }));
    const link = el('a', { href: url, download: `${crew.name.replace(/[^\w]+/g, '-').toLowerCase()}.ics` });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  });
  return a;
}

export async function renderRun({ session, navigate }) {
  const userId = session?.user?.id ?? null;
  const [crews, routes, reward] = await Promise.all([listCrews(userId), listRoutes(userId), rewardCard(userId).catch(() => [])]);

  const near = el('button', { type: 'button', class: 'chip-link chip-link--small', 'aria-pressed': String(Boolean(here)), text: here ? 'Near me ✓' : 'Near me' });
  const nearNote = el('span', { class: 'line__meta' });
  near.addEventListener('click', () => {
    if (here) { here = null; near.textContent = 'Near me'; near.setAttribute('aria-pressed', 'false'); nearNote.textContent = ''; draw(); return; }
    whileBusy(near, 'Finding you…', async () => {
      try { here = await whereAmI(); near.textContent = 'Near me ✓'; near.setAttribute('aria-pressed', 'true'); nearNote.textContent = 'Nearest first. Your location stays on this phone.'; draw(); } catch (e) { nearNote.textContent = e.message; }
    });
  });

  const areas = [...new Set([...crews.map((c) => c.area), ...routes.map((r) => r.area)])].sort();
  const area = el('select', { class: 'input input--small', 'aria-label': 'Area' }, [el('option', { value: '', text: 'All areas' }), ...areas.map((a) => el('option', { value: a, text: a }))]);
  area.value = areas.includes(areaFilter) ? areaFilter : '';
  const crewList = el('div', { class: 'stack' });
  const routeList = el('div', { class: 'stack' });

  const myName = session?.user?.user_metadata?.full_name || session?.user?.email?.split('@')[0] || 'A runner';

  /** The starter's panel: runners waiting (approve or decline) and members (remove). */
  function peoplePanel(crew, redraw) {
    const box = el('div', { class: 'crew-people' }, [el('p', { class: 'line__meta', text: 'Loading…' })]);
    (async () => {
      try {
        const people = await crewPeople(crew.id, userId);
        const waiting = people.filter((p) => p.status === 'pending');
        const members = people.filter((p) => p.status === 'approved');
        const person = (p) => {
          const error = el('p', { class: 'field__error', role: 'alert' });
          error.hidden = true;
          const act = (button, approve) => button.addEventListener('click', () => whileBusy(button, '…', async () => {
            try {
              await decideCrew(crew.id, p.user_id, approve, userId);
              if (p.status === 'pending') crew.waiting = Math.max(0, crew.waiting - 1);
              if (approve) crew.members += 1;
              else if (p.status === 'approved') crew.members -= 1;
              redraw();
            } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
          }));
          const buttons = p.status === 'pending'
            ? [el('button', { type: 'button', class: 'button button--primary button--small', text: 'Approve' }), el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Decline' })]
            : [el('button', { type: 'button', class: 'button button--quiet button--small', text: 'Remove' })];
          if (p.status === 'pending') { act(buttons[0], true); act(buttons[1], false); } else act(buttons[0], false);
          return el('div', { class: 'crew-person' }, [
            el('div', { class: 'line__body' }, [
              el('b', { text: p.name }),
              ...(p.note ? [el('span', { class: 'line__meta', text: `“${p.note}”` })] : []),
              el('span', { class: 'line__meta', text: p.other_crews ? `In ${p.other_crews} other crew${p.other_crews === 1 ? '' : 's'}` : 'Not in other crews yet' }),
              error,
            ]),
            el('div', { class: 'crew-person__actions' }, buttons),
          ]);
        };
        box.replaceChildren(
          el('b', { text: waiting.length ? `Waiting (${waiting.length})` : 'Nobody waiting' }),
          ...waiting.map(person),
          ...(members.length ? [el('b', { text: `Members (${members.length})` }), ...members.map(person)] : []),
          el('p', { class: 'line__meta', text: 'Only approve people you are happy to run with. Removed or declined runners can ask again after a week.' }),
        );
      } catch (e) { box.replaceChildren(el('p', { class: 'field__error', text: friendlyAuthError(e) })); }
    })();
    return box;
  }

  /** "Say hi" form sent with a request to join. */
  function askForm(crew, done) {
    const note = el('textarea', { class: 'input', rows: '2', maxlength: String(CREW_NOTE_MAX), 'aria-label': 'Note to the crew starter', placeholder: 'Optional, like "I run 6 min/km and live nearby."' });
    const send = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Send request' });
    const error = el('p', { class: 'field__error', role: 'alert' });
    error.hidden = true;
    const form = el('form', { class: 'crew-ask' }, [
      el('label', { class: 'line__meta', text: 'Say hi to the crew starter. They see your name and this note.' }),
      note, error, send,
    ]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const checked = checkCrewNote(note.value);
      if (!checked.ok) { error.textContent = checked.error; error.hidden = false; return; }
      whileBusy(send, 'Sending…', async () => {
        try { crew.status = await requestCrew(crew.id, userId, checked.note, myName); done(); } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
      });
    });
    return form;
  }

  const crewNote = el('p', { class: 'line__meta' });

  // Unread messages per crew, shown on each "Crew chat" button; checked again every 20 seconds.
  const unread = userId ? await crewUnread(userId).catch(() => ({})) : {};
  function paintChatButton(button, count) {
    const open = button.getAttribute('aria-expanded') === 'true';
    button.replaceChildren(open ? 'Close chat' : 'Crew chat', ...(!open && count ? [el('span', { class: 'chat__count', text: count > 99 ? '99+' : String(count) })] : []));
    button.setAttribute('aria-label', open ? 'Close chat' : count ? `Crew chat, ${count} new message${count === 1 ? '' : 's'}` : 'Crew chat');
  }
  function setUnread(crewId, count) {
    unread[crewId] = count;
    document.querySelectorAll(`[data-crew-chat="${crewId}"]`).forEach((b) => paintChatButton(b, count));
  }
  if (userId) {
    const poll = setInterval(async () => {
      if (!document.querySelector('[data-crew-chat]')) { clearInterval(poll); return; }
      if (document.hidden) return;
      const fresh = await crewUnread(userId).catch(() => null);
      if (!fresh) return;
      for (const b of document.querySelectorAll('[data-crew-chat]')) {
        const id = b.getAttribute('data-crew-chat');
        if (b.getAttribute('aria-expanded') !== 'true') setUnread(id, fresh[id] ?? 0);
      }
    }, 20000);
  }

  // Group chat for the crew starter and approved runners. Refreshes every 8 seconds while open.
  function chatPanel(crew) {
    const list = el('div', { class: 'chat__list', role: 'log', 'aria-live': 'polite', 'aria-label': `${crew.name} chat` });
    const box = el('textarea', { class: 'input chat__input', rows: '2', maxlength: String(CHAT_MAX), 'aria-label': 'Message to the crew', placeholder: 'Message the crew, like "Meeting at the gate at 5:30"' });
    const send = el('button', { type: 'submit', class: 'button button--primary button--small', text: 'Send' });
    const error = el('p', { class: 'field__error', role: 'alert' });
    error.hidden = true;
    let lastKey = '';
    let timer = null;
    async function draw(scroll = false) {
      let messages;
      try { messages = await crewMessages(crew.id, userId); } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; return; }
      const key = messages.map((m) => `${m.id}${m.removed ? 'x' : ''}`).join(',');
      if (key === lastKey) return;
      lastKey = key;
      markCrewChatRead(crew.id, userId).catch(() => {});
      setUnread(crew.id, 0);
      const nearBottom = list.scrollHeight - list.scrollTop - list.clientHeight < 60;
      list.replaceChildren(...(messages.length ? messages.map((m) => {
        const mine = m.sender_id === userId;
        const canRemove = !m.removed && (mine || crew.own);
        const remove = canRemove ? el('button', { type: 'button', class: 'text-button chat__remove', text: 'Remove' }) : null;
        remove?.addEventListener('click', () => whileBusy(remove, '…', async () => {
          try { await removeCrewMessage(m.id, userId); await draw(); } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
        }));
        return el('div', { class: `chat__msg${mine ? ' chat__msg--mine' : ''}` }, [
          el('span', { class: 'chat__who', text: `${mine ? 'You' : m.sender_name} · ${chatTime(m.created_at)}` }),
          m.removed ? el('i', { class: 'chat__gone', text: 'Message removed' }) : el('p', { class: 'chat__body', text: m.body }),
          ...(remove ? [remove] : []),
        ]);
      }) : [el('p', { class: 'line__meta chat__empty', text: 'No messages yet. Say hi to your crew.' })]));
      if (scroll || nearBottom) list.scrollTop = list.scrollHeight;
    }
    const form = el('form', { class: 'chat__form' }, [box, send]);
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      const check = checkChatMessage(box.value);
      if (!check.ok) { error.textContent = check.error; error.hidden = false; return; }
      error.hidden = true;
      whileBusy(send, '…', async () => {
        try { await sendCrewMessage(crew.id, check.body, userId, myName); box.value = ''; await draw(true); } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
      });
    });
    box.addEventListener('keydown', (event) => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); } });
    const panel = el('div', { class: 'chat' }, [
      list, error, form,
      el('p', { class: 'field__hint', text: 'Only this crew sees these messages. Never share your home address or ID here; messages are deleted after 90 days.' }),
    ]);
    draw(true);
    timer = setInterval(() => { if (!panel.isConnected) { clearInterval(timer); return; } if (!document.hidden) draw(); }, 8000);
    return panel;
  }

  function crewRow(crew) {
    const state = crewJoinState(crew);
    const redraw = () => {
      Object.assign(crews.find((c) => c.id === crew.id) ?? {}, crew);
      row.replaceWith(crewRow(crew));
    };
    const panel = el('div', { class: 'crew__panel' });
    const error = el('p', { class: 'field__error', role: 'alert' });
    error.hidden = true;
    let button;
    if (crew.own) {
      button = el('button', { type: 'button', class: crew.waiting ? 'vote vote--accent' : 'vote', 'aria-expanded': 'false', text: crew.waiting ? `Runners (${crew.waiting})` : 'Runners' });
      button.addEventListener('click', () => {
        const open = button.getAttribute('aria-expanded') === 'true';
        button.setAttribute('aria-expanded', String(!open));
        panel.replaceChildren(...(open ? [] : [peoplePanel(crew, redraw)]));
      });
    } else {
      button = el('button', { type: 'button', class: crew.status === 'approved' ? 'vote vote--on' : crew.status === 'none' ? 'vote vote--accent' : 'vote', 'aria-pressed': String(crew.status === 'approved'), text: state.button });
      if (state.disabled) button.disabled = true;
      let armed = false;
      button.addEventListener('click', () => {
        if (!userId) { needLogin(navigate); return; }
        if (crew.status === 'none') {
          const open = panel.childElementCount > 0;
          panel.replaceChildren(...(open ? [] : [askForm(crew, redraw)]));
          return;
        }
        if (crew.status === 'approved' && !armed) {
          armed = true;
          button.textContent = 'Tap again to leave';
          setTimeout(() => { armed = false; if (button.isConnected) button.textContent = state.button; }, 4000);
          return;
        }
        whileBusy(button, '…', async () => {
          try {
            await leaveCrew(crew.id, userId);
            if (crew.status === 'approved') crew.members -= 1;
            crew.status = 'none';
            crew.joined = false;
            redraw();
          } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
        });
      });
    }
    const { button: reportButton, holder } = reportControl({ kind: 'crew', itemId: crew.id, session, navigate });
    const inside = crew.own || crew.status === 'approved';
    const chatBox = el('div', { class: 'crew__chat' });
    const chatButton = inside ? el('button', { type: 'button', class: 'text-button chat__toggle', 'aria-expanded': 'false', 'data-crew-chat': crew.id }) : null;
    if (chatButton) paintChatButton(chatButton, unread[crew.id] ?? 0);
    // The crew's panel has two tabs: Chat and Scoreboard. Each button opens the panel on its tab.
    const boardButton = inside ? el('button', { type: 'button', class: 'text-button chat__toggle', 'aria-expanded': 'false', 'data-crew-board': crew.id, text: 'Scoreboard' }) : null;
    let openTab = '';
    function showPanel(tab) {
      openTab = openTab === tab ? '' : tab;
      chatButton.setAttribute('aria-expanded', String(openTab === 'chat'));
      boardButton.setAttribute('aria-expanded', String(openTab === 'board'));
      paintChatButton(chatButton, openTab === 'chat' ? 0 : (unread[crew.id] ?? 0));
      if (!openTab) { chatBox.replaceChildren(); return; }
      const tabs = [['chat', 'Chat'], ['board', 'Scoreboard']].map(([id, text]) => {
        const b = el('button', { type: 'button', class: 'seg__tab', role: 'tab', 'aria-selected': String(id === openTab), text });
        b.addEventListener('click', () => { if (id !== openTab) { openTab = ''; showPanel(id); } });
        return b;
      });
      chatBox.replaceChildren(
        el('div', { class: 'seg', role: 'tablist', 'aria-label': `${crew.name}: chat or scoreboard` }, tabs),
        openTab === 'chat' ? chatPanel(crew) : crewBoardPanel(crew, { session }),
      );
    }
    chatButton?.addEventListener('click', () => showPanel('chat'));
    boardButton?.addEventListener('click', () => showPanel('board'));
    const row = el('div', { class: 'crew' }, [
      el('div', { class: 'line__body' }, [
        el('b', { text: crew.name }),
        el('span', { class: 'line__meta', text: `${crew.area} · ${crewSchedule(crew)} · ${crew.members} runner${crew.members === 1 ? '' : 's'}${crew.km != null ? ` · ${awayText(crew.km)}` : ''}` }),
        ...(crew.meet_point ? [el('span', { class: 'line__meta', text: `Meet: ${crew.meet_point}` })] : []),
        ...(crew.pace ? [el('span', { class: 'line__meta', text: crew.pace })] : []),
        el('div', { class: 'line__actions' }, [
          ...(crewMeet(crew) ? [el('a', { href: directionsLink(crewMeet(crew)), target: '_blank', rel: 'noopener', class: 'text-link', text: 'Directions' })] : []),
          ...(chatButton ? [chatButton, boardButton] : []),
          calendarLink(crew),
          reportButton,
        ]),
        ...(state.line ? [el('span', { class: 'line__meta crew__state', text: state.line })] : []),
        holder,
        error,
      ]),
      button,
      panel,
      chatBox,
    ]);
    return row;
  }

  function routeRow(route) {
    const { percent, count } = feltSafe(route.ratings ?? []);
    const mine = route.ratings?.find((r) => r.user_id === userId);
    const answer = (safe) => {
      const b = el('button', { type: 'button', class: mine && mine.safe === safe ? 'chip-link chip-link--small' : 'chip-link chip-link--small', text: safe ? 'Yes' : 'No' });
      b.setAttribute('aria-pressed', String(Boolean(mine) && mine.safe === safe));
      b.addEventListener('click', () => {
        if (!userId) { needLogin(navigate); return; }
        whileBusy(b, '…', async () => {
          try {
            await rateRoute(route.id, userId, safe);
            route.ratings = [...(route.ratings ?? []).filter((r) => r.user_id !== userId), { user_id: userId, safe }];
            Object.assign(routes.find((r) => r.id === route.id) ?? {}, { ratings: route.ratings });
            row.replaceWith(routeRow(route));
          } catch (e) { b.after(el('span', { class: 'field__error', text: friendlyAuthError(e) })); }
        });
      });
      return b;
    };
    const tone = percent === null ? 'none' : percent >= 70 ? 'good' : percent >= 50 ? 'mid' : 'low';
    const { button: reportButton, holder } = reportControl({ kind: 'route', itemId: route.id, session, navigate });
    const row = el('div', { class: 'route' }, [
      el('div', { class: 'line__body' }, [
        el('b', { text: route.name }),
        el('span', { class: 'line__meta', text: [route.area, `${route.distance_km} km`, route.tip, route.km != null ? `start ${awayText(route.km)}` : ''].filter(Boolean).join(' · ') }),
        ...(routeStart(route) ? [el('div', { class: 'line__actions' }, [el('a', { href: directionsLink(routeStart(route)), target: '_blank', rel: 'noopener', class: 'text-link', text: 'Directions to the start' })])] : []),
        el('div', { class: 'route__ask' }, [el('span', { class: 'line__meta', text: 'Did you feel safe here?' }), answer(true), answer(false)]),
        el('div', { class: 'line__actions' }, [reportButton]),
        holder,
      ]),
      el('div', { class: `safe safe--${tone}` }, [el('b', { text: percent === null ? '–' : `${percent}%` }), el('span', { text: percent === null ? `${count} of 3 answers` : `felt safe (${count})` })]),
    ]);
    return row;
  }

  function draw() {
    areaFilter = area.value;
    crewNote.textContent = `${here ? 'Nearest first' : 'Most joined first'}. Each crew\u2019s starter approves who joins.`;
    // Most joined crews on top (unless "Near me" sorts by distance).
    let shownCrews = mostJoinedFirst(crews.filter((c) => !areaFilter || c.area === areaFilter)).map((c) => ({ ...c, km: null }));
    let shownRoutes = routes.filter((r) => !areaFilter || r.area === areaFilter).map((r) => ({ ...r, km: null }));
    if (here) {
      shownCrews = nearestFirst(shownCrews, here, crewMeet);
      shownRoutes = nearestFirst(shownRoutes, here, routeStart);
    }
    crewList.replaceChildren(...(shownCrews.length ? shownCrews.map(crewRow) : [el('p', { class: 'lead', text: 'No crews here yet. Start one.' })]));
    routeList.replaceChildren(...(shownRoutes.length ? shownRoutes.map(routeRow) : [el('p', { class: 'lead', text: 'No routes here yet. Add one you know.' })]));
  }
  area.addEventListener('change', draw);
  draw();

  // The Start button. What the person chose last is remembered with the recorder's own
  // choice (the same saved setting), so the two can never disagree.
  let doing = ACTIVITY_RULES[coachPrefs().activity] ? coachPrefs().activity : DEFAULT_ACTIVITY;
  const circleInner = el('span', { class: 'start-circle__inner' });
  const circle = el('a', { href: '#/run/record', class: 'start-circle' }, [circleInner]);
  const note = el('p', { class: 'line__meta start-circle__note' });
  const boardSlot = el('div', { class: 'board-slot' });
  const choices = ACTIVITIES.map((id) => {
    const button = el('button', { type: 'button', class: 'start-pick__choice' }, [activityIcon(id, 18), el('span', { text: ACTIVITY_RULES[id].name })]);
    button.addEventListener('click', () => {
      if (id === doing) return;
      doing = id;
      saveCoachPrefs({ ...coachPrefs(), activity: id });
      drawStart();
    });
    return { id, button };
  });
  function drawStart() {
    const thing = ACTIVITY_RULES[doing].doing; // run, walk, ride
    circle.setAttribute('aria-label', `Start my ${thing}`);
    circleInner.replaceChildren(activityIcon(doing, 46), el('b', { text: 'Start' }), el('span', { text: `my ${thing}` }));
    note.textContent = `Records your ${thing}. Share your live location from there.`;
    for (const c of choices) c.button.setAttribute('aria-pressed', String(c.id === doing));
    boardSlot.replaceChildren(boardPreview({ session, activity: doing }));
  }
  drawStart();

  return [
    screenHead('Run safe'),
    ...installCard(),
    ...reward,
    // One thing to do here: start. The button starts what the person did last; Run, Walk and
    // Cycle sit under it. Sharing a live location is on the Start screen, past runs are on
    // the My runs tab, emergency contacts on the SOS tab.
    circle,
    el('div', { class: 'start-pick', role: 'group', 'aria-label': 'What are you doing?' }, choices.map((c) => c.button)),
    note,
    el('p', { class: 'line__meta start-circle__laptop', text: 'Recording a run needs a phone: open Pluger Run on your phone to start one.' }),
    // The top three of that activity's board, right under the Start button.
    boardSlot,
    el('div', { class: 'filters' }, [area, near]),
    nearNote,
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: areaFilter ? `Crews in ${areaFilter}` : 'Crews' }), el('a', { href: '#/run/crew', class: 'see-all', text: 'Start a crew' })]),
    crewNote,
    crewList,
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: 'Routes rated by runners' }), el('a', { href: '#/run/route', class: 'see-all', text: 'Add a route' })]),
    routeList,
    ...sampleNote(isDemo()),
    tabBar('home'),
  ];
}

export function renderRunCrew({ session, navigate }) {
  const fields = {
    name: input({ id: 'c-name', label: 'Crew name' }),
    area: input({ id: 'c-area', label: 'Area', hint: 'Where you meet, like Soweto or Durban North.' }),
    time: input({ id: 'c-time', label: 'Start time', type: 'time', value: '05:30' }),
    pace: input({ id: 'c-pace', label: 'Pace (optional)', hint: 'Like "Easy, 6 to 7 min/km" or "All paces".' }),
    meet: input({ id: 'c-meet', label: 'Where you meet', hint: 'A public place runners can find, like "Zoo Lake main gate".' }),
  };
  const pin = pinControl({ label: 'Pin the meeting place (I’m there now)', hint: 'Optional: only if you are at the meeting place. Never pin your home.' });
  const dayBoxes = WEEKDAYS.map((d) => {
    const box = el('input', { type: 'checkbox', id: `c-day-${d}`, value: d, class: 'check__box' });
    return { d, box, node: el('label', { class: 'day', for: box.id }, [box, el('span', { text: d })]) };
  });
  const daysError = el('p', { class: 'field__error', role: 'alert' });
  daysError.hidden = true;
  const message = messageBox();
  const save = el('button', { type: 'submit', class: 'button button--primary', text: 'Start crew' });
  const form = el('form', { class: 'form', novalidate: '' }, [
    fields.name.node, fields.area.node,
    el('fieldset', { class: 'field days' }, [el('legend', { class: 'field__label', text: 'Run days' }), el('div', { class: 'days__row' }, dayBoxes.map((x) => x.node)), daysError]),
    fields.time.node, fields.pace.node, fields.meet.node, pin.node, message.node, save,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { ok, errors, value } = checkCrew({ name: fields.name.input.value, area: fields.area.input.value, time: fields.time.input.value, pace: fields.pace.input.value, days: dayBoxes.filter((x) => x.box.checked).map((x) => x.d) });
    const meet = checkMeetPoint(fields.meet.input.value);
    if (!meet.ok) errors.meet = meet.error;
    showErrors(fields, errors);
    daysError.textContent = errors.days ?? '';
    daysError.hidden = !errors.days;
    if (!ok || !meet.ok) return;
    const crew = { ...value, meet_point: meet.value, meet_lat: pin.point?.lat ?? null, meet_lng: pin.point?.lng ?? null };
    await whileBusy(save, 'Saving…', async () => {
      try { await createCrew(session.user.id, crew); navigate('#/run'); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });
  return [screenHead('Start a crew', '#/run'), el('p', { class: 'lead', text: 'Meet in a public place and never leave a runner behind. You approve who joins.' }), form, tabBar('home')];
}

export function renderRunRoute({ session, navigate }) {
  const fields = {
    name: input({ id: 'r-name', label: 'Route name', hint: 'Start and end, like "Vilakazi St to Orlando Stadium".' }),
    area: input({ id: 'r-area', label: 'Area' }),
    distanceKm: input({ id: 'r-km', label: 'Distance', inputmode: 'decimal', suffix: 'km', hint: 'Like 0.7 or 5. A comma works too.' }),
    tip: input({ id: 'r-tip', label: 'Safety tip (optional)', hint: 'Like "best before 18:00" or "lit until 19:00".' }),
  };
  const pin = pinControl({ label: 'Pin the start (I’m there now)', hint: 'Optional: runners get directions to the start. Pin a public place, never your home.' });
  const message = messageBox();
  const save = el('button', { type: 'submit', class: 'button button--primary', text: 'Add route' });
  const form = el('form', { class: 'form', novalidate: '' }, [...Object.values(fields).map((f) => f.node), pin.node, message.node, save]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const { ok, errors, value } = checkRoute(Object.fromEntries(Object.entries(fields).map(([k, f]) => [k, f.input.value])));
    showErrors(fields, errors);
    if (!ok) return;
    await whileBusy(save, 'Saving…', async () => {
      try { await addRoute(session.user.id, { ...value, start_lat: pin.point?.lat ?? null, start_lng: pin.point?.lng ?? null }); navigate('#/run'); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });
  return [screenHead('Add a route', '#/run'), el('p', { class: 'lead', text: 'Other runners answer "Did you feel safe here?". The % shows once 3 have answered.' }), form, tabBar('home')];
}
