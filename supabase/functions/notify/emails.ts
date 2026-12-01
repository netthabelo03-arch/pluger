// The order emails: paid (to the buyer and each shop), shipped and delivered
// (to the buyer / the shop), and payout sent (to the seller).
import type { SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2.45.4';
import { sendEmail, rands, APP_URL } from '../_shared/util.ts';

const number = (id: string) => `PL-${id.replace(/-/g, '').slice(0, 6).toUpperCase()}`;

async function ownerEmail(db: SupabaseClient, shopId: string): Promise<{ email: string; name: string }> {
  const { data: shop } = await db.from('shops').select('owner_id, name').eq('id', shopId).single();
  const { data } = await db.auth.admin.getUserById(shop.owner_id);
  return { email: data.user?.email ?? '', name: shop.name };
}

export async function notifyOrderPaid(db: SupabaseClient, orderId: string): Promise<void> {
  const { data: order } = await db.from('orders').select('id, buyer_email, total_cents, delivery').eq('id', orderId).single();
  if (!order) return;
  await sendEmail(order.buyer_email, `Pluger order ${number(order.id)} is paid`,
    `Thank you! We received R${rands(order.total_cents)}.\n\nEach shop sends its part with a tracked courier; you will get an email when it is on its way.\n\nFollow your order: ${APP_URL}#/orders/${order.id}`);
  const { data: parts } = await db.from('shop_orders').select('id, shop_id, items_cents, seller_earns_cents').eq('order_id', orderId);
  for (const part of parts ?? []) {
    const owner = await ownerEmail(db, part.shop_id);
    await sendEmail(owner.email, `New order ${number(order.id)} for ${owner.name}`,
      `You have a new paid order (items R${rands(part.items_cents)}; you earn R${rands(part.seller_earns_cents)} once it is delivered).\n\nSend it to ${order.delivery?.name}, ${order.delivery?.street}, ${order.delivery?.suburb}, ${order.delivery?.city} ${order.delivery?.postal_code} with a tracked courier, then add the tracking number:\n${APP_URL}#/sell/orders`);
  }
}

export async function notifyShipped(db: SupabaseClient, shopOrderId: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, courier, tracking, shop_id').eq('id', shopOrderId).single();
  const { data: order } = await db.from('orders').select('buyer_email').eq('id', part.order_id).single();
  const { data: shop } = await db.from('shops').select('name').eq('id', part.shop_id).single();
  await sendEmail(order.buyer_email, `Your ${shop.name} order is on its way`,
    `${shop.name} sent your order with ${part.courier}. Tracking number: ${part.tracking}.\n\nWhen it arrives, tap "I got it": ${APP_URL}#/orders/${part.order_id}`);
}

export async function notifyDelivered(db: SupabaseClient, shopOrderId: string): Promise<void> {
  const { data: part } = await db.from('shop_orders').select('order_id, shop_id, seller_earns_cents').eq('id', shopOrderId).single();
  const owner = await ownerEmail(db, part.shop_id);
  await sendEmail(owner.email, `Order ${number(part.order_id)} was delivered`,
    `The buyer confirmed delivery. R${rands(part.seller_earns_cents)} is now in your Pluger wallet.\n\n${APP_URL}#/sell/wallet`);
}

export async function notifyPayout(db: SupabaseClient, payoutId: string): Promise<void> {
  const { data: payout } = await db.from('payouts').select('shop_id, amount').eq('id', payoutId).single();
  const owner = await ownerEmail(db, payout.shop_id);
  await sendEmail(owner.email, `Pluger paid you R${rands(payout.amount)}`, `Your payout of R${rands(payout.amount)} is on its way to your bank account. It usually shows within 1 working day.`);
}
