# Sprint 7 test cases: app notifications and the safety circle

Run on the live app with two real phones (one Android with Chrome, one iPhone if you have one). `supabase/008_notifications.sql` is applied and the `push` and `notify` functions are deployed. Notifications don't work in the Claude preview (demo mode); it says so.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S7-01 | Turn on | Android | Profile, "Turn on notifications", Allow | "Notifications are on." The card now shows "Send me a test" and "Turn off on this phone". | |
| S7-02 | Turn on | Test | Tap "Send me a test" | Within seconds: "Pluger notifications are on". Tapping it opens Profile in Pluger. | |
| S7-03 | Turn on | Said no | Turn on, then tap Block / Don't allow | "Notifications were not allowed…"; the card says they are blocked and how to allow them. | |
| S7-04 | Turn on | iPhone in Safari | Open Pluger in Safari (not from the home screen), Profile | "On iPhone, add Pluger to your home screen first…" with the Share, Add to Home Screen steps. | |
| S7-05 | Turn on | iPhone from home screen | Add to Home Screen, open Pluger from the icon, Profile, turn on | iOS asks to allow notifications; then the test arrives like on Android. | |
| S7-06 | Turn off | This phone | Tap "Turn off on this phone", then "Send me a test" from another of your phones | This phone gets nothing; the card says off. | |
| S7-07 | Circle | Invite | Phone A: Run safe, Emergency contacts, Invite someone | A link (works once, 7 days), Copy, and "Send on WhatsApp" with "<name> added you as a safety contact on Pluger…". | |
| S7-08 | Circle | Accept | Phone B (another account) opens the link | "<A> wants you in their safety circle" and the 3 points; "Join <A>'s safety circle". After joining: "You're in <A>'s safety circle" and the notifications card. | |
| S7-09 | Circle | Signed out | Open the invite link while logged out | Log in first, then back to the invite. | |
| S7-10 | Circle | Used link | Phone C opens the same link | "This invite link was already used. Ask for a new one." | |
| S7-11 | Circle | Own link | Phone A opens its own link | "This is your own invite. Send it to someone you trust." | |
| S7-12 | Circle | Lists | Phone A, Emergency contacts | "Safety circle (1 of 5)": B, "Gets an app alert" (or "Notifications not on yet" if B hasn't turned them on). Phone B: "Circles you're in: A". | |
| S7-13 | Circle | Full | Invite and accept 5 people | "That's the most (5)…" instead of Invite. | |
| S7-14 | SOS | Before pressing | Phone A shares a run | "Alerts your buddy and B…" under SOS. | |
| S7-15 | SOS | Alert | Phone A presses SOS; phone B locked in a pocket | Phone B buzzes with "SOS from <A>", which stays on screen; tapping opens the live map with the red SOS alert. Phone A shows "Alerted B on Pluger." | |
| S7-16 | SOS | Nobody can get it | B turns notifications off; A presses SOS again | "Nobody in your circle has notifications on…" and the Text button (if A has phone contacts). | |
| S7-17 | Circle | Remove and leave | A removes B; or B taps Leave | The link is gone on both phones; B gets no more SOS alerts. | |
| S7-18 | Orders | New order | Pay for a product from your own shop's account on another phone | The seller's phone: "New order PL-…"; tapping opens Orders to send. | |
| S7-19 | Orders | On its way | Seller adds tracking | Buyer's phone: "Your <shop> order is on its way" with courier and tracking. | |
| S7-20 | Orders | Problem | Buyer reports a problem | Seller's phone: "Problem reported on order PL-…". | |
| S7-21 | Crews | Join | Someone joins your crew | "A new runner joined <crew>" with the new total, never the name. | |
| S7-22 | Privacy | Download | Profile, Download my information | Includes `safety_circle` (names of people in your circle and circles you're in). | |
| S7-23 | Privacy | Delete account | Delete an account that is in circles and has notifications on | Its phones, circles and invites are gone (check in the database). | |
| S7-24 | Shared phone | Switch accounts | Turn notifications on as A, log out, log in as B on the same phone, turn on | Notifications for this phone now go to B only. | |
