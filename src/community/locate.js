// Location must be on before sharing starts: a buddy link with no location
// would show nothing. Ask the phone once and say plainly what to switch on.

const OFF = {
  none: 'This browser can’t share location. Open Pluger in Chrome or Safari on your phone.',
  denied: 'Location is blocked for Pluger. Turn on Location on your phone and allow Pluger to use it (in your browser’s site settings), then try again.',
  off: 'Your phone’s location is switched off. Turn on Location (GPS) in your phone’s settings, then try again.',
  slow: 'Can’t find your location yet. Check that Location is on, move to an open area, then try again.',
};

/** Why location failed, from a GeolocationPositionError code (1 blocked, 2 off, 3 too slow). */
export function locationProblem(code) {
  return code === 1 ? OFF.denied : code === 2 ? OFF.off : code === 3 ? OFF.slow : OFF.none;
}

/**
 * The phone's location now, or a clear reason it is off.
 * @returns {Promise<GeolocationCoordinates>} rejects with { code: 'location_off', message }
 */
export function locateOnce({ timeout = 20000, geo = globalThis.navigator?.geolocation } = {}) {
  return new Promise((resolve, reject) => {
    if (!geo) { reject({ code: 'location_off', message: OFF.none }); return; }
    geo.getCurrentPosition(
      (p) => resolve(p.coords),
      (e) => reject({ code: 'location_off', message: locationProblem(e?.code) }),
      { enableHighAccuracy: true, timeout, maximumAge: 30000 },
    );
  });
}
