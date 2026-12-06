# Sprint 17 test cases: Pluger Run (Run safe as an app by itself)

Merged to main on 6 Dec 2026; `supabase/055_shoe_worn.sql` is applied. Nothing in the shop links to it. The app is at `<site>/run/`. Do every case on an iPhone (Safari) and on an Android phone (Chrome).

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S17-01 | Open | The Run app opens | Open `<site>/run/` in the phone’s browser | The page title is “Pluger Run”. Home is Run safe (no shop, no “Local brands”). Tabs: Run, My runs, Shoes, SOS, Profile | |
| S17-02 | Install (iPhone) | Steps are shown | Open it in Safari on an iPhone | A card “Put Pluger Run on your iPhone” with three steps: the three dots (•••) then Share (or the Share button on an older iPhone), Add to Home Screen, Add | |
| S17-03 | Install (iPhone) | Add to Home Screen | Follow the steps | A “Pluger Run” icon (black with the gold mark) is on the home screen. Opening it shows the app full screen with no Safari bars, and the install card is gone | |
| S17-04 | Install (iPhone) | Log in once | Open the installed app | You are asked to log in once (an installed app on iPhone does not share Safari’s log-in). After that you stay logged in | |
| S17-05 | Install (iPhone) | Another browser | Open `<site>/run/` in Chrome on an iPhone | The card says to open the page in Safari first | |
| S17-06 | Install (Android) | Install button | Open it in Chrome on Android | A card “Install Pluger Run” with an Install button (or, if Chrome has not offered it yet, the steps for the ⋮ menu). Pressing Install adds the app | |
| S17-07 | Install | Not now | Press “Not now” | The card goes and does not come back on this phone | |
| S17-08 | Install | Two apps | With the Pluger shop also added to the home screen | Two separate icons: Pluger and Pluger Run. Each opens its own app | |
| S17-09 | Only Run | Shop screens are not there | In the Run app open `#/search`, `#/bag`, `#/sell`, `#/admin` | Each goes back to Run. The account menu has Profile, My shoes and “Pluger shop”, which opens the shop | |
| S17-10 | Record | Record a run | Start a run, move 200 m, finish | The run is saved and shows under My runs, as in the shop. On iPhone keep the screen on: Safari stops GPS when the screen locks | |
| S17-11 | SOS and sharing | Safety works in the app | Share my location, press SOS | Works as in the shop; the buddy’s link opens | |
| S17-12 | Shoes | Add and wear a pair | Shoes tab, add “Blue Pegasus” | The pair shows with “Wearing these ✓”. Record a run: its kilometres go on the pair | |
| S17-13 | Shoes | Kept with the account | Choose a pair on one phone, open the app on another phone with the same account | The same pair shows as worn | |
| S17-14 | Tag (Android) | Write and tap | Press “Put this pair on a tag”, hold a sticker to the phone, then tap the phone on the shoe | The tag is written. Tapping opens Pluger Run with the pair on | |
| S17-15 | Tag (iPhone) | Write with an NFC app | Press “Copy the link for a tag”, write it to a sticker with a free NFC app | The note explains the steps. The tag holds the pair’s link | |
| S17-16 | Tag (iPhone) | Tap the shoe | With the iPhone unlocked, hold its top edge to the tag and tap the banner | Safari opens “Blue Pegasus is on. Open Pluger Run from your home screen and start your run.” Log in once in Safari the first time | |
| S17-17 | Tag (iPhone) | The app sees the tap | After S17-16 open the installed Pluger Run and start a run | The run screen says the run counts on the pair, and the kilometres go on it | |
| S17-18 | Shop | The shop is unchanged | Open the Pluger shop | Tabs Home, Search, Bag, Orders, Sell. Run safe there has no My shoes link, no install card and no reward card | |
| S17-19 | Rewards | Admin settings in the Run app | As admin open Shoes in the Run app | The Runner rewards section (levels, on/off button) is at the bottom. A runner who is not an admin does not see it | |
| S17-20 | Rewards | Earn here, use in the shop | With rewards on and 54 km last month, open Run in the app, then check out in the shop | The reward card shows in the app. The shop’s checkout offers “Use my runner reward” | |
| S17-21 | Offline | Opens with no signal | Open the installed app once online, then in flight mode | The app opens. Runs can be recorded (GPS needs no data) and are kept until you are online | |
| S17-22 | Updates | A new version arrives | After a new version is put up, open the app | It shows the new version, like the shop | |
