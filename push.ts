// Bundled by tools/bundle-functions.mjs from supabase/functions. Edit the sources, not this file.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import webpush from 'npm:web-push@3.6.7';

// ---- _shared/util.ts
// Shared helpers for Pluger's Edge Functions.
// Secrets come from Supabase: Edge Functions, Secrets (never from the app).

export const APP_URL = Deno.env.get('APP_URL') ?? 'https://netthabelo03-arch.github.io/pluger/';

export const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

/** Full access: used only on the server, after checks. */
export function serviceClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
}

/** Acts as the person who called the function (their row-level rules apply). */
export function userClient(req: Request): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false },
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
}

export async function currentUser(req: Request) {
  const { data, error } = await userClient(req).auth.getUser();
  if (error || !data.user) return null;
  return data.user;
}

export function rands(cents: number): string {
  return (cents / 100).toFixed(2);
}

/** Send an email through Resend (or skip quietly if no key is set yet). */
export async function sendEmail(to: string, subject: string, text: string): Promise<void> {
  const key = Deno.env.get('RESEND_API_KEY');
  const from = Deno.env.get('FROM_EMAIL') ?? 'Pluger <orders@hamba.co.za>';
  if (!key || !to) return;
  await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from, to, subject, text }),
  }).catch(() => {});
}

export async function hmacHex(algorithm: 'SHA-512' | 'SHA-256', secret: string, body: string): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: algorithm }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(body));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Compare two strings in constant time. */
export function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// ---- _shared/push.ts
// App notifications (Web Push). The server makes its own key pair the first
// time it is needed and keeps it in public.push_vapid (server only); the
// public half goes to app_settings so phones can turn notifications on.
// No outside account or secret is needed.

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

// ---- push/index.ts
// App notifications.
//   { action: 'key' }          the public key phones need to turn notifications on
//   { action: 'test' }         a test notification to all of my phones
//   { action: 'sos', token }   SOS: alert everyone in my safety circle
// Limits: 10 SOS alerts and 5 tests per person a day.

async function sentToday(db: ReturnType<typeof serviceClient>, userId: string, kind: string): Promise<number> {
  const { count } = await db.from('push_log').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('kind', kind).gte('sent_at', new Date(Date.now() - 86400000).toISOString());
  return count ?? 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { action, token } = await req.json().catch(() => ({}));
  const db = serviceClient();

  if (action === 'key') return json({ publicKey: (await vapidKeys(db)).publicKey });

  if (action === 'test') {
    if (await sentToday(db, user.id, 'test') >= 5) return json({ sent: 0, reason: 'limit' });
    const sent = await pushToUsers(db, [user.id], { title: 'Pluger notifications are on', body: 'This is how SOS alerts and order news will look.', url: '#/profile', tag: 'test' });
    await db.from('push_log').insert({ user_id: user.id, kind: 'test', recipients: sent });
    return json({ sent });
  }

  if (action === 'sos') {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(token)) return json({ error: 'Bad share' }, 400);
    const { data: share } = await db.from('live_shares').select('token, user_id, runner_name, sos, started_at').eq('token', token).maybeSingle();
    if (!share || share.user_id !== user.id) return json({ error: 'Not your share' }, 403);
    if (!share.sos) return json({ error: 'SOS is not on' }, 409);
    if (Date.now() - Date.parse(share.started_at) > 4 * 3600000) return json({ error: 'This share has ended' }, 409);
    if (await sentToday(db, user.id, 'sos') >= 10) return json({ sent: 0, people: 0, reason: 'limit' });
    const { data: circle } = await db.from('safety_circle').select('member_id').eq('owner_id', user.id);
    const people = (circle ?? []).map((c) => c.member_id);
    const name = String(share.runner_name || 'Someone').slice(0, 30);
    const sent = await pushToUsers(db, people, {
      title: `SOS from ${name}`,
      body: `${name} pressed SOS on a run. Tap to see where they are. If you can't reach them, call 10111 or 112.`,
      url: `#/live/${token}`,
      tag: `sos-${token}`,
      urgent: true,
    });
    await db.from('push_log').insert({ user_id: user.id, kind: 'sos', recipients: sent });
    return json({ sent, people: people.length });
  }

  return json({ error: 'Unknown action' }, 400);
});
