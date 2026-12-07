# Sprint 28 test cases: the Pluger Run scoreboard

Merged 7 Dec 2026. `supabase/059_scoreboard.sql` is applied.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S28-01 | Crew board | A crew has Chat and Scoreboard | 1. Open Pluger Run, logged in, as a runner in a crew. 2. On the crew press Scoreboard. | A panel opens with two tabs, Chat and Scoreboard, on Scoreboard. | Pass (demo copy) |
| S28-02 | Crew board | Runners ranked by kilometres | 1. Look at the crew scoreboard. | Every runner in the crew is listed, most kilometres first, with their number of runs and when they last ran. Your row is gold. | Pass (demo copy) |
| S28-03 | Crew board | Each run of a runner | 1. Tap a runner. | Their runs this season show: date, distance, time and pace. Five first, then "See all". | Pass (demo copy) |
| S28-04 | Crew board | Switch to chat and back | 1. Press Chat, then Scoreboard. | The chat shows, then the board again. | Pass (demo copy) |
| S28-05 | Crew board | Only the crew sees it | 1. As someone not in the crew, ask for its scoreboard or a runner's runs. | Refused: "Only this crew's runners can see its scoreboard". | Pass (live database, rolled back) |
| S28-06 | All runners | The Scoreboard page | 1. On the Run page press the Scoreboard card. | The top three stand on a podium; the others are listed below with their runs and crew. | Pass (demo copy) |
| S28-07 | All runners | Your place | 1. Look at the black bar. | It shows your place out of all runners and the kilometres to the next place. | Pass (demo copy) |
| S28-08 | All runners | Short names only | 1. Look at the names. | First name and the first letter of the surname ("Thandi M."). No ids are sent to the phone. | Pass (demo copy and live database, rolled back) |
| S28-09 | All runners | My crews tab | 1. Press My crews. | Each of your crews shows its scoreboard. | Pass (demo copy) |
| S28-10 | Rules | A walk does not count | 1. Record 5 km at 12:00 per km. | It is in My runs with "counts as a walk", and adds nothing to the scoreboard. | Pass (demo copy and live database, rolled back) |
| S28-11 | Rules | 9:00 per km still counts | 1. Record 5 km in 45:00. | It counts. | Pass (unit test and live database, rolled back) |
| S28-12 | Rules | A typed-in run cannot count | 1. Try to save a run that was not recorded with GPS. | The database refuses it (as before), so it can never reach the board. | Pass (live database, rolled back) |
| S28-13 | Rules | Saved late does not count | 1. Save a run more than a day after it ended. | It adds nothing to the scoreboard. | Pass (live database, rolled back) |
| S28-14 | Privacy | Stay off the all-runners board | 1. Profile, untick "Show me on the scoreboard of all runners", Save. 2. Open the Scoreboard. | You are no longer listed; the page says so. Your crews' boards still show you. | Pass (demo copy and live database, rolled back) |
| S28-15 | Privacy | Nobody reads another runner's runs | 1. As a logged-in runner, read another runner's runs or the internal run list directly. | Nothing is returned, or it is refused. The path of a run is never handed out. | Pass (live database, rolled back) |
| S28-16 | Privacy | Visitors see nothing | 1. Without logging in, ask for the scoreboard. | Refused. | Pass (live database, rolled back) |
| S28-17 | Season | The winner on 30 December | 1. Set the date to 30 December. 2. Open the Scoreboard. | "Season 2026 winner" with the winner, the top three and where you finished. The strip says the season is closed. | Pass (demo copy, clock set) |
| S28-18 | Season | A new board on 1 January | 1. Set the date to 1 January. | Season 2027, everyone starts again; last season's runs do not count. | Pass (demo copy, clock set) |
| S28-19 | Season | Runs on 30 and 31 December | 1. Record a run on 30 December. | It counts toward the new season, not the closed one. | Pass (unit test) |
| S28-20 | Small phones | Nothing runs off the screen | 1. Open the crew scoreboard on a 360-wide phone. | No sideways scrolling. | Pass (demo copy, 360 and 390 wide) |
| S28-21 | The shop | The shop is unchanged | 1. Open the Pluger shop Profile. | No scoreboard switch. | Pass (demo copy) |
| S28-23 | User name | Choose a user name | 1. Pluger Run, Profile. 2. Type "Thandi_Runs" in User name. 3. Leave the box. 4. Save changes. | On leaving the box: "Thandi_Runs is free". After saving: "Saved." | Pass (demo copy) |
| S28-24 | User name | It shows on the scoreboards | 1. After S28-23 open the Scoreboard, then My crews. | Your row shows "Thandi_Runs (you)" on both boards, and the "Choose a user name" hint is gone. | Pass (demo copy and live database, rolled back) |
| S28-25 | User name | No duplicates | 1. As another runner, type a user name someone already has, in different capitals ("fastsipho" for "FastSipho"). | On leaving the box and on saving: "That user name is taken. Try another." Nothing is saved. | Pass (demo copy and live database, rolled back) |
| S28-26 | User name | The rules | 1. Try "ab", "9lives", "thandi m" and "admin". | Each is refused with its reason: too short, must start with a letter, no spaces, not allowed. | Pass (demo copy and live database, rolled back) |
| S28-27 | User name | Nobody can change another runner's user name | 1. As one runner, try to set another runner's user name. | Nothing changes. | Pass (live database, rolled back) |
| S28-28 | User name | It can be removed | 1. Empty the box and save. | Saved; the boards show your name again. | Pass (demo copy) |
| S28-22 | Real phones | Scoreboard on the live app, logged in | 1. On a phone, open a crew scoreboard and the all-runners board. | As above. | Not run (needs the merge and a log in) |
