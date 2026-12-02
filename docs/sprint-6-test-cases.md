# Sprint 6 test cases: Run safe upgrades

Run in demo mode first, then on the live app on real phones, outdoors (`supabase/007_run_safe.sql` is applied). SOS texts from Pluger itself need BulkSMS (see the README); until then SOS opens a ready-made text on the runner's phone. Use your own numbers as emergency contacts while testing.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S6-01 | Emergency contacts | Open | Run safe, tap "Emergency contacts for SOS" | Signed out: Log in first. Signed in: the contacts screen with "No contacts yet" and the add form. | |
| S6-02 | Emergency contacts | Checks | Add with no name; with 011 123 4567; then Mom, 082 123 4567; then Mom again with +27 82 123 4567 | "Enter their name…"; "Enter a South African cell number…"; Mom is saved as 082 123 4567; "This number is already one of your contacts." | |
| S6-03 | Emergency contacts | At most 3 | Add 3 contacts | The form is replaced by "That's the most (3). Remove one to add someone else." | |
| S6-04 | Emergency contacts | Remove | Tap Remove on one | It disappears; the form comes back. | |
| S6-05 | Emergency contacts | Private | Live: log in as another account and open the contacts screen | Only that account's own contacts (none). | |
| S6-06 | SOS | Before pressing | Start sharing a run with contacts saved | Under SOS: "Alerts your buddy and texts Mom. It doesn't call emergency services." | |
| S6-07 | SOS | Text from the phone | Press SOS (SMS not switched on) | Red box: "Tap to send them your live location from your phone:" and a "Text Mom" button. Tapping it opens Messages with the number(s) and "SOS from <name> (Pluger). Live location: <buddy link>…". Works on iPhone and Android. | |
| S6-08 | SOS | No contacts | Remove all contacts, share, press SOS | "Add emergency contacts so SOS can text them" link instead of the Text button. | |
| S6-09 | SOS | Text from Pluger | After BulkSMS is set up and sms_on is true: press SOS | "Texted Mom." Mom receives the SMS within a minute, and the link opens the buddy map. | |
| S6-10 | SOS | Limits | Press SOS off and on 3 times in one share | Only 2 texts are sent; the third time shows the "Text from your phone" button. | |
| S6-11 | SOS | Text received | Open the link from the SOS text on another phone | The buddy page shows the red SOS alert and the map. | |
| S6-12 | Near me | Sort | Run safe, tap Near me, allow location | "Near me ✓"; crews and routes are nearest first with "… km away" / "start … away"; items without a place come last. "Your location stays on this phone." | |
| S6-13 | Near me | Blocked | Block location for the site, tap Near me | "Location is blocked. Allow it for Pluger in your browser settings." The list is unchanged. | |
| S6-14 | Near me | Off | Tap "Near me ✓" again | Back to the normal order, no distances. | |
| S6-15 | Start a crew | Meeting point required | Fill everything except "Where you meet", tap Start crew | "Say exactly where you meet, like "Zoo Lake main gate"." | |
| S6-16 | Start a crew | Pin | At the meeting place, tap "Pin the meeting place (I'm there now)" | "Pinned. Check it on the map" (opens the spot in Google Maps); "Remove pin" appears. | |
| S6-17 | Crew list | Meeting point and directions | Look at the new crew | "Meet: <place>", a Directions link (Google Maps walking directions) and "Add to calendar". | |
| S6-18 | Calendar | Reminder | Tap "Add to calendar" on a Tue and Sat crew | A .ics file opens in the phone's calendar: "Run: <crew>", repeats every Tuesday and Saturday at the crew's time, location = meeting point, reminder 1 hour before. | |
| S6-19 | Add a route | Pin the start | At the start of a route, tap "Pin the start (I'm there now)", then Add route | The route shows "Directions to the start". | |
| S6-20 | Places | Outside South Africa | Using a VPN or browser location override outside South Africa, tap a Pin button | "That location is outside South Africa." Nothing is pinned. | |
| S6-21 | Crew join message | Email | After Resend is set up: another account joins your crew | You get "A new runner joined <crew>" with the new total, never the person's name. | |
| S6-22 | Problem message | Email | After Resend is set up: a buyer reports a problem | The shop gets "A buyer reported a problem with order PL-…". | |
| S6-23 | My information | Contacts included | Profile, Download my information | The file includes `emergency_contacts`. | |
| S6-24 | Delete my account | Contacts removed | Delete an account that had contacts | The contacts are gone (admin check in the database). | |
| S6-25 | Phone and laptop | Layout | Open Run safe, contacts and the SOS screen on a phone and a laptop | Everything fits; buttons are easy to tap. | |
