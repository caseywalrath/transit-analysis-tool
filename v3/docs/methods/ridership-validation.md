# Ridership: validation

**Answers:** how well the [ridership method](ridership.md) would have done on riders that were really counted, and what may be said about its estimates.

**Status:** run on 2026-12-23, and every table worked out again that day with the published method. Public data only.

## In short

| Question | Tested on | Result |
|---|---|---|
| How far off is a new transit route? | 420 existing bus routes, each estimated as if it were new | Off by 19%, median. 94% within a factor of 2 |
| Does it lean high or low? | The same | No. 51% too high, 49% too low. All together 0.99 of the count |
| Does the range hold? | The same | 95% |
| And for transit routes that were really launched? | 16 launches | 12 of 16 within a factor of 2, and inside the range |
| How do riders follow a change of trips? | 50 changes in Pittsburgh | A response of 0.65 (0.42 to 0.88) |
| The same at another agency? | 25 changes in Portland | 0.44 (0.38 to 0.65) |
| Does that range hold? | Both | 60% and 68% |

**Off by, median:** half of the estimates are closer than this. **Range held:** the count was between Conservative and Optimistic. **Within a factor of 2:** between half and twice the count.

## What may be said

| Say | Do not say |
|---|---|
| The right order of magnitude, from transit routes of the same agency that already run | A forecast to the nearest hundred |
| Conservative, Typical and Optimistic, together | Typical alone |
| Typical is passed about as often as not | Typical is the most likely number |
| Several together are surer than each one | The scenarios of each, added up |
| What the change of the network would do by itself | What riders will be in a certain year |

How many were counted for each 1,000 estimated, for 8 in 10 existing bus routes:

| Estimate | Bus routes | Counted, for each 1,000 estimated |
|---|---:|---:|
| Under 200 | 53 | 570 to 2,330 |
| 200 to 1,000 | 123 | 570 to 1,520 |
| 1,000 to 3,000 | 120 | 660 to 1,350 |
| 3,000 and over | 124 | 750 to 1,270 |

## Data

| | Riders | Timetable | Bus routes tested | Weekday riders, median | Riders per revenue hour, median |
|---|---|---|---:|---:|---:|
| Salt Lake City | [UTA](https://maps.rideuta.com/server/rest/services/Hosted), average of September to November 2026 | Winter 2026–27 | 59 | 681 | 12.2 |
| Pittsburgh | [PRT](https://data.wprdc.org/dataset/e6c089da-43d1-439b-92fc-e500d6fb5e73), April 2026 | February 2026 | 94 | 791 | 17.8 |
| Chicago | [CTA](https://data.cityofchicago.org/resource/bynn-gwxy.csv), September 2026 | December 2026 | 124 | 3,868 | 33.2 |
| Portland | [TriMet](https://trimet.org/about/performance.htm), fall 2026 | December 2026 | 71 | 867 | 17.8 |
| Miami | [Miami-Dade](https://www.miamidade.gov/resources/transportation_publicworks/documents/rtr/2026-07-monthly-ridership-report.pdf), July 2026 | November 2026 | 72 | 1,329 | 17.7 |

- **Tested** are bus routes with a count, trips on the weekday and hours. Rail was left out: no agency has enough of it to compare with.
- Residents and jobs are those the app uses. The estimates come from the app's own code.
- Salt Lake City, Pittsburgh and Chicago were used while the method was chosen. **Portland and Miami were not**, and came after it was settled.
- The files are not in this repository. They are the agencies', and large.

## New transit routes

### Existing bus routes, each as if it were new

Each is taken out, and estimated from the others of its agency.

| | Bus routes | Off by, median | Within a factor of 1.25 | Within a factor of 1.5 | Within a factor of 2 | Range held |
|---|---:|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 29% | 41% | 68% | 90% | 92% |
| Pittsburgh | 94 | 20% | 56% | 82% | 95% | 96% |
| Chicago | 124 | 11% | 77% | 91% | 99% | 99% |
| Portland | 71 | 26% | 42% | 70% | 93% | 94% |
| Miami | 72 | 24% | 47% | 75% | 89% | 93% |
| **All** | **420** | **19%** | **56%** | **80%** | **94%** | **95%** |

The two agencies that had no part in choosing the method did about as well as the others: 25% off, 91% within a factor of 2, 94% held.

### Against a simpler way

**One rate for all** is the agency's middle riders per revenue hour, times the hours of the transit route.

| | Off by, method | Off by, one rate | Within a factor of 2, method | Within a factor of 2, one rate |
|---|---:|---:|---:|---:|
| Salt Lake City | 29% | 35% | 90% | 80% |
| Pittsburgh | 20% | 31% | 95% | 89% |
| Chicago | 11% | 18% | 99% | 93% |
| Portland | 26% | 33% | 93% | 87% |
| Miami | 24% | 28% | 89% | 88% |
| All | 19% | 27% | 94% | 88% |

Most of the right size comes from the hours alone. The similar transit routes add which ones do better or worse for their hours.

### By size

| Weekday riders | Bus routes | Off by, median | Within a factor of 2 | Range held | Estimate for each rider counted, median |
|---|---:|---:|---:|---:|---:|
| Under 200 | 54 | 41% | 76% | 81% | 1.23 |
| 200 to 1,000 | 124 | 25% | 94% | 95% | 1.09 |
| 1,000 to 3,000 | 125 | 18% | 97% | 98% | 1.00 |
| 3,000 and over | 117 | 11% | 100% | 100% | 0.96 |

### High or low

| | Bus routes | Too high | Too low | Total, of the real one | 8 in 10 estimates, of the count |
|---|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 49% | 51% | 0.88 | 0.63 to 1.75 |
| Pittsburgh | 94 | 49% | 51% | 0.96 | 0.70 to 1.52 |
| Chicago | 124 | 53% | 47% | 1.01 | 0.84 to 1.40 |
| Portland | 71 | 55% | 45% | 0.97 | 0.63 to 1.71 |
| Miami | 72 | 49% | 51% | 0.99 | 0.67 to 1.65 |
| All | 420 | 51% | 49% | 0.99 | 0.69 to 1.55 |

- **No correction would help.** What is off is scatter, not a lean.
- **Few riders come out too high and many too low**, because an estimate goes toward the middle of its peers. Sorted by the estimate, which is all that is known beforehand, 49% to 53% are too high at any size.

### Several at once

Some of an agency's bus routes are drawn at random, 400 times, taken out together and estimated from the rest. The figures are of their total.

| | 3 at once: total, of the real one | Range held | A quarter at once: total, of the real one | Range held |
|---|---:|---:|---:|---:|
| Salt Lake City | 0.65 to 1.26 | 96% | 0.72 to 1.03 | 92% |
| Pittsburgh | 0.77 to 1.27 | 99% | 0.87 to 1.07 | 99% |
| Chicago | 0.89 to 1.15 | 100% | 0.97 to 1.06 | 100% |
| Portland | 0.75 to 1.35 | 99% | 0.82 to 1.10 | 99% |
| Miami | 0.79 to 1.31 | 96% | 0.88 to 1.09 | 99% |

Totals are for 8 in 10 draws. The range is wider than existing transit routes need. It is that wide for launches.

### Transit routes that were launched

Existing transit routes have proved themselves, so they flatter any such test. These 16 first appear in the counts of Salt Lake City since 2018, Portland since 2022 and Chicago in 2016. Some replaced an earlier one. Only those that already ran were peers.

| | | Weekday riders | Conservative | Typical | Optimistic | Typical, of the count | Range held |
|---|---|---:|---:|---:|---:|---:|---|
| Salt Lake City | 830X Utah Valley Express, bus rapid transit | 8,557 | 2,512 | 5,024 | 10,048 | 0.59 | Yes |
| Portland | FX2 Division, bus rapid transit | 8,501 | 3,333 | 6,666 | 13,332 | 0.78 | Yes |
| Salt Lake City | 603X Ogden Express, bus rapid transit | 4,484 | 1,370 | 2,740 | 5,480 | 0.61 | Yes |
| Salt Lake City | 1 South Temple | 2,973 | 1,438 | 2,877 | 5,754 | 0.97 | Yes |
| Salt Lake City | 602 Wildcat Shuttle, campus | 1,520 | 81 | 224 | 448 | 0.15 | **No, above** |
| Salt Lake City | 50X Mid-Valley Connector, bus rapid transit | 1,448 | 899 | 1,798 | 3,596 | 1.24 | Yes |
| Salt Lake City | 4 400 South | 1,441 | 580 | 1,159 | 2,318 | 0.80 | Yes |
| Portland | 40 Tacoma/Swan Island | 1,270 | 980 | 1,961 | 3,922 | 1.54 | Yes |
| Portland | 86 148th Ave | 708 | 430 | 859 | 1,719 | 1.21 | Yes |
| Chicago | 31 31st | 582 | 275 | 550 | 1,100 | 0.94 | Yes |
| Salt Lake City | 823 Springville/Spanish Fork | 507 | 253 | 602 | 1,204 | 1.19 | Yes |
| Salt Lake City | 417 North Redwood Rd | 497 | 359 | 734 | 1,468 | 1.48 | Yes |
| Salt Lake City | 126 12600 South | 264 | 176 | 352 | 705 | 1.34 | Yes |
| Salt Lake City | 871 Tech Corridor Rail Connector | 112 | 125 | 250 | 501 | 2.24 | **No, below** |
| Salt Lake City | 219 South Redwood Rd | 99 | 137 | 273 | 546 | 2.77 | **No, below** |
| Salt Lake City | 601 Ogden Trolley | 83 | 139 | 278 | 556 | 3.35 | **No, below** |

- 9 of 16 within a factor of 1.5, and 12 within 2. One rate for all has 8 within 2.
- **Why the range is at least half to twice the middle:** the peers alone held 8 of these 16, against 80% of existing ones. That rule was made after seeing these launches, so the 12 of 16 are not a test of it.
- **Several launched as one proposal:** the 12 of Salt Lake City carried 21,984, and the estimate is 16,300 (12,900 to 23,200). The 3 of Portland carried 10,479, and the estimate is 9,500 (6,000 to 16,500).

### How much the range of the peers gives

| | Bus routes | Peers alone held | As shown, at least half to twice the middle |
|---|---:|---:|---:|
| Salt Lake City | 59 | 83% | 92% |
| Pittsburgh | 94 | 76% | 96% |
| Chicago | 124 | 81% | 99% |
| Portland | 71 | 77% | 94% |
| Miami | 72 | 85% | 93% |
| All | 420 | 80% | 95% |
| Launched | 16 | 50% | 75% |

The lowest and highest of 8 should hold a ninth 78% of the time at any agency. That is about what happened, so nothing here is fitted to these five.

## Transit routes that change

### Pittsburgh

Eight [old timetables](https://data.wprdc.org/dataset/d0175115-c16b-48a0-b2cc-ca967b23bd40) between 2017 and 2026 against the riders of April and May. A case is a bus route with 100 riders or more whose weekday trips changed by 15% or more. Each is measured against the bus routes that did not change in that time.

| | Cases | Response | 95 of 100 resamples | Typical off by, median | Assuming no change, off by |
|---|---:|---:|---:|---:|---:|
| Within a year | 50 | 0.65 | 0.42 to 0.88 | 7% | 16% |
| More trips | 13 | 0.63 | | | |
| Fewer trips | 37 | 0.66 | | | |
| Changed by 30% or more | 20 | 0.66 | 0.38 to 0.97 | 11% | 28% |
| Over two or more years | 88 | 0.58 | 0.42 to 0.73 | 12% | 19% |

**How often a range held.** The app shows the first. The second allows for the ups and downs of any transit route, since riders of one that changes nothing still move by −8% to +10% in a year, for 8 in 10 of them.

| Range of the response | Within a year | Allowing for ups and downs | Two or more years | Allowing for ups and downs |
|---|---:|---:|---:|---:|
| 0.5 to 0.8, as published | 32% | 58% | 20% | 41% |
| **0.3 to 1.0** | **60%** | **66%** | **41%** | **53%** |
| 0.1 to 1.2 | 74% | 82% | 66% | 73% |

**By size of the change**, within a year:

| Trips | Cases | Trips after, of before | Riders after, of before | Typical | Range held |
|---|---:|---:|---:|---:|---:|
| 15% to 30% fewer | 29 | 0.80 | 0.87 | 0.86 | 59% |
| Over 30% fewer | 8 | 0.61 | 0.84 | 0.73 | 25% |
| 15% to 50% more | 12 | 1.24 | 1.18 | 1.15 | 83% |
| Over 50% more | 1 | 2.00 | 1.51 | 1.57 | 1 of 1 |

**Deep cuts lost fewer riders than estimated.** Eight cases are too few to set a figure by. They say that losses from a deep cut may be overstated.

### Portland

[Route reports](https://trimet.org/about/performance.htm), 2022 to 2024. Changes are of revenue hours, as trips are not in them.

| Changed by | Cases | Response | 95 of 100 resamples | Range held | Typical off by, median | Assuming no change, off by |
|---|---:|---:|---:|---:|---:|---:|
| 5% or more | 55 | 0.43 | 0.38 to 0.62 | 45% | 6% | 8% |
| 10% or more | 25 | 0.44 | 0.38 to 0.65 | 68% | 9% | 19% |
| 15% or more | 19 | 0.43 | 0.38 to 0.63 | 68% | 11% | 22% |

For small changes, the range is narrower than what riders do anyway.

### High or low

| | Cases | Typical too high | Typical too low |
|---|---:|---:|---:|
| Pittsburgh, within a year | 50 | 22 | 28 |
| Pittsburgh, two or more years | 88 | 37 | 51 |
| Portland, 10% or more | 25 | 17 | 8 |

## Tried and not used

| Instead | What happened |
|---|---|
| Demand per acre alone, or trips alone, to find similar transit routes | Worse than both together |
| Residents and jobs nearby, or the route score | Worse than demand per acre |
| All other transit routes in place of 8 | Off by 34%, 26% and 17% in Salt Lake City, Pittsburgh and Chicago, against 27%, 19% and 13% |
| 3 or 5 similar ones, with nothing widened | The range held 48% and 66% |
| Peers by demand alone, times the hours | 2 to 17 points further off, and in Salt Lake City the same |
| Those peers, with a response of 0.65 to the trips | 32% to 71% off, against 12% to 36% |
| The peers as they are, with a response of 0.65 to the difference in trips | The same for existing ones. 11 of 16 launches within a factor of 2, against 12 |
| Peers by demand and a quarter as much by trips, with 0.65 | No better overall: closer in one agency, further off or the same in four. 10 of 16 launches within a factor of 2, against 12 |
| A factor to correct high or low | Nothing to correct |
| A response between transit routes, 1.2 to 1.5 | Agencies put trips where riders are. Doubling the trips of a new transit route still does this: see [the method](ridership.md#frequency-of-a-new-transit-route) |

The first four were tried on three agencies with a stand-in for the app: who is near the path, not near stops. The next three were tried on all five, and there "off" counts too low and too high alike: half of the count is 100% off.

## What was not tested

- **Rail**, weekends, and agencies with only a few bus routes.
- **A whole new network**, with the timetable and the counts from before and after.
- **Another path:** that riders follow the likely riders near the stops with the same 0.3 to 1.0 is an assumption.
- **A faster or slower ride:** the values are published ones. Pittsburgh's data were too weak to test them.
- **Small cities:** the smallest of the five has 59 counted bus routes.
- **Counts and timetables are months apart** in Miami and Chicago. A transit route that changed in between looks further off than it was.

## How to repeat it

1. Take an agency's timetable and its weekday riders by transit route, of the same season.
2. Add both to a project, and open Ridership. Its worker gives every transit route's trips, hours, demand per acre and kind.
3. For each bus route, call `peersOf` with all the others and `fromPeers` with its hours (`src/engines/ridership.ts`), and compare with its count.
4. For launches, leave everything launched out of the peers.
5. For changes, compare the same month of two years. Take off the middle change of the transit routes whose trips stayed within 5%, then fit the logarithm of riders to that of trips through zero.

`test/ridership.test.ts` keeps the method itself from changing unnoticed.
