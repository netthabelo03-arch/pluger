// PayFast's Instant Transaction Notification (ITN): PayFast calls this after a payment.
// Deploy with "Verify JWT" switched OFF (PayFast does not send a Supabase token).
// Checks, as PayFast asks: the signature, the amount, and PayFast's own confirmation.
import { serviceClient } from '../_shared/util.ts';
import { signature, validateUrl } from '../_shared/payfast.ts';
import { notifyOrderPaid } from '../notify/emails.ts';

Deno.serve(async (req) => {
  const raw = await req.text();
  const params = new URLSearchParams(raw);
  const fields = [...params.entries()];
  const ok = () => new Response('OK', { status: 200 });

  const expected = await signature(fields, Deno.env.get('PAYFAST_PASSPHRASE'), true);
  if (expected !== params.get('signature')) return new Response('Bad signature', { status: 400 });

  const valid = await fetch(validateUrl(), { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: raw }).then((r) => r.text());
  if (valid.trim() !== 'VALID') return new Response('Not valid', { status: 400 });

  if (params.get('payment_status') !== 'COMPLETE') return ok();
  if (params.get('merchant_id') !== Deno.env.get('PAYFAST_MERCHANT_ID')) return new Response('Wrong merchant', { status: 400 });

  const orderId = params.get('m_payment_id') ?? '';
  const cents = Math.round(Number(params.get('amount_gross')) * 100);
  const db = serviceClient();
  const { error } = await db.rpc('mark_order_paid', { paid_order: orderId, reference: params.get('pf_payment_id') ?? '', amount_cents: cents });
  if (error) return new Response(error.message, { status: 400 });
  await notifyOrderPaid(db, orderId);
  return ok();
});
