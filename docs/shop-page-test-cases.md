# Test cases: the new shop page

Live app, a buyer and a seller with an approved shop. `supabase/020_shop_look.sql` is applied.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| SP-01 | Look | No logo or cover yet | Open a shop that has none | Its top products on a pink cover, its initials in a black circle. | |
| SP-02 | Look | Seller adds a logo | Seller, Sell, Shop details, Add logo, choose a square photo | "Logo saved"; the button says "Change logo"; the shop page shows it in the circle. | |
| SP-03 | Look | Seller adds a cover | Add cover photo, choose a wide photo | The shop page shows it across the top (rounded on a laptop). | |
| SP-04 | Look | Remove | Tap Remove under the logo | Back to the initials. | |
| SP-05 | Look | Admin removes | Admin, Shops, a live shop with a logo, "Remove logo and cover" | Both gone from the shop page. | |
| SP-06 | Trust | Badge | Open an approved shop | "Checked by Pluger" next to the name; demo shops do not show it. | |
| SP-07 | Stats | Card | Open a shop with reviews | Rating with reviews, orders delivered and followers; Follow changes the follower number. | |
| SP-08 | Share | Share | Tap the share button on a phone | The phone's share sheet with the shop link (on a laptop: "Link copied."). | |
| SP-09 | Products | Types and sort | A shop with products in 2 types | Chips "All" and each type filter the grid; the sort changes the order; the count updates. | |
| SP-10 | Products | Best seller and hearts | A shop where something sold | "Best seller" on that product; ♡ on each card saves it (logged out: goes to log in). | |
| SP-11 | Reviews | Breakdown | Reviews tab | The score, stars, and a 5-to-1 bar breakdown, then every review with the seller's answers. | |
| SP-12 | About | Trust and review | About tab | Checked / rating / delivered strip, the about text, and "What buyers say" with the best review that has words. | |
| SP-13 | Look | Phone, laptop, dark | Open on a phone, a laptop and in Dark | Everything readable; the cover fills the width; the logo circle stands out in Dark. | |
| SP-14 | Look | Live strip | Open a shop without a cover photo | The cover shows a product picture, then a short advert line such as "Ready for every event", then the next picture and a different line, each line in a different font and colour (handwriting, italic, bold pink, tall capitals, typewriter), on a dark background with a soft gold glow, drifting slowly sideways in a loop; with "reduce motion" on it stays still. | |
| SP-15 | Reviews | Who wrote it | A buyer named "Thabo Mokoena" reviews a delivered order; open the shop | Under the products, below the stats card, "Reviews (n)" lists every review with "Thabo M.", the stars, "Verified buyer", the date, the words and any seller answer; the same name shows in the Reviews tab. | |
| SP-16 | Reviews | No name | A buyer with no name on their profile reviews | The review shows "A Pluger buyer"; their email is never shown. | |
| SP-17 | Reviews | Name required | On a delivered order, open "Rate the shop", pick stars, leave the name empty, press Send review | "Type your name." shows and nothing is sent. | |
| SP-18 | Reviews | Name shown | Type "thabo mokoena", pick stars, press Send review; open the shop page | The review shows "Thabo M."; the buyer's own order page shows the same name on their review; their profile name is filled in if it was empty. | |
| SP-19 | Look | Beauty lines | Open a shop selling beauty and care products (for example skincare or makeup) | The advert lines next to those products are beauty lines such as "Glow like you mean it" or "Your skin, your rules". | |
| SP-20 | Look | Men's lines | Open a shop with products marked for Men, or Men’s grooming | The advert lines next to those products are manly lines such as "Built for the bold" or "Sharp. Clean. Ready."; other products keep the everyday lines. | |
| SP-21 | Reviews | Choose what to review | Open a delivered order and its "Review this order" box | "What are you reviewing?" lists "The shop" (with the shop name) and each product bought in that order once; the stars and words only appear after choosing one. | |
| SP-22 | Reviews | Product review | Choose a product, pick stars, type a name and words, press Send review | The review shows in "Your reviews" as "Product review: <product>"; on that product's page the score and count show under the price and the review shows under "Product reviews" with the buyer's short name. It does not show among the shop reviews. | |
| SP-23 | Reviews | Shop review | Choose "The shop", review it | It shows on the shop page under the products and in the Reviews tab, not under any product. | |
| SP-24 | Reviews | Only what you bought | Try to review a product that was not in the order (database call) | Refused: "You did not buy this product in this order". | |
| SP-25 | Reviews | Under the picture | Open a product that has reviews, on a phone and a laptop | "Product reviews (n)" with the score shows right under the product picture (on a laptop, under the picture on the left); 3 reviews show, then "Show all n reviews" shows the rest. | |
| SP-26 | Admin | Low product reviews | A buyer leaves a 1 or 2 star product review; open Admin, Reports | The Reports tab count goes up by 1; "Product reviews to check" lists it with the product (a link), the shop, the stars, the buyer's short name and the words. | |
| SP-27 | Admin | Keep or hide | Press "Keep it" on one, "Hide review" on another | Both leave the list and the count drops; the hidden one disappears from the product page; under "Recent product reviews" it shows "hidden" and "Show it again" brings it back. If the buyer changes a kept review, it waits to be checked again. | |
| SP-28 | Look | Black and gold | Open Home, a shop and a product in Light and in Dark | Buttons, chips and the logo dot are gold with black text; links in Light are deep gold; no pink or volt left; focus rings are black in Light and gold in Dark; a shop without a logo shows gold initials on a black circle. | |
| SP-29 | Feature | Add a picture | Sell, Shop details, "Add picture or video", choose a JPG | "Picture saved" shows; on the shop page the picture sits to the right of the shop name on a laptop, under the about text on a phone. | |
| SP-30 | Feature | Add a video | Choose an MP4 under 1 minute and 25 MB | "Video saved"; on the shop page it plays on mute, loops, and has play controls; with "reduce motion" on it does not start by itself. | |
| SP-31 | Feature | Too long or too big | Choose a 40 MB video, then an AVI; and if a browser cannot preview a video, one over 1 minute | "Trim the video to 1 minute or less." / "That video is too big. Choose one under 25 MB." / "Choose an MP4, WebM or MOV video."; nothing uploads. | |
| SP-32 | Feature | Remove | Press Remove under the feature; and as an admin, "Remove logo and feature" in Admin, Shops | The space next to the shop name is gone (the page looks as before); admins see the picture or a small video player in the shop card. | |
| SP-33 | Look | No cover photo | Open Sell, Shop details, "How your shop page looks"; open any shop page | Only Logo and Feature picture or video can be added; there is no cover photo option. Every shop page starts with its moving products and advert lines. | |
| SP-34 | Edit | Photo editor | Add a feature picture | "Edit your picture" opens with a wide frame; Crop (drag, pinch, slide, Rotate turns it a quarter), Filters (6 with previews), Adjust (Light, Contrast, Colour, Reset); Done uploads exactly what was shown, Cancel uploads nothing. | |
| SP-35 | Edit | Product and logo photos | Add a product photo and a logo | The same editor opens with a square frame. | |
| SP-36 | Edit | Trim a video | Add a 90-second video | "Trim your video" shows frames with gold handles set to the first 60 seconds; moving the end past 60 seconds pulls the start along; Play plays only the kept part; Done uploads; the shop page loops only that part. | |
