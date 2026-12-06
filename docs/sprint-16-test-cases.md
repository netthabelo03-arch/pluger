# Sprint 16 test cases: my shoes and runner rewards

Merged to main on 6 Dec 2026. `supabase/054_runner_rewards.sql` is applied. Runner rewards stay offline until an admin presses “Put runner rewards online”. **Switched off on 6 Dec 2026**: My shoes and runner rewards wait for Run safe to become an app by itself, so none of the cases below can be run on the live site until `RUN_EXTRAS_OPEN` is set to true. While it is off: Run safe has no “My shoes” link, `#/run/shoes` and a shoe tag link go back to Run safe, Checkout offers no reward, and Admin › Launch has no Runner rewards section.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S16-01 | My shoes | Add a pair | Run safe › My shoes. Type “Blue Pegasus”, press Add this pair | The pair shows with 0 km, “600 km left of 600” and “Wearing these ✓” (the first pair is chosen for you) | |
| S16-02 | My shoes | Name is checked | Add a pair named “x”, then with “Replace after” 50 | “Give the pair a name…” and “Enter a whole number from 100 to 2000.” Nothing is added | |
| S16-03 | My shoes | Kilometres go on the pair | With a pair chosen, record a GPS run and finish it. Open My shoes | The run’s distance is added to that pair and the run count goes up by one | |
| S16-04 | My shoes | No pair chosen | Press “Wearing these ✓” to unchoose, record a run | The run is saved; no pair’s kilometres change | |
| S16-05 | My shoes | Two pairs | Add a second pair, press “Wear these for my next run” on it, record a run | Only the second pair’s kilometres go up | |
| S16-06 | My shoes | Worn out | Look at a pair with 520 km of 600, and one past 600 | Orange bar and “About 80 km left before a new pair.”; red bar and “Past 600 km: time for a new pair.” | |
| S16-07 | My shoes | Retire and bring back | Press “Retire this pair”, then “Bring back” | Retired pairs go to the bottom, greyed, and cannot be chosen; Bring back restores them. Their kilometres are kept | |
| S16-08 | My shoes | Private | Log in as another runner and open My shoes | Only that runner’s own pairs show | |
| S16-09 | Shoe tag | Write the tag (Android Chrome) | On an Android phone in Chrome press “Put this pair on a tag” and hold an NFC sticker to the phone | “Done. Stick the tag in the shoe…” | |
| S16-10 | Shoe tag | Other phones | On an iPhone or a computer press “Copy the link for a tag” | The pair’s link is copied, with a note that any NFC app can write it to a tag | |
| S16-11 | Shoe tag | Tap the shoe | Tap the phone on the tagged shoe (or open the pair’s link) while logged in | Pluger opens on the run screen with that pair chosen: “This run counts on the pair you chose in My shoes.” | |
| S16-12 | Shoe tag | Not logged in, or someone else’s tag | Open a pair’s link logged out; then logged in as another runner | Logged out: Log in, then the run screen. Another runner: My shoes opens and nothing is chosen | |
| S16-13 | Admin switch | Rewards are offline to start | As a runner open Run safe and Checkout | No runner reward card and no reward at checkout | |
| S16-14 | Admin switch | Put rewards online | Admin › Launch › Runner rewards, press “Put runner rewards online”, confirm | “Runner rewards are online”. Cancel changes nothing. A seller opening Launch gets “Admins only” | |
| S16-15 | Admin levels | Change the levels | Set level 1 to 10 km = 1%, Save levels | Saved; runners see the new levels. A percentage over 10, or a level that does not go up in both km and %, is refused with the reason | |
| S16-16 | Reward | Earned from last month | Run 54 km in November. On 1 December open Run safe | “Runner reward: 3% off. You ran 54 km in November: 3% off one product order this month.”, with this month’s progress to the next level | |
| S16-17 | Reward | Not enough kilometres | Run 12 km last month | “Run 20 km in a month and get 2% off one product order the month after.” No reward at checkout | |
| S16-18 | Reward | What counts | Save a run of 0.8 km; a run at 1:00 per km; a run with no GPS trail | None of them adds to the counted kilometres | |
| S16-19 | Reward | At most 42.2 km a day | Record 60 km in one day | 42.2 km counts for that day | |
| S16-20 | Checkout | Use the reward | With a 3% reward, check out an R899 product | A ticked box “Use my runner reward: 3% off (− R26.97)”, a green “Runner reward (3%)” line, Total R872.03 and the button “Pay R872.03” | |
| S16-21 | Checkout | Keep it for later | Untick the box | The reward line goes, the total and the button show the full price, and the reward is still there for another order | |
| S16-22 | Order | The order shows it | Pay, open the order | “Runner reward: 3% off, R26.97 taken off this order.” and the total paid is R872.03 | |
| S16-23 | Seller | The seller earns the same | As the seller open Orders to send and Wallet | Items R899.00, commission R125.86, seller earns R773.14: the same as without a reward | |
| S16-24 | Reward | Once a month | Check out again in the same month | No reward is offered. Run safe says “You used your 3% runner reward this month.” | |
| S16-25 | Reward | Unpaid order | Use the reward, then leave the payment page so the order is cancelled after 30 minutes | The reward is free to use again | |
| S16-26 | Reward | Never more than the commission | Set a level to 10% and use it | The amount off is 10% of the items but not more than Pluger’s 14% commission on that order | |
| S16-27 | Reward | Products only | Book a salon service with a reward available | No reward is offered on bookings | |
| S16-28 | Finance | Rewards are money used | Admin › Finance after a paid order with a reward | “Runner rewards · 1 order paid with a reward · R26.97” under Money used, and profit is lower by that amount. The spreadsheet has the same line | |
| S16-29 | Admin switch | Take offline | Take runner rewards offline | The card and the checkout box disappear. Paid orders keep their reward | |
