// The Pluger Run scoreboard screens: the crew board (a tab next to the crew chat), the board
// of all runners (#/run/board), and the season winner shown on 30 and 31 December.

import { crewBoard, crewBoardRuns, runnerBoard, useDemoBoard, boardKm, placeText, agoText, seasonLine, weekLine, weekPace, ACTIVITY_RULES, ACTIVITIES, DEFAULT_ACTIVITY, rulesFor, windowText } from '../community/board.js';
import { listRuns, paceText, timeText } from '../community/runs.js';
import { listCrews } from '../community/api.js';
import { screenHead } from '../community/ui.js';
import { loadViewer } from '../viewer.js';
import { isDemo } from '../auth/api.js';
import { friendlyAuthError } from '../auth/errors.js';
import { sampleNote } from '../market/ui.js';
import { tabBar, displayName } from '../shell.js';
import { coachPrefs } from '../community/coach.js';
import { el } from '../dom.js';

const rulesLine = (activity) => {
  const rule = rulesFor(activity);
  const earns = activity === 'run' ? '' : ' Walking and cycling do not earn runner rewards.';
  return `Only ${rule.doing}s recorded with GPS in Pluger Run count: at least ${rule.minMetres / 1000} km, `
    + `between ${windowText(rule)} on average.`
    + `${earns} “This week” is over everything counted since Monday.`;
};
const runsText = (n) => `${n} run${n === 1 ? '' : 's'}`;
const initials = (name) => String(name ?? '').trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join('') || '?';
const dayText = (when) => new Date(when).toLocaleDateString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Johannesburg' });

/** In the demo copy the person's own runs are real and the other runners are samples. */
function demoSetup(session, profile) {
  if (!isDemo() || !session) return;
  useDemoBoard({
    myRuns: () => listRuns(session.user.id),
    me: () => ({ id: session.user.id, username: profile?.username || null, name: profile?.full_name?.trim() || session.user.user_metadata?.full_name || displayName(profile, session) }),
    hidden: () => Boolean(profile?.board_hidden),
  });
}

/** The gold strip: which season, its dates, and how long is left. */
export function seasonStrip(board) {
  return el('div', { class: 'season' }, [
    el('span', { class: 'season__text' }, [
      el('span', { class: 'season__tag', text: `Season ${board.season}` }),
      el('b', { text: board.final ? 'Final result' : '1 Jan to 29 Dec' }),
    ]),
    el('span', { class: 'season__left', text: seasonLine(board) }),
  ]);
}

function placeBadge(place) {
  const badge = el('span', { class: 'board__place', text: String(place) });
  if (place <= 3) badge.dataset.medal = String(place);
  return badge;
}

/** One line of a board. `sub` is the small line under the name; `more` makes the row open and close. */
function boardRow({ place, name, sub, runs, metres, me, week = '' }, more = null) {
  const main = [
    placeBadge(place),
    el('span', { class: 'board__avatar', 'aria-hidden': 'true', text: initials(name) }),
    el('span', { class: 'board__who' }, [el('b', { text: me ? `${name} (you)` : name }), ...(sub ? [el('span', { class: 'line__meta', text: sub })] : []), ...(week ? [el('span', { class: 'board__week', text: week })] : [])]),
    el('b', { class: 'board__km', text: boardKm(metres) }),
  ];
  if (!more) return el('div', { class: `board__row${me ? ' board__row--me' : ''}`, role: 'listitem' }, main);
  const holder = el('div', { class: 'board__runs-list' });
  holder.hidden = true;
  const button = el('button', { type: 'button', class: `board__row board__row--open${me ? ' board__row--me' : ''}`, 'aria-expanded': 'false', 'aria-label': `${name}: ${runs} runs, ${boardKm(metres)}. Show each run` }, [...main, el('span', { class: 'board__chev', 'aria-hidden': 'true', text: '⌄' })]);
  let loaded = false;
  button.addEventListener('click', async () => {
    const open = button.getAttribute('aria-expanded') === 'true';
    button.setAttribute('aria-expanded', String(!open));
    holder.hidden = open;
    if (open || loaded) return;
    loaded = true;
    holder.replaceChildren(el('span', { class: 'line__meta', text: 'Loading…' }));
    try { holder.replaceChildren(...runLines(await more())); } catch (e) { loaded = false; holder.replaceChildren(el('span', { class: 'field__error', role: 'alert', text: friendlyAuthError(e) })); }
  });
  return el('div', { class: 'board__item', role: 'listitem' }, [button, holder]);
}

/** Each run of a runner: date, distance, time and pace. Five at first, then all. */
function runLines(runs) {
  if (!runs.length) return [el('span', { class: 'line__meta', text: 'No runs on the board yet this season.' })];
  const line = (r) => el('div', { class: 'board__run' }, [
    el('span', { class: 'line__meta', text: dayText(r.started_at) }),
    el('span', {}, [el('b', { text: boardKm(r.distance_m) }), ` · ${timeText(r.duration_s)} · ${paceText(r.duration_s, r.distance_m)}`]),
  ]);
  const first = runs.slice(0, 5).map(line);
  if (runs.length <= 5) return first;
  const all = el('button', { type: 'button', class: 'text-button board__all', text: `See all ${runs.length} runs` });
  all.addEventListener('click', () => all.replaceWith(...runs.slice(5).map(line)));
  return [...first, all];
}

function podiumBlock(place) {
  const block = el('span', { class: 'podium__block', text: String(place) });
  block.dataset.medal = String(place);
  return block;
}

const boardHead = () => el('div', { class: 'board__head', 'aria-hidden': 'true' }, [
  el('span', { class: 'board__place-h', text: '#' }), el('span', { class: 'board__who-h', text: 'Runner' }), el('span', { class: 'board__km', text: 'Km' }),
]);

/** The winner of a closed season: the top three, and where the person finished. */
export function winnerCard(board, rows, mine = null) {
  const top = rows[0];
  if (!top || !(top.metres > 0)) return el('div', { class: 'winner' }, [el('span', { class: 'winner__tag', text: `Season ${board.season}` }), el('b', { class: 'winner__name', text: 'No winner this season' }), el('span', { class: 'winner__sub', text: 'Nobody had a run on the board. The new season starts on 1 January.' })]);
  return el('div', { class: 'winner' }, [
    el('span', { class: 'winner__tag', text: `Season ${board.season} winner` }),
    el('b', { class: 'winner__name', text: top.name }),
    ...(top.crew ? [el('span', { class: 'winner__sub', text: top.crew })] : []),
    el('div', { class: 'winner__stats' }, [
      el('span', {}, [el('b', { text: boardKm(top.metres) }), el('span', { text: 'this season' })]),
      el('span', {}, [el('b', { text: String(top.runs) }), el('span', { text: top.runs === 1 ? 'run' : 'runs' })]),
    ]),
    el('div', { class: 'winner__top', role: 'list' }, rows.slice(0, 3).map((r) => el('div', { class: 'winner__row', role: 'listitem' }, [placeBadge(r.place), el('span', { class: 'board__who' }, [el('b', { text: r.name }), ...(r.crew ? [el('span', { text: r.crew })] : [])]), el('b', { text: boardKm(r.metres) })]))),
    el('span', { class: 'winner__sub', text: mine ? `You finished ${placeText(mine.place)} with ${boardKm(mine.metres)}. The new season starts on 1 January.` : 'The new season starts on 1 January.' }),
  ]);
}

/** A crew's board, shown next to its chat. Tapping a runner shows each of their runs. */
export function crewBoardPanel(crew, { session = null, profile = null, activity = DEFAULT_ACTIVITY } = {}) {
  const box = el('div', { class: 'board', 'aria-label': `${crew.name} scoreboard` }, [el('p', { class: 'line__meta', role: 'status', text: 'Loading the scoreboard…' })]);
  // The demo copy needs the person's profile first (their name, and whether they are hidden).
  (isDemo() && session && !profile ? loadViewer(session).then((v) => demoSetup(session, v.profile)) : Promise.resolve(demoSetup(session, profile))).then(() => crewBoard(crew.id, activity)).then((board) => {
    box.replaceChildren(
      seasonStrip(board),
      ...(board.final ? [winnerCard(board, board.rows, board.rows.find((r) => r.me) ?? null)] : []),
      boardHead(),
      el('div', { class: 'board__list', role: 'list' }, board.rows.map((r) => boardRow(
        { ...r, sub: r.last_run ? `${runsText(r.runs)} · last ${agoText(r.last_run)}` : 'No runs yet this season', week: board.final || !r.last_run ? '' : weekLine(r) },
        () => crewBoardRuns(crew.id, r.user_id, activity),
      ))),
      el('p', { class: 'field__hint', text: `${rulesLine(activity)} Tap a name to see each one.` }),
    );
  }).catch((e) => box.replaceChildren(el('p', { class: 'field__error', role: 'alert', text: friendlyAuthError(e) })));
  return box;
}

/**
 * The scoreboard on the Run home page, under the Start button: the top three of all runners,
 * the person's own place, and the way in. On 30 and 31 December it shows the season's winners.
 */
export function boardPreview({ session = null, activity = DEFAULT_ACTIVITY } = {}) {
  const rule = rulesFor(activity);
  const open = () => el('span', { class: 'board-preview__open', text: 'Open scoreboard ›' });
  const card = el('a', { href: '#/run/board', class: 'board-preview', 'aria-label': `${rule.name} board: the top three. Open the scoreboard` }, [
    el('span', { class: 'board-preview__head' }, [el('span', { class: 'season__tag', text: `${rule.name} board` })]),
    el('span', { class: 'line__meta', role: 'status', text: session ? 'Loading the top three…' : 'Log in to see who has run the most kilometres this season.' }),
    ...(session ? [] : [el('span', { class: 'board-preview__mine' }, [el('span', { text: 'All runners and your crews' }), open()])]),
  ]);
  if (!session) return card;
  loadViewer(session).then(({ profile }) => { demoSetup(session, profile); return runnerBoard(activity); }).then((board) => {
    const top = board.rows.slice(0, 3);
    const mine = board.me;
    card.replaceChildren(
      el('span', { class: 'board-preview__head' }, [
        el('span', { class: 'season__tag', text: board.final ? `${rule.name} · season ${board.season} winners` : `${rule.name} board · season ${board.season}` }),
        el('span', { class: 'board-preview__left', text: board.final ? 'Final result' : seasonLine(board) }),
      ]),
      ...(top.length
        ? [el('span', { class: 'board-preview__list', role: 'list' }, top.map((r) => el('span', { class: 'board-preview__row', role: 'listitem' }, [
          placeBadge(r.place),
          el('span', { class: 'board__who' }, [el('b', { text: r.me ? `${r.name} (you)` : r.name }), el('span', { class: 'line__meta', text: r.crew ?? 'No crew' })]),
          el('b', { class: 'board__km', text: boardKm(r.metres) }),
        ])))]
        : [el('span', { class: 'line__meta', text: `Nobody is on the ${rule.name} board yet this season. Record a ${rule.doing} of ${rule.minMetres / 1000} km or more to be the first.` })]),
      el('span', { class: 'board-preview__mine' }, [
        el('span', {}, board.hidden ? ['You are not on this board'] : mine ? ['You are ', el('b', { text: placeText(mine.place) }), ` · ${boardKm(mine.metres)}`] : ['You are not on the board yet']),
        open(),
      ]),
    );
  }).catch(() => {
    card.replaceChildren(el('span', { class: 'board-preview__head' }, [el('span', { class: 'season__tag', text: 'Scoreboard' })]), el('span', { class: 'board-preview__mine' }, [el('span', { text: 'See who has run the most this season' }), open()]));
  });
  return card;
}

export async function renderRunBoard({ session }) {
  const { profile } = await loadViewer(session);
  demoSetup(session, profile);
  const userId = session.user.id;
  const body = el('div', { class: 'board' }, [el('p', { class: 'line__meta', role: 'status', text: 'Loading the scoreboard…' })]);
  const tabs = [['all', 'All runners'], ['crews', 'My crews']].map(([id, text]) => {
    const b = el('button', { type: 'button', class: 'seg__tab', role: 'tab', text });
    b.addEventListener('click', () => show(id));
    return { id, b };
  });
  const seg = el('div', { class: 'seg', role: 'tablist', 'aria-label': 'Which scoreboard' }, tabs.map((t) => t.b));

  // Run, Walk and Cycle each have their own ladder: an hour on a bike covers three to four
  // times an hour of running, so one shared board by kilometres would bury the other two.
  // It opens on what the person last chose to do, so the home's Start button and the board agree.
  let activity = ACTIVITY_RULES[coachPrefs().activity] ? coachPrefs().activity : DEFAULT_ACTIVITY;
  const doingTabs = ACTIVITIES.map((id) => {
    const b = el('button', { type: 'button', class: 'pick', text: ACTIVITY_RULES[id].name });
    b.setAttribute('aria-pressed', String(id === activity));
    b.addEventListener('click', () => {
      if (activity === id) return;
      activity = id;
      for (const other of doingTabs) other.setAttribute('aria-pressed', String(other === b));
      show(current || 'all');
    });
    return b;
  });
  const doingRow = el('div', { class: 'picks', 'aria-label': 'Which activity' }, doingTabs);

  async function showAll() {
    const board = await runnerBoard(activity);
    const rows = board.rows;
    const mine = board.me;
    const podium = !board.final && rows.length >= 3 ? el('div', { class: 'podium', role: 'list', 'aria-label': 'Top three' }, [rows[1], rows[0], rows[2]].map((r) => el('div', { class: 'podium__spot', role: 'listitem' }, [
      el('span', { class: 'board__avatar', 'aria-hidden': 'true', text: initials(r.name) }),
      el('b', { text: r.me ? `${r.name} (you)` : r.name }),
      el('span', { class: 'line__meta', text: boardKm(r.metres) }),
      el('span', { class: 'board__week', text: weekPace(r) ? `Week: ${weekPace(r)}` : 'Week: no runs' }),
      podiumBlock(r.place),
    ]))) : null;
    const listRows = podium ? rows.slice(3) : rows;
    let mineLine = null;
    if (board.hidden) mineLine = el('p', { class: 'board__mine', text: 'You are not on this board. You can change that on your Profile.' });
    else if (mine) mineLine = el('p', { class: 'board__mine' }, [el('span', {}, ['Your place: ', el('b', { text: `${placeText(mine.place)} of ${board.total} runner${board.total === 1 ? '' : 's'}` })]), ...(mine.to_next_m != null && !board.final ? [el('span', { class: 'board__gap', text: `${boardKm(Math.max(100, mine.to_next_m))} to ${placeText(mine.place - 1)}` })] : [])]);
    else mineLine = el('p', { class: 'board__mine', text: `You are not on the ${rulesFor(activity).name} board yet. Record ${rulesFor(activity).minMetres / 1000} km or more to get on it.` });
    const myWeek = mine && !board.hidden && !board.final ? el('p', { class: 'field__hint board__my-week', text: `Your pace ${weekPace(mine) ? `this week: ${weekPace(mine)} over ${boardKm(mine.week_m)}` : 'this week: no runs yet'}.` }) : null;
    body.replaceChildren(
      seasonStrip(board),
      ...(board.final ? [winnerCard(board, rows, mine)] : []),
      ...(rows.length ? [] : [el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text: `Nobody is on the ${rulesFor(activity).name} board yet this season. Record one to be the first.` })])]),
      ...(podium ? [podium] : []),
      ...(listRows.length ? [boardHead(), el('div', { class: 'board__list', role: 'list' }, listRows.map((r) => boardRow({ ...r, sub: `${runsText(r.runs)} · ${r.crew ?? 'no crew'}`, week: board.final ? '' : weekLine(r) })))] : []),
      mineLine,
      ...(myWeek ? [myWeek] : []),
      ...(!profile?.username && !board.hidden ? [el('p', { class: 'field__hint' }, ['You show as your first name here. ', el('a', { href: '#/profile', class: 'text-link', text: 'Choose a user name' }), ' on your Profile to show that instead.'])] : []),
      el('p', { class: 'field__hint', text: `${rulesLine(activity)} The board starts again on 1 January.${board.total > rows.length ? ` Showing the top ${rows.length} of ${board.total}.` : ''}` }),
      ...sampleNote(isDemo()),
    );
  }

  async function showCrews() {
    const crews = (await listCrews(userId)).filter((c) => c.own || c.status === 'approved');
    if (!crews.length) {
      body.replaceChildren(el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text: 'You are not in a crew yet. Join one on the Run page to race your crew.' }), el('a', { href: '#/run', class: 'button button--primary', text: 'Find a crew' })]));
      return;
    }
    body.replaceChildren(...crews.flatMap((crew) => [el('h2', { class: 'section-title', text: crew.name }), crewBoardPanel(crew, { session, profile, activity })]));
  }

  let current = '';
  async function show(id) {
    current = id;
    for (const t of tabs) t.b.setAttribute('aria-selected', String(t.id === id));
    body.replaceChildren(el('p', { class: 'line__meta', role: 'status', text: 'Loading the scoreboard…' }));
    try { await (id === 'all' ? showAll() : showCrews()); } catch (e) { if (current === id) body.replaceChildren(el('p', { class: 'field__error', role: 'alert', text: friendlyAuthError(e) })); }
  }
  show('all');

  return [screenHead('Scoreboard', '#/run'), doingRow, seg, body, tabBar('home')];
}
