# Changelog

Versions are published as GitHub pre-releases until 3.0.0.

## Unreleased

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
- Analyze: **Area profile** shows who lives and works around any features or transit routes, by income, vehicles, age, race, language, housing and commuting, and colors the map by any figure. **Coverage** shows the share of residents and jobs near transit, and near frequent transit. **Reach** shows how far people can walk from one or more points in up to three times.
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
- The page loads about 140 KB less code.
- Choosing a point whose surroundings are too small to see moves the map in.
- A click inside the area around a point keeps the point selected.
- The streets reached show in gray.
- An added outline is not hidden by the details panel, nor by its own corners.

### Saved projects

- Projects are saved in a new form (version 4), with timetables, their dates and riders. Earlier ones still open, with their sites as points that keep their distance and look, and polygons as strongly filled as before.

### Different from the current app on purpose

- Areas are 0.22% smaller. The current app measured them on a slightly larger Earth than its distances.
- Waiting at a crossing is not added where only paths meet, and only counts when walking is timed.
- Coverage draws circles around stops with 64 sides instead of 32, which finds up to 1% more residents.
- How often a transit route runs is the average time between trips at its stops, to the minute, in the best part of the day that lasts an hour or more. The current app used fixed hours of the day. A copy now gives the same answer as the original.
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
- New projects start at $200 per revenue hour with layover as 15% of the round trip. The current app starts at $150 and 10 minutes.
- Transit routes replace Services. Direction names come from the path until renamed.
- Undo replaces Unmerge. Splitting out a section is two splits. Delete does not ask first, because undo brings everything back.
- Every length uses one Earth radius. Splitting a line used to measure 0.12% longer than everything else.
