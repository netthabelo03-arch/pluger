# Sprint 18 test cases: rewards need the shoe's tracker

Branch `sprint-18-tag-rewards`. Not merged. Needs `supabase/056_tag_rewards.sql`, run at the same time as the merge. All in the Pluger Run app.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| S18-01 | Tracker | A new pair has no tracker | Shoes, add “Blue Pegasus” | “No tracker: this pair counts kilometres but earns no rewards”, with an “Add a tracker (tag)” button. A notice says rewards need the tracker | |
| S18-02 | Tracker | Make the tag (Android) | Press “Add a tracker (tag)” in Chrome on Android and hold a sticker to the phone | “Written. Stick the tag in the shoe, then tap your phone on it once to confirm it.” | |
| S18-03 | Tracker | Make the tag (iPhone) | Press “Add a tracker (tag)” on an iPhone, then “Copy the tag’s link”, and write it with an NFC app | “The tag is made.” with the copy button and the steps. The pair shows “Tracker not confirmed yet: tap your phone on the tag once” | |
| S18-04 | Tracker | Confirm with the first tap | Tap the phone on the shoe | “Blue Pegasus is on. Tag tapped. Start your run within the hour and it counts for rewards.” In Shoes: “✓ Tracker confirmed” and “On by tag ✓” | |
| S18-05 | Tag run | A run started with a tap counts | Tap the shoe, start a run within the hour, run 5 km, finish | The run screen showed “Tag tapped: this run counts for rewards”. The 5 km shows in the reward progress this month | |
| S18-06 | By hand | A pair chosen by hand earns nothing | Press “Wear these for my next run” without tapping, run 5 km | The run screen said “…but not for rewards: tap the shoe’s tag first.” The pair gains 5 km; the reward progress does not move | |
| S18-07 | Tag run | The tap lasts an hour | Tap the shoe, wait 70 minutes, start a run | The run is not a tag run: kilometres on the pair, nothing for rewards | |
| S18-08 | Tag run | Tapping after starting | Start a run, then tap the shoe | That run does not count for rewards | |
| S18-09 | No pair | No pair on | Take every pair off and record a run | The run is saved on no pair and earns nothing | |
| S18-10 | Wrong tag | An old or wrong tag | Make a new tag for the pair, then tap the old tag; open the tag link with the code changed | “This tag is not set up… Open My shoes and make the tag again.” The pair is not put on | |
| S18-11 | Someone else | Another runner taps your shoe | Another logged-in runner taps your shoe’s tag | Their Shoes screen opens; nothing changes on your pair or theirs | |
| S18-12 | Reward | Only tag runs earn | Last month: 24 km of tag runs and 40 km by hand | The reward card says “You ran 24 km…: 2% off”. The pair shows 64 km | |
| S18-13 | Cheating | The phone cannot fake a tap | With the browser’s tools try to set a pair as tapped, or to save a run marked as a tag run | Both are refused by the database | |
| S18-14 | Both phones | iPhone and Android | Do S18-03 to S18-06 on an iPhone and S18-02, S18-04 to S18-06 on Android | The same results on both | |
