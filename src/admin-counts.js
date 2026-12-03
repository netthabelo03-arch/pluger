// How many items wait inside each admin tab, for the counts on the tab buttons.

import { allShops, productsToReview } from './market/api.js';
import { designsToReview, openReports, adminStudioRounds } from './community/api.js';
import { adminProblems, adminPayouts } from './market/orders-api.js';
import { listTodos } from './admin-todos.js';
import { listInvites } from './admin-tools.js';
import { flaggedReviews, adminProductReviews, productReviewsToCheck } from './market/reviews.js';

/** The counts from the lists each tab shows. Pure, so it can be tested. */
export function countTabs({ shops = [], products = [], designs = [], problems = [], reports = [], payouts = [], todos = [], invites = [], flagged = [], productReviews = [], rounds = [] }, now = Date.now()) {
  return {
    shops: shops.filter((s) => s.status === 'pending').length,
    products: products.length,
    designs: designs.filter((d) => d.status === 'pending').length,
    reports: problems.filter((p) => p.status === 'open').length + reports.length + flagged.length + productReviewsToCheck(productReviews).length,
    money: payouts.filter((p) => ['requested', 'sending'].includes(p.status)).length + rounds.filter((r) => r.design_id && r.prize_cents > 0 && !r.paid_at).length,
    people: invites.filter((i) => !i.used_at && Date.parse(i.expires_at) >= now).length,
    launch: todos.filter((t) => !t.done).length,
  };
}

let cached = null;

/** Loads everything once (kept for 15 seconds while moving between tabs). */
export function adminTabCounts() {
  if (cached && Date.now() - cached.at < 15000) return cached.promise;
  const safe = (p) => p.catch(() => []);
  const promise = Promise.all([
    safe(allShops()), safe(productsToReview()), safe(designsToReview()), safe(adminProblems()),
    safe(openReports()), safe(adminPayouts()), safe(listTodos()), safe(listInvites()), safe(flaggedReviews()), safe(adminProductReviews()), safe(adminStudioRounds()),
  ]).then(([shops, products, designs, problems, reports, payouts, todos, invites, flagged, productReviews, rounds]) => countTabs({ shops, products, designs, problems, reports, payouts, todos, invites, flagged, productReviews, rounds }));
  cached = { at: Date.now(), promise };
  return promise;
}

/** After an admin acts (approve, decide, add a to-do), counts are read again. */
export function refreshTabCounts() {
  cached = null;
}
