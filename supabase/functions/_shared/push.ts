// App notifications (Web Push). The server makes its own key pair the first
// time it is needed and keeps it in public.push_vapid (server only); the
// public half goes to app_settings so phones can turn notifications on.
// No outside account or secret is needed.
import webpush from 'npm:web-push@3.6.7';
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { APP_URL } from './util.ts';

export type PushMessage = { title: string; body: string; url: string; tag?: string; urgent?: boolean };

const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

/** The server's notification keys, made once. */
export async function vapidKeys(db: SupabaseClient): Promise<{ publicKey: string; privateKey: string }> {
  const { data } = await db.from('push_vapid').select('public_key, private_key').maybeSingle();
  if (data) return { publicKey: data.public_key, privateKey: data.private_key };
  const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await crypto.subtle.exportKey('jwk', pair.privateKey);
  const publicKey = b64url(new Uint8Array([4, ...fromB64url(jwk.x!), ...fromB64url(jwk.y!)]));
  const privateKey = jwk.d!;
  // If two calls race, the first one wins and both read it back.
  await db.from('push_vapid').insert({ id: true, public_key: publicKey, private_key: privateKey });
  const { data: saved } = await db.from('push_vapid').select('public_key, private_key').single();
  await db.from('app_settings').update({ vapid_public_key: saved.public_key }).eq('id', true);
  return { publicKey: saved.public_key, privateKey: saved.private_key };
}

/** Send a notification to every phone of these people. Returns how many phones got it. */
export async function pushToUsers(db: SupabaseClient, userIds: string[], message: PushMessage): Promise<number> {
  if (!userIds.length) return 0;
  const keys = await vapidKeys(db);
  webpush.setVapidDetails(APP_URL, keys.publicKey, keys.privateKey);
  const { data: phones } = await db.from('push_subscriptions').select('id, endpoint, p256dh, auth').in('user_id', userIds);
  const url = message.url.startsWith('http') ? message.url : `${APP_URL}${message.url}`;
  const payload = JSON.stringify({ ...message, url });
  let sent = 0;
  await Promise.all((phones ?? []).map(async (p) => {
    try {
      await webpush.sendNotification({ endpoint: p.endpoint, keys: { p256dh: p.p256dh, auth: p.auth } }, payload, {
        TTL: message.urgent ? 3600 : 86400,
        urgency: message.urgent ? 'high' : 'normal',
      });
      sent += 1;
    } catch (error) {
      // 404/410: the phone turned notifications off or the app was removed.
      const status = (error as { statusCode?: number }).statusCode;
      if (status === 404 || status === 410) await db.from('push_subscriptions').delete().eq('id', p.id);
    }
  }));
  return sent;
}
