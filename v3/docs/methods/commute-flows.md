# Commute Flows: method

This analysis shows where the residents of an area work, and where the people who work there live. [Connections](#connections) shows which of these commutes have a transit trip. It counts jobs. It does not estimate trips or transit riders.

The project lead approved both parts on December 26, 2026, with the [plan](../plans/commute-flows.md).

## Where the numbers come from

The commutes are from [LODES](https://lehd.ces.census.gov/data/#lodes), version 8.5, a Census Bureau file that pairs the home and the workplace of each job by census block. The Census Bureau's [OnTheMap](https://onthemap.ces.census.gov/) uses the same file. It counts jobs that are covered by state unemployment insurance, and most federal civilian jobs. The self-employed and the armed forces are not in it.

- **The year** is the newest one that a state has. In December 2026 that is 2024 in most states, 2021 in Michigan and 2016 in Alaska. The result says the year, and warns when an area lies in states with different years. Puerto Rico has no commute data.
- **Jobs in another state** have the newest year of that state. Near Michigan, for example, an area in Ohio has commutes to Michigan from 2021 beside its own from 2024. The result shows the year of the state that the area is in.
- **All jobs are counted,** so a worker with two jobs has two commutes. **Jobs** can be set to those that pay up to $1,250 a month, which is the lowest of the three pay groups that the file has.
- **Work from home** is the share of residents with a job who usually work from home. It comes from the American Community Survey, table B08301, for the five years that the project uses.

## The calculation

1. **Commutes are added up** from blocks to census tracts. If a city boundary cuts a tract, each part is added up on its own. The totals of a city are therefore the same as in the block data.
2. **A tract that your area cuts** is shared out. At the home end, the part inside has the same share of the tract's commutes as of its residents in the 2020 census. At the work end, it has the same share as of the tract's jobs. If a tract has no residents or jobs in those files, each of its blocks counts the same.
3. **A commute with both ends in the area** counts with the share of its home end times the share of its work end.
4. **Residents' jobs in this area** = commutes with both ends in the area ÷ jobs of the residents. **Jobs here held by residents** = the same commutes ÷ jobs located in the area.
5. **Places** are cities and census-designated places. Land outside them is listed as the rest of its county. In twelve states of the Northeast and Midwest, it is listed by town or township.
6. **The map** shows the jobs per square mile of each tract at the other end, up to 30 miles around the area, or less around a large area. **Beyond the map** is the number of jobs in tracts farther away. They are in the table and in every share.
7. **An arrow** joins the area with a place at the other end. It counts only commutes with one end outside of the area, so it can be smaller than the number in the list of places. It starts or ends at the block nearest to the middle of the residents and jobs of the area, and at the middle of the commutes in the other place. The map draws up to 30, from places with at least 100 jobs. A place beyond the map has none.

The classes on the map start as **Geometric**. Each one ends at about the same multiple of the one before. Natural breaks put nearly the whole region into one class, because a few downtown tracts have a hundred times the jobs of the others.

## Rounding

The Census Bureau changes the numbers slightly to protect people, so a small number says little.

- A number below 50 is shown as **<50**, without a share.
- Every other number has two digits, such as 58,000.

In a check of flows of 100 to 199 jobs in the Denver area, the typical change from one year to the next was 12%. The rounding is the same in the panel, the table, the exports and Search. The sums behind it are not rounded.

## Connections

**Connections** compares every pair of cities in an area, or of polygons that you choose. For each pair it shows how many commutes have a transit trip within a time limit, and why the others have none. The limit starts at 60 minutes from door to door. That is a round number that the project lead chose, and not a published standard.

**All commutes** needs no transit. It adds up the jobs from each place to each other place, as in step 1 to 3 above. The transit trips below sort the same jobs, so both have the same totals.

**Where residents work** and **Where workers live** can have the same sorting. It then covers the commutes of the area to or from every census tract that lies whole within 30 miles of it, or less around a large area. A commute that ends farther away is not in the share with a trip.

### Which group a commute is in

Each commute is in the first group that fits:

1. **Walk:** the whole way takes 20 minutes or less on foot. These are not gaps.
2. **No stop near home, near work, or near either:** the nearest stop is farther than people walk. This starts at half a mile, as in Travel Times between places.
3. **One seat, One transfer, Two transfers** and so on: the fewest transfers that reach work within the limit. A one-seat trip of 55 minutes counts as one seat, also when a trip with a transfer takes 35.
4. **Over the limit:** there are stops at both ends, and no trip is fast enough.

A **gap** is a commute in group 2 or 4. A trip with a transfer is not a gap.

### How trips are found

1. **Homes.** The commutes of a tract are shared among its block groups by residents in the 2020 census. People start at the middle of the residents of each block group.
2. **Workplaces.** They are shared among the blocks of the tract by jobs. Every block with jobs is a destination.
3. **Trips** come from the trip planner of Travel Times, with the same [assumptions](../analyses.md#transit-trip-assumptions) for walks, transfers and waits. People leave every 5 minutes between 7 and 8 AM. You can change the day and the hour.
4. **Travel time** is the median of those trips, from the moment people leave home. It is calculated separately for up to one ride, up to two rides and so on.

### Compare

With an existing and a proposed network, each commute is sorted in both. It can **gain a trip**, **lose a trip**, **change to one seat** from a trip with transfers, or **change from one seat**. The pairs with the most gained and lost jobs come first.

### Map and table

- The table has every pair with 50 or more jobs. Smaller pairs are only in the totals.
- The map draws up to 30 pairs, from those with at least 100 jobs. A line curves from home to work, and its arrow shows the direction. Its width stands for all jobs, for those without a trip or for those with one, as **Lines** says. The widest line is the pair with the most. Its color is the share that has a trip. With one city chosen, the color is the direction instead. In a comparison, the width is the difference between gained and lost jobs, and the color says which is larger. Commutes within one city have a row and no line.
- An area can cover about as much land as the seven counties around Denver, and up to two thirds more. A larger one gets the message **Area too large**.

### What to keep in mind

- **Everyone travels in the morning peak.** LODES does not say when people work, so the result shows the morning trip also for people with other shifts.
- **Everyone walks to the first stop.** Park-and-ride is not counted. Commuter rail and express routes therefore look weaker than they are.
- **A large city is one area.** The result for Denver to Denver mixes very different trips. Draw or import districts to see more.
- **The groups are sharp and the walk is not.** Someone who walks slightly more than half a mile may have a trip that the result does not count.
- **A gap is not demand.** It says that people commute there without a transit trip. It does not say how many would ride. Do not add it to a ridership forecast.

## Reading the result

- **Use it for flows between cities, counties or districts.** It is not made for a pair of small areas. The [research](../research/travel-patterns.md) has consultants' plans that use the data in this way.
- **A commute is where someone lives and where the job is reported.** It does not say how often, when or how the person travels.
- **Compare the size of a flow with the share who work from home.** The job counts place remote workers at the address of the employer.

## Where it stops being valid

- **Headquarters.** Some employers report all jobs at one address. A school district or a chain can make one tract look much larger than it is. The data gives no way to correct this.
- **Workplaces of large employers are partly modeled.** For an employer with several sites, the Census Bureau estimates which worker is at which site. Minnesota is the exception, because employers there report it.
- **Very long commutes** are often remote workers, or people whose home address is out of date.
- **New development.** A tract that your area cuts is shared out by the residents of 2020. Homes built since then can move the share.
- **City boundaries.** The list of places uses the boundaries in LODES. Your study area has the current one. A city that annexed land has slightly different totals.

## How it was checked

| Check | Result |
|---|---|
| Totals of the prepared files for all 51 states, against the Census Bureau's files | Equal in every state |
| Residents of Aurora (Colorado) and of Silver Spring (Maryland), in the prepared files against OnTheMap on December 26, 2026: jobs in each of the ten main cities, 2024, all jobs | Equal in all 20 |
| The same two places: all jobs of residents | 186,803 against 186,741, and 36,357 against 36,347. The difference is the jobs in Michigan and Alaska, which OnTheMap leaves out because they have no data for 2024 |
| City totals in the prepared files, added up a second time from the block data with other software: Silver Spring and Washington, DC | Equal |
| Aurora in the app, with the current city boundary, against the prepared file: jobs of residents | 187,117 against 186,803. The difference is 0.2% |
| Aurora in the app: residents' jobs located in Denver | 58,264 against 58,183. The difference is 0.1% |
| An area that cuts tracts in two states, with made-up commutes | Equal to a calculation by hand (`test/flows.test.ts`) |
| Connections on a made-up network, for every group, two states, overlapping polygons and two networks | Equal to a calculation by hand (`test/connections.test.ts`) |

The small differences for Aurora are from land that the city added after the boundaries in LODES.

### Checks of Connections

These checks used the 2024 commutes of seven Denver-area counties, 1.48 million jobs, and RTD's timetable for January 8, 2027.

**Against a test program written before the app.** The app sorts 15.7% of the commutes as having a trip within 60 minutes, and the program had 16%. From Aurora to Denver, 54% take too long and 28% lack a stop. The program had 53% and 29%.

**Against a public trip planner.** We drew 24 commutes at random in Denver and Arapahoe counties, with a stop at both ends, and asked [Transitous](https://transitous.org/) for the same departures on December 26, 2026.

- In 23 of 24 commutes, both agree whether the trip fits in 60 minutes.
- In 17 of 24, the two median times are within 5 minutes of each other.
- The exception takes 71 minutes in the app and 49 in Transitous. That trip has walks of 18 and 16 minutes, which are longer than the half mile that the app allows. In general, Transitous measures walks along streets and we let it use longer ones, while the app estimates them from the straight line.

**Against how people travel.** We sorted 750 tracts by the share of their commutes that have a trip, and compared them with the share of commuters who take transit in the American Community Survey, without those who work from home.

| Tracts, from the fewest commutes with a trip to the most | Commuters who take transit |
|---|---|
| First fifth: none | 0.8% |
| Second fifth: up to 6% | 1.4% |
| Third fifth: 6% to 19% | 2.5% |
| Fourth fifth: 19% to 37% | 4.6% |
| Last fifth: 37% to 59% | 6.1% |

The rank correlation is 0.58. Tracts with more connected commutes do have more transit commuters. Income and vehicles matter too, so this does not show how many riders a new connection would bring.

**With a second agency.** For four counties around Salt Lake City with the timetable of the Utah Transit Authority for January 13, 2027, 13% of 1.19 million jobs have a trip within 60 minutes. We looked for implausible pairs and found none. There is no published figure to compare it with.

**Speed.** The seven counties took 53 seconds in a browser, and Denver and Arapahoe counties took 23. Both include the downloads.
