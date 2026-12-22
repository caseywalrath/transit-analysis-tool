# Changelog

Versions are published as GitHub pre-releases until 3.0.0.

## Unreleased

- Preview site at `/v3/`.
- Projects save by themselves in the browser, apart from the current app's sessions. Two tabs cannot overwrite each other.
- Muted navy look with light and dark modes.
- Calculations carried over from the current app and matching its recorded values: timetables, merging and splitting lines, box selection, coordinates, population shares, class breaks, walk links, GeoPackage reading and filters, point icons, color ramps.
- Map with five base maps, one list for transit routes, features and layers, details beside it and a table below. Search finds your own things as you type, and places or coordinates on Enter.
- Draw points, lines, routes along streets, polygons and text. Drag points to reshape, pull new ones out of a line, snap to what is there, select with a box, merge, split, duplicate, measure, and set colors, icons, widths and opacity for several things at once.

### Different from the current app on purpose

- Undo replaces Unmerge. Splitting out a section is two splits. Delete does not ask first, because undo brings everything back.
- Every length uses one Earth radius. Splitting a line used to measure 0.12% longer than everything else.
