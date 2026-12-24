# Phase 9b: Ridership

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** see how many weekday riders a proposal would have, as a range, and what each would cost.

**Status:** built 2026-12-23. The [method](../methods/ridership.md) was decided before (G6).

## Without setting anything up

- One entry in Analyze, under What runs. Its only input is which transit routes, and a forecast year where there is a forecast.
- It is always about both networks, so there is no Network to choose. A transit route that is in both, or has a count of its own, is its own past.
- Which one is a change of which comes from Compare, and can be corrected in the table.
- Counts come from the tables of transit routes, typed or from a file. Without any, the panel says so and opens that table.

## What the panel has

1. Existing, and three scenarios of the same weight, **Conservative**, **Typical** and **Optimistic**: weekday riders, change, cost per rider.
2. Existing, proposed and change: trips, revenue hours.
3. The transit routes that change most, each with its count and its range.
4. For one new transit route by itself: what it is compared with, each with a button to leave it out, and how many of its likely riders already have transit.

The table has every transit route, and what the new ones are compared with.

## Warnings

| When | Says |
|---|---|
| No count | No weekday riders |
| A count, and no trips on the day | Riders without weekday trips |
| Fewer than 3 to compare with | Too few transit routes with riders |
| More than twice or less than half the trips | Over twice or under half the trips |
| Too few loops, or too few that are not | Loops and other transit routes compared |
| The third closest has less than half or more than twice its demand or trips | Few similar transit routes |

## Decided while building

- **What the worker finds and what the page works out are apart.** The worker says what runs and who is near. The page applies counts, pairs and what is left out, so any of them changes the estimate at once.
- **Changed or new.** A transit route is new when it is a change of none, when it becomes a loop or stops being one, when it changes between bus and rail, or when what it is a change of is near less than half of its likely riders.
- **Nothing on the map.** Each figure is of a whole transit route, as in Service and cost.
