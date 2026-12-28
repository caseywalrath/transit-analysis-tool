# Plan: Commute Flows

> **Status:** The project lead approved Phase 1 on December 26, 2026, with the recommended answers to D1 and D2. The lead approved Phase 2 the same day, with the recommended answers to D3 to D6. Both phases are published and wait for the lead’s test.
>
> **What differs from the plan in Phase 1:** in twelve states, land outside cities is listed by town or township instead of by county. The map starts with geometric classes. The files for all states take 65 MB.
>
> **What differs in Phase 2:** the arrow is on the line, past its middle, because many arrows would meet at one workplace. Pairs below 50 jobs are only in the totals. An area can be larger than in other analyses, up to 1,000 map squares, because the seven Denver counties need 608.

Commute Flows is one new analysis, built in two phases. Phase 1 shows where an area’s residents work and where its workers live. Phase 2 sorts the commutes between cities, or areas you draw, by the transit trip they have, and ranks the largest gaps.

## Decisions for the lead

The plan assumes the recommended answers. D1 and D2 are needed before Phase 1, and the rest before Phase 2.

| # | Question | Recommendation | What it means in use |
| --- | --- | --- | --- |
| D1 | One analysis, or two? | One, **Commute Flows**, under Market and Ridership. **Show** switches between Where residents work, Where workers live, and Connections | The Analyze menu gets one more entry |
| D2 | How are small numbers shown? | Below 50 as “<50”. Others are rounded to two digits. No line is drawn below 100 jobs | Small places have mostly “<50” rows. In our Denver check, flows of 100 to 199 jobs typically changed by 12% in one year |
| D3 | What is the longest acceptable trip? | 60 minutes door to door, with the wait. It can be changed in each result | This matters most. In the Denver area, 8% of commutes have such a trip in 45 minutes, 16% in 60 and 31% in 90. We chose 60 as a round number, not from a published standard |
| D4 | How far do people walk to and from stops? | Half a mile at each end, as Travel Times uses between places | With a quarter mile at the work end, commutes without a stop near both ends rise from 48% to 59% |
| D5 | What counts as a gap? | A commute with no trip within the limit. The result says whether the trip is too slow or a stop is missing. Trips with transfers are not gaps, but they have their own columns | You can tell whether a gap calls for faster service or for new coverage |
| D6 | Which areas can be compared? | Cities, or polygons in the project | A large city such as Denver is too coarse as one area. You would draw or import districts for it |

## Phase 1: where residents work and where workers live

You choose a study area or polygon and see its commutes in either direction. This phase needs no transit data and runs at once.

![Sketch of Commute Flows for Aurora](commute-flows-area.png)

This sketch uses real 2024 commutes and is not the finished design.

- **Map:** census tracts colored by these jobs per square mile, up to about 30 miles from the area. The panel says how many jobs are farther away.
- **Panel:** the share of residents’ jobs inside the area, jobs held by residents, jobs located there, and the six main cities. The survey’s work-from-home share stands beside them, because LODES cannot see remote work.
- **Table:** every city, with jobs, share, and the jobs that pay up to $1,250 a month. Places outside a city are listed as the rest of their county.
- **Partial tracts:** where your boundary cuts a tract, its commutes are shared out by where residents and jobs are, block by block. Other analyses already do this.

**It is ready when** the city table for a whole city matches the Census Bureau’s OnTheMap for two places in different states, before rounding. OnTheMap uses the same source.

## Phase 2: connection gaps

**Connections** compares every pair of cities or polygons in the study area. It waits for **Run**, as Jobs within reach does.

![Sketch of Connections for the Denver region](commute-flows-connections.png)

This sketch shows only flows of 500 or more jobs between 16 large cities, so its 9% differs from the 16% for all commutes.

Each commute goes into the first group that fits:

1. **Walk:** the walk takes 20 minutes or less. These are left out of the gaps.
2. **No stop near:** home, work or both are more than the walking limit from any stop. The table says which end.
3. **One seat, One transfer or Two transfers:** the fewest transfers that reach work within the limit. A slower one-seat ride within the limit counts as one seat.
4. **Over 60 min:** there are stops at both ends, but no trip within the limit.

The map draws the largest gaps as lines. A line’s width is the number of jobs without a trip, and its color is the share that has one. The table has every pair, with the percent in each group. Commutes inside one area are a row without a line.

With a proposed network, **Compare** shows how many commutes gain or lose a trip for each pair, and how many change from a transfer to one seat.

### How trips are found

- The trip planner is the one Travel Times uses. People leave between 7 and 8 AM, and the time is the median over that hour. The hour can be changed.
- Tract commutes are shared among block groups by residents, and among work blocks by jobs. The app then plans a trip from the middle of each block group.
- LODES does not say when people work. The result therefore describes the morning trip for everyone, including people who work other shifts.
- People walk to the first stop. Park-and-ride is not counted, so commuter rail and express routes look weaker than they are.

### What the Denver test showed

We ran the method on the 2024 commutes of seven Denver-area counties, about 1.48 million jobs, with RTD’s timetable for January 8, 2027.

- **The shortcut is accurate enough.** We compared it with planning a trip for every home block. For the 418 city pairs with 500 or more jobs, the share with a trip differed by 0.1 points at the median. Nine in ten pairs were within 1.8 points, and the largest difference was 16.2.
- **One point for each tract is not accurate enough.** In a run with a shorter walk at the work end, one pair in ten was off by more than 7 points. The plan does not use it.
- **The reason for a gap differs by pair.** From Aurora to Denver, 53% of commutes take over 60 minutes and 29% lack a stop near one end. From Highlands Ranch to Denver, 65% lack a stop.
- **Most suburban pairs are gaps at 60 minutes.** Of 345 pairs between different cities, half have a trip for less than 1% of their commutes. The ranking by jobs, the reasons and the comparison of networks will therefore be more useful than the count of gaps.
- **Speed is workable.** The seven counties would take about 45 seconds outside a browser. One city takes less.

**The checks are done.** We compared 24 trips with a public trip planner, repeated the Denver figures above, tested a second agency, and compared 750 tracts with the transit commuters in the Census survey. The [method](../methods/commute-flows.md#checks-of-transit-trips) has the results.

## Data

The yearly workflow that copies jobs would also copy LODES commutes for every state to our site.

- Each state’s file holds pairs of tracts, split where a city boundary cuts a tract. City totals therefore match the Census Bureau’s block data exactly.
- Each file also holds commutes to and from other states, so a border area needs no guesswork.
- Colorado takes 0.9 MB and California 7.0 MB in this form. We estimate about 60 MB for the country, beside 13 MB of jobs data today. The browser downloads only the states an area needs.
- Michigan’s newest year is 2021 and Alaska’s is 2016. The result shows the year and warns when a study uses two.

## Order of work

Both phases are on one branch, because the lead approved Phase 2 before Phase 1 was published. Phase 1 adds the new analysis to saved projects, so an older copy of the app cannot open them. Your own trip tables could later use the same Connections view, because it only needs trips between areas.

## Risks

| Risk | What limits it |
| --- | --- |
| Someone reads commutes as riders | The app never multiplies them by a transit share. Labels say jobs or commutes, never riders |
| The list shows only the largest cities | Polygons can split them, and the table can be sorted by share or by reason |
| A headquarters draws jobs that are elsewhere | Method says so. LODES gives no way to correct it |
| The 60-minute limit decides the result | The limit is at the top of the panel and in the legend, so it goes into every export |
| A large region is slow | Progress shows and can be stopped. A test sets the largest area that is allowed |

## Left out

- **A filter for areas that support transit.** The West Virginia plan compared flows with transit need. We tried a similar filter on Denver, with approximate densities, and 12 of the 15 largest gaps stayed the same. It can be added if you want it.
- **Park-and-ride, driving times and ridership.** Each needs data or a method that we do not have.
- **A column in Route Access** for jobs with both ends near a route. It fits after Phase 2.

## Not verified

- Connections against published figures outside the Denver area. A run for Salt Lake City looked plausible
- How long the yearly copy takes for all states
- The license terms of LODES

The [research](../research/travel-patterns.md) has the sources and the consultants’ plans behind this design.

## Build cards

This part is for the agents who build it. Paths are under `src/` unless they say otherwise. The class of agent is in brackets, as in `AGENTS.md`: P plans and integrates, I implements, S does bounded structural work. The planner writes the full cards when a phase is approved.

### Phase 1

**1.1 Copy the commutes [I].** A new script beside `tools/jobs.mjs`, run by `jobs-data.yml` after the jobs, writes `flows/<state>.bin.gz` and `flows/years.json` to the `data` branch. `pages.yml` takes the folder along.

- It adds up LODES `od_main` and `od_aux`, all jobs (JT00), with `S000` and `SE01`. The unit is a 2020 tract with a place (`tabblk2020` and `stplc` of the state's crosswalk). A block without a place belongs to the rest of its county.
- A state's file has every pair with either end in the state. Commutes to other states come from the other states' `od_aux` files.
- The file holds a version, the list of units with names, then pairs grouped by workplace, as columns of variable-length integers. The research measured the sizes with this layout.
- **Edge cases:** a state without a new year keeps its newest one. A missing `aux` file fails the run. Connecticut's files may use counties or planning regions, so match them as `data/census.ts` does.
- **Done when:** the totals of each file equal the sum of its source files. Colorado's Aurora to Denver is 58,183 jobs for 2024.

**1.2 Read them [I].** *New* `data/flows.ts`, on the shelf and in the cache like `data/jobs.ts`, with typed arrays. A pair that is in two states' files counts once. A state without a file leaves its part out, with a warning, and never as zero.

**1.3 The answer [P].** *New* `engines/flows.ts` shares a unit's commutes by the blocks inside the boundary: homes by residents, workplaces by jobs. *New* `data/commuteFlows.ts` returns units for the map, cities for the table, totals, years and what lies beyond the map. Both ends inside the area use the product of the two shares.

**1.4 Kind, saved shape and screens [P, then I].** The result kind is `flows`. Follow [Adding an analysis](../architecture.md#adding-an-analysis), with project version 17, a sample of version 16 and a check in `brokenLinks`. The map has its own color ramp, light and dark. The rounding of D2 is one function that the panel, table, legend, exports and Search all use.

**1.5 Words and documents [S].** The menu sentence, Method, sources and credit, planners' words (commuter, LODES, OnTheMap, origin-destination, desire lines), a new method document in `docs/methods/`, [Analyses](../analyses.md), the guide and the changelog.

### Phase 2

**2.1 Arrivals by number of rides [P].** `route` in `engines/raptor.ts` can also return the earliest arrival after each number of rides, from the same run. The existing results must stay the same, which the recorded tests hold.

**2.2 Connections [P].** *New* `engines/connected.ts` has the groups and their order. *New* `data/connections.ts` starts a search from the middle of the residents of each block group, reads the times at the stops near each work block, and shares out the commutes. It pauses, reports progress and can be stopped.

- **Tests on a made-up network:** a one-seat ride of 55 minutes beside a trip with a transfer of 35 minutes counts as one seat. At a limit of 50 minutes it counts as one transfer. A home without a stop, a workplace without a stop, both, and a walk of 19 and 21 minutes each go to their group. The groups of a pair add up to its jobs.
- **Edge cases:** no transit route runs that day, a drawn transit route without a schedule, a polygon that overlaps another, a unit with commutes but without residents in 2020, and a study area across two states.

**2.3 Lines on the map [P].** Curved lines with an arrow at the workplace, at most 30, none below 100 jobs. A click selects the pair's row. The layer order is in `map/layers.ts`.

**2.4 Panel, table and Compare [I].** Compare follows `comparing` in `data/answering.ts`. Equal networks give no change.

**2.5 Check the method [P].** The checks listed under Phase 2, with the results in the method document. RTD's feed stays out of the repository, so the tests use a made-up network.

### Checks for both phases

`pnpm typecheck`, `pnpm test`, `pnpm build` and `pnpm test:e2e` from `v3/`, the app in light and dark and by keyboard alone, and a review before the pull request. No figure of another analysis changes, and `METHOD` stays as it is unless 2.1 changes a result.
