# Studio monthly vote: test cases

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|---|---|---|---|---|---|
| ST-01 | Earnings hidden | Voters | Open Studio as a member who is not a designer | No mention of what designers earn anywhere on Studio; a winner shows "Designed by <name>". | |
| ST-02 | Earnings for designers | Designer | Open Submit, and your own designs | Submit explains the monthly vote and the 1.5% of Pluger's earnings for that month; a winning design says "Monthly winner". | |
| ST-03 | Countdown | Before the vote | Open Studio on 3 Dec | "Next vote opens in 25d …" counting down every second; "Voting is open for 72 hours: Tue, 29 Dec, 00:00 to Fri, 01 Jan, 00:00". Vote buttons say "Soon" and vote counts are hidden. | |
| ST-04 | Countdown | During the vote | Open Studio on 30 Dec | Gold "Voting closes in 1d …"; Vote buttons work; counts and "Most votes" sort show. | |
| ST-05 | Switch | When it opens or closes | Keep Studio open across 29 Dec 00:00 | The page switches by itself from "Next vote opens in" to "Voting closes in". | |
| ST-06 | Rules | Votes | During the vote: vote, vote again, take it back, try your own design | One vote per design; taking it back works; your own shows "Yours". Outside the vote the database refuses votes. | |
| ST-07 | Winner | Close | After 1 Jan 00:05 | The design with the most votes shows as "Last winner: <title>" with the designer, votes and month; votes start again at 0; other designs stay. Tie: the one submitted first wins. | |
| ST-08 | Prize | Admin | Admin, Money after a vote closes | "Studio prizes to pay (1)" with the month, winner, votes, Pluger's commission and the 1.5% prize; Money tab count includes it; Mark as paid removes it from the count. | |
| ST-09 | No per-sale share | Orders | Buy a product made from a Studio design | No designer share comes off the order; Pluger keeps the full 14%. | |
| ST-10 | Dates | Your designs | As a designer, open Studio and look under Your designs | A design waiting shows "In the next vote: Tue, 29 Dec, 00:00 to Fri, 01 Jan, 00:00"; during the vote "N votes so far. Voting closes Fri, 01 Jan, 00:00."; a winner shows "Your design won the November 2026 vote, which closed 01 Dec 2026 at 00:00. You earn 1.5% of Pluger's earnings for November 2026."  A design picked as a winner by hand before the monthly vote shows "Picked as a winner on 3 Dec 2026. You earn 1.5% of Pluger's earnings for December 2026." | |
