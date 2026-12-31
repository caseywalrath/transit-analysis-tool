# Calibrating microtransit demand, operating speed and fleet productivity in V3

> **[Plan for review](../../plans/forecast-implementation.md).** Adopt same-day results and weekend factors of 60% and 50%. Use the existing local rate and project driving speed. Drop per-zone speed, the operations panel and pickup protection. Limited becomes Short detours and Flexible becomes Long detours, both without pickup protection. For the planned rules use solo, rideOnly and current in the central experiment. The protected comparisons below describe the original research. [Replay instructions](README.md) regenerate the omitted run files from saved inputs. Refreshing the source geography requires external data and the earlier Census cache.

**Decision memo for transit planners and the app team**
Study of V3 at [eba440d](https://github.com/caseywalrath/transit-analysis-tool/tree/eba440defa55b119dace56d984bd657097c6088a/v3). Recommendations only. No project defaults, saved results or published calculations have changed.

[Inspect the zone calculations](zones.csv) · [Reproduce the study](README.md)

## Decisions

1. **Keep the weekday planning rate at 2 passenger requests per 1,000 residents and jobs.** Keep 1 and 3 as lower and higher workload tests. Lead with one estimate. The other two show the consequences of planning for less or more demand. They cannot establish the odds that actual demand will fall between them.
2. **Let any zone use local evidence.** Add one optional entry for weekday passenger requests, including zones where people can travel anywhere. Convert that entry into a rate and show its source. Keep the same rate when testing service changes. Avoid extra questions about market type or competing routes.
3. **Make the fleet decision readable.** Show weekday requests before the fleet limit, vehicles in service, and average wait for people who get picked up. Put served and unserved requests beside the wait. Use completed passenger trips for productivity and cost per trip.
4. **Raise full-day weekend factors to 60% on Saturday and 50% on Sunday for new general-public microtransit studies.** Continue adjusting for shorter hours. This is the numerical change I would make first. Keep existing studies reproducible and leave ADA assumptions alone.
5. **Keep 22 mph as the fallback driving speed.** Use local travel times when available. Under the original rules, at 18 mph the twelve study zones needed 121 vehicles in service, up from 102 at 22 mph. In a separate test, running without sharing at 22 mph required 137. Show the extra vehicles or lost pickups when either assumption changes the decision. Keep the current weekday market formula independent of speed and pooling.
6. **Use Off / Limited / Flexible for Shared rides.** Default new zones to Limited. Protect pickup estimates and allow a detour of up to half the direct ride time or five minutes, whichever is less. The follow-up tests below show when matching changes fleet needs and when riders incur extra travel without saving a vehicle.

## The decision a client needs to make

A planner draws a zone, chooses the service hours and asks how many vehicles to fund. The model first estimates how many one-way passenger trips people would request on an ordinary weekday before vehicle availability limits the service. It then tests the fleet. “Uncapped” refers only to that separation. Public ridership reports cannot tell us how many people gave up before trying to book, or how many more would ride if service were faster, cheaper or better known.

In the South Davis example, 100,146 residents and 43,273 jobs yield **287 requests** at the default rate. The model applies the same requests to each fleet. It tests a 15-minute average wait and at least 95% served.

| Vehicles in service | Average wait for pickups | Served | Unserved | Share served |
|---:|---:|---:|---:|---:|
| 3 | 16.0 min | 195 | 92 | 68.0% |
| 4 | 14.4 min | 242 | 45 | 84.4% |
| 5 | 12.5 min | 272 | 15 | 94.9% |
| **6** | **10.8 min** | **283** | **4** | **98.8%** |

Four vehicles meet the average wait goal because people who cannot get a ride disappear from the average. Six are the first to meet both goals under the modeled rules. Five are close enough that I would show the alternative and verify local conditions before buying another vehicle. A 0.1-point shortfall is a model threshold, with much less precision than the displayed percentage suggests. Vehicles here are simultaneously in service. The allowance for the total fleet is a separate step.

UTA reported 229 weekday passengers. The example uses its geography and population, with V3 operating assumptions. It makes no claim about how many vehicles UTA actually ran or how many requests it turned away. [UTA onboard survey, Table 9](https://m.rideuta.com/-/media/Files/Current-Projects/Planning/UTA_2024_OD_Final_Report.pdf#page=19).

## What the evidence measures

Three units appear in agency reports. A rider can search several times, make one booking and bring another passenger. That can produce several search events, one booking and two passenger trips. V3 currently draws one person for each request. Define the planning unit as **one passenger seeking one eligible, one-way ride**. A round trip counts twice. A four-person booking uses four passenger places. The present simulation cannot keep those four people together, a limitation for family travel and grouped bookings.

### A correction to the earlier comparison

[Montgomery County's pilot evaluation, Tables 2-1, 2-2, 2-3, 2-5 and 3-7](https://www.mwcog.org/assets/1/6/FY20_Montgomery_-_Flex_Microtransit.pdf#page=25) distinguishes 3,995 completed bookings from 4,550 passengers over 120 service days. The [merged seven-zone study](../microtransit-rates.md) and this comparison both use passengers. The pinned pre-merge snapshot used 9.9 and 23.4 bookings per day.

| Zone | Completed bookings | Passenger trips | Passengers per day | Earlier rate | Revised rate |
|---|---:|---:|---:|---:|---:|
| Rockville | 1,187 | 1,504 | 12.53 | 0.87 | 1.10 |
| Wheaton–Glenmont | 2,808 | 3,046 | 25.38 | 1.44 | 1.56 |

The summary table has inconsistent daily figures. The passenger totals reconcile across the two zones and with the separate monthly table. The all-request totals differ slightly between Tables 2-2 and 3-7 (6,379 and 6,362). Table 2-2 attributes about 2% of requests to seats being unavailable, 19% to other errors and 12% to offers the customer did not take. Counting all 53 recorded attempts per day as passenger demand would mix these categories. The two zones together carried 37.9 passengers daily.

[Virginia DRPT, pp. 26–28](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf#page=28) reports 4.4% of MetGo requests with seats unavailable, rising to about 20% near closing. It reports cancellations, rejected proposals and no-shows separately. [LA Metro's 2022 customer experience table](https://datamade-metro-pdf-merger.s3.amazonaws.com/2022-0154.pdf#page=6) shows 33.4% of March searches returned no available ride. That percentage measures searches in another period. Applying it to 2024 passengers would assume each failed search represented a distinct, still-unserved passenger.

**Do not apply a blanket uplift for denied rides.** The directly observed request data establish why a distinction matters. I found no comparable zone series that simultaneously reconciled passenger counts, retries, eligibility and capacity-only denials. The 19-zone comparison below measures completed use. It can identify cases in which the planning assumption is too low to explain use. It cannot identify the true uncapped rate.

## The expanded weekday study

I reproduced the [original seven-zone calculation](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/research/microtransit-rates.md) and added 12 zones from two agencies. The resulting 19 zones represent eight operators. A zone's rate equals its average weekday passenger trips divided by its share of a modeled full service day, then divided by residents plus jobs in thousands. The table shows the actual or estimated weekday volume before that adjustment. The comparison uses the unrounded values.

| Operator and zone | Residents + jobs | Weekday rides | Full-day rate per 1,000 | V3 typical requests during service |
|---|---:|---:|---:|---:|
| Wilson RIDE | 78,607 | 800.4 | 10.50 | 153 |
| GoGastonia | 131,214 | 588.8 | 4.80 | 245 |
| GoWake SmartRide NE | 96,446 | 80.8 | 0.88 | 184 |
| Johnston QuickRide | 35,531 | 57.1 | 1.61 | 71 |
| Virginia MetGo | 16,432 | 101.9 | 6.77 | 30 |
| Montgomery County Rockville | 25,134 | 12.5 | 1.10 | 23 |
| Montgomery County Wheaton–Glenmont | 32,548 | 25.4 | 1.56 | 33 |
| UTA Salt Lake City Westside | 122,859 | 487 | 3.96 | 246 |
| UTA South Davis | 143,419 | 229 | 1.60 | 287 |
| UTA Southern Salt Lake County | 362,943 | 966 | 2.66 | 726 |
| UTA Tooele | 79,564 | 208 | 2.85 | 146 |
| LA Watts / Compton | 433,596 | 456 | 1.05 | 867 |
| LA LAX / Inglewood | 286,356 | 144 | 0.50 | 573 |
| LA El Monte | 276,423 | 161 | 0.58 | 553 |
| LA North Hollywood / Burbank | 389,715 | 153 | 0.39 | 779 |
| LA Highland Park / Eagle Rock / Glendale | 326,695 | 520 | 1.59 | 653 |
| LA Pasadena / Altadena / Sierra Madre | 270,036 | 540 | 2.00 | 540 |
| LA Northwest San Fernando Valley | 183,077 | 213 | 1.16 | 366 |
| LA UCLA / Westwood / VA | 262,051 | 118 | 0.53 | 449 |

### How much does the sample matter?

| Comparison | Zones or agency medians | Lower quarter | Median | Upper quarter |
|---|---:|---:|---:|---:|
| Pre-merge booking snapshot | 7 | 1.16 | 1.61 | 5.78 |
| Merged Part B, passengers | 7 | 1.33 | 1.61 | 5.78 |
| Expanded | 19 | 0.97 | 1.59 | 2.76 |
| One median per agency | 8 | 1.22 | 2.18 | 5.29 |
| Excluding LA Metro | 11 | 1.58 | 2.66 | 4.38 |
| Excluding UTA | 15 | 0.73 | 1.16 | 1.80 |
| Excluding Wilson and Gastonia city boundary estimates | 17 | 0.88 | 1.56 | 2.00 |

Ten zones fell inside 1–3, five below and four above. Six zones carried more people than the typical demand estimate. Four carried more than the high estimate. The additional zones meet the earlier study's ten-zone threshold. None of the pooled quartiles differs by more than 0.5 from its corresponding default. The stronger reason to retain 2 is that the median moves substantially with the choice of agency and completed passengers omit unmet demand.

As an illustration, if every operator served 95%, 85% or 70% of eligible passenger demand, the same completed counts would imply median rates of 1.68, 1.87 or 2.27. These percentages are hypothetical. A uniform uplift would preserve the very differences we need to understand. The 95% service goal in V3 describes a simulated fleet, so it cannot supply a missing historical fulfillment rate.

[Lextran's feasibility study, Table 4-4](https://lextran.com/wp-content/uploads/2025/08/Lextran-Microtransit-Feasibility-Study-Exec-Summary-Final-Report1.02.pdf#page=140) uses 5, 11 and 16 **weekly** trips per thousand people and jobs. The V3 base case at full span currently gives 11.2 in a seven-day week. With the recommended weekend factors it gives 12.2. This is a planning comparison only. Lextran distributes trips evenly across seven days.

## Would a different market formula help?

For each of eight rounds I set aside one operator and estimated a rate or relationship using only the other seven. All zones from the held-out agency stayed out together. This tests whether a formula travels to a new agency. The existing 2 and a candidate 1.5 were fixed benchmarks. Those two did not require training. Some Utah experience had already informed the original planning rate. The study is exploratory.

A miss by a factor of two means the estimate is double or half the observed value. Lower is better. The first column gives each zone equal standing. The second averages absolute log errors within each operator, averages those eight results and converts back to a factor. The latter prevents eight LA zones from deciding the result alone. Both scores compare **requests with completed use** and therefore confound demand and fleet constraints.

| Method | Median factor | Agency-balanced factor | Within half to double |
|---|---:|---:|---:|
| Current rate of 2 | **1.90** | **2.25** | 11/19 |
| Fixed rate of 1.5 | 1.77 | 2.29 | 11/19 |
| Median of training zones | 2.45 | 2.48 | 7/19 |
| Median across operators, equal resident and job weights | 2.50 | 2.90 | 7/19 |
| Same process, half weight for jobs | 2.42 | 2.69 | 8/19 |
| Same process, double weight for jobs | 2.67 | 3.18 | 5/19 |
| Same process, residents alone | 2.34 | 2.41 | 9/19 |
| Fitted common rate, equal weight per agency | 2.45 | 2.55 | 8/19 |
| Vary rate by total residents and jobs | 2.61 | 2.88 | 6/19 |
| Vary rate by residents and jobs per square mile | 2.14 | 2.59 | 8/19 |
| Vary rate by share of households without a vehicle | 2.38 | 2.77 | 8/19 |
| Vary rate by jobs as a share of residents plus jobs | 2.42 | 2.73 | 8/19 |

The lower fixed rate does somewhat better for the middle zone. It does slightly worse when agencies receive equal weight, and lowering demand to match completed rides would hard-code part of the shortage into future fleet plans. Residents alone outperformed the fitted equal-weight alternative, but its agency-balanced error worsened relative to equal weights when the two city proxies were excluded (2.03 versus 1.97). The apparent density benefit also disappeared without LA. None of the fitted alternatives consistently beats the current rule. Keep one job equal to one resident for this step. V3 separately uses car availability and a heavier job weight to distribute trip ends.

I also tested borrowing the median rate from other zones of the **same agency** for the 14 zones where that was possible. The typical miss moved from 1.77× to 1.81×. Total absolute error divided by total observed rides improved from 73% to 50%. That is a reason to make local inputs easy and require a planner to identify comparable service. Automatic substitution remains risky.

[Research on 32 U.S. suburban programs](https://www.mdpi.com/2071-1050/17/3/952) found service design and operating characteristics important and described missing fleet and revenue-hour data. [TCRP's quality-of-service review](https://www.nationalacademies.org/read/29519) documents variation in trip restrictions, booking windows and service standards. Neither supplies a national rate for all eligible requests.

## How fleet constraints can change the interpretation

El Monte and Pasadena have about 276,000 and 270,000 residents plus jobs. V3 estimates 553 and 540 requests. LA Metro reported 161 and 540 weekday passengers, respectively, with 52 and 137 weekday vehicle-hours. Pasadena provided about 2.6 times the vehicle-hours. Operators can also assign more vehicles to places with stronger demand. The direction of cause is unresolved.

I ran V3's actual dispatch functions on the eight LA footprints and approximated each zone's supply from [Metro's 2024 comparison, PDF p. 19](https://datamade-metro-pdf-merger.s3.amazonaws.com/2024-0153.pdf#page=19). I divided its vehicle-hours by the daily span. For 3.25 vehicles on average, for instance, I used a 75% weight on the three-vehicle simulation and 25% on four vehicles. This assumes all-day fleets, ignoring peak scheduling and treating the published hours as scheduled hours. The experiment does not recover the actual roster.

| Across eight LA zones | Rate 1 | Rate 2 | Rate 3 |
|---|---:|---:|---:|
| Weekday requests before the fleet limit | 2,391 | 4,781 | 7,172 |
| Rides the fleet could serve at 22 mph | 2,060 | 3,080 | 3,555 |
| Rides the fleet could serve at 15 mph | 1,761 | 2,457 | 2,761 |
| Metro's weekday passengers for comparison | 2,305 | 2,305 | 2,305 |

At 22 mph, rate 1 comes closest in total. At 15 mph, rate 2 comes closest. At rate 2 the median zone-level absolute percentage gap in modeled rides declined from 48% to 23% across those two speed assumptions. Even the latter still predicts 222 passengers at UCLA versus 118 reported. At 22 mph, rounding all fleet equivalents down or up gives 2,793 or 3,316. An aggregate match alone cannot settle either parameter.

The slower run is a sensitivity test. [FTA's 2024 LA profile](https://www.transit.dot.gov/sites/fta.dot.gov/files/transit_agency_profile_doc/2024/90154.pdf) reports 2,969,938 demand-response revenue miles and 196,203 revenue hours, about 15.1 miles per revenue hour. That includes time a vehicle can spend stopped or waiting. The operating comparison below checks the implications of using that figure as a driving speed.

## Operating speed and fleet productivity

**Use local travel times when available. Keep 22 mph as the fallback. Show the fleet consequence of slower streets and less sharing.** In this sample, either assumption can change the budget by a full vehicle or more. The app can show that consequence without asking a planner to pick a city category, predict a pooling rate or specify congestion hour by hour.

[See all 12 zones](fleet-by-zone.csv) · [Inspect the rideshare evidence](rideshare.csv)

### What a client would see

Consider the South Davis example with 287 weekday requests. Hold the population, trip locations, service span and request times constant. The planner wants an average wait of 15 minutes or less and at least 95% of passengers picked up.

| Speed between stops | Pickups with six vehicles | Mean wait for those picked up | Vehicles to meet both goals | Rides per vehicle-hour at that fleet | Cost per ride at $90/hour |
|---|---:|---:|---:|---:|---:|
| 15 mph | 248 (86.3%) | 14.3 min | 8 | 2.31 | $38.94 |
| 18 mph | 271 (94.4%) | 12.9 min | 7 | 2.67 | $33.76 |
| 22 mph | 283 (98.8%) | 10.8 min | 6 | 3.13 | $28.73 |
| 26 mph | 286 (99.9%) | 8.7 min | 5 | 3.73 | $24.14 |

Even at 15 mph the six-vehicle wait looks acceptable. Roughly 39 requests go unserved. V3 refuses requests it cannot fit within the pickup and ride limits. The customers who lose service disappear from the wait average.

**Recommended client wording** — “Six vehicles meet the goals at 22 mph. At 18 mph the same plan needs seven. At 22 mph it also needs seven if everyone rides alone.” Those are separate tests. At 18 mph with no sharing the model needs nine. Never add the two individual changes to estimate a combined effect. All counts here are simulated vehicles in service, before the fleet allowance. These are illustrative options for a zone, independent of UTA's actual operation.

### What speed belongs in the model?

V3 estimates road distance as 1.3 times the straight line. It applies the same speed to each leg, including the trip to collect the passenger. The clock should include signals, turns and congestion between stops. It should exclude waiting for work, time to board and unload, and the rider's wait before pickup. A rider's initial wait is an output of dispatch. Adding a rideshare wait allowance would count part of that time twice.

For a three-mile road trip at 18 mph, allow ten minutes between stops. V3 adds one minute at each end and separately simulates empty driving, detours to pick up other passengers and time without work. In the six-vehicle South Davis run at 18 mph, each hour contains about **31 minutes driving with riders, 10 driving empty, 6 at stops and 13 idle**. The van covers only 12.2 miles in that hour. Entering 12.2 as the driving speed would penalize it twice.

### What rideshare tells us

I used the [City of Chicago's 2023–24 rideshare records](https://data.cityofchicago.org/Transportation/Transportation-Network-Providers-Trips-2023-2024-/n26f-ihde) to compare short trips. The city returned grouped totals. I summed miles and divided by summed trip hours. This weights each minute equally and avoids giving a very short, fast trip the same influence as a long trip.

- Four Monday–Friday samples began January 22, April 15, July 15 and October 14, 2024. The sample covers reported starts from 6 am to before 8 pm. Both ends had a Chicago community area, distance was 1 to under 8 miles, duration 1 to 60 minutes and implied speed at most 65 mph. I used reported seconds because the timestamps are rounded to 15 minutes.
- Of 1,948,940 eligible records, 70,707 were matched for sharing (3.6%). The remaining **1,878,233** averaged **13.6 mph**, with the four weeks between 13.4 and 13.7. This is a sample of recorded trip time, with possible curb delays. It excludes the passenger's initial request-to-pickup wait from the speed calculation to the extent the platforms record pickup as trip start. Matches do not measure minutes spent together.
- Distance matters. Trips of 1 to under 2 miles averaged **10.2 mph**, 3 to under 4 miles **13.0 mph**, and 7 to under 8 miles **18.2 mph**. The middle group alone contains 286,846 trips. Within that group, 9 am–3 pm averaged **14.0 mph**, falling to **11.4 mph** from 3–7 pm.
- Even within the 3 to under 4 mile group, the middle 80% of area speeds spanned **12.1–16.7 mph** across 66 pickup areas with at least 500 observations. Destinations and road types still differ. A city name alone cannot capture the geography of a zone.

[Minnesota's analysis of 2022 platform data, Exhibit 14 and pp. 41–42](https://www.dli.mn.gov/sites/default/files/pdf/archive_TNC_driver_earnings_analysis_pay_standard_options_report_030824.pdf#page=31) separates waiting for work, driving to pickup and driving with a passenger. I multiplied total miles and minutes per trip by each segment's published shares, then divided. The results are approximate because of rounding, estimated miles while waiting and adjustments for drivers using two platforms.

| Market | To pickup, miles | To pickup, mph | With rider, miles | With rider, mph |
|---|---:|---:|---:|---:|
| Twin Cities region | 2.61 | 20.9 | 7.87 | 32.3 |
| Rest of Minnesota | 2.68 | 20.8 | 4.47 | 25.7 |

The longer metro rides are faster than the shorter outstate rides. A simple urban/suburban/rural rule would miss that possibility. The [TomTom 2025 traffic index, U.S. tables and Los Angeles detail](https://download.tomtom.com/open/banners/Traffic-Index-E-book.pdf#page=25) likewise reports 24 mph overall and 17.1 mph in rush hour in LA, with substantial highway travel. A citywide average can overstate speed for short local rides. None of these sources measures the same vehicle, routes and hours as a specific microtransit zone. Use rideshare to check travel time, never to transfer passenger wait, staffing or pooling directly.

### What actual fleets accomplish

The [FTA service file](https://data.transportation.gov/Public-Transit/2022-2025-NTD-Annual-Data-Service-by-Mode-and-Time/wwdp-t4re) provides a second check. Divide annual passenger boardings and annual revenue miles separately by annual vehicle revenue hours. The last column asks how fast vehicles would have to drive **even with no idle time** under V3's two stop minutes per passenger. Divide reported miles by (reported hours minus passenger boardings divided by 30). This is a consistency check under a stated assumption. Real parties may board together and some activities fall outside [FTA's revenue-service clock](https://www.transit.dot.gov/ntd/national-transit-database-ntd-glossary).

| 2024 demand response | Passenger trips per revenue hour | Miles per revenue hour | Minimum driving mph under V3 stop rules |
|---|---:|---:|---:|
| LA Metro, 90154 DO | 3.89 | 15.14 | 17.4 |
| Minnesota Valley, 50519 PT | 3.04 | 17.09 | 19.0 |
| Denton County, 60101 PT | 4.23 | 17.56 | 20.4 |
| SouthWest Transit, 50518 PT | 2.58 | 24.75 | 27.1 |

The two Minnesota services illustrate the problem with a single productivity rule. The faster operation by revenue miles carried fewer passengers per hour. Trip length, empty mileage, service area, the schedule and demand all affect that result. SouthWest is a broader demand-response comparison. Treat all four as agency or provider totals, subject to reporting differences and service mix. The weekend section documents the other three matches.

**Reject 15 mph as a general correction.** LA's annual 15.14 revenue miles per hour would already take more than an hour to drive at 15 mph. At 22 mph and two minutes per boarding including unloading, approximately 11 minutes per hour remain for other time. This makes 22 plausible without proving it correct. It also shows why an 18 mph stress test should not become a universal replacement. For some operators, even 22 would be too slow.

### Is sharing really rare?

It can be. [Connecticut DOT, figures 4–6](https://portal.ct.gov/dot/-/media/dot/publications/microtransit-report-2024-for-transmission.pdf?hash=12B0D86D977627917AE8CE4E740796F2&rev=4def64306fde4122ab901d021971b6c1#page=25) reported **0.1–11.5%** shared trips across seven programs in July–September 2024. Six reported at most 1.3 riders per revenue hour. I excluded that report's distance/time pairs from speed estimation. Its figures 8–9 would imply 6.61 miles in 1.9 minutes in one program, over 200 mph.

At the other end, [Charlotte's CATS Micro first-year report, p. 18](https://www.charlottenc.gov/files/sharedassets/cats/v/1/cats-docs/micro/micro-year-1-report-final-260622-web.pdf#page=18) shows pooling settling around **50%** after a 61% peak. [Virginia's rural study, Table 10](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf) measured the fraction of passenger **time** shared, 37.4% at MetGo and 21% at Bay Transit Express. A short overlap can make two entire rides count as shared. A family booking, a platform match and two unrelated bookings physically overlapping are also different measures.

**V3 relies heavily on pooling in the busier examples.** It gives every feasible request a chance to share. Its default allows a 10-minute direct ride to become 20 minutes. In the 12 target-fleet runs at 22 mph, 76% of served riders overlapped at least briefly and 63% of passenger time overlapped. The share of riders ranged from 45% to 83% across zones. V3 represents one passenger per request, so it cannot distinguish unrelated strangers from traveling companions in the data used to estimate volume. There is enough evidence to test the risk, insufficient evidence to prescribe one observed pooling percentage.

### What the dispatch experiments change

I ran the same weekday requests through V3 for each of the 12 LA and Utah footprints at the central demand rate. Each row below sums separate zone fleets, with no sharing between zones. The 6,185 daily requests are a hypothetical workload. The simulation searches for the smallest whole fleet per zone meeting both goals, then adds operating time through final unloading. Productivity divides total estimated completed passenger trips by total modeled vehicle-hours.

| Between-stop speed and dispatch | Vehicles in service | Vehicle-hours | Rides per vehicle-hour | Riders sharing | Served if each zone kept its original fleet |
|---|---:|---:|---:|---:|---:|
| 15 mph, current sharing | 142 | 2,345 | 2.54 | 74% | 83.4% |
| 18 mph, current sharing | 121 | 2,004 | 2.97 | 75% | 91.0% |
| **22 mph, current sharing** | **102** | **1,691** | **3.54** | **76%** | **96.7%** |
| 26 mph, current sharing | 87 | 1,444 | 4.14 | 77% | 99.1% |
| 22 mph, at most two aboard | 109 | 1,806 | 3.31 | 75% | 94.4% |
| 22 mph, shorter detours | 113 | 1,866 | 3.20 | 56% | 93.7% |
| 22 mph, everyone alone | 137 | 2,264 | 2.64 | 0% | 84.7% |

The last column holds each zone at its original 22 mph shared fleet. All other columns use the newly sized fleet. Slowing from 22 to 18 mph increased vehicles by **19%**. Turning sharing off at 22 mph increased them by **34%**. All 12 original fleets missed at least one goal at 18 mph. These percentages describe this particular mix of busy zones. The app's smaller pilot examples are less sensitive.

The shorter-detour experiment allowed 1.25 times direct time plus two minutes, a research assumption. It reduced dependency on pooling more than limiting seats to two. A 10-minute direct ride could still take 14½ minutes. The extra 11 vehicles demonstrate the consequence of that policy. The follow-up sharing study below tests a different rule with an absolute ceiling and a pickup commitment.

**Cross-check against the [existing 14-zone benchmark](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/methods/demand-response-vehicles.md).** I repeated the original three-day square-zone comparison with speeds and sharing varied. For the seven entries reporting vehicle-hours, median absolute percentage differences between modeled fleet and implied average vehicles were 51%, 28%, 22% and 28% at 15, 18, 22 and 26 mph respectively with current sharing. For the nine with waits, median signed wait errors were 0.0, −2.2, −4.2 and −5.4 minutes. Slowing the fleet improves the wait comparison while hurting the fleet comparison. At 22 mph shorter detours left the seven-case gap at 22% and reduced the median wait shortfall to 3.7 minutes. Solo service raised the fleet gap to 47%.

This cross-check deliberately retains the original fixture's historical units, including the Maryland bookings. Neither Maryland case enters the seven with hours. Both enter the nine with waits. A fractional average fleet differs from a constant whole fleet, and observed rides omit refusals. Agreement on one measure cannot establish the true speed. Do not add a fixed four minutes to every pickup.

### Why LA's ridership alone cannot calibrate speed

At the same approximated LA supply used above, V3 at 22 mph produced the following. The hours include simulated time after closing, so they slightly exceed the 653 hours used to allocate the fleet.

| Requests per 1,000 | Completed weekday rides | Rides per vehicle-hour | Miles per vehicle-hour | Riders sharing | Idle share of time |
|---|---:|---:|---:|---:|---:|
| 1 | 2,060 | 3.14 | 12.0 | 70% | 35% |
| 2 | 3,080 | 4.65 | 15.8 | 87% | 13% |
| 3 | 3,555 | 5.35 | 17.0 | 94% | 5% |

[Metro's eight-zone board table](https://datamade-metro-pdf-merger.s3.amazonaws.com/2024-0153.pdf#page=19) sums to **2,305 weekday passengers in 653 hours**, or **3.53 per hour** from the rounded entries. Published zone productivity varies from 2.95 to 4.79. The annual FTA mileage comparison covers another period and includes some ADA riders. It is a broad plausibility check.

At rate 2 the default gets close to the annual mileage per hour while exceeding the board table's passenger productivity by about 32%. Reducing speed to 15 mph brings productivity down to 3.69, but modeled miles per hour fall to 12.1. Keeping 22 mph and turning off sharing gives 3.77 rides and 17.5 miles per hour. Several inputs can bring the passenger count closer. None of these tests establishes that LA actually had the assumed demand or pooling rate. **Validate travel time, passenger throughput and overlap separately.**

### Recommended V3 behavior

1. **Keep a single driving speed.** Rename “Average speed” to “Driving speed between stops” in the existing settings. Keep 22 mph for unknown conditions. Show the value beside the fleet result. For projects spanning materially different traffic conditions, let an optional zone value inherit the project speed until changed. Keep it in advanced settings. Preserve older studies and keep any zone-specific change separate from ADA and commingling assumptions.
2. **Use a small local travel-time check.** Prefer aggregate operator data for driving between consecutive stops, including empty approaches. For a new service, sample roughly 12 representative short origin–destination pairs from the zone, including likely pickup approaches. Check weekday midday and peak travel times with an agency travel model, a local traffic study or a map service that allows this use. Give common trips more weight. Twelve is a practical starting point, with no claim of statistical precision. The app can still work with zero local inputs.
3. **Match speed to the distance V3 actually uses.** With paired times and endpoints, divide the sum of V3 leg miles by the sum of corresponding traffic hours, using identical weights. For example, 26 modeled miles in 80 minutes gives 19.5 mph, about 20 at the existing setting precision. This is an effective speed for this zone. If only actual road miles and driving time are available, use their ratio as a proxy and check the 1.3 distance assumption separately. Avoid correcting for the same bridge or detour twice. If a river or freeway separates two markets, inspect cross-barrier trips separately before trusting any single average.
4. **Show one sensitivity line when the decision changes.** With the fallback speed, test 18 mph, roughly a fifth slower, and separately test solo service at the selected speed. This is a planning stress test. For locally calibrated speeds, prefer a locally observed slower period. Otherwise test about 20% slower, within the existing bounds, and label it hypothetical. Reserve 15 or 26 mph for evidence of particularly slow or fast streets. Reuse identical requests and seeds. For fixed fleets report the change in served passengers and the average wait. For target fleets report additional vehicles. Skip duplicate cases and hide unchanged results. If no fleet through 60 qualifies, report the limit. Avoid extrapolation.
5. **Keep sharing enabled for a pooled design.** Use the proposed Off option for exclusive service and Limited for a new shared design. Show the share of passengers who overlap and flag any fleet savings that disappear in the solo run. Avoid forcing a fixed share, universally capping rides per hour or automatically switching off pooling in low-density areas. Where local evidence shows little overlap and staffing depends on it, budget to the solo case until the operator substantiates the savings.
6. **Check a real operation before changing the default.** Request one row per zone and time period with in-service hours, between-stop driving minutes and miles, empty miles, stop time, passenger trips, separate bookings, actual overlap, eligible refusals and request-to-pickup waits. Keep party size separate. Compare like periods at the actual fleet, then test another agency without retuning. Record any peak dispatch changes or advance booking. A public speed index alone cannot justify a new default.

Implementation anchors are [speed and ride settings](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/project/assumptions.ts#L42-L47), [zone rules](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/analyses/index.ts#L282-L296), [Shared rides switch](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/ui/results/MicrotransitInputs.tsx#L165) and [dispatch](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/dispatch.ts#L122) at lines 122, 161, 235, 269 and 294 for travel time, allowed ride time, overlap, late completion and fleet search. Compute sensitivity only when the user opens the comparison or after the primary answer, so a second and third dispatch do not delay every edit.

## Shared rides in an on-demand, anywhere-to-anywhere zone

**Use one control with Off, Limited and Flexible. Default new general-public zones to Limited.** A planner can specify a service policy. They rarely know the fraction of passengers who will be together on a van. Let the dispatcher calculate that fraction and show whether the matches actually save a vehicle.

[Compare policies](sharing-summary.csv) · [Regenerate individual zone results](README.md#shared-rides)

### The decision behind the switch

All three proposed options protect accepted pickups. Later requests may move an estimated pickup back by at most two minutes **in total** from its first assignment. The original maximum pickup wait also applies. These constraints govern dispatch decisions. They cannot protect a passenger against an unmodeled traffic incident.

| Shared rides | How the dispatcher treats a new request | Longest ride if direct travel takes 4 / 10 / 20 minutes |
|---|---|---|
| Off | Complete one request before boarding the next | 4 / 10 / 20 min |
| **Limited** | Add at most 50% of direct time, capped at five extra minutes | **6 / 15 / 25 min** |
| Flexible | Allow 1.5 times direct time plus five minutes, as in today's standard ride rule | 11 / 20 / 35 min |

Check every affected rider, including those still waiting. Every extra pickup, drop-off and intervening stop must fit. A rider who is already at the limit gets no more added time. Count stop time for other riders against the limit. Do not insert an artificial wait to collect more requests. Keep the first assignment time as the reference even after several revisions.

The five-minute ceiling protects longer trips. The percentage protects short ones. The two-minute pickup tolerance avoids repeated changes to a rider's first estimate. These are conservative planning choices. Agencies have different standards and the evidence does not establish a universal threshold. Use Flexible for an explicitly more permissive operation or as a sensitivity check. Keep today's unmodified rules for saved work unless the planner changes them.

### Can immediate bookings produce genuine matches?

Yes, under favorable conditions. The [Charlotte rider guide, pp. 2 and 5](https://www.charlottenc.gov/files/sharedassets/cats/v/1/cats-docs/micro/micro-ridersguide-5x7-update-2_03_2025-1.pdf) describes point-to-point travel and rules out advance reservations. The [first-year report, pp. 12 and 18–19](https://www.charlottenc.gov/files/sharedassets/cats/v/1/cats-docs/micro/micro-year-1-report-final-260622-web.pdf#page=18) reports about half of trips pooled after the initial growth period. Commercial destinations concentrated opportunities. Riders complained about detours and CATS proposed reducing the limit to 1.5 times direct time. February's weekday wait averaged 23.48 minutes. The agency's 50% experience predates the proposed tighter rule and comes with longer waits than V3's target. It cannot validate a 50% prediction elsewhere.

[Virginia's rural study](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf) also discusses 1.5 times direct as a detour example. MetGo had 39% advance bookings, making its sharing rate a poor direct comparison for immediate requests. [Toronto's 12-million-trip study](https://www.sciencedirect.com/science/article/abs/pii/S1361920920307276) found that higher demand and longer trips improved the odds of matching. Among customers who chose pooling, about 52% matched. The average matched ride was 3.6 minutes longer than comparable solo rides. Voluntary rideshare and public transit have different passenger choices. Neither that percentage nor the low share of all Chicago customers who pooled should become an app input.

### Why the current model finds so much sharing

The dispatcher already considers requests chronologically. It never looks ahead at future requests and finishes the leg in progress. But a vehicle heading to a pickup can receive another request before the first rider boards. The dispatcher may then schedule both pickups before either drop-off. A longer wait limit gives it more room to do this.

The [current assignment code, lines 152–230](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/dispatch.ts#L152-L230) primarily minimizes additional vehicle time, plus 0.3 times the new passenger's wait. It enforces maximum ride and wait times, but it places no separate price on a previous passenger's lost time. Its ride rule allows a four-minute trip to take eleven minutes. A booked pickup can move later as long as it stays within the original overall wait limit. The model assumes riders stay with the trip.

In the 12 central cases under today's rules, 76.3% of served passengers shared at least briefly. **38.3% spent over five extra minutes aboard** relative to direct travel, 42.4% spent over 50% extra and 7.4% had their pickup revised over two minutes later. These groups overlap. A two-minute pickup constraint alone moved the combined fleet from 102 to 103. The Limited ride constraint alone moved it to 114. Together they required 116. The detour allowance accounts for most of the difference.

### What changes for an agency

Each row uses identical weekday requests in each of twelve separate LA and Utah footprints, 22 mph, one minute at either end and the smallest whole fleet meeting the 95% completion and 15-minute average wait goals. The maximum pickup wait is 25 minutes. Counts add vehicles in service across zones. No van serves two zones. Extra ride minutes average over everyone served, including passengers who rode alone.

| Policy | Vehicles | Shared at any point | Extra minutes aboard | More than 5 extra minutes | Served with the existing 102 vehicles |
|---|---:|---:|---:|---:|---:|
| Existing V3 | 102 | 76.3% | 4.08 | 38.3% | 96.7% |
| Off | 136 | 0% | 0 | 0% | 84.4% |
| **Limited** | **116** | **47.8%** | **1.06** | **0%** | **92.4%** |
| Flexible | 103 | 75.6% | 3.98 | 37.5% | 96.4% |
| Alternative, 1.5 times direct only, with pickup protection | 111 | 54.1% | 1.62 | 10.9% | 93.5% |

Limited saves **20 of 136 vehicles** versus Off, about 15%, while Flexible saves 33, about 24%. The five-minute cap costs five vehicles compared with a percentage rule alone. That is a service-quality choice. The earlier speed comparison used the original dispatch rules with sharing disabled and needed 137. Applying the pickup protection to solo trips also changes the order of stops. The resulting 136 versus 137 illustrates that the greedy dispatcher can occasionally use fewer vehicles with a tighter rule.

**A fleet decision can change even when the average wait looks good.** With the existing 102 vehicles, Limited averages 13.1 minutes for riders picked up but misses the completion goal. Among requests served in both Limited and Off at those fleets, passengers arrived 1.4 minutes sooner on average under Limited because shorter waits offset detours. Yet 12.7% arrived more than five minutes later than under Off. Under Flexible that latter figure was 24.5%. Queue changes can delay someone even when the in-vehicle detour is capped. These are paired simulated outcomes, conditional on getting both rides, not estimates of dissatisfaction.

In South Davis, Limited and Flexible both require six vehicles. Flexible raises overlapping trips from 41% to 67% and puts about 31% of served riders over five extra minutes aboard. **There is no vehicle saving from relaxing the rule there.** Southern Salt Lake County has a different tradeoff, with 19 vehicles Off, 17 Limited and 14 Flexible.

### Does it still work at small volumes?

I set each of four different footprints to the same number of requests per day. Westside, South Davis, Tooele and UCLA kept their own hours and geography. The rows are hypothetical workloads. A count of 100 means 100 per zone, 400 altogether.

| Daily requests per zone | Riders sharing under Limited | Vehicles Off | Vehicles Limited | Vehicles Flexible | Zones saving at least one vehicle under Limited |
|---|---:|---:|---:|---:|---:|
| 20 | 3.5% | 10 | 10 | 10 | 0 of 4 |
| 50 | 9.2% | 15 | 14 | 13 | 1 of 4 |
| 100 | 16.4% | 20 | 19 | 17 | 1 of 4 |
| 200 | 26.6% | 27 | 24 | 22 | 3 of 4 |

Fewer bookings mean fewer compatible pairs. At 100 requests a day, three zones save no whole vehicle under Limited. Avoid a minimum sharing percentage or a rule that turns on a discount above 100 requests. Service hours, trip length and concentration still matter.

Other tests held the central workloads fixed. A **hard 15-minute maximum** for each pickup reduced Limited sharing to 34.6% and needed 143 vehicles versus 161 Off. Doubling the time at each stop to two minutes brought sharing down to 29.3% and required 139 versus 151. At 18 mph Limited needed 141 versus 163. The strength of the result depends on the precision of the schedule, the time vehicles spend at the curb and the wait the operator actually allows.

### How much confidence to place in this choice

**Limited is a defensible service promise for a planning study. The tests do not establish that it reproduces an average operator.** In the seven original cases with reported vehicle-hours, the median absolute fleet gap worsened from 22% to 28%. Across the nine with waits, the median wait shortfall improved slightly from 4.2 to 3.7 minutes. At the historical Southern Salt Lake County pilot fleet the modeled share fell from 48% to 27%, within the 13–29% reported range. Conversely, overlap in the two Virginia examples was already low and fell further. Those tests use approximate square zones, inconsistent definitions and some advance bookings. They do not establish which rule is more accurate.

The 12 mapped cases are weighted toward busy systems and simulated demand. One request equals one passenger. Dispatch assumes precise road times, no cancellations, no rider refusals and no uncertainty about stop duration. Two separate bookings can share a vehicle. A family traveling together should count as one booking using multiple seats when those data become available. Never infer a fixed willingness to share, reduce travel demand automatically or count a canceled trip as a completed ride.

For a future check, ask operators for the share of **separate bookings** overlapping, riders per booking, quoted and actual pickup times, direct and actual ride minutes, completion and cancellation counts and vehicle-hours for the same zone and period. Separate immediate rides from advance bookings. Compare passenger outcomes at the observed supply before calibrating fleet savings. Without those data use Limited, and check Off before promising savings in a thin market.

### Product changes

Replace the switch at [MicrotransitInputs.tsx, line 165](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/ui/results/MicrotransitInputs.tsx#L165) with the three choices. Use the existing [zone service](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/project/microtransit.ts) and [question builder](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/analyses/index.ts#L282-L296). Keep the three headline results. Put sharing, added minutes and any fleet saving in the expanded comparison. Compute the solo comparison on demand. With a fixed fleet, compare completed pickups instead of claiming vehicles saved.

Use the existing advanced ride limits as an upper bound. Limited adds the tighter cap. Flexible respects custom values. Display the effective rule when those values differ. Add the pickup restriction in the on-demand branch only, retained from the first assignment. Preserve ADA windows, commingling and historic results. Test the two-minute boundary over multiple insertions, direct trips under ten minutes, exactly ten and longer, no rides, fixed fleets and the search ceiling. Version any approved method or saved-shape change. No production methods were modified in this study.

## Weekend service is the clearest numerical change

The [existing method](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/methods/microtransit.md) draws on broad demand-response ratios. [FTA reporting guidance](https://www.transit.dot.gov/ntd/upcoming-and-recent-ntd-developments-frequently-asked-questions) places most microtransit in that category, which also covers other services. I targeted identifiable public on-demand operations with weekday and weekend counts.

| Comparator | Weekday | Saturday | Sunday | Saturday share | Sunday share |
|---|---:|---:|---:|---:|---:|
| LA Metro, directly operated demand response, 2024 | 2,355 | 1,628 | 1,328 | 69% | 56% |
| MVTA Connect, 2024 | 465 | 373 | 332 | 80% | 71% |
| Denton GoZone, 2024 | 2,527 | 2,389 | 1,498 | 95% | 59% |
| Dallas GoLink, FY2025 fourth quarter, 29 named zones combined | 5,998 | 3,857 | 3,308 | 64% | 55% |

The first three rows use [FTA's service by mode and time period](https://data.transportation.gov/Public-Transit/2022-2025-NTD-Annual-Data-Service-by-Mode-and-Time/wwdp-t4re), 2024 DR rows 90154 DO, 50519 PT and 60101 PT. [MVTA's annual report](https://www.mvta.com/wp-content/uploads/2025/09/2024-FINAL-Annual-Comprehensive-Financial-Report.pdf) and [DCTA's statistics](https://www.dcta.net/sites/default/files/2024-11/Budget%20Book%20FY25%20%20FINAL.pdf) match the annual totals of 158,446 and 863,104. LA is an agency proxy, including some ADA passenger trips. Its annual reporting period differs from the 2024 zone comparison, so I kept its day-type calculation separate.

[DART's ridership tables, pp. 198–200](https://dartorgcmsblob.dart.org/prod/docs/default-source/about-dart/2025-12-09-committee-of-the-whole-agenda-packet-%28work-session%2998ad6b4f-b5f1-477e-8afe-38320f382e4a.pdf#page=198) list 33 GoLink rows. I excluded four zone-to-zone rows and the separate shuttle. The 29 remaining rows give a single agency comparison. The median individual zone was 71% and 60%. In 28 of 29 zones Saturday exceeded 35%, and in all 29 Sunday exceeded 25%. [DART's guide](https://dartorgcmsblob.dart.org/prod/docs/default-source/servicechange/2025/january-20/golink_brochure.pdf) lists seven-day service with generally consistent spans.

Across the four comparisons, the middle shares are 75% and 58%. The average absolute difference from observed shares falls from 42 to 17 percentage points on Saturday and 36 to 11 on Sunday using 60% and 50%. Five additional operator-years from the same systems, LA in 2023 and MVTA and Denton in 2023 and 2025, give medians of 75% and 60%. These are repeat observations. A lower-use check, SouthWest Transit purchased demand response, had Saturday shares of 51–54% over those three years and no meaningful Sunday comparison.

**Use 60% and 50% as conservative planning assumptions.** The sample leans toward established seven-day systems. Weekend hours, availability and even which zones operate can differ. Observed ratios measure completed use under each network's schedule. They are a directional check, with no clean separation of demand and service span. The proposed values fall below all four main comparisons. Retain V3's existing hour adjustment and give a local split precedence. Reassess especially short weekend services, where multiplying by a partial day can discount demand twice.

For a zone with 100 weekday requests and full daily spans, the change means **60 Saturday and 50 Sunday requests**, up from 35 and 25. With 255 weekdays, 52 Saturdays and 58 Sunday-equivalent days, annual requests grow from 28,770 to 31,520, about 9.6%. A weekday-only service is unchanged. A fixed fleet may leave more people unserved. A wait-target fleet may need more weekend hours. Neither delivered rides nor cost automatically grows by 9.6%.

## Implementation order

### 1. Define the units and fix the result display

Use the existing Microtransit result. Show **Weekday requests**, **Vehicles in service** and **Average wait for pickups**. Under the wait show “242 served · 45 unserved” with the percentage. In target mode show the achieved wait as well as the target. Distinguish in-service vehicles from the fleet allowance. Use the unrounded service share to decide whether the goal is met. Near 95%, show one decimal in place of a misleading rounded 95%.

Use the same day for all three headline numbers. The current main fixed-fleet wait and share can be weighted across the year, while the vehicle comparison uses the first operating day. Read each day's trips, completion and wait together. For weekend-only zones, name the day actually displayed. For a group of zones, add served passengers first and weight the wait by those passengers. Avoid double-counting shared catchments in client claims. A fleet with no pickups has no measurable wait or cost per completed ride. Missing dispatch results should remain unknown.

Part B now uses Maryland passenger totals for demand. The historical fleet fixture retains bookings for reproducibility.

### 2. Apply the weekend change independently

Change the two microtransit starting factors for new studies. Preserve explicit overrides. Preserve the effective assumptions of existing projects that inherited the prior defaults, or require a deliberate recalculation with a clear change note. Update method versions, saved-file migration if needed, the guide, exported assumptions and weekend tests. Check fixed fleets, wait targets and commingling. Keep ADA-only demand separate.

### 3. Accept one usable local number

V3 currently exposes project-wide rates in Settings. The per-zone input is available for trips to hubs and trips between set points. Choosing Anywhere clears that value, and the analysis also ignores it for Anywhere.

- Offer an optional **Local weekday requests** field in the existing zone settings for all trip patterns. With no entry, use the project assumptions. Leave the routine workflow unchanged.
- Use an average from representative weekdays for the **same boundary, access rules and hours**. Record the reference population, jobs, hour share and trip pattern when entered. Convert once to a full-day rate. For example, 80 eligible requests with 50,000 residents plus jobs and an 80% day share imply 2 per thousand. A full day at the same market then implies 100 requests. Re-entering 80 as the full-day total would apply the short-day adjustment twice.
- The preferred input is completed passenger trips plus distinct eligible passengers denied solely for capacity, with repeat attempts and later successful bookings reconciled. Keep cancellations, no-shows, unavailable seats, rejected long waits, errors and ineligible trips distinct. A service that cannot identify unique capacity denials can supply completed rides as a documented lower-bound scenario. Do not silently treat that figure as calibrated demand or add an industry percentage.
- Show whether the rate is a planning assumption or locally supplied, with the source period in the method note. Carry the project low-to-typical and high-to-typical ratios around the local rate. Preserve full precision. A zero denominator, no weekday span or missing employment data cannot support normalization. Distinguish missing counts from a real zero. Flag materially changed boundaries or patterns before reusing a local rate.
- If the agency specifically wants a proposed bus replacement, show the planner's assumptions separately. Overlap on a map cannot establish how many riders will transfer. Keep automatic additions and deductions out of the model.

### 4. Show how fleet needs depend on traffic and sharing

Label the existing speed, apply the sharing choice above and show the consequences of slower streets and solo rides. Add an optional zone speed only where projects need distinct local values. Apply changes to the intended service only. Retain shared rules for other analyses unless separately approved. The operating comparison above specifies the cases and the evidence for keeping existing defaults.

### 5. Validate operations and demand separately

For the next evidence collection, ask for one row per zone and day type per month, a dated boundary and scheduled hours, counts by outcome and passengers per booking, active vehicle-hours, pickup waits and any trip restrictions. Ask the operator to reconcile retries before sharing aggregates. This avoids collecting personal trip histories.

The most valuable comparison would follow unchanged boundaries and fares through a fleet increase. Check whether completed rides rise while capacity denials fall. Validate passenger requests against reconciled passenger demand, then test simulated rides and waits at the known fleet. Check moving speed against travel times. Hold out entire agencies again. More completed-ride observations alone cannot resolve the missing demand.

## Methods and traceability

- **Original cases.** [NCDOT FY2025](https://www.ncdot.gov/divisions/integrated-mobility/public-transit-services/on-demand-microtransit/Documents/ncdot-on-demand-microtransit-annual-report-2025.pdf), [Virginia DRPT](https://drpt.virginia.gov/wp-content/uploads/2023/05/drpt-rural-microtransit-case-study-and-report-final.pdf) and [Montgomery County](https://www.mwcog.org/assets/1/6/FY20_Montgomery_-_Flex_Microtransit.pdf). The four North Carolina figures allocate annual rides in proportion to scheduled hours. MetGo uses 2,166 monthly trips divided by 255/12 weekdays. Its party-size definition is less clear. Omitting it moves the pooled median to 1.58. Four annual conversions use the original weekday basis throughout to avoid baking the proposed weekend change into the weekday test. Using V3's current weekend factors instead leaves the pooled median unchanged.
- **Utah.** [UTA 2024 survey, Table 9](https://m.rideuta.com/-/media/Files/Current-Projects/Planning/UTA_2024_OD_Final_Report.pdf#page=19) labels four figures as average weekday riders. I used the zone entries, which sum to 1,890 versus a printed 1,889. The surrounding text also mentions weekend weighting. [Fall 2023 zone file](https://www.arcgis.com/home/item.html?id=ee304c3458a34e0a8fa9caaa499a2c82) is an approximate match for early 2024. [Frequency table](https://i4.rideuta.com/-/media/Files/Rider-Tools/System-Maps/FrequencyTable_Aug2023.pdf) gives 4 am to 12:15 am for Westside and Southern Salt Lake County and 7 am to 7 pm for Tooele. I used the [specific South Davis guide](https://www.rideuta.com/-/media/Files/Services/On-Demand/OnDemand_SOUTH_DAVIS_JUL22.pdf) for 6 am to 9 pm, resolving an apparent 9 am end in the general table. Southern Salt Lake County represents the later area. I did not pair the 2019 pilot volume with the newer boundary.
- **Los Angeles.** [Metro board report 2024-0153](https://datamade-metro-pdf-merger.s3.amazonaws.com/2024-0153.pdf#page=19), [2023 university-hosted geography](https://services2.arcgis.com/zzN1kKcv4jyJtkCg/ArcGIS/rest/services/Metro_Micro_Suitability_Index_Updated/FeatureServer/400) and [March 2024 Metro map](https://cdn.beta.metro.net/wp-content/uploads/2024/07/08170455/micro_system_map.pdf). I matched names and screened outlines visually. These are proxies for the operating boundaries. The board comparison identifies 2024 without exact dates for each zone. I used the [earlier operating windows](https://datamade-metro-pdf-merger.s3.amazonaws.com/operations-safety-and-customer-experience-638d5f00813d.pdf#page=41). The [later schedule](https://www.metro.net/riding/micro/) begins UCLA at 7:15 am instead of 9 am. Using the earlier start changes its modeled day fraction from 0.857 to 0.985 and the completed rate from 0.53 to 0.46. Either remains below 1. The other seven reach the cap.
- **Geography.** For the 12 additions I used V3 block selection, 2020 Census representative points and population shares, [2024 ACS five-year](https://www.census.gov/data/developers/data-sets/acs-5year.html) block-group residents and [2024 LODES8 workplace jobs](https://lehd.ces.census.gov/data/lodes/LODES8/), all jobs, C000. ACS B25044 household vehicle counts were allocated by 2020 housing-unit shares for all 19. Existing cases retain the source years in the [prior ledger](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/docs/research/microtransit-rates-data/sources.json). Neither these boundaries nor block allocation are exact. A job and a resident are units of market exposure, and their sum is not a count of unique potential riders.
- **Calculations.** V3 weights the requested hours against 6 am to 8 pm and caps the share at one. I added the shares of the two Maryland split windows before capping. Estimated rates use linear interpolation for quartiles. The operator-median models take medians in log space within operators and across training operators. The continuous alternatives regress log rates on one attribute at a time with equal total weight per operator, using logs for market size and density. Additional state holdouts and sample exclusions are in results.json generated by compare.mjs.
- **Simulation.** The study uses V3's serviceOf, servedBy and fleetFor with Anywhere trips, no hubs, six seats, the existing time and distance rules and the default 95% threshold. The study runner applies [Part A's adaptive day selection](https://github.com/caseywalrath/transit-analysis-tool/blob/b539f161a346721c071cb19c881598e96a829f14/v3/src/data/microtransit.ts) in memory to the Part B engine. It also checks the three-day baseline. At rate 2, 11 of 12 fleet results agreed. Tooele changed from 8 to 10. These are simulations of the study settings. Fixed vehicle and target figures may differ on other revisions. No household-level or passenger-level trip data were used.

### V3 files to review when implementing

| Responsibility | File and anchor |
|---|---|
| Defaults, day weights, annual totals | [engines/microtransit.ts](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/microtransit.ts) · USUAL_ZONE_DEMAND, tripsOn, zoneFigures, zonesTogether |
| Market and simulation | [data/microtransit.ts](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/data/microtransit.ts) · peopleIn, ridersIn, serviceOf, servedIn, simulatedDay |
| Dispatch rules | [engines/dispatch.ts](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/engines/dispatch.ts) · servedBy, fleetFor |
| Zone settings and overrides | [MicrotransitInputs.tsx, lines 128–137](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/ui/results/MicrotransitInputs.tsx#L128-L137) and [analyses/index.ts, lines 293–296](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/analyses/index.ts#L293-L296) |
| Tables, print and warnings | [MicrotransitAnswer.tsx](https://github.com/caseywalrath/transit-analysis-tool/blob/eba440defa55b119dace56d984bd657097c6088a/v3/src/ui/results/MicrotransitAnswer.tsx), microtransitRows.ts, zoneWords.ts, ui/warnings.ts |
| Shared consequences | project/assumptions.ts, project/microtransit.ts, data/commingling.ts, results.ts and test/zones.test.ts |
