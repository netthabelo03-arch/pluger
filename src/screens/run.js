// Run safe: share my run, crews to run with, and routes rated by runners.
// Also the forms to start a crew (#/run/crew) and add a route (#/run/route).

import { listCrews, joinCrew, createCrew, listRoutes, rateRoute, addRoute } from '../community/api.js';
import { crewSchedule, feltSafe, checkCrew, checkRoute, WEEKDAYS } from '../community/rules.js';
import { cleanPoint, nearestFirst, routeStart, crewMeet, awayText, directionsLink, crewCalendar, checkMeetPoint } from '../community/safety.js';
import { needLogin, reportControl, screenHead } from '../community/ui.js';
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
  const [crews, routes] = await Promise.all([listCrews(userId), listRoutes(userId)]);

  const share = el('div', { class: 'share-card' }, [
    el('b', { class: 'share-card__title', text: 'Share my run' }),
    el('span', { text: 'Send a buddy a private live map. It stops when you finish.' }),
    el('a', { href: '#/run/live', class: 'button button--primary', text: 'Start sharing my location' }),
    el('a', { href: '#/run/contacts', class: 'text-link', text: 'Emergency contacts for SOS' }),
  ]);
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

  function crewRow(crew) {
    const button = el('button', { type: 'button', class: crew.joined ? 'vote vote--on' : 'vote vote--pink', 'aria-pressed': String(crew.joined), text: crew.joined ? 'Joined' : 'Join' });
    const error = el('p', { class: 'field__error', role: 'alert' });
    error.hidden = true;
    button.addEventListener('click', () => {
      if (!userId) { needLogin(navigate); return; }
      whileBusy(button, '…', async () => {
        try {
          await joinCrew(crew.id, userId, !crew.joined);
          crew.joined = !crew.joined;
          crew.members += crew.joined ? 1 : -1;
          Object.assign(crews.find((c) => c.id === crew.id) ?? {}, { joined: crew.joined, members: crew.members });
          row.replaceWith(crewRow(crew));
        } catch (e) { error.textContent = friendlyAuthError(e); error.hidden = false; }
      });
    });
    const { button: reportButton, holder } = reportControl({ kind: 'crew', itemId: crew.id, session, navigate });
    const row = el('div', { class: 'crew' }, [
      el('div', { class: 'line__body' }, [
        el('b', { text: crew.name }),
        el('span', { class: 'line__meta', text: `${crew.area} · ${crewSchedule(crew)} · ${crew.members} runner${crew.members === 1 ? '' : 's'}${crew.km != null ? ` · ${awayText(crew.km)}` : ''}` }),
        ...(crew.meet_point ? [el('span', { class: 'line__meta', text: `Meet: ${crew.meet_point}` })] : []),
        ...(crew.pace ? [el('span', { class: 'line__meta', text: crew.pace })] : []),
        el('div', { class: 'line__actions' }, [
          ...(crewMeet(crew) ? [el('a', { href: directionsLink(crewMeet(crew)), target: '_blank', rel: 'noopener', class: 'text-link', text: 'Directions' })] : []),
          calendarLink(crew),
          reportButton,
        ]),
        holder,
        error,
      ]),
      button,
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
    let shownCrews = crews.filter((c) => !areaFilter || c.area === areaFilter).map((c) => ({ ...c, km: null }));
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

  return [
    screenHead('Run safe'),
    share,
    el('div', { class: 'filters' }, [area, near]),
    nearNote,
    el('div', { class: 'section-head' }, [el('h2', { class: 'section-title', text: areaFilter ? `Crews in ${areaFilter}` : 'Crews' }), el('a', { href: '#/run/crew', class: 'see-all', text: 'Start a crew' })]),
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
  return [screenHead('Start a crew', '#/run'), el('p', { class: 'lead', text: 'Meet in a public place and never leave a runner behind.' }), form, tabBar('home')];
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
