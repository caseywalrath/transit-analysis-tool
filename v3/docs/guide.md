# User guide

This guide is for planners. It covers version 3 of the Transit Analysis Tool, which you can open here:

https://caseywalrath.github.io/transit-analysis-tool/

You need an up-to-date web browser. There is nothing to install and no account to create.

Your projects are saved in your browser, on your computer. The app goes online to get data such as the base map, streets, places and census figures. The services that provide the data can see the area you asked about and anything you searched for. If you draw a line with **Follow streets** turned on, the routing service receives the points of that line. No service receives your project file.

## Get started

1. **Add some transit routes.** Click **Add**, then **GTFS feed**. You will see a list of the transit agencies in the area on your map. Click an agency to add its current timetable.
2. **Choose a route.** Click it on the map or in the list.
3. **Run an analysis.** Choose **Analyze** and pick one. Most run right away. They use what you selected, or the entire network if you selected nothing that fits. Travel Times first asks what you want to know, and Area Profile asks when it has nothing to start from. In that panel, click things on the map to choose them, then choose **Run**.
4. **Read the results.** They open on the right side of the screen. You can change the settings there, and the results will update. A few analyses take longer, and these wait until you click **Run**.

You can also add your own files. Click **Add**, then **Data file**. The app opens GTFS timetables, saved projects, GeoJSON, KML, Shapefile, GeoPackage and CSV files.

## Draw a new route

There are two ways to propose a route.

- **Draw it.** Choose the **Line** tool. Turn on **Transit route** at the top of the map. Turn on **Follow streets** if the line should stay on the street network.
- **Start from a route that runs today.** Select a route from a timetable. Then click **Edit a copy** in its details. You can change the copy's path, stops and schedule. The original timetable does not change.

## Find anything with Search

The **Search** box is at the top of the left panel. Press / or Ctrl + K to open it.

- **It finds everything in the app.** Type a name to find your study areas, routes, stops, layers and results. It also finds analyses, commands such as **Print or PDF**, and settings with their current values.
- **You can use your own words.** "Fleet" finds Operating Cost and the spare ratio. "Title VI" finds Service Equity.
- **It finds the figures in your results.** Type "residents" or "cost per year" to see that figure from every result, with the name of the result below it. A comparison shows both networks. You can add part of a result's name, such as "downtown residents". A dot means that the result is out of date. Choose a figure to open its result.
- **Enter chooses the first row,** which is highlighted. Use the arrow keys to choose another one. When you choose a setting, the app opens Settings at that field.
- **It looks inside feeds and layers.** Type a stop's name or code to find it in a GTFS feed. **Layer values** shows matches in the tables of your layers, with the column, the layer and the number of shapes that have the value. Choosing a value selects all of those shapes. Text can match anywhere, but a number has to be equal.
- **It finds data to add.** Type "supermarkets" or "schools" to open the OpenStreetMap panel with that kind ticked.
- **To find a city or address,** choose **Search places** or press Ctrl + Enter. Only then does the app send your text to an outside service.
- **To find an agency's GTFS feed,** use **Search places** with the agency's name. Choose the agency under **GTFS feeds** to move the map there and see its feeds. The app downloads the list of agencies and searches it in your browser, so your text is not sent to the list's provider.
- **It reminds you of what you used.** Click the empty box to see **Recent**, with what you used in the last four weeks, and **Used before**, with things you have not used since. This history stays in your browser and is not part of your project file.

## Choose an analysis

| Your question | Analysis | What you need |
|---|---|---|
| Who lives and works here? | Area Profile | A point, line, polygon or transit route |
| How have the residents and jobs here changed since 2010? | Area Profile, with **Period** set to **Over time** | The same |
| How many people live or work near transit, and how frequent is it? | Service Levels, **People** | Transit routes with stops |
| How far can people travel from here? | Travel Times, **From** | A point or stop, which you can add from its setup. For trips by transit, also a GTFS feed or a transit route that you drew |
| Who gains or loses transit service? | Service Equity | Transit routes. To study a change, you need both existing and proposed routes |
| Where is there demand for transit? | Market Analysis, **Places** | A study area, or something on the map |
| Where do residents work, and where do workers live? | Commute Flows, **Out of** and **Into** | Nothing. You can choose a city or county by name |
| How many people commute between these places? | Commute Flows, **Between** | Two or more cities, counties or polygons, or one that has several cities |
| Which commutes lack a transit trip? | Commute Flows, with **Transit** set to **Without** | Transit routes with schedules |
| How many people and jobs does each route connect, and does it run as often as they support? | Market Analysis, **Routes** | Transit routes, or lines without a schedule |
| How long do trips take? | Travel Times, **To** and **Between** | Transit routes and places |
| How many jobs can people reach? | Travel Times, **Jobs** | Transit routes and an area |
| How often does transit run on each street? | Service Levels, **Streets** and **Corridors** | Transit routes with schedules |
| What does it take to run these routes? | Operating Cost | Transit routes with schedules |
| How would ridership change? | Ridership Forecast | Weekday ridership for some of your routes |
| What happens at each stop? | Stop Analysis | Transit routes with stops |
| Where can riders change between routes, and how long do they wait? | Stop Analysis, with **Show** set to **Transfers** | Transit routes with schedules |
| Where does the ADA require paratransit, and who lives there? | Paratransit, **Area** | Transit routes. Rail lines need stations |
| Who gains or loses paratransit when the network changes? | Paratransit, **Area**, with **Network** set to **Change** | Existing and proposed transit routes |
| What trips, hours and cost would ADA paratransit require after a change? | Paratransit, **Cost** | Transit routes, and the agency's paratransit trips per year |
| What trips, vehicles and cost would an on-demand zone have? | Microtransit | A microtransit zone, polygon or study area |
| Would ADA trips on a zone's vehicles cost less than separate service? | Paratransit, **Commingling** | A microtransit zone, transit routes, and the agency's paratransit trips per year |

To see a short description of an analysis, point to its name in the **Analyze** menu.

If you already have a result of that kind, **Analyze** opens it again. To start another one, select something different on the map first, or choose **New** in the panel of the result.

### Reading a result

The top of the panel shows what you selected. You can change the area, routes, places or measure there. In Market Analysis, **Service filter** changes which places count. Click a figure in the answer to color the map by it.

The answer and its breakdown come next. Below them, open **Analysis settings** for calculation choices such as day, time or allocation. While it is closed, a line under it shows the main choices. Open **Appearance** for map colors, breaks and opacity. Each section opens separately. **Reset** appears inside an open section when a reset is available. **Method and sources** explains the figures.

### Geographic summaries

Select map cells or table rows in **Market Analysis** or **Travel Times** to see their combined mapped area. Travel Times also shows the travel time or jobs within reach for at least 10%, 50% and 90% of residents. Clear the selection to see all origins. The map legend and headline figures continue to describe the whole result. See [Reporting geography](geography.md) for how the thresholds work.

### Market Analysis

**Area** says what the map is about. Turn on **Entire project** for everything you have drawn and every transit route. Otherwise, choose routes, places and study areas under **Around**. **Distance** says how far the map reaches from points, lines and routes. **Straight** is in miles and **Walk** is in minutes along streets. Polygons count as they are.

Below that, **Show as** divides the map into hexagons, census areas or your own polygons, with their size underneath.

With two or more places, **Separate areas** gives each place one area with totals of its own. Use it to compare stations, or a transit route with a downtown. **Table** has a row for each. If two areas overlap, each one counts everybody in it, and the total for all of them counts shared land once.

#### Routes and segments

**Routes** rates the residents and jobs near each transit route or line as High, Medium, Low or Very low. The map has the same colors as the panel.

**Show segments** divides each route where the rating changes. It is on to start with, because one rating for a whole route hides its strong and weak parts. Switch it off to see one rating for each route.

With nothing selected, the panel shows how much of the network has each rating. The list below it has every route, and **Sort by** orders them by number, density or scheduled frequency. Click a route or a part of its strip to see why it has its rating:

- The bar shows residents and jobs per acre. Each job counts twice. The lines across the bar are the densities where the ratings start, so you can see how close a segment is to the next one.
- **Percentile** compares it with the whole network, even if you chose only a few routes. The 80th percentile means that 80 percent of the network is less dense. A route is compared with other routes, and a segment with all route miles. Networks of fewer than 10 routes have no percentiles.

Percentiles do not change the rating. In a sparse network, even the densest segment can have a Low rating.

An express route can have a High rating because only the area around its stops counts. Its segments show the long stretches without stops.

**Residents reached** and **Jobs reached** say how many people and jobs someone reaches without a transfer. **One-seat trip up to**, under **Analysis settings**, sets how long that trip may take. Every route gets the same wait and speed, so this compares where routes go. It is not a travel time.

The table has the miles, residents, jobs, density, percentile, rating and scheduled frequency of each route or segment. For segments, it also has the revenue hours per year, and the boardings if the project has them at stops.

**Shortest segment** starts at 1 mile. A shorter stretch joins its most similar neighbor. A long part without stops, such as a freeway, is its own segment and says **No stops**.

Segments help you find weak ends that could be cut, and strong ends that could be joined. Keep three limits in mind:

- The rating is about residents and jobs, and not about how many people ride.
- A weak segment in the middle may carry riders between two strong ends.
- A segment close to a threshold can change its class when the threshold, the shortest segment or its ends change a little. Try another length before you rely on it.

### Travel Times

The three buttons at the top say what you want to know:

- **Location** maps the trips from or to one or more places.
- **Between** has the times between places, which can be points, stops, polygons and microtransit zones.
- **Jobs** maps how many jobs people can reach within a time limit.

The places, the day and the transit routes stay when you change from one to another.

#### Location

**Direction** says whether people start at the location (**From here**) or travel to it (**To here**). The two can differ where peak service runs mostly one way. For **To here**, the period is when people arrive.

**Map** says what you see. **Area within** shades what is in reach in up to three times, with the residents, jobs and square miles. Under **Travel**, turn on **On foot**, **Transit** or both. To see only what a ride adds, turn off **On foot**. **Minutes** gives every hexagon, census area or polygon the travel time of its middle resident.

Within each map, both directions use the same walking distances, so a difference between them comes from the timetable. The two maps count a little differently. **Minutes** allows a walk of up to half a mile at both ends. **Area within** allows half a mile at the location and a quarter mile at the other end. You can change both distances in **Settings**, under **Transit trip assumptions**.

#### Between areas

Choose where trips start under **From** and where they end under **To**. Until you change **To**, it is the same as **From**, so every place is compared with every other one.

Between two points there is one trip, with its walk, wait and ride. Between areas, there are many: from where people live in the first area to the homes and jobs in the second. The panel has these times for each pair:

- **Shortest** is the quickest of them.
- **Median** is the middle one. Each home counts by its residents, and each destination by its residents and jobs.
- **Longest** is the slowest one within two hours. A single remote block can set it. **9 in 10 within** is steadier, because nine in ten trips take no longer than this.
- **With a trip** is the share of all these trips that take two hours or less. The times above are only of those, so read them together with this share.

The map has an arrow for each pair, colored by its median. Click a row or an arrow to see one pair. The starting points are always homes. To look at the way home from an employment area, put the homes under **From** and use the morning, or use points.

#### The trip to a place

With **Area within** and **Transit**, the result can show how someone travels between the location and another place. Click a place on the map. The panel then lists the walk, the wait at each stop and each ride with its route, and the map draws the trip. Click another place to see its trip.

**Travel time** is the middle one of all departures in the period you chose, two minutes apart. The steps are those of that departure, so another departure can use other routes. **Range** goes from the quickest departure to the slowest of nine in ten. Walks are drawn as straight lines. If you chose one place in the table, the trip starts there. Otherwise, it starts from the place that gets there first. With **To here**, the trip ends at the location, and **Early arrival** is the wait there before the time to be there.

### Service Levels

Service Levels has three views at the top. They share the transit routes, the area, the measure, the day and the time, so you can change the view without setting them again.

- **People** has the residents and jobs near transit of each class. Each person counts once, in the best class near them. The table has each transit route.
- **Streets** has the miles of street, the revenue hours and the revenue miles of each class. **By hour** shows how many miles of street have service in each hour of the day, by class of frequency. **Table** has the streets, each transit route by itself, and the hours of the day.
- **Corridors** has the service along lines that you draw.

Choose an **Area** to leave out everything outside a study area. **People** then also has the residents and jobs as a percentage of everyone in the area. **Not near** has those without transit nearby. Click it to shade where they are. Without an area, the analysis covers the **Entire network**, which is everything that the chosen transit routes serve.

For a large network, choose **Run** when you have made your choices. The panel says how large the map is.

The frequency of a transit route is the average of both directions in the part of the day that you chose. The tables of Service Levels and the routes of Market Analysis use the same figure, and so does Operating Cost at midday. All of them start with midday.

Revenue hours are those of Operating Cost for the chosen day, layover included. Each street has the share of a route's hours that its trips spend there. The class is judged in the time period of the map, but the hours are of the whole day. **None** has the hours on streets without service in that period. A few hours there are normal, for example from a route that only runs in the peaks.

Choose **Measure** to go by frequency, first or last trip, service span, hours with trips, daily trips, days of service or a frequency target. **Analysis settings** offers a day for daily measures and a time period for frequency and its target. Days of service checks all three representative days.

A trip at **1:00 +1** runs at 1 AM the following calendar day. Trips at 11 PM and 1 AM span two hours. The **Hours with trips** measure counts each clock hour with at least one pass, including partial hours.

Where trips run both ways on a street, the first trip, last trip, span and hours with trips are those of the worse direction. **Trips per day, both directions** adds the two.

A **Frequency target** tests scheduled service in the time period named in the legend. It starts at the most frequent class of your standards, or at 15 minutes if you have none. **Supported service** in Market Analysis answers another question. It rates from density how much service a place supports, as High, Medium, Low or Very low. **Settings** has the density of each rating and the minutes that it stands for. You can choose a published source there, tune the densities to a network, or type your own. See [Adjustable settings](adjusting.md#supported-service).

#### Corridors

To see the service on one street, choose **Corridors** and draw a line along it. **Follow streets** keeps the line on the street. You can also select the line first and then run Service Levels. You can choose several lines.

For each direction, the panel shows the frequency of all routes together, the first and last trip, the span and the trips in a day. Service often changes along a street, so each of these holds for at least half of the corridor's length. **Best to worst** shows how much the frequency varies. **None** means that most of the corridor has no trips in that direction. This happens where a street runs one way. Draw a second line on the other street of the pair.

The list below has every route that runs along the corridor, with its miles there. Routes that only cross it are left out. Choose the measure **Frequency target** to see how much of the corridor meets a target. A corridor takes the place of the area, and residents and jobs are not counted for it.

#### Street names

The table of streets has a **Street** column for a corridor or an area. Search the table for a name, such as Colfax, to see every stretch of it. For a whole network, turn on **Street names** under **Analysis settings**. One row can have several names, because it holds all streets with the same routes and the same service. Names come from OpenStreetMap, so one street can have more than one along its way.

### Timetable of a GTFS route

Select a transit route of a feed, open **Table** and choose **Timetable**. Each row is a trip, and the times go from left to right along the route. Choose the day, the direction and the pattern above the table. The date is the one that the feed uses for that kind of day.

The columns are the timepoints that the feed marks, with the first and the last stop. Choose **All stops** to see the rest. A feed that marks no timepoints always shows all stops. A blank cell means that the trip does not stop there, or that the feed has no time for it. **+1** marks a time on the next calendar day. The columns hold the time a trip leaves a stop, except at its last stop, where they hold the time it arrives. **Export** has the same rows and columns as a CSV file. Drawn transit routes have frequencies and no single trips, so they have no timetable.

### Area Profile as hexagons or polygons

Area Profile colors whole census areas, because the survey publishes its figures for those. Under **Show as**, you can choose hexagons or your own polygons. The figures are then spread from the census areas by where people live. This makes places easier to compare, but the figure of a small hexagon is less certain than that of its census area.

### Area Profile over time

Run **Area Profile** and set **Period** to **Over time**. The map changes to hexagons, and a timeline opens along the bottom. Drag its handle, or click a bar, to choose a period. Click a figure in the panel to color the map by it. The bars then show that figure for the whole area. Census figures have three periods: 2010–14, 2015–19 and 2020–24. Jobs have every year since 2010.

**Level** shows one period. **Change** has two handles and colors the map by the difference between them. The panel has the first period, the chosen one and the change. **Unclear** means that the change is within the margin of error. On the map, those hexagons are gray. Incomes are in the dollars of the last period. **Table** has the numbers and margins of error of every period. See the [method](methods/change-over-time.md).

### Commute Flows

The three buttons at the top say what you want to know:

- **Into** shows where the people who work in a location live.
- **Out of** shows where the residents of a location work.
- **Between** shows the flows between two or more locations.

Choose the location under **Location**. It can be a city or county that you find by name, a polygon, or the area around the network. For **Between**, you can mix cities, counties and polygons in one list. Each one is one place, or stands for all of its cities. If you choose only one, such as a county, you see the flows between its cities.

The figures are workers from the Census Bureau, by where they live and where their main job is. They are not trips or riders. The panel lists the largest flows first. **Share of its workers** says how much of a place this is. For example, 30% beside a city means that 30% of all workers who live in that city make this commute. **<50** means that there are too few workers to give a number. **Beyond the map** counts those who are farther away than the map shows. **Pay** can limit the figures to jobs that pay up to $1,250 a month. Open **Table** for every place, or choose **Tracts** for the areas on the map.

**Arrows** go from home to work. The map starts with the 10 largest, and the slider shows up to 50. An arrow ends inside the border of a place but not at its center, so that arrows from different sides stay apart. Its width stands for the number of workers. The widest arrow is always the largest flow of this map, so do not compare widths between two maps. Point at an arrow to see its figures and to fade the others. Click it, or a place in the list, to keep it.

**Transit** says which commutes the arrows stand for: **All**, those **With** a transit trip, or those **Without** one. The last two need transit routes with schedules, and you choose **Run** to calculate them. A city takes a few seconds and a large region about a minute. **Travel time limit** is from door to door, with the walks and the wait. The panel shows how many commutes have a trip, how many transfers they need, and why the others have none.

**Work in own city, survey** and **Work from home, survey** come from the American Community Survey and have a margin of error. The survey asks people where they work. The worker counts use the address that the employer reports. The two can differ by a lot, so say which one you quote. See the [Commute Flows method](methods/commute-flows.md).

With two networks, set **Network** to **Compare** to see who gains or loses a trip.

## Study areas

Choose **Add → Study area** to draw a boundary, search for a city or county, use a project polygon or copy polygon records from a layer. Select an area to see its size, residents and jobs. To move a whole area or polygon, select it and drag the handle with four arrows in its middle. Lock a polygon to protect it. The eye hides its maps together. Boundary hides just the outline. The last area used is the starting choice for a new analysis. In the list, results under an area leave out its name.

With two or more study areas, select one and choose **Compare study areas**. The table includes hidden areas. Under **Compare**, choose size and people, Area Profile or Service Levels. Every area is calculated with the same settings. Sort by a column and choose **Export CSV** to keep that order. The file keeps unrounded values. Blank numbers indicate missing data or an undefined density. A **Data notes** column appears when an estimate is incomplete. Each boundary is counted independently, so adding overlapping areas would count some residents and jobs twice.

Each result keeps its own boundary. Change Area to move it, or choose **Duplicate to study area** to keep both. Turning the study area switch off returns the polygon to Features. If results depend on it, review the list and choose **Keep results and convert**. When you delete a study area that has results, the results stay by default. Their figures depend on the boundary, so it stays too, as a plain polygon. You can also move the results to another study area or delete them. Unlock locked results before you move or delete them.

To keep the figures of a result as they are, turn on **Locked** at the end of its details. It then no longer updates. If the project changes later, the result says so.

**People** in Service Levels counts each location once under its best nearby headway. **Equity populations** has the same count for groups such as households without a vehicle and residents in poverty. The cumulative view includes everyone in faster bands. A trip contributes to combined service at a shared stop when it leaves in a similar direction. Area Profile shows estimated counts beside survey percentages when available. Select a demographic row, then choose **Percent** or **Number** under **Map units**. A map value describes the entire census area even when only part of it appears on the map. Use the panel for the study area total.

See [Geography](geography.md), [Map controls](map-interaction.md) and [Adjustable settings](adjusting.md).

You can drag the left edge of the side panel to widen it, and double-click the edge to go back to the usual width. Click the title of a section to close it. The app remembers what you closed for each analysis. Long lists scroll, and **Open Table** shows the same rows with more columns. The browser's Back button closes the panel that you opened last.

Every result has a link to its entry in the [guide to the analyses](analysis-guide.html), which says what you can decide with it and where it stops being reliable. Hover over an underlined name to read what it means.

### Paratransit

The three buttons at the top share one set of transit routes, distance and rules:

- **Area** shows where the ADA requires paratransit, who lives there and at what times.
- **Demand** maps who is in the area: residents with difficulty walking, residents 65 and over, all residents, or jobs.
- **Cost** estimates trips, revenue hours, vehicles and cost.

#### Area

The map shows the area within ¾ mile of the transit routes that run in the weekday peaks. Clear the checkbox beside a transit route to mark it exempt from the ADA paratransit requirement, for example a commuter bus. This changes the transit route itself, so every result uses it. You can also set **ADA paratransit** in the details of a transit route or in the table.

**Only this transit route** shows the area and residents that would no longer be covered without that route. **Filled gaps** are small places that corridors surround. Under **Analysis settings**, you can change the size of the gaps, use all service hours instead of the peaks, or limit the area to a polygon such as your jurisdiction. The result is a planning measurement. It does not determine whether an agency complies with the ADA.

**To see why a place is covered,** select the result and click that place. The map highlights the transit routes whose buffers reach it, and the panel lists them with their weekday hours. Click a route in the list to see it alone, with its hours on every type of day. Click the same place again to go back. In a filled gap, you see the routes around it.

**The timeline** at the bottom of the map shows the area in service at any time of day. Choose Weekday, Saturday or Sunday, and drag the handle. The peak extent stays on the map as a light area with an outline. The panel shows the figures for the chosen time and their share of the peak extent. With the keyboard, Left and Right move 15 minutes, Page Up and Page Down move an hour, and Home and End go to the first and last service. The timeline also works in **Present**. A print says the day and time. For a large timetable, a day can take several seconds to appear.

**To see what a change does,** set **Network** to **Change**. It is there as soon as your project has both an existing and a proposed network. The map shows what is gained, kept and lost, and the table counts the residents, those with difficulty walking, with a disability, and 65 and over, and the jobs in each part. **Trips per year** estimates the trips that this adds and takes away, once you have typed your agency's figures in Settings. Click a gained or lost piece to see who is there and which routes cause it. For a small piece these figures are rough.

**To compare two distances,** type the second one under **Compared with**. For example, set **Distance** to 1.5 and **Compared with** to 0.75.

#### Demand and cost

First type the agency's figures under **Settings**, **Paratransit**. Trips per year are required. Trips per revenue hour, cost per revenue hour and peak vehicles can stay blank, and the analysis then uses national medians. Choose **Cost** and check that **Existing** matches what the agency reports. Then choose another network, leave out transit routes or change the distance. **Low**, **Typical** and **High** show the trips, revenue hours, vehicles and cost of that scenario. Under **Analysis settings**, **Keep current riders** continues to serve everyone who is covered today.

The analysis does not know where riders travel. Before you use an estimate, ask the agency about clinics and day programs in the area that is gained or lost. See the [Paratransit method](methods/paratransit.md).

### Microtransit

New projects start Saturday and Sunday requests at 60% and 50% of weekday demand for equal hours. This can change fleets and costs for Microtransit and public trips in Commingling. Evidence favors large seven-day systems. ADA demand follows its own rules. Older projects retain their settings, including the former 35% and 25% defaults.

Microtransit shows requests, vehicles in service, average wait, served and unserved for a weekday or the first available weekend day. Only active zones contribute. Wait is weighted by riders picked up. Annual productivity and cost per ride use completed rides.

**Weekday requests** includes requests that receive no ride. The **Days** table shows **After closing (hours)** for the whole fleet, averaged across simulations of that day type. A blank means the fleet size is unknown. Trips per revenue hour and cost per trip count rides served, even when the app chooses the fleet. Closing time ends requests. The cost covers finishing accepted rides through the last unloading on each vehicle. If the zone has demand but only one usable trip end, check which set points have people or jobs within walking distance.

Choose the **Polygon** tool, turn on **Microtransit zone** and draw each zone. For a polygon that is already there, turn on **Microtransit zone** in its details. Then set the zone's hours for each type of day, its vehicles or its wait, and its rate per hour. **Microtransit** and **Commingling** both use these settings, so you enter them once.

**Vehicles in service** and **Target wait** follow from each other. If you want riders to wait 10 minutes on average, type 10 as the target wait. Choose **Estimate** beside the empty field, or run Microtransit, and **Vehicles in service** shows how many vehicles that takes. If you have 3 vehicles, type 3 there, and **Average wait** shows the wait to expect. Clear the vehicles to go back to a target wait. With a number of vehicles that you set, also look at **Trips served**. When it is well below 100%, many riders would get no ride, and the average wait covers only those who do.

Run **Microtransit** to see all zones together, or choose some of them first. **Low**, **Typical** and **High** show the trips, vehicles, revenue hours and cost. Compare **Trips/rev hr** with the range of zones in operation below it. The table of waits shows what one vehicle more or less would do, and what it costs. The bar at the bottom of the map plays one of the simulated weekdays that the estimate comes from. Each straight line is one trip from where it starts to where it ends. These are simulated trips and not a forecast of who will ride where.

**Shared trips** is the share of riders who have someone else on board for some of the way. Sharing is already part of the vehicles and of **Trips/rev hr**, so do not add it again.

**Shared rides** applies to public trips in Microtransit and Commingling. **Off** serves one booking at a time. **Short detours** starts new zones at a limit of half the direct ride time or five extra minutes, whichever is less. A tighter limit in Settings applies. **Long detours** uses the limit in Settings, initially half the direct time plus five extra minutes. On a ten-minute trip these choices allow zero, five and ten extra minutes. Existing zones with sharing enabled use Long detours. ADA bookings retain their own rules.

Short detours is a planning judgment about rider inconvenience. In an earlier experiment that also limited pickup changes, the median absolute gap to seven observed fleets widened from 22% to 28% while waits came slightly closer. The [14-zone comparison](methods/demand-response-vehicles.md#check-against-zones-in-operation) tests the actual choices. Check **Off** before relying on savings from sharing.

You can also run Microtransit on a polygon or study area that is not a microtransit zone. Its hours, wait and rate are then in the panel of the result. The trip rate is the least certain number. If your agency has a zone in operation, enter its rate in **Settings**, under **Microtransit demand**. See the [Microtransit method](methods/microtransit.md).

**Trips** sets where riders can go:

- **Anywhere** is any two places in the zone. You can add **Hubs**, such as a transit center, where more trips begin or end.
- **To or from hubs** gives every trip one end at a hub. The other end is anywhere in the zone.
- **Between set points** takes riders only from one point to another. Choose at least two.

A hub or set point can be up to a mile outside the zone. For any pattern, including **Anywhere**, enter a local Typical rate under **Trips per 1,000 people**. Clear it to use Settings. Low and High scale in proportion. For set points count only eligible residents and jobs near them.

Use average weekday passenger requests including refusals. Completed rides give a lower bound when capacity is tight. Divide requests by eligible residents plus jobs in thousands and then by the share of weekday demand during service hours.

Starting at 6 AM, the hourly weights through 8 PM are 3, 5, 7, 6, 5, 5, 6, 6, 6, 8, 9, 8, 6 and 4. Use 3 for other hours and prorate partial hours. Divide the sum for open hours by 84 and cap at 1. For 6–10 AM the share is 21/84 or 25%. With 25 requests and 50,000 residents plus jobs enter 25 ÷ 50 ÷ 0.25 = **2**. The model applies the hours adjustment when it forecasts.

### Commingling

First type the agency's figures under **Settings**, **Paratransit**. Run **Paratransit** and set **Show** to **Commingling**. The button is gray until a polygon is marked as a microtransit zone. Choose the zone under **Zone**. The result uses the service and rate of the zone. If you know how many ADA trips begin and end inside the zone, type them in **Weekday ADA trips in zone**. Clear the field to use the estimate again. The number belongs to one zone, so it is cleared when you choose another. For a later year, set **Growth per year** and **Year** under **Analysis settings**.

Start with **Break-even**. It says which share of the paratransit hours the agency has to save. Ask someone who schedules paratransit whether that is realistic. A small change in the number of trips can add a whole vehicle, so try a few numbers. See the [Commingling method](methods/commingling.md).

### Service Equity screening

1. Assign routes to the existing and proposed networks. Include unchanged routes in both.
2. In **Settings**, check the low-income definition, major change rules and comparison limit against your agency’s policy.
3. Run **Service Equity** on the routes being studied. Set **Network** to **Compare**.
4. Review the change in weekly trips nearby per resident for each group and for other residents. A dash means the baseline did not support a percentage change. Review losses and gains separately and check which routes meet the major change rules.
5. **Show as** divides the map into hexagons, census areas or your own polygons. Choose **Show on map** to see only those with an above-average share of minority or low-income residents.
6. Export the Groups and route tables and record your assumptions. The screening alone cannot establish Title VI compliance. See the [Service Equity method](methods/service-equity.md).

### Legend

The map shows the legend of the result or layer that you selected last. To see another one beside it, right-click its result or layer and choose **Open legend**. It then stays open while you select others. The project remembers this choice. Click the x of a legend to close it. **Present**, images and prints have the legends that are open. Click a class of a result to show only that class. The rows of the classes in the side panel do the same.

## Compare a proposal with today's network

Use average daily boardings. The app reads **Riders** as weekday boardings and accepts headings such as **FY2025 Weekday Boardings**. It skips labeled monthly and annual totals. Check the units if a column just says **Riders**. Ridership Forecast names any bus route above 150 weekday boardings per revenue hour. A monthly count can cause this warning. The count stays in use until you correct it.

Choose **Add** and then **File**. A clear count file applies immediately. If the file also has coordinates, choose **Riders** under **Add as**. The table opens at **Weekday boardings/day** after import.

If Route 1 has 300 riders in spring and 320 in fall, choose **Spring** or **Fall** under **Season**. Each choice applies to the whole file. If exactly one agency name matches a name in the project's feeds, the app uses that agency automatically. The panel asks only for choices it still needs. **Add** applies the counts together. **Cancel** leaves the counts unchanged.

If two rows still give a count for the same route, stop, day and part of service, the app names the affected rows and skips the counts in that file. Repeated zeros are fine.

You can include route totals and stop counts in the same file. Leave the stop blank for the route total. If Route 15 has 9,000 boardings and its stops have 5,000 and 4,000, the route gets 9,000. Both stops keep their own counts. If only the stops have Saturday counts, the app adds those for Saturday.

Keep headings such as **Direction**, **Branch**, **Pattern**, **Trip ID** or **Time of day**. A row marked **Total**, **All**, **Both** or **Combined** takes the place of the parts it covers. The app skips a footer whose route is **Total**. If two totals overlap and neither covers the other, supply one overall total or a single breakdown. Use **Undo** to take back an import.

For future population or jobs, import polygons as a layer. If **Forecast** is missing from the layer details, choose **Add forecast**. Use **Totals** when you have counts for a base year and a later year. Use **Changes** only when the file already gives additions or losses. A future total alone cannot tell you how much growth to expect.

Check the **Change** row for each year as you choose columns. With **Totals**, a rise from 10,000 to 12,000 residents shows +2,000. With **Changes**, selecting 12,000 alone adds all 12,000. The figures cover the whole layer before the app assigns growth to census blocks. A blank means no polygon has the values needed for that measure. A zero means the gains and losses add up to zero. Check these figures when reopening older forecasts.

Every transit route belongs to a network. It can be **Existing**, **Proposed** or both. You can set this with the two boxes in the route's details. To change many routes at once, use the table.

When you copy a route from a timetable, the app marks the copy as proposed and the original as existing. **Replaces**, in the details of the copy, says which timetable routes it stands in for. You can choose several, for example when one new route takes over two old ones. Several new routes can also replace the same old route. Comparisons then show the group as a whole and each of its routes. If one route replaces only part of another, copy the old route, shorten the copy and keep it in the proposed network.

Once your two networks differ, you can choose what each result shows. Pick **Existing** or **Proposed** to see one network. Pick **Compare** to see what people gain and lose.

You can also start from a whole GTFS layer. Select the layer and choose **Duplicate** in its menu. The original then belongs to the existing network and the copy to the proposed one. Both read the same file, so the copy hardly uses more memory. Each has its own dates, networks and hidden routes. The copy starts without ridership counts. In the table of the copy, set **Network** to **None** for a route that the proposal cuts. To change a route, copy it into a drawn transit route as before.

## Compare a route in Ridership Forecast

For a single existing and proposed route, **One-way run time** shows how long the main pattern takes before and after the change. A loop counts as one full circuit. A detour at the same speed can take longer without lowering the estimate. Check the time change when judging the proposal.

The **Transit routes** table includes these times for paired routes. **Cost per added rider ($), typical** shows the extra weekday operating cost for each additional boarding. It is blank if either figure fails to rise or the route is new or discontinued. The total uses the net increases. The calculation uses the full [estimate before rounding](methods/ridership.md#comparing-run-time-and-cost).

### Frequency of a new bus route

**How many riders would this route carry?** Enter the timetable you expect to run. Ridership Forecast estimates weekday boardings from similar routes. Select a single new bus route without a weekday count to see the **Frequency** table when enough comparisons are available.

**What would more or less frequency gain or lose?** Read down the table. The bold trip count is the current timetable. The other rows show half, one and a half times and twice the trips over the same hours and path. A half trip represents a proportional comparison. The table uses the underlying Typical estimate before display rounding. Its starting point carries the same uncertainty as the forecast.

At the default Trips elasticity of 0.65, doubling trips adds about **57%** because the market stays fixed. For example, 500 weekday boardings become about 785 before display rounding. The table rounds peer estimates to two significant figures. Changing the timetable and running the forecast again typically added **134%** in the [route study](methods/ridership.md#frequency-of-a-new-transit-route). The forecast then looks for more frequent routes, which agencies usually run in stronger corridors. Use the table to isolate the effect of frequency.

## Check how reliable a number is

- **Census figures** are survey estimates. Point to a number to see its margin of error. An amber number has medium or low reliability, and the stronger amber is the less reliable one. Use such a number with care, or look at a larger area.
- **Costs** are estimates based on revenue hours, layover and your hourly rate. Enter your agency's own rate in **Settings** before you use them. If your project came from the costing tool, the costs come from there instead.
- **Ridership Forecast** needs real ridership counts. The app always gives three scenarios: Conservative, Typical and Optimistic. Use them to compare options. They are not precise enough for a grant forecast. The method was [tested](methods/ridership-validation.md) against real service changes and new routes.

Every result has a **Method** section at the bottom. It lists the numbers and assumptions behind the result. If an assumption is a link, you can click it and change it. If it is plain text, it is fixed. [Adjusting the analyses](adjusting.md) explains why.

**Settings** is the gear icon at the top right. Expand a category and select **Guide** to open its [settings guide](settings.html) entry in a new tab. It explains the starting values and when to change them. Its settings apply to the whole project. If you see **Reset** next to a section, something in that section has been changed from its usual value.

## Export your work

Click **Export** and choose a format.

| Choice | Use it to |
|---|---|
| Project file | Back up your project, open it on another computer, or send it to a colleague |
| Map image | Put the map in a report. The image includes the legend, scale, north arrow and data sources |
| Print or PDF | Make one page with the map, the selected result and how it was calculated |
| Route sheets | Make a one-page summary of each selected route. If no route is selected, you get one for every visible route |
| Table | Save the open table as a spreadsheet file (CSV) |
| GeoJSON, CSV, KML, Shapefile | Open your work in GIS software |
| GTFS | Open your routes in trip planning or scheduling software |
| Costing tool | Work out runtimes, vehicle blocks and detailed costs. The costing tool opens with your selected routes, or with every visible route |

Your browser holds the only copy of your project. Save a project file now and then as a backup.

If you open a project that was saved by version 3.0.0, the app offers to save a backup first. Version 3.0.0 cannot open the project after you change it here.

For a meeting, click **Present**. It shows only the map with its title, legend, scale, north arrow and sources. Press Esc to go back.

## Work with the costing tool

You can study the same project in both tools. Each tool does its own part of the work.

- The **costing tool** handles trips, runtimes, vehicle blocks and costs.
- The **analysis tool** handles maps, stops and the analyses.

**To start in the costing tool:** open the **Compare** tab and choose a baseline and a proposal. Then click **Open in analysis tool**. Both open here as one project. To open a single trip profile, use the profile's own menu.

**To start in the analysis tool:** click **Export**, then **Costing tool**. Import the routes when the costing tool opens. The two projects are then linked.

A linked project has a link icon next to its name. A dot on the icon means that something has changed. Click the icon to see what.

- Click **Update** to bring in changes from the costing tool. You can undo this.
- Click **Send** to pass your changes to the costing tool. This includes new lines, changed stops and routes you have drawn. You review them there before they are accepted.

To change the path or stops of a linked route, choose **Edit a copy**. After you accept the changes in the costing tool, click **Update** here. The updated route will replace your copy.

A few things to know:

- Each linked project compares one baseline with one proposal. To study another proposal, open it from the costing tool as a new project. It will start with the same study area, places and layers.
- You cannot remove a timepoint from the costing tool by deleting it here, because its trips have times at that stop.
- You need to use both tools in the same browser. You can open a linked project on another computer and use every analysis, but you cannot update it there.

## Move from version 2

Version 2 is still available at https://caseywalrath.github.io/transit-analysis-tool/v2/. Your work there is safe, and version 3 does not change it. Share links made with version 2 still open in version 2.

To bring a project over, save a session file in version 2. Then open the file in version 3 with **Add**, **Data file**. Your drawings and schedules will come across. You will need to run the analyses again.

Version 3 does not have:

- **FTA Small Starts.** We are waiting for FTA to finish its new guidance.
- **Other sources of street data.** Version 3 uses Overture Maps and OpenStreetMap.

## Keys

On a Mac, use Cmd instead of Ctrl.

| Key | What it does |
|---|---|
| V | Select |
| S | Draw a point or stop |
| L | Draw a line |
| P | Draw a polygon |
| T | Add text |
| M | Measure |
| R | Turn **Follow streets** on or off while you draw a line |
| Enter | Finish a drawing |
| Backspace | Remove the last point of a drawing |
| Esc | Cancel a drawing, go back from one hexagon to the whole result, or clear the selection |
| Shift while drawing | Draw right angles |
| Shift + click | Place several points |
| Ctrl + drag | Bend part of a line |
| Ctrl + Z | Undo |
| Ctrl + Y or Ctrl + Shift + Z | Redo |
| Ctrl + D | Duplicate |
| Delete | Delete |
| F2 | Rename |
| H | Hide or show |
| Ctrl + A | Select everything |
| /, Ctrl + F or Ctrl + K | Search |
| Enter in Search | Choose the first row |
| Ctrl + Enter in Search | Search places |
| Ctrl + P | Print or PDF |
