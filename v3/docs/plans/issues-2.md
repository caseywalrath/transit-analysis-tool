# Second set of app issues

**Status:** Approved by the lead on December 27, 2026, 10:48 PM Denver, with the recommended answers to D1 to D7. Built on December 28, 2026, and waiting for the lead's test.

The [review](https://claude.ai/artifact/TLHKkYxAF1BRNF4LSwigMW) has the findings behind each item. The numbers here are those of the review.

The lead changed two things:

- **Commute Flows** draws arrows in every view. The user chooses whether their width shows all commutes, commutes without a transit trip or commutes with one.
- **The replay of a microtransit day** takes about 5 seconds and then blends back into the usual map. A button starts it.

The lead added one more on December 27, 2026, 11:42 PM Denver: the vehicles and the target wait of a microtransit zone each update the other.

## What is built

| Step | Items | What the user gets |
|---|---|---|
| 1. Reopening and setup | 1, 5, 6, 11, 13 | The Analyze menu goes back to the last result of a kind. **New** makes another. Setup panels ask first what kind of answer is wanted, and then what that answer needs. "Average wait" becomes **Target wait**, and "In service" becomes **Vehicles in service** |
| 2. Transfers | 2, 3, 4 | Stop Analysis shows **Stops** or **Transfers**. A transfer place is a group of stops of different transit routes within 330 feet. The app shows its trips and typical wait, and crossings where riders cannot change. A chosen stop has its nearest stops, distances along the transit route and both directions |
| 3. Commute Flows | 9, 10 | **Area** also takes a city or county by name. **City** shows only the arrows into and out of one city |
| 4. Microtransit | 5, 7, 8 | A zone can be sized by vehicles in place of a wait. Trips can go anywhere, to or from hubs, or between set points. A typical simulated weekday can be replayed on the map |
| 5. Travelshed | 14 | A click on a place shows the walk, the wait and each ride to get there |
| 6. Corridors | 12 | Service Levels can be about lines that are drawn along a street. The table of streets has their names |

Items 2 and 4 make three distances agree: the count of transit routes nearby, the table of waits and the places where riders change.

## How it is checked

- Unit tests with made-up networks and zones where the answer is known by hand.
- Denver's public feed, compared with the figures in the review.
- Browser tests of each new control, in light and dark, with the accessibility check.

Saved projects from before open without a change in their figures, except where the changelog names it.
