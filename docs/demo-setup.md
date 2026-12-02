# Demo setup: try the pilot before the real details exist

Everything here is for trying Pluger end to end. None of it takes or sends real money, and all of it is replaced before the public launch. Admin, Launch keeps showing "!" until the real details are in.

## 1. Company details (done)

`src/legal/content.js` has demo values, each ending in "(demo)":

| Field | Demo value |
|---|---|
| Company | Pluger (Pty) Ltd (demo) |
| Registration | 2026/000000/07 (demo) |
| Address | 1 Demo Street, Orlando West, Soweto, 1804 (demo) |
| Support email | support@pluger.example (demo) (the .example domain can never receive mail) |
| Support phone | 010 000 0000 (demo) |
| Information Officer | Pluger founder (demo) |

Before launch: replace each value with the real one and remove "(demo)".

## 2. Demo sellers (done on the live database)

`supabase/demo/demo-sellers.sql` adds 4 approved shops with 10 products: Kasi Kicks, Run Jozi, Glow Durban and Ilala Weave. Each shop's name ends in "(demo)" and its description starts with "Demo shop for trying Pluger, not a real seller". Their owners are placeholder accounts that can't log in, so nobody can ship these orders. Use them to try browsing, the bag, checkout, test payments, refunds and problem reports. Use your own shop to try the seller side.

Before launch: run `supabase/demo/remove-demo-sellers.sql` in the SQL Editor.

## 3. Payment keys: PayFast sandbox (you paste these)

PayFast publishes shared sandbox details that anyone may use for testing. They only work against sandbox.payfast.co.za, so no real money moves:

| Secret name | Value |
|---|---|
| PAYFAST_MERCHANT_ID | 10000100 |
| PAYFAST_MERCHANT_KEY | 46f0cd694581a |
| PAYFAST_PASSPHRASE | jt7NOE43FZPn |
| PAYFAST_SANDBOX | true |

Steps:
1. Deploy the Edge Functions once. On a computer with Node: `npx supabase login`, then in the project folder `npx supabase link --project-ref vwwelmakmloiylfevnlv` and `npx supabase functions deploy pay payfast-itn paystack-webhook send-payout notify sos-sms --no-verify-jwt` (the PayFast and Paystack callbacks don't send a login, and the functions check the caller themselves).
2. Supabase: Edge Functions, Secrets: add the 4 values above.
3. SQL Editor: `update public.app_settings set payfast_on = true;`
4. Pay for a demo product with PayFast. On the sandbox page, use the sandbox buyer wallet. The order should turn Paid within a minute (test case S3-05).

Paystack has no shared test keys: sign up free at paystack.com, then Settings, API Keys, copy the **test** secret key (starts with `sk_test_`) into `PAYSTACK_SECRET_KEY`, and run `update public.app_settings set paystack_on = true;`.

## 4. SMS and email: no shared test keys exist

- **BulkSMS:** there is no shared test account. Until you open one, SOS opens the runner's own Messages app with the text ready, which already works.
- **Resend (emails):** sign up free at resend.com (3 000 emails a month), copy the API key into `RESEND_API_KEY`, and set `FROM_EMAIL` to an address on a domain you verify there. Until then, order and crew emails are skipped quietly.

## Before the public launch

1. Real company details in `src/legal/content.js`, checked by a lawyer, then `reviewed: true`.
2. `supabase/demo/remove-demo-sellers.sql`.
3. Live PayFast details (your own merchant account), `PAYFAST_SANDBOX` = `false`, and live Paystack keys (`sk_live_`).
4. `update public.app_settings set test_payments = false;`
5. Admin, Launch: everything ticked.
