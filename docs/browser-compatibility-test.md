# Browser and device compatibility — test report

**Build:** main at `744122e` · **Run on:** 9 December 2026 · **Tester:** Claude, for Thabelo Netsianda

## What was asked

Can Pluger and Pluger Run be used on iPhone and Android, on phones and on laptops,
without browser trouble?

## How it was tested, and what that is worth

| | |
| --- | --- |
| Engine actually run | Chromium 157 (the engine behind Chrome, Edge, Opera, Samsung Internet) |
| Engines **not** run | WebKit (Safari, and every browser on iPhone) and Gecko (Firefox). Their downloads are blocked from this workspace, so **no Safari result below was measured** — those rows come from reading the code against published support, and from the real iPhone tests done earlier in this project. |
| Screens driven | 72 loads: 6 device profiles × 2 apps × 6 screens |
| Devices emulated | iPhone SE (375×667), iPhone 15 (393×852), Pixel 7 (412×915), iPad (820×1180), laptop 1280×720, laptop 1440×900 |
| Build under test | A copy of main with Supabase stubbed, served locally |

Emulating an iPhone in Chromium gets the screen size, the touch behaviour and the user
agent right. It does **not** get WebKit's own bugs. Anything marked "not measured" needs a
real iPhone before launch.

## The short answer

Yes, on anything from the last three years. The floor is **iOS 16.4, Safari 16.4, Chrome 111,
Edge 111 or Firefox 121** — set by the import map the app loads its code with, which older
browsers ignore. Below that floor the page does not degrade: it goes blank, with nothing said.

Everything that only some browsers can do is checked for first, and the app keeps working
without it. That was tested, not assumed: with ten of those features removed, every screen
still rendered and a run still started.

## Test cases

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| BC-01 | Layout | Every screen on a small phone | 1. Open the shop and the Run app at 375×667. 2. Load 6 screens each. | Every screen renders, nothing cut off, no sideways scroll. | Pass. 12/12 rendered, no page-level sideways scroll. |
| BC-02 | Layout | Every screen on a normal phone | The same at 393×852 (iPhone 15) and 412×915 (Pixel 7). | As above. | Pass. 24/24. |
| BC-03 | Layout | Tablet | The same at 820×1180. | As above. | Pass. 12/12. |
| BC-04 | Layout | Laptop | The same at 1280×720 and 1440×900. | As above. | Pass. 24/24. |
| BC-05 | Errors | No script errors anywhere | Watch the console through all 72 loads. | No errors. | Pass. 0 console errors, 0 uncaught errors. |
| BC-06 | Layout | The category row | Open the shop home on a phone. | The category chips scroll sideways inside their row; the page itself does not move. | Pass. `.chips` has `overflow-x: auto` by design. |
| BC-07 | Degrading | A browser with none of the extras | Remove NDEFReader, wakeLock, share, canShare, mediaSession, MediaMetadata, speechSynthesis, SpeechSynthesisUtterance, PushManager and requestIdleCallback, then load 10 screens. | Every screen still works; no errors. | Pass. 10/10 rendered, 0 errors. |
| BC-08 | Degrading | Recording a run with none of the extras | With all ten removed, log in and press Start. | The run starts and the app says what is missing. | Pass. The run started; the Start screen said "This phone cannot put the run on its own lock screen. Everything else works." |
| BC-09 | Degrading | A shoe tag on a phone that cannot write one | Open My shoes, press Make a tag, on a phone without Web NFC. | The app offers the tag's link to copy, with instructions for that phone. | Pass (code read). iPhone gets NFC Tools instructions; other phones are told it needs Chrome on Android. |
| BC-10 | Version floor | An old browser | Open on a browser with no import-map support (below iOS 16.4 / Chrome 89 / Firefox 108). | Something explaining the problem. | **Fixed 9 December, now passes.** The page says "This browser is too old for Pluger" and how to update on an iPhone, on Android and on a computer. Retested with import-map support removed and every module blocked: the notice shows on both apps, and a modern browser never sees it. |
| BC-11 | Lock screen | A real iPhone | Start a run, lock the phone, look at the lock screen. | Pluger Run with the run's distance and working buttons. | Pass, on Thabelo's own iPhone, 8 December. It appears as the music player's card, which is the only place iOS allows. |
| BC-12 | Two apps | Opening the shop while a run records | On an iPhone, open the shop with a run going. | It hands over to Pluger Run on the run screen. | Pass, on Thabelo's own iPhone, 8 December. |
| BC-13 | GPS with the screen off | iPhone | Run with the screen off, then unlock and compare the distance. | The distance keeps counting. | **Not run.** Needs a real iPhone. This is the biggest open question. |
| BC-14 | Tap targets | Controls big enough to hit | Measure every button and link on a phone. | At least 44 px tall. | **Fail.** See the defects below. Present on every device, so it is a design matter, not a browser one. |

## What works where

Measured on Chromium. Safari and Firefox columns are read from the code against published
support, not measured here.

| | iPhone (Safari) | Android (Chrome) | Laptop Chrome / Edge | Laptop Safari | Laptop Firefox |
| --- | --- | --- | --- | --- | --- |
| Shop, basket, pay, salons, Studio | Yes | Yes | Yes | Yes | Yes |
| Works offline, saved page | Yes | Yes | Yes | Yes | Yes |
| Add to home screen | By hand: Share › Add to Home Screen | Prompted by the app | Prompted | By hand | No |
| Push notifications | **Only once added to the home screen** | Yes | Yes | Yes | Yes |
| Recording a run with GPS | Yes | Yes | Yes (of little use) | Yes | Yes |
| Keeping the screen awake | Yes (16.4+) | Yes | Yes | Yes | No — skipped quietly |
| Controls on the lock screen | Yes, as the music player's card | Yes | — | Partly | Partly |
| The voice coach | Yes | Yes | Yes | Yes | Yes |
| Writing an NFC shoe tag | No — copy the link, write it with a free NFC app | **Yes, Chrome on Android only** | No | No | No |
| Tapping a made tag to confirm it | Yes — iOS opens the tag's link itself | Yes | — | — | — |
| The share sheet | Yes | Yes | Yes | Yes | No — copies the link instead |

## Defects found

| ID | Where | What | Severity |
| --- | --- | --- | --- |
| BC-D1 | Both apps, any browser older than the floor | A blank page and no explanation. Someone on an older iPhone sees nothing and has no idea why. | **Fixed 9 December.** Medium |
| BC-D2 | Shop home, Studio, Run safe | Tap targets under 44 px: "See all" and "Start a crew" are 21 px tall, "Report" 26 px, the sort and filter chips 36 px, the category chips and vote buttons 40 px, the footer links (Terms, Returns, Privacy) 16 px. | Low to medium — harder to hit on a phone, and below the usual accessibility line |
| BC-D3 | iPhone, not added to the home screen | Safari deletes a site's stored data after 7 days without a visit. A saved run draft, and possibly the login, would go. Adding Pluger to the home screen stops this. | Medium — nothing in the app tells an iPhone user this |

## The fix for BC-D1

A short script at the top of both pages, before the app is asked for. It checks
`HTMLScriptElement.supports('importmap')` and, if that is missing or false, puts a plain
notice on the page instead of leaving it blank.

Two things it has to respect, both found by testing rather than by reading:

1. **Old JavaScript only.** It runs on the browsers it exists to warn, so no arrow
   functions, template strings, `const`, `let`, `?.` or `??`. A test checks this.
2. **No style attributes.** Pluger's security policy is `style-src 'self'` with no
   `'unsafe-inline'`, so a `style="…"` attribute in markup is thrown away — the first
   version of the notice came out in Times New Roman because of it. Every style is now
   set through `.style.cssText`, the way `el()` does it. A test checks this too.

## Still to test on real hardware

1. **Does GPS keep counting on an iPhone with the screen off** (BC-13). Everything else about the run can be worked around; this one decides whether Pluger Run can be trusted on an iPhone at all.
2. A real NFC shoe tag, written with an NFC app on an iPhone and tapped on both phones.
3. Safari on a Mac, and Firefox, for layout — no WebKit or Gecko engine could be run here.
4. A real payment, once Paystack is live.
