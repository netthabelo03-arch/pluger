# Sprint 11 test cases: bringing buyers back

Live app, a buyer, a seller with an approved shop, and an admin. `supabase/019_saved_follow.sql` is applied and `notify` is redeployed. Notifications on (Profile).

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S11-01 | Saved | Logged out | Open a product logged out, tap "♡ Save" | Goes to Log in; after logging in, back on the product. | |
| S11-02 | Saved | Save | Tap "♡ Save" | It turns into "♥ Saved". | |
| S11-03 | Saved | Saved screen | Account menu, Saved | The product is under "Saved items (1)". | |
| S11-04 | Saved | Unsave | On the product, tap "♥ Saved" | Back to "♡ Save"; gone from Saved. | |
| S11-05 | Saved | Sold out or removed | Save a product, then the seller hides it | Saved shows "Remove 1 no longer for sale". | |
| S11-06 | Follow | Follow | Open a shop page, tap Follow | "Following" and the follower count goes up by 1; the shop shows under Saved, "Shops you follow". | |
| S11-07 | Follow | Own shop | The seller opens their own shop page | No Follow button; the follower count shows. | |
| S11-08 | Follow | New product alert | The buyer follows a shop; the seller adds a product; admin approves it | The buyer's phone: "New from <shop>", tapping opens the product. Approving it again later sends nothing. | |
| S11-09 | Reviews | Seller told | The buyer reviews a delivered order | The seller's phone: "New review for <shop>: ★★★★☆". | |
| S11-10 | Reviews | Buyer told | The seller answers the review | The buyer's phone: "<shop> answered your review". | |
| S11-11 | Privacy | Delete account | The buyer deletes their account | Their saved items and follows are gone; follower counts go down. | |
