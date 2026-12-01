// Paystack tells Pluger about payments and transfers here.
// Set this function's address as the Webhook URL in Paystack: Settings, API Keys & Webhooks.
// Deploy with "Verify JWT" switched OFF (Paystack does not send a Supabase token).
import { json, serviceClient, hmacHex, safeEqual } from '../_shared/util.ts';
import { notifyOrderPaid } from '../notify/emails.ts';

Deno.serve(async (req) => {
  const secret = Deno.env.get('PAYSTACK_SECRET_KEY') ?? '';
  const raw = await req.text();
  // Only Paystack knows the secret key, so a matching signature proves it came from them.
  const expected = await hmacHex('SHA-512', secret, raw);
  if (!secret || !safeEqual(expected, req.headers.get('x-paystack-signature') ?? '')) return json({ error: 'Bad signature' }, 401);
  const event = JSON.parse(raw);
  const db = serviceClient();

  if (event.event === 'charge.success') {
    // Ask Paystack again rather than trusting the message alone.
    const check = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(event.data.reference)}`, {
      headers: { Authorization: `Bearer ${secret}` },
    }).then((r) => r.json());
    const tx = check.data;
    if (check.status && tx.status === 'success' && tx.currency === 'ZAR') {
      const { error } = await db.rpc('mark_order_paid', { paid_order: tx.reference, reference: String(tx.id), amount_cents: tx.amount });
      if (error) return json({ error: error.message }, 400);
      await notifyOrderPaid(db, tx.reference);
    }
  }

  if (['transfer.success', 'transfer.failed', 'transfer.reversed'].includes(event.event)) {
    await db.rpc('finish_payout', {
      payout: event.data.reference,
      success: event.event === 'transfer.success',
      ref: String(event.data.transfer_code ?? ''),
      why: event.event === 'transfer.success' ? '' : String(event.data.reason ?? event.event),
    });
  }

  return json({ ok: true });
});
