// Checks on what a person types into the account forms.
// Each check returns null when the value is fine, or a message to show.

export const MIN_PASSWORD_LENGTH = 8;
export const MAX_NAME_LENGTH = 80;

/** How a person uses Pluger. Selling needs an approved shop (Sprint 1). */
export const ROLES = [
  { id: 'buyer', name: 'Shop', short: 'Buyer', about: 'Buy from local brands and makers' },
  { id: 'seller', name: 'Shop and sell', short: 'Seller', about: 'Open a shop and list your products' },
];

/** What a person is in the Pluger Run app. Everyone starts as a runner. */
export const RUN_ROLES = [
  { id: 'runner', name: 'Runner', about: 'I run, alone or with a crew' },
  { id: 'trainer', name: 'Trainer', about: 'I train or coach runners' },
];

/** The run role of a profile, 'runner' when none or an unknown one is saved. */
export function runRole(profile) {
  return RUN_ROLES.some((r) => r.id === profile?.run_role) ? profile.run_role : 'runner';
}

/** "Runner" or "Trainer", for showing next to a name. */
export const runRoleName = (profile) => RUN_ROLES.find((r) => r.id === runRole(profile)).name;

export function isRole(id) {
  return ROLES.some((role) => role.id === id);
}

export function findRole(id) {
  return ROLES.find((role) => role.id === id);
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function checkName(value) {
  const name = String(value ?? '').trim();
  if (name.length < 2) return 'Enter your full name.';
  if (name.length > MAX_NAME_LENGTH) return `Use ${MAX_NAME_LENGTH} characters or fewer for your name.`;
  return null;
}

/** A name is optional (it can be added later), but if given it must be sensible. */
export function checkOptionalName(value) {
  return String(value ?? '').trim().length === 0 ? null : checkName(value);
}

export const USERNAME_RESERVED = ['admin', 'administrator', 'pluger', 'plugerrun', 'pluger_run', 'support', 'help', 'moderator', 'staff', 'official', 'system', 'winner'];

/**
 * The user name a runner chooses for the scoreboards. Optional.
 * @returns {{ ok: boolean, value: string | null, error: string | null }} value is null when left empty
 */
export function checkUsername(value) {
  const name = String(value ?? '').trim().replace(/^@/, '');
  if (name.length === 0) return { ok: true, value: null, error: null };
  if (name.length < 3) return { ok: false, value: null, error: 'Use at least 3 characters.' };
  if (name.length > 20) return { ok: false, value: null, error: 'Use 20 characters or fewer.' };
  if (!/^[A-Za-z]/.test(name)) return { ok: false, value: null, error: 'Start with a letter.' };
  if (!/^[A-Za-z0-9_]+$/.test(name)) return { ok: false, value: null, error: 'Use only letters, numbers and underscores, with no spaces.' };
  if (USERNAME_RESERVED.includes(name.toLowerCase())) return { ok: false, value: null, error: 'That user name is not allowed. Choose another.' };
  return { ok: true, value: name, error: null };
}

export function checkEmail(value) {
  const email = String(value ?? '').trim();
  if (email.length === 0) return 'Enter your email address.';
  if (!EMAIL_PATTERN.test(email)) return 'Enter a valid email address, like name@example.com.';
  return null;
}

/**
 * The rules a new password must meet, with whether this value meets each one.
 * The screens show this list as a checklist while the person types.
 */
export function passwordRules(value) {
  const password = String(value ?? '');
  return [
    { id: 'length', label: `At least ${MIN_PASSWORD_LENGTH} characters`, met: password.length >= MIN_PASSWORD_LENGTH },
    { id: 'upper', label: 'A capital letter', met: /\p{Lu}/u.test(password) },
    { id: 'lower', label: 'A small letter', met: /\p{Ll}/u.test(password) },
    { id: 'number', label: 'A number', met: /[0-9]/.test(password) },
    { id: 'symbol', label: 'A symbol, such as ! ? @ #', met: /[^\p{L}\p{N}\s]/u.test(password) },
  ];
}

/** Check a new password (sign-up and password reset). Logging in does not use this. */
export function checkPassword(value) {
  const password = String(value ?? '');
  if (password.length === 0) return 'Enter a password.';
  if (passwordRules(password).some((rule) => !rule.met)) return 'Your password is not strong enough yet. See the list below.';
  return null;
}

export function checkRole(value) {
  return isRole(value) ? null : 'Choose how you will use Pluger.';
}

/** The security questions a person can choose from. The key is what the database keeps. */
export const SECURITY_QUESTIONS = [
  { id: 'school', text: 'What was the name of your first school?' },
  { id: 'street', text: 'What street did you grow up on?' },
  { id: 'friend', text: 'What is the first name of your childhood best friend?' },
  { id: 'granny', text: 'What is your grandmother’s first name?' },
  { id: 'teacher', text: 'What is the surname of your favourite teacher?' },
];

export function securityQuestionText(id) {
  return SECURITY_QUESTIONS.find((q) => q.id === id)?.text ?? '';
}

/** Answers are compared without capitals or extra spaces, so "Orlando  West" matches "orlando west". */
export function cleanAnswer(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase();
}

export function checkSecurityQuestion(value) {
  return SECURITY_QUESTIONS.some((q) => q.id === value) ? null : 'Choose a security question.';
}

export function checkSecurityAnswer(value) {
  const answer = cleanAnswer(value);
  if (answer.length < 2) return 'Type your answer.';
  if (answer.length > 80) return 'Use 80 characters or fewer for your answer.';
  return null;
}

export function checkCell(value) {
  if (String(value ?? '').trim().length === 0) return 'Enter your cell number.';
  return normalizePhone(value) ? null : 'Enter a South African cell number, like 082 123 4567.';
}

/** The emailed code: 6 digits (spaces are fine). */
export function cleanCode(value) {
  const code = String(value ?? '').replace(/\s/g, '');
  return /^\d{6}$/.test(code) ? code : null;
}

/** 082 123 4567 shown as 082 *** 4567, for screens someone might look over your shoulder at. */
export function maskPhone(value) {
  const match = /^\+27(\d{2})\d{3}(\d{4})$/.exec(String(value ?? ''));
  return match ? `0${match[1]} *** ${match[2]}` : '';
}

/** The sign-up form: email, password, cell number, a security question and agreeing to the terms. */
export function checkSignUp({ email, password, phone, question, answer, agreed }) {
  const errors = {};
  const emailError = checkEmail(email);
  const passwordError = checkPassword(password);
  const phoneError = checkCell(phone);
  const questionError = checkSecurityQuestion(question);
  const answerError = checkSecurityAnswer(answer);
  if (emailError) errors.email = emailError;
  if (passwordError) errors.password = passwordError;
  if (phoneError) errors.phone = phoneError;
  if (questionError) errors.question = questionError;
  if (answerError) errors.answer = answerError;
  if (agreed !== true) errors.agreed = 'Agree to the terms and privacy policy to continue.';
  return { ok: Object.keys(errors).length === 0, errors };
}

/** Tidy an email before sending it: no spaces around it, lower case. */
export function cleanEmail(value) {
  return String(value ?? '').trim().toLowerCase();
}

/**
 * A South African cell number in the form +27XXXXXXXXX, or null if it is not one.
 * Accepts 082 123 4567, 0821234567, +27 82 123 4567 and 27821234567.
 */
export function normalizePhone(value) {
  const digits = String(value ?? '').replace(/[\s()-]/g, '');
  let national = null;
  if (/^0[6-8]\d{8}$/.test(digits)) national = digits.slice(1);
  else if (/^\+?27[6-8]\d{8}$/.test(digits)) national = digits.replace(/^\+?27/, '');
  return national ? `+27${national}` : null;
}

/** +27821234567 shown as 082 123 4567. */
export function showPhone(value) {
  const match = /^\+27(\d{2})(\d{3})(\d{4})$/.exec(String(value ?? ''));
  return match ? `0${match[1]} ${match[2]} ${match[3]}` : String(value ?? '');
}
