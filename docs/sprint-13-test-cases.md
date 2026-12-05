# Sprint 13 test cases: weekly specials

Merged to main on 5 Dec 2026. `supabase/052_weekly_special.sql` is applied. Weekly specials stay offline until an admin presses “Put weekly specials online”.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S13-01 | Admin switch | Specials are offline to start | As a seller open My shop. Open #/sell/special | No “Weekly special” card on My shop. The page says “Weekly specials are not open yet.” | |
| S13-02 | Admin switch | Admin puts specials online | As admin open Admin › Launch. Press “Put weekly specials online”, then “Put online” in the pop-up | The section now reads “Weekly specials are online” with the button “Take weekly specials offline” | |
| S13-03 | Admin switch | Cancel the pop-up | Press “Put weekly specials online”, then Cancel | Nothing changes; specials stay offline | |
| S13-04 | Admin switch | Only admins | Log in as a seller and open Admin › Launch | “Admins only”. A seller cannot switch specials on | |
| S13-05 | Admin switch | Take specials offline | With a special running, press “Take weekly specials offline” and confirm. Open that shop as a buyer | The poster is gone and every price is normal. Switch back on: the special shows again until Sunday | |
| S13-06 | Owner | Card on My shop and My salon | With specials online, open My shop (a shop) and My salon (a salon) | A “Weekly special” card on both, opening “This week’s special” | |
| S13-07 | Owner | Shop not approved | As the owner of a shop waiting for approval open #/sell/special | “Your shop must be approved before you can run a special.” | |
| S13-08 | Owner | Percent must be 5 to 70 | Type 4, 71, 12.5 and “abc” in the percent box and press Start the special | Each time: “Enter a whole number from 5 to 70.” Nothing is saved | |
| S13-09 | Owner | Percent chips | Tap 10%, 20%, 30%, 40%, 50% | The box shows the number, the list shows the new special prices, the earnings box and the preview change | |
| S13-10 | Owner | Everything | Choose Everything, 30%, Start the special | Every product (and every paid service of a salon) is 30% off | |
| S13-11 | Owner | I choose | Choose “I choose”, tick two products, Start the special | Only those two are on special; the rest stay at normal price | |
| S13-12 | Owner | I choose with nothing ticked | Choose “I choose”, tick nothing, Start the special | “Tick at least one, or choose Everything.” | |
| S13-13 | Owner | Poster photo | Choose a tall photo. Save. Open the shop page | The photo fills the middle of the poster. With no photo, a photo of a product on special is used; with none at all, the poster shows the words only | |
| S13-14 | Owner | Words on the poster | Type “Summer drop” on the left and “Braids all week” on the right | The poster shows them, left in red. Left empty shows “Weekly special”; right empty shows “30% off is live”. More than 24 letters cannot be typed | |
| S13-15 | Owner | This week | On a Thursday choose This week and start | Runs from now until Sunday 23:59. The message reads “Your special is running: 30% off, 3 days … left.” | |
| S13-16 | Owner | Next week | Choose Next week and start | Nothing changes for buyers now. From Monday 00:00 the special shows, until the next Sunday 23:59 | |
| S13-17 | Owner | What you earn | Look at the earnings box at 30% on a R280 product | Special price R196.00, commission (14%) R27.44, You get R168.56, and what the normal price pays | |
| S13-18 | Owner | Change a running special | Open #/sell/special again, change 30% to 40%, Save changes | Prices change at once; it still ends on the same Sunday | |
| S13-19 | Owner | End the special now | Press “End the special now”, confirm | Prices go back at once and the poster comes off the page. Cancel leaves it running | |
| S13-20 | Buyer | Poster on the shop page (phone) | Open a shop that is on special, on a phone | A full-width poster on top: the shop’s name badge, the dates and time left, the photo in the middle, the red line on the left, the black line on the right, “Ends Sunday 23:59” and how many are on special | |
| S13-21 | Buyer | Poster on a PC | Open the same shop on a PC | The same poster, wide, with the words each side of the photo | |
| S13-22 | Buyer | On special this week | Look under the poster | “On special this week” with up to four products, each with the special price in red, the normal price struck through and a “−30%” tag | |
| S13-23 | Buyer | Product cards everywhere | Open Home, Search and Saved | A product on special shows the special price, the struck normal price and the tag wherever it is listed | |
| S13-24 | Buyer | Product page | Open a product on special | Special price in red, normal price struck through, “−30% this week”. The button reads “Add 1 to bag · <special price>” | |
| S13-25 | Buyer | Bag and checkout | Add it to the bag and open Checkout | The bag total and the Pay button use the special price | |
| S13-26 | Buyer | The order is charged the special price | Pay. Open the order, and as the seller open Orders to send and Wallet | The order line, the total, the commission (14% of the special price) and what the seller earns all use the special price | |
| S13-27 | Buyer | A special that ended while the item was in the bag | Add on Sunday, pay on Monday | The bag and the order use the normal price | |
| S13-28 | Buyer | Salon services on special | Open a salon whose services are on special | Each service on special shows “From R440” in red, the normal “R550” struck through and “−20% this week”. A line under the poster names the services | |
| S13-29 | Buyer | Booking at the special price | Book a service on special with an add-on, and as a private session | The total is the service and add-on less the percent, plus the full private-session fee. The booking card shows that price | |
| S13-30 | Buyer | Free services | Put Everything on special at a salon with a free consultation | The free service shows “Free” with no tag | |
| S13-31 | Home | On special this week | With two shops on special open Home | A row “On special this week” with a small poster for each; tapping one opens the shop. With none on special the row is not shown | |
| S13-32 | Ends by itself | Sunday night | Leave a special running past Sunday 23:59 | On Monday the poster, the row, the tags and the special prices are gone without anyone doing anything | |
| S13-33 | Seller’s own screens | Normal prices when editing | With a special running open My products and edit a product | The edit screen shows the normal price, not the special price | |
| S13-34 | Dark mode | Poster in dark mode | Switch to Dark and open a shop on special | The poster keeps its light studio look; special prices on the page stay readable | |
| S13-35 | Tidy pages | Weekly special button on the shop page | Open a shop on special | Only a red button shows: “Weekly special · 30% off” with the time left. The poster and the items are not shown yet | |
| S13-36 | Tidy pages | Open and close | Tap the button, then tap it again | The poster and “On special this week” open under it; the arrow turns down. Tapping again closes them | |
| S13-37 | Tidy pages | Home button | With shops on special open Home | One button “On special this week · 2 shops · ends Sunday 23:59”. Tapping it shows the small posters; tapping again hides them. With nothing on special there is no button | |
