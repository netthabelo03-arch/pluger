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
