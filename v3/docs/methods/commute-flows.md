# Commute Flows: method

This analysis shows where the residents of an area work, and where the people who work there live. It counts jobs. It does not estimate trips or transit riders.

The project lead approved it on December 26, 2026, with the [plan](../plans/commute-flows.md).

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

The classes on the map start as **Geometric**. Each one ends at about the same multiple of the one before. Natural breaks put nearly the whole region into one class, because a few downtown tracts have a hundred times the jobs of the others.

## Rounding

The Census Bureau changes the numbers slightly to protect people, so a small number says little.

- A number below 50 is shown as **<50**, without a share.
- Every other number has two digits, such as 58,000.

In a check of flows of 100 to 199 jobs in the Denver area, the typical change from one year to the next was 12%. The rounding is the same in the panel, the table, the exports and Search. The sums behind it are not rounded.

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

The small differences for Aurora are from land that the city added after the boundaries in LODES.
