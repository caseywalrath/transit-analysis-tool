# Paratransit and microtransit

> **Status:** Finished on December 26, 2026. All seven phases are built. Phases 1 and 2 are published, and phases 3 to 7 wait for the lead's test. This is a record of the plan and does not describe the app as it is. The current rules are in [Analyses](../analyses.md#ada-service-area) and in the methods for [Paratransit](../methods/paratransit.md), [Demand-response vehicles](../methods/demand-response-vehicles.md), [Microtransit](../methods/microtransit.md) and [Commingling](../methods/commingling.md). The [progress log](#progress-log) says where the app differs from the design below.

This plan adds four analyses to version 3: **ADA Service Area**, **Paratransit**, **Microtransit** and **Commingling**. Part 1 is the design. Part 2 has the phases and the task cards. The [mockup](https://claude.ai/artifact/3c2TGd9GTvf79v5H59biiR) shows the service timeline working on a made-up network, and the four result panels side by side. It is private to the lead.

- [What a planner can do afterward](#what-a-planner-can-do-afterward)
- [Decisions](#decisions)
- **Part 1, design:** [shared rules](#shared-rules) · [ADA Service Area](#ada-service-area) · [Paratransit](#paratransit) · [Demand-response vehicles](#demand-response-vehicles) · [Microtransit](#microtransit) · [Commingling](#commingling) · [Fit with the app](#fit-with-the-app) · [What the design passes changed](#what-the-design-passes-changed)
- **Part 2, implementation:** [roles](#roles-and-rules) · [Phase 1](#phase-1-ada-service-area) · [2](#phase-2-service-timeline) · [3](#phase-3-paratransit) · [4](#phase-4-vehicle-simulation) · [5](#phase-5-microtransit) · [6](#phase-6-commingling) · [7](#phase-7-close) · [risks](#risks-and-what-is-not-verified) · [progress log](#progress-log)

## What a planner can do afterward

1. Mark which transit routes carry an ADA complementary paratransit requirement, one at a time or many at once.
2. See the ADA service area for the existing network, the proposed network, or the change between them, with the people and jobs inside it.
3. Drag a timeline through a weekday, Saturday or Sunday and watch the area grow and shrink as transit routes go in and out of service.
4. Estimate paratransit trips, revenue hours, peak vehicles and cost when the fixed-route network or the service-area policy changes.
5. Test microtransit zones: expected trips, vehicles, revenue hours, cost and cost per trip for a chosen span and wait time.
6. Compare running paratransit and a microtransit zone separately with running them on the same vehicles.

## Decisions

### Decided by the lead

These come from the lead's message of December 25, 2026. They are also in [Decisions](../decisions.md#paratransit-and-microtransit).

| Subject | Decision |
|---|---|
| Modules | Paratransit and Microtransit are separate modules. Scenarios can mix them, such as commingling |
| Service timeline | The ADA service area has a draggable timeline for each service day. It shows the merged corridors of the transit routes in service at that time |
| Peak extent | A static polygon shows the maximum extent during peak service. It is the default basis for most calculations |
| Classification | The planner chooses which transit routes carry paratransit requirements |
| Implementation | Opus implements. Sonnet gets only smaller or more mechanical tasks that need little context |

### Decisions for the lead

Each has a recommendation, and the design below assumes it. The phase says when the answer is needed. D1 to D5 were approved as recommended with Phase 1, and D6 to D8 with Phase 3.

| # | Question | Recommendation | What it changes in use | Needed for |
|---|---|---|---|---|
| D1 | Where do the analyses go in the Analyze menu? | A fifth heading, **Demand Response** (the lead's name for it), with ADA Service Area, Paratransit, Microtransit and Commingling. Each entry appears when its phase is finished | The menu grows from 11 to 15 analyses | Phase 1 |
| D2 | What exactly is the peak extent? | Every corridor in service at any time in the weekday AM peak or PM peak, using the parts of the day in Settings | A transit route that runs only at night or on weekends is outside the peak extent. The app names it in a warning. **All service hours** can be chosen instead | Phase 1 |
| D3 | Which transit routes start as exempt? | Only commuter rail, because the rule names it and the timetable identifies it. A timetable does not identify commuter bus, so the app marks **Peak only** routes for review | All other routes count until someone marks them exempt. The area starts too large, not too small | Phase 1 |
| D4 | How large a gap between corridors is filled? | Up to 1 square mile. The rule requires small surrounded areas to be served, but gives no size | Changes the area in a grid network. The filled area is always shown as its own figure | Phase 1 |
| D5 | How long can a route go without a trip and still be in service? | 120 minutes | A peak-only route drops out at midday. A route with a trip every two hours stays in | Phase 2 |
| D6 | Is the build order right? | ADA Service Area, timeline, Paratransit, vehicle simulation, Microtransit, Commingling. The first proposal had Microtransit before Paratransit. Paratransit now comes first because it reuses the service area and does not need the simulation | Paratransit trips and cost arrive sooner | Phase 3 |
| D7 | What are the usual rates per revenue hour? | $115 for paratransit, the 2025 median of ADA services. $90 for microtransit, from the middle of the published studies | The cost shown before an agency types its own rate | Phases 3 and 5 |
| D8 | What are the three cases called? | **Low, Typical, High**, in order of trips. Ridership Forecast says Conservative, Typical and Optimistic. More paratransit trips cost more, so "Optimistic" would be ambiguous here | Wording only | Phase 3 |

# Part 1: Design

## Shared rules

All four analyses use the same terms, sources and order of calculation. A difference between them is a mistake unless this section names it.

### Terms

| Term on screen | Meaning |
|---|---|
| ADA paratransit: Required, Exempt | Whether a transit route carries the complementary paratransit requirement |
| Peak extent | The ADA service area during weekday peak service ([D2](#decisions-for-the-lead)) |
| Trips | Passenger trips as an agency reports them to the National Transit Database (NTD), including companions and attendants. All four analyses say trips, also for microtransit |
| Revenue hours | Vehicle revenue hours in a year |
| Trips/rev hr | Productivity: trips divided by revenue hours |
| Peak vehicles | Vehicles operated in maximum service, without spares |
| Cost | Annual operating cost: revenue hours times the rate. Vehicles, facilities and software are not included |
| Cost per trip | Annual operating cost divided by annual trips, before fares |
| Zone | A polygon or study area served by microtransit |

### Rules

1. **Cost always comes from revenue hours.** No analysis multiplies trips by an average cost per trip. An added trip can cost almost nothing or a whole vehicle, and an average hides which.
2. **Each service has its own rate.** Fixed route keeps the rate in Settings, Cost. Paratransit has one in Settings, Paratransit, because it is a fact about the agency. Microtransit has one in each result, because contracts differ by zone.
3. **Days per year** come from Settings, Cost, as in Operating Cost: 255, 52 and 58.
4. **Results that depend on trips have three cases.** Low, Typical and High follow the number of trips. ADA Service Area is a measurement, so it has no cases.
5. **No agency count, no paratransit estimate.** This is the rule of Ridership Forecast (L9, G6). Census data distribute paratransit trips on the map and weight a change of area. They do not produce the total.
6. **Every figure has a unit.** There is no propensity score. Where a microtransit zone is promising shows as expected weekday trips per square mile.
7. **People are counted as elsewhere in the app:** residents by block share of their census area, jobs by block ([rules](../analyses.md#people-and-jobs)).
8. **Results do not read each other.** Paratransit works out the service area itself with the same engine. A result therefore cannot go stale because another one was deleted.
9. **No client data and no rider records.** A planner types totals. The app has no place for the names, addresses or trip records of paratransit riders.

### Evidence behind the usual numbers

| Number | Usual | Source | How sure |
|---|---|---|---|
| Paratransit rate | $115 per revenue hour | NTD 2025, 141 services with at least 90% ADA trips. 80% are between $66 and $172 | Good for a national median. Any agency has its own |
| Paratransit productivity | 1.9 trips per revenue hour | The same data, 164 services. The middle half is 1.6 to 2.2 | As above |
| Revenue hours per peak vehicle | 1,921 a year | The same 164 services. The middle half is 1,538 to 2,190 | As above |
| Paratransit trips per resident | Reference only: the middle half is 0.15 to 0.40 a year | NTD 2025 trips and census population of 232 urban areas | Too wide for an estimate. This is why a count is required |
| Average paratransit trip | 7.5 miles | NTD 2025, 164 services. The middle half is 5.7 to 9.4 | Good |
| Microtransit trips | 1, 2 or 3 a weekday per 1,000 residents and jobs | A [study for Lexington](https://lextran.com/wp-content/uploads/2025/08/Lextran-Microtransit-Feasibility-Study-Exec-Summary-Final-Report1.02.pdf), Via's later figures for Utah, and two Utah zones in operation (about 1.3 and 3.9) | Weak. Observed zones differ by a factor of three |
| Microtransit weekend trips | Saturday 35% and Sunday 25% of a weekday | NTD 2025. Saturday medians are 28% for general-public services and 42% for ADA services. Sunday medians are 15% and 30% | Weak. Only used when a zone has weekend service |
| Microtransit rate | $90 per revenue hour | Published plans use $52 to $109 | Moderate. Contracts vary |

The research with all its sources is in the lead's [findings document](https://claude.ai/artifact/V7HJDYVKSra2XuTeB7pFi2), which is private. The parts that the methods depend on are in the method pages.

## ADA Service Area

### Question

Where does the fixed-route network require complementary paratransit, who is inside, and how does that change during the day and between networks?

### The federal rule and how the app follows it

The rule is [49 CFR 37.131](https://ecfr.io/Title-49/Section-37.131), with the exemptions in [37.121(c)](https://www.law.cornell.edu/cfr/text/49/37.121).

| Rule | In the app |
|---|---|
| Bus: ¾ mile on each side of each fixed route, and a ¾-mile radius at its ends | A corridor around the whole path of each pattern, not circles around stops |
| Rail: ¾ mile around each station | Circles around the stations of the patterns in service |
| Small areas that are surrounded by corridors in the core service area are served too | Gaps up to 1 square mile are filled ([D4](#decisions-for-the-lead)). Their size is a separate figure |
| Outside the core, the agency may widen a corridor up to 1½ miles | **Distance** can be raised for the whole result. Two results show the cost of a wider policy |
| No service is required where the agency has no legal authority | **Within** limits the area to a study area, such as a jurisdiction. It starts empty, because an active study area is often smaller than the network |
| Commuter bus, commuter rail and intercity rail are exempt | The classification of each transit route ([D3](#decisions-for-the-lead)) |
| Service runs on the same days and hours as fixed route | The timeline. FTA says that a corridor needs no paratransit while its route is not running ([FTA](https://www.transit.dot.gov/faq/civil-rights-ada/how-are-operating-hours-complementary-paratransit-service-determined)) |

The app measures the area. It does not decide whether an agency complies. The Method says so.

### Classification

- **ADA paratransit** is a property of a transit route, with two values: **Required** and **Exempt**. It is not an input of one result, because Paratransit and Commingling need the same answer.
- It can be changed in three places: in the details of one or several transit routes, in a column of the transit route tables (drawn and timetable), and with a checkbox beside each route in the ADA Service Area result.
- Only a value that differs from the usual one for the mode is saved. A drawn route has an optional field. A timetable keeps a record by route, as it does for networks and standards.
- A copy of a timetable route keeps the classification of the original.
- **Peak only** appears beside a route whose weekday trips all fall in the AM and PM peaks. It is a fact that helps to find commuter buses. The app does not change the classification by itself.

### In service

- A pattern is in service from the departure of a trip at its first stop to the arrival at its last stop. Two trips belong to one stretch of service when the time between the end of one and the start of the next is no longer than **Break in service** ([D5](#decisions-for-the-lead)).
- Each pattern has its own corridor and its own hours. A branch or short turn that runs only part of the day therefore only counts at those times.
- Times are rounded outward to 15 minutes, the step of schedules in the app. The service day runs from 3 a.m. to 3 a.m.
- A drawn transit route without a schedule is in the peak extent and in service at every time. A warning names it.

### Peak extent

The peak extent joins the corridors of every pattern with ADA paratransit required that is in service at any time in the weekday AM peak or PM peak. The two peaks are the parts of the day, from Settings, that contain 7:30 a.m. and 4:30 p.m. This follows the way the app already finds midday, as the part that contains noon.

This is a union across both peaks, not the single widest moment. A planner needs the area that peak service requires, and a route that runs only in the afternoon peak is part of it.

| Calculation | Area it uses |
|---|---|
| Residents, jobs and square miles of ADA Service Area, Compare, Only this route | Peak extent |
| Second column of the panel, and the table By time | The area in service at that time |
| Paratransit: weights, trips, productivity, map | Peak extent |
| Commingling: which ADA trips are inside the zone | Peak extent |
| Microtransit | None. A zone has its own boundary |

**All service hours** replaces the peak extent with the union of all three service days, in every row above that says peak extent. Transit routes in service only outside the peak extent are named in a warning, because the timeline can then show an area beyond the outline.

### Service timeline

The timeline floats at the bottom of the map while an ADA Service Area result is selected. The mockup shows it at full size.

| Part | Design |
|---|---|
| Day | Weekday, Saturday, Sunday as a segmented control |
| Time | The chosen time in large figures, with square miles and transit routes in service |
| Track | 3 a.m. to 3 a.m. The height of the band is the area at that time. In Compare, the band is stacked in the colors of what is gained, kept and lost. A dashed line marks the peak extent, and the two peaks are shaded |
| Handle | Drags in steps of 15 minutes. The map and the figures follow while dragging. Left and Right move one step, Page Up and Page Down one hour, Home and End to the first and last service |
| Start | Weekday, 7:30 a.m. |

On the map, the peak extent is a light tint with a strong outline, and stays still on all three days. While the chosen day is not ready, the peak extent looks as it does without a timeline. The area in service is a stronger fill inside it. In the legend, choosing one of the two shows it alone, as with any other class.

In **Compare**, the same colors mark what is gained, kept and lost: for the peak extent in the answer, and for the chosen time on the timeline.

A locked result keeps its figures when the network changes. The areas during the day would then no longer match it, so the timeline does not show until the result is unlocked. A locked result whose network is unchanged has its timeline.

The position on the timeline is part of the view. It is not saved, it is not an undo step, and it does not change any calculation. The timeline stays in Present, so it can be used in a meeting. Print shows the map as it is, and says the day and time.

### Figures

| Part of the panel | Content |
|---|---|
| Subject | Transit routes, Network, Distance |
| Answer | Square miles, Residents, With a disability, 65 and over, Jobs. Columns: Peak extent, the chosen time, and the share. In Compare: Existing, Proposed, Change |
| Change in area | Compare only: square miles and residents gained, lost and kept |
| Transit routes | One row for each: ADA paratransit, Peak only, and the square miles and residents that only this route brings in |
| Analysis settings | Basis (Weekday peak or All service hours), Fill gaps up to, Within, Break in service |

"Only this route" answers a frequent question in service planning: what a route's elimination would do to the paratransit requirement.

**Exports.** The table has two parts: transit routes, and every step of the timeline with its area, residents and routes. Shape exports have the peak extent, the filled gaps, and the area for each step of the chosen day with its start and end time.

### Where it stops being valid

- It is a planning measurement, not a legal finding. An agency's plan may define its core area, stations and boundaries differently.
- Corridors are straight-line distances over water, highways and parks, as the rule describes them.
- A timetable shows scheduled service. Trips that a timetable leaves out, such as school extras, have no corridor.
- "With a disability" comes from the census. It is not the number of people eligible for ADA paratransit.

## Paratransit

### Question

How many trips, revenue hours and vehicles would ADA paratransit need, and at what cost, if the network or the service-area policy changed?

### What the agency supplies

These are facts about the agency, so they are in a **Paratransit** section of Settings and hold for the whole project.

| Field | Without it |
|---|---|
| Trips per year, and the year | No estimate. The panel shows the service area, the national range per resident, and a warning with a link to the field |
| Trips/rev hr | 1.9, the national median. The panel says so |
| Rate | $115 per revenue hour |
| Peak vehicles | Worked out from revenue hours at 1,921 hours per vehicle. The panel says so |
| Distance in use | 0.75 miles. This is the policy under which the trips were counted |

The counted trips belong to the existing network at the distance in use. A project with one network uses it for both sides. That is the **base**. The **scenario** is the network and distance chosen in the result. If they are the same, the panel shows one column.

### Method

Areas use the basis of the result, which is the peak extent unless changed.

1. **Home weight** `H` is the number of residents in the area with an ambulatory difficulty. It is the tract's share (census table B18105) applied to residents by block. **Destination weight** `D` is the number of jobs in the area.
2. **Gained** share `g = H(scenario outside base) / H(base)`.
   **Lost** shares `h = H(base outside scenario) / H(base)` and `d = D(base outside scenario) / D(base)`.
3. A trip needs both ends inside the area. The share of trips lost is `lost = 1 − (1 − h)(1 − d)`. With **Keep current riders** on, `lost = 0`.
4. `trips = base trips × growth × (1 − lost + response × g)`
5. `trips/rev hr = base trips/rev hr × (scenario square miles / base square miles) ^ elasticity`. With Keep current riders on, the scenario area is joined with the base area.
6. `revenue hours = trips / (trips/rev hr)`, `cost = revenue hours × rate`, `peak vehicles = base peak vehicles × scenario hours / base hours`, rounded up.
7. `growth = (1 + growth per year) ^ (year − base year)`. It starts at 0%.

| Assumption | Low | Typical | High | Reason |
|---|---|---|---|---|
| Response to new area | 0.1 | 0.5 | 1.0 | A [forecast for Buffalo](https://nfta.com/sites/default/files/2025-05/paratransit-study-final-report-section-two.pdf) is slightly above 1.0: 14% more residents, 16% more trips. A [pilot in Rhode Island](https://ripta.com/sites/default/files/2026-02/RIde%20Anywhere%20FINAL%20Pilot%20Evaluation%20Report.pdf) carried about one-eighth of the trips forecast, in its first full year and with little marketing. The typical value is a judgment between the two |
| Productivity by area | −0.1 | −0.2 | −0.3 | The Buffalo study implies −0.23 from its trips per hour, and −0.13 to −0.19 from its trips and hours, which do not quite agree. It is one study |

**Check against a published study.** The Buffalo study forecast 22% more revenue hours for corridors that reach 1½ miles on each side, and 45% more for 3 miles on each side. This method, with response 1.0 and elasticity −0.2, gives 22% and 42%. The study is a forecast too, so this shows agreement between methods, not accuracy.

### Figures

| Part of the panel | Content |
|---|---|
| Subject | Transit routes, Network, Distance |
| Answer | Existing, Low, Typical, High: trips, revenue hours, cost, trips/rev hr, peak vehicles, cost per trip |
| Service area | Square miles and residents of base and scenario |
| Trips per resident | The agency's own figure beside the national middle half |
| Analysis settings | Basis, Fill gaps up to, Within, Growth per year, Year, Keep current riders |
| Map | Paratransit trips per square mile in a year, by hexagon, from home weight. For the typical case |

### Where it stops being valid

- It does not know where riders really travel. A large dialysis clinic or medical center in the new area can matter more than all of its residents. In Buffalo, eight work and day programs made 41% of the trips in a sample week of 2023. The Method says this first.
- It leaves out fare changes, stricter eligibility, and limits on driver supply.
- It holds for changes of a service area, not for a new agency without paratransit.

## Demand-response vehicles

This is an engine for Microtransit and Commingling, not an analysis. It finds the smallest number of vehicles that serves a set of trips at the chosen wait.

**Trips.** Each trip has a time, an origin, a destination, a boarding time and a flag for booked in advance. Origins and destinations are drawn from the blocks of the zone. The weight of a block is its demand in Market Analysis: residents adjusted for vehicles, plus two for each job (G5). An optional hub takes 15% of trip ends. Request times follow a fixed profile, from 6 a.m. to 9 p.m. by hour: 3, 5, 7, 6, 5, 5, 6, 6, 6, 8, 9, 8, 6, 4, 3. It is a judgment, shaped like a usual weekday. An hour outside it counts as 3. The random numbers have fixed seeds, so the same question always gives the same answer.

**Dispatch.** Trips are taken in order of request. Each goes to the vehicle, and the place in its list of stops, that adds the least time. A place is allowed only if every rider on that vehicle keeps to the limits.

| Limit | Value |
|---|---|
| Average wait | The input, 15 min to start |
| Longest wait | 1⅔ times the average wait, at least 25 min |
| Longest ride | 1.5 times the direct ride plus 5 min |
| Trips served | At least 95% |
| Seats | 6 |
| Speed and detour | 22 mph, and 1.3 times the straight line, as `DETOUR` elsewhere in the app |
| Boarding | 1 min. For ADA trips, 4 min |

**Fleet.** The engine tries 1, 2, 3 vehicles and so on until the limits hold on average over three sets of trips. That is the number of **vehicles in service**, and revenue hours and cost follow from it. **Vehicles needed** are that number times **Vehicle allowance**, rounded up. The allowance stands for what is not in revenue service, such as driver breaks, charging and pull-outs.

**What is known about its accuracy.** A prototype was compared with 99 zone designs in two published Utah studies by Via, without any tuning. It needed 71% (54 designs of 2021) and 75% (45 designs of 2030) of Via's vehicles in the median, and was within one vehicle in about half of them. The allowance therefore starts at 1.33, which is 1 divided by 0.75. Those studies are a vendor's model, not observed service. Phase 4 repeated the comparison with [14 zones in operation](../methods/demand-response-vehicles.md#check-against-zones-in-operation). There the simulation finds as many vehicles as were in service on average, with a median of 1.00. This is why the allowance is in the fleet and not in the revenue hours.

**It is not used for a whole paratransit system.** The prototype needed 39% more vehicles for Buffalo's first expansion, where the study has 22%. It spreads trips evenly over the added area, and real trips are sparse there. Paratransit uses the elasticity above instead.

## Microtransit

### Question

How many people would use a zone, how many vehicles does it need for a given span and wait, and what does it cost?

### Zones and service design

- A zone is any polygon or study area. No new kind of drawing is needed. Several zones in one result share one service design and are compared in the table.
- The service design is an input: hours for each service day, average wait, hub, rate, and minimum vehicles. Two designs for the same zone are two results.
- It starts with weekdays from 6 a.m. to 8 p.m., no weekend service, and a wait of 15 minutes.

### Method

1. **Weekday trips** = (residents + jobs in the zone) / 1,000 × 1, 2 or 3. The rate is an assumption with three columns. An agency with a zone in operation types its own rate. Several zones that overlap each count in full, because each runs its own vehicles. Residents and jobs in the total count shared land once, as elsewhere in the app.
2. The rate is for service from 6 a.m. to 8 p.m. or longer. For a shorter day, it is multiplied by the part of the profile inside the hours, divided by the part from 6 a.m. to 8 p.m.
3. Saturday and Sunday trips are shares of the weekday, when the zone runs on those days.
4. **Vehicles in service** for each case come from the engine, for each service day. The number stays the same all day. This is a simplification, because an agency can run fewer vehicles at quiet times. The panel shows the weekday number. It is at least the minimum, which starts at 1. **Vehicles needed** are those of the busiest service day with the allowance, so there are at least 2. With one vehicle, service would stop when its driver is on a break.
5. `revenue hours = vehicles in service × hours × days per year`, for each service day. `cost = revenue hours × rate`.

### Figures

| Part of the panel | Content |
|---|---|
| Subject | Zones, hours for each service day, Average wait |
| Answer | Low, Typical, High: weekday trips, vehicles in service, vehicles needed, trips/rev hr, revenue hours, cost, cost per trip |
| Wait by fleet size | The typical case with one step fewer vehicles, the fleet found, and two steps more: average wait, trips served and cost. It shows what another vehicle buys |
| Reference | Trips/rev hr of zones in operation: most are 1.5 to 4 |
| Analysis settings | Hub, Rate, Minimum vehicles, Year |
| Map | Expected weekday trips per square mile, by hexagon, for the typical case |
| Table | One row for each zone: size, residents, jobs, and every figure for the three cases |

### Where it stops being valid

- The trip rate is the weakest number. Observed zones differ by a factor of three, and the app does not know why. Low and High are both plausible.
- It does not estimate how many riders come from fixed routes, or what a removed route would save. Operating Cost has the second.
- Travel is a straight line times a detour factor. A river with one bridge, or a freeway through the zone, makes it too optimistic.
- Large zones do worse. In [Pennsylvania](https://www.pa.gov/content/dam/copapwp-pagov/en/penndot/documents/programs-and-doing-business/transit/informationandreports/studies/microtransit-study/penndot-bpt-microtransit-in-pennsylvania-study.pdf), zones under 15 square miles tended to carry more passengers per hour. A warning appears above 15 square miles. The Utah designs that the engine was compared with have 2 to 82 square miles.

## Commingling

### Question

If ADA trips inside a zone rode on the zone's vehicles, would the agency spend less?

### Method

1. **ADA trips inside the zone** on a weekday are those with both ends in it. The planner types the number if the agency knows it. Otherwise the app estimates it from the paratransit base:
   - trips start in proportion to home weight;
   - their destinations are chosen in proportion to jobs, falling off with distance so that the average trip matches the agency's (7.5 miles to start);
   - a weekday has the annual trips divided by 294, which is 255 weekdays, 52 Saturdays at 42% and 58 Sundays at 30% of a weekday, the national medians of ADA services;
   - trips outside the zone's hours stay on paratransit.
2. **Separate:** the microtransit fleet from the engine, plus the ADA trips at the agency's trips/rev hr.
3. **Commingled:** the engine again, with both kinds of trips. ADA trips are booked the day before, are picked up within a 30-minute window, take 4 minutes to board, may ride 1.5 times the direct time plus 15 minutes, and are never refused: a fleet that cannot serve one is too small. These limits are planning values. An agency's own policy may differ.
4. **Paratransit hours saved** are a share of the hours that those trips take today. Removing a few trips from a vehicle's day does not shorten the day by the same amount. No published value was found. The three columns are 50%, 75% and 100%, and the panel names them.
5. **Break-even** is the share of hours that has to be saved for the total cost to stay the same: `added zone cost / (ADA hours in the zone × paratransit rate)`. A planner can judge this number with the agency even when the share is unknown.

### Figures

Separate and Commingled, side by side: zone vehicles, zone cost, paratransit hours, paratransit cost, total cost. Then the change in cost at each share, the break-even, and the average wait and longest ride for ADA trips. It has no map. The commingled column shows the 75% share.

### Where it stops being valid

- Eligible riders keep all their ADA rights on a commingled vehicle: next-day booking, no capacity constraints, fares up to twice the fixed-route fare, and separate records of ADA trips. The Method lists these. The analysis assumes that every zone vehicle is accessible.
- Published results are few and mixed. Lincoln went from 1.5 to 2.0 ADA trips per revenue hour ([TCRP Synthesis 183](https://nap.nationalacademies.org/resource/29206/9780309994750_508.pdf)). A costed example from the research broke even at best. The app must be able to answer "no saving".

## Fit with the app

| Subject | How it fits |
|---|---|
| Starting | All four run at once from the selection or the whole network, as the lead decided for other analyses. Microtransit and Commingling need a zone: without a selected polygon or a study area, a setup panel asks for one |
| Panel order | Name, subject, answer, breakdown, Analysis settings, Appearance, Method and sources |
| Compare | ADA Service Area and Paratransit use Existing, Proposed and Compare as other network analyses do. Zones belong to no network |
| Colors | Two new ramps with full dark versions, one hue for each module: magenta for ADA Service Area and Paratransit, gold for Microtransit |
| One filled map at a time | ADA Service Area, Paratransit and Microtransit count as filled |
| Future years | Year works as elsewhere for residents and jobs. Paratransit has its own growth, because its trips do not follow population |
| Settings | One new section, Paratransit. Three new groups of assumptions: Paratransit demand, Microtransit demand, Demand-response vehicles |
| Saved projects | Each phase that adds a kind of result raises the format by one: 12, 13, 14 and 15. An older build then says **Made by a newer version** instead of failing on an unknown result |
| Timeline shapes | Kept in memory, never saved. Without this, the steps of three days could add over 10 MB to a project file |
| Speed | See below |
| Area Profile | Gains one figure, **Difficulty walking**, because Paratransit needs it from the census |
| Costing tool link | Not affected. The classification is not sent |
| Ridership Forecast | Not affected. Trips of these analyses are not added to fixed-route ridership |

**Speed of the timeline.** The merged area at each time is worked out ahead in the background, so that dragging only changes what is drawn. A trial with this app's own geometry code and made-up networks gave:

| Network | Different areas in a weekday | Each from the start | By halving |
|---|---|---|---|
| 30 transit routes | About 31 | 0.8 s | 0.8 s |
| 100 transit routes | About 45 | 6.0 s | 2.4 s |
| 200 transit routes | 45 | 19.7 s | 3.7 s |

Halving joins the routes that run all through a stretch of the day once, then splits the stretch in two and repeats. Its areas were identical to those joined from the start. Real networks have more patterns for each route, so Phase 2 measured again.

| Measured in Phase 2 | Result |
|---|---|
| A made-up network of 200 transit routes | 47 areas, joined in 1.0 s |
| Denver's RTD, 131 transit routes with 472 corridors | 95 areas in a weekday, joined in 8.3 s |
| The same in the browser, with residents and jobs | The weekday was ready about 10 s after the answer |
| The same in Compare, where the networks differ in two transit routes | About 30 s for a weekday, with reading the timetable |
| Dragging through the RTD weekday, without a graphics card | No frame over 70 ms, and no work on the page over 60 ms |

## What the design passes changed

| Pass | Finding | Change |
|---|---|---|
| 1, each module | The first idea stored the timeline in the result | It is kept in memory, because of file size |
| 1 | A zone as a new object with its own schedule and network | A polygon with inputs in the result. The same study areas, comparison and exports then work |
| 1 | The simulation for all of paratransit | It overstates a larger area. An elasticity does better against the published study |
| 1 | Vehicles listed by wait time | In a zone of 10 square miles with 80 trips, a trial needed two vehicles for every wait from 10 to 30 minutes. The panel now lists the wait for each fleet size |
| 2, between modules | Microtransit said riders, Paratransit said trips | Trips everywhere, because the two are added in Commingling |
| 2 | Low, Typical and High meant cost in one module and trips in another | They always follow trips |
| 2 | Paratransit and ADA Service Area each had a classification | One property of the transit route |
| 2 | Commingling read the other two results | It works everything out itself, so nothing goes stale |
| 2 | Microtransit was built before Paratransit | Reversed ([D6](#decisions-for-the-lead)) |
| 3, with the app | The TCRP 119 formula as a second estimate | Left out. It needs four more inputs, and it overstates today's trips: observed trips are about 60% of its result in the median |
| 3 | A play button on the timeline | Left out. Nothing in the app moves by itself |
| 3 | A propensity score for zones | Trips per square mile, because the app shows no score without a unit |

**Left out for now:** fare changes, eligibility changes, fixed-route riders who move to microtransit, vehicles that vary by hour, street-network travel times in the simulation, major trip generators as a layer, taxis and ride-hailing as a supplement, and capital cost. Each can be added later without changing this design.

# Part 2: Implementation

## Roles and rules

The lead chose who implements this plan, which differs from the usual roles in `AGENTS.md`.

| Tag | Model | Gets |
|---|---|---|
| **[Opus]** | Opus, the session that runs the phase | Everything that touches `src/project/`, `src/worker/`, `src/map/`, the simulation, screens and interaction, and every review gate. It works from the card and the design, not from the card alone |
| **[Sonnet]** | Sonnet, started for one card | Small, closed tasks: a pure function with given values, a table, a color ramp, a field that copies an existing one, documents |

- Every Sonnet prompt starts with the rules block from `AGENTS.md`, then the card word for word.
- A Sonnet card that needs a decision goes back to Opus. It is not extended in the prompt.
- Each phase ends with a review gate (`AGENTS.md`, "Running a phase"), one commit with `Verified:` lines, and an entry in the [progress log](#progress-log). The lead decides on pull requests and merges.
- New files are named here from inside `src/` or `test/` and marked **new**.
- Checks for every phase, from `v3/`: `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:e2e --trace off`. Look at each new screen in light and dark, and at 1100 and 1440 pixels.

Every place that lists the kinds of analysis has to know a new one. Search for `'ridership'` in `src/`: `analyses/index.ts`, `analyses/looks.ts`, `feeds.ts`, `legend.ts`, `resultNames.ts`, `results.ts`, `project/types.ts`, `project/assumptions.ts`, `project/items.ts`, `project/arrange.ts`, `project/check.ts`, `project/shapesOut.ts`, `project/costing.ts`, `ui/actions.ts` (icon and what fits a selection), `ui/about.ts`, `ui/costWords.ts`, `ui/warnings.ts`, `ui/SourcesDialog.tsx`, `ui/list/Mark.tsx`, `ui/print/said.ts`, `ui/results/ResultDetails.tsx` and `ui/results/resultTable.ts`. The type checker finds most of them, not all.

## Phase 1: ADA Service Area

**Afterward:** classification of transit routes, and the service area at peak extent with its figures, Compare, table and exports. No timeline yet.

**Before card 1.1,** Opus reads FTA Circular 4710.1: Sections 8.4.1 to 8.4.4 on service area, hours, rail and jurisdiction (pages 8-6 to 8-10), and 6.8.1 on commuter bus (page 6-14). FTA's site refused the file while this plan was written. If it still does, the lead is asked for a copy. Where the Circular differs from this design, the design is corrected and the lead is told.

### 1.1 [Opus] Classification of transit routes

- **Goal:** Save which transit routes carry the requirement.
- **Read first:** `src/project/types.ts` (`TransitRoute`, `FeedSource`), `src/project/routes.ts` (`setMembership`), `src/project/standards.ts` (`setStandard`), `src/project/open.ts`, `src/project/check.ts`, and [Changing the saved shape](../architecture.md#changing-the-saved-shape).
- **Contract:**

```ts
// project/types.ts
export type AdaStatus = 'required' | 'exempt'
// TransitRoute:  ada?: AdaStatus                   only when it differs from the mode's
// FeedSource:    ada?: Record<string, AdaStatus>   by the feed's route id, the same way

// project/ada.ts (new)
export const usualAda = (mode: Mode): AdaStatus   // commuterRail is exempt, all others required
export function adaOf(project: Project, key: RouteKey, mode: Mode): AdaStatus
export function setAda(draft: Project, key: RouteKey, mode: Mode, status: AdaStatus): void
```

- **Edge cases:** (1) Setting the usual value removes the saved one, and an empty record goes too. (2) A mode that changes later keeps a saved value. (3) A copied timetable route takes the value of the original. (4) An unknown key changes nothing.
- **Format:** raise it to 12 with `fromVersion11`, which adds nothing, and save a version 11 sample made with invented data. The new kind of result is the reason ([Fit with the app](#fit-with-the-app)).
- **Done when:** a new test covers the four cases, undo and a round trip through a project file, and every older sample opens.

### 1.2 [Sonnet] Field and table column

- **Goal:** Let the planner change ADA paratransit in the details and tables of transit routes.
- **Read first:** `src/ui/details/networks.ts`; `src/ui/TableArea.tsx` (search `id: 'network'`); `src/ui/table/feedTable.ts` (search `id: 'network'`); `src/ui/details/TransitRouteDetails.tsx` and `src/ui/details/FeedDetails.tsx` (search `NETWORK_OPTIONS`); the new `project/ada.ts`.
- **Files you may change:** the four `.ts` and `.tsx` files above except `networks.ts`; a new file `ui/details/ada.ts`; `test/tableModel.test.ts` only to add tests.
- **Contract:** `ui/details/ada.ts` exports `ADA_OPTIONS` with `{ value: 'required', label: 'Required' }` and `{ value: 'exempt', label: 'Exempt' }`. The column has `id: 'ada'`, `label: 'ADA paratransit'`, `width: 140`, and a choice editor. The field in the details is a `SelectField` with the label `ADA paratransit`. Undo name: `Set ADA paratransit`.
- **Edge cases:** (1) Several routes with different values show Mixed, as Network does. (2) A route replaced by a copy cannot be edited, as Network does. (3) Pasting text that is neither option changes nothing.
- **Placement:** directly after Network, in each of the four places.
- **Done when:** `pnpm typecheck` and `node --experimental-strip-types --test test/tableModel.test.ts test/copy.test.ts` pass.
- **Stop and report if:** Network is not built the way this card says in one of the four places.

### 1.3 [Sonnet] Two color ramps

- **Goal:** Add the palettes `magenta` and `gold`.
- **Read first:** `src/engines/palettes.ts` (search `burgundy`, twice), `test/darkRamps.test.ts`, `test/palettes.test.ts`, `test/contrast.test.ts`.
- **Files you may change:** `src/engines/palettes.ts`. In `test/palettes.test.ts`, only the test "the new palettes come first": the list of four ids gets `magenta` and `gold` at its end, `slice(3, 7)` becomes `slice(3, 9)`, and `+ 7` becomes `+ 9`.
- **Contract:**

| Palette | Light, from the least | Dark, from the least |
|---|---|---|
| `magenta`, "Magenta" | `#fde7f6 #efb1dc #d672b9 #b0308f #63104f` | `#7f2f70 #a03d8c #c65db1 #ec8fd6 #ffc6ef` |
| `gold`, "Gold" | `#fbf0cf #ecd182 #cfa53a #8a6500 #4d3700` | `#61480e #846419 #a98527 #d6b04a #f6dc90` |

- **Edge cases:** none. Both ramps have five colors in each of the two lists.
- **Placement:** directly after `burgundy`, in both lists.
- **Done when:** the three test files pass. These colors were tried while the plan was written, and passed.
- **Stop and report if:** a test refuses a color. Report the test, the color and the measured value. Do not choose another color.

### 1.4 [Opus] Corridors and hours of service

- **Goal:** Pure geometry and time logic for the service area.
- **Read first:** `src/engines/near.ts` (`aroundPath`), `src/engines/clip.ts` (`joinAreas`, `without`), `src/engines/circles.ts`, `src/engines/areas.ts`, `src/engines/schedule.ts`, `src/engines/gtfs/copy.ts` (`waysIn`), `src/engines/gtfs/figures.ts` (`wayPath`).
- **Contract:** `engines/serviceArea.ts` (new)

```ts
export interface Run { from: number; to: number }            // minutes, multiples of 15, 180 to 1620
export interface Corridor { route: string; parts: Parts; runs: Record<DayType, readonly Run[]> | null }  // null: no schedule
export function runsOf(trips: readonly { start: number; end: number }[], breakMin: number): Run[]
export function corridorOf(kind: 'bus' | 'rail', path: readonly LngLat[], stations: readonly LngLat[], miles: number): Parts
export const runsIn = (corridor: Corridor, day: DayType, hours: readonly Run[]): boolean  // true without a schedule
export function fillGaps(parts: Parts, upToSqMi: number): { parts: Parts; gaps: Parts }
export function isPeakOnly(runs: Corridor['runs'], peaks: readonly Run[]): boolean
```

- **Edge cases:** (1) Trips after midnight stay on the service day they started on. (2) A trip that ends before it starts is left out. (3) A path of one point is a circle. (4) A loop's own hole is a gap like any other. (5) Rail without stations, or a bus mode drawn without a path, has no corridor and is reported. (6) Patterns with the same path are one corridor, with their hours joined.
- **Done when:** these values hold in `serviceArea.test.ts` (new), within 0.5%:

| Case | Expected |
|---|---|
| A straight 10-mile bus route at ¾ mile | 16.767 sq mi (10 × 1.5 + π × 0.75²) |
| The same at 1½ miles | 37.069 sq mi |
| Two such routes that cross in the middle | 31.284 sq mi |
| Rail with one station | 1.767 sq mi |
| Two pairs of 10-mile routes, each pair 2 miles apart, crossing | One gap of 0.250 sq mi. Filled at 1.0, open at 0.2 |
| Trips 6:00–6:40, 7:00–7:40, 16:05–16:45, break of 120 min | 6:00–7:45 and 16:00–16:45 |
| The same with a break of 600 min | 6:00–16:45 |

### 1.5 [Opus] The analysis and its answer

- **Goal:** `adaArea` as a kind of result, in the worker, for one network or two.
- **Read first:** [Adding an analysis](../architecture.md#adding-an-analysis), `coverage` in `src/analyses/index.ts` and `src/data/answers.ts` (`changedIn`, `aloneIn`), `src/data/transit.ts` (`openParts`), `src/engines/changedAreas.ts`, `src/data/living.ts`.
- **Contract:**

```ts
interface AdaInputs extends RoutesChosen { miles?: number; basis?: 'all'; gapSqMi?: number; breakMin?: number; areaId?: Id; future?: FutureYear | null }
interface AdaArea extends Compared<AdaArea> {
  parts: Parts; gaps: Parts; sqMi: number; gapsSqMi: number
  counts: Counts; groups: { id: 'disability' | 'over64'; value: number | null }[]
  routes: Record<RouteKey, { ada: AdaStatus; sqMi: number; alone: { sqMi: number; residents: number | null } | null; runs: Corridor['runs']; peakOnly: boolean }>
  outside: RouteKey[]  // in service only when the area does not count it
  bare: RouteKey[]     // no path or no station, so no corridor
  changed?: ({ parts: Parts; sqMi: number } & Counts)[]   // gained, kept, lost
}
```

  The usual values are 0.75, weekday peak, 1 and 120. They are constants beside the engine and are saved only when changed. Exempt routes are in `routes`, with `alone: null`, so that they can be switched back on. `alone` is worked out with the gaps filled, as the area is. Joining all routes but one, for each route, is slow. Instead, `overlay` in `engines/serviceArea.ts` joins the routes two at a time and keeps what more than one covers. What is covered once belongs to one route. `lostWithout` then fills the gaps again near that route only. The peaks come from one function, `peaksOf(study)`, beside `middayOf`.
- **Edge cases:** (1) All routes exempt: an empty area with zeros, not an error. (2) A timetable without a Saturday. (3) A part of the day that spans both 7:30 a.m. and 4:30 p.m. gives one peak. (4) `areaId` was deleted: `brokenLinks` clears it, and the result covers the whole network again. (5) The same route in a timetable and as its copy counts once in each network.
- **Done when:** tests on the made-up Denver project check that the area equals the engine's, that Compare's gained, kept and lost add up to each network, that exempting a route takes away exactly its `alone` area, and that 1½ miles contains ¾ mile. With a public timetable of over 100 routes, the first answer takes under 5 seconds. Record the time. **Measured:** 8 seconds the first time and 5 after a change, for 131 routes (Denver's RTD) without the census download. The goal was not reached for the first answer.

### 1.6 [Opus] Panel, map and words

- **Goal:** The panel, legend and map from the mockup, without the timeline.
- **Read first:** [Design](../design.md), the mockup, `CoverageSubject`, `CoverageInputs` and `CoverageAnswer`.
- **Contract:** the panel as in [Figures](#figures), with the second column added in Phase 2. The menu heading follows D1. Changing a checkbox changes the classification of the transit route, with undo, and says so by its label, **ADA paratransit**. The list of routes shows required routes first and has no limit on its length, but draws only what is in view.
- **Warnings:** no schedule; in service only outside the peak extent; rail without stations; an area larger than the app can count.
- **Done when:** a browser test runs the analysis from the menu, exempts a route, undoes it, switches to Compare and reads the changed figures. Screens were looked at in light and dark.

### 1.7 [Sonnet] Table and shape export

- **Goal:** The routes table and the exported shapes of an ADA Service Area result.
- **Read first:** `coverageTable` and the switch in `src/ui/results/resultTable.ts`; `src/project/shapesOut.ts` (search `case 'coverage'`); `src/ui/results/ComparedTable.tsx`; the finished types of 1.5.
- **Files you may change:** `src/ui/results/resultTable.ts`, `src/project/shapesOut.ts`, `test/results.test.ts` to add tests.
- **Contract:** columns Number, Name, ADA paratransit, Peak only, Weekday first, Weekday last, Saturday first, Saturday last, Sunday first, Sunday last, Area (sq mi), Only this route (sq mi), Only this route (residents). Shapes: one feature with `part: 'peak extent'` or `'all service hours'`, and one with `part: 'filled gaps'` when there are any, each with `sqMi`.
- **Edge cases:** (1) No service on a day is an empty cell. (2) Compare has the table of the proposed network, then that of the existing one. (3) A name with a comma is quoted by `toCSV` already.
- **Done when:** the new tests and `pnpm typecheck` pass.
- **Stop and report if:** a type differs from this card.

### 1.8 [Opus] Review gate A

Run the gate. Then add the section to [Analyses](../analyses.md), a line in the [guide](../guide.md), the fixed numbers to [Adjusting](../adjusting.md), and the change log.

**For the lead to try:** a network whose adopted ADA map is known. Compare the outline and the square miles. Mark the commuter routes exempt. Look at the filled gaps.

## Phase 2: Service timeline

**Afterward:** the timeline from the mockup, for one network and in Compare. The Demand heading and Transit Demand have new names.

### 2.0 [Sonnet] New names

- **Goal:** Nobody confuses the old Demand heading with Demand Response. The lead chose both names on December 25, 2026.
- **Read first:** `HEADINGS` and `demand` in `src/analyses/index.ts`, `src/resultNames.ts` (`nameWithYear`), the words in [Design](../design.md).
- **Contract:** the heading **Demand** becomes **Market and Ridership**. The analysis **Transit Demand** becomes **Market Analysis**. Ridership Forecast keeps its name, and so does the measure Demand inside the analysis. Change every place that names either one: `src/`, the tests, the guide, Analyses with its links, Adjusting, Design, Geography, this plan, and a line in the change log. The archive and older entries of the change log stay. Do not add a note about what the analysis leaves out.
- **Edge cases:** (1) A result in a saved project keeps the name that it was saved with. (2) Changing the year of such a result still changes the year in its name.
- **Done when:** a search for "Transit Demand" finds only the archive, the change log, the decision, this card, and the code and a test for an older project's names. No figure changes.
- **Stop and report if:** a saved project or an export depends on the old name.

### 2.1 [Opus] The area at every time

- **Goal:** Every distinct area of a service day, worked out ahead.
- **Read first:** [Speed of the timeline](#fit-with-the-app), `src/feeds.ts` (`askFigures`, which keeps figures outside the project in the same way), `src/worker/run.ts`.
- **Contract:**

```ts
// engines/serviceArea.ts
export interface Step { from: number; to: number; running: number[]; parts: Parts }  // running: places in corridors
export function stepsOf(corridors: readonly Corridor[], day: DayType, pause?: () => Promise<void> | void): Promise<Step[]>
// job adaTimes: the question of adaArea with a day. Each step has routes, sqMi, residents, jobs and groups, and in Compare gained, kept and lost.
// timeline.ts (new), a store of the selected result: { id: Id | null; days: Partial<Record<DayType, AdaTimes>>; progress: number; problem }
```

  Neighboring steps with the same corridors are one. Areas are joined by halving. Counts use the exact areas. Shapes for the map are simplified to about 30 feet. The day that shows comes first, then the others. All of them wait while another result is being worked out.
- **Edge cases:** (1) The question changes during the work: stop and start again. (2) The result is deleted, or it is locked and its question has changed (`kept` in `src/results.ts`): no steps. (3) No service at a time is a step without parts. (4) A failed download leaves the peak extent in place and shows the usual warning.
- **Done when:** for ten times of day, the area equals one joined from the start, to 0.001 sq mi. A made-up network of 200 routes takes under 10 seconds on the test machine, and the page never freezes for more than 100 ms. Repeat with the largest public timetable at hand and record both.

### 2.2 [Opus] Drawing the chosen time

- **Goal:** Draw the area in service above the peak extent.
- **Read first:** `src/map/scene.ts` (`drawResult`, `remember`), `src/map/sources.ts`, `src/view.ts`, `src/legend.ts`, and [The map](../architecture.md#the-map).
- **Contract:** `view.moment: { day: DayType; at: number }`, not saved and not undone. The two classes are **Peak extent** and **In service**, with the time in the legend. Changing the time replaces one shape. If replacing it takes over 50 ms on the 200-route network, load the day's shapes once and switch them by feature state.
- **Done when:** a browser test drags across the day, finds no frame over 100 ms, and compares the drawn area at two times with the figures.

### 2.3 [Opus] The control

- **Goal:** The floating timeline, with pointer and keyboard.
- **Read first:** the mockup, `src/ui/schedule/bars.tsx` (`percent`, `Hours`), `src/ui/controls/Slider.tsx` (`Range`), `src/ui/MapControls.tsx`, and [Movement](../design.md#movement).
- **Contract:** `ui/Timeline.tsx` (new), with the parts and keys in [Service timeline](#service-timeline). It is a labelled range input with the day, time and square miles as its spoken value. While the steps are on their way, the track is a gray shape and the handle already moves. It gives way to the drawing bar, stays clear of the open table and details, and counts in `covered` so that Zoom to fits above it. On a narrow window the day control goes above the track.
- **Done when:** axe finds nothing, every key works, and the panel's second column follows the handle.

### 2.4 [Sonnet] Table of times

- **Goal:** A second table, **By time**, and its CSV and shapes.
- **Read first:** `resultTable.ts` after card 1.7, the types of card 2.1, `src/project/shapesOut.ts`.
- **Files you may change:** the two files above and `test/results.test.ts` to add tests.
- **Contract:** columns Day, From, To, Transit routes, Area (sq mi), Share of peak extent (%), Residents, and one row for each step. Shapes: one for each step of the chosen day, with `day`, `from`, `to` (text such as `9:30 PM`) and `sqMi`.
- **Edge cases:** (1) A day that is not worked out yet has no rows. (2) A peak extent of zero gives an empty share. (3) Steps without service have a row with 0.
- **Done when:** the new tests pass. A day with three steps gives three rows with exactly the given values.
- **Stop and report if:** the steps of a day are not reachable from the table without changing another file.

### 2.5 [Opus] Compare, Present, print, and gate B

Finish gained, kept and lost at the chosen time. Keep the timeline in Present. Print the day and time in the legend and in `said.ts`. Then run the gate.

**For the lead to try:** drag through a Saturday. Check the first and last times against a public timetable. Try it in Present.

## Phase 3: Paratransit

**Afterward:** trips, revenue hours, vehicles and cost for a change of network or policy.

### 3.1 [Sonnet] Ambulatory difficulty

- **Goal:** Add one census figure to Area Profile, which Paratransit then uses.
- **Read first:** `src/engines/profile.ts` (search `'disability'`), `test/geographicSummary.test.ts`, `test/analyses.test.ts` (search `disability`).
- **Files you may change:** `src/engines/profile.ts`, `test/fixtures/denver/servers.ts` if it lists tables, and `test/analyses.test.ts` to add a test.
- **Contract:** one row directly after `disability`: id `ambulatory`, label `Difficulty walking`, theme `Language and disability`, part `B18105` cells 4, 7, 10, 13, 16, 20, 23, 26, 29, 32, whole `B18105` cell 1, tracts only.
- **Done when:** a tract with 1,000 people in cell 1 and 7 in each of the ten cells reads 7.0%.
- **Stop and report if:** the test server needs data that you would have to invent beyond that tract.

### 3.2 [Opus] Settings and assumptions

- **Goal:** The Paratransit section of Settings, and the group **Paratransit demand**.
- **Read first:** [How to add one](../adjusting.md#how-to-add-one), `src/project/settings.ts`, `src/project/assumptions.ts`, `src/ui/details/CostSection.tsx`.
- **Contract:** `study.paratransit?: { trips?: number; year?: number; perRevenueHour?: number; perHour?: number; vehicles?: number; miles?: number }`, optional, with its usual values in one function. The assumptions are the two rows of the table in [Method](#method), with columns Low, Typical and High. The national figures are named constants with their year and source. Raise the format to 13.
- **Done when:** `test/adjusting.test.ts` passes with the new rows, and Reset leaves the agency's own counts alone unless they are in the section being reset.

### 3.3 [Sonnet] The calculation

- **Goal:** The formulas of [Method](#method) as a pure function.
- **Read first:** the Paratransit part of this plan, `src/engines/cost.ts` for style.
- **Files you may change:** `engines/paratransit.ts` (new), `paratransit.test.ts` (new).
- **Contract:**

```ts
export interface ParatransitBase { trips: number; perRevenueHour: number; perHour: number; vehicles: number; sqMi: number }
export interface ParatransitChange { sqMi: number; gained: number; lostHomes: number; lostJobs: number; keepsRiders: boolean; growth: number }  // shares from 0; growth 1 is none
export interface ParatransitCase { trips: number; perRevenueHour: number; revenueHours: number; cost: number; vehicles: number; perTrip: number | null }
export function paratransitCase(base: ParatransitBase, change: ParatransitChange, response: number, elasticity: number): ParatransitCase
```

  Nothing is rounded except vehicles, which are rounded up after taking off 1e-9. `sqMi` in `ParatransitChange` is already joined with the base when riders are kept.
- **Edge cases:** (1) A scenario area of 0 gives zeros, with `perTrip` null. (2) A base area of 0 throws. (3) No change gives the base.
- **Done when:** with 120,000 trips, 1.9, $115, 34 vehicles and 120 sq mi, a scenario of 138 sq mi with `gained` 0.10 gives these values, to the last digit shown:

| Response, elasticity | Trips | Trips/rev hr | Revenue hours | Cost | Vehicles | Per trip |
|---|---|---|---|---|---|---|
| Base | 120,000 | 1.9000 | 63,158 | $7,263,158 | 34 | $60.53 |
| 0.1, −0.1 | 121,200 | 1.8736 | 64,687 | $7,439,036 | 35 | $61.38 |
| 0.5, −0.2 | 126,000 | 1.8476 | 68,196 | $7,842,497 | 37 | $62.24 |
| 1.0, −0.3 | 132,000 | 1.8220 | 72,449 | $8,331,583 | 40 | $63.12 |

  Also: `lostHomes` 0.10 and `lostJobs` 0.20 alone, at the same area, leave 72% of trips. And the Buffalo check: areas 262, 367 and 518, `gained` 0.14 and 0.24, response 1, elasticity −0.2 give 1.219 and 1.421 times the base hours.

### 3.4 [Opus] The analysis

- **Goal:** `paratransit` as a kind of result: areas of base and scenario, weights, three cases, panel and map.
- **Read first:** cards 1.5 and 1.6, `src/engines/hexagons.ts`, `src/data/demand.ts`.
- **Contract:** the inputs of ADA Service Area, plus `growth?`, `year?` and `keepsRiders?`. The worker returns areas and weights. The page works out the cases, so typing a rate does not start the worker. The peak extents come from the engine of Phase 1. Without trips, the answer has the areas and the national range only.
- **Edge cases:** (1) One network and the distance in use: one column. (2) A scenario that both gains and loses area. (3) No census answer for tracts: weights fall back to residents, with a warning. (4) A timetable for one network and drawn routes for the other.
- **Done when:** the example of card 3.3 comes out of a made-up project in the panel, in the table and on the printed page alike.

### 3.5 [Sonnet] Table and guide

- **Goal:** The table of a Paratransit result, and its line in the guide.
- **Read first:** `costTable` in `src/ui/results/resultTable.ts`, [guide](../guide.md) (search `Operating Cost`), the types of 3.4.
- **Files you may change:** `src/ui/results/resultTable.ts`, `docs/guide.md`, `test/results.test.ts` to add tests.
- **Contract:** one row for each figure in the panel, with columns Existing, Low, Typical, High, and the unit in the name of the row. The guide gets one paragraph in plain words, with what to type first.
- **Edge cases:** (1) Without trips in Settings, only the rows of the service area. (2) One network at the distance in use: no Low, Typical and High.
- **Done when:** the new tests and `test/docs.test.ts` pass. The example of card 3.3 is one of them.
- **Stop and report if:** a figure in the panel has no field in the answer.

### 3.6 [Opus] Review gate C

Run the gate. Write `docs/methods/` page **Paratransit** (new) with the formulas, sources, the Buffalo check and the limits. Compare base figures with two or three agencies' published plans that give area, trips and hours before and after a change. Report the comparison to the lead. Do not adjust the numbers to them.

**For the lead to try:** an agency with known trips, hours and cost. Check the base first. Then remove a route and widen the distance.

## Phase 4: Vehicle simulation

**Afterward:** nothing new on screen. The engine exists, and its accuracy against zones in operation is known.

### 4.1 [Opus] The engine

- **Goal:** The dispatcher and fleet search of [Demand-response vehicles](#demand-response-vehicles).
- **Read first:** that section, and the prototype `sim.js` in the project's files, folder `demand-response/prototype`. If it is not there, the lead is asked for it, because the expected values below come from it.
- **Contract:** `engines/dispatch.ts` (new), pure and with its own seeded random numbers

```ts
export interface Request { at: number; from: Place; to: Place; boardMin: number; booked: boolean; rideShare: number; rideExtra: number }  // Place in miles on a plane
export interface DispatchRules { mph: number; detour: number; seats: number; averageWait: number; longestWait: number; served: number }
export interface DispatchFound { vehicles: number; served: number; averageWait: number; longestRide: number }
export function servedBy(vehicles: number, days: readonly (readonly Request[])[], rules: DispatchRules): DispatchFound  // a given fleet, averaged over the days
export function fleetFor(days: readonly (readonly Request[])[], rules: DispatchRules, pause?: () => Promise<void>): Promise<DispatchFound | null>  // null: over 60 vehicles
```

- **Edge cases:** (1) No requests: 0 vehicles. (2) A trip shorter than 0.4 miles is drawn again, because people walk it. (3) A stop already under way is not given up. (4) A rider already picked up keeps their longest ride.
- **Done when:** on the prototype's square zones with its seeds, the results are the same as the prototype's, before the allowance: 10 sq mi with 40, 80 and 120 trips give 1, 2 and 2 vehicles; 20 sq mi with 200 trips gives 4; 5 sq mi with 60 trips gives 1. With 80 trips in 10 sq mi, 1, 2, 3 and 4 vehicles serve 79.2%, 99.6%, 100% and 100%, with average waits of 12.8, 7.2, 5.2 and 4.2 minutes. A test proves that no rider is over a limit. 200 trips take under 1 second.

### 4.2 [Sonnet] Zones in operation

- **Goal:** A table of public figures to test the engine against.
- **Read first:** the source list that the orchestrator adds to this card.
- **Files you may change:** `fixtures/zones.json` in `test/` (new).
- **Contract:** for each zone: `name`, `agency`, `year`, `sqMi`, `residentsAndJobs`, `hoursPerWeekday`, `weekdayTrips`, `vehicles`, `averageWaitMin`, `source` (address), `page`. A value that the source does not state is `null`. Nothing is computed or estimated.
- **Done when:** every value can be found at its source and page. The orchestrator checks all of them.
- **Stop and report if:** a source is marked confidential, or gives two values for one figure.

The orchestrator collects the sources first: at least 12 zones of at least 4 agencies, with different vendors, from board reports, performance dashboards and published studies.

### 4.3 [Opus] Validation and gate D

Compare vehicles, wait and trips/rev hr with the zones in operation. Set the vehicle allowance from the whole set, or keep 1.33 and say why. Write the result into the methods page, with the median and the spread.

**The lead decides** whether the accuracy is good enough to publish Microtransit. The suggested bar is a fleet within one vehicle for most zones of up to 8 vehicles. If it is not reached, the choice is between an engine with better travel times and a table of published ratios with a wider range.

## Phase 5: Microtransit

**Afterward:** zones with trips, vehicles and cost.

### 5.1 [Opus] Demand, vehicles and the analysis

- **Goal:** `microtransit` as a kind of result.
- **Read first:** `demand` and `times` in `src/analyses/index.ts`, `src/data/living.ts` (`livingNear`), `src/project/studyAreas.ts`, `src/ui/results/AnalysisSetup.tsx`.
- **Contract:** inputs `zones: Id[]`, `hours: Record<DayType, Run | null>`, `waitMin?`, `hub?`, `perHour?`, `leastVehicles?`, `future?`. For each zone, the answer has square miles, residents, jobs, and three cases with trips by service day, vehicles and average wait, then the waits by fleet size, and hexagons with weekday trips. The waits are by vehicles in service. With the allowance, 1, 2, 3 and 4 in service are fleets of 2, 3, 4 and 6. The rate is applied on the page. The assumptions are two new groups, Microtransit demand and Demand-response vehicles. Raise the format to 14.
- **Edge cases:** (1) Zones that overlap: a warning, and the total counts residents and jobs on shared land once. (2) A zone without people. (3) A zone over 15 square miles gets a warning and still an answer. A zone that needs over 60 vehicles gets no answer, with the reason. (4) A hub outside the zone is refused by the picker. (5) Hours past midnight. (6) A slow answer waits for Run, as others do.
- **Done when:** a made-up zone of 10 square miles with 40,000 residents and jobs gives 40, 80 and 120 weekday trips. With 2 vehicles in service for 14 hours on 255 days at $90, the typical case gives 7,140 revenue hours, 2.86 trips/rev hr, $642,600 and $31.50 per trip, and 3 vehicles needed. The same question twice gives the same answer.

### 5.2 [Opus] Panel and map

- **Goal:** The Microtransit panel of the mockup, and trips per square mile on the map.
- **Contract:** as in [Microtransit](#microtransit). Hours use `TimeField` for each service day, with **No service** as a choice. Wait by fleet size is a table of four rows, with the fleet found in bold.
- **Done when:** a browser test makes a zone from a drawn polygon, changes the span and the wait, and reads the new cost. Both themes were looked at.

### 5.3 [Sonnet] Zone table

- **Goal:** One row for each zone, and shapes for export.
- **Read first:** `demandTable` in `src/ui/results/resultTable.ts`, `src/project/shapesOut.ts` (search `case 'demand'`), the types of 5.1.
- **Files you may change:** those two, and `test/results.test.ts` to add tests.
- **Contract:** Zone, Area (sq mi), Residents, Jobs, then for each case in the order Low, Typical, High: Weekday trips, Vehicles, Revenue hours, Trips/rev hr, Cost, Cost per trip. With several zones, a last row **Total**: residents and jobs from the answer's total, sums of trips, vehicles, hours and cost, and ratios worked out from those sums.
- **Edge cases:** (1) No revenue hours gives empty ratios. (2) Zones are in the order of the list.
- **Done when:** a test has zone A with 80 trips on 255 days, 3 vehicles, 10,710 hours and $963,900, and zone B with 40 trips, 2 vehicles, 7,140 hours and $642,600, both in the typical case. The total is 120 trips, 5 vehicles, 17,850 hours, 1.71 trips/rev hr, $1,606,500 and $52.50 per trip.
- **Stop and report if:** the answer has no total for residents and jobs.

### 5.4 [Opus] Review gate E

Run the gate, and add the documents as in 1.8.

**For the lead to try:** a zone whose ridership and fleet are known. First with the usual rate, then with the zone's own.

## Phase 6: Commingling

**Afterward:** separate and shared operation of a zone, side by side.

### 6.1 [Opus] Both kinds of trips in the engine

- **Goal:** ADA trips with their own rules, and the estimate of ADA trips inside a zone.
- **Contract:** ADA requests are `booked`, known from the start of the day, are picked up from 15 minutes before to 15 minutes after their time, board in 4 minutes, and may ride 1.5 times the direct time plus 15 minutes. `fleetFor` returns figures for each kind. A fleet that leaves one ADA trip unserved fails. `insideShare(homes, jobs, zone, averageMi)` is the share of trips with both ends in the zone. The fall-off with distance is found by bisection so that the average trip equals `averageMi`.
- **Done when:** without ADA trips, the engine gives exactly the results of Phase 4. A day with only ADA trips serves every one of them inside its window. A zone that covers the whole area has an inside share of 1. Two points 20 miles apart with equal homes and jobs, and an average trip of 2 miles, send 10% of trips to the other point, so each has an inside share of 0.45.

### 6.2 [Sonnet] The cost comparison

- **Goal:** The arithmetic of the comparison as a pure function.
- **Read first:** the Commingling part of this plan, `src/engines/cost.ts` for style.
- **Files you may change:** `engines/commingling.ts` (new), `commingling.test.ts` (new).
- **Contract:**

```ts
export interface ComminglingAsked { zoneHours: [number, number]; zoneRate: number; adaTrips: number; adaPerRevenueHour: number; adaRate: number }  // hours and trips in a year
export interface ComminglingFound { zoneCost: [number, number]; adaHours: number; adaCost: number; breakEven: number | null; change: (saved: number) => number }
export function commingled(asked: ComminglingAsked): ComminglingFound
```

  `zoneHours` and `zoneCost` are separate, then shared. `adaHours` and `adaCost` are for a year, before anything is saved. `change` takes the share of ADA hours saved, from 0 to 1, and is negative when money is saved. `breakEven` is null without ADA trips. It can be over 1, which the panel shows as **Never**.
- **Done when:** 10,710 and 14,280 zone hours (3 and 4 vehicles for 14 hours on 255 days), $90, 7,650 ADA trips (30 on each of those days), 1.9 and $115 give $963,900 and $1,285,200, 4,026.3 hours and $463,026, a break-even of 0.694, and changes of $89,787, −$25,970 and −$141,726 at 0.5, 0.75 and 1. Compare rounded to the dollar, and the break-even to three places.
- **Edge cases:** (1) No ADA trips: no hours, no cost, `breakEven` null. (2) The shared fleet is not larger: `breakEven` is 0. (3) A trips/rev hr of 0 or less throws.
- **Stop and report if:** an expected value is off by more than a dollar.

### 6.3 [Opus] The analysis

- **Goal:** `commingling` as a kind of result, with the panel of the mockup. Raise the format to 15.
- **Contract:** the inputs are the service design of Microtransit for one zone, plus `adaTrips?` for a weekday. Without it, the panel shows the estimate as the usual value of the field. The three shares of hours saved are an assumption in the group Demand-response vehicles. The page works out the cost, so typing a rate does not start the worker.
- **Edge cases:** (1) No paratransit trips in Settings and none typed: no answer, with a link to the field. (2) A zone partly outside the ADA service area: only trips inside both count, and the panel shows the share. (3) A zone without ADA trips says so.
- **Done when:** the example of 6.2 comes out of a made-up project in the panel, table and print alike.

### 6.4 [Opus] Review gate F

**For the lead to try:** a zone and an agency where the in-zone ADA trips are known. Look at the break-even with someone who schedules paratransit.

## Phase 7: Close

- **[Sonnet] Documents:** bring the guide, `docs/settings.html` and the adjusting page in line with what was built. The card lists each heading and the sentence it needs.
- **[Opus] Final check:** one project with all four analyses, saved, opened, printed and exported. Look at every screen against the mockup. Remove what no longer holds from this plan, move it to the archive, and update [Status](../status.md).

## Risks and what is not verified

| Risk | What limits it |
|---|---|
| FTA Circular 4710.1 was not read beyond its table of contents. FTA's site refused the file again in Phase 1. The design rests on the regulation, an FTA answer page and National RTAP's summary of the rule | Someone with access reads Section 8.4 and compares it with [the rule as followed](#the-federal-rule-and-how-the-app-follows-it) |
| How ferries and gondolas count under the rule was not settled | They start as Required with circles around their docks, and can be exempted. The Circular may say more |
| A timetable with many pattern variants could make the timeline slow | Patterns with the same path are one corridor. Phase 2 measures with a large timetable |
| Joining many corridors can fail in the geometry library | `joinAreas` already retries with rounded places and has an exact fallback, which is slow. The job says if it was used |
| The response to new area and the hours saved by commingling rest on little evidence | Both show as ranges, are adjustable, and are named in Method |
| Microtransit trip rates may not transfer to other regions | Three cases, the agency's own rate, and a warning by size |
| The simulation can be far off for a single zone, and its waits are about 4 minutes too short | The [method page](../methods/demand-response-vehicles.md) says so. Microtransit shows it in Method |
| Regulations change | The [status page](../status.md) gets a line with the date of the last check |

## Progress log

| Date | Phase | Who did what, what differs, what the next phase needs |
|---|---|---|
| December 25, 2026 | Design | Three design passes, the mockup, and trials of the area joins and the simulation. No code of the app was changed |
| December 26, 2026 | Phase 1 | Opus did all cards, the Sonnet cards too, since they were small. Service hours are in `engines/serviceHours.ts`, apart from the shapes, because the page needs them too. Peak only allows 60 minutes before and after a peak. A timetable route can be classified even when a copy replaces it in the proposed network, because it still runs in the existing one. Phase 2 can use `runsIn`, the corridors in `data/adaArea.ts`, which stay in memory between answers, and `overlay` |
| December 26, 2026 | Phase 2 | Opus did all cards. The shapes of the steps for a file are made in `src/timeline.ts`, not in `shapesOut.ts`, because a project does not hold them. In Compare the timeline stacks gained, kept and lost instead of drawing two networks. The timeline names its day control Day, as other analyses do. Phase 3 can use the job `adaTimes` for the area at each time. The timeline starts only when no other result is waiting, because long work slows the results that keep themselves up to date |
| December 26, 2026 | Phase 3 | Opus did all cards. The first table of card 3.3 said 39 vehicles in the High case. The formula gives 39.002, so it is 40, and the table is corrected. The scenario goes up to 3 miles, as in the Buffalo study. Growth and the year are inputs of the result. Trips of the typical case are shared out on the map by residents with difficulty walking. The estimate is worked out on the page in `src/paratransit.ts` and kept with the result. The [comparison](../methods/paratransit.md#comparison-with-other-agencies-plans) with two more plans shows that the cases hold the forecast for a much larger area, and that Typical and High overstate the savings of a smaller one. Phase 4 can use `agencyOf` for the agency's figures |
| December 26, 2026 | Phase 4 | Opus did all cards. The engine gives the same fleets and waits as the prototype. `dispatch` also returns every ride, which the tests use to prove the limits. `DispatchRules` has two more fields: where vehicles start, and the longest wait. The booked flag comes with Phase 6. The table of zones has trips and revenue hours as their sources give them, and no residents or jobs, because few sources state them. **Gate D:** 9 of the 11 zones with up to 8 vehicles in service are within one vehicle, so the suggested bar is reached. The comparison changed the design: the allowance of 1.33 is for the fleet, and revenue hours follow from the vehicles in service. The expected values of card 5.1 are changed to match |
| December 26, 2026 | Phase 5 | Opus did all cards, 5.3 too. Hours of a day have a switch for each type of day instead of **No service** in a list. The panel shows cost per trip as well as the figures of the design. Trips are drawn from census blocks, and a hub is only taken from points inside a zone. The estimate is worked out on the page in `src/microtransit.ts` and kept with the result, with the days per year. The answer keeps the boundary of each zone, and a zone of a locked result cannot be deleted. Without jobs data the result warns that trips count residents only. A small zone takes less than a second, and 500 weekday trips about two. Phase 6 can use `zoneDemandOf` and `vehicleRulesOf` for the rules, and `endsIn` in `src/data/microtransit.ts` for where trips are |
| December 26, 2026 | Phase 6 | Opus did all cards, 6.2 too. Booked trips are given to vehicles before the day starts, and a vehicle that waits for one can serve someone else first. Without booked trips the engine gives the results of Phase 4. The assumptions are a group of their own, **Commingling**, because the three shares of hours saved need columns. The panel shows the waits of the zone's riders and the rides of ADA trips. It does not show a wait for ADA trips, since every pickup is inside the window. ADA trips are placed by residents with difficulty walking and by jobs, inside the area that requires paratransit today. The worked example holds with vehicles in service. For the made-up Denver network, zones of 4, 13 and 48 square miles had break-evens of 0%, 117% and 68%, which shows how much a single vehicle matters |
| December 26, 2026 | Phase 7 | Opus did both cards. `test/e2e/demandResponse.spec.ts` answers all four analyses in one project, prints and exports them, and opens the project from its file with the same answers. It found two tables that were too wide, Paratransit on screen and on paper and Commingling on paper, and both are fixed. The panels hold what the mockup shows. They differ in three ways: one table for a year in place of two, a Change column in Commingling, and the shares of hours saved as rows. The table of the federal rule is now in [Analyses](../analyses.md#ada-service-area) |
