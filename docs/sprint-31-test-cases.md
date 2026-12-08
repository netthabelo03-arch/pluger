# Sprint 31 test cases: voice coach and the locked run screen

Branch `sprint-31-voice-and-lock`. Not merged. No database change.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| S31-01 | Start screen | The two switches | 1. Open Pluger Run, Start a run. | "Voice coach" and "Lock the screen while I run" are both on. | Pass (demo copy) |
| S31-02 | Voice | Hear a sample | 1. Press "Hear a sample". | The phone speaks: "5 kilometres. Time, 28 minutes 10. Last kilometre, 5 minutes 31. Average pace, 5 minutes 38 per kilometre." | Pass (demo copy) |
| S31-03 | Voice | It speaks at every kilometre | 1. Start a run. 2. Run past 1 km, then past 2 km. | At 1 km it says the distance, time and pace; from 2 km it also says the last kilometre. | Pass (demo copy, fake GPS) |
| S31-04 | Voice | Switched off, it says nothing | 1. Turn Voice coach off. 2. Run past 1 km. | Nothing is spoken; the screen still counts. | Pass (demo copy) |
| S31-05 | Voice | A phone with no voice | 1. Open on a phone with no speech built in. | A line says the voice cannot speak here; everything else works. | Not run (no such phone to hand) |
| S31-18 | Countdown | Start counts down | 1. Press Start. | A black screen counts 5, 4, 3, 2, 1, then "Go"; the voice says each number. The run then starts. | Pass (demo copy) |
| S31-19 | Countdown | Cancel | 1. Press Start, then Cancel. | The countdown stops, no run is started, and Start is back. | Pass (demo copy) |
| S31-20 | Countdown | With the voice off | 1. Turn Voice coach off. 2. Press Start. | The numbers still show; nothing is spoken. | Pass (demo copy) |
| S31-06 | Lock | A run starts locked | 1. With the lock switch on, press Start. | The black locked screen appears at once, with the ring, distance, time, pace and last kilometre. | Pass (demo copy) |
| S31-07 | Lock | The rest of the screen is gone | 1. While locked, look for the tabs and the normal buttons. | The top bar, tab bar and recorder are hidden; only the locked screen shows. | Pass (demo copy) |
| S31-08 | Lock | Pause and Resume | 1. Tap the big middle button. 2. Tap it again. | It pauses (ring grey, "PAUSED", button turns gold and reads RESUME), and distance stops counting; tapping again resumes. | Pass (demo copy) |
| S31-09 | Lock | End needs a 2-second hold | 1. Tap End quickly. 2. Hold End for 2 seconds. | A quick tap does nothing; holding shows "Keep holding" with a filling ring, then ends and saves the run. | Pass (demo copy) |
| S31-10 | Lock | SOS needs a 2-second hold | 1. Hold SOS for 2 seconds. | The SOS screen opens with the alert armed. | Pass (demo copy) |
| S31-11 | Lock | Slide to unlock | 1. Press "Slide to unlock". | The normal recorder comes back, the run still going. | Pass (demo copy) |
| S31-12 | Lock | Locking by hand | 1. With the lock switch off, start a run. 2. Press "Lock the screen". | The run starts unlocked, and the button locks it. | Pass (demo copy) |
| S31-13 | Lock | A message unlocks the screen | 1. While locked, hold End on a run under 10 seconds. | The screen unlocks and shows "Keep going: a run has to be at least 10 seconds". | Pass (demo copy) |
| S31-14 | Lock | Weak GPS shows on the locked screen | 1. While locked, let GPS accuracy drop past 35 m. | The green "GPS" chip turns red and reads "Weak GPS". | Pass (demo copy) |
| S31-15 | Choices | They are remembered | 1. Turn both off. 2. Reload. | Both are still off. | Pass (demo copy) |
| S31-16 | Finish | The lock never sticks | 1. End a run from the locked screen. | The run's page opens normally, with no black screen left over. | Pass (demo copy) |
| S31-17 | Real phone | On a phone, with earphones | 1. Run outside with Pluger Run and earphones. | The voice speaks over music at each kilometre; the locked screen stays readable in sunlight. | Not run (needs the merge and a real run) |
