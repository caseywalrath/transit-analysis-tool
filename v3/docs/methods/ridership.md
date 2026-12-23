# Ridership: method

**Answers:** how many riders a change to a transit route, or a new one, would bring on an average weekday.

**Status:** decided by the lead on 2026-12-23 (G6): the range of the response is 0.3 to 1.0. These are the usual numbers. A project can have its own, under Ridership elasticity in Settings. Later that day: a new transit route's range is at least half to twice its middle, and ranges are shown as three scenarios.

**In short:** a changed transit route starts from its own count and follows its trips, less than one for one. A new one gets what the most similar counted transit routes carry per revenue hour. Both are a range. Without counts there is no estimate.

**How well it does:** [Ridership: validation](ridership-validation.md), on 420 bus routes of five agencies, 16 launches and 75 changes.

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
| [Our own test](ridership-validation.md#transit-routes-that-change) | 0.65, between 0.42 and 0.88 | |

Studies that compare transit routes with each other find far more, 1.2 to 1.5, because agencies put trips where riders already are. Berrebi and others show both on the same data. Those values are not used, and neither are [Montréal's](https://tram.mcgill.ca/Research/Publications/STM_Elasticity_COVID.pdf), which are of that kind.

### Tested on real changes

[Fifty changes in Pittsburgh](ridership-validation.md#transit-routes-that-change) gave a middle response of 0.65, the same for cuts and increases, and 25 in Portland gave 0.44. The scatter grows with the size of the change, which a flat percentage would not show. That is why the range is in the response. The published 0.5 to 0.8 is what transit routes do on average, and held only 32% of single ones. 0.3 to 1.0 held 60%.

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

### Tested on counted and on launched ones

[Taking 420 bus routes out one at a time](ridership-validation.md#new-transit-routes), the middle was off by 19%, median, with no lean to high or low. The range held 95%, and 12 of 16 that were really launched. The peers alone held 80% and 8 of 16, which is why the range is at least half to twice the middle.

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
- **Deep cuts:** eight in Pittsburgh lost fewer riders than estimated.
- **Not tested:** weekends, rail, small agencies and a whole new network. See [the list](ridership-validation.md#what-was-not-tested).
- A copy of a transit route in a feed has the count of that one until it gets its own.
- Fares, traffic, gas prices, working from home and new buildings are not in it. A forecast of residents and jobs can be. The method says what a change of the network would do by itself, and riders of Pittsburgh fell by far more between 2019 and 2026 than its cuts explain.

## Different from the current app

| Current app | Version 3 |
|---|---|
| 0.6 for frequency and 0.7 for hours, multiplied | One response to all trips, 0.3 to 1.0. In Pittsburgh the ten cases whose hours changed by more than one had a stronger response (1.09) than the other 40 (0.52), too few to set a figure by |
| An estimate without counts, from demand and set factors | None |
| Premiums for each type of service, calibration factors | None. Peers of the same agency carry them |
| Four scenarios in five tabs | The networks of Compare |
