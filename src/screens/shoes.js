// #/run/shoes      My shoes: each pair, the kilometres in it, and its tag
// #/run/shoe/<id>  what a shoe tag opens: that pair is chosen, then the run screen
// rewardCard       the runner's reward, on Run safe
// adminRewards     Admin › Launch: the switch and the levels

import { listRuns } from '../community/runs.js';
import { listShoes, addShoe, retireShoe, checkShoe, shoeTotals, wear, wearText, wornPair, wearShoe, makeShoeTag, tapShoeTag, tagState, shoeLink, canWriteTag, writeTag, DEFAULT_RETIRE_KM, runExtrasOpen } from '../community/shoes.js';
import { myReward, rewardSettings, setRewardsOn, setRewardLevels, checkLevels, rewardText, progressText, levelFor, MAX_PCT, COMMISSION_PCT } from '../community/rewards.js';
import { friendlyAuthError } from '../auth/errors.js';
import { loadViewer } from '../viewer.js';
import { isInstalled, isIos } from '../mode.js';
import { topBar, tabBar } from '../shell.js';
import { el, messageBox, whileBusy, confirmDialog } from '../dom.js';

const km = (metres) => (metres / 1000).toFixed(1).replace(/\.0$/, '');

/** Run safe: what the runner has earned and how far to the next level. Empty while rewards are off. */
export async function rewardCard(userId) {
  if (!userId || !runExtrasOpen()) return [];
  const reward = await myReward(userId);
  if (!reward) return [];
  const { next } = levelFor(reward.this_metres, reward.levels);
  const top = reward.levels.at(-1).km * 1000;
  return [el('div', { class: 'share-card reward-card' }, [
    el('b', { class: 'share-card__title', text: reward.pct && !reward.used ? `Runner reward: ${reward.pct}% off` : 'Runner reward' }),
    el('span', { text: rewardText(reward) }),
    el('div', { class: 'reward-bar', role: 'img', 'aria-label': progressText(reward) }, [el('span', { style: `width:${Math.min(100, Math.round(reward.this_metres / (next ? next.km * 1000 : top) * 100))}%` })]),
    el('span', { class: 'line__meta', text: progressText(reward) }),
    el('span', { class: 'line__meta', text: `Levels: ${reward.levels.map((l) => `${l.km} km = ${l.pct}%`).join(' · ')}. Only runs started by tapping your shoe’s tag count, GPS, 1 km or more, at running pace (9:00 per km or faster on average: walking earns nothing). Used at checkout, on products.` }),
  ])];
}

/** Admin › Launch: put runner rewards online, and set the levels. */
export async function adminRewards() {
  const { on, levels } = await rewardSettings();
  const message = messageBox();
  const button = el('button', { type: 'button', class: on ? 'button button--quiet' : 'button button--primary', text: on ? 'Take runner rewards offline' : 'Put runner rewards online' });
  button.addEventListener('click', async () => {
    const yes = await confirmDialog(on
      ? { title: 'Take runner rewards offline?', text: 'Runners stop seeing and earning rewards. Orders already paid with a reward stay as they are.', confirm: 'Take offline' }
      : { title: 'Put runner rewards online?', text: `Runners get a percentage off one product order a month, by the levels below. Pluger pays for it out of its ${COMMISSION_PCT}% commission; sellers earn the same.`, confirm: 'Put online' });
    if (!yes) return;
    whileBusy(button, on ? 'Taking offline…' : 'Putting online…', async () => {
      try { await setRewardsOn(!on, { admin: true }); window.location.reload(); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  const rows = [0, 1, 2, 3, 4].map((i) => {
    const kmBox = el('input', { class: 'input', type: 'text', inputmode: 'numeric', 'aria-label': `Level ${i + 1}: kilometres in a month`, placeholder: 'km' });
    const pctBox = el('input', { class: 'input', type: 'text', inputmode: 'numeric', 'aria-label': `Level ${i + 1}: percent off`, placeholder: '%' });
    kmBox.value = levels[i]?.km ?? ''; pctBox.value = levels[i]?.pct ?? '';
    return { kmBox, pctBox, node: el('div', { class: 'reward-level' }, [el('span', { text: `Level ${i + 1}` }), kmBox, el('span', { text: 'km  =' }), pctBox, el('span', { text: '% off' })]) };
  });
  const save = el('button', { type: 'button', class: 'button button--quiet', text: 'Save levels' });
  save.addEventListener('click', () => {
    const check = checkLevels(rows.map((r) => ({ km: r.kmBox.value, pct: r.pctBox.value })));
    if (!check.ok) { message.show(check.error); return; }
    whileBusy(save, 'Saving…', async () => {
      try { await setRewardLevels(check.levels, { admin: true }); window.location.reload(); } catch (error) { message.show(friendlyAuthError(error)); }
    });
  });
  const biggest = Math.max(...levels.map((l) => l.pct));
  return el('section', { class: 'stack go-live' }, [
    el('h2', { class: 'section-title', text: on ? 'Runner rewards are online' : 'Runner rewards' }),
    el('p', { class: 'lead', text: on
      ? 'Runners earn a percentage off one product order a month from the kilometres they ran the month before.'
      : 'Offline. Runners do not see rewards. Press the button when you are ready.' }),
    el('p', { class: 'field__hint', text: `Pluger pays the reward out of its ${COMMISSION_PCT}% commission. At the top level now (${biggest}%), Pluger keeps ${COMMISSION_PCT - biggest}% on that order. The most a level can give is ${MAX_PCT}%. Leave a row empty to have fewer levels.` }),
    ...rows.map((r) => r.node),
    message.node,
    el('div', { class: 'link-row' }, [save, button]),
  ]);
}

/**
 * What a shoe tag opens. The pair is put on (kept with the account). Inside the installed
 * app the run screen opens. In a browser (an iPhone opens tags in Safari) the runner is told
 * the pair is on and to open the app.
 */
export async function renderShoeTag({ session, navigate, route }) {
  if (!runExtrasOpen()) { navigate('#/run'); return []; }
  const userId = session.user.id;
  const [{ profile }, shoes] = await Promise.all([loadViewer(session), listShoes(userId).catch(() => [])]);
  const shoe = shoes.find((s) => s.id === route.id && !s.retired);
  if (!shoe) { navigate('#/run/shoes'); return []; }
  // The tag's secret code must be this pair's: an old tag, or a link without the code, does not count.
  const ok = route.code ? await tapShoeTag(userId, shoe.id, route.code).catch(() => false) : false;
  if (!ok) {
    return [
      topBar({ profile, session }),
      el('h1', { class: 'title', text: 'This tag is not set up' }),
      el('p', { class: 'message message--warning', text: `This is not the current tag for ${shoe.name}. Open My shoes and make the tag again.` }),
      el('a', { href: '#/run/shoes', class: 'button button--primary', text: 'My shoes' }),
      tabBar('home'),
    ];
  }
  if (isInstalled()) { navigate('#/run/record'); return []; }
  return [
    topBar({ profile, session }),
    el('h1', { class: 'title', text: `${shoe.name} is on` }),
    el('p', { class: 'lead', text: 'Tag tapped. Start your run within the hour and it counts for rewards.' }),
    el('p', { class: 'message message--success', text: 'Open Pluger Run from your home screen and start your run. Or start it here.' }),
    el('a', { href: '#/run/record', class: 'button button--primary', text: 'Start a run here' }),
    el('a', { href: '#/run/shoes', class: 'text-link', text: 'My shoes' }),
    tabBar('home'),
  ];
}

export async function renderShoes({ session, navigate }) {
  if (!runExtrasOpen()) { navigate('#/run'); return []; }
  const userId = session.user.id;
  const [{ profile, admin }, shoes, runs] = await Promise.all([loadViewer(session), listShoes(userId), listRuns(userId).catch(() => [])]);
  const bar = topBar({ profile, session });
  const pairs = shoeTotals(shoes, runs);
  const on = wornPair(shoes)?.id ?? null;
  const message = messageBox();

  const card = (pair) => {
    const w = wear(pair);
    const choose = el('button', { type: 'button', class: pair.id === on ? 'button button--primary' : 'button button--quiet', text: pair.id === on ? (pair.worn_by === 'tag' ? 'On by tag ✓' : 'Wearing these ✓') : 'Wear these for my next run' });
    choose.addEventListener('click', () => whileBusy(choose, 'Saving…', async () => {
      try { await wearShoe(userId, pair.id === on ? null : pair.id); window.location.reload(); } catch (e) { message.show(friendlyAuthError(e)); }
    }));
    // The tracker: a tag in the shoe. A pair needs a confirmed tag, tapped before each run, to earn rewards.
    const state = tagState(pair);
    const tagNote = el('span', { class: 'line__meta' });
    const tag = el('button', { type: 'button', class: state === 'confirmed' ? 'text-link' : 'button button--quiet', text: state === 'none' ? 'Add a tracker (tag)' : state === 'made' ? 'Write the tag again' : 'Make a new tag' });
    tag.addEventListener('click', () => whileBusy(tag, 'Making the tag…', async () => {
      try {
        if (state === 'confirmed' && !(await confirmDialog({ title: 'Make a new tag?', text: 'The old tag stops working and the new one must be tapped once to confirm it.', confirm: 'Make a new tag' }))) return;
        const code = await makeShoeTag(userId, pair.id);
        const link = shoeLink({ id: pair.id, tag_code: code });
        if (canWriteTag()) {
          tagNote.textContent = 'Hold the tag against the back of your phone…';
          try { await writeTag(link); tagNote.textContent = 'Written. Stick the tag in the shoe, then tap your phone on it once to confirm it.'; } catch { tagNote.textContent = 'The tag was not written. Switch NFC on, allow it for Pluger, and press the button again.'; }
        } else {
          // No automatic copy: after the wait above, phones (iPhones above all) refuse it. One more tap copies.
          const copy = el('button', { type: 'button', class: 'button button--primary button--small', text: 'Copy the tag’s link' });
          const how = el('span', { text: isIos()
            ? 'Then open a free NFC app (such as NFC Tools), choose Write › URL, paste the link and hold the tag to the top of your iPhone. Last, tap your iPhone on the shoe once to confirm it.'
            : 'Writing a tag from this page needs Chrome on an Android phone; any NFC app can write this link to a tag. Then tap your phone on the shoe once to confirm it.' });
          copy.addEventListener('click', async () => {
            try { await navigator.clipboard.writeText(link); copy.textContent = 'Copied ✓'; } catch { how.textContent = `Copy this link by hand: ${link}`; }
          });
          tagNote.replaceChildren('The tag is made. ', copy, ' ', how);
        }
      } catch (e) { message.show(friendlyAuthError(e)); }
    }));
    const tracker = el('span', { class: `shoe-card__tag shoe-card__tag--${state}`, text: state === 'confirmed' ? '✓ Tracker confirmed: runs started with a tap count for rewards' : state === 'made' ? 'Tracker not confirmed yet: tap your phone on the tag once' : 'No tracker: this pair counts kilometres but earns no rewards' });
    const retire = el('button', { type: 'button', class: 'text-link', text: pair.retired ? 'Bring back' : 'Retire this pair' });
    retire.addEventListener('click', () => whileBusy(retire, 'Saving…', async () => {
      try { await retireShoe(userId, pair.id, !pair.retired); window.location.reload(); } catch (e) { message.show(friendlyAuthError(e)); }
    }));
    return el('div', { class: `shoe-card${pair.retired ? ' shoe-card--retired' : ''}` }, [
      el('div', { class: 'shoe-card__head' }, [el('b', { text: pair.name }), el('span', { class: 'shoe-card__km', text: `${km(pair.metres)} km` })]),
      el('div', { class: `reward-bar reward-bar--${w.state}`, role: 'img', 'aria-label': wearText(pair) }, [el('span', { style: `width:${Math.round(w.share * 100)}%` })]),
      el('span', { class: 'line__meta', text: `${pair.runs} run${pair.runs === 1 ? '' : 's'} · ${pair.retired ? 'Retired' : wearText(pair)}` }),
      ...(pair.retired ? [] : [tracker, choose, el('div', { class: 'link-row' }, [tag, retire]), tagNote]),
      ...(pair.retired ? [retire] : []),
    ]);
  };

  const name = el('input', { id: 'shoe-name', class: 'input', type: 'text', maxlength: '40', placeholder: 'Blue Pegasus', autocomplete: 'off' });
  const life = el('input', { id: 'shoe-life', class: 'input', type: 'text', inputmode: 'numeric' });
  life.value = String(DEFAULT_RETIRE_KM);
  const nameError = el('p', { class: 'field__error' }); const lifeError = el('p', { class: 'field__error' });
  const add = el('button', { type: 'submit', class: 'button button--primary', text: 'Add this pair' });
  const form = el('form', { class: 'form', novalidate: '' }, [
    el('label', { class: 'field__label', for: 'shoe-name', text: 'Name of the pair' }), name, nameError,
    el('label', { class: 'field__label', for: 'shoe-life', text: 'Replace after (km)' }), life,
    el('p', { class: 'field__hint', text: 'Most running shoes last 500 to 800 km.' }), lifeError,
    add,
  ]);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const check = checkShoe({ name: name.value, retireKm: Number(life.value) });
    nameError.textContent = check.errors.name ?? ''; lifeError.textContent = check.errors.retireKm ?? '';
    if (!check.ok) return;
    whileBusy(add, 'Adding…', async () => {
      try { const id = await addShoe(userId, check.value); if (!on) await wearShoe(userId, id); window.location.reload(); } catch (e) { message.show(friendlyAuthError(e)); }
    });
  });

  return [
    bar,
    el('a', { href: '#/run', class: 'back-link', text: '‹ Run safe' }),
    el('h1', { class: 'title', text: 'My shoes' }),
    el('p', { class: 'lead', text: 'Add each pair you run in and give it a tracker: a tag stuck in the shoe. Tap your phone on the tag before a run and Pluger counts the kilometres on that pair.' }),
    el('p', { class: 'message message--warning', text: 'Rewards need the tracker: only runs started by tapping the shoe’s tag count for runner rewards. A pair chosen by hand still counts its kilometres.' }),
    message.node,
    ...(pairs.length ? pairs.map(card) : [el('p', { class: 'message message--warning', text: 'No pairs yet. Add your first pair below.' })]),
    el('h2', { class: 'section-title', text: 'Add a pair' }),
    form,
    ...(admin ? [await adminRewards()] : []),
    el('p', { class: 'field__hint', text: 'About tags: a tag is a small NFC sticker you put under the insole or on the tongue. It needs no battery. It tells Pluger which pair you are wearing; your phone’s GPS still measures the run.' }),
    tabBar('home'),
  ];
}
