# Decisions

The project lead made these decisions. Do not change one without asking. If a decision turns out not to work, stop and explain why.

## Direction

| # | Subject | Decision |
|---|---|---|
| L1 | Transit terms | The app does not use the word "Services." Drawings keep their names. Transit routes are separate from drawings ([words](design.md#words)) |
| L2 | Color | The app uses a muted navy, close to version 2. It does not use the purple of the Transit Map tool |
| L3 | Simplicity | The app has no explanatory text, unnecessary counts or other filler. If users have to be told what to do, change the design |
| L4 | Old projects | Version 3 opens the drawings and schedules from a version 2 session. It does not open the analysis settings, results, feeds, jobs or layers |
| L5 | Layout | The project list is on the left, details are on the right, and the table is at the bottom |
| L6 | FTA Small Starts | This waits until FTA's guidance is final ([status](status.md#fta-small-starts)) |
| L7 | Streets | Street data come from OpenStreetMap only |
| L8 | Title VI | There is one equity analysis, called Service Equity. It uses the networks from Compare, and its limits can be changed |
| L9 | Ridership | The app estimates ridership for changed routes and new routes. It always gives a range. It gives no estimate without real counts |
| L10 | Future population | Users can add a forecast from any agency, for any years. The app does the crosswalk. Any analysis can use a future year |
| L12 | Distance to a stop | Distances are in a straight line by default. Users can choose to measure along streets |
| L13 | Version 2 | Version 2 gets no fixes and no new features |
| L14 | Sharing | Users can share a project file, a map image or a PDF. There is no share link |
| L15 | Drawing lines | There is one Line tool. It has two switches, **Follow streets** and **Transit route**, which appear before drawing. "Route" is not a type of drawing |
| L16 | Placing points | The Point tool can place a **Point** or a **Stop**. Only a stop joins a transit route. Both can show what is near them, so there is no third type |

L11 set the order in which phases were built. That work is finished.

## Gates

A gate is a point where work stopped until the lead made a choice.

| Gate | Question | Answer |
|---|---|---|
| G1 | Is the navy look right? | Approved |
| G2 | How does a drawing become a transit route? | Users turn on the switch in L15, or change it later in the line's details |
| G3 | What are the usual cost values? | $200 per revenue hour. A year has 255 weekdays, 52 Saturdays and 58 Sundays. Layover is 13% of revenue hours. Deadhead is 12% of platform hours |
| G4, G4a | Are the first analyses ready? What is missing? | They are ready. The lead added more census figures, Travel Times, and timetables from a public catalog |
| G5 | How is demand measured? | Demand is the number of residents, adjusted for the vehicles they have at home, plus two for each job. It is shown in hexagons. Users do not set any weights |
| G6 | How is ridership estimated? | For a changed route, the app uses an elasticity of 0.3 to 1.0 for the day's trips. For a new route, it uses the most similar routes that have counts. The range for a new route is at least half to twice the middle estimate. Results are shown as Conservative, Typical and Optimistic |
| G7 | How is service equity measured? | The app always shows both measures. The type of limit decides which one counts. The usual limit is 5 points. The names are neutral |
| G8 | Should version 3 move to the main address? | Yes. The lead decided this on December 24, 2026 ([plan](plans/switch-to-main-address.md)) |
| G9–G12 | How does the link with the costing tool work? | The drawer was approved as designed. Projects open from the costing tool's Compare tab and from the trip profile menu. The cost basis is Estimate until both sides are fully blocked. The analysis tool supplies miles only where the costing tool has none |

The lead also made these decisions:

- **Routes in Market Analysis counts residents and jobs.** This was Route Access. It does not give a score. It also does not use the current level of service. Agencies run more service where more people ride, so a figure that used both would be circular ([reasons](archive/8a-after-studies.md#the-route-score-without-the-timetable)).
- **Every figure has a unit or a named class.** Units are people, jobs, trips, minutes, miles or dollars. The app does not show a score without a unit.
- **A transfer takes at least 2 minutes** in every analysis that includes transfers.
- **Only slow analyses wait for Run.** The others update when an input changes.
- **Methods are not tuned to one agency's data.** We use real agencies to check a method. We do not use them to set its numbers.

On December 25, 2026, the lead approved the study areas of format 11, after a review, with these rules:

| Subject | Decision |
|---|---|
| Names and menu | The analyses keep their new names. **Analyze** groups them by Population and Equity, Access, Demand and Operations. Paratransit later added a fifth group, [Demand Response](#paratransit-and-microtransit) |
| Before an analysis runs | Most analyses run at once, from the selection or the entire network. Travel Times always opens a setup panel first, because the kind of question decides what the answer is. Area Profile does without a selection or a study area |
| Study areas | A project can have several. Each result keeps its own boundary |
| Edge of a study area | Maps count only who is inside. Density and supported service are those of the whole hexagon or census area |
| Areas that overlap | Each area is counted in full. Totals count shared land once |
| Trips both ways on a street | First trip, last trip, span and hours with trips are those of the worse direction |
| Frequency target | It starts at the project's own standard. The usual is 15 minutes |
| Locked results | A locked result keeps its figures until it is unlocked |
| Deleting a study area | Its results stay by default, and the area becomes a plain polygon |
| Colors | Each analysis has its own color ramp |
| Poverty and households | Every analysis counts people in poverty out of all residents, and places households by where homes are. Household counts therefore differ slightly from version 2 |

The lead approved a polish pass the same day, with these rules:

| Subject | Decision |
|---|---|
| Colors on a dark base map | Every palette has a full set of its own for dark ground, where the most important class is lightest |
| Loading | Gray shapes stand where an answer will be |
| After an export | The button shows a check mark for a moment |
| Legend | Its parts fold when there are several |
| Fetching ahead | The app downloads the census figures of a study area of up to 40 map squares before an analysis asks |
| Protecting storage | The app asks the browser once to keep saved projects |
| Left for later | Splitting the app into smaller files, and working without a connection |

### Paratransit and microtransit

On December 25, 2026, the lead asked for a design of new analyses for paratransit and microtransit, with these rules. The [finished plan](archive/12-demand-response.md) has the questions D1 to D8 that the lead answered.

| Subject | Decision |
|---|---|
| Modules | Paratransit and microtransit are separate. Scenarios can mix them, such as commingling |
| Service timeline | The ADA service area has a draggable timeline for each service day. It shows the merged corridors of the transit routes in service at that time |
| Peak extent | A static polygon shows the maximum extent during peak service. It is the default basis for most calculations |
| Classification | Users choose which transit routes carry paratransit requirements |
| Phase 1 | The lead approved it on December 25, 2026, with the recommended answers to D1 to D4 and D5 in the plan |
| Analyze menu | A fifth heading, Demand Response, which the lead named on December 25, 2026. Paratransit and microtransit share it. An analysis appears there when it is finished |
| Other new names | The heading Demand becomes Market and Ridership, and Transit Demand becomes Market Analysis. The lead chose them on December 25, 2026. A result in a project saved earlier keeps its name. The app does not list what the analysis leaves out |
| Peak extent in detail | Every corridor in service at any time in the weekday AM or PM peak. All service hours can be chosen instead |
| Exempt at the start | Only commuter rail. The app marks transit routes that run only in the peaks, so that commuter buses are easy to find |
| Gaps between corridors | Filled up to 1 square mile, and shown as their own figure |
| Out-of-service gap | When trips resume more than 120 minutes after the one before them, a transit route is out of service in between. After the last trip, service ends with its arrival |
| Phase 3 | The lead approved it on December 25, 2026, with the recommended answers to D6 to D8 in the plan |
| Order of the phases | ADA Service Area, the timeline, Paratransit, the vehicle simulation, Microtransit, Commingling |
| Rates per revenue hour | $115 for paratransit, the 2025 median of ADA services, and $90 for microtransit, until an agency types its own |
| The three cases | Low, Typical and High, in order of trips |
| Vehicles of an on-demand zone | The simulation gives the vehicles in service, and revenue hours follow from them. The allowance of 1.33 is for the fleet only. We chose this after the [comparison](methods/demand-response-vehicles.md#vehicles-in-service-and-vehicles-needed) with zones in operation |
| Zones of a microtransit result | Each zone has its own vehicles. Since December 27, 2026, a polygon can be a microtransit zone with its own hours, wait, hub, rate and minimum vehicles, which Microtransit and Commingling both use. Other polygons in a result share the settings of that result |
| Commingling | Break-even comes first, because no share of hours saved is published. The three cases are 50%, 75% and 100%. A result is about one zone |
| Who implements it | Opus. Sonnet gets only smaller or more mechanical tasks that need little context |

### The Issues tracker

On December 26, 2026, the lead went through a review of the 37 lines in the Issues tracker and approved its recommendations, with these rules:

| Subject | Decision |
|---|---|
| Schedule of a transit route | The side panel shows one timeline for each kind of day. It combines all directions and averages their trips per hour. Frequencies are in whole minutes. An edit keeps each direction's and each pattern's part of the trips |
| Tooltips | The rule against helper text is about text on the page. A tooltip is allowed where it is needed |
| Figures known only for census tracts | A small yellow warning icon with a tooltip, and a line in Method |
| Out-of-service gap | It applies only when trips resume later, as on commuter and split routes |
| Pop-ups | Nothing may freeze the user's screen. Choices open beside the map |

### Commute Flows

On December 26, 2026, the lead asked for a [plan](plans/commute-flows.md) for commute data, and approved both phases the same day with the recommended answers to D1 to D6:

| Subject | Decision |
|---|---|
| One analysis | Commute Flows, under Market and Ridership. **Commutes** switches between **Into**, **Out of** and **Between** |
| Small numbers | Below 50 as <50. Others have two digits |
| Longest acceptable trip | 60 minutes from door to door. It is a round number, and each result can change it |
| Walk to and from a stop | Half a mile at each end, as in Travel Times between places |
| What a gap is | A commute without a trip within the limit. The result says whether the trip is too slow or a stop is missing. A trip with a transfer is not a gap |
| Areas that are compared | Cities, or polygons in the project |
| Movement on the map | Only the chosen line moves. Dashes run along it from home to work, and the other lines step back |

On December 28, 2026, the lead approved the [third set of app issues](plans/issues-3.md) with the recommended answers to D1 to D10:

| Subject | Decision |
|---|---|
| Travel Times (D1) | Travelshed is its first view. **Jobs** stays, because **People** in Service Levels counts who is near a stop and not where a ride goes |
| Market Analysis (D2) | One area block: around what, how far, how the map is divided. Separate areas replace walksheds |
| Arrows (D3) | The 10 largest first. They end partly inside the borders of a place and need not meet at its center, because some places have odd shapes or very large borders. The lead changed the recommendation in this point |
| Workers (D4) | Commute Flows counts one job for each worker, and says workers |
| Shares (D5) | Each flow has the share of the workers of the place where it starts. The survey's share of people who work in their own city stands beside it with its margin |
| Commute Flows (D6) | Into, Out of and Between, with one list of locations |
| Controls (D7) | [Rules](design.md) for when a choice is buttons, a switch, a slider or a dropdown |
| Shared trips (D8) | The result shows the share of trips that are shared. Sharing is part of trips per revenue hour, and can be turned off |
| Paratransit (D9) | The ADA service area is its first view, **Area**. **Demand** and **Cost** share its settings |
| Change in coverage (D10) | What is gained and lost has residents, groups, jobs and trips. A piece can be clicked, and two distances can be compared |

### Two analyses in place of four

On December 28, 2026, the lead approved joining four analyses that repeated each other's tables:

| Subject | Decision |
|---|---|
| Service Levels (D1) | It takes in Transit Coverage. **People**, **Streets** and **Corridors** share one set of controls. Residents and jobs are only in People, and revenue hours and miles only in Streets |
| Market Analysis (D2) | It takes in Route Access as the view **Routes**, beside **Places** |
| Frequency of a transit route (D3) | The average of both directions in the chosen part of the day, in every table. Before, three rules gave different figures for the same route |
| Words (D4) | **Scheduled** is what runs and **Supported** is what density allows. **Residents reached** and **Jobs reached** are for a ride, and **near** is for a walk to a stop |
| Time of day (D5) | Midday is the starting time everywhere |

### Fourth set of app issues

On December 28, 2026, the lead approved the recommendations of the [review](https://claude.ai/artifact/Y614kmnC83gWv7PpxadSCy), with one change of a name:

| Subject | Decision |
|---|---|
| Large networks (D1) | **People** in Service Levels and Paratransit wait for **Run**, by the rule of Market Analysis. The setup panel shows the size |
| Lists with checkboxes (D2) | **Select all** and **Select none** in one line under the search field. During a search they act on what was found |
| **Show as** (D3) | Area Profile and Service Equity have it too. Area Profile still starts with census areas |
| Duplicate a GTFS layer (D4) | The original becomes existing and the copy proposed. Both read one file |
| Travel Times, direction (D5) | One view for trips from and to a place. The lead named it **Location** |
| Travel Times between areas (D6) | Shortest, median and longest trip, weighted by residents, with arrows |
| Moving a polygon (D7) | A handle in its middle. Dragging the border does nothing |
| Names (D8) | **Entire network**, **Entire project**, **Entire project + 1 mi**, **None** and **One-seat trip up to** |
| Commingling (D9) | The fourth view of Paratransit. It is gray until a microtransit zone exists |
| Segments (D10) | The third view of Market Analysis. Later joined with Routes, [below](#routes-and-segments-in-one-view) |

### Ratings of supported service

On December 28, 2026, the lead found that segments of busy routes came out too low, and approved ratings with minutes that the planner sets:

| Subject | Decision |
|---|---|
| Density | Residents plus two for each job, per acre, in Places, Routes and Segments. Before, homes or jobs alone had to reach a density |
| Classes | **High**, **Medium**, **Low** and **Very low** in place of minutes. Agencies run different service at the same density, so the planner decides what a rating stands for |
| Minutes | 15, 30 and 60 to start with. They are used for Underserved and for tuning. Colors separate Medium from Low, because service less often than every half hour is much less useful |
| Usual densities | Published ones, and not those of one agency |
| Tune to network | A button, with Reset. It never runs by itself, because a rating would then change its meaning without anyone noticing |
| Boardings | In Segments, where stops have counts |
| 10-minute level | Dropped. The minutes and density of High can be changed instead |

### Routes and segments in one view

On December 28, 2026, the lead approved joining the two views of Market Analysis, with a panel that explains each rating:

| Subject | Decision |
|---|---|
| Routes and Segments | One view, **Routes**, with a switch **Show segments**. It is on at first, because most routes have a segment with another rating than the route as a whole |
| Color of the map | The rating, with and without segments. Residents and jobs reached stay in the panel and the table |
| Why a rating | A bar with residents and jobs as the rating counts them, over the densities where the ratings start |
| Percentiles | Beside the rating, and never a part of it. Always of the whole network. Routes are compared with routes, and segments with route miles |
| Small networks | No percentiles with fewer than 10 routes |
| Nothing selected | A summary of all routes by rating |

### Area Profile over time

On December 26, 2026, the lead approved the proposal for showing change over time:

| Subject | Decision |
|---|---|
| Where it is | **Period** in Area Profile, with **Latest** and **Over time**. It is not an analysis of its own |
| How far back | Surveys from 2010–14, and jobs from 2010 |
| Map | Hexagons, with the same classes for every period |
| Timeline | Along the bottom of the map, with **Level** and **Change**. It has no Play button |
| Change within the margin of error | **Unclear** in the panel, gray on the map |
| Counts beside percentages | In the table, and not in the panel |

## What to ask the lead

This section is for coding agents.

| Decide and record | Ask first |
|---|---|
| Code structure, libraries within the [allowed ones](architecture.md#folders-and-imports), file names | Anything that changes a published number compared with 2.x, beyond the [corrected errors](analyses.md#errors-of-2x-that-must-not-come-back) |
| Spacing, wording within the [rules](design.md#words), choice of control | A new screen, panel or menu entry |
| Defaults that match 2.x | A default that differs from 2.x |
| Speed, where results stay the same | Dropping an analysis, or adding something from the list below |

Ask one question at a time, or up to four as multiple choice. Explain what each choice means for someone using the app. Say which one you recommend. Do not use code terms. If you can, show it working.

## Left out

These are not in version 3 unless the lead asks for them. The planning agent chose the items marked •. The lead chose the others.

| Left out | What to use instead |
|---|---|
| CDOT roads, First and Last Mile tiles, FeatureServer (L7) | OpenStreetMap |
| • Importing or exporting a street file | OpenStreetMap |
| • Sidewalk coverage layer | Walk links and closed streets |
| • Comparing a walking area with earlier settings | Two results side by side |
| Share link (L14) | Project file, image, PDF |
| • Transit reach by frequency alone | One method that uses schedules |
| • Browsing a feed's raw files | The table shows its routes and stops |
| • Fare changes in Service Equity | Nothing. This would need a survey of riders |
| • An impact area drawn by hand | The app finds it from the two networks |
| • Ridership calibration files and premiums by type of service | Real counts and similar transit routes |
| Nine weighted demand factors (G5) | One demand figure |
| Editing trips, runtimes or blocks of a linked transit route | Edit them in the costing tool |
| Links between two version 3 projects | Link each one to the costing project |
| Trip Builder, Mitigation Needs, interlining groups, old sidebar | Nothing. These were already retired or turned off in version 2 |
