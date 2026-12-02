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

// ---- notify/emails.ts
// Order, crew and problem messages: an email (once Resend is set up) and an
// app notification to every phone that turned notifications on. Each one
// tolerates the other being off.

/** A notification that never stops the email or the caller. */
const push = (db: SupabaseClient, userId: string | null | undefined, message: PushMessage) =>
  userId ? pushToUsers(db, [userId], message).catch(() => 0) : Promise.resolve(0);

const number = (id: string) => `PL-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

async function ownerEmail(db: SupabaseClient, shopId: string): Promise<{ email: string; name: string; id: string }> {
  const { data: shop } = await db.from('shops').select('owner_id, name').eq('id', shopId).single();
  const { data } = await db.auth.admin.getUserById(shop.owner_id);
  return { email: data.user?.email ?? '', name: shop.name, id: shop.owner_id };
}

export async function notifyOrderPaid(db: SupabaseClient, orderId: string): Promise<void> {
  const { data: order } = await db.from('orders').select('id, buyer_email, total_cents, delivery').eq('id', orderId).single();
  if (!order) return;
  await sendEmail(order.buyer_email, `Pluger order ${number(order.id)} is paid`,
    `Thank you! We received R${rands(order.total_cents)}.\n\nEach shop sends its part with a tracked courier; you will get an email when it is on its way.\n\nFollow your order: ${APP_URL}#/orders/${order.id}`);
  const { data: parts } = await db.from('shop_orders').select('id, shop_id, items_cents, seller_earns_cents').eq('order_id', orderId);
  for (const part of parts ?? []) {
    const owner = await ownerEmail(db, part.shop_id);
    await push(db, owner.id, { title: `New order ${number(order.id)}`, body: `Send it within 3 business days. You earn R${rands(part.seller_earns_cents)}.`, url: '#/sell/orders', tag: `order-${part.id}` });
    await sendEmail(owner.email, `New order ${number(order.id)} for ${owner.name}`,
      `You have a new paid order (items R${rands(part.items_cents)}; you earn R${rands(part.seller_earns_cents)} once it is delivered).\n\nSend it to ${order.delivery?.name}, ${order.delivery?.street}, ${order.delivery?.suburb}, ${order.delivery?.city} ${order.delivery?.postal_code} with a tracked courier, then add the tracking number:\n${APP_URL}#/sell/orders`);
  }
}

export async function notifyShipped(db: SupabaseClient, shopOrderId: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, courier, tracking, shop_id').eq('id', shopOrderId).single();
  const { data: order } = await db.from('orders').select('buyer_email, buyer_id').eq('id', part.order_id).single();
  const { data: shop } = await db.from('shops').select('name').eq('id', part.shop_id).single();
  await push(db, order.buyer_id, { title: `Your ${shop.name} order is on its way`, body: `${part.courier}, tracking ${part.tracking}. Tap "I got it" when it arrives.`, url: `#/orders/${part.order_id}`, tag: `ship-${shopOrderId}` });
  await sendEmail(order.buyer_email, `Your ${shop.name} order is on its way`,
    `${shop.name} sent your order with ${part.courier}. Tracking number: ${part.tracking}.\n\nWhen it arrives, tap "I got it": ${APP_URL}#/orders/${part.order_id}`);
}

export async function notifyDelivered(db: SupabaseClient, shopOrderId: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, shop_id, seller_earns_cents').eq('id', shopOrderId).single();
  const owner = await ownerEmail(db, part.shop_id);
  await push(db, owner.id, { title: `Order ${number(part.order_id)} was delivered`, body: `R${rands(part.seller_earns_cents)} is in your Pluger wallet.`, url: '#/sell/wallet' });
  await sendEmail(owner.email, `Order ${number(part.order_id)} was delivered`,
    `The buyer confirmed delivery. R${rands(part.seller_earns_cents)} is now in your Pluger wallet.\n\n${APP_URL}#/sell/wallet`);
}

export async function notifyPayout(db: SupabaseClient, payoutId: string): Promise<void> {
  const { data: payout } = await db.from('payouts').select('shop_id, amount').eq('id', payoutId).single();
  const owner = await ownerEmail(db, payout.shop_id);
  await push(db, owner.id, { title: `Pluger paid you R${rands(payout.amount)}`, body: 'It usually shows in your bank within 1 working day.', url: '#/sell/wallet' });
  await sendEmail(owner.email, `Pluger paid you R${rands(payout.amount)}`, `Your payout of R${rands(payout.amount)} is on its way to your bank account. It usually shows within 1 working day.`);
}

/** Someone joined a crew: tell the person who started it (never who joined, only the count). */
export async function notifyCrewJoin(db: SupabaseClient, crewId: string): Promise<void> {
  const { data: crew } = await db.from('crews').select('id, name, owner_id').eq('id', crewId).single();
  if (!crew) return;
  const { count } = await db.from('crew_members').select('user_id', { count: 'exact', head: true }).eq('crew_id', crewId);
  const { data } = await db.auth.admin.getUserById(crew.owner_id);
  await push(db, crew.owner_id, { title: `A new runner joined ${crew.name}`, body: `Your crew now has ${count ?? 'more'} runners.`, url: '#/run', tag: `crew-${crew.id}` });
  await sendEmail(data.user?.email ?? '', `A new runner joined ${crew.name}`,
    `Someone new joined ${crew.name} on Pluger. Your crew now has ${count ?? 'more'} runners.\n\nMake sure your meeting point and times are up to date: ${APP_URL}#/run`);
}

/** A buyer reported a problem: tell the shop so it can answer. */
export async function notifyProblem(db: SupabaseClient, shopOrderId: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, shop_id').eq('id', shopOrderId).single();
  if (!part) return;
  const owner = await ownerEmail(db, part.shop_id);
  await push(db, owner.id, { title: `Problem reported on order ${number(part.order_id)}`, body: 'Your money for it is on hold. Please answer within 2 business days.', url: '#/sell/orders', tag: `problem-${shopOrderId}` });
  await sendEmail(owner.email, `A buyer reported a problem with order ${number(part.order_id)}`,
    `The buyer reported a problem with their order from ${owner.name}. Your money for this order is on hold until Pluger decides.\n\nPlease answer within 2 business days: ${APP_URL}#/sell/orders`);
}

// ---- send-payout/index.ts
// Admin: send a requested payout through Paystack Transfers.
// Before paying, the account holder's name must match the name on the seller's ID.
// (Without Paystack transfers, admins pay by EFT and tap "Mark as paid" instead.)

const PAYSTACK = 'https://api.paystack.co';

function namesMatch(bankName: string, idName: string): boolean {
  const titles = ['MR', 'MRS', 'MS', 'MISS', 'DR', 'PROF', 'ADV'];
  const words = (s: string) => s.toUpperCase().replace(/[^A-Z\s]/g, ' ').split(/\s+/).filter((w) => w && !titles.includes(w));
  const bank = words(bankName);
  const id = words(idName);
  if (!bank.length || !id.length || !bank.some((w) => w.length > 1 && w === id.at(-1))) return false;
  return bank.every((w) => id.includes(w) || (w.length === 1 && id.some((i) => i.startsWith(w))));
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { data: isAdmin } = await userClient(req).rpc('is_admin');
  if (isAdmin !== true) return json({ error: 'Admins only' }, 403);

  const secret = Deno.env.get('PAYSTACK_SECRET_KEY');
  if (!secret) return json({ error: 'Paystack is not set up yet. Pay by EFT and mark it as paid.' }, 400);
  const { payout_id } = await req.json().catch(() => ({}));
  const db = serviceClient();
  const { data: payout } = await db.from('payouts').select('id, shop_id, amount, status').eq('id', payout_id).single();
  if (!payout || payout.status !== 'requested') return json({ error: 'This payout is not waiting to be sent' }, 409);
  const { data: bank } = await db.from('bank_accounts').select('bank_code, holder, paystack_recipient').eq('shop_id', payout.shop_id).single();
  const { data: checks } = await db.from('shop_checks').select('id_name').eq('shop_id', payout.shop_id).maybeSingle();
  if (!checks?.id_name) return json({ error: 'Add the name on the seller’s ID on their shop check first.' }, 400);

  let recipient = bank.paystack_recipient;
  if (!recipient) {
    const { data: account } = await db.rpc('bank_account_number', { shop: payout.shop_id });
    const made = await fetch(`${PAYSTACK}/transferrecipient`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'basa', name: bank.holder, account_number: account, bank_code: bank.bank_code, currency: 'ZAR' }),
    }).then((r) => r.json());
    if (!made.status) return json({ error: made.message ?? 'Paystack could not add this bank account' }, 502);
    // Use the bank's own name for the account when Paystack returns it.
    const bankName = made.data?.details?.account_name || bank.holder;
    const matches = namesMatch(bankName, checks.id_name);
    await db.rpc('set_bank_name_check', { shop: payout.shop_id, matches, recipient: matches ? made.data.recipient_code : null });
    if (!matches) return json({ error: `The account is in the name "${bankName}", which does not match the ID name "${checks.id_name}". Ask the seller to use their own account.` }, 409);
    recipient = made.data.recipient_code;
  }

  await db.from('payouts').update({ status: 'sending' }).eq('id', payout.id);
  const sent = await fetch(`${PAYSTACK}/transfer`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${secret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'balance', amount: payout.amount, recipient, reference: payout.id, reason: 'Pluger payout', currency: 'ZAR' }),
  }).then((r) => r.json());
  if (!sent.status) {
    await db.rpc('finish_payout', { payout: payout.id, success: false, why: sent.message ?? 'Paystack refused the transfer' });
    return json({ error: sent.message ?? 'Paystack refused the transfer' }, 502);
  }
  // Paystack confirms success or failure through the webhook; email the seller now.
  await notifyPayout(db, payout.id);
  return json({ ok: true, status: sent.data?.status });
});
