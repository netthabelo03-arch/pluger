// Turns an error from the accounts service into a sentence a person can act on.

const SETUP_MISSING = 'The database setup for this feature has not been run yet.';

const BY_CODE = {
  invalid_credentials: 'Email or password is incorrect.',
  email_not_confirmed: 'Confirm your email first. Open the link we sent you, then log in.',
  user_already_exists: 'An account with this email already exists. Log in instead.',
  email_exists: 'An account with this email already exists. Log in instead.',
  weak_password: 'That password is too easy to guess. Choose a longer one.',
  same_password: 'Choose a password you have not used before.',
  cell_taken: 'This cell number is already used on another Pluger account. Use a different number, or log in to that account.',
  otp_expired: 'That code is wrong or has expired. Ask for a new one.',
  over_email_send_rate_limit: 'Too many emails sent. Wait a few minutes and try again.',
  over_request_rate_limit: 'Too many attempts. Wait a minute and try again.',
  signup_disabled: 'New sign-ups are switched off at the moment.',
  email_address_invalid: 'That email address was not accepted. Check it and try again.',
  session_not_found: 'You have been logged out. Log in again.',
  not_configured: 'Accounts are not switched on yet. Pluger still needs to be connected to its database.',
  42501: 'You are not allowed to do that.',
  P0001: 'New sellers can list up to 20 products. Hide or remove one, or wait until you have 2 successful orders.',
  23505: 'You already have one of these. Refresh the page to see it.',
  push_denied: 'Notifications were not allowed. To turn them on later, allow notifications for Pluger in your phone or browser settings.',
  push_unavailable: 'Pluger can’t send notifications yet: the server part still needs to be set up.',
  demo_full: 'This browser has no room left for more demo photos. Use fewer or smaller photos.',
  'storage/too-large': 'That photo is too big. Choose one under 8 MB.',
  '42P01': SETUP_MISSING,
  PGRST205: SETUP_MISSING,
  PGRST202: SETUP_MISSING,
};

export const GENERIC_ERROR = 'Something went wrong. Please try again.';
export const OFFLINE_ERROR = 'No connection. Check your internet and try again.';

/** @returns {string} a message to show for what the accounts service or the browser threw */
export function friendlyAuthError(error) {
  if (error && typeof error === 'object') {
    const code = error.code;
    // Rules checked on the server (code 22023) explain themselves in plain words.
    if (code === '22023' && typeof error.message === 'string' && error.message) return /[.!?]$/.test(error.message) ? error.message : `${error.message}.`;
    if ((typeof code === 'string' || typeof code === 'number') && Object.hasOwn(BY_CODE, code)) return BY_CODE[code];
    const message = typeof error.message === 'string' ? error.message : '';
    if (/row-level security/i.test(message)) return BY_CODE[42501];
    if (error.name === 'TypeError' || /failed to fetch|networkerror|load failed/i.test(message)) return OFFLINE_ERROR;
  }
  return GENERIC_ERROR;
}
