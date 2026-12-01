// The app calls this after shipping or confirming delivery, so the other
// side gets an email. It checks the caller really is the seller or buyer.
import { cors, json, serviceClient, currentUser } from '../_shared/util.ts';
import { notifyShipped, notifyDelivered } from './emails.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { event, shop_order_id } = await req.json().catch(() => ({}));
  const db = serviceClient();
  const { data: part } = await db.from('shop_orders').select('id, status, shop_id, order_id').eq('id', shop_order_id).maybeSingle();
  if (!part) return json({ error: 'Not found' }, 404);
  if (event === 'shipped' && part.status === 'shipped') {
    const { data: shop } = await db.from('shops').select('owner_id').eq('id', part.shop_id).single();
    if (shop.owner_id !== user.id) return json({ error: 'Not your order' }, 403);
    await notifyShipped(db, part.id);
  } else if (event === 'delivered' && part.status === 'delivered') {
    const { data: order } = await db.from('orders').select('buyer_id').eq('id', part.order_id).single();
    if (order.buyer_id !== user.id) return json({ error: 'Not your order' }, 403);
    await notifyDelivered(db, part.id);
  }
  return json({ ok: true });
});
