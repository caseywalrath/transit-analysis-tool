# Travel pattern data

**Status:** Research and ideas from December 26, 2026. Nothing has been built or decided. The project lead asked what public travel pattern data exists, how to get and show it, and how other analyses could use it.

The best first step is a new analysis built on the Census Bureau's home-to-work file, LODES. For any area or transit line, it would show where residents work and where workers live. It would then show how many of those jobs have both ends near transit, for Existing and Proposed.

## What public data is available

LODES is the only free national source we found that has both small areas and a recent year. It covers jobs, not trips. We found no free national source that shows trips for all purposes inside a metro area.

| Source | What it shows | Area and latest year | Main caution |
| --- | --- | --- | --- |
| **LODES** (Census) | Jobs by home and workplace, with three groups each for age, pay and industry | Census blocks. The [2024 data](https://www.census.gov/newsroom/press-releases/2026/onthemap-lehd-lodes.html) came out on November 5, 2026. Michigan stops at 2021 and Alaska at 2016 | It has no travel mode and no time of day |
| **CTPP** (AASHTO and Census) | Workers by home and workplace, with travel mode, departure time and travel time | Tracts, 2017–2021, [released in March 2025](https://aashtojournal.transportation.org/?p=36115) | It is a survey sample that spans the pandemic. [About 20 to 25% of workplaces are missing](https://ctppdata.transportation.org/CTPP_Methodology_Report.pdf) |
| **ACS commute tables** (Census) | Travel mode, departure time and travel time, by where people live | Block groups or tracts, 2020–2024 | It does not show where people work. The app already uses some of these tables |
| **NHTS 2022** (FHWA) | All trip purposes and modes | [Nation and large regions only](https://nhts.ornl.gov/assets/2022/doc/2022%20NextGen%20NHTS%20User's%20Guide%20V2_PubUse.pdf) | 7,893 households, so it is only useful for context |
| **NextGen NHTS flows** (FHWA) | All trip purposes, from phone data | [583 zones for the whole country](https://nhts.ornl.gov/od/assets/doc/NextGen_NHTS_OD_Quick_Start_Guide_20231129.pdf), 2020–2022 | A whole metro area is one zone |
| **MPO household surveys and model trip tables** | All trip purposes, sometimes with transit | Varies by region | The best source for all purposes where one exists. Each has its own format and terms |
| **On-board surveys and stop counts** | Actual riders | Varies by agency | They show current riders, not the wider market |
| **Replica, StreetLight, Placer** | Modeled or phone-based trips for all purposes | Small areas | These have to be bought. Data licensed to a client cannot go into the public repository |

We set aside some other sources. The federal Trips by Distance series [ended in April 2024](https://www.bts.gov/browse-statistical-products-and-data/trips-distance/daily-travel-during-covid-19-pandemic) and has no origins or destinations. Traffic counts and the NTD do not have them either. Bikeshare and ride-hailing trips cover only a few cities and a different market. School and college enrollment is useful as points on the map, but it does not show flows.

## How the app could get it

LODES can reach the app the same way the jobs data does. The Census server does not let a web page read the files, so the yearly workflow would copy them to our site.

We downloaded the 2024 files for four states and reduced them to pairs of tracts. Each packed file holds all jobs and the jobs that pay up to $1,250 a month.

| State | Census files | Packed as tract pairs | Packed as block group pairs |
| --- | --: | --: | --: |
| Colorado | 15.2 MB | 0.7 MB | 1.3 MB |
| Maryland | 14.3 MB | 0.8 MB | 1.5 MB |
| District of Columbia | 3.3 MB | 0.2 MB | 0.4 MB |
| California | 100.0 MB | 6.1 MB | 10.4 MB |

From these four, we estimate about 49 MB for the whole country as tract pairs. The jobs data on the site today takes about 13 MB. GitHub allows [1 GB for a published site](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits), so there is room.

Tract pairs look precise enough for a line or a stop area. We drew 400 made-up lines across Denver and counted the jobs with both ends within a quarter mile. For lines with 200 or more such jobs, the tract version was typically within 3% of the published block data. The block data itself typically changed by 6 to 8% from 2023 to 2024. We have only tested this in Denver.

The other sources differ:

- **CTPP** accepts requests from a web page but needs a registered key. We did not test a download.
- **ACS** can be read directly with the Census key that the app already has.
- **MPO and vendor tables** would have to be added by the planner as a file.

## How to show it

A colored map for one selected area is the clearest form, and it fits the maps the app already draws. Lines work only between a few large districts. Colorado alone has 640,000 tract pairs, so drawing a line for each would be unreadable.

### Pick an area and color where its people work

This example uses the 2024 data for Aurora, Colorado. Aurora residents hold about 184,000 jobs. About 32% of those are in Denver and 23% are in Aurora itself. The same map can be turned around to show where an area's workers live.

![Map of jobs held by Aurora residents per square mile, by workplace tract](travel-patterns-area.png)

### Draw the largest flows between districts

Cities, counties or the planner's own areas can serve as districts. The table beside the map would hold every pair.

![Map of the 14 largest home-to-work flows among Denver-area places](travel-patterns-flows.png)

### Color flows by how transit serves them

A later version could color commutes by one seat, one transfer, two or more transfers, or not near transit. We would avoid bundled lines and flows drawn on every street, because they look more exact than the data are.

## How each analysis could use it

The strongest uses are in Transit Coverage, Route Access and Travel Times. Today those analyses count residents and jobs separately. Flows would show whether the residents near transit work at the jobs near transit.

The Denver test shows why that matters. Near the median test line, residents held about 9,700 jobs and about 11,800 jobs were located. Only about 280 jobs had both ends near the line, or roughly 3% of the residents' jobs. Transfers will therefore decide much of the answer.

| Analysis | What flows would add | Where to stop |
| --- | --- | --- |
| Transit Coverage | Jobs with both ends near transit, for Existing and Proposed | Being near stops at both ends does not mean the trip is usable |
| Route Access | Jobs with both ends near the route, and jobs reached with one transfer. This addresses its known limit | Without the timetable, a transfer is only possible, not timed |
| Travel Times | Typical transit time to the places where people work now | It misses jobs that new service would open up |
| Market Analysis | Pairs of areas with large flows and slow or no transit | It should not change demand per acre |
| Area Profile | The share of residents who work in the area, and the main places where they work | Small areas have too few jobs |
| Travelshed | For a work site, the share of its workers who live within the time limit | Not for a single employer, because some jobs are recorded at the wrong site |
| Microtransit | The share of residents' jobs inside the zone, and the main places outside it, to help place the hub | It should not change the number of trips |
| Service Levels | The share of workers who leave home before the first trip, from ACS | It covers the home end only |
| Service Equity | A separate figure for jobs that pay up to $1,250 a month, and for reverse commutes | Keep it out of the Title VI measure. Low pay is not the same as low income |
| Stop Analysis | Pairs of routes where flows require the most transfers | Not for single stops |
| Ridership Forecast | Context beside the result | Adding it to the estimate would double count, because the method already uses residents and jobs |

We would not use commute data in Operating Cost, Paratransit, Commingling or ADA Service Area. Commuters are not a stand-in for paratransit riders, and cost per commuter would be mistaken for cost per rider.

## Suggested path

1. **Show flows for one area.** Copy the data for one or two states. For a selected area, show where residents work and where workers live. The lead could compare it with the Census Bureau's [OnTheMap](https://onthemap.ces.census.gov/) for a familiar place.
2. **Add transit.** Copy all states. Show jobs with both ends near transit for Existing and Proposed, and the largest flows between districts. For a route, list the main places where its residents work that it does not reach.
3. **Add trips and transfers.** Use the app's trip planner to sort flows into one seat, one transfer, more transfers or not served. This would wait for **Run**, as Jobs within reach does.
4. **Accept other trip tables.** Let a planner add a zone-to-zone table from an MPO model or a vendor. This is the way to cover all trip purposes.
5. **Test the ridership method.** Check whether flows improve the forecast on the 420 routes already used to test it. Change the method only if they do.

Comparing transit with driving, weighted by flows, would be valuable. It has to wait, because we have not found free driving times that include congestion.

## Decisions for the project lead

| Decision | Recommendation | Why |
| --- | --- | --- |
| A new analysis, or additions to others? | One new analysis, **Commute Flows**, under Market and Ridership. Route Access can get a column later | The first two steps answer their own question |
| All jobs, or only each worker's main job? | All jobs | The app's job counts already use all jobs. A person with two jobs counts twice |
| Take out people who work from home? | No. Show the area's work-from-home share beside the result | The share varies by type of job, so one flat cut would be a guess |
| How should small numbers appear? | Show “<50” below 50, and round the rest to two digits | Below 50, the Denver counts typically changed by 24% in one year |
| What is the smallest area shown? | Tracts | Homes are partly modeled below that level |
| May planners add their own trip tables? | Yes, in the browser and the project file only | Client data must stay out of the public repository |

## Limits of the data

- **Work is a minority of travel.** In our tabulation of the 2022 national survey, trips between home and work were 18% of all trips and about 26% of transit trips. The transit figure rests on 341 trips, so it could be anywhere from 18 to 34%.
- **LODES counts jobs, not trips.** It cannot see remote work. About [12.9% of workers worked from home in 2025](https://www2.census.gov/programs-surveys/commuting/guidance/acs-1yr/Mean-public-worked-from-home.pdf). It also leaves out the self-employed, the military and postal workers.
- **Homes are partly modeled.** The Census Bureau protects privacy by [drawing home locations from a model](https://www2.census.gov/ces/wp/2025/CES-WP-25-52.pdf). Totals for groups of tracts are sound, but a single pair of small areas is not.
- **Some workplaces are wrong.** About 44% of jobs are with employers that have several sites. Some of those jobs are recorded at the wrong site, such as a headquarters.
- **Local commutes are understated.** In a [Census study of 2010 data](https://www2.census.gov/ces/wp/2017/CES-WP-17-34.pdf), 54.9% of jobs in LODES were in the worker's home county, against 72.5% in the ACS. This matters most for microtransit and local routes.
- **FTA uses a different source.** The STOPS model still uses [CTPP data from 2012 to 2016](https://www.transit.dot.gov/funding/grant-programs/capital-investments/stops-data-census). Our figures would not match it and should not replace it.

## Not verified

- A real CTPP download, and the license terms of CTPP and LODES
- The precision of tract pairs outside Denver
- Speed in a browser. Outside one, California's file opened in about 0.2 seconds
- Whether the federal phone-based flows exist for 2023 or later
- The format and terms of any particular MPO survey or trip table
- Whether Title VI guidance or federal grant rules prescribe a source for flows
