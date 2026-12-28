# Third set of app issues

**Status:** Approved by the lead on December 28, 2026, 11:42 AM Denver, with the recommended answers to D1 to D10. Built on December 28, 2026, published on December 28, 2026, and waiting for the lead's test.

The [review](https://claude.ai/artifact/MRYGALkFcA1nodEgvq9dPC) has the findings behind each item. The numbers here are those of the review.

The lead changed one thing. Arrows in **Commute Flows** go partly into the borders of a city and do not have to meet at its center, because some cities have odd shapes or very large borders.

## What is built

| Step | Items | What the user gets |
|---|---|---|
| 1. Errors and small fixes | 11, 12, 13, 15 | Transfers of a stop count every transit route. The list of stops follows the chosen transit routes. A zone has an **Estimate** button. The simulated weekday takes 7.5 seconds and plays from a bar on the map |
| 2. Shared trips | 14 | Microtransit shows the share of trips that are shared. **Shared rides** can be turned off |
| 3. Controls | 1, 2, 3, 10 | One icon to add a point. Buttons, switches and sliders in place of short dropdowns |
| 4. Commute Flows | 6, 7, 8, 9 | **Into**, **Out of** and **Between** with one list of locations. Workers instead of jobs, with the share of each place's workers. The 10 largest arrows, which end inside the borders |
| 5. Paratransit | 16, 17 | **Area**, **Demand** and **Cost** in one analysis. What a change gains and loses, by group and by piece, and two distances side by side |
| 6. Travel Times | 4 | **From**, **To**, **Between** and **Jobs** in one analysis |
| 7. Market Analysis | 5 | The entire project or chosen places, a straight line or a walk, and separate areas |

## How it is checked

- Unit tests with made-up networks, zones and commutes where the answer is known by hand.
- Commute Flows with the prepared 2024 data for Utah and Colorado, and Paratransit with UTA's public feed and a made-up change.
- Browser tests of each changed panel, in light and dark, with the accessibility check.

Saved projects from before open with the same places and settings. The changelog names the figures that change.
