// Bundled by tools/bundle-functions.mjs from supabase/functions. Edit the sources, not this file.
import { createClient, type SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { crypto as stdCrypto } from 'https://deno.land/std@0.224.0/crypto/mod.ts';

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

// ---- _shared/payfast.ts
// PayFast: building the payment form, and checking its notifications (ITN).
// Docs: https://developers.payfast.co.za/docs#step_2_signature

export const sandbox = () => (Deno.env.get('PAYFAST_SANDBOX') ?? 'true') === 'true';
export const processUrl = () => (sandbox() ? 'https://sandbox.payfast.co.za/eng/process' : 'https://www.payfast.co.za/eng/process');
export const validateUrl = () => (sandbox() ? 'https://sandbox.payfast.co.za/eng/query/validate' : 'https://www.payfast.co.za/eng/query/validate');

/** PayFast's URL encoding: like encodeURIComponent, spaces as "+", upper-case hex. */
export function pfEncode(value: string): string {
  return encodeURIComponent(value.trim()).replace(/%20/g, '+').replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
}

async function md5(text: string): Promise<string> {
  const digest = await stdCrypto.subtle.digest('MD5', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/**
 * The signature over the fields, in the order given. The payment form skips
 * empty fields; an ITN is signed over every field it was sent with.
 */
export async function signature(fields: [string, string][], passphrase?: string, keepEmpty = false): Promise<string> {
  let text = fields.filter(([k, v]) => k !== 'signature' && (keepEmpty || v !== '')).map(([k, v]) => `${k}=${pfEncode(v)}`).join('&');
  if (passphrase) text += `&passphrase=${pfEncode(passphrase)}`;
  return md5(text);
}

// ---- pay/index.ts
// Starts paying for an order with PayFast or Paystack.
// The app calls this with { order_id }; it answers with where to send the buyer.

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { order_id } = await req.json().catch(() => ({}));
  const db = serviceClient();
  const { data: order } = await db.from('orders').select('id, buyer_id, status, method, total_cents, buyer_email').eq('id', order_id).maybeSingle();
  if (!order || order.buyer_id !== user.id) return json({ error: 'Order not found' }, 404);
  if (order.status !== 'awaiting_payment') return json({ error: `This order is ${order.status}` }, 409);
  const back = `${APP_URL}#/orders/${order.id}`;

  if (order.method === 'paystack') {
    const response = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: { Authorization: `Bearer ${Deno.env.get('PAYSTACK_SECRET_KEY')}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: order.buyer_email || user.email, amount: order.total_cents, currency: 'ZAR', reference: order.id, callback_url: back }),
    });
    const body = await response.json();
    if (!body.status) return json({ error: body.message ?? 'Paystack refused the payment' }, 502);
    return json({ redirect: body.data.authorization_url });
  }

  if (order.method === 'payfast') {
    const functions = `${Deno.env.get('SUPABASE_URL')}/functions/v1`;
    const fields: [string, string][] = [
      ['merchant_id', Deno.env.get('PAYFAST_MERCHANT_ID') ?? ''],
      ['merchant_key', Deno.env.get('PAYFAST_MERCHANT_KEY') ?? ''],
      ['return_url', back],
      ['cancel_url', `${APP_URL}#/checkout`],
      ['notify_url', `${functions}/payfast-itn`],
      ['email_address', order.buyer_email || user.email || ''],
      ['m_payment_id', order.id],
      ['amount', rands(order.total_cents)],
      ['item_name', `Pluger order ${order.id.slice(0, 6).toUpperCase()}`],
    ];
    fields.push(['signature', await signature(fields, Deno.env.get('PAYFAST_PASSPHRASE'))]);
    return json({ post: { url: processUrl(), fields: Object.fromEntries(fields) } });
  }

  return json({ error: 'Unknown way of paying' }, 400);
});
