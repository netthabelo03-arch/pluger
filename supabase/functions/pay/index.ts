// Starts paying for an order with PayFast or Paystack.
// The app calls this with { order_id }; it answers with where to send the buyer.
import { cors, json, serviceClient, currentUser, APP_URL, rands } from '../_shared/util.ts';
import { processUrl, signature } from '../_shared/payfast.ts';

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
