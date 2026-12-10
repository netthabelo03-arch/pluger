# Sprint 33 — walking and cycling

Three activities, one recorder, three boards. Rewards stay running only.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-01 | Recorder | Pick what you are doing | 1. Open Run. | Run, Walk and Cycle above the Start circle, Run chosen. | Pass (demo copy) |
| S33-02 | Recorder | What counts for the one chosen | 1. Tap Cycle. 2. Read the line under the picker. | "Counts on the Cycle board: at least 5 km, between 10 km/h and 60 km/h. Rewards are for running only." | Pass (demo copy) |
| S33-03 | Recorder | A ride is read in km/h | 1. Tap Cycle. 2. Look at the stat beside the time. | "avg km/h", not "avg pace /km". A run and a walk keep the pace. | Pass (demo copy) |
| S33-04 | Recorder | The speed window reads the right way round | 1. Read the Cycle line. | "between 10 km/h and 60 km/h". A faster pace is fewer seconds but a bigger speed, so a ride reads slowest first. | Pass (defect found and fixed in this sprint) |
| S33-05 | Recorder | The choice is remembered | 1. Tap Walk. 2. Leave and come back. | Walk is still chosen. | Pass (demo copy) |
| S33-06 | Recorder | You cannot change halfway | 1. Start a run. | The picker goes away until the run is finished: the whole of it would land on the wrong board. | Pass (demo copy) |
| S33-07 | Rules | Each activity by its own window | 1. 5 km in 30 min as a run. 2. The same as a walk. 3. 5 km in 60 min as each. | The run counts and the walk does not; the walk counts and the run does not. | Pass (unit test) |
| S33-08 | Rules | A ride has to be longer | 1. 3 km ride. | Does not count: under 5 km. | Pass (unit test) |
| S33-09 | Rules | Told in the right words | 1. A slow run. 2. A slow ride. | "slow for a run… Save it as a walk and it counts on the Walk board." The ride is told in km/h. | Pass (unit test) |
| S33-10 | Rules | The daily cap is that activity's | 1. A 300 km day of riding. | Capped at 160 km, not at the runner's 42.2 km. | Pass (unit test) |
| S33-11 | Scoreboard | Three boards | 1. Open the scoreboard. | Run, Walk and Cycle tabs; each its own ladder in the same season. | Pass (demo copy) |
| S33-12 | Scoreboard | They are different ladders | 1. Compare the top of Run and Cycle. | Different totals: an hour on a bike covers three to four times an hour of running. | Pass (demo copy and unit test) |
| S33-13 | Rewards | Walking and cycling earn nothing | 1. A tagged 5 km walk. 2. A tagged 20 km ride. | Neither earns. A run still does. | Pass (unit test) |
| S33-14 | Rewards | The database agrees | 1. Read `reward_metres` in 062. | `coalesce(r.activity, 'run') = 'run'`. | Pass (unit test on the SQL) |
| S33-15 | Voice | A bike is told in km/h | 1. Ride a kilometre with the coach on. | "Average speed, 26.7 kilometres an hour." Never "per kilometre". | Pass (unit test) |
| S33-16 | Old data | Everything already recorded is a run | 1. A row with no activity. | Counts as a run, on the Run board, and still earns. The column defaults to run. | Pass (unit test) |
| S33-17 | Migration | The old function shapes go | 1. Read 062. | `crew_board(uuid)`, `crew_board_runs(uuid, uuid)` and `runner_board()` are dropped. Both shapes alive at once makes a one-argument call ambiguous and Postgres refuses it. | Pass (defect found while writing it) |
| S33-18 | Migration | One set of numbers | 1. Compare `activity_rule` in 062 with ACTIVITY_RULES in `src/community/board.js`. | The same three rows. A test fails if they drift apart. | Pass (unit test) |
| S33-19 | Live database | The migration applied | 1. Run 062 on Supabase. | — | **Not run.** Waiting to be told. |

## The Start screen, cleaned up (10 December 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-20 | Start screen | One screen, not a scroll | 1. Open Run on a 390 × 844 phone. | Everything fits: 940 px, down from 1619. | Pass (demo copy) |
| S33-21 | Start screen | The question comes first | 1. Look at the screen before starting. | "WHAT ARE YOU DOING?", the three choices with their icons, the Start circle, then what counts. No 0.00 and no empty pace. | Pass (demo copy) |
| S33-22 | Start screen | Two switches, the rest folded | 1. Count the switches. | Voice coach and the phone's lock screen controls. The app's own lock screen, the voice sample, sharing, the shoe-tag note and the long hints are under "More options". | Pass (demo copy) |
| S33-23 | Start screen | Turning the voice on shows the sample | 1. Turn Voice coach on. | The fold opens, so the sample it reveals is actually seen. | Pass (unit test) |
| S33-24 | Running | The numbers take over | 1. Press Start and wait out the countdown. | Distance, pace and time appear; the question, the choices and Start go. Pause, Finish, Lock and SOS show. | Pass (demo copy) |
| S33-25 | Running | Sharing stays reachable | 1. While running, open More options. | Share my location is still there: it is wanted most during a run. | Pass (unit test) |
| S33-26 | Start screen | GPS in the head | 1. Watch the top right. | "GPS ready", "GPS weak", "Finding GPS…" or "Location blocked". The long explanation appears under the choices only when something is wrong. | Pass (demo copy) |
| S33-27 | Start screen | The recorder is dark in either theme | 1. Look at the cards and the unpicked choices. | Dark. Styling them with the theme's surface token painted them white on black — found and fixed. | Pass (defect found and fixed) |

## Light and dark with the phone (10 December 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-28 | Theme | Pluger follows the phone | 1. Set the phone to dark. 2. Open Pluger with nothing chosen. | Pluger is dark. Set the phone to light: Pluger is light. | Pass (demo copy, both settings) |
| S33-29 | Theme | It changes while open | 1. With Pluger open, switch the phone from light to dark. | Pluger changes there and then, mid-run included. | Pass (demo copy) |
| S33-30 | Theme | The button flips it for now | 1. Phone dark. 2. Press the light/dark button. 3. Reload. | Light, and still light after the reload. | Pass (unit test) |
| S33-31 | Theme | A flip ends when the phone next changes | 1. After S33-30, let the phone go to light and back to dark. | Pluger follows the phone again; the flip is forgotten. | Pass (unit test) |
| S33-32 | Theme | Old choices no longer count | 1. A phone with "light" saved from before this change, set to dark. | Dark: everyone starts out following their phone. | Pass (unit test) |
| S33-33 | Recorder | Light on a light phone | 1. Phone light. 2. Open Run. | White ground, grey cards, black text; the big number in deep gold. It used to be black whatever the phone said. | Pass (demo copy, looked at) |
| S33-34 | Recorder | Dark on a dark phone | 1. Phone dark. 2. Open Run. | Black ground, as it was. | Pass (demo copy, looked at) |
| S33-35 | Recorder | Finish is always the opposite of the ground | 1. Start a run in each setting. | Black button on white, white button on black. | Pass (demo copy, looked at) |
| S33-36 | Lock | The app's own locked screen stays black | 1. Lock the screen during a run on a light phone. | Black: it is black on purpose, for the battery and the pocket. | Pass (unchanged) |

## A clean Run screen (10 December 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-37 | Run screen | Only what the design shows | 1. Open Run before a run. | In order: What are you doing?, Run / Walk / Cycle, Start, the Counts card, Voice coach, Lock screen controls, More options. Nothing else, and the page fits one screen (844 px tall phone). | Pass (demo copy, measured 844 px) |
| S33-38 | Run screen | A switch is a name and a switch | 1. Look at Voice coach and Lock screen controls. | No sentence under either, and no card round them. Each row is 52 px tall, a full thumb. | Pass (demo copy, measured) |
| S33-39 | Run screen | The card is a title and one line | 1. Pick Run, then Walk, then Cycle. | "Counts on the Run board" with "At least 2 km, between 2:30 and 9:00 per km. Slower is a walk: switch to Walk and it counts there instead." Walk: "between 9:00 and 20:00 per km. Rewards are for running only." Cycle: "At least 5 km, between 10 and 60 km/h. Rewards are for running only." | Pass (demo copy) |
| S33-40 | Run screen | The explaining is still there, folded | 1. Press More options. | The voice sample, Lock the screen while I run, what the lock screen controls do (and that some phones pause the music), sharing, the shoe tag and keeping the screen open. | Pass (demo copy, looked at) |
| S33-41 | During a run | No line when the lock screen works | 1. Start a run with Lock screen controls on. | Nothing is written under the switches. A line appears only if the phone needs a Pause and Resume, or cannot show the run. | Pass (demo copy: hidden while working) |
| S33-42 | Run screen | No gap where Pause and Finish will be | 1. Before a run, look between the card and Voice coach. | One even space; the empty Pause and Finish row is hidden until the run starts. | Pass (demo copy, measured) |
| S33-43 | Run screen | Clean in both lights | 1. Open Run on a light phone and on a dark phone. | The same screen in each, the switch knob dark on gold in both. | Pass (demo copy, looked at) |

## The home Start button, for all three (10 December 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-44 | Home | The button and the three choices | 1. Open Run safe on a phone. | The gold circle says START my run with the runner picture. Under it: Run, Walk, Cycle, with Run chosen. | Pass (demo copy) |
| S33-45 | Home | Choosing changes the button | 1. Tap Cycle. 2. Tap Walk. | START my ride with the bicycle, then START my walk with the walker. The line under it says "Records your ride" / "Records your walk". | Pass (demo copy) |
| S33-46 | Home | The scoreboard follows | 1. Tap Cycle. | The card under the button becomes "Cycle board · season 2026" with the top three cyclists. | Pass (demo copy: 3 288.6 km at the top, against 1 096.2 km on the Run board) |
| S33-47 | Home | Start opens on your choice | 1. Tap Cycle. 2. Tap the circle. | The Run screen opens with Cycle already chosen and "Counts on the Cycle board". | Pass (demo copy) |
| S33-48 | Home | It remembers | 1. On the Run screen choose Walk. 2. Go back to Run safe. | The circle says START my walk and Walk is chosen: one saved choice for both screens. | Pass (demo copy) |
| S33-49 | Scoreboard | Opens on the same activity | 1. With Walk chosen, tap Open scoreboard. | The scoreboard opens on the Walk board. Looking at another board there does not change what Start does. | Pass (demo copy) |
| S33-50 | Home | Thumb-sized | 1. Measure the three choices at 390 px wide. | Each 111 by 44 px. | Pass (measured) |
| S33-51 | Home | Laptop | 1. Open Run safe 1280 px wide. | No circle and no choices, only "Recording a run needs a phone"; the scoreboard card still shows. | Pass (demo copy) |
| S33-52 | Home | Both lights | 1. Open Run safe on a dark and a light phone. | The chosen one is gold-edged in both, deep gold words on cream in light. The strip at the foot of the scoreboard card is a grey card on black (it was near-white with faint gold words). | Pass (demo copy, looked at) |

## Defect: Finish did not save the run (10 December 2026)

Found by Thabelo on the live app. Since walking and cycling went in on 9 December, every Finish
was refused with "You are not allowed to do that": the recorder sends what the run was
(`activity`), and migration 062 added that column without letting a signed-in person save it.
Fixed by migration 063. The run was never lost: it stays on the phone until it saves.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-53 | Finish | The database allows what the recorder sends | 1. On the live database, list the columns of `runs` a signed-in person may insert. | Includes `activity`. | Before 063: distance_m, duration_s, note, path, shoe_id, source, splits, started_at, title, and no activity (checked live, 10 Dec). After 063, applied 10 Dec: activity, distance_m, duration_s, note, path, shoe_id, source, splits, started_at, title; activity may be inserted and may not be updated (checked live). Pass |
| S33-54 | Finish | A run saves | 1. Log in on the live app. 2. Start a run, wait a few seconds, press Finish twice. | The run ends and its page opens. | To be done by Thabelo on the live app after 063 |
| S33-55 | Finish | A walk and a ride save as what they are | 1. Record a walk, then a ride. | Each saves, and My runs shows it as a walk or a ride. | To be done on the live app after 063 |
| S33-56 | Finish | The run that was stuck saves | 1. Open Pluger Run with the stuck run still on the screen. 2. Press Finish. | It saves. | To be done on the live app after 063 |
| S33-57 | Finish | A failed save tells the truth | 1. Make the save fail while online. | "Your run could not be saved: ... It is kept on this phone; press Finish to try again." Only with no signal does it say to press Finish again when you are online. | Pass (unit test) |
| S33-58 | Regression | A new column cannot be forgotten again | 1. Remove migration 063 and run the tests. | The test "everything the recorder saves with a run, the database lets a signed-in person save" fails, naming runs.activity. | Pass (tried: fails without 063, passes with it) |

## Two defects from the compatibility test: small controls and the iPhone warning (10 December 2026)

BC-D2 (controls under 44 px) and BC-D3 (nothing tells an iPhone user that Safari can clear saved data).
The compatibility test itself stays on its own branch, unmerged.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-59 | Tap targets | Nothing a thumb presses is under 44 px | 1. At 390 px wide, measure every link, button and switch on 30 screens of the shop and Pluger Run, logged in and out. | None under 44 px tall. Links in the middle of a sentence are left alone. | Pass. Before: 165 controls of 19 kinds under 44 px (footer links 16 px, See all 21 px, Save 22 px, Report 26 px, chips 36 and 40 px). After: 0 |
| S33-60 | Tap targets | The screens look the same | 1. Compare Home, a product, a shop, Studio, the profile and Run safe before and after. | Same layout; chips and buttons a few pixels taller. The heart on a product card keeps its 36 px white disc inside a 44 px button. | Pass (side by side, looked at) |
| S33-61 | Tap targets | Save on a product page | 1. Open a product. | Save is a proper rounded button, 44 px tall. It was a bare browser button, 22 px tall. | Pass (demo copy, looked at) |
| S33-62 | Tap targets | Links inside a sentence | 1. Open More options on the Run screen; read the shoe tag line. | "My shoes" sits in the line of text as before; the line is not pushed apart. | Pass (demo copy) |
| S33-63 | iPhone | The install card says why | 1. Open Pluger Run in Safari on an iPhone, not from the Home Screen. | Under "Put Pluger Run on your iPhone": "In Safari, iPhone can clear a run that has not saved, and your log in, after 7 days without a visit. From the Home Screen they stay." | Pass (demo copy with an iPhone identity). To be confirmed on a real iPhone |
| S33-64 | iPhone | Android is not told | 1. Open Pluger Run on Android. | The install card has no such line: the rule is Apple's. | Pass (demo copy with an Android identity) |
| S33-65 | iPhone | A run that could not save | 1. In Safari on an iPhone, make Finish fail. | The message ends: "In Safari, iPhone can clear it after 7 days: add Pluger Run to your Home Screen to keep it." On Android it does not. | Pass (demo copy, save made to fail) |
| S33-66 | iPhone | From the Home Screen nothing is said | 1. Open Pluger Run from its Home Screen icon. | No install card and no warning. | Pass (unit test) |
| S33-67 | iPhone | The phone is asked to keep the data | 1. Open Pluger on an iPhone. | Pluger asks the phone to keep what it stores; the phone decides. Not asked on other phones, where Firefox would show a permission question. | Pass (unit test). Not measurable here: no Safari to test with |

Not measured for S33-59: the seller's own screens with a shop open (orders, wallet, product edit),
checkout, one order, one booking and Admin. They use the same buttons and chips, but were not opened.

## The greeting shows an initial, not the email name (10 December 2026)

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
| --- | --- | --- | --- | --- | --- |
| S33-68 | Greeting | No name on the profile | 1. Log in with teethabelo.test@example.com, no name saved. 2. Open Home. | The greeting ends with the initial: "Goeiemiddag, T." It used to end with the name part of the email. | Pass (demo copy) |
| S33-69 | Greeting | Same letter as the account button | 1. Compare the greeting with the round button at the top right. | Both show T. | Pass (demo copy) |
| S33-70 | Greeting | A name on the profile | 1. Save "Thabelo Netsianda" on the profile. 2. Open Home. | The greeting uses the first name: "..., Thabelo." | Pass (demo copy) |
| S33-71 | Greeting | Salons tab | 1. Open Salons with no name saved. | The same initial. | Pass (demo copy) |
| S33-72 | Greeting | Logged out | 1. Open Home logged out. | The greeting with no name. | Pass (demo copy) |

