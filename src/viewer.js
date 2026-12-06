// Who is looking at the app: their profile and whether they are an admin.
// Fetched once per signed-in person and reused by every screen. It is also kept on the
// phone, so the next visit shows the person's name and menu at once (and refreshes them).

import { getProfile, isAdmin, isDemo } from './auth/api.js';
import { markDemoAdmin } from './market/orders-api.js';
import { myShop } from './market/api.js';
import { recall, remember, forget } from './quick.js';

let cached = { userId: null, viewer: null };

/**
 * Never throws: if something cannot be loaded, the person is treated as having
 * no profile and not being an admin, and browsing still works.
 * @returns {Promise<{ profile: object | null, admin: boolean }>}
 */
export async function loadViewer(session) {
  if (!session) return { profile: null, admin: false };
  const userId = session.user.id;
  if (cached.userId === userId && cached.viewer) return cached.viewer;
  // The first screen of a visit: use what was kept from last time at once, and refresh it behind.
  const kept = recall(viewerKey());
  if (kept && kept.userId === userId && kept.viewer?.profile) {
    cached = { userId, viewer: kept.viewer };
    fetchViewer(userId).catch(() => {});
    return kept.viewer;
  }
  return fetchViewer(userId);
}

const viewerKey = () => (isDemo() ? 'demo.viewer' : 'viewer');

async function fetchViewer(userId) {
  const [loaded, admin] = await Promise.all([getProfile(userId).catch(() => null), isAdmin().catch(() => false)]);
  // Sellers whose shop is a salon get the salon's menu (shell.js).
  const shop = loaded?.role === 'seller' ? await myShop(userId).catch(() => null) : null;
  const profile = loaded && shop ? { ...loaded, shop_kind: shop.kind ?? 'shop', shop_id: shop.id } : loaded;
  const viewer = { profile, admin };
  if (admin && isDemo()) markDemoAdmin(userId);
  if (profile !== null) {
    cached = { userId, viewer };
    remember(viewerKey(), { userId, viewer });
  }
  return viewer;
}

/** Forget the remembered viewer, after the profile changes or on log-out. */
export function forgetViewer() {
  forget(viewerKey());
  cached = { userId: null, viewer: null };
}
