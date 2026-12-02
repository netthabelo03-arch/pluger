// Bundled by tools/bundle-functions.mjs from supabase/functions. Edit the sources, not this file.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';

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

// ---- sos-sms/index.ts
// SOS texts. The runner's phone calls this when they press SOS while sharing
// a run. Pluger texts their emergency contacts (up to 3) the buddy link,
// through BulkSMS. At most 2 sends per share, so a stuck button can't run up
// a bill, and 6 a day per person. Needs the secrets BULKSMS_TOKEN_ID and BULKSMS_TOKEN_SECRET, and
// app_settings.sms_on = true.

const MAX_SENDS = 2;

export function sosText(name: string, url: string): string {
  const who = name.trim().slice(0, 20) || 'Your contact';
  return `SOS from ${who} (Pluger). Live location: ${url} If you can't reach them, call 10111 or 112.`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(token)) return json({ error: 'Bad share' }, 400);

  const db = serviceClient();
  const { data: settings } = await db.from('app_settings').select('sms_on').maybeSingle();
  const id = Deno.env.get('BULKSMS_TOKEN_ID');
  const secret = Deno.env.get('BULKSMS_TOKEN_SECRET');
  if (!settings?.sms_on || !id || !secret) return json({ sent: 0, reason: 'sms_off' });

  const { data: share } = await db.from('live_shares').select('token, user_id, runner_name, sos, sms_sent, started_at').eq('token', token).maybeSingle();
  if (!share || share.user_id !== user.id) return json({ error: 'Not your share' }, 403);
  if (!share.sos) return json({ error: 'SOS is not on' }, 409);
  if (share.sms_sent >= MAX_SENDS) return json({ sent: 0, reason: 'limit' });
  if (Date.now() - Date.parse(share.started_at) > 4 * 3600000) return json({ error: 'This share has ended' }, 409);

  const { count: today } = await db.from('sos_text_log').select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('sent_at', new Date(Date.now() - 86400000).toISOString());
  if ((today ?? 0) >= 6) return json({ sent: 0, reason: 'limit' });

  const { data: contacts } = await db.from('emergency_contacts').select('phone').eq('user_id', user.id).limit(3);
  if (!contacts?.length) return json({ sent: 0, reason: 'no_contacts' });

  // Count the send first, so two quick taps can't both send.
  const { data: claimed } = await db.from('live_shares').update({ sms_sent: share.sms_sent + 1 })
    .eq('token', token).eq('sms_sent', share.sms_sent).select('token').maybeSingle();
  if (!claimed) return json({ sent: 0, reason: 'limit' });

  const body = sosText(share.runner_name, `${APP_URL}#/live/${token}`);
  const res = await fetch('https://api.bulksms.com/v1/messages', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(contacts.map((c) => ({ to: c.phone, body }))),
  }).catch(() => null);
  if (!res || !res.ok) {
    await db.from('live_shares').update({ sms_sent: share.sms_sent }).eq('token', token);
    return json({ sent: 0, reason: 'provider', status: res?.status ?? 0 }, 502);
  }
  await db.from('sos_text_log').insert({ user_id: user.id, recipients: contacts.length });
  return json({ sent: contacts.length });
});
