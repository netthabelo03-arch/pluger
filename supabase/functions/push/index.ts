// App notifications.
//   { action: 'key' }          the public key phones need to turn notifications on
//   { action: 'test' }         a test notification to all of my phones
//   { action: 'sos', token }   SOS: alert everyone in my safety circle
// Limits: 10 SOS alerts and 5 tests per person a day.
import { cors, json, serviceClient, currentUser } from '../_shared/util.ts';
import { vapidKeys, pushToUsers } from '../_shared/push.ts';

async function sentToday(db: ReturnType<typeof serviceClient>, userId: string, kind: string): Promise<number> {
  const { count } = await db.from('push_log').select('id', { count: 'exact', head: true })
    .eq('user_id', userId).eq('kind', kind).gte('sent_at', new Date(Date.now() - 86400000).toISOString());
  return count ?? 0;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  const user = await currentUser(req);
  if (!user) return json({ error: 'Log in first' }, 401);
  const { action, token } = await req.json().catch(() => ({}));
  const db = serviceClient();

  if (action === 'key') return json({ publicKey: (await vapidKeys(db)).publicKey });

  if (action === 'test') {
    if (await sentToday(db, user.id, 'test') >= 5) return json({ sent: 0, reason: 'limit' });
    const sent = await pushToUsers(db, [user.id], { title: 'Pluger notifications are on', body: 'This is how SOS alerts and order news will look.', url: '#/profile', tag: 'test' });
    await db.from('push_log').insert({ user_id: user.id, kind: 'test', recipients: sent });
    return json({ sent });
  }

  if (action === 'sos') {
    if (typeof token !== 'string' || !/^[A-Za-z0-9_-]{22}$/.test(token)) return json({ error: 'Bad share' }, 400);
    const { data: share } = await db.from('live_shares').select('token, user_id, runner_name, sos, started_at').eq('token', token).maybeSingle();
    if (!share || share.user_id !== user.id) return json({ error: 'Not your share' }, 403);
    if (!share.sos) return json({ error: 'SOS is not on' }, 409);
    if (Date.now() - Date.parse(share.started_at) > 4 * 3600000) return json({ error: 'This share has ended' }, 409);
    if (await sentToday(db, user.id, 'sos') >= 10) return json({ sent: 0, people: 0, reason: 'limit' });
    const { data: circle } = await db.from('safety_circle').select('member_id').eq('owner_id', user.id);
    const people = (circle ?? []).map((c) => c.member_id);
    const name = String(share.runner_name || 'Someone').slice(0, 30);
    const sent = await pushToUsers(db, people, {
      title: `SOS from ${name}`,
      body: `${name} pressed SOS on a run. Tap to see where they are. If you can't reach them, call 10111 or 112.`,
      url: `#/live/${token}`,
      tag: `sos-${token}`,
      urgent: true,
    });
    await db.from('push_log').insert({ user_id: user.id, kind: 'sos', recipients: sent });
    return json({ sent, people: people.length });
  }

  return json({ error: 'Unknown action' }, 400);
});
