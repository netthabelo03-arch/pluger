# Sprint 3 test cases: payments, wallets and payouts

Run in demo mode first, then on the live app after running `supabase/005_payments.sql`. While test payments are on (app_settings.test_payments), "Test payment" places and pays an order without real money. Use PayFast sandbox and Paystack test keys before any live keys. Record failures in `docs/defect-log.md`.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S3-01 | Checkout | Ways to pay | Bag, Checkout | Only the ways switched on show (PayFast, Paystack, Test payment). The Pay button shows the total. | |
| S3-02 | Checkout | Delivery details required | Tap Pay with an empty field | Each missing field shows its error; nothing is charged. | |
| S3-03 | Checkout | Prices checked on the server | Change a product's price in the browser's tools, then pay | The order uses the real price from the database. | |
| S3-04 | Checkout | Stock held | Pay for the last item from two phones at once | Only one order is placed; the other gets "Only 0 of … left". | |
| S3-05 | Test payment | Paid straight away | Choose Test payment, Pay | The order page opens: "Paid, to be sent" for each shop; the bag is empty. | |
| S3-06 | PayFast (sandbox) | Pay and come back | Choose PayFast, pay on the sandbox page | Back on the order page; it turns Paid within a minute (from the ITN). Cancelling on PayFast places no paid order. | |
| S3-07 | Paystack (test) | Pay and come back | Choose Paystack, pay with a test card | Back on the order page; it turns Paid within a minute (from the webhook). A forged webhook is refused. | |
| S3-08 | Unpaid orders | Stock returns | Start a PayFast payment and close the page | After 30 minutes the order is Cancelled and the stock is back. | |
| S3-09 | Orders tab | Buyer's orders | Tap Orders | Each order with its number (PL-…), date, total and status. | |
| S3-10 | Seller orders | Address and earnings | Seller: Sell, Orders to send | Each paid order shows the items, the delivery name, address and cell, and "you earn R…". | |
| S3-11 | Shipping | Tracked courier only | Tap Mark as sent without a courier or tracking number | Errors for both; then with Pargo + PG12345678 it becomes "On its way" and the buyer sees the tracking number. | |
| S3-12 | Delivery | Buyer confirms | Buyer: open the order, tap I got it | "Delivered"; the seller's Pending moves to their wallet. | |
| S3-13 | Delivery | Auto-confirm | A shipped order 14 days old | Counts as delivered by itself (daily job). | |
| S3-14 | Money split | To the cent | Buy items for R350 from one shop | Buyer pays R430; seller earns R381 (R350 − 14% + R80); Pluger keeps R49. | |
| S3-15 | Royalty | Studio designs | Buy a product linked to a made design | The designer's ledger gets 5% of the item price, taken from Pluger's 14%, not the seller's share. | |
| S3-16 | New seller | Money held | A new seller's first delivered order | Wallet shows it as Held, "Released after 2 successful orders"; Pay me is greyed out. | |
| S3-17 | New seller | Released after 2 | Second order delivered | The held amount moves to Available. | |
| S3-18 | New seller | R5 000 sales limit | Buy more than R5 000 in total from a new seller | "One of the shops in your bag has reached its limit for new sellers…" | |
| S3-19 | Bank account | Saved safely | Seller: Wallet, save a bank account | Only the last 4 digits ever show (e.g. Capitec •••• 7890). In Supabase the number is encrypted. | |
| S3-20 | Payout | Request | Tap Pay me with R100 or more available | "Asked for R…"; Available drops to R0; asking again says it is still being sent. | |
| S3-21 | Payout | Name check | Admin: Money | The payout shows whether the account holder matches the name on the ID; EFT is blocked if not. | |
| S3-22 | Payout | Manual EFT | Admin pays by EFT, taps I paid it by EFT | Seller's payout shows Paid. | |
| S3-23 | Payout | Paystack transfer | Admin taps Send with Paystack (with Paystack set up) | Transfer sent; the webhook marks it Paid or Failed; Failed returns the money to the wallet. | |
| S3-24 | Refund | Admin refunds | Admin: Money, Refund with no reason, then with a reason | Needs a reason; then the order shows Refunded, the seller's earnings are removed and the stock is back. | |
| S3-25 | Approval | Name on ID | Admin approves a shop | Approve stays greyed out until the full name on the ID is typed in. | |
| S3-26 | Emails | Order emails | Pay, ship and confirm an order (with Resend set up) | Buyer gets paid and shipped emails; seller gets new order, delivered and payout emails. | |
