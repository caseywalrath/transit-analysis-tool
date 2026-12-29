# Fourth set of app issues

**Status:** Approved by the lead on December 28, 2026, 4:29 PM Denver, with the recommended answers to D1 to D10. Built and published on December 28, 2026, and waiting for the lead's test.

The [review](https://claude.ai/artifact/Y614kmnC83gWv7PpxadSCy) has the findings behind each item. The numbers here are those of the review.

The lead changed one name. The view of Travel Times for trips from and to a place is called **Location**.

## What is built

| Part | Items | What the user gets |
|---|---|---|
| Large networks | 1, 14 | **People** in Service Levels and Paratransit wait for **Run** on a large network. The setup panel shows the size of the map |
| Lists and tables | 2, 16 | **Select all** and **Select none** in long lists. A click anywhere in a row selects it |
| Names | 7, 9, 13, 15 | **Entire network**, **None**, **Entire project + 1 mi** and **One-seat trip up to** |
| Service Levels | 4, 8 | Percentages of an area's residents and jobs. **Not near** is shaded when it is selected |
| Shape of the map | 3, 6 | Hexagons, census areas or polygons in Area Profile and Service Equity |
| GTFS layers | 5 | A copy of a layer for the proposed network, on the same file |
| Polygons | 11 | A handle that moves the whole polygon |
| Travel Times | 10, 12 | **Location** in both directions. **Between** for areas, with the shortest, median and longest trip, and arrows |
| Paratransit | 17 | **Commingling** as the fourth view |
| Market Analysis | 18 | **Segments**, the supported frequency of each part of a route |

## How it is checked

- Unit tests with made-up networks, routes and areas where the answer is known by hand.
- UTA's public feed: segments of all of its routes, both directions of three locations, trips between areas, and a copy of the layer.
- Browser tests of each changed panel.

Saved projects from before open with the same places and settings. The changelog names the figures that change.
