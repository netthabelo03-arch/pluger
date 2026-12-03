# My activity: test cases

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| MA-01 | Entry | Find it | Open Run safe | "My activity" card at the top; tapping it opens My activity (or Log in first if logged out). | |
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
| MA-13 | Detail | Rename and note | Change the name to "Park run", add "Felt strong", Save | "Saved."; the list shows "Park run". | |
| MA-14 | Detail | Delete | Delete this run, tap again | Gone from the list and totals. | |
| MA-15 | Manual | Add by hand | Add a run by hand: 5.2 km, 30:00, yesterday 06:00 | Saved as "added by hand", no route; counts in the week and totals. | |
| MA-16 | Manual | Typos | 10 km in 10 minutes; empty distance; a date next year | "That is faster than 2:30 per km. Check the time." / "Type the distance in km…" / "Choose when you ran (not in the future)." | |
| MA-17 | Privacy | Other runners | A second account opens My activity | They see none of the first runner's runs (checked in the database too). | |
| MA-18 | Privacy | Leaving | Delete the account (Profile) | All of that person's runs are deleted. | |
