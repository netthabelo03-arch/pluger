# Sprint 10 test cases: trust for buyers

Live app, a buyer account and a seller with an approved shop. `supabase/018_shop_trust.sql` is applied. Use test payments.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S10-01 | Shop page | Open from a product | Open any product, tap the shop box | The shop page: name, rating (or "No reviews yet"), "Sends from …", "On Pluger since … · n orders delivered", about, products, reviews. | |
| S10-02 | Shop page | Products | On the shop page | Only that shop's live products, most bought first. | |
| S10-03 | Shop page | Seller's link | Seller, Sell tab | "See your shop page and reviews" opens their page with "Edit your shop". | |
| S10-04 | Shop page | Closed shop | Open the address of a suspended or waiting shop while logged out | "This shop is not open". | |
| S10-05 | Reviews | Not before delivery | Buyer opens an order that is on its way | No "Rate" box. | |
| S10-06 | Reviews | Leave a review | Tap "I got it", then 4 stars and "Lovely tee", Send review | "Your review: ★★★★☆ (tap to change)". The shop page shows it as "Verified buyer", without the buyer's name. | |
| S10-07 | Reviews | Change within 7 days | Open the review, choose 5 stars, Update review | The shop page shows 5 stars; the rating updates. | |
| S10-08 | Reviews | Seller answers once | Seller, Orders to send, open the delivered order, answer "Thank you!" | The answer shows under the review on the shop page; no second answer box. | |
| S10-09 | Reviews | Product page rating | Open one of that shop's products | The shop box shows e.g. "5.0 ★ (1 review)". | |
| S10-10 | Reviews | Seller flags | Seller, "Unfair or abusive?", give a reason, Flag to Pluger | "You flagged this review. Pluger will look at it." Admin Reports count goes up by 1. | |
| S10-11 | Reviews | Admin decides | Admin, Reports, "Reviews flagged by sellers", Hide review | It disappears from the shop page and the rating; the buyer sees "Pluger hid this review". | |
| S10-12 | Reviews | Delete account | The buyer deletes their account | Their review keeps its stars but the comment is gone. | |
| S10-13 | Payouts | Buyer confirmed | Buyer taps "I got it" on an established seller's order | The money is under Available straight away. | |
| S10-14 | Payouts | 3-day rule | An order counts as delivered by itself after 3 days | Wallet shows it under "Soon: From <date>", 7 days after; Pay me does not include it until then. | |
