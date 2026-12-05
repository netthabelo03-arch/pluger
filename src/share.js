// Links people share must carry nothing about the person who shared them.
//
// Being logged in lives on the device (in the browser's storage), never in a link. But the
// address bar can pick up extra parts: a one-time sign-in code after confirming an email
// ("?code=…"), an error from a sign-in link, or a payment reference. A shared link is built
// from the app's own address and the screen only, and the address bar is tidied after sign-in.

const SIGN_IN_PARTS = ['code', 'error', 'error_code', 'error_description', 'access_token', 'refresh_token', 'token', 'token_hash', 'type', 'expires_in', 'expires_at', 'provider_token'];

/**
 * The link to a screen, safe to send to anyone: the app's address and the screen, nothing else.
 * @param {string} hash e.g. "#/shop/abc" (anything after "?" is dropped)
 */
export function cleanLink(hash = globalThis.location?.hash ?? '', loc = globalThis.location) {
  const screen = String(hash || '#/').split('?')[0];
  return `${loc.origin}${loc.pathname}${screen.startsWith('#/') ? screen : '#/'}`;
}

/** The address with the sign-in parts taken out of "?…", or null when there is nothing to take out. */
export function withoutSignInParts(href) {
  const url = new URL(href);
  let changed = false;
  for (const part of SIGN_IN_PARTS) if (url.searchParams.has(part)) { url.searchParams.delete(part); changed = true; }
  // A sign-in link that put its tokens after "#" instead (the app's own screens start with "#/").
  if (url.hash && !url.hash.startsWith('#/') && /(^#|&)(access_token|refresh_token|error_description)=/.test(url.hash)) { url.hash = '#/'; changed = true; }
  return changed ? url.toString() : null;
}

/** Tidy the address bar once sign-in has been dealt with, so "copy link" cannot pick the code up. */
export function tidyAddress(win = globalThis.window) {
  try {
    const clean = withoutSignInParts(win.location.href);
    if (clean) win.history.replaceState(win.history.state, '', clean);
    return Boolean(clean);
  } catch { return false; }
}
