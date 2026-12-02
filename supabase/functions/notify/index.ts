// The app calls this after shipping, confirming delivery, reporting a
// problem, sending an order message, asking to join a crew or approving a runner, reviewing a shop,
// answering a review, or (admins) approving a product its followers wait for. It checks the
// caller really is the seller, buyer or crew member.
import { cors, json, serviceClient, currentUser } from '../_shared/util.ts';
import { notifyShipped, notifyDelivered, notifyCrewRequest, notifyCrewApproved, notifyProblem, notifyMessage, notifyReview, notifyReviewReply, notifyFollowers } from './emails.ts';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { event, shop_order_id, crew_id, runner_id, product_id } = await req.json().catch(() => ({}));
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
  if (event === 'new_product') {
    // Only an admin, right after approving it; each product is announced once.
    const { data: admin } = await db.from('admins').select('user_id').eq('user_id', user.id).maybeSingle();
    if (!admin) return json({ error: 'Admins only' }, 403);
    const sent = await notifyFollowers(db, product_id);
    return json({ ok: true, sent });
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
  } else if (event === 'review') {
    // The buyer of this order, who wrote or changed the review in the last minute.
    const { data: order } = await db.from('orders').select('buyer_id').eq('id', part.order_id).single();
    if (order.buyer_id !== user.id) return json({ error: 'Not your order' }, 403);
    const { data: review } = await db.from('shop_reviews').select('stars, comment, updated_at').eq('shop_order_id', part.id).maybeSingle();
    if (!review || Date.now() - Date.parse(review.updated_at) > 60000) return json({ error: 'Nothing new' }, 409);
    await notifyReview(db, part.id, review);
  } else if (event === 'review_reply') {
    // The shop's owner, who answered in the last minute.
    const { data: shop } = await db.from('shops').select('owner_id').eq('id', part.shop_id).single();
    if (shop.owner_id !== user.id) return json({ error: 'Not your shop' }, 403);
    const { data: review } = await db.from('shop_reviews').select('seller_reply, replied_at').eq('shop_order_id', part.id).maybeSingle();
    if (!review?.replied_at || Date.now() - Date.parse(review.replied_at) > 60000) return json({ error: 'Nothing new' }, 409);
    await notifyReviewReply(db, part.id, review.seller_reply);
  } else if (event === 'message') {
    // Only the newest message, and only if this person sent it in the last minute.
    const { data: latest } = await db.from('order_messages').select('id, sender_id, sender_role, body, created_at')
      .eq('shop_order_id', part.id).order('created_at', { ascending: false }).limit(1).maybeSingle();
    if (!latest || latest.sender_id !== user.id || Date.now() - Date.parse(latest.created_at) > 60000) return json({ error: 'Nothing new' }, 409);
    await notifyMessage(db, part.id, latest);
  }
  return json({ ok: true });
});
