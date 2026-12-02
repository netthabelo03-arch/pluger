// Order, crew and problem messages: an email (once Resend is set up) and an
// app notification to every phone that turned notifications on. Each one
// tolerates the other being off.
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { sendEmail, rands, APP_URL } from '../_shared/util.ts';
import { pushToUsers, type PushMessage } from '../_shared/push.ts';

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

/** Someone asked to join a crew: tell the person who started it. */
export async function notifyCrewRequest(db: SupabaseClient, crewId: string, runnerId: string): Promise<void> {
  const { data: crew } = await db.from('crews').select('id, name, owner_id').eq('id', crewId).single();
  if (!crew) return;
  const { data: profile } = await db.from('profiles').select('full_name').eq('id', runnerId).maybeSingle();
  const name = profile?.full_name?.trim() || 'A runner';
  const { data } = await db.auth.admin.getUserById(crew.owner_id);
  await push(db, crew.owner_id, { title: `${name} asked to join ${crew.name}`, body: 'Open Run safe to approve or decline.', url: '#/run', tag: `crew-${crew.id}` });
  await sendEmail(data.user?.email ?? '', `${name} asked to join ${crew.name}`,
    `${name} asked to join ${crew.name} on Pluger. Only approve people you are happy to run with.\n\nApprove or decline: ${APP_URL}#/run`);
}

/** The starter approved a runner: tell the runner they are in. */
export async function notifyCrewApproved(db: SupabaseClient, crewId: string, runnerId: string): Promise<void> {
  const { data: crew } = await db.from('crews').select('id, name, days, time, meet_point').eq('id', crewId).single();
  if (!crew) return;
  const when = `${(crew.days ?? []).join(', ')} at ${crew.time}`;
  const where = crew.meet_point ? `, meet at ${crew.meet_point}` : '';
  const { data } = await db.auth.admin.getUserById(runnerId);
  await push(db, runnerId, { title: `You're in ${crew.name}`, body: `Runs ${when}${where}.`, url: '#/run', tag: `crew-${crew.id}` });
  await sendEmail(data.user?.email ?? '', `You're in ${crew.name}`,
    `The starter of ${crew.name} approved you. The crew runs ${when}${where}.\n\nSee the crew: ${APP_URL}#/run`);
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

/** A new order message: an app notification to the other side (no email, to keep inboxes quiet). */
export async function notifyMessage(db: SupabaseClient, shopOrderId: string, message: { sender_role: string; body: string }): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, shop_id').eq('id', shopOrderId).single();
  if (!part) return;
  const preview = message.body.length > 90 ? `${message.body.slice(0, 87)}…` : message.body;
  const owner = await ownerEmail(db, part.shop_id);
  const { data: order } = await db.from('orders').select('buyer_id').eq('id', part.order_id).single();
  const tag = `msg-${shopOrderId}`;
  if (message.sender_role !== 'shop') {
    await push(db, owner.id, { title: `Message about order ${number(part.order_id)}`, body: preview, url: '#/sell/orders', tag });
  }
  if (message.sender_role !== 'buyer') {
    await push(db, order?.buyer_id, { title: `${message.sender_role === 'admin' ? 'Pluger' : owner.name} sent you a message`, body: preview, url: `#/orders/${part.order_id}`, tag });
  }
}

const stars = (n: number) => '★'.repeat(n) + '☆'.repeat(5 - n);

/** A buyer reviewed the shop: tell the seller. */
export async function notifyReview(db: SupabaseClient, shopOrderId: string, review: { stars: number; comment: string }): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('shop_id').eq('id', shopOrderId).single();
  if (!part) return;
  const owner = await ownerEmail(db, part.shop_id);
  const preview = review.comment ? (review.comment.length > 90 ? `${review.comment.slice(0, 87)}…` : review.comment) : 'No comment, stars only.';
  await push(db, owner.id, { title: `New review for ${owner.name}: ${stars(review.stars)}`, body: `${preview} You can answer it once in Orders to send.`, url: '#/sell/orders', tag: `review-${shopOrderId}` });
}

/** The seller answered a review: tell the buyer. */
export async function notifyReviewReply(db: SupabaseClient, shopOrderId: string, reply: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, shop_id').eq('id', shopOrderId).single();
  if (!part) return;
  const owner = await ownerEmail(db, part.shop_id);
  const { data: order } = await db.from('orders').select('buyer_id').eq('id', part.order_id).single();
  const preview = reply.length > 90 ? `${reply.slice(0, 87)}…` : reply;
  await push(db, order?.buyer_id, { title: `${owner.name} answered your review`, body: preview, url: `#/orders/${part.order_id}`, tag: `review-${shopOrderId}` });
}

/** Pluger approved a shop's new product: tell the people who follow the shop (once per product). */
export async function notifyFollowers(db: SupabaseClient, productId: string): Promise<number> {
  const { data: product } = await db.from('products').select('id, title, shop_id, status, hidden, followers_notified_at, price_cents').eq('id', productId).single();
  if (!product || product.status !== 'approved' || product.hidden || product.followers_notified_at) return 0;
  await db.from('products').update({ followers_notified_at: new Date().toISOString() }).eq('id', productId);
  const { data: shop } = await db.from('shops').select('name').eq('id', product.shop_id).single();
  const { data: follows } = await db.from('shop_follows').select('user_id').eq('shop_id', product.shop_id).limit(1000);
  const ids = (follows ?? []).map((f: { user_id: string }) => f.user_id);
  if (!ids.length) return 0;
  return pushToUsers(db, ids, { title: `New from ${shop?.name ?? 'a shop you follow'}`, body: `${product.title} · R${rands(product.price_cents)}`, url: `#/product/${productId}`, tag: `new-${productId}` }).catch(() => 0);
}
