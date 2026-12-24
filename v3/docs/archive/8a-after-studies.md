# Phase 8a: after the consultant studies

> Record of a finished phase, not a current rule. The [archive](README.md) says what changed afterward and where each part is now.

**Afterward you can:** see how often something comes along each street, how many people and jobs are near transit of each frequency, by group, where transit runs less than a place could support, which transit routes fall short of your standards, and whether the frequent ones carry the riders for it. Route scores no longer depend on the timetable.

**Status:** built 2026-12-23. Ideas 1 to 5 of the [review](../research/consultant-studies.md).

## What the lead decided

| Question | Answer |
|---|---|
| Ideas 1 to 5 | Approved |
| Should how much service runs be part of the route score? | The lead doubted it, because agencies put service where riders are, and did not want a method fitted to two agencies. Checked against published research, below, and taken out |

## The route score without the timetable

**What changed:** every transit route is scored as if it ran every 15 minutes from 5 AM to midnight, at 12 miles an hour. The switch for that is gone, because there is nothing to switch. What runs, and the frequency that the homes and jobs near it support, stand beside the score. That is where demand meets the service as it is.

**Why:**

1. **Service and riders cause each other.** Research on ridership has treated it so for decades: [Peng, Dueker, Strathman and Hopper (1997)](https://link.springer.com/article/10.1023/A:1017951902308) estimate riders and service of each transit route together, because riders respond to service and planners respond to riders. [Taylor, Miller, Iseki and Fink (2009)](https://escholarship.org/uc/item/5w9045hh) do the same for 265 urban areas. A score with service in it partly measures the agency's own past choices, and would call a transit route good because it is already frequent.
2. **Studies that look for gaps score the two apart** and then compare them, such as those on [transit deserts](https://digitalcommons.usf.edu/jpt/vol16/iss3/2) and on [Calgary](https://dspace.mit.edu/handle/1721.1/131390). WMATA and Northern Virginia do it with a target frequency for each density ([review](../research/consultant-studies.md)).
3. **Our own test said the same.** The score as scheduled followed riders at 0.86 and 0.77, and trips a day alone at 0.88 and 0.92.

The papers were read as abstracts and summaries, not in full.

**What the two agencies can and cannot tell us.** The order by each measure against the order by riders per trip, with the range that 95 of 100 resamples fall in:

| Without the timetable | Salt Lake City, 59 routes | Washington, 119 lines |
|---|---|---|
| Route score | 0.60 (0.41–0.74) | 0.47 (0.32–0.61) |
| Demand per acre or mile | 0.49 | 0.30 |
| Residents and twice the jobs nearby, in total | 0.72 (0.57–0.84) | 0.49 (0.34–0.61) |

The ranges overlap, so these data cannot choose between methods, and nothing was changed to do better on them. No number in the score was ever fitted to riders: the discount for time, two for each job and the vehicle ratios come from elsewhere. The totals do well partly because longer transit routes pass more people.

**Why connections and not only density:** a one-way loop through downtown passes much and connects little, and both ends of a trip count. Density stands beside the score for whoever prefers it.

**Known limits:** a transit route whose riders change to rail scores low, because transfers are not counted. Counting them was planned for 8a and dropped: what a transfer is worth depends on the timetables of the others, and keeping it only if it matched two agencies' riders better would be fitting to them.

## Choices

1. **Five classes of frequency** everywhere: every 10 minutes or better, 15, 30, 60, less often. The same teal on the Frequency map, in Coverage, for supported frequency and in the hours chart.
2. **The frequency at a time of day** is the usual time between trips, or twice the average wait where they come in bunches or stop early.
3. **Time** is a part of the project's day, and starts as midday, the time the studies use. **Any time** is each transit route's best part of the day, as before.
4. **Shared stops:** trips of different transit routes that leave a stop within 45 degrees of each other are taken together. A drawn stop within 60 feet of a timetable's is the same stop.
5. **Shared streets:** paths within 90 feet of each other, pointing the same way or the opposite, are one street, drawn once. Buses do not join trains. A street counts the better direction.
6. **Coverage by group:** residents of a minority, in poverty, 65 and over and under 18, and households without a vehicle. A block's share of its census area is its share of each group.
7. **Underserved** is where half of the trips that a place supports, or fewer, are near. A place that supports every 15 minutes is served by a trip every 29. WMATA uses the same half.
8. **Standards** are for a weekday, and start as three classes: Frequent (15 min, 6 AM to 10 PM, 25 riders per revenue hour), Local (30, 6 AM to 9 PM, 15) and Community (60, 6 AM to 7 PM, 8). The riders are Raleigh's. A transit route is in the class of its midday frequency until someone chooses another. **Below standard** in the table names what is missed: frequency, hours or riders.
9. A standard's frequency has a tenth to spare. A period that is within the standard's hours for less than half an hour is not judged.
10. **Riders per hour by midday frequency** shows under Service and cost once four transit routes have riders. Twice the time between trips is as far along wherever it starts.
11. Areas between classes that are thinner than 30 feet at their points are not drawn. They are counted.

## Different from the current app

| Current app | Version 3 |
|---|---|
| Coverage: frequent means every so many minutes, each transit route by itself | Five classes at a time of day, with transit routes that share stops together |

With **Any time**, the reference project still gives 2.x's figures: the people near any transit, and those near a trip every 15 minutes.

## How it was checked

- **Coverage** against 2.x's recorded figures in the reference project, as above.
- **Shared streets and stops:** made-up timetables where two transit routes every 30 minutes make one every 15, or leave together and do not.
- **Route scores:** the same on days with different timetables, and for a line without one.
- **Salt Lake City's timetable:** Frequency in 0.7 seconds. Coverage of the whole region in 9. 1,095 miles of street, each drawn once.
- **Projects** saved by every earlier version open, and are worked out again where the method changed.
