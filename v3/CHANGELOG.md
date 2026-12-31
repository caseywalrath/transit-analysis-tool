# Changelog

This page lists what has changed in version 3.

## Unreleased

Ridership Forecast adds a Frequency table for a single new bus route with an estimate from similar routes. Compare weekday boardings, revenue hours and cost per rider at four service levels.

Project format 26. **Shared rides** applies to public trips in Microtransit and Commingling. **Off** serves one booking at a time. **Short detours** starts new zones at a limit of half the direct ride time or five extra minutes, whichever is less. A tighter limit in Settings applies. **Long detours** uses the limit in Settings, initially half the direct time plus five extra minutes. On a ten-minute trip these choices allow zero, five and ten extra minutes. Existing zones with sharing enabled use Long detours. ADA bookings retain their own rules.

Trips per 1,000 people now applies to Anywhere zones in Microtransit and Commingling.

Project format 25. New projects start Saturday and Sunday requests at 60% and 50% of weekday demand for equal hours. This can change fleets and costs for Microtransit and public trips in Commingling. Evidence favors large seven-day systems. ADA demand follows its own rules. Older projects retain their settings, including the former 35% and 25% defaults.

Microtransit shows requests, vehicles in service, average wait, served and unserved for a weekday or the first available weekend day. Only active zones contribute. Wait is weighted by riders picked up. Annual productivity and cost per ride use completed rides. Average speed is now called Driving speed.

### Microtransit and Commingling

- Microtransit shows **Weekday requests**, including unserved requests. The Days table shows **After closing (hours)** for the fleet. Cost and productivity calculations are unchanged.
- Microtransit geographic exports now use `weekday_requests_low`, `weekday_requests_typical` and `weekday_requests_high` in place of the corresponding `weekday_trips_` fields. Hexagons use `requests` and `requests_per_sq_mile` in place of `trips` and `trips_per_sq_mile`.
- The app simulates three to ten days per case based on daily requests. **Method and sources** shows how many it used. Unlocked results refresh. Fleet size, waits, sharing and costs can change. The first day used for replay stays the same. In 14 reference zones, only DART Connect changed fleet size, from two to three vehicles.

### Ridership Forecast

- A single route comparison now shows the existing and proposed one-way run time and the difference. The table shows the times for each paired route. A loop shows one circuit. Ridership estimates are unchanged.
- The table shows cost per added rider when weekday cost and typical boardings both increase. The total uses the net changes before rounding.
- Unlocked analyses refresh when the project opens. Older locked forecasts keep their results and omit times they did not record.

### Boarding counts

- Ridership Forecast warns when an existing bus route exceeds 150 weekday boardings per revenue hour. The warning includes similar routes used to estimate a new route. It leaves counts and estimates unchanged.
- A file with competing counts now asks which agency, season or reporting period to use. The app picks the agency when the project's feeds name just one and the file has it. With feeds from several agencies, it asks if only one of the names in the file matches. Clear count files still apply immediately. The table opens at weekday boardings.
- If two rows still give different counts for the same part of the same day, the app names the affected route or stop and skips the counts in that file. Repeated zeros are accepted.
- A route total and its stop counts can now share a file. For each type of day, the app uses the route count if there is one and otherwise adds the stops. A labeled total also takes precedence over the parts it covers. The app skips a route called **Total** and warns about overlapping subtotals.
- Existing counts stay as they were. If an earlier import included totals and detail, import the file again to correct the counts.

### Forecast layers

- The **Forecast** section shows how many residents and jobs the layer adds or removes in each year. The figures update when you change columns or switch between **Totals** and **Changes**. A blank means the file has no usable values for that measure.

### Routes and segments in one view

- **Market Analysis** has two views, **Places** and **Routes**. **Segments** is now a switch in Routes, **Show segments**. It is on in a new analysis.
- **Routes colors the map by rating.** Before, it colored transit routes by the residents and jobs that they reach. Those figures are still in the panel and the table.
- A selected route or segment shows why it has its rating. A bar has its residents and jobs per acre, with the densities where the ratings start.
- **Percentiles** compare a route or segment with the whole network. They do not change ratings. Networks of fewer than 10 routes have none. The table and exported files have the percentile of the density.
- With nothing selected, the panel shows how many routes, or route miles, have each rating. **Sort by** orders the list by number, density or scheduled frequency.
- Saved results are calculated again, except those that are locked. An analysis of a few routes takes longer the first time, because the app looks at the whole network for the percentiles.

### Ratings in Market Analysis

- **Results change for every project.** Market Analysis now counts homes and jobs together. Before, a place needed enough households or enough jobs, so places with some of both came out too low. The density is residents plus two for each job, per acre.
- **Supported service** replaces Supported frequency. Places, transit routes and segments are rated **High**, **Medium**, **Low** or **Very low**. In **Settings**, each rating has its density and the minutes between trips that it stands for. High starts at 26 per acre and 15 minutes, Medium at 13 and 30, and Low at 6.5 and 60.
- **Tune to network** in Settings takes the densities from the transit routes in the project. **Reset** brings the usual ones back.
- **Segments** has the boardings at the stops of each segment, when the project has counts for stops.
- The tables have the density of each place, transit route and segment. In exported files, `supported` has the rating and replaces `supported_every`.
- The optional 10-minute level is gone. To use one, change the minutes and the density of High.
- Project files are version 24. Older versions of the app cannot open them. If you typed your own households and jobs per acre, they become one density: households times 2.2 or jobs times 2, whichever is lower. Saved results are calculated again, except those that are locked.

### Ridership and microtransit calculations

- A proposed branch can no longer count its original route a second time when a split has to be estimated as separate routes. This also holds when you set **Change of** for one of the branches, or when the result has only the branches.
- A zone with a wait target keeps that target even when a zone with a fixed fleet comes first. Productivity and cost per trip use completed rides in both modes and in combined results.
- Wait and sharing follow the riders who got a ride. Vehicles finish accepted rides after closing at the usual hourly rate, including in commingling comparisons. A zone with demand and no distinct trip ends now gives a warning.
- Count imports skip identified period totals and block exact duplicate rows. The warning names the rows. Repeated rows without riders are fine, and so are columns such as FY2025 Weekday Boardings. A future population or jobs total without a base no longer becomes growth on import. Check mappings and counts already saved in older projects.
- Unlocked results refresh under the new method when recalculated. No new settings.

### Segments of a route

- **Market Analysis** has a third view, **Segments**. It divides the transit routes that you choose into stretches with different ratings. The panel draws each route as a strip, and the map has the same colors. The table has the residents, jobs, rating, scheduled frequency and revenue hours of each segment.
- **Shortest segment** sets how short a stretch can be. It starts at 1 mile.

### Travel Times

- **Location** replaces **From** and **To**. **Direction** says whether people start at the location or travel to it. **Map** shows the area within a time or the minutes for each part of the map. Both maps now work in both directions.
- **Between** now takes polygons and microtransit zones as well as points and stops, with one list for where trips start and one for where they end. For areas, the panel has the shortest, median and longest trip, the time that nine in ten trips stay within, and the share that can be made in two hours.
- The map of **Between** has an arrow for each pair, colored by its travel time.
- A click on the map also works out the trip to a location, and not only from it.

### GTFS layers

- **Duplicate** in the menu of a GTFS layer makes a second layer on the same file. The original belongs to the existing network and the copy to the proposed one. Each has its own dates, networks and hidden routes, and the copy hardly uses more memory.
- A route of a layer can now be in neither network. Choose **None** under **Network** in the table.

### Service Levels

- With an area, **People** can show the residents and jobs as a percentage of everyone in the area.
- **Not near** can be selected, which shades the parts of the area without transit nearby.
- **None** replaces **Not at this time** for streets without a trip in the chosen part of the day.
- **People** and **Paratransit** wait for **Run** when the network is large. The setup panel shows how large the map is.

### Maps, lists and polygons

- **Area Profile** and **Service Equity** have **Show as**, with hexagons, census areas and polygons.
- A selected polygon has a handle in its middle that moves all of it. Dragging the border no longer adds a point.
- Long lists with checkboxes have **Select all** and **Select none**. During a search, they act on what was found.
- A click anywhere in a row of a panel's table selects it.
- **Everywhere** is now **Entire network** or **Entire project**, and **1 mi around the project** is **Entire project + 1 mi**. **Within** for routes in Market Analysis is **One-seat trip up to**.
- **Commingling** is now the fourth view of **Paratransit**. It can be chosen once there is a microtransit zone.

### Results from before

- Results that were saved before are calculated again when a project opens.
- Project files are now version 23. A copy of the app from before cannot open them.

### Service Levels and Market Analysis take in two other analyses

- **Service Levels** now has three buttons at the top. **People** is the former Transit Coverage. **Streets** is the map of service on each street, and **Corridors** has the service along lines that you draw. The transit routes, the area, the measure, the day and the time stay when you change from one to another.
- **People** can go by every measure and not only frequency. For example, it can count the residents and jobs near transit that runs for at least 16 hours a day.
- Residents and jobs are only in **People**, and revenue hours and miles are only in **Streets**. Before, two analyses had the same table of residents and jobs.
- **Market Analysis** now has two buttons at the top. **Places** is the map as before, and **Routes** is the former Route Access.
- **The frequency of a transit route is now the same in every table.** It is the average of both directions in the part of the day that you chose. Before, Transit Coverage, Route Access and Service Levels each had a rule of their own, so some routes had two or three different frequencies. The counts of residents and jobs and all costs stay the same.
- **Routes** and **Not near transit** in Market Analysis now start with midday, as Service Levels does. You can still choose the best frequency of the day.
- Frequency that density allows now says **Supports every 15 min**. Tables of routes have **Scheduled** beside **Supported**, and **Residents reached** and **Jobs reached** for the people and jobs along a ride.
- The darkest color is now the best service for every measure, also for the span and for the first and last trip.
- Saved results open as before, under their names. Searching for “coverage” finds Service Levels.

### Travel Times and Travelshed are one analysis

- **Travel Times** now also has the former Travelshed, under **Location**, and the former Job Access, under **Jobs**. The places, the day and the transit routes stay when you change from one to another.
- **On foot** and **Transit** are two buttons that can be on together.
- Saved results open as before. Their names follow the new wording unless you typed your own.

### Commute Flows

- **Commute Flows** now opens with **Into**, **Out of** and **Between**. They replace **Where workers live**, **Where residents work** and **Connections**.
- **Location** replaces the area. **Between** has one list in which you can mix cities, counties and polygons. A county can count as one place or as all of its cities.
- The numbers now count workers and not jobs. Each worker counts once, with their main job. Totals are 6% to 8% lower than before for Salt Lake City, Denver and Aurora, and shares between places stay within 0.3 percentage points.
- **Share of its workers** says how much of a place's workers a flow is, in the panel, in the table and when you point at an arrow.
- For a city, the panel also has the share who work in their own city from the American Community Survey, with its margin of error.
- The map draws the 10 largest arrows, and a slider shows up to 50. Arrows end inside the borders of a place and not at its center. Smaller flows are lighter, and pointing at one fades the others.
- **Transit** replaces **Lines**, with **All**, **With** and **Without** a transit trip.
- The map moves to a location that you choose by name.

### Paratransit and the ADA service area are one analysis

- **Paratransit** now has three views. **Area** is the former ADA Service Area, with its timeline and list of routes. **Demand** maps who is inside. **Cost** has the trips, hours, vehicles and cost. All three use the same routes, distance and rules.
- With an existing and a proposed network, **Change** shows for what is gained, kept and lost the residents, those with difficulty walking, with a disability, and 65 and over, and the jobs. With your agency's trips per year, it also estimates the trips.
- Click a gained or lost piece to see who is there and which routes cause it.
- **Compared with** sets a second distance beside the first, for example 1.5 miles and 0.75.

### Market Analysis

- The area now has one block. Turn on **Entire project**, or choose routes, places and study areas under **Around**. **Distance** is a straight line in miles or a walk along streets in minutes, with a slider. Before, the distance was fixed at 1 mile or that of each buffer.
- **Separate areas** gives each place an area with totals of its own. It replaces **Walksheds**. Saved results with walksheds open with the same places and distance. They are no longer cut at the edge of another study area, so some of their totals grow.
- **Cell size** and the choice of census areas are directly below **Show as**.

### Stop Analysis

- **Transfer routes** was too low whenever a result was about some transit routes only. With one route, it was always zero. It now counts every transit route of the network. Results with all routes stay the same.
- **Stops** lists only the stops of the transit routes that you chose.

### Microtransit

- A zone has an **Estimate** button beside the empty field, which runs the analysis for that zone.
- **Shared trips** shows the share of riders who have someone else on board for some of the way. Sharing was already part of the vehicles and of the trips per revenue hour. Turn off **Shared rides** in a zone to see what it takes without sharing.
- **Simulated weekday** now takes 7.5 seconds. Its button is in a bar at the bottom of the map, with the clock and the progress of the day.

### Controls

- Short choices are now buttons, switches or sliders in place of dropdowns. **Network** and **Day** are buttons in every panel, so a comparison of existing and proposed is easier to find.
- **Add point** is the same icon everywhere, at the right of the field.

### Opening analyses

- **Analyze** now goes back to your last result of that kind when nothing else is selected. Select something different to start a new one. **New** in the panel always starts another.
- The setup panel of an analysis now asks for the main choices of that analysis before it runs. Commute Flows asks what to show, between what and where. Travel Times and Travelshed ask for the day and time. Microtransit asks for the hours, the vehicles or the target wait, and where trips go. The rest stays in the settings of the result.
- **Add point** is now also in the list of places in Travelshed and Travel Times, before and after they run.

### Transfers and stops

- **Stop Analysis** has a new view, **Transfers**, under **Show**. It finds every place where riders can change between transit routes, how long they wait there, and each connection with its walk. Stops within 330 feet of each other count as one place, and you can change that distance.
- The same view marks where two transit routes cross and riders cannot change within half a mile. It says how far away the nearest transfer is.
- For one transit route, the list has its transfer places in the order that the route reaches them.
- Click a stop, in a result or on the map, to see the distance to the stop before and after it on each route and in each direction. If the route is more than 10% longer than the straight line, the distance along the route shows as well. The panel also lists the nearest other stops with their routes, and the routes within transfer distance.
- Every analysis now uses the same distance for a transfer, the walk to transfer in Settings. It is a quarter mile of walking, or about 1,015 feet in a straight line. Before, Stop Analysis counted nearby routes within 1,320 feet and showed waits within 660 feet, so its numbers change slightly. Route sheets use the new distance as well.

### Commute Flows as arrows

- Every view of **Commute Flows** can now draw commutes as arrows between places. **Lines** sets what their width stands for: **All commutes**, those **Without a transit trip**, or those **With a transit trip**. **Where residents work** and **Where workers live** draw the arrows over the map of jobs by tract.
- **Connections** can show all commutes without a transit network and without the wait for one. A large region takes a few seconds.
- **City** shows only the arrows from one city and to it, each way in its own color. The panel adds how many people live there and work elsewhere, work there and live elsewhere, or do both there. You can also click a city on the map.
- Under **Area**, you can now choose a city or county by name, or the area around the network. A project no longer needs a polygon before you can run the analysis.

### Travelshed trips

- With a Travelshed by transit open, click a place on the map to see how someone gets there: the walk, the wait and each ride, with the routes and stops. The map draws the trip. **Travel time** is a typical departure in the period you chose, and **Range** shows how much it changes from one departure to the next.
- When two networks are compared, the panel also has the travel time on the existing one.
- A Travelshed by transit can now go up to 120 minutes. Before, the most was 90.

### Longest first wait

- **Travelshed**, **Travel Times** and **Connections** in Commute Flows now count at most 10 minutes of the wait before the first ride. Riders who know that a train leaves once an hour do not arrive at the station half an hour early. Before, the typical wait was half of the time between trips, however long that was.
- Places that depend on infrequent service are now closer in travel time, so most travelsheds by transit are larger. Waits for transfers still count in full. If the next departure is more than an hour away, the whole wait counts as before.
- The new setting is **Longest first wait** under **Transit trip assumptions** in Settings. Clear it to count the whole wait, for example when you compare frequencies.
- The trip to a place that you click in a Travelshed follows the same rule, and **Leaves** is when the rider actually leaves.

### Stops where riders cannot get on or off

- The analyses now follow the boarding and alighting restrictions of a GTFS feed. An operator relief point, a layover or a garage no longer counts as a stop, and it is no longer on the map. Riders on an express route can only get on and off where the feed says so.
- This changes travel times, transfers, frequency, stop counts and coverage slightly for feeds with such stops. Results are worked out again when you open a project. Run times, revenue hours and distances stay the same.

### Numbers above the limit

- A number above what a field allows now becomes the highest number allowed. Before, the field kept the first digits, so typing 120 with a limit of 90 left 12.

### Corridors in Service Levels

- **Corridors** in Service Levels takes one or more lines that you drew along a street. For each direction, the panel shows the frequency of all routes together, the best and worst stretch, the first and last trip, the span and the trips. It lists every route on the corridor and how far it runs along it.
- With the measure **Frequency target**, the panel also shows how much of the corridor meets the target.
- You can also select a line first and then choose **Service Levels**. The map, the streets and the revenue hours are then only about the corridor.
- The table of streets can now show the name of each street, so you can search for one. Names are on for a corridor or an area. For a whole network, turn on **Street names** under **Analysis settings**. A large region takes about half a minute longer the first time.

### Microtransit

- **Vehicles in service** and **Target wait** now stand side by side, and each follows from the other. Type a wait, and the vehicles show how many it takes. Type a number of vehicles, and the wait shows what riders can expect. "Average wait" was renamed **Target wait** where you set it, and "In service" is now **Vehicles in service**.
- With a number of vehicles that you set, the result also shows the share of trips served. It warns you when that is below 95% in the typical case. The cost per trip then counts only the trips that are served.
- **Trips** sets where riders can go: **Anywhere**, **To or from hubs**, or **Between set points**. A zone can now have several hubs, up to a mile outside its edge. A hub just outside a zone was left out before and now counts, so the figures of such a zone change.
- For the last two, we found no published number of trips. Type your own under **Trips per 1,000 people**. Until you do, the app uses the rate for trips anywhere and says so.
- **Simulated weekday** plays one of the simulated days on the map in about 5 seconds. Each straight line is one trip, drawn from its pickup. The map then goes back to the result.
- The settings of a microtransit zone are folded until an analysis uses the zone, so a map that only shows a planned zone does not ask for them.

### Microtransit zones

- A polygon can now be a **microtransit zone**, as a line can be a transit route. Turn on **Microtransit zone** in its details, or in the bar of the Polygon tool before you draw it. Select several polygons to change them together.
- A zone has its own hours, average wait, hub, rate per hour and minimum vehicles. You enter them once, and **Microtransit** and **Commingling** both use them.
- Zones have their own section in the project list, **Microtransit zones**.
- **Microtransit** starts with every zone in the project and can now compare zones that run at different hours or cost different amounts. The panel lists the hours and wait of each zone. Choose them to open the zone.
- Polygons that are not zones work as before, with the settings of the analysis. When you make one a zone, it takes over the settings of an analysis that already uses it, so the figures stay the same.
- Project files are now version 20. The app before this one cannot open them.

### Area Profile over time

- **Area Profile** has a new row, **Period**. It starts at **Latest**, and nothing changes there. **Over time** shows how the same figures changed since 2010.
- A timeline along the bottom of the map has a bar for each period. Census figures have three: 2010–14, 2015–19 and 2020–24. Jobs have every year since 2010. Click a figure in the panel to see it on the map and the timeline.
- **Level** shows one period, with the same colors for every period. **Change** compares any two periods. Hexagons where the change is small or within the margin of error are gray.
- The panel shows the first period, the chosen one and the change. **Unclear** marks a change within the margin of error. Incomes are adjusted for inflation.
- The table has every period with its numbers and margins of error, and jobs by year. Exports have every figure of each hexagon.
- The [method](docs/methods/change-over-time.md) explains how the app compares surveys whose census areas are different.
- Undo now also works right after you move a slider or a timeline.

### Commute Flows

- **Commute Flows** is a new analysis under **Market and Ridership**. For a study area or polygon, it shows where the residents work and where the people who work there live.
- The panel has the share of residents' jobs that are in the area, the totals, the share who work from home and the places, with the most jobs first. The table also lists every census tract on the map.
- **Connections**, under **Show**, finds the commutes that have no transit trip. It compares the cities of an area, or polygons that you choose. It shows how many commutes have a trip within 60 minutes, how many transfers they need, and whether the others lack a stop or a faster trip. You can change the time limit.
- The map of Connections draws the largest gaps as lines from home to work. When you choose a line, dashes run along it toward work and the other lines fade back. With two networks, **Compare** shows how many commutes gain or lose a trip.
- The figures are jobs by home and workplace from the Census Bureau, the source of OnTheMap. They are not trips or riders. Fewer than 50 jobs are shown as <50, and other numbers have two digits. The [method](docs/methods/commute-flows.md) has the details.
- Every result has a new way to set its classes, **Geometric**, under **Appearance**. It suits maps where a few areas have far more than the rest.
- Project files are now version 17. The app before this one cannot open them.

### Search

- Search now finds analyses, commands and settings as well as what is in your project. Settings show their current values, and choosing one opens Settings at that field.
- It understands planners' words. "Fleet" finds Operating Cost, and "Title VI" finds Service Equity.
- It finds the figures in your results, such as "residents" or "fleet", with the name of the result each one is from. Comparisons show both networks, and a dot marks a result that is out of date.
- It finds stops in GTFS feeds by name or code, and values in the tables of your layers. Choosing a value selects every shape that has it.
- It finds the 19 kinds of OpenStreetMap places. Choosing one opens the panel with that kind ticked.
- **Search places** also lists transit agencies that publish a GTFS feed. Choosing one moves the map there and shows its feeds.
- **Enter chooses the first row.** Before, Enter always searched for a place. It still does when nothing else matches. Ctrl + Enter always searches for places.
- Click the empty box to see **Recent**, what you used in the last four weeks, and **Used before**, what you have not used since. This starts empty, and it stays in your browser.
- Ctrl + K opens Search, as / and Ctrl + F do.

### Service Levels

- The **Revenue service** table has a total row. In a comparison, **Not at this time** now also counts streets where only the other network runs at the chosen time. Their hours were missing before.

### Schedules, pop-ups and warnings

- The details of a transit route show one schedule timeline for each kind of day. It combines all directions and averages their trips per hour, so a copied route no longer reads "Mixed". If you edit the timeline, each direction and pattern keeps its part of the trips. You can no longer give each direction its own schedule in the panel. Existing ones are kept until you edit that day.
- A route with several patterns starts at **All patterns**. Choose one to see or change its own timeline.
- Frequencies are whole minutes everywhere. The number of trips in a copied route stays exact.
- The timetable of a feed's route now shows the average of both directions, in the panel, the table and print. Before, it showed the direction with the most trips. The run time in the panel is now the same average that a copy uses.
- Nothing freezes the screen anymore. **Add study area**, **Method and sources**, **GTFS** export settings and the questions about deleting or converting a study area open beside the map. **Compare study areas** opens under it. You can choose existing polygons for a study area on the map.
- **With a disability** and **Difficulty walking** have a yellow warning icon when the project uses block groups, because the census publishes them only for tracts. Method and print say so too.
- **Break in service** is now **Out-of-service gap**. It works as before: it applies only when trips resume later.

### The map

- The first click on a result, layer or timetable selects all of it. The next click selects the hexagon, census area or transit route under the pointer. Click it again or press Esc to go back.
- A small bar under **Select** has a pointer and a box. With a result selected, the box picks the hexagons or census areas inside it and the panel adds up their figures.
- Only the legend of the result or layer selected last shows. **Keep legend open** in the right-click menu keeps others, and an x closes one. Projects from before open with every legend kept open.
- Double-click a row in the list to zoom to it. Use F2, the right-click menu or the details panel to rename.
- Text on the map has **Scale with map**, which makes it grow and shrink as you zoom.
- Project files are now version 16. The app before this one cannot open them.

### The list, panels and menus

- **Network** is now two boxes, **Existing** and **Proposed**, and **ADA paratransit** is a switch. Both also work for several transit routes of a feed at once.
- The table has an **All routes** tab with the drawn transit routes and those of every feed. Mode, network and ADA paratransit can be edited there.
- A GTFS feed has a **Timetable** tab in the table. Each row is a trip of one transit route, with its times at the timepoints across the top. Choose the day, direction and pattern, or show all stops. **Export** saves it as a CSV file.
- The list always shows its five headings, each with a + to add something.
- Layers from OpenStreetMap open in the list. Each named place can be found, selected and hidden.
- The right-click menu is shorter. The analyses are under **Analyze**, and changes to a line are under **Edit path**. **Locked** and **Selectable** are now in the details panel, and **Group**, **Refresh** and **Duplicate to study area** are in its ⋯ menu.

### Thresholds, standards and buffers

- **Supported frequency** has **Values from**, with published densities to choose from: the Rhode Island standards that the app has always used, the Rhode Island market review and the Fort Worth market study. A button fills in the 10-minute tier with 21 households or 25 jobs per acre. Existing projects keep their numbers.
- A class of **Standards** can be limited to some modes, such as BRT. A transit route starts in a class for its own mode.
- A line that is not a transit route has a **Buffer**, as a point does, with residents, jobs and area. It starts at the project's distance for points, which Area Profile already used for lines.
- Market Analysis of points and lines starts from their buffers instead of 1 mile. **Within 1 mi of** is still there, and existing results do not change.
- **Replaces** can hold several timetable routes, and several routes can replace the same one. Operating Cost and Service Equity then compare the group as a whole, in a row above its routes. Ridership Forecast estimates the group as one route. Before, only the first new route was compared with the old one and the others counted as new.
- How a distance is measured is now three icons: straight-line miles, walking miles and walking minutes. The unit is beside the number.

### Service Levels and Stop Analysis

- **Service Levels** lists the residents and jobs near each class, and the revenue hours and miles that run on its streets. Each person counts once, in the best class near them.
- **By hour** in Service Levels is a chart of the miles of street with service in each hour of the day, by class of frequency.
- The table of Service Levels has two more tabs. **Transit routes** has the frequency, first and last trip, span, trips, revenue hours and revenue miles of each route. **By hour** has the numbers of the chart.
- Service Levels can be limited to an **Area**, such as a study area. New results start with the current study area.
- **Color by** in Stop Analysis shows trips, spacing or transfers on the map. Spacing marks stops that are close to the next one or far apart, and you can set both distances. Transfers counts the other transit routes within the walk to transfer.

### Map, panels and names

- The analysis that you select is drawn on top of the others, which fade while it is selected. It stays on top while its legend is the one that shows. Before, a newer analysis could cover an older one even when the older one was selected.
- **Open legend** replaces **Keep legend open** in the right-click menu. It appears only when the legend is not on the map. The legend then stays open beside the others until you close it.
- The table opens when you click anywhere on its bar, or when you drag the bar up. The bar also has a handle in the middle, like the left panel.
- **Measure** can show **Miles** or **Feet**, and the app remembers your choice.
- The choice between pointer and box appears when you click **Select**, and goes away once you have chosen or clicked elsewhere. The **Select** button shows a box while dragging draws one.
- In **Market Analysis** and **Travel Times**, the area can be **1 mi around chosen places**. Market Analysis also has **Buffers of chosen places**. The places are in a row of their own, **Places and routes**, and **Buffer distance** shows how far the buffers reach.
- In **Transit Coverage**, "Groups" is now **Equity populations**. In **Stop Analysis**, "Combine within" is now **Near threshold** and "Far apart over" is now **Far threshold**. The links to the guides now read **Transit Coverage Guide** and so on.
- The menus of the + buttons in the left panel have their normal size again.
- A long route number, such as MetroRide, no longer covers the figures beside it. Hold the pointer over it to see the full name.

### Reading results

- **Uncertain census figures are colored.** A figure with medium reliability is amber, and one with low reliability is a stronger amber. Hover over it to see the margin of error and the level. Figures with high reliability look as before. The limits are listed in **Method and sources**.
- **Service Equity** has **Show on map**. Choose the hexagons where the share of minority residents, or of low-income residents, is at or above the average near the network. The colors and the figures in the panel stay the same.
- **Stop Analysis** shows one stop in the panel. Select the result, then click a stop. The panel lists its transit routes with the distance from the last stop and to the next one, its trips and frequency, and the transfers there and at nearby stops.
- **Service Levels** says how far from bus stops and rail stations it counts residents and jobs. Click the distance to change it in Settings.
- **ADA Service Area** shows which transit routes make each part of the area. Select the result, then click a place in the area. The map highlights the transit routes there with their buffers, and the panel lists them with their hours. Click one in the list to see it alone, with its hours on each type of day. In a filled gap, you see the transit routes around it.
- **Span now ends when the last trip ends.** Before, Service Equity and the table of transit routes in Service Levels measured to the start of the last trip. Spans are longer by the length of that trip. This can change which routes count as a major change, but only if you test the span. The first and last trip on a street still go by when a vehicle passes.

### Travelshed

- **Travelshed** now asks how people travel and for how many minutes before it runs, also when a point is selected. From a point's own menu it still runs at once.
- **Travel** has a third choice, **Transit**. It shows only the places that a ride reaches, with the walks to and from the stops in the travel time. **On foot and transit** also has what is as near on foot, as before.
- Without a point, the setup has **Add point**. It starts the Point tool, and the setup comes back with the new point. You can also open Travelshed in an empty project now.
- Without a transit route, the setup has **Add GTFS feed** and **Draw transit route**, and Run stays off until there is a route.
- A travelshed by transit that loses its transit routes shows a warning. Before, it showed the area on foot without saying so. There is also a warning when no ride leaves in time from one of the places.
- With several places, you can choose one travelshed. Select the result, then click its area on the map or its row in the table. The map outlines each of its time limits and fades the others, and the panel has its own residents, jobs and area. Where several overlap, another click at the same spot goes to the next one. This works for up to 100 places. Run a travelshed from before again to use it.
- Project files are now version 18. The app before this one cannot open them.

### Side panel

- You can widen the panel on the right by dragging its left edge. The app remembers the width, and a double-click on the edge brings back the usual one.
- Lists of transit routes, trips, places and transfers now show every row and scroll. Before, they stopped after 6 to 12 rows. The link below a list is now called **Open Table**.
- You can click a class in the panel, such as **Every 15 min**, to show only that class on the map. It works like the same row of the legend. Click it again to show everything.
- **Stop Analysis** has two new lists, **Distance to next stop** and **Other transit routes nearby**, with the number of stops in each class. A click on a class colors the map by that figure and shows only those stops.
- Every titled section of a result can be closed. The app remembers which ones you closed for each analysis.
- The browser's **Back** closes the panel that you opened last, such as **Method and sources** or **Settings**. When such a panel covers the details, a back arrow takes the place of the X.

### Memory and speed

- **Market Analysis** of a whole regional feed no longer runs out of memory and crashes the tab. With about 7,500 stops it now takes seconds. Other analyses that join many areas gain as well, and the figures stay the same.
- A map around more than about 300 square miles of transit routes waits for **Run**, and the panel says about how large it is.
- **Stop** now ends a calculation that is stuck in one long step. A smaller analysis no longer waits behind a large one that you left.
- After a crash, the calculation that was running waits for **Run** when the page loads again.
- The app keeps feeds, jobs files and census tables open for calculations up to a size in megabytes, which is lower on devices with little memory. Before, it kept three feeds whatever their size, and every jobs file and census table. What was used longest ago goes first and is read again from the browser when it is needed.
- About 20 seconds after you remove a layer or feed, the app gives its memory back. **Undo** still brings it back.
- A tab in the background finishes the calculation it is on and any that you started with **Run**. Other results wait until you return to the tab.
- A map with more than about 10,000 hexagons in its area waits for **Run**. The panel says how many hexagons there are and offers a larger size. Nothing covers the screen.

### Tooltips and guide

- Hover over the name of a setting to read what it does and which analyses use it. The same works for the inputs of a result that need a word, such as **Cell size** and **Apportion by**.
- Every result links to a new guide to the analyses. It has an entry for each one, with what you can decide with it and where it stops being reliable.
- **Demand** in Market Analysis is now **Transit demand**.

### Names and display

- **Allocation** and **Partly inside** are both called **Apportion by**, with the choices **Residents**, **Land area** and **Entire area**.
- In **Add**, Timetables is now **GTFS feed**, File is **Data file** and Places is **OpenStreetMap data**. In the list, Results is now **Analyses**.
- In Settings, Near is now **Buffers**, Trips by transit is **Transit trip assumptions**, Parts of the day is **Service bands**, Census is **Census data** and Spare vehicles is **Spare ratio**.
- A transit route runs **One way**, **Both ways, same path** or **Both ways, different paths**.
- An analysis without an area is **Everywhere** instead of Unbounded.
- The left panel slides in and out, as the right one does.
- A measurement is a dark dashed line with a tick at each corner, so it does not look like a line that you draw.

### Study areas

- A project can have several study areas. Results are listed under their area, and each one keeps its own boundary. You can copy a result to another area.
- **Compare study areas** shows size, residents, jobs and density side by side. It can also run Area Profile or Transit Coverage for every area with the same settings. You can export the table as CSV.
- Deleting a study area keeps its results by default. The area becomes a plain polygon. You can also move the results or delete them.

### Analyses

- **Analyze** groups the analyses by Population and Equity, Access, Market and Ridership, Operations and Demand Response. Some have new names: Travelshed, Route Access, Market Analysis, Service Levels, Ridership Forecast and Stop Analysis.
- An analysis from the **Analyze** menu runs right away, from your selection or the entire network. Travel Times asks what you want to know first. Travelshed asks if no point or stop is selected. Area Profile asks if you have no selection and no study area.
- Right-click something and choose Travel Times to calculate it right away.
- Settings and appearance are folded below the answer. A line shows the main settings while they are closed.
- Market Analysis and Travel Times can use hexagons, census areas or your own polygons. Market Analysis can also use walksheds.
- Area Profile maps percentages or estimated numbers, and exports both.
- Transit Coverage shows totals by frequency or cumulative.
- Service Levels adds first and last trip, span, hours with trips, trips per day, days of service and a frequency target. Where trips run both ways, it uses the worse direction for first trip, last trip, span and hours with trips.
- Travel Times shows how many minutes, or how many jobs, at least 10%, 50% and 90% of residents have.
- Service Equity summarizes the change for each group and for other residents beside the project's limit.
- Supported frequency can include a 10-minute level. You enter its limits yourself.

### ADA Service Area

- **ADA Service Area** is a new analysis. It shows where the fixed-route network requires complementary paratransit, with square miles, residents, residents with a disability, residents 65 and over, and jobs.
- The area covers every transit route that runs in the weekday peaks. You can use all service hours instead. Compare shows what a proposed network gains and loses.
- Each transit route shows the area and residents that only it covers.
- A timeline shows the area in service at any time of a weekday, Saturday or Sunday, with its residents and jobs and its share of the peak extent. In Compare, it shows what is gained, kept and lost at that time. It also works in Present, and a print says the day and time.
- The table **By time** lists the area, residents and transit routes for every part of the day. Shape exports have an area for each of them.
- **ADA paratransit** is a new property of transit routes, drawn or in a timetable. Commuter rail starts as exempt, and all others start as required. You can change it in the result, in the details of a transit route or in the table.
- Two color ramps are new: magenta and gold.
- Project files have a new version. Version 3 can still open older files, but an older copy of the app cannot open a file saved now.

### Paratransit

- **Paratransit** is a new analysis under **Demand Response**. It estimates trips, revenue hours, cost, trips per revenue hour and peak vehicles when the network or the distance served changes.
- It starts from the agency's own figures, which you type in the new **Paratransit** section of Settings. Trips per year are required. National medians for 2025 stand in for the others.
- Low, Typical and High show the range. You can change it in Settings under **Paratransit demand**. The [method](docs/methods/paratransit.md) explains the formulas, the sources and the limits.
- A scenario can use another network, fewer transit routes or a distance up to 3 miles. It can keep serving current riders.
- The map shows paratransit trips per square mile. Without trips per year, it shows residents with difficulty walking.
- **Area Profile** has a new row, Difficulty walking.

### Microtransit

- **Microtransit** is a new analysis under **Demand Response**. It estimates weekday trips, vehicles, revenue hours, cost and cost per trip for one or more on-demand zones. Any polygon or study area can be a zone.
- You choose the hours for each type of day and the average wait. The app simulates days of service to find the vehicles.
- Low, Typical and High show the range. A table shows what one vehicle fewer or more would do to the wait and the cost.
- The map shows weekday trips per square mile. The table has one row for each zone, and a total.
- Two new sections of Settings hold the assumptions: **Microtransit demand** and **Demand-response vehicles**. The [method](docs/methods/microtransit.md) explains the formulas, the sources and the limits.

### Commingling

- **Commingling** is a new analysis under **Demand Response**. It compares a microtransit zone and ADA paratransit on separate vehicles with both on the same vehicles.
- It estimates the ADA trips inside the zone from the agency's trips per year. You can type a count in their place.
- It shows the break-even, which is the share of paratransit hours that has to be saved for the same cost, and the change in cost at 50%, 75% and 100%.
- Settings has a new section, **Commingling**. The [method](docs/methods/commingling.md) explains the formulas, the sources and the limits.
- Project files have a new version again. An older copy of the app cannot open a file saved now.

### Numbers that change

- **Market Analysis and Travel Times count only people and jobs inside the study area.** Before, hexagons at the edge also counted people outside it. Totals are lower and now match the study area.
- **People in poverty are now counted the same way everywhere.** Market Analysis, Service Equity and Travel Times counted slightly too many in areas with dormitories. They now match Area Profile and Transit Coverage.
- **Households in Area Profile and Transit Coverage** are now placed by where homes are, as in Market Analysis. This also applies to vehicles, income, housing and other figures about households. The counts change slightly where the boundary cuts through a census area.
- Results are calculated again when you open a project. A locked result keeps its figures, because it no longer updates.

### Map

- A button beside the zoom controls shows all routes, one network, or the routes removed and added. The legend explains the colors.
- Maps have new color palettes. The colors of results in your existing projects may change.
- You can select things underneath others, lock things, and make things unselectable on the map.

### Look and feel

- **Maps have their own colors on the dark base map.** The most important class is now the lightest, so it stands out. Before, frequent service nearly disappeared in the dark. The legend, bars, tables and schedules match. Maps on a light base map have not changed.
- The page opens with its frame in your theme, not with a white page.
- Menus, dialogs, the details and the table open with a short movement. If your system is set to reduce motion, they do not move.
- A figure that changes lights up for a moment. A first answer fades in on the map.
- Long names in the details wrap onto more lines. Figures line up at the right edge.
- The legend folds its parts when several results show. Click a title to open one.
- **Export** shows progress for large files, and a check mark when the file is ready.

### Speed

- Going back to an earlier setting shows its answer at once.
- The census figures of a study area download before you run an analysis, unless the area is very large.
- Job counts and cross streets stay in your browser for 30 days.
- The app asks your browser to keep your saved projects when it runs low on space. Firefox asks you to confirm this.

### Projects

- Projects are saved in a new format. Version 3.0.0 cannot open them. When you open an older project, the app offers to save a backup first.
- Each category in Settings links to its entry in the settings guide.

## 3.0.0

### New address

- Version 3 is now at the main address, https://caseywalrath.github.io/transit-analysis-tool/. The address of the preview takes you there.
- Version 2 is now at https://caseywalrath.github.io/transit-analysis-tool/v2/. Your last session is still there. Share links made with version 2 open in version 2.
- Projects you made in the preview are still there, as long as you use the same browser.

### Analyses

- **Area profile** shows who lives and works around any feature or transit route. It covers income, vehicles, age, race, language, housing and commuting. You can color the map by any of these figures.
- Area profile has nine more figures. They are households with one vehicle, people aged 18 to 24, single parents, homes without internet, large apartment buildings, commuters who leave before 6 AM, commutes of 45 minutes or more, low-wage jobs, and jobs in retail, health care and education.
- Area profile can include the whole length of a transit route, or only the areas around its stops.
- **Coverage** shows the share of residents, jobs and five groups of people who are near transit. It also shows how often transit comes at any time of day.
- **Reach** shows how far people can travel from one or more points. You can set up to three travel times. Trips can be on foot or by transit.
- **Travel times** has three uses. It can show the time between places, the time to one place from everywhere, or the number of jobs people can reach within a time limit. It also shows the average number of jobs within reach for all residents and for four groups.
- **Demand map** shows the likely number of transit riders per acre. It uses residents, the vehicles they have at home, and jobs. The map is made of hexagons.
- The Demand map can also show the transit frequency that each area could support, or its residents, jobs, households or any of four groups. It opens on supported frequency.
- The Demand map can leave out areas that are already near transit. It can also show only **Underserved** areas. These have half the trips they could support, or fewer.
- **Route reach** replaces Route scores. It shows how many residents and jobs each route connects within 45 minutes. You can change the time limit. Every route is treated as if it ran every 15 minutes, so that you can compare them fairly. The app also shows how often each route really runs, and how often it could run given the homes and jobs nearby. Projects that used Route scores now open with Route reach.
- **Frequency** shows how often transit runs on each street. It combines the trips of all routes on that street.
- **Service and cost** shows trips, vehicles, hours and cost. It now includes the fleet with spare vehicles. If at least four routes have ridership counts, it also shows a chart of riders per hour against frequency.
- **Stops** shows the trips, frequency and spacing at each stop. It points out stops that could be combined. For the stops you choose, it shows how long transfers take.
- **Service equity** shows who gains or loses service when a network changes. It compares minority and low-income residents with other residents. You set your agency's own limit in Settings. The app then shows whether the change is over or within the limit, and which route changes are major. For a single network, it shows the trips near each group. Read [the method](docs/methods/service-equity.md).
- **Ridership** estimates weekday riders for a changed or new route, and the cost of each rider. It gives a conservative, a typical and an optimistic scenario. It needs real ridership counts. For a changed route, it uses the change in trips, speed and people nearby. For a new route, it uses the most similar routes that have counts. You can leave out any of those routes. Read [the method](docs/methods/ridership.md).
- **Forecasts** let you study future years. Add a layer with residents or jobs by year. It can use any agency's zones, or a table by census area. Every analysis that counts residents or jobs then lets you choose a year.

### Compare a proposal with today

- You can compare a proposal with the service that runs today. Each route can be Existing, Proposed or both. Set this in the route's details, or for many routes at once in the table.
- If you copy a route from a timetable, the copy is marked as proposed and the original as existing.
- Once the two networks differ, most analyses let you choose Proposed, Existing or Compare. This works in Coverage, Reach, Frequency, Travel times, Service and cost, the Demand map and Service equity.
- With Compare, maps show what people gain and lose. Panels and tables show both networks and the change.
- The table shows which existing route each proposed route replaces. You can correct this.

### Costing tool

- The two tools can now share a project. In the costing tool, **Open in analysis tool** opens a baseline and a proposal here as one project. The trips, hours and cost come with it.
- A link icon next to the project's name shows what is missing or has changed in the costing tool. **Update** brings in the changes. You can undo it.
- **Send** passes your changes to the costing tool, where you review them. It sends the differences between your copies and the originals, and any routes that the costing tool does not have. The next **Update** replaces your copy with the updated original.
- **Costing tool** in the Export menu opens the costing tool with your routes, their trips and the days per year. You do not need to save a file. It uses the selected routes, or all visible routes. The two projects are linked after you import the routes. The first **Update** brings the routes back as timetables, with their riders, class and network.

### Transit routes and timetables

- Add an agency's GTFS timetable by dropping the file on the window. The app shows its routes and stops on the map, with their hours, trips and frequency. You choose the dates. You can have several timetables open at once.
- In the list, a timetable opens like a group. You can select, hide or search for its routes.
- **Edit a copy** turns a timetable route into one you can edit. The copy has the same paths, stops and trips. It replaces the original on the map until you clear **Replaces**. If the trips are evenly spaced, the copy keeps the exact minutes between them.
- Every analysis can use drawn routes and timetable routes together.
- You can add average ridership for routes and stops, by type of day. Type it, paste it or add it from a CSV file. The app then shows riders per hour and cost per rider.
- **Standards** in Settings holds your minimum frequency, hours and riders per hour for each class of route. The table shows which routes fall short, and why.
- The table of routes can show when each route runs and how often.
- You can export routes as a GTFS file. You can also export a timetable's routes and stops as shapes.
- You can replace a timetable whose file is missing.

### Results

- The first item in a result panel is now the area, route or place that it covers.
- The Demand map and Travel times can cover only the area within a mile of chosen routes, stops or places. They start this way if something is selected.
- Most results update when you change something. Slow ones wait for **Run**. The last answer stays on screen until then, with the settings it was based on.
- Results stay in the project and are kept up to date. Each one has a table, its own colors, a place in the legend, and a list of its method and sources.
- Results are named after what they cover, such as Route 200 Coverage. A new result starts with the distances you used last.
- A new result that fills the map hides the previous one.
- **Method**, at the bottom of a result, links to every setting behind it that you can change.
- Maps now group values at natural breaks and use round numbers. Before, each class had the same number of areas. In **Look**, you can change the method, the number of classes and where each one ends. This also works for layers colored by a column.
- The Frequency map, the hours chart, Coverage and supported frequency all use the same five colors.
- Click a class in a result's legend to see only that class. Click a hexagon or route in a result to find it in the table.
- Distances, frequency and stop spacing now have sliders.
- Point to an analysis to see what it does.
- You can choose stops from a timetable anywhere you can choose a place. You can search long lists.
- Area profile and Reach can now open when the project has only a timetable.
- If Ridership has no counts, it says **Weekday riders needed**. From there you can go to that column or add a file.
- You can remove a forecast whose file is missing. You can copy the details of a calculation that failed.

### Map and layers

- The **Add** menu has three choices: File, Timetables and Places.
- **Timetables** lists the transit agencies around the map, and the last day of each timetable. Click one to add it.
- **Places** adds hospitals, schools, supermarkets and sixteen other kinds of places from OpenStreetMap. Each kind is a layer that you can refresh.
- Add GeoJSON, CSV, KML, KMZ, Shapefile and GeoPackage files with the Add button, or by dropping them on the window. Any map projection works. They become features, or a layer that keeps every column and shows it in the table. Each layer in a GeoPackage file is added separately.
- You can color a layer by any of its columns, and filter which shapes appear.
- The map has a legend for results and layers. An exported image has the legend too. It also has a scale, a north arrow, and the sources with their years.
- You can turn and tilt the map with the right mouse button. **North up** turns it back.
- You can add the outline of a city or county from its search result.
- Streets now come from Overture Maps, which publishes a monthly copy of OpenStreetMap. They no longer depend on a busy server.

### Points and what is near them

- Select a point or stop to see the residents and jobs near it. The area also shows on the map. It can be a straight-line distance, a distance along streets, or minutes of walking. The numbers update as you move the point.
- Select several points to see one combined area and one count.
- Census figures, jobs and streets load without any setup.
- Point to a figure to see the survey's margin of error. **Sources**, at the bottom of a point's details, says where each figure comes from and what it leaves out.
- Right-click a street to close part of it. You can also turn a drawn line into a walk link.

### Drawing

- There is one Line tool instead of separate Line and Route tools. It has two switches, **Follow streets** and **Transit route**. You set them before you draw, and they stay as you left them.
- You can turn Follow streets on or off partway through a line by pressing R. You can also change any part of a line later with a right-click.
- Lines along streets now start out orange, like other lines. Before, they were teal.
- Choose Point or Stop before you place one. Only a stop joins the transit route it is placed on.
- Points and stops are placed one at a time. Shift + click places several.
- Hold Shift to draw right angles in lines, polygons and measurements.
- To bend part of a line or the side of a polygon, hold Ctrl and drag it. You can also use **Bend** in the right-click menu.
- The selected line or polygon has a dot in the middle of each segment. Click a dot to turn it into a point.
- The Polygon tool can draw rectangles, squares, hexagons and circles.
- **Split here** works on transit routes. Each part keeps the schedule and its own stops.
- When you right-click a point, the menu applies only to that point.
- There are many more colors. You can also pick a color already in use, or enter a hex or RGB value.
- Polygons and polygon layers have separate opacity settings for the fill and the border.
- Drag the frame of a selected label to change it. The sides set where the text wraps. The corners set its size.
- The Measure tool shows the length of every segment.

### Table

- The table's tabs are always visible at the bottom of the window.
- You can filter any column.
- The table scrolls to whatever you select on the map.

### Export and present

- **Print or PDF** makes one page with the map, the legend, the selected result and how it was calculated. The page lists every setting that you changed from its usual value. It also lists the sources and their years. You can press Ctrl + P.
- **Route sheets** makes a page for each transit route. It has a map, hours, frequency, trips, revenue hours, vehicles, cost, transfers and notes. It includes riders if the route has counts.
- **Present** shows only the map, with its title, legend, scale, north arrow and sources. Press Esc to leave.
- You can export the map as an image and the table as CSV. You can export shapes as GeoJSON, CSV, KML or Shapefile.

### Projects and settings

- You can keep several projects, and save a project as a file to open somewhere else.
- The project's name opens a menu. There you can rename the project, start a new one, or open another.
- You can open session files from version 2. Drawings, transit routes and schedules come across. The project you already have open is not affected.
- **Settings**, at the top right, has the project's distances, walking, census and cost settings.
- Settings also has the assumptions behind the methods. These are the longest walks, transfer time, the number of transfers, the homes and jobs that each frequency needs, ridership elasticity and spare vehicles. Only the usual transfer time is different from before.
- Each section of Settings can be folded. **Reset** appears once you change something in it.
- On a phone, details use the full width of the screen. On a tablet, the scale and credits no longer cover the table.

### Changes that affect your numbers

- **Layover** is now a share of revenue hours, and **deadhead** is a share of platform hours. This matches how vehicle blocks are measured. Before, both were shares of running time. The usual values are now 13% and 12%. They give about the same hours as the old 15%.
- Saved projects keep their hours. For example, 15% of running time now appears as 13% of revenue hours.
- The cost of some timetables can change slightly. This happens if the timetable has vehicle blocks and your rate covers platform hours. Deadhead is now based on the real layovers.
- **A transfer now takes at least 2 minutes** in Reach and Travel times. If the walk is longer, the app uses the walk. Stops already worked this way. Both analyses now find slightly less than before. They also find slightly less than version 2, where riders could catch a bus that left the moment they got off. You can change the time in Settings, under Trips by transit. It applies to all three analyses.

### Fixed

- After an update, a browser could use the new page with old calculations it had saved. New analyses then failed with "Calculation failed," and others could use the old rules. The app now checks for this and reloads itself.
- Early trips are no longer lost from timetables that write times with a space in front. Version 2 still loses them.
- The toolbar stays in place when details open.
- You can drag something on the map as soon as you select it in the list.
- You can edit a name again right after you press Escape.
- Measurements along streets are ready much sooner in large regions.
- The page downloads about 140 KB less code.
- If you select a point and its surroundings are too small to see, the map zooms in.
- If you click inside the area around a point, the point stays selected.
- Streets within reach of a point are now gray.
- The outline of a city or county is no longer hidden by the details panel or by its own corner points.
- When you reopen a project, the scale and credits no longer cover the Table button.

### Saved projects

- Projects are now saved in a new format, version 10. Older projects still open. Their sites become points and keep their distance and look. Polygons keep the same fill strength.
- Earlier versions of the app cannot open projects saved in the new format.

### Different from version 2 on purpose

**Equity and ridership**

- Service equity replaces Title VI. Every resident counts in their own group. Version 2 counted everyone in an area as minority if the area was just over the average. This made differences look larger. The three test cases from version 2 still point the same way, but the differences are smaller.
- You no longer draw the affected area by hand, and you set the limit yourself.
- Ridership gives no estimate without counts. It has no premiums or calibration factors. It uses an elasticity of 0.3 to 1.0 for the day's trips. Version 2 used 0.6 for frequency and 0.7 for hours, and multiplied them.
- When you compare two networks, a new route counts as a major change. This is how agencies do it.

**Demand and route reach**

- Demand is one figure per acre. Version 2 used nine weighted factors. An area now has the same demand no matter what else is selected, and its classes mean the same thing in every region.
- Route reach replaces Corridor Scoring. It counts residents and jobs instead of giving a score. Version 2 averaged nine factors within half a mile. This ranked a short downtown loop above a long, frequent route. Route reach does not include how often a route runs, because agencies run more service where more people ride. Read [the reasons](docs/archive/8a-after-studies.md#the-route-score-without-the-timetable).

**Coverage, reach and forecasts**

- Coverage uses five classes of midday frequency. Version 2 used one limit for the best part of the day. Routes that leave a stop in the same direction now count together. Choose **Any time** to get the version 2 figures.
- Coverage draws circles around stops with 64 sides instead of 32. This finds up to 1% more residents.
- Reach by transit includes places that people can reach sooner on foot.
- The app adds a wait at street crossings only when walking is measured in minutes. It adds no wait where only paths meet.
- A forecast places new residents and jobs where people already live and work in each zone. Version 2 spread them evenly over the land.

**Service, vehicles and exports**

- A route's frequency is the average time between trips at its stops, to the minute. It covers the best part of the day that lasts at least an hour. Version 2 used fixed hours of the day. A copied route now has the same frequency as the original.
- For a timetable route, a bus counts only while it works on that route and during the layover afterward. Version 2 counted it from its first trip on the route to its last, even if it spent the day on other routes. We compared 762 bus routes at six agencies. 68 routes have at least two fewer vehicles, and 135 have one or two more. Nothing changes for routes whose buses stay on one route, for whole networks, or for hours and cost.
- For a route with several patterns, the vehicle count is the most that are needed at one time. It is not the sum of all patterns.
- An exported GTFS file lists every trip. Version 2 exported frequencies, which some programs ignore.

**Measurements**

- Areas are 0.22% smaller. Version 2 measured areas on a slightly larger Earth than it used for distances.
- Median incomes are calculated from all households in an area. Version 2 averaged the medians of the census areas.

## 3.0.0-alpha.1

- There is a preview site at `/v3/`.
- Projects are saved in the browser as you work. They are kept separate from version 2 sessions. If you have two tabs open, one cannot overwrite the other.
- The app has a new navy look, with light and dark modes.
- Many calculations were carried over from version 2, and they match its recorded values. They cover timetables, merging and splitting lines, box selection, coordinates, population shares, class breaks, walk links, GeoPackage files and filters, point icons and color ramps.
- There are five base maps. One list holds all routes, features and layers. Details open beside the map, and the table opens below it. Search finds your own items as you type. Press Enter to search for places or coordinates.
- You can draw points, lines, routes along streets, polygons and text. You can drag points to change a shape, pull new points out of a line, snap to other features, and select with a box. You can also merge, split, duplicate and measure. You can change the color, icon, width and opacity of several items at once.
- You can draw a transit route or turn any line into one. Schedules can differ by period, and by weekday, Saturday and Sunday. A route can run one way, both ways or on separate paths. It can have short turns. You can place stops at cross streets or at a set spacing. Length, run time, vehicles and yearly cost update as you make changes. You can edit one route or several at once, and you can edit them in the table.

### Different from version 2 on purpose

- A two-way line costs as much as two one-way lines. Version 2 counted only one direction. A one-way line that is not a loop also pays for its vehicles to come back.
- New projects start at $200 per revenue hour, with layover at 13% of revenue hours. Version 2 starts at $150 and 10 minutes, and its percentage is a share of running time.
- Transit routes replace Services. Directions are named after the path until you rename them.
- Undo replaces Unmerge. To take out a section of a line, split it twice. The app does not ask before it deletes something, because you can undo it.
- Every length uses the same Earth radius. Before, splitting a line gave lengths that were 0.12% longer than everywhere else.
