# Test cases: crew starters approve who joins

Live app, two accounts (A starts a crew, B asks to join). `supabase/013_crew_approval.sql` is applied and `notify` is redeployed.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| CA-01 | Start | Starter is in | A: Run safe, Start a crew, fill in, Start crew | The crew shows "You started this crew", 1 runner, and a "Runners" button (no Join). | |
| CA-02 | Ask | Ask with a note | B: Run safe, the crew, "Ask to join", type "I run 6 min/km", Send request | Button "Requested"; "Waiting for the crew starter. Tap Requested to cancel." Members stay at 1. | |
| CA-03 | Ask | Starter is told | A's phone (notifications on) | "<B's name> asked to join <crew>"; also an email. | |
| CA-04 | Decide | See who is waiting | A: Run safe, "Runners (1)" | Waiting (1): B's name, the note, "Not in other crews yet", Approve and Decline. | |
| CA-05 | Decide | Approve | A taps Approve | Members 2; B's phone: "You're in <crew>" with days, time and meeting point. B sees "Joined". | |
| CA-06 | Decide | Remove | A: Runners, Members, Remove on B | Members 1; B sees "Not this time" and cannot ask again for 7 days. | |
| CA-07 | Decide | Decline | Another runner C asks; A taps Decline | C sees "Not this time"; tapping Ask is not possible for 7 days. | |
| CA-08 | Ask | Cancel | B asks, then taps "Requested" | Back to "Ask to join"; A's waiting count goes down. | |
| CA-09 | Ask | Leave | An approved runner taps "Joined", then "Tap again to leave" | Back to "Ask to join"; members go down by 1. Asking again needs approval. | |
| CA-10 | Limits | 5 waiting | B asks 6 different crews | The 6th: "You have 5 requests waiting. Wait for an answer before asking another crew." | |
| CA-11 | Limits | Note too long | Paste over 120 characters in the note | The box stops at 120 characters. | |
| CA-12 | Privacy | Others | A third account looks at the crew | Only the member count; no names. | |
| CA-13 | Existing | Already in | A runner who joined before this change | Still "Joined" and counted. | |
| CA-14 | Order | Most joined on top | Run safe, choose an area with 2 or more crews | The crew with the most runners is first; "Most joined first" shows above the list. With "Near me", nearest first. | |
| CA-15 | Chat | Open the chat | As the crew starter, and as an approved runner, open Run safe and tap "Crew chat" on the crew | The chat opens under the crew with "No messages yet. Say hi to your crew." or the latest 100 messages, oldest at the top. | |
| CA-16 | Chat | Send | Type "Meeting at the gate 5:30" and press Send (or Enter) | It shows on the right as "You · 05:31" in a gold-tinted bubble; the other member sees it within about 8 seconds with your short name. | |
| CA-17 | Chat | Not a member | A runner who is waiting, declined, or not in the crew looks at the crew | No "Crew chat" button; the database also refuses to show or accept their messages. | |
| CA-18 | Chat | Checks | Send an empty message; paste 600 characters; send 11 messages in one minute | "Write a message first." / "Keep it under 500 characters." / "Slow down: 10 messages a minute at most."; nothing extra is saved. | |
| CA-19 | Chat | Remove | A runner removes their own message; the starter removes someone else's | Both show "Message removed" for everyone; a runner cannot remove someone else's message. | |
| CA-20 | Chat | Leaving | A runner leaves the crew | They no longer see "Crew chat" or the messages; their old messages stay with their name. | |
| CA-21 | Chat | Unread count | Runner A posts 2 messages; runner B opens Run safe | "Crew chat" on that crew shows a gold "2"; your own messages never count; a screen reader hears "Crew chat, 2 new messages". | |
| CA-22 | Chat | Clears on read | B opens the chat, closes it, then opens Pluger on another phone | The count is gone on both; a new message from A brings it back within about 20 seconds. | |
