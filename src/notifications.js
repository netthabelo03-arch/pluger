// App notifications on this phone: turn on, turn off, test.
// Works in Chrome, Edge, Firefox and Samsung Internet; on iPhone only after
// Pluger is added to the home screen and opened from there (iOS 16.4+).

import { getClient } from './auth/client.js';
import { isConfigured } from './config.js';

/** "BEl62i…" (base64url) to the bytes PushManager wants. */
export function keyBytes(base64url) {
  const padded = `${base64url}${'='.repeat((4 - (base64url.length % 4)) % 4)}`.replace(/-/g, '+').replace(/_/g, '/');
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

export const isIphone = (ua = globalThis.navigator?.userAgent ?? '') => /iPhone|iPad|iPod/.test(ua);

/** Opened from the home screen (installed), not in a browser tab. */
export function isInstalled(win = globalThis) {
  return Boolean(win.matchMedia?.('(display-mode: standalone)')?.matches || win.navigator?.standalone === true);
}

/**
 * Where this phone stands.
 * @returns {'on'|'off'|'blocked'|'needs-home-screen'|'unsupported'|'demo'}
 */
export async function phoneStatus(win = globalThis) {
  if (!isConfigured()) return 'demo';
  const supported = 'serviceWorker' in (win.navigator ?? {}) && 'PushManager' in win && 'Notification' in win;
  if (!supported) return isIphone(win.navigator?.userAgent) && !isInstalled(win) ? 'needs-home-screen' : 'unsupported';
  if (win.Notification.permission === 'denied') return 'blocked';
  const reg = await win.navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? 'on' : 'off';
}

export const STATUS_TEXT = {
  on: 'Notifications are on for this phone.',
  off: 'Notifications are off for this phone.',
  blocked: 'Notifications are blocked for Pluger. Allow them in your browser or phone settings, then come back.',
  'needs-home-screen': 'On iPhone, add Pluger to your home screen first: in Safari tap Share, then "Add to Home Screen". Open Pluger from the new icon and turn notifications on there.',
  unsupported: 'This browser can’t show Pluger notifications. Use Chrome on Android, or Pluger from the home screen on iPhone.',
  demo: 'Notifications work on the live app, not in this preview.',
};

async function publicKey(client) {
  const { data } = await client.from('app_settings').select('vapid_public_key').maybeSingle();
  if (data?.vapid_public_key) return data.vapid_public_key;
  const made = await client.functions.invoke('push', { body: { action: 'key' } });
  if (made.error || !made.data?.publicKey) throw { code: 'push_unavailable' };
  return made.data.publicKey;
}

/** Ask permission, subscribe this phone and tell Pluger. */
export async function turnOn() {
  const client = await getClient();
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw { code: 'push_denied' };
  // The worker is one file for both apps, at the shop's root. Asked for by the page's own
  // address it would be run/sw.js from Pluger Run, which does not exist.
  const reg = await navigator.serviceWorker.register(new URL('../sw.js', import.meta.url).href).then(() => navigator.serviceWorker.ready);
  const key = await publicKey(client);
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(key) });
  const json = sub.toJSON();
  const device = `${isIphone() ? 'iPhone' : /Android/.test(navigator.userAgent) ? 'Android' : 'Computer'} · ${new Date().toLocaleDateString('en-ZA')}`;
  const { error } = await client.rpc('save_push_subscription', { endpoint: json.endpoint, p256dh: json.keys.p256dh, auth: json.keys.auth, device });
  if (error) throw error;
}

export async function turnOff() {
  const client = await getClient();
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return;
  await client.rpc('delete_push_subscription', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}

/** Send a test notification to all of my phones. */
export async function sendTest() {
  const client = await getClient();
  const { data, error } = await client.functions.invoke('push', { body: { action: 'test' } });
  if (error) throw { code: 'push_unavailable' };
  return data;
}
