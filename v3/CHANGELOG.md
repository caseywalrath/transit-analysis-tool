# Changelog

Versions are published as GitHub pre-releases until 3.0.0.

## Unreleased

- **Costing link**: **Open in analysis tool** in the costing tool opens a baseline and a proposal here as one project, with their trips, hours and cost. A link icon beside the project's name shows what is missing or has changed there, and **Update** brings it in as one step to undo. Project files are version 10. Older ones open as before, but the version of the app before this one cannot open new ones.
- **Send** in the costing link: what differs between a copy and its original in the costing tool, and the transit routes it does not have, go there to be looked through and taken over. The next **Update** shows the original again, with the changes in it, in place of the copy.
- **Costing tool** in Export links the two projects. Its first **Update** brings the transit routes back as timetables, with their riders, class and network.
- **Edit a copy** keeps the exact minutes between trips where they run evenly.
- **Layover** is a share of revenue hours, and **deadhead** one of platform hours, as vehicle blocks give them. Before, both were shares of running time. The usual 13% and 12% come to about the same hours as the 15% of before. Saved projects keep their hours: 15% of running time is shown as 13% of revenue hours. Where a timetable has blocks and the rate covers platform hours, cost can move a little, since deadhead now goes by the real layovers.
- **Costing tool** in Export opens the costing tool with the transit routes, their trips and the days per year, ready to import. No file is needed. It takes the selected transit routes, or all that show.
- **Present** shows the map alone, with its title, legend, scale, north and credits. Esc leaves.
- **Print or PDF** in Export, or Ctrl+P: one page with the map, its legend, the figures of the selected result, and how they came about. That names every setting that is not as usual, and the sources with their years.
- **Route sheets** in Export: a page for each transit route, drawn or from a timetable, with its map, its hours and frequency, trips, revenue hours, vehicles, cost, riders where there are counts, transfers and notes.
- On a phone, details have the whole width. At tablet width, the scale and credits no longer lie over the table.
- **Route reach** takes the place of Route scores: the residents and jobs within 45 minutes, or another limit, on each transit route or line alone, if all came every 15 minutes. The frequency it runs, and the one that the homes and jobs near it support, stand beside them. Projects with Route scores open with Route reach.
- What a result is about comes first in its panel. Travel times and the Demand map can be of what is within a mile of chosen transit routes, stops or places, and start that way when something is selected.
- Results that take long wait for **Run**: jobs within reach from the start, others once they turn out slow. The last answer stays until then, with what it was worked out for.
- Maps start with natural breaks at round numbers in place of as many areas in each class. **Look** has the method, the number of classes and where each ends, for results and for layers colored by a column.
- The Demand map opens on supported frequency.
- Stops of a timetable can be picked from a list wherever a place can. Long lists can be searched.
- Area profile and Reach open with only a timetable. Ridership without counts says **Weekday riders needed**, and leads to that column or to a file. A missing timetable can be replaced, a missing forecast removed, and the details of a failed calculation copied.
- Fixed: after an update, a browser could pair the new page with the old calculations it had kept. A new analysis then said "Calculation failed" however often it was tried, and others could go by the old rules. The two now have to match, and if they do not, the app says it was updated and loads itself again.
- **Settings** has what the methods take as given: the longest walks, the time of a transfer and the transfers of trips by transit, the homes and jobs that each frequency takes, how much riders follow a change, and spare vehicles. Apart from the time of a transfer, the usual numbers are the ones from before. Its sections fold, and each has Reset once something in it was changed.
- **Method**, at the bottom of a result, leads to the setting behind each value that can be changed.
- A transfer takes at least 2 minutes in Reach by transit and Travel times, as it already did in Stops, or the walk when that is longer. Both find a little less than before and than the current app, which let someone catch a ride that leaves the moment they get off. The time can be changed for all three under Trips by transit.
- Service and cost shows the fleet with spares.
- **Compare** a proposal with what runs today. Each transit route is Existing, Proposed or both, chosen in its details or for many at once in the table. A copy of a timetable's transit route is proposed, and the original existing. Once the two networks differ, Coverage, Reach, Frequency, Travel times, Service and cost, the Demand map and Service equity have a choice of network: Proposed, Existing or Compare. Maps then show what is gained and lost, and panels and tables both networks and the change.
- The table says which transit route is a change of which, and that can be corrected.
- **Service equity**: who bears a change, for minority and low-income residents. Their share of the trips lost and gained stands beside their share of residents, and the change in trips near each of them beside that of others. The agency's own limit, in Settings, says whether that is over or within it, and which changes are major. For one network it shows the trips near each group ([method](docs/methods/service-equity.md)).
- **Ridership**: weekday riders of a change or a new transit route, and the cost of each, as a conservative, a typical and an optimistic scenario, and only from real counts. A change follows its trips, its speed and who is nearby. A new transit route is compared with the most similar ones that have counts, any of which can be left out ([method](docs/methods/ridership.md)).
- Travel times shows the average jobs within reach of all residents and of four groups.
- **Demand map**: likely transit riders per acre in hexagons, from residents, the vehicles at home, and jobs. The same map shows supported frequency, residents, jobs, households or any of four groups. It can leave out what transit is already near, or show only **Underserved** places: those with half the trips that they could support, or fewer.
- **Frequency**: how often something comes along each street, with the trips of all transit routes there taken together. The hours chart, Coverage and supported frequency have the same five colors.
- **Standards** in Settings: the least frequency, hours and riders per hour for each class of transit route. The table shows which fall short, and of what.
- Service and cost shows riders per hour against frequency once four transit routes have riders.
- **Travel times** by transit between places, to a place from everywhere, or to jobs within a time you choose.
- **Forecasts**: a layer with residents or jobs by year, from any agency's zones or a table by census area, gives every analysis a year to choose.
- Area profile has nine more figures: one vehicle, ages 18 to 24, single parents, no internet at home, large apartment buildings, leaving before 6 AM, commutes of 45 minutes or more, low-wage jobs, and jobs in retail, health care and education.
- Add GeoPackage files, each layer apart.
- Color a layer by any of its columns, and filter which of its shapes show.
- **Add** has a menu: File, Timetables and Places. Timetables lists the transit agencies around the map, with the last day of each, and adds one with a click. Places brings hospitals, schools, supermarkets and sixteen other kinds from OpenStreetMap, each as a layer that can be refreshed.
- Click a class in the legend of a result to see only that class. Click a hexagon or transit route of a result to find it in the table.
- A new result that fills the map hides the one before it.
- Points and stops are placed one at a time. Shift+click places several.
- Shift draws right angles in lines, polygons and measurements.
- Bend any stretch of a line or side of a polygon: Ctrl and drag it, or **Bend** in the right-click menu.
- A dot in the middle of each stretch of the selected line or polygon becomes a point with a click.
- Draw rectangles, squares, hexagons and circles with the Polygon tool.
- **Split here** works on transit routes. Each part keeps the schedule and its own stops.
- A right-click on a point is only about that point.
- Hover over an analysis to see what it is.
- Add an agency's GTFS timetable by dropping it on the window. Its transit routes and stops show on the map, with their hours, trips and frequency on the dates you choose. Several can be open at once.
- **Edit a copy** turns any transit route of a timetable into one of your own, with its paths, stops and the same trips. It takes the original's place until you clear Replaces.
- **Service and cost**, **Stops** and Reach by transit join Analyze. Stops shows trips, frequency, spacing and stops that could be combined, and for a chosen stop or several how long transfers take. Every analysis takes drawn transit routes and those of timetables together.
- A timetable opens in the list like a group, to select, hide or search for its transit routes.
- Area profile can take in the whole length of a transit route instead of only its stops.
- Results are named for what they are about, such as Route 200 Coverage, and a new one starts with the distances of the last.
- Sliders for distances, frequency and stop spacing.
- Filter any column of a table. The table's tabs always show at the bottom of the window.
- Turn and tilt the map with the right mouse button. North up puts it back.
- Average riders by type of day for transit routes and stops: typed, pasted, or added from a CSV. Analyses then show riders per hour and cost per rider.
- The table of transit routes can show Hours: when each runs and how often.
- Export transit routes as GTFS, and a timetable's transit routes and stops as shapes.
- Analyze: **Area profile** shows who lives and works around any features or transit routes, by income, vehicles, age, race, language, housing and commuting, and colors the map by any figure. **Coverage** shows the share of residents, jobs and five groups near transit, by how often it comes at any time of day. **Reach** shows how far people can walk from one or more points in up to three times.
- Results stay in the project and keep up with it. Each has a table, colors of its own, a place in the legend, and its method and sources.
- The map has a legend for results and layers. An exported image has it too, with a scale, a north arrow, and the sources and their years in small print.
- Many more colors to choose from, those already in use, and any other by its hex or red, green and blue values.
- Polygons and layers of polygons have separate Fill and Border opacities.
- Drag the frame of a selected label: the sides set where it wraps, the corners its size.
- Measuring shows the length of every segment.
- The table scrolls to what is chosen on the map.
- One Line tool instead of Line and Route. Follow streets and Transit route show before drawing and stay as you leave them. Follow streets can change partway through a line, with R, and for any stretch afterward with a right-click. Lines along streets start out orange like other lines, not teal.
- Choose Point or Stop before placing one. Only a stop joins a transit route it is put on.
- Add GeoJSON, CSV, KML, KMZ and Shapefiles with the Add button or by dropping them on the window, in any projection. They become features, or a layer that keeps every column and shows them in the table.
- Open sessions from the current app: drawings, transit routes and schedules. The project already open is left alone.
- Keep several projects, and save one as a file to open elsewhere.
- Export the map as an image, the table as CSV, and shapes as GeoJSON, CSV, KML or Shapefile.
- Select a point or stop to see the residents and jobs near it and the area on the map, in a straight line, along streets or in minutes of walking. They follow it as it moves. Select several to see one area and one count for all of them. Census figures, jobs and streets load by themselves.
- The survey's margin of error shows on hover. Sources, at the bottom of a point's details, says where each figure comes from and what it leaves out.
- The project's name opens a menu with its name, New, Open and your other projects. Settings, at the top right, has the distances, walking, census and cost settings of the project.
- Close a stretch of street with a right-click, or make a drawn line a walk link.
- Add the outline of a city or county from its search result.
- Streets come from Overture Maps' monthly copy of OpenStreetMap, so they no longer wait for a busy server.

### Fixed

- Early trips are no longer lost from timetables that write times with a space in front. The current app still loses them.
- The toolbar stays where it is when details open.
- Something chosen in the list can be dragged on the map right away.
- A name can be edited again right after Escape.
- Everything measured along streets is ready much sooner in a large region.
- The page loads about 140 KB less code.
- Choosing a point whose surroundings are too small to see moves the map in.
- A click inside the area around a point keeps the point selected.
- The streets reached show in gray.
- An added outline is not hidden by the details panel, nor by its own corners.

### Saved projects

- Projects are saved in a new form (version 10), with timetables, their dates and riders, networks, and the new analyses, standards, equity limits, forecasts, filters and colors. Earlier ones still open, with their sites as points that keep their distance and look, and polygons as strongly filled as before.

### Different from the current app on purpose

- Title VI is now Service equity. Every resident counts in their own group, where the current app counts everyone in an area as minority once it is just over the average, which makes differences look larger. Its three test cases come out the same way around and less extreme. The area of an impact is not drawn by hand, and the limit is the agency's.
- Ridership has no estimate without counts, and no premiums or calibration factors. Riders follow a day's trips with a response of 0.3 to 1.0, where the current app multiplies 0.6 for frequency and 0.7 for hours.
- Comparing two networks counts a new transit route as a major change, as agencies do.
- Demand is one figure per acre instead of nine weighted factors, so a place has the same demand whatever else is selected. Its classes mean the same in every region.
- Corridor Scoring is now Route reach, in residents and jobs instead of a score. The current app averages nine factors within half a mile, which ranks a short loop downtown above a long, frequent transit route. How often it runs is not part of it, because agencies run more where more people ride ([why](docs/archive/8a-after-studies.md#the-route-score-without-the-timetable)).
- Coverage has five classes of frequency at midday instead of one limit for the best part of the day, and transit routes that leave a stop the same way count together. **Any time** gives the current app's figures.
- A forecast's change goes to where people live and work inside each zone, not evenly over its land.
- Areas are 0.22% smaller. The current app measured them on a slightly larger Earth than its distances.
- Waiting at a crossing is not added where only paths meet, and only counts when walking is timed.
- Coverage draws circles around stops with 64 sides instead of 32, which finds up to 1% more residents.
- How often a transit route runs is the average time between trips at its stops, to the minute, in the best part of the day that lasts an hour or more. The current app used fixed hours of the day. A copy now gives the same answer as the original.
- Vehicles of a transit route in a timetable count a bus only while it works that transit route and waits afterwards. The current app counts it from its first trip there to its last, even when it spends the day elsewhere. On 762 bus routes of six agencies, 68 have at least two vehicles fewer and 135 have one or two more. Those whose buses never change, whole networks, hours and cost stay the same.
- Vehicles of a transit route with several patterns are the most needed at any one time, not the sum over patterns.
- Reach by transit includes places people get to sooner on foot.
- An exported GTFS file lists every trip. The current app's gives frequencies, which some programs ignore.
- Middle incomes are worked out from all households inside an area, not averaged over census areas.

## 3.0.0-alpha.1

- Preview site at `/v3/`.
- Projects save by themselves in the browser, apart from the current app's sessions. Two tabs cannot overwrite each other.
- Muted navy look with light and dark modes.
- Calculations carried over from the current app and matching its recorded values: timetables, merging and splitting lines, box selection, coordinates, population shares, class breaks, walk links, GeoPackage reading and filters, point icons, color ramps.
- Map with five base maps, one list for transit routes, features and layers, details beside it and a table below. Search finds your own things as you type, and places or coordinates on Enter.
- Draw points, lines, routes along streets, polygons and text. Drag points to reshape, pull new ones out of a line, snap to what is there, select with a box, merge, split, duplicate, measure, and set colors, icons, widths and opacity for several things at once.
- Transit routes: draw one or turn any line into one. Schedules by period for weekdays, Saturdays and Sundays; one way, both ways or separate paths; short turns; stops at cross streets or a spacing; length, run time, vehicles and cost per year as you change them, for one or several at once and in the table.

### Different from the current app on purpose

- A two-way line costs what two one-way lines cost. The current app counted one direction. A one-way line that is not a loop also pays for its vehicles coming back.
- New projects start at $200 per revenue hour with layover as 13% of revenue hours. The current app starts at $150 and 10 minutes, and its percent is of running time.
- Transit routes replace Services. Direction names come from the path until renamed.
- Undo replaces Unmerge. Splitting out a section is two splits. Delete does not ask first, because undo brings everything back.
- Every length uses one Earth radius. Splitting a line used to measure 0.12% longer than everything else.
