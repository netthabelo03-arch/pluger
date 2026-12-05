# Sprint 14 test cases: speed

Merged to main on 5 Dec 2026. No database change.

Measured in Chrome on the test copy (5 Dec 2026): first visit 40 app files, 0.4 s to the first screen on a local server; second visit 0 files from the network, 0.04 s; opening a shop or Studio afterwards under 0.1 s with nothing fetched.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S14-01 | First visit | Only Home’s files load | In a browser that has never opened Pluger, open DevTools › Network, then open the site | About 40 files from `src/` load (before this sprint: all 86). Admin, checkout, selling, Studio and run screens are not among them | |
| S14-02 | First visit | Files are fetched together | Look at the Network waterfall | The `src/` files start at the same moment (modulepreload), not one after another | |
| S14-03 | Second visit | Nothing is downloaded again | Close the tab, open Pluger again | Every `src/` file shows “(ServiceWorker)” and no size from the network. Only the page itself and the database calls use the network | |
| S14-04 | Later screens | A screen never opened before | After waiting 10 seconds on Home, open Studio, a shop, Search, Profile | Each opens without fetching `src/` files from the network: the rest of the app was saved while the phone was idle | |
| S14-05 | Slow network | The page never hangs on a bad signal | In DevTools set the network to “Slow 3G” (or Offline) and reload | The saved page shows within about 3 seconds instead of a white screen. Products and photos still need the network | |
| S14-06 | Offline | Open while offline | Switch the phone to flight mode and open Pluger | The app opens with the “You are offline” bar; screens open; lists that need the database say they could not load | |
| S14-07 | Updates still arrive | A new version | After a new version is put up, reload once | The new version shows straight away (the page is always checked first). An open tab shows “A newer version of Pluger is ready” as before | |
| S14-08 | Updates clean up | Old files are dropped | After an update, look at Application › Cache storage › pluger-shell-v2 | One copy of each file, with the new `?v=`. The old cache `hamba-shell-v1` is gone | |
| S14-09 | Tap ahead | A screen starts loading when the link is touched | On a first visit (before the idle save), press and hold a link to a shop, watching Network | That screen’s files start loading on the press, before the screen changes | |
| S14-10 | Low-data mode | No background saving | Turn on low-data mode in Profile, clear site data, open Pluger and wait 15 seconds | Only the files for the screens you open are downloaded; the rest of the app is not fetched in the background | |
| S14-11 | Every screen still works | Lazy loading broke nothing | Open every screen in the app signed out, as a buyer, a seller, a salon owner and an admin | Each opens as before (the 69 screen tests pass) | |
| S14-12 | A file fails to load | Bad connection in the middle of opening a screen | Go offline before the idle save has finished and open a screen not yet saved | “This screen could not be shown” with Try again. Going online and pressing Try again opens it | |
| S14-13 | Speed budget | A heavy change is caught | Run `npm test` | The speed tests pass: first visit ≤ 42 files and ≤ 400 KB, no screen imported by the app itself, the service worker rules in place. A change that breaks a budget fails the tests before it can go live | |

## Shared links carry no log-in (branch `fix-clean-share-links`)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| SH-01 | Shared link | The receiver is not logged in | Log in on phone A. Open a shop, press Share and send the link to phone B (never logged in). Open it on phone B | The shop opens. Phone B is not logged in: it shows Follow, the Sell and Orders tabs ask for log-in, and the profile picture is not phone A’s | |
| SH-02 | Shared link | The link is clean | Look at the link that was sent | Only the site address and `#/shop/<id>`. No `?code=`, token or email in it | |
| SH-03 | Address bar | Sign-in code removed | Confirm an email or use a sign-in link, then look at the address bar | The `?code=…` part is gone once the page has loaded | |
| SH-04 | Same phone | Opening your own link on your own phone | Send the link to yourself and open it on the phone where you are logged in | You are still logged in, because the log-in is kept on that phone, not in the link. In a private window or another browser on the same phone you are not logged in | |
| SH-05 | Forwarded sign-in email | A confirmation or password email is forwarded | Forward the email to someone after you have used its link | The link does not log them in: it works once, and only in the browser that asked for it | |

