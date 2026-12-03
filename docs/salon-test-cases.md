# Salons: book a service, monthly advert plans (Sprint 12, 4 Dec)

Demo: Nandi's Hair Lounge (Premium, closed Sunday and Monday) and Kasi Cuts Barbershop (Featured), both in Soweto.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| SL-01 | Home | Premium banner and salons | Open Home | A black and gold "Advert · Salon" banner for a Premium salon with its offer and "Book a time"; "Salons near you" lists Premium, then Featured, then Basic salons, each with a badge, town and today's hours. | |
| SL-02 | Salon page | Services tab | Open Nandi's Hair Lounge | "Salon · Soweto · Open today …", a "Premium salon" badge; the Services tab opens first with the weekly offer, type chips and each service's time, note, price and Book; "How booking works" says booking is free and you pay at the salon. | |
| SL-03 | Book | Choose stylist, day, time | Press Book on Knotless braids | Stylists (Anyone, Nandi, Palesa, Zinhle), only open days, times every 30 minutes that end by closing; taken times crossed out; the button reads "Book · Sat 5 Dec, 09:00". | |
| SL-04 | Book | Signed out | Open a Book screen signed out | Times show; the button says "Log in to book" and brings you back after logging in. | |
| SL-05 | Book | Confirmed | Book a time | "You're booked" with a black booking card (date, time, stylist, salon, pay at the salon), Add to calendar (.ics), Directions, Call the salon, Salon page; free to cancel until 24 hours before. | |
| SL-06 | Book | Same time taken | Two clients book the last free stylist at the same time | The second sees "Someone just booked that time. Choose another" and the times reload. | |
| SL-07 | Book | Rules | Book within the hour, more than 14 days ahead, at 09:15, or a closed day (database call) | Refused with a clear reason; your own salon: "You can't book your own salon". | |
| SL-08 | My bookings | List and reminder | Open My bookings (menu) the day before | "Tomorrow at 09:00 …" reminder at the top (also on Home); Coming up, and Past and cancelled. | |
| SL-09 | Cancel | Client | Cancel more than 24 hours before; then try within 24 hours | First: cancelled. Within 24 hours there is no Cancel button and the database says to call the salon on its number. | |
| SL-10 | No-shows | Two missed bookings | The salon marks a client "Didn't come" twice in 90 days, then the client books again | "You missed 2 bookings at this salon without cancelling, so you can book here again from …" (30 days after the last). | |
| SL-11 | Salon | Apply as a salon | Sell, apply to sell: answer "Is your shop a salon?" Yes | The question is required ("Choose whether your shop is a salon."); Yes shows that salons go live once they pay a monthly advert fee chosen by Pluger. After applying: Salon set-up, Advert fee and Preview your salon page cards while waiting; no "Is your shop a salon?" card on an existing shop's Sell page. | |
| SL-12 | Salon | Services, stylists, hours | Salon set-up: add, change, hide and remove a service; add and remove a stylist; change hours | Saved; hidden services don't show to clients; with no stylists one client is booked at a time; closing must be after opening. | |
| SL-13 | Salon | Bookings by day | Sell, Bookings | Today, next 7 days and plan; day chips with counts; each booking with time, client, service, stylist, note; Arrived / Didn't come from an hour before; Cancel earlier. | |
| SL-14 | Salon | Block a time | Block 12:00 for 1 hour, whole salon | Shows as Blocked; clients can't book over it; Remove takes it away. | |
| SL-15 | Plan | Admin chooses, salon pays | Admin, Money, Salon plans: choose Featured for the salon, Set plan | The salon's Advert fee page shows the plans (read-only) with "Chosen for you" on Featured and "Next: pay for Featured (R…)"; after paying (Mark paid, or Pay (test)) it is Active for a month. | |
| SL-16 | Plan | Can't go live unpaid | Admin approves a salon that hasn't paid | Approve is greyed out with "it can only go live once its advert fee is paid"; the database refuses too. After Mark paid, Approve works and the salon goes live. Shops (not salons) need no fee. | |
| SL-17 | Plan | Spots per city | Admin sets Premium when the city is full | "Premium is full in Soweto (3 salons)". Owners can't choose or change their own plan or turn a shop into a salon (database refuses); admins can. | |
| SL-18 | Plan | Unpaid | Let the plan run out | 3 days' grace ("Unpaid"), then Paused: no advert, no Book buttons; the page, reviews and old bookings stay. | |
| SL-19 | Plan | Weekly offer | Premium salon posts an offer, then another the same week | First shows on the salon page and Home banner; second: "One offer a week: you can post a new one from …". | |
| SL-20 | Admin | Prices and paying | Admin, Money, Salon plans | Counts per plan; set Basic/Featured/Premium prices and spots per city; each salon with its plan, paid-until date and "Mark paid" (adds a month); salons already paying keep their price for 30 days after a change. | |
| SL-21 | Search | Salon words | Search "braids" or "fade" | Matching salons show above products, Premium first. | |
| SL-22 | Privacy | Who sees bookings | A client opens another client's booking (database call) | Not shown: clients see only their own; salons see only theirs. | |
| SL-23 | Apply | Prove the salon space | Apply to sell, answer Yes, salon | The third box changes to "Photo or video of your salon" (work space, chairs and tools, with a "Pluger" note); it takes a photo or an MP4, WebM or MOV video up to 25 MB, with a preview. Without it: "Add a photo or short video of your salon…"; a video over 25 MB: "Keep the video under 25 MB". Choosing No, a shop changes it back to "Photo of your products". | |
| SL-24 | Admin | Watch the salon video | Admin, Shops, a salon application | The third proof shows as "Salon space + note" and plays the video (or opens the photo); it is deleted with the other proof once the shop is approved or declined. | |
