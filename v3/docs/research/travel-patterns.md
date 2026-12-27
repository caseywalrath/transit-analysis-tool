# Travel pattern data

**Status:** Research and ideas from December 26, 2026. The first step has since been built as [Commute Flows](../analyses.md#commute-flows). The project lead asked what public travel pattern data exists, how to get and show it, how other analyses could use it, and how consultants' plans use it. [Consultant studies](consultant-studies.md) covers their other methods.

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

## How consultants' plans use public travel data

LODES is detailed enough to show which places need a connection. It is not detailed enough to rank single pairs of small areas or to forecast riders. Consultants mostly use it that way: they report flows between cities, counties or a few dozen zones.

We searched the text of about 50 plans and studies on December 26, 2026, and read the travel sections of those below. Page numbers are those of the PDF files.

### Plans that relied on public data for travel patterns

| Plan | Consultant | Data and smallest area | What it was used for |
| --- | --- | --- | --- |
| [Eastern Panhandle, West Virginia, FY 2020](https://irp.cdn-website.com/01b71e6f/files/uploaded/TDP%20Final.pdf), p. 19–22, 43–44 | Foursquare ITP, Michael Baker | LODES, block group pairs with 30 or more trips | Compared flows with transit need, then listed missing connections. This is the closest match to our idea |
| [Link Lane, Oregon, 2024](https://link-lane.org/wp-content/uploads/2024/02/Link-Lane-TDP_TM3_Market-Analysis.pdf), p. 15–16 | Kittelson | LODES, cities | Main places where residents work and workers live |
| [Rural Community Transportation, Vermont, 2024](https://www.riderct.org/wp-content/uploads/2024/12/RCT-Transit-Development-Plan-2024.pdf), p. 36 | Steadman Hill | LODES, towns | Maps of where workers in three towns live |
| [Mendocino, California, 2024](https://www.mendocinocog.org/files/18849c841/MTA+2024+SRTDP_Final%28web%29.pdf), p. 23–24 | LSC | LODES, cities and counties | Tables of commutes in and out |
| [Citrus Heights, California, 2018](https://www.citrusheights.net/DocumentCenter/View/10979/Citrus-Heights-Transit-Plan-Final-Report-v12), p. 28–34 | Nelson\\Nygaard | LODES, an on-board survey and the regional travel model | Compared riders' trips with everyone's commutes, now and in 2036 |
| [North Shore, Chicago, 2017](https://www.pacebus.com/sites/default/files/2020-06/NSCP_Final_Report.pdf), p. 34–36 | Nelson\\Nygaard | LODES and the regional travel model | Checked whether the largest flows have a one-seat ride |
| [Lewiston–Auburn rail, Maine, 2018](https://www.nnepra.com/wp-content/uploads/2020/06/Lewiston-Auburn-Passenger-Rail-Service-Plan-Transit-Propensity-Report.pdf), p. 63–66 | VHB, WSP | ACS county flows and LODES, study areas | Size and direction of the commute market |
| [Birmingham commuter rail, 2019](https://static1.squarespace.com/static/5bfc5ef3f93fd4e73b6c10fa/t/5db74575839b7009dda6c07d/1572291968240/Birmingham_Commuter_Rail_Report_August-2019.pdf), p. 17–18 | Dynamic Civil Solutions, WRA | LODES, 38 zones | Basis for a conceptual ridership estimate |
| [Buffalo transit expansion, Draft EIS](https://www.nftametrotransitexpansion.com/pdfs/deis/appendices/MetroTransitExpansion_Appendix_C2_Travel_Demand_Forecasting_remediated.pdf), p. 5–8 | WSP (named as a source) | CTPP 2012–2016 in FTA's STOPS model, checked against rider counts | Ridership forecast |

### Plans that added purchased data

The usual reason is to cover trips other than commutes. In these plans, LODES still supplies the commute or jobs figures.

| Plan | Consultant | Public data | Purchased data |
| --- | --- | --- | --- |
| [SolTrans, California, 2025](https://cdn.prod.website-files.com/65963f3c2d32d0e5e8e3b88d/67afe201985b0025dd276ea3_ATCH%20B-Existing%20Conditions%20Report.pdf), p. 18–22 | Jarrett Walker + Associates | LODES commutes by city | Replica, for all trips |
| [Ventura County, California, 2025](https://www.goventura.org/wp-content/uploads/2025/12/Draft-Ventura-County-Short-Range-Transit-Plan-1.pdf), p. 13–14, 22–25 | Fehr & Peers ([contract](https://www.goventura.org/wp-content/uploads/2023/09/ITEM-14_ATTACHMENT_SRTP-Contract_2023-CS-01.pdf)) | LODES jobs and commutes in and out | StreetLight and Replica, for all trips |
| [Westchester County, New York, 2023](https://planning.westchestercountyny.gov/images/archive/stories/pdfs/wcmfr.pdf), p. 25 | Nelson\\Nygaard, Foursquare ITP | LODES commutes by county | StreetLight, for the main pairs of areas |
| [Greater Portland, Maine, 2021](https://gpcog.org/DocumentCenter/View/1697/2020-Transit-Tomorrow-Plan?bidId=), p. 65 | AECOM | LODES commutes between towns on each corridor | StreetLight, for trips to downtown |
| [West Michigan Express, 2023](https://www.ridetherapid.org/sites/default/files/2026-05/7-TMP-WMX_Feasibility_Review-Summer_2023.pdf), p. 15, 20–22 | Not named in the report | LODES workers to downtown Grand Rapids: 6,597 | Replica trips to downtown: 8,590 |

The West Michigan study multiplied both figures by an assumed transit share of 1 to 2.5%. It compared the result with an existing express route in Kansas City. The assumed share decides that estimate far more than the choice of data does.

### What the plans say about the limits

- **Work is a small part of travel.** Jarrett Walker + Associates put work at about 22% of trips in the SolTrans report (p. 20).
- **Some jobs are in the wrong place.** Kittelson warns that a job can be recorded where the payroll is processed (p. 15). Jarrett Walker + Associates say that an Air Force base probably exaggerates Fairfield as a destination (p. 20).
- **Remote work is not marked.** LSC assumes that most Mendocino residents with jobs in Santa Clara County work remotely (p. 24).
- **One change in the data can move the map.** In the West Virginia plan, flows to a VA hospital shrank because the 2017 data had no federal jobs (p. 19). The current files include federal civilian jobs.

### How far the detail can be trusted

We compared Denver-area flows in the 2023 and 2024 files. Some of the change is real, and the rest is noise.

| Pairs of | Jobs in 2023 | Typical change in one year | One pair in ten changed by more than |
| --- | --: | --: | --: |
| Cities | 2,000 or more | 4% | 13% |
| Cities | 500–1,999 | 5% | 14% |
| Cities | 100–199 | 12% | 28% |
| Tracts | 50–99 | 16% | 39% |
| Block groups | 30–49 | 19% | 47% |

The West Virginia map draws block group pairs from 30 trips up. In the Denver area, pairs that large hold only about 5% of the jobs, so such a map would leave out most commuting.

### What this changes in our proposal

- **Start with the table that most plans contain:** the main cities where residents work and where workers live, with counts and shares.
- **Draw lines between cities or the planner's own areas,** not between tracts. Leave out lines below 100 jobs.
- **Build the West Virginia method into the app:** find large flows between areas of high need, then show which ones need a transfer or have no transit. That plan did this with maps and judgment.
- **Do not multiply flows by a transit share** to estimate riders.

We did not find a consultant's plan that sorts commuters by number of transfers, or counts those with both ends near transit. The closest is a [2025 study by the MPO staff in Lowell, Massachusetts](https://nmcog.org/DocumentCenter/View/694/LRTA-Jobs-Accessibility-Analysis-2025-PDF?bidId=). It joins LODES block flows to quarter-mile hexagons. It then counts the workers who live and work in the service area and can reach their job by transit in 45 minutes (p. 1–4). Our proposed measure is therefore less common, and its method note would need to explain it fully.

## Suggested path

1. **Show flows for one area.** Copy the data for one or two states. For a selected area, show where residents work and where workers live, as a map and as a table of the main cities. The lead could compare it with the Census Bureau's [OnTheMap](https://onthemap.ces.census.gov/) for a familiar place.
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
| How should small numbers appear? | Show "<50" below 50, round the rest to two digits, and draw no line below 100 | Below 50, the Denver counts typically changed by 24% in one year |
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
