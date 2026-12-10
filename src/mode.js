// Which app this is. The same code runs as two apps:
//   Pluger       (index.html)      the shop, with Run safe as one part of it
//   Pluger Run   (run/index.html)  Run safe by itself, installed with its own name and icon
// The page says which one it is with data-app="run" on <html>.

/** True inside the Pluger Run app. */
export const isRunApp = (doc = globalThis.document) => doc?.documentElement?.dataset?.app === 'run';

/** The screens the Run app has. Anything else belongs to the shop. */
export const RUN_APP_SCREENS = ['run', 'run-live', 'run-crew', 'run-route', 'run-contacts', 'run-activity', 'run-activity-one', 'run-record', 'run-shoes', 'run-shoe', 'run-board', 'live', 'circle',
  'signup', 'signin', 'forgot', 'new-password', 'profile', 'terms', 'privacy'];

/** Run safe's own screens. The shop does not show them: it sends the person to the Pluger Run app. */
export const RUN_ONLY_SCREENS = RUN_APP_SCREENS.filter((screen) => screen.startsWith('run') || ['live', 'circle'].includes(screen));
export const isRunOnly = (screen) => RUN_ONLY_SCREENS.includes(screen);

/** In the Run app, Home is Run safe and shop screens go back to it. */
export function runAppRoute(route) {
  if (route.screen === 'home') return { screen: 'run' };
  return RUN_APP_SCREENS.includes(route.screen) ? route : { screen: 'run' };
}

/** The address of the shop, from inside the Run app (one folder up). */
export const shopAddress = (loc = globalThis.location) => `${loc.origin}${loc.pathname.replace(/run\/(index\.html)?$/, '')}`;

/** The address of the Pluger Run app, from inside the shop (the run/ folder next to it). */
export const runAddress = (loc = globalThis.location) => (loc?.origin ? `${loc.origin}${loc.pathname.replace(/(index\.html)?$/, '')}run/` : 'run/');

/** Is this page running as an installed app (opened from the home screen)? */
export const isInstalled = (win = globalThis.window) => Boolean(win?.navigator?.standalone) || Boolean(win?.matchMedia?.('(display-mode: standalone)').matches);
/**
 * Open in a browser tab on an iPhone or iPad, not from the Home Screen. There the phone may
 * clear everything a site has kept (a run that has not saved yet, the log in) once seven days
 * of browser use pass without a visit. Opened from the Home Screen, it is kept.
 */
export const safariMayClear = (win = globalThis.window) => isIos(win?.navigator) && !isInstalled(win);
/** iPhone or iPad (iPads say "Macintosh" but have touch). */
export const isIos = (nav = globalThis.navigator) => /iPhone|iPad|iPod/.test(nav?.userAgent ?? '') || (/Macintosh/.test(nav?.userAgent ?? '') && (nav?.maxTouchPoints ?? 0) > 1);
