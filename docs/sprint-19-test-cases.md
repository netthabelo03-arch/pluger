# Sprint 19 test cases: runner or trainer on the Pluger Run profile

Branch `sprint-19-run-role`. Not merged. Needs `supabase/057_run_role.sql`, run at the same time as the merge.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S19-01 | Run profile | Everyone starts as a runner | 1. Open Pluger Run and log in. 2. Open Profile. | "On Pluger Run I am a" shows Runner and Trainer, Runner is chosen, and "Runner" shows next to the Profile title. | Pass (demo copy) |
| S19-02 | Run profile | Change to trainer | 1. On Profile press Trainer. 2. Press Save changes. | "Saved." shows and the label next to the title changes to "Trainer". | Pass (demo copy) |
| S19-03 | Run profile | The choice is kept | 1. After S19-02 close and reopen Pluger Run. 2. Open Profile. | Trainer is still chosen. | Pass (demo copy) |
| S19-04 | Run menu | The menu shows the choice | 1. Press the round button with your initial. | "Trainer" (or "Runner") shows under your name. | Pass (demo copy) |
| S19-05 | Shop profile | The shop is unchanged | 1. Open the Pluger shop and log in. 2. Open Profile. | "I am here to" still shows Shop and Shop and sell. No Runner or Trainer label. | Pass (demo copy) |
| S19-06 | Shop profile | Saving in the shop keeps the run choice | 1. As a trainer, open the shop Profile and press Save changes. 2. Open Pluger Run, Profile. | Still Trainer. | Pass (demo copy) |
| S19-07 | Database | Only runner or trainer can be saved | 1. Try to save any other word as the run role. | The database refuses it. | Not run (SQL not applied yet) |
