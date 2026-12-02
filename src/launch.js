// The pilot launch checklist (Admin, Launch). Each check is worked out from
// the live database (launch_status in supabase/006_launch.sql) and the legal
// details in legal/content.js, so the list is always current.

export const CRON_JOBS = ['pluger-cancel-unpaid', 'pluger-auto-confirm', 'pluger-old-shares', 'pluger-old-views'];
export const PILOT_SHOPS = 3;

/**
 * @param {{ status: object, missing: string[], reviewed: boolean }} input
 * @returns {{ id: string, title: string, ok: boolean, done: string, todo: string }[]}
 */
export function launchChecks({ status = {}, missing = [], reviewed = false }) {
  const jobs = status.cron_jobs ?? [];
  const missingJobs = CRON_JOBS.filter((j) => !jobs.includes(j));
  const rlsOff = status.rls_off_tables ?? [];
  const payOn = Boolean(status.payfast_on || status.paystack_on);
  const demoShops = status.demo_shops ?? 0;
  const realShops = Math.max(0, (status.approved_shops ?? 0) - demoShops);
  return [
    { id: 'company', title: 'Company details on the legal pages', ok: missing.length === 0,
      done: 'Name, registration, address, contact details and Information Officer are filled in.',
      todo: `Replace the demo or missing details in src/legal/content.js (COMPANY): ${missing.join(', ')}.` },
    { id: 'lawyer', title: 'Legal pages checked by a lawyer', ok: reviewed,
      done: 'Terms, Seller terms, Returns and Privacy are final.',
      todo: 'Have a lawyer read the four pages, then set reviewed: true in src/legal/content.js. The pages say “Draft” until then.' },
    { id: 'rls', title: 'Every table locked down', ok: !status.error && rlsOff.length === 0,
      done: 'Row-level security is on for every table.',
      todo: rlsOff.length ? `Turn on row-level security for: ${rlsOff.join(', ')}.` : 'Could not read the database.' },
    { id: 'vault', title: 'Bank account key in Vault', ok: status.payout_key === true,
      done: 'Seller bank account numbers are encrypted.',
      todo: 'Run supabase/005_payments.sql again: it creates the key.' },
    { id: 'jobs', title: 'Daily jobs running', ok: missingJobs.length === 0,
      done: 'Unpaid orders are cancelled, old deliveries confirmed, and old run shares and product-view records deleted by themselves.',
      todo: `Schedule with pg_cron: ${missingJobs.join(', ')} (see the end of supabase/006_launch.sql and supabase/014_popular.sql).` },
    { id: 'pay', title: 'Real payments switched on', ok: payOn,
      done: `On: ${[status.payfast_on && 'PayFast', status.paystack_on && 'Paystack'].filter(Boolean).join(' and ')}.`,
      todo: 'The server functions are deployed: add the PayFast (or Paystack) keys under Edge Functions, Secrets, then switch them on (docs/demo-setup.md).' },
    { id: 'test', title: 'Test payments switched off', ok: status.test_payments === false,
      done: 'Nobody can place an order without paying.',
      todo: 'Last step before real buyers: press Go live above.' },
    { id: 'shops', title: `At least ${PILOT_SHOPS} real pilot shops approved`, ok: realShops >= PILOT_SHOPS,
      done: `${realShops} real shops are open.`,
      todo: `${realShops} real shops approved so far${demoShops ? ` (plus ${demoShops} demo)` : ''}. Invite trusted sellers (People tab) and check them on the Shops tab.` },
    { id: 'demo', title: 'Demo shops taken off', ok: !status.error && demoShops === 0,
      done: 'Only real sellers are on Pluger.',
      todo: `${demoShops} demo shop(s) are still open. Go live above hides them.` },
    { id: 'problems', title: 'No order problems waiting too long', ok: (status.overdue_problems ?? 0) === 0,
      done: 'Every reported problem was answered within 5 days.',
      todo: `${status.overdue_problems} problem(s) open for more than 5 days. Decide them on the Money tab.` },
  ];
}
