// The cell number on the Profile screen. It is given at sign-up, belongs to one account only,
// and is never shown to other people. Changing it takes two proofs: the security answer, then
// a 6-digit code sent to the account's email address.

import { setMyCell, securityQuestion, setSecurityQuestion, startCellChange, finishCellChange } from '../auth/api.js';
import { SECURITY_QUESTIONS, securityQuestionText, checkCell, checkSecurityQuestion, checkSecurityAnswer, cleanCode, showPhone, maskPhone, normalizePhone } from '../auth/validate.js';
import { friendlyAuthError } from '../auth/errors.js';
import { el, field, messageBox, whileBusy } from '../dom.js';

const WHY = {
  wrong_answer: 'That answer is not right. Try again.',
  locked: 'Too many wrong answers. Try again in 30 minutes.',
  bad_phone: 'Enter a South African cell number, like 082 123 4567.',
  same: 'That is already your number.',
  cell_taken: 'This cell number is already used on another Pluger account.',
  has_number: 'You already have a number. Use “Change cell number”.',
  no_question: 'Set your security question first.',
  already_set: 'Your security question is already set.',
  bad_question: 'Choose a security question.',
  bad_answer: 'Type your answer.',
  wrong_code: 'That code is wrong or has expired. Check the newest email, or start again.',
  expired: 'That took longer than 15 minutes. Start again.',
  no_code: 'The code could not be confirmed. Start again.',
  nothing: 'There is no number change waiting. Start again.',
};
const why = (status) => WHY[status] ?? 'Something went wrong. Please try again.';

function questionPicker(id) {
  const select = el('select', { id, name: id, class: 'input' }, [
    el('option', { value: '', text: 'Choose a question…' }),
    ...SECURITY_QUESTIONS.map((q) => el('option', { value: q.id, text: q.text })),
  ]);
  const error = el('p', { class: 'field__error' });
  error.hidden = true;
  const node = el('div', { class: 'field' }, [el('label', { for: id, class: 'field__label', text: 'Security question' }), select, error]);
  return { node, select, setError(text) { error.textContent = text ?? ''; error.hidden = !text; } };
}

/**
 * @param {{ session: object, profile: { phone: string | null }, onChanged: (phone: string) => void }} options
 * @returns {Promise<HTMLElement>}
 */
export async function cellSection({ session, profile, onChanged }) {
  let phone = profile.phone ?? null;
  let question = null;
  try { question = await securityQuestion(); } catch { /* shown as "not set" below; the steps explain */ }
  const body = el('div', { class: 'stack' });
  const section = el('div', { class: 'stack settings', id: 'cell' }, [el('h2', { class: 'section-title', text: 'Cell number' }), body]);

  function show(...nodes) { body.replaceChildren(...nodes); }

  /** An account from before the rule, with no number yet: add the first one directly. */
  function addFirst() {
    const number = field({ id: 'cell-new', label: 'Your cell number', type: 'tel', autocomplete: 'tel' });
    const message = messageBox();
    const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save number' });
    save.addEventListener('click', () => {
      const error = checkCell(number.input.value);
      number.setError(error);
      if (error) return;
      whileBusy(save, 'Saving…', async () => {
        message.clear();
        try {
          const status = await setMyCell(number.input.value);
          if (status !== 'ok') { number.setError(why(status)); return; }
          phone = normalizePhone(number.input.value);
          onChanged(phone);
          resting('Number saved.');
        } catch (error2) { message.show(friendlyAuthError(error2)); }
      });
    });
    show(
      el('p', { class: 'message message--warning', text: 'Add your cell number. Every Pluger account needs one, and a number can be used on one account only.' }),
      number.node, message.node, save,
    );
  }

  /** An account from before the rule: choose the security question once. */
  function setQuestion(then) {
    const pick = questionPicker('cell-question');
    const answer = field({ id: 'cell-answer-new', label: 'Your answer' });
    const message = messageBox();
    const save = el('button', { type: 'button', class: 'button button--primary', text: 'Save question' });
    save.addEventListener('click', () => {
      const qError = checkSecurityQuestion(pick.select.value);
      const aError = checkSecurityAnswer(answer.input.value);
      pick.setError(qError);
      answer.setError(aError);
      if (qError || aError) return;
      whileBusy(save, 'Saving…', async () => {
        message.clear();
        try {
          const status = await setSecurityQuestion(pick.select.value, answer.input.value);
          if (status !== 'ok' && status !== 'already_set') { message.show(why(status)); return; }
          question = status === 'ok' ? pick.select.value : await securityQuestion();
          then();
        } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    show(
      el('p', { class: 'field__hint', text: 'First choose a security question. We ask it whenever you change your cell number, so remember your answer.' }),
      pick.node, answer.node, message.node, save,
    );
  }

  /** Step 1 of 2: the security answer and the new number. */
  function stepAnswer() {
    const answer = field({ id: 'cell-answer', label: securityQuestionText(question) });
    const number = field({ id: 'cell-new', label: 'New cell number', type: 'tel', autocomplete: 'tel' });
    const message = messageBox();
    const next = el('button', { type: 'button', class: 'button button--primary', text: 'Email me a code' });
    const cancel = el('button', { type: 'button', class: 'button button--quiet', text: 'Cancel' });
    cancel.addEventListener('click', () => resting());
    next.addEventListener('click', () => {
      const aError = checkSecurityAnswer(answer.input.value);
      const nError = checkCell(number.input.value);
      answer.setError(aError);
      number.setError(nError);
      if (aError || nError) return;
      whileBusy(next, 'Checking…', async () => {
        message.clear();
        try {
          const result = await startCellChange(answer.input.value, number.input.value);
          if (result.status === 'ok') { stepCode(number.input.value, result.demoCode); return; }
          if (['wrong_answer', 'locked'].includes(result.status)) answer.setError(why(result.status));
          else if (['bad_phone', 'same', 'cell_taken'].includes(result.status)) number.setError(why(result.status));
          else message.show(why(result.status));
        } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    show(
      el('p', { class: 'field__hint', text: 'Step 1 of 2. Answer your security question and give the new number. We then email a code to ' + (session.user.email ?? 'your email address') + '.' }),
      answer.node, number.node, message.node, next, cancel,
    );
  }

  /** Step 2 of 2: the code from the email. */
  function stepCode(typedNumber, demoCode) {
    const code = field({ id: 'cell-code', label: '6-digit code from your email', autocomplete: 'one-time-code' });
    code.input.setAttribute('inputmode', 'numeric');
    code.input.setAttribute('maxlength', '7');
    const message = messageBox();
    const confirm = el('button', { type: 'button', class: 'button button--primary', text: 'Change my number' });
    const back = el('button', { type: 'button', class: 'button button--quiet', text: 'Start again' });
    back.addEventListener('click', () => stepAnswer());
    confirm.addEventListener('click', () => {
      const clean = cleanCode(code.input.value);
      code.setError(clean ? null : 'Enter the 6 digits from the email.');
      if (!clean) return;
      whileBusy(confirm, 'Confirming…', async () => {
        message.clear();
        try {
          const result = await finishCellChange(clean);
          if (result.status === 'ok') {
            phone = normalizePhone(typedNumber);
            onChanged(phone);
            resting('Your cell number is changed.');
            return;
          }
          if (result.status === 'wrong_code') code.setError(why(result.status));
          else message.show(why(result.status));
        } catch (error) { message.show(friendlyAuthError(error)); }
      });
    });
    show(
      el('p', { class: 'field__hint', text: `Step 2 of 2. We emailed a 6-digit code to ${session.user.email ?? 'your email address'}. It works for 15 minutes.` }),
      ...(demoCode ? [el('p', { class: 'message message--warning', text: `Demo mode sends no email. Your code is ${demoCode}.` })] : []),
      code.node, message.node, confirm, back,
    );
    code.input.focus();
  }

  /** The number, hidden until asked for, and the way in to changing it. */
  function resting(done) {
    if (!phone) { addFirst(); return; }
    const shown = el('b', { class: 'cell-number', text: maskPhone(phone) });
    const reveal = el('button', { type: 'button', class: 'text-link', text: 'Show' });
    reveal.addEventListener('click', () => {
      const hidden = reveal.textContent === 'Show';
      shown.textContent = hidden ? showPhone(phone) : maskPhone(phone);
      reveal.textContent = hidden ? 'Hide' : 'Show';
    });
    const change = el('button', { type: 'button', class: 'button button--quiet', text: 'Change cell number' });
    change.addEventListener('click', () => (question ? stepAnswer() : setQuestion(stepAnswer)));
    show(
      ...(done ? [el('p', { class: 'message message--success', role: 'status', text: done })] : []),
      el('p', { class: 'cell-row' }, [shown, reveal]),
      el('p', { class: 'field__hint', text: 'Only you can see this number. It can be used on one Pluger account only. To change it, you answer your security question and confirm with a code we email you.' }),
      ...(question ? [] : [el('p', { class: 'message message--warning', text: 'You have no security question yet. You will be asked to choose one before you can change your number.' })]),
      change,
    );
  }

  resting();
  return section;
}
