# Ridership: method

**Answers:** how many riders a change to a transit route, or a new one, would bring on an average weekday.

**Status:** decided by the lead on 2026-12-23 (G6): the range of the response is 0.3 to 1.0. These are the usual numbers. A project can have its own, under Ridership elasticity in Settings. Later that day: a new transit route's range is at least half to twice its middle, and ranges are shown as three scenarios.

**In short:** a changed transit route starts from its own count and follows its trips, less than one for one. A new one gets what the most similar counted transit routes carry per revenue hour. Both are a range. Without counts there is no estimate.

## A transit route that changes

Riders after = riders today × (trips after ÷ trips before) ^ **response**

| | Response | 1,000 riders, 40 trips to 60 | 1,000 riders, 40 trips to 30 |
|---|---:|---:|---:|
| Low | 0.3 | 1,130 | 920 |
| Middle | 0.65 | 1,300 | 830 |
| High | 1.0 | 1,500 | 750 |

Trips are those of a whole weekday, so more frequency and longer hours are one thing.

### Where the numbers come from

| Source | Response | How it was read |
|---|---|---|
| [Berrebi, Joshi and Watkins, 2021](https://arxiv.org/pdf/2002.02493): bus routes of Portland, Miami, Minneapolis and Atlanta over 2012–2018 | 0.66 to 0.78 | In full |
| Evans, 2004, in [Litman's review](https://www.vtpi.org/tranelas.pdf): frequency | 0.5 on average | The review only |
| The same: service expanded to new areas | 0.6 to 1.0 typical, from under 0.3 to over 1.0 | The review only |
| Our own test, below | 0.65, between 0.42 and 0.88 | |

Studies that compare transit routes with each other find far more, 1.2 to 1.5, because agencies put trips where riders already are. Berrebi and others show both on the same data. Those values are not used, and neither are [Montréal's](https://tram.mcgill.ca/Research/Publications/STM_Elasticity_COVID.pdf), which are of that kind.

### Tested on real changes

Pittsburgh publishes its [old timetables](https://data.wprdc.org/dataset/d0175115-c16b-48a0-b2cc-ca967b23bd40) and [monthly riders by transit route](https://data.wprdc.org/dataset/e6c089da-43d1-439b-92fc-e500d6fb5e73). April and May of eight years between 2017 and 2026 give 50 cases of a bus route whose weekday trips changed by 15% or more within a year. Each is measured against the bus routes that did not change that year.

- **The middle:** a response of 0.65, the same for cuts (37) and increases (13).
- **Changing nothing:** riders of a transit route whose trips stay the same still move by −8% to +10% in a year, for 8 in 10 of them.
- **One transit route is not the average.** The scatter grows with the size of the change, which a flat percentage would not show. That is why the range is in the response.

| Range of the response | Held the count a year later | Over two or more years |
|---|---:|---:|
| 0.5 to 0.8, as published | 58% | 41% |
| **0.3 to 1.0** | **66%** | **53%** |
| 0.1 to 1.2 | 82% | 73% |

These allow for the ups and downs that any transit route has. With changes of 5% and more (125 cases), 0.3 to 1.0 held 74%.

### Rules

1. **Too large:** beyond half or twice the trips there is a warning. The test had almost nothing beyond that.
2. **A faster or slower ride:** riders × (minutes per mile after ÷ before) ^ −0.2 to −0.6 ([Litman's elasticities](https://www.vtpi.org/elasticities.pdf)). Pittsburgh's data were too weak to test it. By the mile, so that a longer transit route is not a slower one.
3. **Another path:** riders also follow the likely riders near its stops, with the same 0.3 to 1.0. This is an assumption: no published value was found. When more than half of them are new, it is estimated as a new transit route. Likely riders are those of the Demand map: residents, adjusted for vehicles at home, and two for each job.
4. **Another kind:** a loop that becomes a line in both directions, or the other way around, is estimated as a new transit route. So is a bus that becomes rail. A loop's trip is one time around.
5. **Several together:** the sum of the middles. Surprises of single transit routes partly cancel out, so the range is the square root of the sum of the squares of each one's own, but never narrower than a response of 0.5 to 0.8 for those that change.

## A new transit route

1. **The peers** are the 8 counted transit routes most like it in **demand per acre** and **trips a day** taken together, both as ratios, of the same kind: buses with buses. A one-way loop is compared with other loops, and with fewer than 3 of them with all, under a warning.
2. **The estimate** is their middle boardings per revenue hour times its revenue hours. **The range** is from the lowest to the highest of them, and at least from half to twice the middle.
3. The table lists them, and any can be left out. The next most similar takes its place.
4. **Fewer than 8:** the range widens, by a tenth for 6 or 7, 15% for 5, 20% for 4 and 40% for 3, to hold as often. The highest is multiplied by that, and the lowest divided. This matters where it reaches beyond half and twice. Fewer than 3 give no estimate.
5. **Unlike anything counted:** when the third closest peer has less than half or more than twice its demand or trips, there is a warning.

### Tested on three agencies

Each bus route was predicted from the others of its agency, as if it had not been counted.

| | Bus routes | Off by, median | With all others as peers | Range held it |
|---|---:|---:|---:|---:|
| Salt Lake City | 59 | 27% | 34% | 83% |
| Pittsburgh | 94 | 19% | 26% | 78% |
| Chicago | 124 | 13% | 17% | 80% |

- The lowest and highest of 8 should hold a ninth 78% of the time, whatever the agency. That is what happened, so nothing here is fitted to these three.
- Demand and trips together did better than either alone, than the route score, and than all residents and jobs nearby.
- With 3 peers and nothing widened, the range held 48%; with 5, 66%. Widened as above, 3 to 7 peers held 78% to 84%.
- The app itself, on Pittsburgh's timetable and counts, was off by 20% and held 76% of its 94 bus routes. It counts who is near stops, where the test counted who is near the path.

### Harder tests, with nothing changed

Run on 2026-12-23 through the app's own ridership code, after the method was settled. Portland and Miami had not been used before.

| | Bus routes | Off by, median | Within a factor of 2 | Range held it | One rate for all: off by |
|---|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 29% | 90% | 83% | 35% |
| Pittsburgh | 94 | 20% | 95% | 76% | 31% |
| Chicago | 124 | 11% | 99% | 81% | 18% |
| **Portland** | 71 | 26% | 93% | 77% | 33% |
| **Miami** | 72 | 24% | 89% | 85% | 28% |
| All | 420 | 19% | 94% | 80% | 27% |

- **One rate for all** is the agency's middle boardings per revenue hour times the hours. It is within a factor of 2 for 88%. So most of the right size comes from the hours alone. The peers add which transit routes do better or worse for their hours, which one rate cannot say.
- **Several deleted at once:** a random quarter of an agency's bus routes, 400 times. Each stayed within a factor of 2 for 88% to 99%. Their total was between 0.73 and 1.09 of the real one for 8 in 10 draws, and its range held it in 72% to 90%.
- **By size:** off by 11% above 3,000 riders, 18% from 1,000 to 3,000, 25% from 200 to 1,000 and 41% below 200, where the middle is a fifth too high.
- **A change in frequency, on a second agency:** Portland's [route reports](https://trimet.org/about/performance.htm), 2022 to 2024, 25 changes of 10% or more in revenue hours. The response was 0.44 (0.38 to 0.65), and 0.3 to 1.0 held 68%. The middle of 0.65 was off by 9%, against 19% for assuming no change.

### As often too high as too low

| | Bus routes | Too high | Too low | Total, of the real one | 8 in 10 estimates, of the real count |
|---|---:|---:|---:|---:|---:|
| Salt Lake City | 59 | 49% | 51% | 0.88 | 0.63 to 1.75 |
| Pittsburgh | 94 | 49% | 51% | 0.96 | 0.70 to 1.52 |
| Chicago | 124 | 53% | 47% | 1.01 | 0.84 to 1.40 |
| Portland | 71 | 55% | 45% | 0.97 | 0.63 to 1.71 |
| Miami | 72 | 49% | 51% | 0.99 | 0.67 to 1.65 |
| All | 420 | 51% | 49% | 0.99 | 0.69 to 1.55 |
| Launched | 16 | 56% | 44% | 0.80 | 0.60 to 2.51 |

- **No lean:** the middle of all estimates is 1.01 times the count. What is off is scatter, so no correction factor would help, and raising or lowering the middle would only add an error.
- **Who runs high:** transit routes with few riders come out too high and those with many too low, because an estimate goes toward the middle of its peers. In Salt Lake City 62% of those under 1,000 riders were too high, and 32% of those above. Sorted by the estimate, which is all that is known beforehand, there is no lean at any size.
- **Changes:** too high in 22 of 50 cases in Pittsburgh a year later, and in 17 of 25 in Portland.

### Transit routes that were launched

Existing transit routes have already proved themselves, so they flatter any such test. These 16 first appear in the counts of Salt Lake City (12, since 2018), Portland (3, since 2022) and Chicago (1, 2016). Some replaced an earlier one. Only those that already ran were peers.

- 12 of 16 were within a factor of 2, and 9 within 1.5. Half were inside the range, against 80% of existing ones. **The range of the peers is too narrow for a launch.**
- The three largest, all bus rapid transit, carried more than the range: the middle was 59% to 78% of the count. A campus shuttle carried seven times its estimate.
- Three small ones carried 30% to 45% of their estimate.
- **At least half to twice the middle**, as it is now, holds 12 of 16, and 95% of existing ones. Three launches were below it and one above. Of existing ones, 3% were below and 2% above. The upper end is rarely reached.
- The 12 of Salt Lake City taken as one proposal carried 21,984. The estimate is 16,300, from 12,900 to 23,200.

### Frequency of a new transit route

Doubling only the trips of a new transit route multiplies its estimate by 2.2 to 2.5, a response of 1.1 to 1.3. The same change to one that already runs gives 1.6. The peers change to more frequent ones, which are frequent because riders were there. That is the kind of value rejected above for changes. **Do not use the estimate to choose between frequencies of a new transit route.** Four other ways of using the frequency were tried. Those with a lower response were no better overall, and the one with 0.65 was far worse (32% to 71% off).

## What is shown

- **Three scenarios** of riders on a weekday, all of the same weight, so that none reads as the answer: **Conservative** is the low end of the range, **Typical** the middle, and **Optimistic** the high end. Beside each is the change from today and the cost per rider.
- **Typical** is not the most likely number. It is the one that is passed as often as not.
- **Digits:** two for new transit routes, three where a count is behind it.
- Several together have scenarios of their own, which are closer than the sums of each, because not all go well or badly at once.
- **Table:** each transit route, or the peers of a new one.

## Known limits

- **Agencies decide where frequent service goes.** The peers are frequent where riders were, so a frequent new transit route in a quiet place can be overestimated. Matching on demand reduces this and does not remove it: see [Frequency of a new transit route](#frequency-of-a-new-transit-route).
- **Bus rapid transit can be underestimated** where the agency has little of it to compare with.
- **Boardings are not new riders.** Some come from other transit routes nearby. The share of its likely riders who already have transit near them stands beside the estimate.
- **It takes time.** New transit routes need one to three years to get there, by the same review.
- **Weekdays only.** Nothing here was tested on weekends.
- **A whole new network was not tested**, only its transit routes one at a time or several together. That needs the timetable and the counts from before and after.
- A copy of a transit route in a feed has the count of that one until it gets its own.
- Fares, traffic, gas prices, working from home and new buildings are not in it. A forecast of residents and jobs can be. The method says what a change of the network would do by itself, and riders of Pittsburgh fell by far more between 2019 and 2026 than its cuts explain.

## Different from the current app

| Current app | Version 3 |
|---|---|
| 0.6 for frequency and 0.7 for hours, multiplied | One response to all trips, 0.3 to 1.0. In Pittsburgh the ten cases whose hours changed by more than one had a stronger response (1.09) than the other 40 (0.52), too few to set a figure by |
| An estimate without counts, from demand and set factors | None |
| Premiums for each type of service, calibration factors | None. Peers of the same agency carry them |
| Four scenarios in five tabs | The networks of Compare |
