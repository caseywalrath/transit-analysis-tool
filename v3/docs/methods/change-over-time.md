# Change over time: method

Area Profile can show the same figures at several times. Set **Period** to **Over time**. The map then has hexagons, and a timeline runs along the bottom of the map. This page says where the figures come from and how sure they are.

The project lead approved the design on December 26, 2026.

## Which years are compared

**Census figures** come from the five-year American Community Survey. The app compares surveys that end five years apart: 2010–14, 2015–19 and 2020–24. Two surveys that share a year also share answers, so the Census Bureau advises against comparing them. If the project uses an earlier survey, the periods move with it. For 2023 they are 2009–13, 2014–18 and 2019–23.

The first survey is the oldest that the app can use, because the Census Bureau's service has block groups only since the survey of 2009–13. A project that uses the survey of 2020, 2021 or 2022 has two periods.

**Jobs** have a figure for every year since 2010. They come from [LODES](https://lehd.ces.census.gov/data/#lodes), which is also the source of the usual jobs figure. Federal jobs are not in the files before 2010. An earlier start would show a jump that only comes from a change in who is counted. A few states have fewer years. A study across two states shows the years that both have.

**Two figures start later.** Limited English and no internet at home begin with 2015–19, because the first survey does not have those tables.

**Low-wage jobs are left out.** The limit of $1,250 a month has never been adjusted for inflation. The number of jobs below it falls even when nothing about the jobs changes.

## Income

All incomes are in the dollars of the last survey. The app multiplies earlier incomes by the change in the R-CPI-U-RS price index. The Census Bureau gives the factor for each pair of surveys in its [guidance on comparing them](https://www.census.gov/programs-surveys/acs/guidance/comparing-acs-data/2024/5-year-comparison.html). For 2010–14 to 2015–19 it is 1.081, and for 2015–19 to 2020–24 it is 1.231.

The median of the area is found again for each survey from its income groups, as in the usual profile. The top group starts at $200,000, so a median in that group has no value over time.

Poverty and twice the poverty level need no adjustment, because the Census Bureau raises the poverty line with prices every year.

## Census areas that changed

The Census Bureau redraws block groups and tracts every ten years. Surveys up to 2015–19 use the areas of 2010, and later ones use those of 2020. Block groups of the two censuses cannot be compared one by one, because many were divided, merged or renumbered. The app therefore divides each survey over census blocks and adds the blocks up again.

| Survey | Census areas | Blocks that say where in them people live |
|---|---|---|
| 2010–14 | 2010 | 2010 |
| 2015–19 | 2010 | 2020 |
| 2020–24 | 2020 | 2020 |

Each survey uses the block counts of the census that is nearer to its middle year. Blocks of 2020 are placed in the areas of 2010 by their center point.

We compared the two ways of dividing 2015–19 in Denver with the 2020 census. With the blocks of 2020, 10.7% of residents were in the wrong hexagon. With those of 2010, it was 19.5%.

**The figures of the area** follow your settings for census data, such as **Apportion by**. The last period is the same as in the usual profile.

**The figures of a hexagon** are always divided by the residents or homes of its blocks. They describe the whole hexagon, also where the boundary cuts it. A hexagon has 0.3 square miles. When the area is larger than 800 square miles, a hexagon has 1 square mile.

A percentage in a hexagon is that of its block groups, in proportion to how many of its residents live in each. Disability and difficulty walking come from tracts, which are larger than hexagons, so neighboring hexagons often have the same rate.

## Whether a change is real

The survey asks a sample of households, so every figure has a margin of error. The app calls a change clear when it is larger than the margins of both periods together:

change > √(first margin² + last margin²)

This is the Census Bureau's own test at 90% confidence. About one in ten changes that pass it can still be chance, and on a map with hundreds of hexagons that is a number of hexagons. Look for groups of hexagons that changed in the same direction.

- In the panel, a change that is not clear reads **Unclear**. Hover over it to see the numbers. The table says **No** under **Over margin of error**.
- On the map, those hexagons are gray, in the class **Little or unclear change**. The same class holds clear changes that are small.
- In East Denver, from 2010–14 to 2020–24, residents per square mile changed by more than the margin in 30% of the hexagons, and the share of households without a vehicle in 20%.

The margins count the survey's sampling error only. They do not count the error of dividing block groups over blocks. A single hexagon is therefore less certain than its margin says. The margins of a sum treat the block groups as independent, as the Census Bureau does.

The margin of a median income is worked out from its income groups. We compared it with the published margin for 157 census tracts in Denver. The middle ratio of the two is 1.02, and half of the tracts are between 0.75 and 1.26.

**Jobs have no margin of error.** They are a count from tax records, to which the Census Bureau adds small random changes. The class on the map is then **Little change**. Small changes in a single hexagon mean little. An employer that starts to report its jobs at another address looks like a move.

## The colors

**Level** colors one period. Its classes are the same for every period, so a hexagon only changes color when its figure moves to another class.

**Change** colors the difference between two periods. Blue is a rise and orange is a fall. What counts as a large change is a round number near the middle of the clear changes over all periods. A fifth of it is small. Percentages change by points.

## What to keep in mind

- The period 2020–24 includes the pandemic. Working from home, driving alone and transit commuting changed more in it than in any other.
- New buildings since 2020 are missing from the blocks of the census. Their residents are counted in the area, but spread over the other blocks of the same block group.
- A forecast from a regional agency is not used over time.

## Checks

- For East Denver, the last period equals the usual profile for residents, households, the percentages and income. Jobs in 2024 are the same too.
- With tracts in place of block groups, residents in the three periods differ by less than 0.1%.
- Jobs of all 15 years equal the sum of the published block files.

- Hartford, Connecticut and Kansas City, in Kansas and Missouri, also have the same last period as the usual profile. Connecticut replaced its counties in 2022, and Kansas City lies in two states.
