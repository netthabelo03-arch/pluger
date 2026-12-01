# Sprint 5 test cases: ready for the pilot

Run in demo mode first, then on the live app (after `supabase/006_launch.sql`). Problem windows depend on dates: in demo mode, place and pay a test order, then use the browser's developer tools to move `paid_at`, `shipped_at` or `delivered_at` back in `hamba.orders.v1` to test the 5, 7 and 14 day limits. In demo mode, an email starting with `admin@` is an admin.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S5-01 | Legal pages | Four pages, linked to each other | Home, tap Terms; then tap Seller terms, Returns, Privacy in the chips | Each page opens with its chip highlighted, the "Draft" notice, the company details and the version date. | |
| S5-02 | Legal pages | Footer | Scroll to the bottom of Home | Terms · Returns · Privacy links. | |
| S5-03 | Sign up | Agreement recorded | Sign up a new account (live app), then Profile, Download my information | `terms_accepted` lists terms and privacy with today's version. | |
| S5-04 | Apply to sell | Seller terms required | Sell, fill in the shop and photos, leave "I agree to the Seller terms" unticked, tap Apply to sell | "Please agree to the Seller terms…"; nothing is sent. Tick it and apply: the shop opens; the download now lists "seller". | |
| S5-05 | Checkout | Terms before paying | Go to checkout | Under the payment buttons: "By paying you agree to the Terms and the Returns policy… 7 days…". | |
| S5-06 | Report a problem | Too early for "not arrived" | Pay a test order, open it at once | "If it hasn't been sent 5 days after you paid, you can report it here." No form. | |
| S5-07 | Report a problem | Shipped order | Seller marks it sent; buyer opens the order, taps Report a problem | Choices: damaged, wrong item, something missing, not what the listing showed. No "changed my mind" (not delivered yet). | |
| S5-08 | Report a problem | Validation | Tap Send report without choosing, then with 3 letters | "Choose what went wrong." then "Tell us a little more (at least 10 characters)." | |
| S5-09 | Report a problem | Sent | Choose "damaged", write a sentence, Send report | Yellow box "Problem reported: It arrived damaged or broken" with the text and "the seller's payment is on hold". Report a problem is gone (one at a time). | |
| S5-10 | Money held | Delivery doesn't release it | Buyer taps I got it; seller opens Wallet | The amount stays under Pending, not Available or Held. | |
| S5-11 | Seller | Answer | Seller opens Orders to send | "Problems to answer (1)" at the top with the report; type an answer, Send your answer. The buyer sees "Seller: …" on the order. | |
| S5-12 | Admin | Decide: close | Admin, Money: "Problems to decide (1)". Tap Close, pay the seller without a note, then with "Seller sent a replacement" | First: "Write your decision first". Then the card disappears; buyer sees "Closed" and "Pluger: Seller sent a replacement"; seller's money moves to Available (or Held for a new seller). | |
| S5-13 | Admin | Decide: refund | Report another problem; admin writes a note and taps Refund | Order part shows Refunded; problem shows Refunded; seller's wallet loses the amount; stock goes back. | |
| S5-14 | Buyer | Close own report | Report a problem, then tap "It's sorted, close this report" | Shows Withdrawn; money is released if the order was delivered. | |
| S5-15 | Changed my mind | 7-day window | Delivered order, 3 days ago: open it. Then make it 8 days ago | 3 days: "I changed my mind" is a choice with its hint. 8 days: not offered, other problems still are. 15 days: no form; message about the Consumer Protection Act. | |
| S5-16 | Auto-confirm | Not while a problem is open | Live: shipped order with an open problem, shipped more than 14 days ago; run `select public.auto_confirm_deliveries();` | It stays "On its way"; orders without a problem are confirmed. | |
| S5-17 | Download my information | File | Profile, Download my information | A file `pluger-my-information-<date>.json` downloads with account, profile, orders, shop, designs, votes and more. "Downloaded." shows. | |
| S5-18 | Delete my account | Guarded | Profile, open Delete my account | Button greyed out until you type DELETE. | |
| S5-19 | Delete my account | Blocked while orders are open | Live: with an order paid but not delivered, try to delete | "You have orders on their way…". Nothing is deleted. | |
| S5-20 | Delete my account | Blocked with money in the wallet | Seller with Available money tries to delete | "Your wallet still has R… in it. Ask for a payout first…". | |
| S5-21 | Delete my account | Done | Account with no open orders: type DELETE, tap Delete my account | Back on Home, logged out. Logging in again fails. The same email can sign up again as a new account. Old orders (admin view) show no name or address. | |
| S5-22 | Admin | Launch checklist | Admin, Launch | "Ready for the pilot: N of 9" with ticks and "!" marks; each "!" says exactly what to do. | |
| S5-23 | Admin | Launch is admins only | As a normal account, open `#/admin/launch` | "Admins only". | |
| S5-24 | Rate limits | Too many in a day | Live: submit a 6th Studio design in one day | "That's a lot in a short time. Please try again later." | |
| S5-25 | Security policy | Nothing blocked | Open the live app with the browser console open; use Home, Search, a product, Run safe buddy map, checkout | No "Content Security Policy" errors in the console. | |
| S5-26 | Security policy | Outside scripts blocked | In the console run `document.head.append(Object.assign(document.createElement('script'), { src: 'https://example.com/x.js' }))` | Refused: "violates the following Content Security Policy directive". | |
| S5-27 | Phone and laptop | Layout | Open Orders, a problem, Admin Launch and Profile on a phone and on a laptop | Everything fits; cards are at most 600 px wide on a laptop. | |
