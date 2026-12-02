# Sprint 8 test cases: arranging delivery with the buyer

Run on the live app with two accounts: a buyer, and a seller with an approved shop. `supabase/012_delivery_messages.sql` is applied and the `notify` function is redeployed. Use test payments.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S8-01 | Messages | Buyer opens the chat | Buyer pays for an order, My orders, open the order, "Messages with <shop>" | The tip about agreeing courier, collection or delivery and paying only through Pluger; a box and Send. | |
| S8-02 | Messages | Buyer sends | Type "Can I collect in Pretoria?" and Send | The message shows on the right with the time. | |
| S8-03 | Messages | Seller gets it | Seller's phone (notifications on) | "New message on order PL-…"; tapping opens My shop, Orders. The message shows under the order. | |
| S8-04 | Messages | Seller answers | Seller replies "Yes, Saturday at 10" | The buyer sees it on the left, labelled with the shop name, and gets a notification. | |
| S8-05 | Messages | Bank details warning | Either side types "pay me by EFT to my bank account" | A warning: pay for items only through Pluger, never by EFT or bank details. The message can still be sent. | |
| S8-06 | Messages | Empty and too long | Send an empty box; paste over 1 000 characters | "Write a message first." / "Keep it under 1 000 characters." Nothing is sent. | |
| S8-07 | Messages | Not paid | Open an order still waiting for payment | No message box. | |
| S8-08 | Messages | Admin sees it | Buyer reports a problem; admin, Money, Problems to decide | The order's messages show, and admin can send one (labelled Pluger). | |
| S8-09 | Sending | New seller | Seller with fewer than 2 completed orders, Orders, mark as sent | "How did it go out?" offers courier only; courier and tracking number are needed. | |
| S8-10 | Sending | Courier | Choose a courier, tracking PG123456, Send | Buyer sees "Sent with <courier>, tracking PG123456" and gets "on its way". | |
| S8-11 | Sending | Established seller, collection | Seller with 2+ completed orders chooses "Buyer collected it" with a note | No tracking needed; buyer sees "Collected" and the note. | |
| S8-12 | Sending | Established seller, own delivery | Choose "I delivered it myself" | Buyer sees "Delivered by the seller" and the note. | |
| S8-13 | Privacy | Stranger | A third account opens the order link | Not shown; no messages visible. | |
| S8-14 | Privacy | Delete account | Buyer deletes their account | Their messages are blanked; the seller's side of the chat stays. | |
| S8-15 | Run safe | Route distance (D-003) | Run safe, Add a route, distance "0.7(km)", "0,7", "700 m" | Each is accepted as 0.7 km; the box shows "km". | |
| S8-16 | Updates | Open tab gets the new version | Leave Pluger open; after the next update is pushed, come back to the tab or tap another screen | "A newer version of Pluger is ready. Update now"; the next screen change loads the new version. Not during a live run share. | |
