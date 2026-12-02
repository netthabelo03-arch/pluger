// SOS texts. The runner's phone calls this when they press SOS while sharing
// a run. Pluger texts their emergency contacts (up to 3) the buddy link,
// through BulkSMS. At most 2 sends per share, so a stuck button can't run up
// a bill, and 6 a day per person. Needs the secrets BULKSMS_TOKEN_ID and BULKSMS_TOKEN_SECRET, and
// app_settings.sms_on = true.
import { cors, json, serviceClient, currentUser, APP_URL } from '../_shared/util.ts';

const MAX_SENDS = 2;

export function sosText(name: string, url: string): string {
  const who = name.trim().slice(0, 20) || 'Your contact';
  return `SOS from ${who} (Pluger). Live location: ${url} If you can't reach them, call 10111 or 112.`;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { token } = await req.json().catch(() => ({}));
  if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(token)) return json({ error: 'Bad share' }, 400);

  const db = serviceClient();
  const { data: settings } = await db.from('app_settings').select('sms_on').maybeSingle();
  const id = Deno.env.get('BULKSMS_TOKEN_ID');
  const secret = Deno.env.get('BULKSMS_TOKEN_SECRET');
  if (!settings?.sms_on || !id || !secret) return json({ sent: 0, reason: 'sms_off' });

  const { data: share } = await db.from('live_shares').select('token, user_id, runner_name, sos, sms_sent, started_at').eq('token', token).maybeSingle();
  if (!share || share.user_id !== user.id) return json({ error: 'Not your share' }, 403);
  if (!share.sos) return json({ error: 'SOS is not on' }, 409);
  if (share.sms_sent >= MAX_SENDS) return json({ sent: 0, reason: 'limit' });
  if (Date.now() - Date.parse(share.started_at) > 4 * 3600000) return json({ error: 'This share has ended' }, 409);

  const { count: today } = await db.from('sos_text_log').select('id', { count: 'exact', head: true })
    .eq('user_id', user.id).gte('sent_at', new Date(Date.now() - 86400000).toISOString());
  if ((today ?? 0) >= 6) return json({ sent: 0, reason: 'limit' });

  const { data: contacts } = await db.from('emergency_contacts').select('phone').eq('user_id', user.id).limit(3);
  if (!contacts?.length) return json({ sent: 0, reason: 'no_contacts' });

  // Count the send first, so two quick taps can't both send.
  const { data: claimed } = await db.from('live_shares').update({ sms_sent: share.sms_sent + 1 })
    .eq('token', token).eq('sms_sent', share.sms_sent).select('token').maybeSingle();
  if (!claimed) return json({ sent: 0, reason: 'limit' });

  const body = sosText(share.runner_name, `${APP_URL}#/live/${token}`);
  const res = await fetch('https://api.bulksms.com/v1/messages', {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(`${id}:${secret}`)}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(contacts.map((c) => ({ to: c.phone, body }))),
  }).catch(() => null);
  if (!res || !res.ok) {
    await db.from('live_shares').update({ sms_sent: share.sms_sent }).eq('token', token);
    return json({ sent: 0, reason: 'provider', status: res?.status ?? 0 }, 502);
  }
  await db.from('sos_text_log').insert({ user_id: user.id, recipients: contacts.length });
  return json({ sent: contacts.length });
});
