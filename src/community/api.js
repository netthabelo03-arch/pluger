// Studio, Run safe and reports: everything their screens need. Supabase once
// config.js is filled in; sample data kept in this browser (demo mode) until
// then. Functions throw on failure; screens show friendlyAuthError(error).

import { getClient } from '../auth/client.js';
import { isConfigured } from '../config.js';
import { shrinkPhoto, blobToDataUrl } from '../market/photos.js';
import { upsertRating, HIDE_AFTER_REPORTS, newShareToken } from './rules.js';
import { checkContact, MAX_CIRCLE } from './safety.js';
import { MAX_CREW_REQUESTS, CREW_WAIT_DAYS, checkChatMessage, studioRound } from './rules.js';
import { SAMPLE_DESIGNS, SAMPLE_CREWS, SAMPLE_ROUTES } from './seed.js';

const DESIGN_BUCKET = 'design-images';
const DESIGN_COLUMNS = 'id, designer_id, designer_name, title, about, kind, image, status, review_note, reports, hidden, created_at, won_at';
const CREW_COLUMNS = 'id, owner_id, name, area, days, time, pace, meet_point, meet_lat, meet_lng, reports, hidden, created_at';
const ROUTE_COLUMNS = 'id, added_by, name, area, distance_km, tip, start_lat, start_lng, reports, hidden, created_at';

/** A crew as the viewer sees it: their status (none, pending, approved, declined), and if they started it. */
function withStatus(crew, members, mine, viewerId, waiting = 0) {
  const own = Boolean(viewerId) && crew.owner_id === viewerId;
  const status = own ? 'approved' : (mine?.status ?? 'none');
  return { ...crew, members, status, joined: status === 'approved', own, waiting: own ? waiting : 0, decided_at: mine?.decided_at ?? null };
}

/** Counts come from functions, so who voted or joined stays private. */
async function counts(client, fn, key) {
  const { data, error } = await client.rpc(fn);
  if (error) throw error;
  return new Map(data.map((row) => [row[key], Number(row.votes ?? row.members)]));
}

// ---------------------------------------------------------------- Supabase

const supabaseCommunity = {
  async listDesigns(viewerId) {
    const client = await getClient();
    const [{ data, error }, mine, votes] = await Promise.all([
      client.from('designs').select(DESIGN_COLUMNS).in('status', ['open', 'made']).eq('hidden', false).limit(200),
      viewerId ? client.from('design_votes').select('design_id').eq('user_id', viewerId) : { data: [] },
      counts(client, 'design_vote_counts', 'design_id'),
    ]);
    if (error) throw error;
    const voted = new Set((mine.data ?? []).map((v) => v.design_id));
    return data.map((d) => ({ ...d, votes: votes.get(d.id) ?? 0, voted: voted.has(d.id) }));
  },
  async myDesigns(userId) {
    const client = await getClient();
    const [{ data, error }, votes] = await Promise.all([client.from('designs').select(DESIGN_COLUMNS).eq('designer_id', userId).order('created_at', { ascending: false }), counts(client, 'design_vote_counts', 'design_id')]);
    if (error) throw error;
    return data.map((d) => ({ ...d, votes: votes.get(d.id) ?? 0 }));
  },
  async uploadDesignImage(userId, blob) {
    const client = await getClient();
    const path = `${userId}/${crypto.randomUUID()}.jpg`;
    const small = await shrinkPhoto(blob);
    const { error } = await client.storage.from(DESIGN_BUCKET).upload(path, small, { contentType: 'image/jpeg', cacheControl: '31536000' });
    if (error) throw error;
    return client.storage.from(DESIGN_BUCKET).getPublicUrl(path).data.publicUrl;
  },
  async submitDesign(userId, designerName, design) {
    const client = await getClient();
    const { error } = await client.from('designs').insert({ designer_id: userId, designer_name: designerName, ...design });
    if (error) throw error;
  },
  async vote(designId, userId, on) {
    const client = await getClient();
    const { error } = on
      ? await client.from('design_votes').insert({ design_id: designId, user_id: userId })
      : await client.from('design_votes').delete().eq('design_id', designId).eq('user_id', userId);
    if (error && error.code !== '23505') throw error;
  },
  async studioPrizeMin() {
    const client = await getClient();
    const { data, error } = await client.rpc('studio_prize_min');
    if (error) throw error;
    return Number(data ?? 25000);
  },
  async setStudioPrizeMin(cents) {
    const client = await getClient();
    const { error } = await client.rpc('set_studio_prize_min', { cents });
    if (error) throw error;
  },
  async setStudioPrize(month, cents) {
    const client = await getClient();
    const { error } = await client.rpc('set_studio_prize', { round_month: month, cents });
    if (error) throw error;
  },
  async studioWinners() {
    const client = await getClient();
    const { data, error } = await client.from('studio_rounds').select('month, design_id, title, designer_name, votes').not('design_id', 'is', null).order('month', { ascending: false }).limit(6);
    if (error) throw error;
    return data;
  },
  async adminStudioRounds() {
    const client = await getClient();
    const { data, error } = await client.rpc('admin_studio_rounds');
    if (error) throw error;
    return data ?? [];
  },
  async markStudioPrizePaid(month) {
    const client = await getClient();
    const { error } = await client.rpc('mark_studio_prize_paid', { round_month: month });
    if (error) throw error;
  },
  async designsToReview() {
    const client = await getClient();
    const [{ data, error }, votes] = await Promise.all([client.from('designs').select(DESIGN_COLUMNS).in('status', ['pending', 'open']).order('created_at', { ascending: true }), counts(client, 'design_vote_counts', 'design_id')]);
    if (error) throw error;
    return data.map((d) => ({ ...d, votes: votes.get(d.id) ?? 0 }));
  },
  async reviewDesign(designId, status, note) {
    const client = await getClient();
    const { error } = await client.rpc('review_design', { design_id: designId, new_status: status, note: note ?? '' });
    if (error) throw error;
  },

  async listCrews(viewerId) {
    const client = await getClient();
    const [{ data, error }, mine, members, waiting] = await Promise.all([
      client.from('crews').select(CREW_COLUMNS).eq('hidden', false).order('created_at', { ascending: false }).limit(200),
      viewerId ? client.from('crew_members').select('crew_id, status, decided_at').eq('user_id', viewerId) : { data: [] },
      counts(client, 'crew_member_counts', 'crew_id'),
      viewerId ? client.rpc('my_crew_requests') : { data: [] },
    ]);
    if (error) throw error;
    const status = new Map((mine.data ?? []).map((m) => [m.crew_id, m]));
    const wait = new Map((waiting.data ?? []).map((w) => [w.crew_id, Number(w.waiting)]));
    return data.map((c) => withStatus(c, members.get(c.id) ?? 0, status.get(c.id), viewerId, wait.get(c.id) ?? 0));
  },
  async createCrew(userId, crew) {
    const client = await getClient();
    const { data, error } = await client.from('crews').insert({ owner_id: userId, ...crew }).select('id').single();
    if (error) throw error;
    const { error: joinError } = await client.rpc('request_crew', { crew: data.id, note: '' });
    if (joinError) throw joinError;
  },
  async requestCrew(crewId, _userId, note = '') {
    const client = await getClient();
    const { data, error } = await client.rpc('request_crew', { crew: crewId, note });
    if (error) throw error;
    // Tell the crew's starter. Never blocks the request.
    if (data === 'pending') client.functions.invoke('notify', { body: { event: 'crew_request', crew_id: crewId } }).catch(() => {});
    return data;
  },
  async leaveCrew(crewId, userId) {
    const client = await getClient();
    const { error } = await client.from('crew_members').delete().eq('crew_id', crewId).eq('user_id', userId);
    if (error) throw error;
  },
  async crewPeople(crewId) {
    const client = await getClient();
    const { data, error } = await client.rpc('crew_people', { crew: crewId });
    if (error) throw error;
    return data.map((p) => ({ ...p, other_crews: Number(p.other_crews) }));
  },
  async decideCrew(crewId, runnerId, approve) {
    const client = await getClient();
    const { error } = await client.rpc('decide_crew_request', { crew: crewId, runner: runnerId, approve });
    if (error) throw error;
    if (approve) client.functions.invoke('notify', { body: { event: 'crew_approved', crew_id: crewId, runner_id: runnerId } }).catch(() => {});
  },


  async crewMessages(crewId) {
    const client = await getClient();
    const { data, error } = await client.from('crew_messages').select('id, crew_id, sender_id, sender_name, body, removed, created_at')
      .eq('crew_id', crewId).order('created_at', { ascending: false }).limit(100);
    if (error) throw error;
    return data.reverse();
  },
  async sendCrewMessage(crewId, body) {
    const check = checkChatMessage(body);
    if (!check.ok) throw { code: '22023', message: check.error };
    const client = await getClient();
    const { error } = await client.rpc('send_crew_message', { crew: crewId, body: check.body });
    if (error) throw error;
  },
  async crewUnread() {
    const client = await getClient();
    const { data, error } = await client.rpc('crew_unread_counts');
    if (error) throw error;
    return Object.fromEntries((data ?? []).map((r) => [r.crew_id, Number(r.unread)]));
  },
  async markCrewChatRead(crewId) {
    const client = await getClient();
    const { error } = await client.rpc('mark_crew_chat_read', { crew: crewId });
    if (error) throw error;
  },
  async removeCrewMessage(messageId) {
    const client = await getClient();
    const { error } = await client.rpc('remove_crew_message', { message: messageId });
    if (error) throw error;
  },

  async listRoutes(viewerId) {
    const client = await getClient();
    const [{ data, error }, safety, mine] = await Promise.all([
      client.from('routes').select(ROUTE_COLUMNS).eq('hidden', false).order('created_at', { ascending: false }).limit(200),
      client.rpc('route_safety'),
      viewerId ? client.from('route_ratings').select('route_id, safe').eq('user_id', viewerId) : { data: [] },
    ]);
    if (error) throw error;
    if (safety.error) throw safety.error;
    const totals = new Map(safety.data.map((r) => [r.route_id, r]));
    const answers = new Map((mine.data ?? []).map((r) => [r.route_id, r.safe]));
    // Rebuild anonymous answers from the totals, with the viewer's own answer marked.
    return data.map((route) => {
      const t = totals.get(route.id) ?? { safe_count: 0, total: 0 };
      let yes = Number(t.safe_count);
      let no = Number(t.total) - yes;
      const ratings = [];
      if (answers.has(route.id)) {
        const safe = answers.get(route.id);
        ratings.push({ user_id: viewerId, safe });
        if (safe) yes -= 1; else no -= 1;
      }
      for (let i = 0; i < yes; i += 1) ratings.push({ user_id: null, safe: true });
      for (let i = 0; i < no; i += 1) ratings.push({ user_id: null, safe: false });
      return { ...route, ratings };
    });
  },
  async addRoute(userId, route) {
    const client = await getClient();
    const { error } = await client.from('routes').insert({ added_by: userId, ...route });
    if (error) throw error;
  },
  async rateRoute(routeId, userId, safe) {
    const client = await getClient();
    const { error } = await client.from('route_ratings').upsert({ route_id: routeId, user_id: userId, safe }, { onConflict: 'route_id,user_id' });
    if (error) throw error;
  },

  async startShare(userId, runnerName) {
    const client = await getClient();
    const token = newShareToken();
    const { error } = await client.from('live_shares').insert({ token, user_id: userId, runner_name: runnerName });
    if (error) throw error;
    return token;
  },
  async myShare(userId) {
    const client = await getClient();
    const { data, error } = await client.from('live_shares').select('*').eq('user_id', userId).order('started_at', { ascending: false }).limit(1).maybeSingle();
    if (error) throw error;
    return data;
  },
  async sendLocation(token, { lat, lng, accuracy, sos }) {
    const client = await getClient();
    const { error } = await client.from('live_shares').update({ lat, lng, accuracy, sos, updated_at: new Date().toISOString() }).eq('token', token);
    if (error) throw error;
  },
  async setSos(token, sos) {
    const client = await getClient();
    const { error } = await client.from('live_shares').update({ sos, updated_at: new Date().toISOString() }).eq('token', token);
    if (error) throw error;
  },
  async endShare(token) {
    const client = await getClient();
    const { error } = await client.from('live_shares').delete().eq('token', token);
    if (error) throw error;
  },
  /** Anyone with the link can read it, through a function that needs the exact token. */
  async getShare(token) {
    const client = await getClient();
    const { data, error } = await client.rpc('get_live_share', { share_token: token });
    if (error) throw error;
    return Array.isArray(data) ? data[0] ?? null : data;
  },

  async createCircleInvite(userId) {
    const client = await getClient();
    const token = newShareToken();
    const { error } = await client.from('circle_invites').insert({ token, owner_id: userId });
    if (error) throw error;
    return token;
  },
  async circleInviteInfo(token) {
    const client = await getClient();
    const { data, error } = await client.rpc('circle_invite_info', { invite: token });
    if (error) throw error;
    return data;
  },
  async acceptCircleInvite(token) {
    const client = await getClient();
    const { data, error } = await client.rpc('accept_circle_invite', { invite: token });
    if (error) throw error;
    return data;
  },
  async myCircle() {
    const client = await getClient();
    const { data, error } = await client.rpc('my_circle');
    if (error) throw error;
    return data;
  },
  async leaveCircle(ownerId, memberId) {
    const client = await getClient();
    const { error } = await client.from('safety_circle').delete().eq('owner_id', ownerId).eq('member_id', memberId);
    if (error) throw error;
  },
  /** Alert my safety circle (app notifications). */
  async sendSosPush(token) {
    const client = await getClient();
    const { data, error } = await client.functions.invoke('push', { body: { action: 'sos', token } });
    if (error) throw error;
    return data;
  },

  async myContacts(userId) {
    const client = await getClient();
    const { data, error } = await client.from('emergency_contacts').select('id, name, phone').eq('user_id', userId).order('created_at');
    if (error) throw error;
    return data;
  },
  async addContact(userId, contact) {
    const client = await getClient();
    const { error } = await client.from('emergency_contacts').insert({ user_id: userId, ...contact });
    if (error) throw error;
  },
  async removeContact(id) {
    const client = await getClient();
    const { error } = await client.from('emergency_contacts').delete().eq('id', id);
    if (error) throw error;
  },
  async smsOn() {
    const client = await getClient();
    const { data } = await client.from('app_settings').select('sms_on').maybeSingle();
    return data?.sms_on === true;
  },
  /** Pluger texts the emergency contacts from the server (BulkSMS). */
  async sendSosTexts(token) {
    const client = await getClient();
    const { data, error } = await client.functions.invoke('sos-sms', { body: { token } });
    if (error) throw error;
    return data;
  },

  async report(kind, itemId, userId, reason) {
    const client = await getClient();
    const { error } = await client.from('reports').insert({ kind, item_id: itemId, user_id: userId, reason });
    if (error && error.code !== '23505') throw error;
  },
  async openReports() {
    const client = await getClient();
    const { data, error } = await client.rpc('open_reports');
    if (error) throw error;
    return data;
  },
  async resolveReport(kind, itemId, hide) {
    const client = await getClient();
    const { error } = await client.rpc('resolve_reports', { item_kind: kind, item: itemId, hide_it: hide });
    if (error) throw error;
  },
};

// ---------------------------------------------------------------- Demo

const KEY = 'hamba.community.v1';

function pickStore() {
  try {
    const s = globalThis.localStorage;
    s.setItem('hamba.test', '1');
    s.removeItem('hamba.test');
    return s;
  } catch {
    const data = new Map();
    return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) };
  }
}

/** @param {Storage} [store] where to keep the demo data (tests pass their own) */
export function createDemoCommunity(store = pickStore(), { clock = () => Date.now() } = {}) {
  const now = () => new Date().toISOString();
  function load() {
    try {
      const data = JSON.parse(store.getItem(KEY) ?? 'null');
      if (data?.designs) return data;
    } catch { /* start again */ }
    return {
      designs: structuredClone(SAMPLE_DESIGNS),
      votes: [],
      crews: structuredClone(SAMPLE_CREWS),
      members: [],
      routes: structuredClone(SAMPLE_ROUTES),
      shares: {},
      reports: [],
      contacts: [],
    };
  }
  function save(data) {
    try {
      store.setItem(KEY, JSON.stringify(data));
    } catch {
      throw { code: 'demo_full' };
    }
  }
  const withVotes = (data, d, viewerId) => ({
    ...d,
    votes: (d.base_votes ?? 0) + data.votes.filter((v) => v.design_id === d.id).length,
    voted: data.votes.some((v) => v.design_id === d.id && v.user_id === viewerId),
  });
  const withMembers = (data, c, viewerId) => withStatus(
    c,
    (c.base_members ?? 0) + data.members.filter((m) => m.crew_id === c.id && (m.status ?? 'approved') === 'approved').length,
    data.members.find((m) => m.crew_id === c.id && m.user_id === viewerId),
    viewerId,
    data.members.filter((m) => m.crew_id === c.id && m.status === 'pending').length,
  );
  const inCrew = (data, crewId, userId) => data.crews.some((c) => c.id === crewId && c.owner_id === userId)
    || data.members.some((m) => m.crew_id === crewId && m.user_id === userId && (m.status ?? 'approved') === 'approved');
  const ownCrew = (data, crewId, userId) => {
    const crew = data.crews.find((c) => c.id === crewId);
    if (!crew || crew.owner_id !== userId) throw { code: 42501 };
    return crew;
  };
  const reportsFor = (data, kind, id) => data.reports.filter((r) => r.kind === kind && r.item_id === id && !r.resolved);
  const listOf = (data, kind) => ({ design: data.designs, crew: data.crews, route: data.routes })[kind];

  return {
    async listDesigns(viewerId) {
      const data = load();
      return data.designs.filter((d) => ['open', 'made'].includes(d.status) && !d.hidden).map((d) => withVotes(data, d, viewerId));
    },
    async myDesigns(userId) {
      const data = load();
      return data.designs.filter((d) => d.designer_id === userId).map((d) => withVotes(data, d, userId)).reverse();
    },
    async uploadDesignImage(_userId, blob) {
      return blobToDataUrl(await shrinkPhoto(blob, 640, 0.72));
    },
    async submitDesign(userId, designerName, design) {
      const data = load();
      data.designs.push({ id: `d-${crypto.randomUUID()}`, designer_id: userId, designer_name: designerName, ...design, status: 'pending', review_note: '', reports: 0, hidden: false, base_votes: 0, created_at: now() });
      save(data);
    },
    async vote(designId, userId, on) {
      const data = load();
      const design = data.designs.find((d) => d.id === designId);
      if (!design || design.designer_id === userId || design.status !== 'open') throw { code: 42501 };
      if (!studioRound(clock()).open) throw { code: '22023', message: 'Voting opens in the last 3 days of the month.' };
      data.votes = data.votes.filter((v) => !(v.design_id === designId && v.user_id === userId));
      if (on) data.votes.push({ design_id: designId, user_id: userId });
      save(data);
    },
    async studioPrizeMin() { return load().prizeMin ?? 25000; },
    async setStudioPrizeMin(cents) {
      if (!Number.isInteger(cents) || cents < 0 || cents > 10000000) throw { code: '22023', message: 'Enter an amount from R0 to R100 000' };
      const data = load(); data.prizeMin = cents; save(data);
    },
    async setStudioPrize(month, cents) {
      if (!Number.isInteger(cents) || cents < 0 || cents > 10000000) throw { code: '22023', message: 'Enter an amount from R0 to R100 000' };
      const data = load();
      const r = (data.rounds ?? []).find((x) => x.month === month);
      if (!r || r.paid_at || !r.design_id) throw { code: '22023', message: 'That prize is already paid or has no winner' };
      r.prize_cents = cents; save(data);
    },
    async studioWinners() {
      return (load().rounds ?? []).filter((r) => r.design_id).sort((a, b) => b.month.localeCompare(a.month)).slice(0, 6);
    },
    async adminStudioRounds() {
      return [...(load().rounds ?? [])].sort((a, b) => b.month.localeCompare(a.month));
    },
    async markStudioPrizePaid(month) {
      const data = load();
      const r = (data.rounds ?? []).find((x) => x.month === month);
      if (r && !r.paid_at) r.paid_at = now();
      save(data);
    },
    async designsToReview() {
      const data = load();
      return data.designs.filter((d) => d.status === 'pending' || d.status === 'open').map((d) => withVotes(data, d, null));
    },
    async reviewDesign(designId, status, note) {
      if (status === 'rejected' && String(note ?? '').trim().length < 5) throw { code: '22023', message: 'Say what must be fixed (at least a few words).' };
      const data = load();
      const design = data.designs.find((d) => d.id === designId);
      if (status === 'made' && design.status !== 'made') design.won_at = now();
      design.status = status;
      design.review_note = status === 'rejected' ? String(note).trim() : '';
      save(data);
    },

    async listCrews(viewerId) {
      const data = load();
      return data.crews.filter((c) => !c.hidden).map((c) => withMembers(data, c, viewerId));
    },
    async createCrew(userId, crew) {
      const data = load();
      const id = `c-${crypto.randomUUID()}`;
      data.crews.unshift({ id, owner_id: userId, ...crew, reports: 0, hidden: false, base_members: 0, created_at: now() });
      data.members.push({ crew_id: id, user_id: userId, status: 'approved' });
      save(data);
    },
    async requestCrew(crewId, userId, note = '', name = 'A runner') {
      const data = load();
      const crew = data.crews.find((c) => c.id === crewId && !c.hidden);
      if (!crew) throw { code: '22023', message: 'This crew is no longer listed.' };
      const found = data.members.find((m) => m.crew_id === crewId && m.user_id === userId);
      if (crew.owner_id === userId) return 'approved';
      if (found && found.status !== 'declined') return found.status;
      if (found && Date.now() - Date.parse(found.decided_at) < CREW_WAIT_DAYS * 86400000) throw { code: '22023', message: 'The crew starter said no this time. You can ask again in a week.' };
      if (data.members.filter((m) => m.user_id === userId && m.status === 'pending').length >= MAX_CREW_REQUESTS) throw { code: '22023', message: 'You have 5 requests waiting. Wait for an answer before asking another crew.' };
      data.members = data.members.filter((m) => m !== found);
      data.members.push({ crew_id: crewId, user_id: userId, status: 'pending', note: String(note ?? '').trim().slice(0, 120), name, since: now() });
      save(data);
      return 'pending';
    },
    async leaveCrew(crewId, userId) {
      const data = load();
      data.members = data.members.filter((m) => !(m.crew_id === crewId && m.user_id === userId && m.status !== 'declined'));
      save(data);
    },
    async crewPeople(crewId, userId) {
      const data = load();
      ownCrew(data, crewId, userId);
      return data.members
        .filter((m) => m.crew_id === crewId && m.user_id !== userId && ['pending', 'approved'].includes(m.status ?? 'approved'))
        .map((m) => ({ user_id: m.user_id, name: m.name ?? 'A runner', note: m.note ?? '', status: m.status ?? 'approved', since: m.since ?? null,
          other_crews: data.members.filter((o) => o.user_id === m.user_id && o.crew_id !== crewId && (o.status ?? 'approved') === 'approved').length }))
        .sort((a, b) => (a.status === b.status ? 0 : a.status === 'pending' ? -1 : 1));
    },
    async decideCrew(crewId, runnerId, approve, userId) {
      const data = load();
      ownCrew(data, crewId, userId);
      const m = data.members.find((x) => x.crew_id === crewId && x.user_id === runnerId && (approve ? x.status === 'pending' : x.status !== 'declined'));
      if (!m) throw { code: '22023', message: 'This runner is no longer waiting.' };
      Object.assign(m, { status: approve ? 'approved' : 'declined', decided_at: now() });
      save(data);
    },

    async crewMessages(crewId, userId) {
      const data = load();
      if (!inCrew(data, crewId, userId)) throw { code: '42501', message: 'Only crew members can chat here' };
      return (data.messages ?? []).filter((m) => m.crew_id === crewId).slice(-100);
    },
    async sendCrewMessage(crewId, body, userId, name = 'A runner') {
      const data = load();
      if (!inCrew(data, crewId, userId)) throw { code: '42501', message: 'Only crew members can chat here' };
      const check = checkChatMessage(body);
      if (!check.ok) throw { code: '22023', message: check.error };
      data.messages = data.messages ?? [];
      if (data.messages.filter((m) => m.sender_id === userId && Date.now() - Date.parse(m.created_at) < 60000).length >= 10) throw { code: '22023', message: 'Slow down: 10 messages a minute at most.' };
      data.messages.push({ id: `m-${crypto.randomUUID()}`, crew_id: crewId, sender_id: userId, sender_name: name || 'A runner', body: check.body, removed: false, created_at: now() });
      save(data);
    },
    async crewUnread(userId) {
      const data = load();
      const counts = {};
      for (const crew of data.crews) {
        if (!inCrew(data, crew.id, userId)) continue;
        const since = data.reads?.[`${crew.id}:${userId}`] ?? '';
        const n = (data.messages ?? []).filter((m) => m.crew_id === crew.id && m.sender_id !== userId && !m.removed && m.created_at > since).length;
        if (n) counts[crew.id] = n;
      }
      return counts;
    },
    async markCrewChatRead(crewId, userId) {
      const data = load();
      if (!inCrew(data, crewId, userId)) throw { code: '42501', message: 'Only crew members can chat here' };
      data.reads = { ...(data.reads ?? {}), [`${crewId}:${userId}`]: now() };
      save(data);
    },
    async removeCrewMessage(messageId, userId) {
      const data = load();
      const m = (data.messages ?? []).find((x) => x.id === messageId);
      if (!m) throw { code: '22023', message: 'Message not found' };
      const crew = data.crews.find((c) => c.id === m.crew_id);
      if (m.sender_id !== userId && crew?.owner_id !== userId) throw { code: '42501', message: 'Only the sender or the crew starter can remove this' };
      Object.assign(m, { removed: true, body: '' });
      save(data);
    },

    async listRoutes() {
      return load().routes.filter((r) => !r.hidden);
    },
    async addRoute(userId, route) {
      const data = load();
      data.routes.unshift({ id: `r-${crypto.randomUUID()}`, added_by: userId, ...route, ratings: [], reports: 0, hidden: false, created_at: now() });
      save(data);
    },
    async rateRoute(routeId, userId, safe) {
      const data = load();
      const route = data.routes.find((r) => r.id === routeId);
      route.ratings = upsertRating(route.ratings, userId, safe);
      save(data);
    },

    async startShare(userId, runnerName) {
      const data = load();
      const token = newShareToken();
      for (const [t, s] of Object.entries(data.shares)) if (s.user_id === userId) delete data.shares[t];
      data.shares[token] = { token, user_id: userId, runner_name: runnerName, lat: null, lng: null, accuracy: null, sos: false, started_at: now(), updated_at: now() };
      save(data);
      return token;
    },
    async myShare(userId) {
      return Object.values(load().shares).find((s) => s.user_id === userId) ?? null;
    },
    async sendLocation(token, { lat, lng, accuracy, sos }) {
      const data = load();
      if (!data.shares[token]) throw { code: 42501 };
      Object.assign(data.shares[token], { lat, lng, accuracy, sos, updated_at: now() });
      save(data);
    },
    async setSos(token, sos) {
      const data = load();
      if (!data.shares[token]) throw { code: 42501 };
      Object.assign(data.shares[token], { sos, updated_at: now() });
      save(data);
    },
    async endShare(token) {
      const data = load();
      delete data.shares[token];
      save(data);
    },
    async getShare(token) {
      const share = load().shares[token];
      return share ? { runner_name: share.runner_name, lat: share.lat, lng: share.lng, accuracy: share.accuracy, sos: share.sos, started_at: share.started_at, updated_at: share.updated_at } : null;
    },

    async createCircleInvite(userId, ownerName = 'A Pluger member') {
      const data = load();
      const token = newShareToken();
      data.invites = { ...(data.invites ?? {}), [token]: { owner_id: userId, owner_name: ownerName, used_by: null, created_at: now() } };
      save(data);
      return token;
    },
    async circleInviteInfo(token, userId) {
      const data = load();
      const invite = data.invites?.[token];
      if (!invite) return { ok: false, reason: 'This invite link is not valid.' };
      if (invite.owner_id === userId) return { ok: false, reason: 'This is your own invite. Send it to someone you trust.' };
      if ((data.circle ?? []).some((c) => c.owner_id === invite.owner_id && c.member_id === userId)) return { ok: false, already: true, owner_name: invite.owner_name, reason: 'You are already in their safety circle.' };
      if (invite.used_by) return { ok: false, reason: 'This invite link was already used. Ask for a new one.' };
      return { ok: true, owner_name: invite.owner_name };
    },
    async acceptCircleInvite(token, userId, memberName = 'A Pluger member') {
      const data = load();
      const info = await this.circleInviteInfo(token, userId);
      if (!info.ok) throw { code: '22023', message: info.reason };
      const invite = data.invites[token];
      if ((data.circle ?? []).filter((c) => c.owner_id === invite.owner_id).length >= MAX_CIRCLE) throw { code: '22023', message: 'Their safety circle is full (5 people).' };
      data.circle = [...(data.circle ?? []), { owner_id: invite.owner_id, owner_name: invite.owner_name, member_id: userId, member_name: memberName }];
      invite.used_by = userId;
      save(data);
      return invite.owner_name;
    },
    async myCircle(userId) {
      const circle = load().circle ?? [];
      return {
        members: circle.filter((c) => c.owner_id === userId).map((c) => ({ id: c.member_id, name: c.member_name, phones: 0 })),
        circles: circle.filter((c) => c.member_id === userId).map((c) => ({ id: c.owner_id, name: c.owner_name })),
      };
    },
    async leaveCircle(ownerId, memberId) {
      const data = load();
      data.circle = (data.circle ?? []).filter((c) => !(c.owner_id === ownerId && c.member_id === memberId));
      save(data);
    },
    async sendSosPush() {
      return { sent: 0, people: 0, reason: 'demo' };
    },
    async myContacts(userId) {
      return (load().contacts ?? []).filter((c) => c.user_id === userId).map(({ id, name, phone }) => ({ id, name, phone }));
    },
    async addContact(userId, contact) {
      const data = load();
      data.contacts = data.contacts ?? [];
      const mine = data.contacts.filter((c) => c.user_id === userId);
      const check = checkContact(contact, mine);
      if (!check.ok) throw { code: '22023', message: Object.values(check.errors)[0] };
      data.contacts.push({ id: crypto.randomUUID(), user_id: userId, ...check.value });
      save(data);
    },
    async removeContact(id) {
      const data = load();
      data.contacts = (data.contacts ?? []).filter((c) => c.id !== id);
      save(data);
    },
    async smsOn() {
      return false;
    },
    async sendSosTexts() {
      return { sent: 0, reason: 'demo' };
    },
    async report(kind, itemId, userId, reason) {
      const data = load();
      if (data.reports.some((r) => r.kind === kind && r.item_id === itemId && r.user_id === userId && !r.resolved)) return;
      data.reports.push({ kind, item_id: itemId, user_id: userId, reason, created_at: now() });
      const item = listOf(data, kind).find((i) => i.id === itemId);
      if (item && reportsFor(data, kind, itemId).length >= HIDE_AFTER_REPORTS) item.hidden = true;
      save(data);
    },
    async openReports() {
      const data = load();
      const groups = new Map();
      for (const r of data.reports.filter((x) => !x.resolved)) {
        const key = `${r.kind}:${r.item_id}`;
        const item = listOf(data, r.kind).find((i) => i.id === r.item_id);
        if (!groups.has(key)) groups.set(key, { kind: r.kind, item_id: r.item_id, title: item?.title ?? item?.name ?? '(gone)', hidden: item?.hidden ?? false, reasons: [], count: 0 });
        const g = groups.get(key);
        g.count += 1;
        g.reasons.push(r.reason);
      }
      return [...groups.values()];
    },
    async resolveReport(kind, itemId, hide) {
      const data = load();
      for (const r of data.reports) if (r.kind === kind && r.item_id === itemId) r.resolved = true;
      const item = listOf(data, kind).find((i) => i.id === itemId);
      if (item) item.hidden = hide;
      save(data);
    },
  };
}

// ---------------------------------------------------------------- Public

let backend = null;
function use() {
  if (backend === null) backend = isConfigured() ? supabaseCommunity : createDemoCommunity();
  return backend;
}

export const listDesigns = (viewerId) => use().listDesigns(viewerId);
export const myDesigns = (userId) => use().myDesigns(userId);
export const uploadDesignImage = (userId, blob) => use().uploadDesignImage(userId, blob);
export const submitDesign = (userId, designerName, design) => use().submitDesign(userId, designerName, design);
export const vote = (designId, userId, on) => use().vote(designId, userId, on);
export const designsToReview = () => use().designsToReview();
export const reviewDesign = (designId, status, note) => use().reviewDesign(designId, status, note);
export const listCrews = (viewerId) => use().listCrews(viewerId);
export const createCrew = (userId, crew) => use().createCrew(userId, crew);
export const requestCrew = (crewId, userId, note, name) => use().requestCrew(crewId, userId, note, name);
export const leaveCrew = (crewId, userId) => use().leaveCrew(crewId, userId);
export const crewPeople = (crewId, userId) => use().crewPeople(crewId, userId);
export const decideCrew = (crewId, runnerId, approve, userId) => use().decideCrew(crewId, runnerId, approve, userId);
export const crewMessages = (crewId, userId) => use().crewMessages(crewId, userId);
export const sendCrewMessage = (crewId, body, userId, name) => use().sendCrewMessage(crewId, body, userId, name);
export const removeCrewMessage = (messageId, userId) => use().removeCrewMessage(messageId, userId);
export const crewUnread = (userId) => use().crewUnread(userId);
export const markCrewChatRead = (crewId, userId) => use().markCrewChatRead(crewId, userId);
export const listRoutes = (viewerId) => use().listRoutes(viewerId);
export const addRoute = (userId, route) => use().addRoute(userId, route);
export const rateRoute = (routeId, userId, safe) => use().rateRoute(routeId, userId, safe);
export const startShare = (userId, runnerName) => use().startShare(userId, runnerName);
export const myShare = (userId) => use().myShare(userId);
export const sendLocation = (token, position) => use().sendLocation(token, position);
export const setSos = (token, sos) => use().setSos(token, sos);
export const endShare = (token) => use().endShare(token);
export const getShare = (token) => use().getShare(token);
export const report = (kind, itemId, userId, reason) => use().report(kind, itemId, userId, reason);
export const openReports = () => use().openReports();
export const resolveReport = (kind, itemId, hide) => use().resolveReport(kind, itemId, hide);
export const createCircleInvite = (userId, ownerName) => use().createCircleInvite(userId, ownerName);
export const circleInviteInfo = (token, userId) => use().circleInviteInfo(token, userId);
export const acceptCircleInvite = (token, userId, memberName) => use().acceptCircleInvite(token, userId, memberName);
export const myCircle = (userId) => use().myCircle(userId);
export const leaveCircle = (ownerId, memberId) => use().leaveCircle(ownerId, memberId);
export const sendSosPush = (token) => use().sendSosPush(token);
export const myContacts = (userId) => use().myContacts(userId);
export const addContact = (userId, contact) => use().addContact(userId, contact);
export const removeContact = (id) => use().removeContact(id);
export const smsOn = () => use().smsOn();
export const sendSosTexts = (token) => use().sendSosTexts(token);
export const studioWinners = () => use().studioWinners();
export const adminStudioRounds = () => use().adminStudioRounds();
export const markStudioPrizePaid = (month) => use().markStudioPrizePaid(month);
export const studioPrizeMin = () => use().studioPrizeMin();
export const setStudioPrizeMin = (cents) => use().setStudioPrizeMin(cents);
export const setStudioPrize = (month, cents) => use().setStudioPrize(month, cents);
