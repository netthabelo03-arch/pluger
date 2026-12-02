// The app calls this after shipping, confirming delivery, reporting a
// problem, sending an order message, asking to join a crew or approving a runner, so the other side gets an email. It checks the
// caller really is the seller, buyer or crew member.
import { cors, json, serviceClient, currentUser } from '../_shared/util.ts';
import { notifyShipped, notifyDelivered, notifyCrewRequest, notifyCrewApproved, notifyProblem, notifyMessage } from './emails.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { event, shop_order_id, crew_id, runner_id } = await req.json().catch(() => ({}));
  const db = serviceClient();
  if (event === 'crew_request') {
    // The caller really asked to join, in the last minute: tell the starter.
    const { data: ask } = await db.from('crew_members').select('status, joined_at').eq('crew_id', crew_id).eq('user_id', user.id).maybeSingle();
    if (!ask || ask.status !== 'pending' || Date.now() - Date.parse(ask.joined_at) > 60000) return json({ error: 'Nothing new' }, 409);
    await notifyCrewRequest(db, crew_id, user.id);
    return json({ ok: true });
  }
  if (event === 'crew_approved') {
    // Only the crew's starter, and only for a runner now approved.
    const { data: crew } = await db.from('crews').select('owner_id').eq('id', crew_id).maybeSingle();
    if (!crew || crew.owner_id !== user.id) return json({ error: 'Not your crew' }, 403);
    const { data: member } = await db.from('crew_members').select('status').eq('crew_id', crew_id).eq('user_id', runner_id).maybeSingle();
    if (member?.status !== 'approved') return json({ error: 'Not approved' }, 409);
    await notifyCrewApproved(db, crew_id, runner_id);
    return json({ ok: true });
  }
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
  } else if (event === 'problem') {
    const { data: order } = await db.from('orders').select('buyer_id').eq('id', part.order_id).single();
    if (order.buyer_id !== user.id) return json({ error: 'Not your order' }, 403);
    const { data: open } = await db.from('order_problems').select('id').eq('shop_order_id', part.id).eq('status', 'open').maybeSingle();
    if (open) await notifyProblem(db, part.id);
  } else if (event === 'message') {
    // Only the newest message, and only if this person sent it in the last minute.
    const { data: latest } = await db.from('order_messages').select('id, sender_id, sender_role, body, created_at')
      .eq('shop_order_id', part.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!latest || latest.sender_id !== user.id || Date.now() - Date.parse(latest.created_at) > 60000) return json({ error: 'Nothing new' }, 409);
    await notifyMessage(db, part.id, latest);
  }
  return json({ ok: true });
});
