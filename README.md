# Pluger

Shop South African brands and makers, vote on new designs in Studio, and run safe with your crew. Black, white and gold, phone first, low-data friendly.

Phone-first web app: plain HTML, CSS and JavaScript (no build step), Supabase for accounts and data (free plan to start), GitHub Pages for hosting. Built sprint by sprint, like Street Property.

## New shop page (2 Dec)

- **Storefront layout** (chosen from three designs): a cover (always a moving strip of product pictures, each followed by a short advert line in its own font and colour (beauty lines for beauty products, manly lines for men’s products and grooming, everyday lines like "Ready for every event" for the rest), on a dark background with a soft gold glow; still for people who turn off motion), a logo circle (their logo, or their initials), "Checked by Pluger" on approved shops, Follow and Share, then tabs: **Products** (the shop's own types as chips, sort, hearts, "Best seller" tag), **Reviews** (score and a 5-to-1 star breakdown) and **About** (a trust strip and the best review under "What buyers say").
- **Logo (3 Dec: no cover photo):** sellers add a logo in Sell, Shop details, "How your shop page looks". Sellers cannot set a cover photo: every shop page starts with its products moving across the top (`supabase/027_no_cover_photo.sql` cleared old covers and blocks new ones). They must be uploaded to the shop's own photo folder; admins can remove them (Admin, Shops). Database: `supabase/020_shop_look.sql`.
- **Feature picture or video:** in Sell, Shop details, "How your shop page looks", a seller adds one photo or one video (MP4, WebM or MOV, up to 1 minute and 25 MB). It shows next to the shop name on a laptop and under the about text on a phone; videos play on mute, loop, and have controls (and do not autoplay for people who turn off motion). Videos go in the public `shop-videos` bucket, in the shop's own folder; admins can remove it with the logo and cover. Database: `supabase/025_shop_feature.sql`.
- **Edit before upload, like the iPhone (3 Dec):** photos (product photos, the logo and the feature picture) open an editor with **Crop** (drag, pinch or slide to zoom, Rotate, show whole or fill), **Filters** (Original, Vivid, Warm, Cool, Dramatic, Mono, with small previews) and **Adjust** (Light, Contrast, Colour). The feature picture is cropped wide (16:9), products and the logo square. Videos open a trimmer: a strip of frames with gold start and end handles, Play to check, at most 60 seconds kept; longer videos can be uploaded if trimmed. The whole file uploads and the shop page plays only the kept part on a loop (`feature_start`, `feature_end`; `supabase/028_feature_trim.sql`). Browsers that cannot filter pictures (older iPhones) show Crop only.
- **Who wrote each review:** buyers must type their name in the review form; the review shows it as first name and last initial ("Thabo M.") and it fills their profile name if that was empty. "A Pluger buyer" shows only on older reviews without a name or after an account is deleted. All reviews also show under the products, below the stats card. Database: `supabase/021_reviewer_name.sql` and `supabase/022_review_name.sql`.
- **Shop reviews and product reviews:** on a delivered order the buyer first chooses what they are reviewing: "The shop" or one of the products they bought in that order. Product reviews show right under the product picture (score, the first 3 reviews with the buyer's name, "Show all"), and the score also under the price; admins check 1 and 2 star product reviews in Admin, Reports ("Product reviews to check", counted on the tab; Keep it or Hide review) and can hide or show any recent one; shop reviews show on the shop page. Same rules for both: delivered only, within 60 days, changeable for 7 days, name required. Database: `supabase/023_product_reviews.sql`, `supabase/024_admin_product_reviews.sql`, `supabase/025_shop_feature.sql`, `supabase/026_crew_chat.sql`, `supabase/027_no_cover_photo.sql`, `supabase/028_feature_trim.sql`, `supabase/029_crew_chat_unread.sql`, `supabase/030_my_activity.sql`, `supabase/031_gps_runs_only.sql`, `supabase/032_run_feel.sql`, `supabase/033_studio_monthly_vote.sql`, `supabase/034_design_won_at.sql`, `supabase/035_sizes_options_prize_min.sql`, `supabase/036_photo_sides.sql`, `supabase/037_size_stock.sql`, `supabase/038_salons.sql`, `supabase/039_salon_signup.sql`, `supabase/040_salon_space_video.sql`, `supabase/041_salon_services_details.sql`, `supabase/042_cell_number.sql`, `supabase/043_finance.sql`, `supabase/044_settings_where.sql`, `supabase/045_shop_boost.sql`, `supabase/046_choose_plan.sql`, `supabase/047_boost_prices.sql`, `supabase/048_month_end.sql`, `supabase/049_salon_pin.sql`, `supabase/050_four_no_shows.sql` and `supabase/051_block_days.sql`.

## Sprint 11: bringing buyers back (2 Dec)

- **Saved items:** "♡ Save" on every product (logged-out people are asked to log in first). The **Saved** screen (account menu) lists saved items and the shops you follow; items no longer for sale can be cleared in one tap. Up to 300.
- **Follow a shop:** a Follow button and follower count on shop pages. When an admin approves a shop's new product, its followers get a notification (once per product).
- **Review notifications:** the seller is told about a new review, and the buyer when the seller answers.
- Database: `supabase/019_saved_follow.sql`; the `notify` function is updated (new events: review, review_reply, new_product).

## Sprint 10: trust for buyers (2 Dec)

- **Shop pages** (`#/shop/<id>`): name, rating, where it sends from, how long it has been on Pluger, orders delivered, its products (most popular first) and its reviews. The shop box on every product links there, with the rating; sellers find "See your shop page and reviews" under Sell.
- **Reviews:** once an order is delivered, the buyer rates the shop 1 to 5 stars with an optional comment (one per order, can be changed for 7 days, written within 60 days). Reviews show "Verified buyer", never a name. The seller answers once from Orders to send and can flag an unfair review; admins hide or keep flagged reviews under Reports. Deleting an account blanks its comments.
- **Payout window:** money from orders that counted as delivered by the 3-day rule can be paid out 7 days later (shown as "Soon" in the wallet), so a late "It never arrived" report can still hold it.
- Database: `supabase/018_shop_trust.sql`.

## Delivered after 3 days (2 Dec)

- If the buyer doesn't tap **I got it**, the order counts as delivered **3 days** after the seller marks it sent (was 14), unless a problem is open. The job runs every hour.
- A slow parcel can still be reported: on orders confirmed this way, the buyer can choose "It never arrived" for 14 days, which holds the seller's money again until an admin decides. Database: `supabase/017_three_day_confirm.sql`.

## Sprint 9: tools for the pilot (2 Dec)

- **Admin tabs show counts:** Shops, Products, Designs, Reports, Money, People and Launch each show how many items wait inside, like "Reports (2)".
- **Disputes under Reports:** buyers' order problems moved from Money to Reports ("Order disputes"), above reported designs, crews and routes.
- **Go live (Launch tab):** one switch hides the demo shops and turns off test payments. It stays locked until the needed checklist items pass and real payments (PayFast or Paystack) are on; you can switch back while testing.
- **Seller invites (People tab):** make a personal link for a trusted seller and send it on WhatsApp. They sign up or log in with it; their shop shows "Invited by you" and comes first under Shops. Each link works once, for 30 days.
- **Information requests (People tab):** when someone emails for a copy of their information, download it by their account email. Each download is logged.
- **Usage (Launch tab):** database, photo storage and active people against the free plan, with a link to Supabase for data sent out.
- **Collection for new sellers:** new sellers can mark "The buyer collected it"; delivering it themselves still needs 2 successful orders. The buyer confirms with "I got it".
- Database: `supabase/016_pilot_tools.sql` (after this, `supabase/demo/demo-sellers.sql` marks its shops as demo).

## Most popular first (2 Dec)

- **Home** shows "Popular now": most bought first, then most viewed, then newest. **Search** opens on "Most popular" (Newest and price sorts are still there). **My shop** lists your products the same way and shows "3 sold · 120 views" on each.
- **Sold** counts items in paid orders and goes down again on a refund. **Views** count each person once a day; the shop's owner opening their own product does not count. Nobody can change either number by hand. Database: `supabase/014_popular.sql`.

## Sizes, options and other changes (3 Dec, evening)

- **Sizes:** clothing and shoes must list the sizes the seller has (clothing XS to 5XL and One size; shoes UK 3 to 13). **Beauty** products can offer one kind of choice: Shade, Size (with 30 ml to 500 ml shortcuts), Scent or Type. Buyers pick one before Add to bag ("Choose a size first."); each size is its own line in the bag (sizes share the stock); the order line keeps "Size: M" so the seller sees what to send. The database refuses orders without a size or with a size the seller does not have. Database: `supabase/035_sizes_options_prize_min.sql`.
- **Salons:** "Is your shop a salon?" is asked when applying to sell (`supabase/039_salon_signup.sql`). Instead of the products photo, a salon proves its work space and tools with a photo or a short video (up to 25 MB, private to admins, `supabase/040_salon_space_video.sql`). A salon can set up services and preview its page while waiting; an admin chooses its plan (and so its fee) in Admin, Money, Salon plans, marks it paid when it pays, and only then can approve it. Salons have services with time and price, stylists and opening hours. Clients book a time for free (#/book/<shop>/<service>), pay the salon on the day, see My bookings and a reminder the day before, and can cancel online until 24 hours before; two no-shows at a salon block booking there for 30 days. The salon sees its bookings by day, marks Arrived or Didn't come, and blocks times. Salons pay a monthly advert plan (Basic, Featured, Premium) with prices set by admins in Admin, Money; Featured and Premium have limited spots per city, and salons paying keep their price for 30 days after a change. For now an admin marks a plan paid (EFT), or the salon uses Pay (test) while test payments are on. Premium salons take turns in the Home banner and post one offer a week. Pluger takes no cut on services; products keep the 14% (`supabase/038_salons.sql`, `docs/salon-test-cases.md`).
- **Salon map pin (`supabase/049_salon_pin.sql`):** Salon details require the salon's spot on a street map ("Use where I am now", or tap the map; no map library, OpenStreetMap tiles as for runs). It is stored with the street address, readable only by the owner, admins and booked clients, and the booking page's Directions button goes to it.
- **Month end (`supabase/048_month_end.sql`):** an advert plan or boost runs to the last day of the calendar month it is paid in (South African time); paying again covers the next month, so everyone renews at month end.
- **Choosing a plan (`supabase/046_choose_plan.sql`):** salon owners choose their own advert plan, and shop owners their own boost, on #/sell/plan; the choice waits for payment, which an admin marks paid (the admin can still set a plan too).
- **Shop boost (`supabase/045_shop_boost.sql`):** a shop that sells products is listed free and can pay for a boost, Featured or Premium, at its own boost prices (`supabase/047_boost_prices.sql`; set in Admin, Money, apart from the salon plan prices). The admin sets it and marks it paid in Admin, Money (as for salons); boosted shops show in "Featured shops" on Home, Premium ones also take turns in the Home banner and can post a weekly offer; the seller follows it in Sell, Boost your shop. `supabase/044_settings_where.sql` fixes saving settings (plan prices, Studio prize minimum, fee rates, Go live): Supabase refuses an UPDATE without WHERE through the API.
- **Admin finance (`supabase/043_finance.sql`, #/admin/finance):** money received (commission on delivered orders, salon advert fees), money used (payment fees worked out from rates the admin types in, Studio prizes, running costs the admin adds) and profit, by month, last month, year or all time, with a 6-month chart, an Excel download (Summary, Entries and Months sheets, written by `src/market/xlsx.js`) and the sellers' money shown apart (paid, refunded, commission, sellers' share, paid out, still held). The sums are in `src/market/finance.js`; test payments are left out unless ticked.
- **Cell number (`supabase/042_cell_number.sql`):** sign-up asks for a South African cell number and a security question. A number can be on one profile only (unique key on `profiles.phone`), and only its owner can read it. The app can no longer update the number directly: Profile, Change cell number asks the security answer (5 wrong tries lock it for 30 minutes), then Supabase Auth emails a 6-digit code to the registered address, and `finish_cell_change()` accepts the change only from a session made with that code within 15 minutes. The answer is stored as a hash. Needs the Magic Link email template in Supabase (Authentication, Emails) to show `{{ .Token }}`, and working email sending.
- **Salon services and details (`supabase/041_salon_services_details.sql`):** salons add things on one screen, "Add a product or service" (#/sell/service/new, with a Service / Product switch). A service has what's included, up to 3 photos of real work, a price type (Fixed, From, Free consultation), clean-up time after, options (Short / Medium / Long with their own time and price), add-ons, which stylists do it and an online-booking switch. Salon details (#/sell/details) hold the area, a street address only booked clients see, whether clients come to the salon and/or ask for private sessions (where, areas, extra fee, notice; the salon accepts or declines each request), how clients pay and good-to-know tags. Services are never delivered (clients go to the salon, or ask for a private session); products a salon sells are delivered like any shop's. A salon owner's menu (left on laptops, cards on Sell on phones) shows only salon pages.
- **Added to bag pop-up:** after Add to bag, a pop-up says "Added to your bag" with the product, size, how many and the bag total, plus View bag; the size choice and quantity reset so the button is ready for the next one.
- **Stock per size:** after choosing sizes (or beauty shades, scents and types) the seller enters how many they have of each one (0 for none); the product's stock is the total and the single "How many you have" box hides. Buyers see sizes that ran out crossed out and cannot pick them, cannot add more of a size than the seller has, and see "(only 2 left)" when few are left. The order takes from that size, and a cancelled unpaid order or a refund puts it back in the same size (`supabase/037_size_stock.sql`). Products from before this share one count until the seller edits them: the form then puts the old count on the first size to split up.
- **Photos of four sides:** the product form has four photo slots, Front (required), Back, Left side and Right side (optional), each cropped on its own; `photo_sides` keeps which side each photo is (`supabase/036_photo_sides.sql`). Buyers swipe between the photos (or use the arrows on a computer, the dots, or the arrow keys) and see "Back · 2 of 3".
- **Studio prize:** at least R250 for now (Admin, Money: "Minimum prize", and "Change prize" on any unpaid prize). Designers see "at least R250".
- **Shop page:** reviews no longer show under the products (they stay in the Reviews tab).
- **Run safe:** "Share my run" is now "Share my location". An SOS button sits beside Start a run (tap twice: it starts sharing if needed and turns SOS on); the SOS on the sharing screen stays. On a desktop, Start a run is hidden; only My past runs shows.

## Studio: one vote a month (3 Dec)

- **Submit any time;** Pluger checks each design within a day, then it waits for the vote.
- **Vote:** open only for the last 3 days of each month (72 hours, South African time: e.g. 29 Dec 00:00 to 1 Jan 00:00). A small countdown shows "Voting closes in 1d 13h 59m 57s", or "Next vote opens in …" between votes. Vote buttons say "Soon" until it opens; vote counts show only while voting is open. One vote per design, never your own.
- **Winner:** at 00:05 on the 1st (job `pluger-studio-round`) the design with the most votes wins (tie: submitted first), shows as "Last winner" on Studio, and votes reset. Other designs stay in for next month.
- **Prize:** the winning designer earns 1.5% of Pluger's commission on orders delivered that month. Only designers see this (on Submit and their own designs); voters do not. Admin, Money shows "Studio prizes to pay" (counted on the tab) with Mark as paid. The old 5% of every sale has stopped (order lines no longer carry a design).
- Database: `supabase/033_studio_monthly_vote.sql`. Terms updated.

## My activity (3 Dec)

Like the Nike Run Club app, on Run safe ("My activity" at the top):

- **Record a run:** Start, Pause/Resume, Finish. Big distance in gold, average pace and time update every second. GPS readings that are blurry (over 35 m), impossible jumps (faster than 10 m/s) and standing-still wobbles are skipped; no distance counts while paused. The screen stays awake, and a run in progress survives a reload or locked phone (kept on the phone until saved). If saving fails offline, the run stays on the phone; press Finish again.
- **My activity:** this week (km, runs, average pace, time), kilometres per week for the last 8 weeks (this week in gold), personal bests (longest run, fastest pace over 1 km or more, best week, all-time total), and every past run grouped by month, each with km, pace and time.
- **One run:** "Name your run" (a Nike-style name like "Thursday Morning Run" until changed), "How did it feel?" (Energetic, Strong, Good, Okay, Tired, Sore; shown as "Felt energetic" on the run and in the list; `supabase/032_run_feel.sql`), date, big distance, pace, time, the route drawn on black (start in green), kilometre splits with the fastest in gold, a note, and Delete (tap twice).
- **Map and score card (3 Dec):** each run's page shows the route over an OpenStreetMap street map (greyed, darker in Dark; credit shown) and a **Score card**: one picture (1080 × 1350, for Instagram, WhatsApp status, Facebook, X) with the map and gold route, distance, average pace, time and best km. **Share score card** opens the phone's share sheet with the picture; **Save picture** downloads it; "Send the numbers on WhatsApp" sends the text. "Hide the first and last 200 m" is on by default so a shared map does not show where someone lives; "Show the map" can be turned off. If street tiles cannot load, the card shows the route on black.
- **Beside Share my location:** Run safe's top row has Share my location and My activity side by side (Start a run with SOS beside it, My past runs). On a desktop, Start a run and its SOS are hidden; only My past runs shows.
- **GPS only:** runs can only be recorded with the phone's GPS; there is no way to type a run in by hand, and the database refuses runs without a route (`supabase/031_gps_runs_only.sql`).
- **Private:** only the runner sees their runs (checked in the database); leaving Pluger deletes them. Routes are thinned to at most 2,000 points. Database: `supabase/030_my_activity.sql`.

## Crew starters approve who joins (2 Dec)

- **Ask to join:** runners tap "Ask to join" and can add a short note ("I run 6 min/km and live nearby"). The button shows "Requested" (tap to cancel) until the starter answers. Only approved runners count as members.
- **The starter decides:** "Runners (2)" on their crew opens who is waiting (name, note, how many other crews they are in) with Approve or Decline, and the members with Remove. The starter gets a notification and email for each request; the runner gets "You're in <crew>" when approved.
- **Order:** crews with the most runners show first, in "All areas" and in each area. "Near me" still sorts by distance.
- **Limits:** at most 5 requests waiting per runner; a declined or removed runner can ask again after 7 days. Runners already in crews stay in. Database: `supabase/013_crew_approval.sql`.
- **Crew chat (3 Dec):** the crew starter and approved runners see "Crew chat" on their crew. Messages show the sender's short name ("Thabo M.") and the time, refresh every 8 seconds while open, are 1 to 500 characters, and at most 10 a minute. Senders remove their own messages; the starter (and admins) can remove any. Runners who are waiting, declined or outside the crew cannot read or post (checked in the database). Messages are deleted after 90 days (nightly job `pluger-old-crew-messages`) and blanked when someone deletes their account. Database: `supabase/026_crew_chat.sql`.
- **Unread count on Crew chat:** a gold number next to "Crew chat" shows messages from others since you last opened the chat (or since you joined), checked every 20 seconds while Run safe is open; opening the chat clears it on every device. Database: `supabase/029_crew_chat_unread.sql`.

## Sprint 8: arranging delivery with the buyer

- **Messages on each order:** once paid, the buyer and the shop can message each other under the order to agree courier, collection or delivery and any cost. The other side gets an app notification. Admins see the chat on reported problems. A warning shows if someone mentions EFT or bank details. Up to 60 messages a day per person, for 60 days after the order.
- **How it went out:** when marking an order as sent, the seller picks courier (with tracking), buyer collected, or delivered by the seller. New sellers use a tracked courier until their first 2 completed orders. Database: `supabase/012_delivery_messages.sql`.
- **Open tabs update themselves:** when Pluger has a new version, a tab that was already open shows "A newer version of Pluger is ready. Update now" and reloads on the next screen change (never during a live run share).
- **Fixed D-003:** Run safe route distance now accepts 0.7, 0,7, 0.7 km, 0.7(km) and 700 m.

## Look, admin notes and delivery (2 Dec)

- **Sold-out items show for 5 hours:** after an item sells out it stays in Home and Search (marked Sold out) for 5 hours, then drops off until the seller restocks. Its page and the seller's own shop still show it. The database records when it sold out (`supabase/011_sold_out.sql`).

- **No delivery fee:** Pluger no longer adds R80 per shop. Each seller arranges delivery with the buyer (courier or collection) and agrees any cost outside Pluger; buyers see "Delivery is arranged with the seller, outside Pluger." Sellers still mark orders as sent and buyers confirm, which releases the seller's money. Database: `supabase/010_no_delivery_fee.sql`.

- **White by default**, with a **Light/Dark switch** at the end of the bottom bar; the choice stays on that phone and applies before the page paints. Colours: black and white with classic metallic gold (#C9A227 light, #D4AF37 dark), chosen after trying volt. Gold is a fill with black text on it; in light mode links use a deep gold (#7A5F10) and thin lines and focus rings are black, so they stay readable; in Dark they are gold.
- **Laptops (1024 px and wider): the account menu is a sidebar on the left** of every signed-in screen (name, email, Profile, My shop and Wallet for sellers, My orders, Studio, Run safe, Admin for admins, Log out). Phones and tablets keep the round button's dropdown.
- **Bottom bar spans the full width** on phones and computers (on computers the icons sit beside their labels).
- **Admin, Launch: My to-do list**: notes only admins see, add, tick off or delete; starts with the steps left before the pilot. Database: `supabase/009_admin_todos.sql`.

## Sprint 7: app notifications and the safety circle

- **Notifications on this phone** (Profile, and Run safe, Emergency contacts): turn on, send a test, turn off. Android works in Chrome; iPhone after "Add to Home Screen". Pluger's server makes its own notification keys the first time, so there is no outside account to set up.
- **Safety circle:** invite up to 5 Pluger members with a one-time link (7 days, WhatsApp ready). When you press SOS, everyone in your circle gets an alert that stays on screen and opens your live map. Free, no SMS. Phone-number contacts stay as the backup for people without Pluger (your phone's Messages app).
- **Notifications for orders and crews:** new order (seller), on its way (buyer), delivered and paid out (seller), problem reported (seller), someone joined your crew (starter). Sent alongside the emails.
- **Edge Functions deployed:** all 7 (`push`, `notify`, `pay`, `payfast-itn`, `paystack-webhook`, `send-payout`, `sos-sms`) are live, so real payments only need their secrets now. `npm run bundle` (tools/bundle-functions.mjs) makes the single-file versions the dashboard editor needs.
- Database: `supabase/008_notifications.sql`. Test cases: `docs/sprint-7-test-cases.md`. Automated checks: `npm test` (116 tests).

## Sprint 6: Run safe upgrades

- **Emergency contacts:** up to 3 people (name and SA cell number), private to you (Run safe, "Emergency contacts for SOS").
- **SOS texts:** pressing SOS while sharing a run texts your contacts your live location link. Until SMS is switched on, a "Text Mom" button opens the phone's own Messages app with the text ready (works on iPhone and Android, costs the runner a normal SMS). Once BulkSMS is set up, Pluger sends the texts itself: at most 2 per share and 6 a day per person.
- **Near me:** sorts crews and routes nearest first, with distances. Your location is used on your phone only and never sent.
- **Places:** crews have a meeting point (required) and can pin it on the map; routes can pin their start. Directions open Google Maps. Pins must be in South Africa, and the forms warn never to pin your home.
- **Add to calendar:** a crew's runs go into your phone's calendar, repeating on its run days with a reminder 1 hour before.
- **Emails:** the crew's starter gets an email when someone joins (never who), and a shop gets one when a buyer reports a problem (once Resend is set up).
- Database: `supabase/007_run_safe.sql`. New Edge Function: `supabase/functions/sos-sms`. Test cases: `docs/sprint-6-test-cases.md`. Automated checks: `npm test` (103 tests).

### Switching on SOS texts (BulkSMS)

1. Open an account at bulksms.com and buy a small bundle of credits. In Settings, API Tokens, create a token.
2. Deploy the functions (`supabase functions deploy sos-sms` and `notify`), then add the secrets `BULKSMS_TOKEN_ID` and `BULKSMS_TOKEN_SECRET` (Edge Functions, Secrets).
3. In the SQL Editor: `update public.app_settings set sms_on = true;`
4. Test with your own number as an emergency contact (test case S6-09).

## Sprint 5: ready for the pilot

- **Legal pages:** Terms, Seller terms, Returns and refunds, and Privacy, written for South African law (Consumer Protection Act, ECTA's 7-day cooling-off, POPIA). Fill in the company details in `src/legal/content.js` and have a lawyer check them; the pages say "Draft" until `reviewed: true`. Signing up, applying to sell and paying all point to them, and every agreement is saved with its version.
- **Report a problem:** buyers report a problem on each shop's part of an order: not arrived (after 5 days), damaged, wrong, missing, not as shown (up to 14 days after delivery) or changed my mind (7 days). The seller's money for that order is held, the seller answers in Orders to send, and an admin refunds or closes it (Admin, Money, "Problems to decide"). Orders with an open problem are not confirmed by themselves.
- **Your information (POPIA):** Profile has "Download my information" (one file with everything Pluger keeps) and "Delete my account" (removes personal details, keeps order records for 5 years without them, closes the sign-in). Blocked while orders, problems or wallet money are open.
- **Admin, Launch:** a live checklist for the pilot: company details, lawyer check, every table locked, bank key, daily jobs, real payments on, test payments off, 3 pilot shops, no overdue problems.
- **Security and load:** a Content Security Policy (only Pluger, Supabase, the Supabase library, Google Fonts, PayFast and the map may load; written by `npm run stamp`), rate limits (designs, crews, routes, reports, unpaid orders), sales totals no longer callable by visitors, indexes on every foreign key, and the daily jobs scheduled with pg_cron.
- Database: `supabase/006_launch.sql`. Test cases: `docs/sprint-5-test-cases.md`. Automated checks: `npm test` (90 tests).

## Sprint 3: payments, wallets and payouts

- **Paying:** checkout ends with "How do you want to pay?": PayFast or Paystack (each switched on in `app_settings`), or **Test payment** while testing (no real money). Prices, stock and limits are checked on the server; stock is held while the buyer pays and released after 30 minutes if they don't.
- **Orders tab:** every order with its number (PL-…), each shop's part, tracking numbers, and **I got it** to confirm delivery (or it counts as delivered 3 days after shipping; the buyer can still report it never arrived for 14 days).
- **Sellers:** Orders to send (delivery address and cell, what they earn), **Mark as sent** with a tracked courier and tracking number, and a **Wallet**: Available, Held (new sellers, until 2 successful orders), Pending (until delivery) and Paid out; bank account saved encrypted (only the last 4 digits show); **Pay me** from R100.
- **Money split, to the cent:** the buyer pays for the items (no delivery fee since 2 Dec 2026: each seller arranges delivery with the buyer outside Pluger); Pluger keeps 14% of the items; the seller earns items − 14%; Studio designers earn 5% of their design's sales out of Pluger's 14%; payment fees are Pluger's.
- **New sellers:** R5 000 sales limit and money held until their first 2 successful orders.
- **Admin, Money:** payouts to send (account name checked against the name on the ID, which the admin now types in when approving a shop), Send with Paystack, I paid it by EFT, Failed; refunds with a reason (stock goes back; return the money in the PayFast or Paystack dashboard).
- **Server code** (Supabase Edge Functions in `supabase/functions`): `pay`, `payfast-itn`, `paystack-webhook`, `send-payout`, `notify` (order emails through Resend).
- Database: `supabase/005_payments.sql`. Test cases: `docs/sprint-3-test-cases.md`. Automated checks: `npm test` (76 tests).

### Switching on real payments
1. **Edge Functions:** deploy the 5 functions (Supabase dashboard, Edge Functions, or `supabase functions deploy`). Switch **Verify JWT off** for `payfast-itn` and `paystack-webhook`.
2. **Secrets** (Edge Functions, Secrets): `PAYSTACK_SECRET_KEY`; `PAYFAST_MERCHANT_ID`, `PAYFAST_MERCHANT_KEY`, `PAYFAST_PASSPHRASE`, `PAYFAST_SANDBOX` (`true` until launch); `RESEND_API_KEY`, `FROM_EMAIL`; `APP_URL`.
3. **Paystack:** set the webhook URL to `https://<project>.supabase.co/functions/v1/paystack-webhook`, and turn off "Confirm transfers before sending" if payouts should go automatically.
4. **Switch on:** `update public.app_settings set payfast_on = true, paystack_on = true;` and, before launch, `update public.app_settings set test_payments = false;`
5. **Daily jobs:** already scheduled by `006_launch.sql` once pg_cron is on (Database, Extensions).

## Sprint 4: Studio and Run safe

- **Studio:** members submit designs (picture cropped square, own-work promise), Pluger reviews them, then everyone votes. One vote per member, no voting for your own, take a vote back any time. At 500 votes the design is made and the designer earns 5% of every sale (paid once payments open in Sprint 3).
- **Run safe:** crews (join and leave, start your own with days, time and pace), routes rated by runners ("Did you feel safe here?", one answer each, the % shows after 3 answers), and an area filter.
- **Share my location** (was Share my run): a private link for a buddy (Copy or WhatsApp), live location every 15 seconds while the screen is open (the screen stays awake), and SOS: the buddy sees a red alert with 10111, 112 and 10177. Ending deletes the location; shares end by themselves after 4 hours.
- **Buddy page:** no account needed; latest location, a map, Open in Google Maps, a warning when updates stop, and "This run has ended".
- **Reports:** designs, crews and routes can be reported; 3 reports hide an item until an admin decides (Admin, Reports).
- **Admin:** new Designs and Reports tabs.
- **Privacy:** who voted, who is in a crew and who rated a route stay private; only totals are public.
- Database: `supabase/004_community.sql`. Test cases: `docs/sprint-4-test-cases.md`.

## Sprint 2: trust before going live

- **Seller checks:** applying to sell needs a photo of the ID, a selfie holding the ID, and a photo of the products with a "Pluger" + date note. These are private (admins only) and deleted as soon as the shop is approved or declined (POPIA).
- **Admin shop check:** the photos, a Call button, the call guide (what they sell, where they make or buy it, how they courier), a call notes box that saves itself, and a 4-point checklist. Approve stays greyed out until every point is ticked. Notes and the checklist are kept.
- **Every product is reviewed:** new products wait in "Products to review". Changing a live product's name, description, category, photos or price sends it back; stock and hiding do not. Rejections need a reason, which the seller sees.
- **Big-brand flag:** listings that mention Nike, Adidas, Gucci and other often-faked brands show a warning to the seller and to the reviewer.
- **Categories like Shein:** 12 departments with their own types, "Who is it for" (optional), and "Something else" with the seller's own words, so nobody is boxed in. Search has type chips and a Women/Men/Kids filter.
- **Photo cropping:** each photo opens in a cropper (drag, pinch or slide to zoom, Show whole photo, Fill the square) and is saved as a 1200 × 1200 square. "Make main" reorders photos.
- **New seller limits:** up to 20 products now; R5 000 in sales and tracked courier only apply once orders open. Money is released after the first 2 successful orders, and the limits lift after 2 successful orders.
- Database: `supabase/003_trust.sql`. Test cases: `docs/sprint-2-test-cases.md`.

## Sprint 1: core marketplace

- **Search** (Shop): words, category chips, a price range and sorting; a helpful message when nothing matches.
- **Products:** photos you can swipe, price, stock ("Only 3 left", "Sold out"), shop and delivery.
- **Bag across several shops:** grouped by shop (delivery arranged with each seller), never more than the stock, totals that update as you change it. A badge on the Bag tab shows the count.
- **Checkout, step 1:** delivery details (all required, South African cell number, 4-digit postal code, province), remembered for the next order. Paying arrives in Sprint 2.
- **Sell:** apply to open a shop (it waits for approval), add and edit products with up to 4 photos (JPG, PNG or WebP, up to 8 MB, shrunk before upload), see what you keep after the 14% commission, hide and show products.
- **Admin:** approve, decline, suspend and restore shops. Pending and suspended shops are hidden from shoppers.
- **Low-data mode:** uploaded product photos wait for a tap.
- Demo mode has 4 sample shops and 10 products. An account whose email starts with `admin@` is an admin in demo mode.
- Database: `supabase/002_shops_products.sql`. Test cases: `docs/sprint-1-test-cases.md`.

## Sprint 0: app shell and accounts

- **Home** as in the Pluger screens: logo, search box, Studio and Run safe cards (marked Soon), "New in" with an empty state that changes for visitors, buyers and sellers. Tab bar: Home, Search, Bag, Orders, Sell (the last four greyed out until their sprint).
- **Accounts:** sign up (email, strong password with a live checklist, agree to terms), log in, log out, forgot password, choose a new password.
- **Profile:** name, South African cell number, "Shop" or "Shop and sell", order emails on or off.
- **Low-data mode** (Profile, "This phone"): loads no web fonts; from Sprint 1 it also holds back product photos until tapped.
- **Works offline** once opened, with a yellow bar while offline. Installable on the home screen.
- **Draft Terms and Privacy** pages (to be replaced by lawyer-reviewed versions in Sprint 4).
- **Demo mode:** until `src/config.js` is filled in, accounts are kept only in the browser, so every screen can be tried now.
- Database: `supabase/001_profiles.sql`. Test cases: `docs/sprint-0-test-cases.md`.

## Setup

1. **Put the code on GitHub.** Create an empty public repository called `pluger`, upload these files, then in Settings, Pages choose "Deploy from a branch", `main`, `/ (root)`. The app goes live at `https://<your-user>.github.io/pluger/`.
2. **Connect Supabase (free plan).**
   - Create a project at supabase.com (region: closest to South Africa).
   - SQL Editor: paste `supabase/001_profiles.sql`, Run. Then the same for `supabase/002_shops_products.sql`, `supabase/003_trust.sql`, `supabase/004_community.sql`, `supabase/005_payments.sql`, `supabase/006_launch.sql`, `supabase/007_run_safe.sql`, `supabase/008_notifications.sql`, `supabase/009_admin_todos.sql`, `supabase/010_no_delivery_fee.sql`, `supabase/011_sold_out.sql`, `supabase/012_delivery_messages.sql`, `supabase/013_crew_approval.sql`, `supabase/014_popular.sql`, `supabase/015_fix_report_problem.sql`, `supabase/016_pilot_tools.sql`, `supabase/017_three_day_confirm.sql`, `supabase/018_shop_trust.sql`, `supabase/019_saved_follow.sql`, `supabase/020_shop_look.sql`, `supabase/021_reviewer_name.sql`, `supabase/022_review_name.sql`, `supabase/023_product_reviews.sql`, `supabase/024_admin_product_reviews.sql`, `supabase/025_shop_feature.sql`, `supabase/026_crew_chat.sql`, `supabase/027_no_cover_photo.sql`, `supabase/028_feature_trim.sql`, `supabase/029_crew_chat_unread.sql`, `supabase/030_my_activity.sql`, `supabase/031_gps_runs_only.sql`, `supabase/032_run_feel.sql`, `supabase/033_studio_monthly_vote.sql`, `supabase/034_design_won_at.sql`, `supabase/035_sizes_options_prize_min.sql`, `supabase/036_photo_sides.sql`, `supabase/037_size_stock.sql`, `supabase/038_salons.sql`, `supabase/039_salon_signup.sql`, `supabase/040_salon_space_video.sql`, `supabase/041_salon_services_details.sql`, `supabase/042_cell_number.sql`, `supabase/043_finance.sql`, `supabase/044_settings_where.sql`, `supabase/045_shop_boost.sql`, `supabase/046_choose_plan.sql`, `supabase/047_boost_prices.sql`, `supabase/048_month_end.sql`, `supabase/049_salon_pin.sql`, `supabase/050_four_no_shows.sql` and `supabase/051_block_days.sql`, in that order (they also make the photo storage buckets).
   - Authentication, URL Configuration: set the Site URL to the live address from step 1 and add it under Redirect URLs.
   - Project Settings, API Keys: copy the Project URL and the **publishable** key into `src/config.js`. Never the secret key.
   - Run `npm run stamp`, then upload the changed files.
3. **Make yourself an admin** (for approving shops from Sprint 1): Authentication, Users, copy your user id, then in the SQL Editor:
   `insert into public.admins (user_id) values ('<your user id>');`

Before every upload: `npm test`, then `npm run stamp` if any file in `src/` changed (a test fails if you forget).

## Coming next

- **Pilot:** fill in the company details, lawyer check, PayFast or Paystack keys and Resend email, invite 3 to 5 trusted sellers, then follow Admin, Launch until everything is ticked.
- **Later:** a phone app so location keeps updating with the screen off; route paths drawn on a map; digital gear passport and effort credits.

## Sprint 13: weekly specials (merged 5 Dec)

- **What:** a shop or salon owner takes a percentage (5% to 70%) off everything, or off the products and services they tick, for one week. The shop page opens with a poster: one tall photo on a plain studio background with a short line each side. Home shows "On special this week".
- **Ends by itself:** always Sunday 23:59 South African time. Prices go back with no action.
- **Admin switch:** Admin › Launch › "Put weekly specials online". Until it is pressed owners cannot start a special and buyers see normal prices. The same button takes specials offline.
- **Money:** the order (`place_order`) and the booking (`book_salon`) are charged the special price in the database, and commission is worked out on that price.
- **Code:** `src/market/specials.js` (rules, demo and live), `src/screens/special.js` (owner screen, poster, Home row, admin button), `tests/specials.test.js`, `docs/sprint-13-test-cases.md`.
- **Database:** `supabase/052_weekly_special.sql` (applied 5 Dec).

## Sprint 14: speed (merged 5 Dec)

- **Screens load when opened.** `src/app.js` no longer imports the screens; `SCREENS` names each screen's file and it is fetched the first time that screen is shown. The first visit loads about 40 files (360 KB before compression) instead of all 86 (920 KB).
- **Fetched together.** `tools/stamp.mjs` writes `<link rel="modulepreload">` for the app and Home, and a list of every screen's files (`screen-modules`) so they are fetched side by side.
- **Saved on the phone.** `sw.js` answers versioned files (`?v=`) from the saved copy without touching the network, waits at most 3 seconds for the page itself, and saves the rest of the app when the phone is idle (not in low-data mode). The Supabase library and fonts are served the same way.
- **Tap ahead.** Pressing or pointing at a link starts loading that screen (`src/speed.js`).
- **Guard.** `tests/speed.test.js` fails if the first visit goes over its budget or a screen is imported by the app itself.
- **Not covered by this:** the database and photos. Those depend on the Supabase plan (see Usage on Admin › Launch) and on the buyer's network.

## Sprint 15: adverts for social media (merged 5 Dec)

- **What:** an approved shop or salon makes an advert picture in Pluger and posts it on WhatsApp, Instagram, Facebook or TikTok. Free and unlimited. My shop / My salon › Make an advert (`#/sell/advert`).
- **Choices:** what it is for (the shop, one product or service, the weekly special), three looks (Studio, Black and gold, Bold), two shapes (square 1080 × 1080, story 1080 × 1920), and up to 20 letters of the owner's own words.
- **How:** drawn on the phone with a canvas (`src/market/advert.js`); nothing is uploaded or stored. Save picture downloads a PNG; Share opens the phone's share sheet with the picture and the words, which carry the clean link to the shop.
- **Admin switch:** Admin › Launch › "Put adverts online". Offline until it is pressed.
- **Database:** `supabase/053_adverts.sql` (the switch, and a to-do for a short web address to print on adverts).

## Sprint 16: my shoes and runner rewards (merged 6 Dec, SWITCHED OFF)

**In the shop these are switched off** (6 Dec 2026): no My shoes link or screen, no shoe on a run, no reward card and no admin button. They live in the Pluger Run app only (Sprint 17, `runExtrasOpen()` in `src/community/shoes.js`).

- **My shoes** (`#/run/shoes`): a runner adds each pair, chooses the pair for the next run, and Pluger counts the kilometres on it and warns when it is worn out (600 km unless changed).
- **Shoe tag:** a pair's link (`#/run/shoe/<id>`) can be written to an NFC sticker in the shoe. Tapping the phone on it opens Pluger with that pair chosen and goes to the run screen. Writing the tag from the page works in Chrome on Android; elsewhere the link is copied for any NFC app. The phone's GPS still measures the run.
- **Runner rewards:** the kilometres counted last month earn a percentage off ONE product order this month (levels 20 km = 2%, 50 km = 3%, 100 km = 5%; an admin can change them, 10% at most). Ticked at checkout.
- **Who pays:** Pluger, out of its 14% commission. The seller earns the same, and the reward is never more than the commission on the order. Bookings are paid at the salon, so rewards do not apply to services.
- **What counts:** GPS runs of 1 km or more, at 2:30 to 15:00 per km, saved within a day of finishing, at most 42.2 km a day. Checked again in the database when the reward is used.
- **Admin switch and levels:** Admin › Launch › Runner rewards. Offline until switched on. Rewards show under Money used on Admin › Finance.
- **Code:** `src/community/shoes.js`, `src/community/rewards.js`, `src/screens/shoes.js`, `tests/rewards.test.js`.
- **Database:** `supabase/054_runner_rewards.sql` (applied 6 Dec).

## Later (decided 6 Dec 2026)

- **Run safe becomes an app by itself**, some time after going live: its own app for runs, shoes, tags and rewards. An app is also what lets iPhones read shoe tags and lets a motion pod or tracker talk to Pluger. It is on the admin to-do list.

## Sprint 17: Pluger Run, Run safe as an app by itself (merged 6 Dec, not linked from the shop)

- **What:** the same code started in "run" mode from its own folder, `run/index.html`, so it installs as its own app, **Pluger Run**, with its own name, icon and home screen. Address: `<site>/run/`. Nothing in the shop links to it yet.
- **In the app:** Home is Run safe. Tabs: Run, My runs, Shoes, SOS, Profile. Shop screens are not there (they go back to Run). The menu has a link to the Pluger shop. Same accounts and database as the shop.
- **My shoes and runner rewards** show in this app only (`src/mode.js`, `runExtrasOpen()`). Admins set the reward levels and the on/off button at the bottom of My shoes. A reward earned here is used at checkout in the shop.
- **iPhone and Android:**
  - Install: Android (Chrome) gets an Install button; iPhone (Safari) is shown the three steps (Share, Add to Home Screen, Add). `run/manifest.webmanifest` and PNG icons (`icons/run-*.png`) for both.
  - Shoe tags: both phones open the tag's link when tapped on it (an iPhone opens it in Safari). The pair being worn is kept with the account (`shoes.worn_at`), not on the phone, so a tap in Safari is seen by the installed app. Android Chrome can also write the tag from the page; iPhone users are told to write it with a free NFC app.
  - One service worker (`sw.js`) serves both apps, so Pluger Run is also saved on the phone and opens offline.
- **Made by:** `tools/stamp.mjs` writes `run/index.html` from `index.html` every time it runs (same versions, addresses one folder up, its own security policy).
- **Database:** `supabase/055_shoe_worn.sql` (the pair being worn; applied 6 Dec).
- **Still needs a real app in the stores for:** reading or writing tags inside the app on iPhone, a motion pod or tracker over Bluetooth on iPhone, and recording a run with the screen off.

## Sprint 18 (merged 6 Dec 2026): rewards need the shoe's tracker

- **Rule:** a pair must have a tracker (its tag) to earn runner rewards. Only runs started by tapping the shoe's tag count. A pair chosen by hand still counts its kilometres, but earns nothing.
- **How:** the runner makes the tag for a pair (the tag's link carries a secret code), sticks it in the shoe and taps it once to confirm it. Before each run they tap the shoe; the run must start within the hour. The database marks the run as a tag run when it is saved (`runs.tagged`); the phone cannot set it, and it cannot say a pair was tapped.
- **Making a new tag** for a pair stops the old one working.
- **Code:** `tagState`, `startedWithTag`, `makeShoeTag`, `tapShoeTag` in `src/community/shoes.js`; `runCounts` in `src/community/rewards.js`.
- **Database:** `supabase/056_tag_rewards.sql`, applied 6 Dec 2026. The app puts a pair on through `wear_shoe` and no longer by a direct update.
- **Limit:** the tag is a link. Someone who copies their own tag's link can open it without the shoe. Proving the phone really touched the shoe needs a real app in the stores, which can read the tag's own serial number.


## Sprint 19 (merged 6 Dec 2026): runner or trainer

- **Pluger Run profile:** "On Pluger Run I am a" Runner or Trainer, in place of the shop's "I am here to". Everyone starts as a runner. The choice shows next to the Profile title and under the name in the menu.
- **The shop profile is unchanged**, and saving there keeps the run choice.
- **For now it is a label only.** A trainer can do nothing more than a runner yet.
- **Database:** `supabase/057_run_role.sql` adds `profiles.run_role`, applied 6 Dec 2026.
- **Tests:** `docs/sprint-19-test-cases.md`.

## Sprint 20 (merged 6 Dec 2026): new icons

- **Pluger (products and services):** a shopping bag with a P. `icons/icon.svg`, `icons/shop-180/192/512/maskable-512.png`.
- **Pluger Run:** a map pin that is also a plug, with a P. `icons/run.svg`, `icons/run-180/192/512/maskable-512.png`.
- The same marks sit next to the name in the top bar of each app, and are the browser tab icons.
- `tools/icons.py <icons folder>` draws all the files again (needs Playwright and Chrome).
- A phone that already has the app on its home screen keeps the old picture until the app is removed and added again.

## Sprint 21 (merged 6 Dec 2026): Pluger Run icon with a heartbeat

- The Pluger Run icon keeps the pin that is a plug, and a heartbeat line now runs inside the pin into the P. Same places as before: home-screen icon, browser tab, top-bar mark.

## Sprint 22 (merged 6 Dec 2026): products and salons apart

- **Bottom bar:** Shop, Salons, Bag, Orders, Sell. Log in opens Shop, which holds only products.
- **Salons tab (`#/salons`, `src/screens/salons.js`):** the greeting, a search for salons or a style, salon specials, your next booking, and the salons to book. A salon's page and the booking screens mark the Salons tab.
- **Search** (`#/search`) is products only and is reached from the search box on Shop.
- **Specials** are split: `specialsRow({ salons: false })` on Shop, `specialsRow({ salons: true })` on Salons.
- **Light or dark** moved from the bottom bar to a round button at the top right (the shop only; Pluger Run keeps it in its bar).
- The greeting line is shared: `src/screens/greet.js`.
- **Tests:** `docs/sprint-22-test-cases.md`.

## Sprint 23 (merged 6 Dec 2026): icons fill the tile

- Both app icons are now a gold tile with a black picture that fills it: the bag with a P for Pluger, the pin with the heartbeat for Pluger Run. iPhone and browser icons fill the tile; Android's maskable icons keep the picture inside the safe circle so it is not cut.
- The small marks in the top bar are unchanged (gold on the page colour).

## Sprint 24 (merged 6 Dec 2026): Run safe opens the Pluger Run app

- In the shop, the Run safe card on the Shop page and "Run safe" in the menu now open the Pluger Run app (`run/`), where the person stays logged in and is asked to put the app on their phone.
- An old link to `#/run` in the shop still works and shows a card with "Open Pluger Run".
- `runAddress()` in `src/mode.js` gives the app's address from inside the shop.

## Fix (applied 6 Dec 2026): visitors could not see a salon's services

- **Defect:** a person who is not logged in opened a salon and saw "No services listed yet". The read rules on `salon_services` and `salon_stylists` called `owns_shop()`, which visitors may not run, so the read failed with "permission denied for function owns_shop" and the page showed an empty list.
- **Fix:** `supabase/058_salon_services_public.sql` splits each rule in two: everyone sees the services that are not hidden in approved salons; logged-in owners and admins also see their hidden ones. No app code changes.
- **Test on the live database, rolled back:** before, a visitor got the permission error; after, a visitor sees 2 services and 2 stylists, and the owner still sees all of their own.
- **After applying:** on the live site, signed out, the salon's page lists its services with prices, Book buttons and stylists.

## Sprint 25 (merged 6 Dec 2026): Run safe only in the Pluger Run app

- The shop shows nothing of Run safe: no card on the Shop page and no "Run safe" in the menu.
- Every Run safe address opened in the shop (`#/run…`, `#/live/<id>`, `#/circle/<code>`) opens the same page in the Pluger Run app instead, so old links, shared live maps and safety-circle invites keep working (`isRunOnly` in `src/mode.js`, used in `src/app.js`).
- The Pluger Run app now also opens safety-circle invites (`circle` was missing from its screens).
- The terms still cover Run safe, and admins still moderate crews and routes from the shop's Admin.

## Sprint 26 (merged 6 Dec 2026): no install card on laptops

- Pluger Run no longer shows the "Put Pluger Run on your phone" card on a laptop (`installAdvice` in `src/screens/run-app.js`). Phones and tablets still get it until the app is installed or the person presses "Not now".

## Sprint 27 (merged 6 Dec 2026): quick again

Measured on the live site on 6 Dec 2026: the first open after a pause took about 4.6 s before products showed (1.9 s waiting for the page, then 2.3 s for the database's first answer); a second open took about 0.9 s. Nothing in the app had grown: both waits were the network.

- **The page opens from the saved copy at once** (`sw.js`, `savedPage`), and is refreshed behind. About 1.5 s after opening, `src/update.js` checks for a newer version and reloads once by itself (`reloadOnce`; never twice for one version, never during a live run or while typing).
- **Shop and Salons no longer wait for the database.** The page draws straight away with the products or salons seen last time (`src/quick.js`: `recall`, `remember`, `quickly`), and each part is replaced or filled in when its answer arrives.
- **The person's name and menu are kept on the phone** between visits (`src/viewer.js`) and removed on log out.
- Prices at checkout, the bag and bookings always come from the database, never from a kept copy.
- **Tests:** `docs/sprint-27-test-cases.md`, and three new unit tests in `tests/speed.test.js`.

## Sprint 28 (merged 7 Dec 2026): the Pluger Run scoreboard

- **Crew board:** each crew row has Chat and Scoreboard, as two tabs of one panel (`src/screens/run.js`). The board ranks the crew's runners by kilometres this season; tapping a runner shows each run (date, distance, time, pace).
- **All runners:** `#/run/board` (`src/screens/board.js`), opened from a card on the Run page. Podium for the top three, the top 50 listed, your own place and the gap to the next one, and a My crews tab.
- **What counts** (`src/community/board.js`, repeated in the database): recorded with GPS, at least 1 km, at running pace (2:30 to 9:00 per km on average, so walks do not count), saved within a day, at most 42.2 km a day. A run's page says whether it counts and why not.
- **Season:** a year. The winner shows on 30 and 31 December, so the season closes at the end of 29 December; runs on 30 and 31 December count toward the next season; the board starts again on 1 January.
- **User name:** a runner can choose a user name on the Pluger Run profile (3 to 20 letters, numbers or underscores, starting with a letter). It shows on both boards in place of their name. No two runners can have the same one, whatever the capitals: a unique index on `lower(username)` in the database refuses it, and the profile says "That user name is taken" before and at saving (`username_free`).
- **Privacy:** without a user name, the all-runners board shows first name and surname initial. A switch on the Pluger Run profile keeps a runner off it (`profiles.board_hidden`); crew boards always show the crew's runners. Nobody can read another runner's runs: the database hands out totals, dates, distances and times only, never the path.
- **Runner rewards are unchanged:** they still allow up to 15:00 per km and need the shoe's tag.
- **Database:** `supabase/059_scoreboard.sql` (`board_season`, `crew_board`, `crew_board_runs`, `runner_board`, `username_free`, `profiles.board_hidden`, `profiles.username`), applied 7 Dec 2026.
- **Tests:** `docs/sprint-28-test-cases.md`, `tests/board.test.js`.

## Sprint 29 (merged 7 Dec 2026): rewards are for running, not walking

- A run now has to average **9:00 per km or faster** to count for runner rewards. It was 15:00, which let a walk earn a discount. This is the same limit as the scoreboard.
- `supabase/060_rewards_running_pace.sql` replaces `reward_metres` (only the pace limit changes); `src/community/rewards.js` uses the same limit for showing, and the reward card on Shoes says so.
- **Test on the live database, rolled back:** four tag runs of 5 km at 5:40, 9:00, 10:00 and 14:00 per km counted 20 km before and 10 km after.
- Rewards are still switched off; nothing has been earned under the old limit.

## Sprint 30 (merged 7 Dec 2026): scoreboard from 2 km, this week's pace, and a new Run home

- **A run shorter than 2 km never counts on the scoreboard** (it was 1 km). The run's page says "Shorter than 2 km". Runner rewards are separate and still count from 1 km.
- **This week's pace:** each runner's row shows "This week: 5:40 /km over 15.0 km": the time of all their counted runs since Monday 00:00 (South African time) divided by the distance. It shows on the crew board, the all-runners board, the podium and under your own place. It is hidden on 30 and 31 December, when the season result is shown.
- **Run home:** the "Share my location" and "My activity" cards are gone. The page has one round **Start my run** button, and right under it the scoreboard: the top three of all runners, your own place, and "Open scoreboard" (`boardPreview` in `src/screens/board.js`). Sharing a live location is on the Start screen; past runs are the My runs tab; emergency contacts the SOS tab. On a laptop the Start button is replaced by a line saying a run needs a phone.
- **Database:** `supabase/061_board_week_pace.sql` replaces `board_runs` (2 km), `board_tally` (two new columns, so it is dropped and made again), `crew_board` and `runner_board`. The app works with or without it: without it the weekly line reads "no runs yet".
- **Tests:** `tests/board.test.js`; on the live database, rolled back: this week's 5 km in 25:00, 10 km in 60:00 and 2 km in 11:20 gave 17 km in 5 780 s (5:40 per km), a run from last week counted for the season but not the week, and a 1.5 km run did not count.

## Fix (merged 7 Dec 2026): the app could stay on an old page after an update

- **Defect:** after Sprints 29 and 30 went live, Pluger Run's home showed "This screen could not be shown" in the test browser, which kept running the old page. Since Sprint 27 the app opens from the saved page. The service worker looked that page up ignoring anything after "?" in the address, so when several copies were saved (the test browser had 21, from checks made with "?x=…" addresses) it could answer with the oldest. Old page plus new files did not fit. A phone that only ever opens the plain address has one copy and was not affected, but any address with "?" in it (a shared link with a tracking tag, for example) could cause the same.
- **A second weakness, same area:** GitHub Pages can hand out the old page for some minutes after an update, so the check for a newer version could see nothing new.
- **Fix:**
  - The service worker keeps exactly one copy of the page, under its plain address, and removes the extra copies left by earlier versions (`pageKey`, `dropOldPages` in `sw.js`).
  - The page is always asked for with the time in its address (`?sw=…` in `sw.js`, `?fresh=…` in `src/update.js`), so no saved copy in between can answer with an older page.
  - When a screen fails to load, the app first checks for a newer version and moves to it once (`reloadIfNewer` in `src/update.js`, used in `src/app.js`) instead of showing the error.
- **Tested** with a real service worker behind a test host that hands out the old page: before the fix the app stayed on the old version; after it, it was on the new version within 2.5 seconds. On the live site, removing the extra copies by hand brought the test browser onto the new version at once.

## Sprint 31 (merged 8 Dec 2026): voice coach, countdown and the locked run screen

- **Voice coach** (`src/community/coach.js`): at every whole kilometre the phone says the distance, the total time, the last kilometre and the average pace, with its own built-in voice (South African English when the phone has it). A switch on the Start screen, on by default, with a "Hear a sample" button. A phone with no speech built in says so and records as usual.
- **Start counts down:** pressing Start shows a full black screen counting 5, 4, 3, 2, 1, then "Go", with the voice saying each number, so the runner can pocket the phone before the clock starts. Cancel stops it without starting a run.
- **Locked run screen:** a black screen with a ring that fills through the current kilometre, the distance in the middle, time, average pace and last kilometre underneath, and three round controls: Pause or Resume (one tap), End and SOS (hold 2 seconds, with a filling ring). "Slide to unlock" brings the normal screen back. A run starts locked when the switch is on; "Lock the screen" locks it by hand at any time. Anything the runner must read unlocks it first.
- **It is the app's own lock, not the phone's.** The screen stays on (dim and black) so GPS keeps recording: a web app cannot put buttons on the phone's real lock screen, and a phone with its screen truly off stops GPS. Buttons on the real lock screen need the store app, which is on the admin to-do list.
- Both choices are remembered on the phone (`pluger.run.prefs`).
- **Tests:** `docs/sprint-31-test-cases.md`, `tests/coach.test.js`.

## Sprint 33 — walking and cycling

- **Three activities, one recorder.** Run, Walk and Cycle sit above the Start circle and are picked before the countdown; the picker goes away once it is going, because the whole outing would otherwise land on the wrong board. The choice is remembered.
- **Each has its own numbers** (`ACTIVITY_RULES` in `src/community/board.js`): run 2 km at 2:30–9:00 per km, capped at 42.2 km a day; walk 2 km at 9:00–20:00 per km, capped at 30 km; cycle 5 km at 10–60 km/h, capped at 160 km. The same three rows live in `activity_rule` in the migration, and a test fails if the two drift apart.
- **A ride is read in km/h**, on the screen, on the locked screen and out loud. Nobody rides to a pace.
- **Three boards, not one.** An hour on a bike covers three to four times an hour of running, so one shared board by kilometres would bury running and walking completely. Same season, same GPS rules, three ladders.
- **Rewards do not change: only a run earns.** Pluger does not pay people to walk, and the shoe tag stays a running thing. It is said out loud in `reward_metres` rather than left to the pace window to imply it.
- **Everything already recorded is a run.** `runs.activity` defaults to `'run'`, so no board position and no reward moves.
- **The Start screen asks one thing (10 Dec 2026).** Before a run it is the question, the three choices with their icons, the Start circle and what counts — 940 px instead of 1619, so it fits a phone without scrolling. The numbers wait until there is something to count. Two switches stay on the screen (the voice coach, and the controls on the phone's own lock screen); the app's own lock screen, the voice sample, sharing, the shoe-tag note and the long hints fold into "More options", the way the sample already folded. Turning the voice on opens the fold so the sample it reveals is seen. Sharing stays reachable while running, because that is when it is wanted.
- **Light and dark with the phone (10 Dec 2026).** Pluger follows the phone's own setting, live: when the phone goes dark at sunset, so does Pluger, mid-run included. The light/dark button flips it for now, saved as `choice@phone`; the flip holds until the phone itself next changes, and flipping back to what the phone says is simply following again. A bare `light` or `dark` saved before this no longer counts, so everyone starts out following their phone (`src/theme.js`; the first paint in `index.html` applies the same rule).
- **The recorder follows too.** It was painted black by hand, so it stayed black on a white phone. Every recorder rule now takes its colours from the theme, and a test fails if a hand-painted colour comes back. The big number is the deep gold on white, since plain gold on white is too faint; Finish is always the opposite of the ground. The app's own locked screen stays black on purpose.
- **A clean Run screen (10 Dec 2026).** The screen before a run is what the design shows and nothing more: the question, Run / Walk / Cycle, Start, the Counts card (a title and one line), Voice coach, Lock screen controls, More options. A switch is a name and a switch: no card round it and no sentence under it. What the switches do is said once, under More options. During a run a line about the phone's lock screen appears only when the runner has to do something.
- **The home Start button, for all three (10 Dec 2026).** The gold circle stays one tap and starts what you did last: START my run, my walk or my ride, with that activity's picture. Run / Walk / Cycle sit under it; choosing one changes the button, the line under it and the scoreboard card (each activity has its own board). The choice is the recorder's own saved setting (`coachPrefs().activity`), so the home, the recorder and the scoreboard always agree. The pictures live once, in `activityIcon` (`src/community/ui.js`).
- **Finish did not save (fixed 10 Dec 2026, migration 063).** `public.runs` lets a signed-in person insert only the columns named one by one. 062 added `activity` and the recorder began sending it, but nothing named it, so every Finish from 9 December was refused (42501) and the run stayed on the phone. 063 grants insert on it (insert only: what a run was cannot be changed afterwards). **When a column is added to `runs`, `shops`, `products`, `shoes`, `crews` or any table with column-by-column grants, and the app sends it, the same migration must grant it**; a test now reads the grants out of the migrations and holds the recorder to them.
- **The greeting shows an initial, not the email name (10 Dec 2026).** With no name on the profile, Home and Salons greet the person by their initial ("Molo emva kwemini, T."), the same letter as the round account button; with a name, by the first name (`greetName` in `src/shell.js`). Names other people see (a shared run, a safety-circle invite) are unchanged.
- **Thumb-sized controls (10 Dec 2026).** Everything a thumb presses is at least 44 px tall: chips, the footer links, See all, Report, Save, the vote and stepper buttons, the scoreboard tabs. Where a taller box would push the layout about, the box grows and a negative margin gives the height back, so the screens look as they did. A link in the middle of a sentence stays part of its line. Measured at 390 px over 30 screens: 165 small controls before, none after.
- **iPhone: Safari can clear saved data (10 Dec 2026).** In a Safari tab, an iPhone may clear everything a site has kept (a run that has not saved, the log in) after seven days of browser use without a visit; from the Home Screen it is kept. Pluger Run now says so in one line on its install card (iPhone only) and on the message when a run could not save (`safariMayClear` in `src/mode.js`). On iPhone, Pluger also asks the phone to keep its data (`navigator.storage.persist`); the phone decides.
- **SQL:** `supabase/062_walk_cycle.sql`. **Applied 9 Dec 2026.**
- **Tests:** `docs/sprint-33-test-cases.md`, `tests/activities.test.js`.

## Sprint 32 (merged 8 Dec 2026): controls on the phone's own lock screen

- **What this adds:** while a run records, the phone's own lock screen shows Pluger Run with the live distance and time, and its buttons run the run (`src/community/lockcontrols.js`):
  - play or pause → resume or pause the run
  - stop → end and save the run
  - next track, twice within 4 seconds → SOS (two presses, so one knock in a pocket cannot call for help)
  - previous track → say the distance, time and pace out loud
- **How:** a web app cannot draw its own buttons on a lock screen, but a phone shows the controls of whatever is playing audio. Pluger Run plays a silent loop while recording and becomes that player, through the Media Session of the browser. On Android this also keeps the page awake with the screen off, so GPS keeps recording. On an iPhone the buttons appear, but the browser may still freeze the page while the screen is off; the run then carries on when the phone is woken. Untested on a real phone either way.
- **The cost:** Pluger Run takes the place of the music player on the lock screen, and some phones pause the music. A third switch on the Start screen, "Controls on my phone's lock screen" (on by default), turns it off for runners who would rather keep their music.
- **Fixed on the way:** a block of the Start screen was being built a second time inside `drawShare()` (merged in Sprint 31), so the three switches existed twice on the page with the same ids. The dead copy is removed.
- **Holding a button** no longer raises the phone's "Copy / Select all" menu or highlights anything: buttons across the app are no longer treated as text to select, and the hold buttons refuse the long-press menu.
- **Why it showed nothing at first (fixed 8 Dec 2026):** three things had to be right, and all three were wrong.
  1. **Pluger's own security policy refused the sound.** `media-src` allowed `'self'` and `blob:` but not `data:`, and the loop was a data address, so it never played and the phone had no player to show. The loop is now fetched from a `blob:` address, and `data:` is allowed as a fallback.
  2. **The loop was one second long.** Phones hide the lock screen player for anything under about five seconds. It is now ten.
  3. **Play started five seconds after the tap.** The countdown meant the run began long after the Start button was pressed, and a phone only lets sound start on a tap. Start now primes the loop itself (`primeLockAudio`), and the run picks up that same player.
- **The card's icon** asked for `run/icons/run-512.png`, one folder too deep (the Run app's page lives in `run/`), so the card showed no icon. It now asks the shop folder, with the screen's own address stripped off first.
- **The Start screen now says what the lock screen is doing** while a run records, so a run never leaves you guessing: showing, waiting for a tap, or not possible on this phone.
- **The score card** (the picture you share after a run) now carries the Pluger Run mark — the pin-plug with the heartbeat and the P, the same shape as the app's icon — in place of the old gold dot (`drawRunMark` in `src/community/scorecard.js`).
- **On an iPhone it is the music player's place (8 Dec 2026).** A phone keeps one place for buttons like these, and it is the one the music player uses: there is no other way for a web page to reach a lock screen, so the run will always appear there as something playing. What Pluger Run can decide is what it looks like, so it now draws its own card picture — the mark, the distance in gold and the minutes, with PAUSED when it is paused (`runArtwork`) — instead of leaving a blank cover. It also says the run is live, so no song's bar slides through the ten-second loop. The picture is redrawn only when the tenth of a kilometre or the minute changes, not every second, so an hour's run does not spend battery drawing.
- **One mark, one place:** `src/community/runmark.js` draws the Pluger Run mark on a canvas, and the score card and the lock screen both use it.
- **Tapping the lock screen opened the shop, not the run (fixed 8 Dec 2026).** A phone decides for itself which Pluger it opens, and on an iPhone that is often the shop. Nothing then led back to the run. Now:
  - opening Pluger Run while a run is recording goes straight to the run screen, not to Run safe home;
  - every other screen of **both** apps carries a black strip at the top — "A run is recording · 4.21 km so far · Back to your run ›" — which opens the run (`runningBanner` and `runInProgress` in `src/shell.js`, kept there rather than in a file of their own so the first visit fetches nothing extra);
  - **the handover is the first script on the page**, in both `index.html` and `run/index.html`, before the theme, the fonts, the app or the session. Done from inside the app it was too late: the phone had already drawn the shop, and it waited on a session that may not have loaded yet.
  - a bare open of the **shop** while a run is going does not stay on the shop: it hands the runner over to Pluger Run and the run screen. This is the whole point: an iPhone relaunches whichever Pluger was added to the home screen at its own starting page, and if that is the shop, the lock screen appeared to "redirect to the shop". Now it ends up on the run either way.
  - "Pluger shop" in the Run app's menu carries `?shop=1`, so choosing the shop on purpose is left alone, and that choice is remembered for the rest of the visit (`wantsShop` in `src/shell.js`). A shop link such as `#/orders` is never hijacked: only a bare open hands over.
  - a draft untouched for two hours is an abandoned run, not one in progress, so the strip goes away by itself.
- **Two defects behind the same symptom:** every notification was opened at the worker's own scope, which is the shop, so a runner who tapped a crew message or an SOS landed in the shop (`targetFor` in `sw.js` now sends Run safe's screens to `run/`, with the Run app's icon on the notification); and `src/notifications.js` registered `sw.js` by the page's own address, which is `run/sw.js` from the Run app and does not exist, so turning notifications on there failed before it began.
- **Run safe swept:** all 19 addresses of the Run app opened signed out and signed in, on an iPhone profile. No console errors on any screen, and every redirect correct (protected screens to Log in when signed out, sign-in screens to home when signed in, shop addresses to Run safe home).
- **Tests:** `docs/sprint-32-test-cases.md`, `tests/lockcontrols.test.js`, `tests/run-app.test.js`.
