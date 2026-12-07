# Sprint 30 test cases: scoreboard from 2 km, this week's pace, new Run home

Branch `sprint-30-board-week-pace`. Not merged. Needs `supabase/061_board_week_pace.sql`.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S30-01 | Rules | A run under 2 km does not count | 1. Record 1.5 km at running pace. 2. Open the scoreboard. | The run is in My runs with "Shorter than 2 km, so it is not on the scoreboard", and adds nothing to the board. | Pass (demo copy and live database, rolled back) |
| S30-02 | Rules | Exactly 2 km counts | 1. Record 2.0 km at running pace. | It counts. | Pass (unit test and live database, rolled back) |
| S30-03 | Weekly pace | Pace over the week's runs | 1. This week record 5 km in 25:00 and 10 km in 60:00. 2. Open your crew's scoreboard. | Your row shows "This week: 5:40 /km over 15.0 km". | Pass (unit test; live database, rolled back, with a third run) |
| S30-04 | Weekly pace | Last week's runs are not in it | 1. Have a run from last Sunday. | It counts for the season total but not for "This week". | Pass (live database, rolled back) |
| S30-05 | Weekly pace | Nobody ran this week | 1. Look at a runner with no run since Monday. | "This week: no runs yet". | Pass (demo copy) |
| S30-06 | Weekly pace | Where it shows | 1. Open a crew board, the all-runners board and look at the podium and your own place. | The weekly pace shows in all four places. | Pass (demo copy) |
| S30-07 | Weekly pace | Hidden when the season is closed | 1. Set the date to 30 December. | No weekly pace lines; the winner shows. | Pass (demo copy, clock set) |
| S30-08 | Run home | Only the Start button | 1. Open Pluger Run. | No "Share my location" card and no "My activity" card. One round gold "Start my run" button. | Pass (demo copy) |
| S30-09 | Run home | Start opens the recorder | 1. Press the round button. | The Start a run screen opens, and it still offers "Share my location". | Pass (demo copy) |
| S30-10 | Run home | The scoreboard is under the Start button | 1. Look under the button. | A card with the top three of all runners, their crews and kilometres, your own place, and "Open scoreboard". | Pass (demo copy) |
| S30-11 | Run home | The card opens the scoreboard | 1. Press the card. | The Scoreboard page opens on All runners. | Pass (demo copy) |
| S30-12 | Run home | 30 December | 1. Set the date to 30 December. | The card reads "Season 2026 winners" and "Final result", with the top three. | Pass (demo copy, clock set) |
| S30-13 | Run home | Not logged in | 1. Log out. 2. Open Pluger Run. | The card says to log in to see the scoreboard; no names are shown. | Pass (demo copy) |
| S30-14 | Run home | Small phones | 1. Open on a 360-wide phone. | Nothing runs off the screen. | Pass (demo copy) |
| S30-15 | Run home | Laptop | 1. Open on a laptop. | No Start button (a run needs a phone); a line says so. The scoreboard card shows. | Pass (demo copy) |
| S30-16 | Real phone | The live app, logged in | 1. On a phone, open Pluger Run and the scoreboard. | As above. | Not run (needs the merge and a log in) |
