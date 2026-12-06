# Sprint 27 test cases: quick again

Branch `sprint-27-quick-again`. Not merged. No database change.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S27-01 | Opening | The app opens from the saved page | 1. Open Pluger once. 2. Close it and open it again. | The page shows without waiting for the network. | Pass (demo copy, real service worker) |
| S27-02 | New version | The app moves to a new version by itself | 1. With Pluger opened before, publish a new version. 2. Open Pluger. | The saved version shows first; within a few seconds the app reloads once into the new version. No "Update now" bar is needed. | Pass (demo copy) |
| S27-03 | New version | It never reloads twice for one version | 1. After S27-02 wait. | No second reload; the page stays. | Pass (demo copy) |
| S27-04 | Shop | Products seen last time show at once | 1. Open Shop. 2. Reload. | The products appear straight away, then are replaced by the fresh list. | Pass (demo copy) |
| S27-05 | Shop | The fresh list wins | 1. Change the kept copy on the phone. 2. Reload. | After loading, the page shows the real products, not the kept ones. | Pass (demo copy) |
| S27-06 | Salons | Salons seen last time show at once | 1. Open Salons. 2. Reload. | The salons appear straight away; search still works. | Pass (demo copy) |
| S27-07 | Salons | A search in progress is not overwritten | 1. Type "braids" quickly after opening Salons. | The search result stays when the fresh list arrives. | Pass (demo copy) |
| S27-08 | Name and menu | The person's name and menu show at once | 1. Log in. 2. Reload. | The round button with the initial shows without waiting. | Pass (demo copy) |
| S27-09 | Log out | Nothing of the person is kept after log out | 1. Log out. | The kept profile is removed from the phone. | Pass (demo copy) |
| S27-10 | Other screens | Nothing else changed | 1. Open Sell, Orders, Profile, Bag, Search, Studio, Salons, My bookings. | Each opens as before. | Pass (demo copy) |
| S27-11 | Live speed | Time until products show on the live site | 1. Open the live site after it has been closed a while. | Products seen last time show in under a second. | Not run (needs the merge) |
