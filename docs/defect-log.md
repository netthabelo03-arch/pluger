# Defect log

| ID | Sprint | Test case | What happened | Expected | Severity (Must / Should / Could) | Status | Fixed in |
|----|--------|-----------|---------------|----------|----------------------------------|--------|----------|
| D-001 | 1 | S1-14 | After Apply to sell, the screen stayed on the form; the shop only showed after a reload | The shop's "Waiting for approval" page shows at once | Must | Fixed | Sprint 1 (going to the screen already showing now redraws it) |
| D-002 | 1 | S1-16 | A price error stayed under the box after the price was corrected | The error goes as soon as the field is changed | Should | Fixed | Sprint 1 |
| D-003 | 6 | S6-19 | Add a route refused the distance "0.7(km)" ("Enter the distance in km, between 0.5 and 100") | Distance accepts 0.7, 0,7, 0.7 km, 0.7(km) and 700 m; the box shows "km" | Must | Fixed | 2 Dec (found by the founder) |
| D-004 | 8 | S8-15 | After the D-003 fix went live, a tab already open still refused "4 (km)" (it kept running the old code) | Open tabs notice a new version and load it | Should | Fixed | 2 Dec (found by the founder) |
| D-005 | 5 | Report a problem | Reporting a problem on a delivered order (or "It never arrived") showed "Something went wrong": the database rule built its list of allowed reasons wrongly (malformed array literal) | report_problem adds single reasons with array_append (`supabase/015_fix_report_problem.sql`); the Sprint 5 test that checked the faulty line now checks the fixed one | Must | Fixed | 2 Dec (found by the founder) |
| D-006 | 4 | Studio votes, Launch usage, shop reviews | Progress bars stayed empty on the live site: the Content-Security-Policy blocks style="…" attributes (found while checking the new shop page) | Widths are set from script (`el()` uses element.style), which the policy allows | Should | Fixed | 2 Dec |
