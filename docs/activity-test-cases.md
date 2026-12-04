# My activity: test cases

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| MA-01 | Entry | Find it | Open Run safe on a phone and a laptop | "My activity" sits beside "Share my run" at the top, with Start a run and My past runs (Log in first if logged out). | |
| MA-02 | Record | Start | My activity, Start a run, allow location | Run screen: "GPS ready · accurate to about 5 m"; Start turns into Pause and Finish; time starts counting. | |
| MA-03 | Record | Distance and pace | Run or walk 500 m outside | The big gold km goes up; average pace /km shows once over 50 m. | |
| MA-04 | Record | Pause | Pause, walk 100 m, Resume | Time and distance stop while paused; the walk while paused is not counted. | |
| MA-05 | Record | Reload | Mid-run, pull down to reload or lock the phone and come back | The run carries on with the same time and distance. | |
| MA-06 | Record | Finish | Finish | Saved; the run page opens with the route, pace, time and splits. | |
| MA-07 | Record | Discard | Discard this run, tap again | Nothing saved; back to My activity. | |
| MA-08 | Record | Offline save | Turn on flight mode, Finish | "Your run is kept on this phone…"; turn data back on, press Finish again: saved. | |
| MA-09 | List | This week and chart | Open My activity after 2 runs this week | This week shows the total km, 2 runs, average pace and time; the last bar (this week) is gold with its km. | |
| MA-10 | List | Personal bests | After several runs | Longest run, fastest pace (only runs of 1 km or more), best week and all-time total are right. | |
| MA-11 | List | Past runs | Scroll down | Runs grouped by month (newest first) with the month's km; each shows name, day, km, pace and time. | |
| MA-12 | Detail | Splits | Open a 5 km run | 5 split rows; the fastest kilometre's bar is gold. | |
| MA-13 | Detail | Name your run | Type "Park run" as Run name, tap Energetic under "How did it feel?", add a note, Save | "Saved."; the run shows "Felt energetic" under its date; the list shows "Park run · Felt energetic". Tapping the chosen feeling again clears it. | |
| MA-14 | Detail | Delete | Delete this run, tap again | Gone from the list and totals. | |
| MA-15 | GPS only | No typing in runs | Open My activity | There is no way to add a run by hand; runs come only from Start a run. | |
| MA-16 | GPS only | Database | Try to save a run without a route, or marked as typed in (database call) | Refused. | |
| MA-17 | Privacy | Other runners | A second account opens My activity | They see none of the first runner's runs (checked in the database too). | |
| MA-18 | Privacy | Leaving | Delete the account (Profile) | All of that person's runs are deleted. | |
| MA-19 | Map | Street map | Open a run recorded outside | The route is drawn in gold over a street map with a green start and white finish dot; "© OpenStreetMap contributors" shows in the corner. | |
| MA-20 | Score card | Picture | Scroll to Score card | A picture with the Pluger logo, run name and date, the map, big distance, average pace, time and best km. | |
| MA-21 | Score card | Share | Press Share score card on a phone | The share sheet opens with the picture; sharing to WhatsApp, Instagram, Facebook or X posts it. | |
| MA-22 | Score card | Save | Press Save picture on a laptop | A PNG named pluger-run-<date>.png downloads. | |
| MA-23 | Score card | Privacy | Compare the card with "Hide the first and last 200 m" on and off | On (default): the route starts and ends about 200 m from the real start and finish. Off: the whole route. "Show the map" off: no map, bigger numbers. | |
| MA-24 | Record | Share my location while running | Start a run, press "Share my location while I run" | A private link with Copy and Send on WhatsApp; "Sharing live · sent HH:MM"; distance and time keep recording. | |
| MA-25 | Record | Buddy follows | Open the link on another phone (no account) | The buddy sees the runner's live position on the map, updated at least every 15 seconds while the run screen is open. | |
| MA-26 | Record | Sharing stops | Press Stop sharing, or Finish, or Discard the run | Sharing ends and the location is deleted; the buddy's page says sharing ended. | |
| MA-27 | Record | Already sharing | Start sharing on Share my location, then start a run | The run screen uses the same link, so the buddy keeps following without a new link. | |
| MA-28 | Share my location | Location off | Turn Location off on the phone (or block it for Pluger), then press Start sharing, or Share my location while I run | No link is made; the screen says what to switch on ("Your phone’s location is switched off…" or "Location is blocked for Pluger…"). | |
| MA-29 | Share my location | Location on | Turn Location on and press Start sharing again | The private link appears and the first location is sent straight away. | |
| MA-30 | SOS | Location off | Location off, two taps on SOS | Sharing does not start; "SOS couldn’t start: …" with how to turn on Location, and the emergency numbers to call. | |
| MA-31 | Record | Finish too soon | Press Start, then Finish after a few seconds | Right under the buttons: "Keep going: a run has to be at least 10 seconds (you're at 3). Or discard it." The screen scrolls to it, so it is never hidden below SOS. | |
| MA-32 | Record | Finish saves | Run for more than 10 seconds, press Finish | The run saves and opens; on a phone with weak GPS (no route yet) it still saves, with 0.00 km. | |
