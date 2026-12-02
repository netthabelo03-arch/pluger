// Order messages: a private thread per shop order between the buyer and the
// shop, to arrange delivery (which happens outside Pluger). Admins can read
// and write too. The same rules are checked on the server (012_delivery_messages.sql).

export const MESSAGE_MAX = 1000;

export function checkMessage(body) {
  const value = String(body ?? '').trim().replace(/[ \t]+\n/g, '\n');
  if (!value) return { ok: false, error: 'Write a message first.', value };
  if (value.length > MESSAGE_MAX) return { ok: false, error: 'Keep it under 1 000 characters.', value };
  return { ok: true, error: null, value };
}

/** Messages open once the order is paid. */
export const canMessage = (part) => !['awaiting_payment', 'cancelled'].includes(part.status);

/** Oldest first. */
export const sortMessages = (messages = []) => [...messages].sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));

/** Who wrote it, from the reader's side ('buyer' or 'shop' reading). */
export function senderLabel(message, reader, shopName = 'The shop') {
  if (message.sender_role === 'admin') return 'Pluger';
  if (message.sender_role === reader) return 'You';
  return message.sender_role === 'buyer' ? 'Buyer' : shopName;
}

/** A gentle warning when a message asks to move the payment off Pluger. */
export function offPlatformWarning(body) {
  return /\b(eft|bank details|account number|pay (me )?(directly|outside|cash)|ewallet|e-wallet|send money)\b/i.test(body)
    ? 'Pay for items only through Pluger: that is what protects your money. Delivery costs can be agreed here.'
    : null;
}

export const MESSAGE_TIP = 'Agree how to get the order to the buyer: courier, collection or delivery, and any delivery cost. Pay for items only through Pluger.';
