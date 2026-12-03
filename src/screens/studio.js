// Studio: members submit designs any time; everyone votes in the last 3 days
// of each month (72 hours, with a countdown). The most votes wins. Also the
// submit form. What the winner earns is shown only to designers.

import { listDesigns, myDesigns, vote, uploadDesignImage, submitDesign, studioWinners, studioPrizeMin } from '../community/api.js';
import { formatRand } from '../market/money.js';
import { PRIZE_SHARE, DESIGN_KINDS, DESIGN_STATUS, checkDesign, voteBlocked, sortDesigns, studioRound, countdown } from '../community/rules.js';
import { needLogin, reportControl, screenHead } from '../community/ui.js';
import { cropPhoto } from '../market/cropper.js';
import { checkPhotoFile, PHOTO_TYPES } from '../market/validate.js';
import { input, textArea, select, showErrors, sampleNote } from '../market/ui.js';
import { isDemo } from '../auth/api.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { tabBar, displayName } from '../shell.js';
import { el, whileBusy, messageBox } from '../dom.js';

let sortBy = 'top';

export async function renderStudio({ session, navigate }) {
  const userId = session?.user?.id ?? null;
  const [designs, mine, winners, prizeMin] = await Promise.all([listDesigns(userId), userId ? myDesigns(userId) : [], studioWinners().catch(() => []), studioPrizeMin().catch(() => 25000)]);
  const atLeast = ` (at least ${formatRand(prizeMin).replace(/\.00$/, '')})`;
  const round = studioRound();
  const list = el('div', { class: 'stack' });

  function designCard(design) {
    const blocked = voteBlocked(design, userId);
    const button = el('button', { type: 'button', class: design.voted ? 'vote vote--on' : 'vote', 'aria-pressed': String(design.voted), 'aria-label': `${design.voted ? 'Remove vote for' : 'Vote for'} ${design.title}`, text: design.voted ? 'Voted' : 'Vote' });
    if (design.designer_id === userId) { button.disabled = true; button.textContent = 'Yours'; button.title = blocked; }
    else if (!round.open) { button.disabled = true; button.textContent = 'Soon'; button.setAttribute('aria-label', `Voting for ${design.title} opens soon`); }
    const count = el('span', { class: 'line__meta', text: `by ${design.designer_name}${round.open ? ` · ${design.votes} vote${design.votes === 1 ? '' : 's'}` : ''}` });
    const error = el('p', { class: 'field__error', role: 'alert' });
    error.hidden = true;
    button.addEventListener('click', () => {
      if (!userId) { needLogin(navigate); return; }
      const reason = voteBlocked(design, userId);
      if (reason) { error.textContent = reason; error.hidden = false; return; }
      whileBusy(button, '…', async () => {
        try {
          await vote(design.id, userId, !design.voted);
          design.voted = !design.voted;
          design.votes += design.voted ? 1 : -1;
          card.replaceWith(designCard(design));
        } catch (e) {
          error.textContent = friendlyAuthError(e);
          error.hidden = false;
        }
      });
    });
    const { button: reportButton, holder } = reportControl({ kind: 'design', itemId: design.id, session, navigate });
    const card = el('article', { class: 'design' }, [
      el('img', { class: 'design__image', src: design.image, alt: design.title }),
      el('div', { class: 'design__body' }, [
        el('b', { class: 'design__title', text: design.title }),
        count,
        el('p', { class: 'design__about', text: design.about }),
        el('div', { class: 'line__actions' }, [reportButton]),
        holder,
        error,
      ]),
      button,
    ]);
    return card;
  }

  function draw() {
    const open = sortDesigns(designs.filter((d) => d.status === 'open'), sortBy);
    list.replaceChildren(...(open.length ? open.map(designCard) : [el('div', { class: 'empty' }, [el('p', { class: 'empty__text', text: 'No designs in this month\u2019s vote yet. Be the first to submit one.' })])]));
  }
  if (!round.open && sortBy === 'top') sortBy = 'new';
  const sorts = el('div', { class: 'chips' }, (round.open ? [['top', 'Most votes'], ['new', 'Newest']] : [['new', 'Newest']]).map(([id, text]) => {
    const chip = el('button', { type: 'button', class: 'chip-link chip-link--small', text });
    chip.setAttribute('aria-pressed', String(sortBy === id));
    chip.addEventListener('click', () => { sortBy = id; for (const c of sorts.children) c.setAttribute('aria-pressed', String(c === chip)); draw(); });
    return chip;
  }));
  draw();

  // The countdown: to the end of voting while it is open, or to the next vote.
  const clock = el('b', { class: 'vote-timer__clock' });
  const label = el('span', { class: 'vote-timer__label' });
  const when = el('span', { class: 'vote-timer__when' });
  const timer = el('div', { class: `vote-timer${round.open ? ' vote-timer--open' : ''}`, role: 'timer', 'aria-live': 'off' }, [label, clock, when]);
  const fmt = (d) => d.toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' });
  function tick() {
    const now = studioRound();
    if (now.open !== round.open) { navigate('#/studio'); return; }
    label.textContent = round.open ? 'Voting closes in' : 'Next vote opens in';
    clock.textContent = countdown(round.open ? round.closesAt : round.opensAt);
    when.textContent = round.open ? `Ends ${fmt(round.closesAt)}. One vote per design; the most votes wins.` : `Voting is open for 72 hours: ${fmt(round.opensAt)} to ${fmt(round.closesAt)}. Submit your design before then.`;
  }
  tick();
  const ticking = setInterval(() => { if (!timer.isConnected) { clearInterval(ticking); return; } tick(); }, 1000);

  // Your designs: the real dates instead of "the month".
  const dayFmt = (d) => d.toLocaleString('en-ZA', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Johannesburg' });
  function mineLine(d) {
    if (d.status === 'open' && round.open) return `${d.votes} vote${d.votes === 1 ? '' : 's'} so far. Voting closes ${dayFmt(round.closesAt)}.`;
    if (d.status === 'open') return `In the next vote: ${dayFmt(round.opensAt)} to ${dayFmt(round.closesAt)}. The most votes wins.`;
    if (d.status === 'made') {
      const won = winners.find((w) => w.design_id === d.id);
      const month = won ? new Date(won.month).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'UTC' }) : null;
      if (month) return `Your design won the ${month} vote, which closed ${closingDay(won.month)}. You earn ${PRIZE_SHARE * 100}% of Pluger's earnings for ${month}${atLeast}.`;
      if (d.won_at) {
        const at = new Date(d.won_at);
        const wonMonth = at.toLocaleDateString('en-ZA', { month: 'long', year: 'numeric', timeZone: 'Africa/Johannesburg' });
        return `Picked as a winner on ${at.toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Johannesburg' })}. You earn ${PRIZE_SHARE * 100}% of Pluger's earnings for ${wonMonth}${atLeast}.`;
      }
      return DESIGN_STATUS.made.about;
    }
    return DESIGN_STATUS[d.status].about;
  }
  function closingDay(monthIso) {
    const [y, m] = monthIso.slice(0, 7).split('-').map(Number);
    return new Date(Date.UTC(y, m, 1)).toLocaleDateString('en-ZA', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) + ' at 00:00';
  }

  const submit = el('a', { href: '#/studio/new', class: 'button button--primary button--small', text: 'Submit' });
  const mineSection = mine.length ? [
    el('h2', { class: 'section-title', text: 'Your designs' }),
    ...mine.map((d) => el('div', { class: 'line' }, [
      el('img', { class: 'line__thumb', src: d.image, alt: '' }),
      el('div', { class: 'line__body' }, [
        el('b', { text: d.title }),
        el('span', { class: `status status--${d.status === 'open' || d.status === 'made' ? 'approved' : d.status === 'rejected' ? 'suspended' : 'pending'}`, text: DESIGN_STATUS[d.status].tag }),
        el('span', { class: 'line__meta', text: d.status === 'rejected' && d.review_note ? `To fix: ${d.review_note}` : mineLine(d) }),
      ]),
    ])),
  ] : [];

  return [
    screenHead('Studio', '#/', submit),
    el('p', { class: 'lead', text: 'Members design, everyone votes. Once a month, the design with the most votes wins and Pluger makes it.' }),
    timer,
    ...(winners.length ? [el('div', { class: 'made' }, [el('b', { text: `Last winner: ${winners[0].title}` }), el('span', { text: `Designed by ${winners[0].designer_name} · ${winners[0].votes} votes · ${new Date(winners[0].month).toLocaleDateString('en-ZA', { month: 'long', year: 'numeric' })}` })])] : []),
    sorts,
    list,
    ...sampleNote(isDemo()),
    ...mineSection,
    tabBar('home'),
  ];
}

export async function renderStudioNew({ session, navigate }) {
  const prizeMin = await studioPrizeMin().catch(() => 25000);
  const { profile } = await loadViewer(session);
  let image = null;
  const preview = el('label', { for: 'd-image', class: 'design-pick' }, [el('span', { class: 'design-pick__plus', text: '+' }), el('span', { class: 'field__hint', text: 'Add a picture of your design' })]);
  const picker = el('input', { type: 'file', id: 'd-image', accept: PHOTO_TYPES.join(','), class: 'visually-hidden' });
  const imageError = el('p', { class: 'field__error', id: 'd-image-error', role: 'alert' });
  imageError.hidden = true;
  picker.addEventListener('change', async () => {
    const file = picker.files[0];
    picker.value = '';
    if (!file) return;
    const problem = checkPhotoFile(file);
    if (problem) { imageError.textContent = problem; imageError.hidden = false; return; }
    const blob = await cropPhoto(file).catch(() => null);
    if (!blob) return;
    image = blob;
    imageError.hidden = true;
    preview.replaceChildren(el('img', { src: URL.createObjectURL(blob), alt: 'Your design' }));
  });

  const fields = {
    title: input({ id: 'd-title', label: 'Name of your design' }),
    kind: select({ id: 'd-kind', label: 'What is it?', options: DESIGN_KINDS }),
    about: textArea({ id: 'd-about', label: 'Tell members about it', rows: 4, hint: 'Colours, materials and the idea or place behind it.' }),
  };
  const own = el('input', { type: 'checkbox', id: 'd-own', class: 'check__box' });
  const ownError = el('p', { class: 'field__error', role: 'alert' });
  ownError.hidden = true;
  const message = messageBox();
  const send = el('button', { type: 'submit', class: 'button button--primary', text: 'Send for review' });
  const form = el('form', { class: 'form', novalidate: '' }, [
    el('div', { class: 'field' }, [preview, picker, imageError]),
    ...Object.values(fields).map((f) => f.node),
    el('div', { class: 'field' }, [el('label', { class: 'check', for: 'd-own' }, [own, el('span', { class: 'check__label', text: 'This is my own design. It does not copy another brand’s logo or artwork.' })]), ownError]),
    el('p', { class: 'field__hint', text: `Pluger checks each design within a day. Members vote in the last 3 days of each month; the design with the most votes wins, Pluger makes it, and you earn ${PRIZE_SHARE * 100}% of Pluger\u2019s earnings for that month, at least ${formatRand(prizeMin).replace(/\.00$/, '')}.` }),
    message.node,
    send,
  ]);
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    message.clear();
    const { ok, errors, value } = checkDesign({ title: fields.title.input.value, about: fields.about.input.value, kind: fields.kind.input.value, hasImage: Boolean(image), ownWork: own.checked });
    showErrors({ title: fields.title, kind: fields.kind, about: fields.about }, errors);
    imageError.textContent = errors.image ?? '';
    imageError.hidden = !errors.image;
    ownError.textContent = errors.ownWork ?? '';
    ownError.hidden = !errors.ownWork;
    if (!ok) return;
    await whileBusy(send, 'Sending…', async () => {
      try {
        const url = await uploadDesignImage(session.user.id, image);
        const name = profile?.full_name ? `${profile.full_name.split(' ')[0]} ${(profile.full_name.split(' ')[1] ?? '').charAt(0)}${profile.full_name.split(' ')[1] ? '.' : ''}`.trim() : displayName(profile, session);
        await submitDesign(session.user.id, name, { ...value, image: url });
        navigate('#/studio');
      } catch (error) {
        message.show(friendlyAuthError(error));
      }
    });
  });

  return [screenHead('Submit a design', '#/studio'), form, tabBar('home')];
}
