# Sprint 15 test cases: adverts for social media

Merged to main on 5 Dec 2026. `supabase/053_adverts.sql` is applied. Adverts stay offline until an admin presses “Put adverts online”.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S15-01 | Admin switch | Adverts are offline to start | As a seller open My shop, then #/sell/advert | No “Make an advert” card. The page says “Adverts are not open yet.” | |
| S15-02 | Admin switch | Admin puts adverts online | Admin › Launch, press “Put adverts online”, then “Put online” | The section reads “Shop adverts are online” with “Take adverts offline”. Cancel in the pop-up changes nothing | |
| S15-03 | Admin switch | Only admins | As a seller open Admin › Launch | “Admins only” | |
| S15-04 | Admin to-do | Short web address | Admin › Launch, look at the to-do list | “Get a short Pluger web address (a domain) to print on shop adverts…” is listed | |
| S15-05 | Owner | Card on My shop and My salon | With adverts online open My shop and My salon | “Make an advert · A picture to post on social media” on both | |
| S15-06 | Owner | Shop not approved | As the owner of a shop waiting for approval open #/sell/advert | “Your shop must be approved before you can make an advert.” | |
| S15-07 | Owner | A product | Choose “A product”, pick one | The advert shows the product’s photo, name and price, the shop’s badge, the town, “Checked by Pluger” and the Pluger mark | |
| S15-08 | Owner | My shop | Choose “My shop” | The advert shows the shop name, the first sentence of its About and a product photo. A salon’s button reads “Book on Pluger” | |
| S15-09 | Owner | Weekly special | With a special running, open Make an advert | “Weekly special” is offered and chosen. The advert shows the percent off, the special price and the old price struck through, and “Ends Sunday 23:59”. With no special running the choice is not offered | |
| S15-10 | Owner | Three looks | Tap Studio, Black and gold, Bold | The picture is redrawn in each look within a second or two | |
| S15-11 | Owner | Two shapes | Tap Square post, then Story / Status | Square is 1080 × 1080; story is 1080 × 1920 and nothing is cut off or overlapping | |
| S15-12 | Owner | Own words | Type “Made in Soweto” | Shown big on the advert. More than 20 letters cannot be typed. Left empty, Pluger chooses (“New in”, “Shop local”, “Weekly special”) | |
| S15-13 | Owner | Long names and prices | Advertise a product with a long name and a price such as R12 499.99 | The name wraps and the price shrinks to fit; nothing runs off the picture | |
| S15-14 | Owner | Save picture | Press Save picture | A PNG named `pluger-<shop>-square.png` or `-story.png` downloads and opens as the advert shown | |
| S15-15 | Owner | Share | On a phone press Share | The phone’s share sheet opens with the picture and the words. On a browser that cannot share pictures: “Use Save picture, then post it from your gallery or computer.” | |
| S15-16 | Owner | Words that go with it | Look at “Goes with the picture”, press Copy the words | The words name the shop, the product and price, and end with the link to the shop. The link has only the site address and `#/shop/<id>` | |
| S15-17 | Owner | Product with no photo | Advertise a product that has no photo | The advert is made with words only | |
| S15-18 | Free | No charge | Make ten adverts | No payment is asked and there is no limit | |
| S15-19 | Privacy | Nothing is stored | Make an advert, then look at the shop page and Admin | Nothing new is saved in Pluger: the picture exists only on the phone | |
| S15-20 | Dark mode | The form in dark mode | Switch to Dark and open Make an advert | The form is readable; the advert keeps its own colours | |
