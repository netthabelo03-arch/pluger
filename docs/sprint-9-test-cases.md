# Sprint 9 test cases: tools for the pilot

Live app, an admin account, and one or two other accounts. `supabase/016_pilot_tools.sql` is applied.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S9-01 | Tab counts | Every tab shows a count | Admin, open each tab | Shops, Products, Designs, Reports, Money, People and Launch each show "(n)"; counts with items waiting are pink. | |
| S9-02 | Tab counts | Counts follow actions | Approve a product on Products | Products count goes down by 1. | |
| S9-03 | Disputes | Disputes under Reports | A buyer reports a problem on an order; admin opens Reports | "Order disputes (1)" with the order, reason, messages, Refund and Close buttons; Money no longer lists it. | |
| S9-04 | Go live | Locked until ready | Admin, Launch, Go live | "Finish these first" lists what is missing; Go live is greyed out. | |
| S9-05 | Go live | Needs real payments | With everything else done but PayFast off | Go live says to turn on PayFast or Paystack first. | |
| S9-06 | Go live | Switch on and back | With PayFast on, tick the box, Go live | Test payments off, the 4 demo shops disappear from Search, "Pluger is live since …". "Back to testing" brings them back. | |
| S9-07 | Invites | Make a link | People, type "Thandi, Kasi Kicks", Make invite link | A link, Copy link and Send on WhatsApp; People count goes up by 1. | |
| S9-08 | Invites | Seller uses it | Open the link signed out, sign up | Lands on "Welcome, Thandi, Kasi Kicks. Your invite is saved." | |
| S9-09 | Invites | Shop first | That seller opens a shop; admin opens Shops | Their shop is first under "Waiting for approval", tagged "Invited by you". | |
| S9-10 | Invites | Once only | Another account opens the same link | "This invite link was already used. Ask Pluger for a new one." | |
| S9-11 | Invites | Cancel | Make a link, then Cancel | It disappears; opening it says "not valid". | |
| S9-12 | Information | Download for a person | People, Information requests, type an account email | A file "pluger-information-…json" downloads with their account, orders and shop. | |
| S9-13 | Information | Unknown email | Type an email with no account | "No account uses that email address." | |
| S9-14 | Usage | Usage bars | Launch, Usage on the free plan | Database, Photos and Active people bars with sizes and percentages; link to Supabase usage. | |
| S9-15 | Collection | New seller | A seller with fewer than 2 delivered orders marks an order sent | "How did it go out?" offers courier and "The buyer collected it", not "I delivered it myself". | |
| S9-16 | Collection | Buyer confirms | Seller marks "The buyer collected it" with where and when | Buyer sees "Collected by the buyer: …" and the "I got it" button. | |
