# Sprint 32 test cases: controls on the phone's own lock screen

Merged 8 Dec 2026. No database change.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S32-01 | Lock screen | Pluger Run appears there | 1. Start a run. 2. Lock the phone. | The phone's lock screen shows Pluger Run with the distance and time. | Pass (desktop browser, real media session); not run on a phone |
| S32-02 | Lock screen | The numbers keep up | 1. Run a few hundred metres. | The lock screen reads "0.59 km · 0:03" and keeps changing. | Pass (desktop browser) |
| S32-03 | Lock screen | Pause and resume | 1. Press pause on the lock screen. 2. Press play. | The run pauses and the lock screen reads "Paused · 0.59 km"; play resumes it. | Pass (desktop browser) |
| S32-04 | Lock screen | Stop ends the run | 1. Press stop. | The run ends and saves, and the app opens the run's page. | Pass (desktop browser) |
| S32-05 | Lock screen | Previous track speaks the stats | 1. Press previous track. | The phone says "0.59 kilometres. Time, 0:04. Pace, 0:06 per kilometre." | Pass (desktop browser) |
| S32-06 | Lock screen | SOS needs two presses | 1. Press next track once. 2. Press it again. | The first says "Press again for S O S"; the second opens the SOS screen with the alert armed. | Pass (desktop browser) |
| S32-07 | Lock screen | The buttons are given back | 1. End the run. | Pluger Run disappears from the lock screen and the silent loop stops. | Pass (desktop browser) |
| S32-08 | Switch | It can be turned off | 1. Turn "Controls on my phone's lock screen" off. 2. Start a run. | Nothing appears on the lock screen; the run still records. | Pass (demo copy) |
| S32-09 | Switch | It can be turned on mid-run | 1. With a run going, turn the switch on. | Pluger Run appears on the lock screen at once. | Pass (demo copy) |
| S32-10 | Switch | It is remembered | 1. Turn it off, reload. | It is still off. | Pass (demo copy) |
| S32-11 | Older phone | A phone without these controls | 1. Open on a browser with no media session. | The run records as usual, with nothing on the lock screen. | Pass (unit test) |
| S32-12 | Start screen | Three switches, each used once | 1. Open Start a run. | Voice coach, Lock the screen while I run, Controls on my phone's lock screen. No id appears twice on the page. | Pass (demo copy) |
| S32-16 | Holding | No copy or select menu | 1. Hold End, SOS or any button on the phone. | Nothing is selected and no "Copy / Select all" menu appears; the hold does its job. | Pass (demo copy, touch phone profile) |
| S32-13 | Real phone, Android | GPS with the screen off | 1. Start a run, lock the phone, walk 1 km, unlock. | The controls work from the lock screen and the whole kilometre is recorded. | Not run (needs a real phone) |
| S32-14 | Real phone, iPhone | GPS with the screen off | 1. The same on an iPhone. | The controls appear; the distance may stop while the screen is off and carry on when the phone is woken. | Not run (needs a real phone) |
| S32-15 | Real phone | Music | 1. Play music, then start a run. | Pluger Run takes the lock screen; the music may pause. Turning the switch off gives the lock screen back to the music. | Not run (needs a real phone) |
| S32-17 | Defect | The silent loop was refused | 1. Start a run. 2. Look at the browser console. | No "Loading media … was blocked" error: the loop plays from a blob address, which Pluger's security policy allows. | Pass (demo copy) |
| S32-18 | Defect | The loop is long enough to show | 1. Read the loop's length. | 10 seconds. Phones hide the lock screen player for anything under about 5 seconds. | Pass (unit test) |
| S32-19 | Defect | The loop starts on the tap | 1. Tap Start. 2. Wait out the 5-second countdown. | The loop starts on the tap, not after the countdown, so the phone does not refuse it; one player is used, not two. | Pass (demo copy, normal autoplay rules) |
| S32-20 | Defect | The lock screen icon | 1. Start a run. 2. Read the card's picture address. | `icons/run-192.png` and `icons/run-512.png` from the shop folder, not `run/icons/…`, which was not there, so the card had no icon. | Pass (demo copy) |
| S32-21 | Start screen | It says what the lock screen is doing | 1. Start a run. | A line under the switch: "Your phone's lock screen is showing this run now." | Pass (demo copy) |
| S32-22 | Score card | The new mark | 1. Open a finished run. 2. Look at the score card picture. | The Pluger Run mark (the pin-plug with the heartbeat and the P), the same as the app's icon, not the old gold dot. | Pass (drawn and looked at) |
| S32-23 | iPhone | The card looks like a run | 1. Start a run on an iPhone. 2. Lock the phone. | The card's picture is the Pluger Run card: the mark, the distance in gold and the minutes — not a blank song cover. | Not run (needs a real iPhone) |
| S32-24 | iPhone | No song's sliding bar | 1. Look at the card while running. | The run is given as live, so no bar slides through a ten-second loop. | Not run (needs a real iPhone) |
| S32-25 | Lock screen | Paused is on the picture | 1. Pause from the lock screen. | The picture says PAUSED in gold. | Pass (drawn and looked at) |
| S32-26 | Battery | The picture is not redrawn every second | 1. Run for a minute. | It is drawn again only when the tenth of a kilometre or the minute changes. | Pass (unit test) |

## Back to a run, and the Run safe sweep (8 Dec 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S32-27 | Back to a run | Pluger Run opens on the run | 1. Start a run. 2. Close the app. 3. Open Pluger Run again. | It opens on the run screen, not on Run safe home. | Pass (demo copy, iPhone profile) |
| S32-28 | Back to a run | The shop leads back | 1. With a run recording, open the Pluger shop. | A black strip at the top: "A run is recording · 4.21 km so far · Back to your run ›", which opens the run in Pluger Run. | Pass (demo copy) |
| S32-29 | Back to a run | Other Run screens lead back | 1. With a run recording, open My shoes. | The same strip, going to the run screen. | Pass (demo copy) |
| S32-30 | Back to a run | Not on the run screen itself | 1. Open the run screen. | No strip. | Pass (demo copy) |
| S32-31 | Back to a run | An abandoned run is not one in progress | 1. Leave a draft untouched for over 2 hours. 2. Open the shop. | No strip: the run was abandoned, not paused. | Pass (demo copy) |
| S32-32 | Notifications | A Run safe notification opens Pluger Run | 1. Tap a crew, SOS or live-location notification. | Pluger Run opens at that screen. Before this, every notification opened the shop. | Pass (unit test) |
| S32-33 | Notifications | The right icon | 1. Look at a Run safe notification. | The Pluger Run icon, not the shop bag. | Pass (unit test) |
| S32-34 | Notifications | Turning them on in Pluger Run | 1. Turn notifications on in the Run app. | The worker registers. Before this it asked for run/sw.js, which is not there, so it failed. | Pass (unit test) |
| S32-35 | Run safe sweep | Every screen, signed out | 1. Open each of the 19 Run app addresses signed out. | Run safe, sign in, sign up, forgot, terms and privacy show; the rest send the person to Log in. No console errors on any of them. | Pass (demo copy, iPhone profile) |
| S32-36 | Run safe sweep | Every screen, signed in | 1. The same signed in. | Run safe, Run, My activity, Scoreboard, My shoes, Emergency contacts, Profile and Share my location all show; sign in, sign up and forgot go to home; shop addresses (bag, orders, search) go to home. No console errors. | Pass (demo copy, iPhone profile) |
| S32-37 | Back to a run | The phone opens the shop | 1. With a run recording, open the Pluger shop (what an iPhone does from the lock screen). | It does not stay on the shop: it opens Pluger Run on the run screen. | Pass (demo copy, iPhone profile) |
| S32-38 | Back to a run | Choosing the shop is respected | 1. With a run recording, tap "Pluger shop" in the Run app's menu. | The shop opens and stays open, with the strip back to the run. The mark is taken out of the address. | Pass (demo copy) |
| S32-39 | Back to a run | The choice lasts the whole visit | 1. After that, open the shop again in the same tab. | It stays on the shop: the runner is not sent away twice. | Pass (demo copy) |
| S32-40 | Back to a run | A shop link is never hijacked | 1. With a run recording, open a shop address such as My orders. | It opens that screen, not the run. Only a bare open of the shop hands over. | Pass (demo copy) |
| S32-41 | Back to a run | No run, no handover | 1. With no run going, open the shop. | The shop, as always. | Pass (demo copy) |
| S32-42 | Back to a run | The handover is immediate | 1. With a run recording, open the Pluger shop. 2. Read the address 200 ms later. | Already `/run/#/run/record`: the handover runs before the app, the session or any file loads. | Pass (demo copy, iPhone profile) |
| S32-43 | Back to a run | Pluger Run, bare open | 1. With a run recording, open Pluger Run. 2. Read the address 200 ms later. | Already `#/run/record`, and the Run screen shows. | Pass (demo copy, iPhone profile) |
| S32-44 | Back to a run | Signed out | 1. The same with nobody signed in. | It still goes to Pluger Run, which asks the person to log in. | Pass (demo copy) |

