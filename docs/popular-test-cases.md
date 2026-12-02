# Test cases: most popular first

Live app. `supabase/014_popular.sql` is applied.

| ID | Test Scenario | Test Case Description | Test Steps | Expected Result | Actual Result |
|----|---------------|-----------------------|------------|-----------------|---------------|
| PO-01 | Home | Most bought on top | Open Home | "Popular now"; the product with the most sales is first (today: Flash, 6 sold). | |
| PO-02 | Home | Views break ties | On another phone (not the seller), open a product nobody bought, then go back to Home | That product moves ahead of the other unsold products. | |
| PO-03 | Views | Once a day | Open the same product 3 times on one phone | My shop shows 1 more view, not 3. | |
| PO-04 | Views | Own product | The seller opens their own product | Views do not change. | |
| PO-05 | Sold | Paid order | Buy 2 of a product with a test payment | My shop shows 2 more sold; it moves up on Home. | |
| PO-06 | Sold | Refund | Admin refunds that order | Sold goes down by 2. | |
| PO-07 | My shop | Order and counts | Seller opens Sell | Products listed most sold first, each with "N sold · N views". | |
| PO-08 | Search | Default sort | Open Search | Sort shows "Most popular"; Newest and price sorts still work. | |
