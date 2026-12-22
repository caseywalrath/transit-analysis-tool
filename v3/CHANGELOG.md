# Changelog

Versions are published as GitHub pre-releases until 3.0.0.

## Unreleased

- One Line tool instead of Line and Route. Follow streets and Transit route show before drawing and stay as you leave them. Follow streets can change partway through a line, with R, and for any stretch afterward with a right-click. Lines along streets start out orange like other lines, not teal.
- Choose Point, Stop or Site before placing one. Only a stop joins a transit route it is put on.
- Add GeoJSON, CSV, KML, KMZ and Shapefiles with the Add button or by dropping them on the window, in any projection. They become features, or a layer that keeps every column and shows them in the table.
- Open sessions from the current app: drawings, transit routes and schedules. The project already open is left alone.
- Keep several projects, and save one as a file to open elsewhere.
- Export the map as an image, the table as CSV, and shapes as GeoJSON, CSV, KML or Shapefile.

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
