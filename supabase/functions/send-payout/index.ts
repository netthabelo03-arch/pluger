// Admin: send a requested payout through Paystack Transfers.
// Before paying, the account holder's name must match the name on the seller's ID.
// (Without Paystack transfers, admins pay by EFT and tap "Mark as paid" instead.)
import { cors, json, serviceClient, userClient, currentUser } from '../_shared/util.ts';
import { notifyPayout } from '../notify/emails.ts';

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
