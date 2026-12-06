# Sprint 22 test cases: products and salons apart

Branch `sprint-22-shop-salons`. Not merged. No database change.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S22-01 | Shop tab | Log in opens the products page | 1. Log in. | The first page shows the greeting, "Search products", categories and products. The Shop tab is marked. | Pass (demo copy) |
| S22-02 | Shop tab | No salons on the products page | 1. Scroll the whole Shop page. | No salon cards, salon adverts or booking reminders. | Pass (demo copy) |
| S22-03 | Bottom bar | The five tabs | 1. Look at the bottom bar. | Shop, Salons, Bag, Orders, Sell. | Pass (demo copy) |
| S22-04 | Salons tab | Only salons | 1. Press Salons. | The greeting, "Search salons or a style" and the salons to book. No products. The Salons tab is marked. | Pass (demo copy) |
| S22-05 | Salons tab | Search by style | 1. On Salons type "braids". | Only salons that do braids show, with the count. | Pass (demo copy) |
| S22-06 | Salons tab | Search with no match | 1. Type "zzzz". | "No salon matches" with a tip. | Pass (demo copy) |
| S22-07 | Salons tab | Your next booking | 1. Book a service. 2. Open Salons. | A gold card shows the day, time, service and salon. Pressing it opens the booking. | Pass (demo copy) |
| S22-08 | Salon page | The salon's page belongs to Salons | 1. Open a salon from the Salons tab. | The Salons tab stays marked. | Pass (demo copy) |
| S22-09 | Product search | Products only | 1. On Shop press the search box. 2. Type "braids". | Only products are listed, no salons. The Shop tab is marked. | Pass (demo copy) |
| S22-10 | Light and dark | The switch is at the top | 1. Press the round moon button at the top right. | The app turns dark and the button becomes a sun. | Pass (demo copy) |
| S22-11 | Signed out | Salons can be browsed without logging in | 1. Log out. 2. Open Salons. | The salons show, with Log in at the top right. | Pass (demo copy) |
| S22-12 | Pluger Run | The Run app is unchanged | 1. Open Pluger Run. | Tabs: Run, My runs, Shoes, SOS, Profile, Dark. | Pass (demo copy) |
| S22-13 | Specials | Specials split in two | 1. With weekly specials online, open Shop, then Salons. | Shop shows only shops' specials; Salons shows only salons' specials. | Not run (specials are off in the demo copy) |
