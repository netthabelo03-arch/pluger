# Sprint 12 (3 Dec, evening): sizes, options, prize minimum, Run safe changes

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S12-01 | Sizes | Seller, clothing | Sell, Add a product, Category Clothing | "Sizes you have" shows XS to 5XL and One size; "Select all"; saving without a size shows "Choose the sizes you have." | |
| S12-02 | Sizes | Seller, shoes | Category Shoes | UK 3 to UK 13 to tap; at least one required. | |
| S12-03 | Options | Seller, beauty | Category Beauty & care, "What do buyers choose?" Shade, type "Ivory, Sand, Caramel" | Saved; "No choices (one product)" also allowed; Size shows 30 ml to 500 ml shortcuts. | |
| S12-04 | Sizes | Buyer must choose | Open a shoe, press Add to bag without a size | "Choose a size first."; after tapping UK 8 the button says "Add 1 (size UK 8) to bag". | |
| S12-05 | Sizes | Two sizes | Add UK 8 and UK 9 | The bag shows two lines, "Size: UK 8" and "Size: UK 9", each with its own quantity and Remove; together they never go over the stock. | |
| S12-06 | Sizes | Order | Check out and open the order (buyer) and Orders to send (seller) | Each line shows "Size: UK 8"; the seller sees which size to send. | |
| S12-07 | Sizes | Database | Order without a size, or a size not listed (database call) | Refused: "Choose a size for …" / "Size XL is not available for …". | |
| S12-08 | Studio | Prize minimum | Admin, Money, Studio prizes | "Minimum prize (R)" shows 250.00; a winner whose 1.5% is under R250 gets R250; "Change prize" edits an unpaid prize; designers see "(at least R250)". | |
| S12-09 | Shop page | No reviews under products | Open a shop with reviews | Under the products: the products and the stats card only; reviews are in the Reviews tab. | |
| S12-10 | Run safe | Name | Open Run safe and start sharing | "Share my location" card and screen title; while sharing: "Sharing my location". | |
| S12-11 | Run safe | SOS beside Start a run | On a phone tap SOS beside Start a run, then again within 4 seconds | First tap: "Tap again"; second: sharing starts (if not already) and SOS turns on; the SOS on the sharing screen still works. | |
| S12-12 | Run safe | Desktop | Open Run safe and My activity on a laptop | Start a run and its SOS are hidden; "My past runs" shows. | |
| S12-13 | Shop page | No stats card | Open a shop page and scroll under the products | No rating / delivered / followers box under the products. | |
| S12-14 | Photos | Four sides | Sell, Add a product | Four slots: Front (Required), Back, Left side, Right side (Optional). Saving without a front shows "Add a photo of the front of the product."; each slot crops on its own and has Change and ×. | |
| S12-15 | Photos | Only the front | Add only a front photo and save | Saved; the product page shows one photo with no arrows or dots. | |
| S12-16 | Photos | Buyer scrolls | Open a product with 3 photos on a phone, then a laptop | Phone: swipe left and right between photos; the dots and "Back · 2 of 3" follow. Laptop: ‹ and › arrows, the dots, and the arrow keys move between photos. | |
| S12-17 | Stock per size | Seller enters counts | Sell, Add a product, Shoes, tap UK 6, UK 7, UK 8 | "How many you have in each size" shows a box for each; the single stock box hides; "Total: N in stock" adds them up. | |
| S12-18 | Stock per size | Missing count | Leave the UK 7 box empty and save | "Enter how many you have in size UK 7, as a whole number (0 if none)."; that box turns red; nothing saved. | |
| S12-19 | Stock per size | Sold-out size | Save UK 6 = 0, open the product as a buyer | UK 6 is crossed out and cannot be tapped; other sizes can. | |
| S12-20 | Stock per size | Limit per size | Pick a size with 2 left, try to add 3 | The quantity stops at 2; the label says "(only 2 left)". | |
| S12-21 | Stock per size | Order and refund | Order 2 of UK 8, then an admin refunds it | After the order UK 8 goes down by 2 (Sell list shows each size's count); after the refund it goes back up by 2. | |
| S12-22 | Stock per size | Database | Order more of a size than is left (database call) | Refused: "Only 1 of … left in size S". | |
| S12-23 | Stock per size | Older product | Edit a shoe saved before this change | The old count is in the first size's box; the seller splits it across the sizes and saves. | |
| S12-24 | Add to bag | Pop-up | Open a shoe, choose UK 8, press Add 1 (size UK 8) to bag | A pop-up shows "Added to your bag", the product, "Size UK 8 · 1 added · N in your bag", View bag and ×; the Bag tab count goes up. It goes by itself after 5 seconds, when × is pressed, or when you leave the page. | |
| S12-25 | Add to bag | Button clears | Right after adding | The size is no longer selected ("Size: choose one"), the quantity is back to 1 and the button reads "Add 1 to bag · R…", ready for another size. | |
| S12-26 | Add to bag | Laptop | Same on a laptop | The pop-up sits bottom right, above the bottom bar, without covering it. | |
| S12-27 | Sizes | Unselect a size | On a product, tap S, then tap S again | First tap selects S ("Size: S"); second tap unselects it ("Size: choose one", button "Add 1 to bag"). | |
| S12-28 | Photos | All photos on a phone | Open a product with 4 photos on a phone | Small pictures of every photo show under the big one; tapping one shows it big (gold border on the one showing); the ‹ › arrows also show on phones; swiping still works. | |
| S12-29 | Photos | Whole photo kept | Sell, Add a product, add a tall (portrait) photo of a person wearing the product | The editor opens showing the whole photo, head to feet, with white at the sides; saving keeps the whole photo. "Fill the square" still crops if the seller wants. | |
| S12-30 | Run safe | SOS after starting a run | Open Run safe and My activity, then press Start a run, then Start | No SOS in the My activity card or on My activity; on the run screen SOS appears once Start is pressed, under Pause and Finish; two taps open Share my location with SOS on. | |
