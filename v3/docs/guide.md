# A short guide to version 3

For planners who are new to the tool, or who know version 2. The app itself has no instructions, so this page is here for the few things that are easier to read than to find.

Open it at https://caseywalrath.github.io/transit-analysis-tool/v3/. It needs a current browser and nothing else. Your work stays in your browser. Nothing is uploaded, except what a question needs: the area that you ask census figures or streets for.

## From nothing to a first answer

1. **Add**, then **Timetables**, lists the transit agencies around the map. One click adds an agency's published timetable. **File** adds a GTFS file, a project, or map layers (GeoJSON, KML, Shapefile, GeoPackage, CSV).
2. Click a transit route on the map or in the list. **Analyze** then starts with that route. With nothing selected, it starts with all of them.
3. The answer opens at the right. Change anything there and it follows by itself. Only an analysis that takes long waits for **Run**.

To propose something, draw it with the **Line** tool (**Follow streets** and **Transit route** are switches at the top), or choose **Edit a copy** in the menu of a timetable's transit route.

## Which analysis answers what

| Question | Analysis | Needs |
|---|---|---|
| Who lives and works around this? | Area profile | Any point, line, polygon or transit route |
| What share of people is near transit, and how often does it come? | Coverage | Transit routes with stops |
| How far do people get from here? | Reach | A point or stop. Transit routes, to go farther than on foot |
| Whom do service changes help or hurt? | Service equity | Transit routes; existing and proposed ones for a change |
| Where could transit do well? | Demand map | A study area, or something on the map |
| What does each transit route connect people to, and does it run often enough? | Route reach | Transit routes, or lines without a schedule |
| How long do trips take? | Travel times | Transit routes and places |
| How often does something come on each street? | Frequency | Transit routes with schedules |
| What does it take to run this? | Service and cost | Transit routes with schedules |
| How many riders would a change bring? | Ridership | Weekday riders of some transit routes |
| What happens at each stop? | Stops | Transit routes with stops |

Hold the pointer over a name in **Analyze** for a sentence about it.

## Comparing a proposal with today

Each transit route is **Existing**, **Proposed**, or **Existing and proposed**. Choose it in the details of the route, or for many at once in the table. A route copied from a timetable is proposed, and its original existing.

Once the two differ, results have a choice of network: Proposed, Existing or **Compare**, which shows what is gained and lost.

## With the costing tool

In the costing tool, **Open in analysis tool** on the Compare tab opens the chosen baseline and proposal here as one project. The menu of a trip profile opens that one alone.

- Trips, hours and cost stay the costing tool's. To try another line or other stops, choose **Edit a copy**.
- The link icon beside the project's name shows what is missing or has changed there. A dot means something waits. **Update** brings it in, and can be undone.
- **Send** takes your changed lines and stops there, with any transit routes that are only drawn here. You go through them in the costing tool, then **Update** here shows the original again with the changes in it. A timepoint stays in the costing tool, since trips have times at it.
- **Export**, **Costing tool** takes a project that began here there. The two are linked once it is imported.
- Another proposal is another project. It starts with the study area, places and layers of the last one.
- Both have to be open in the same browser. On another computer, a project file still opens and every analysis works, but nothing can be updated there.

## How sure a number is

- **Census figures** carry a margin of error. Hold the pointer over a number to see it.
- **Service and cost** is an estimate from hours, the rate per hour and layover. Set the rate to your agency's own in Settings first. In a project from the costing tool, the figures are the ones from there.
- **Ridership** is always three scenarios, and only from real counts. [How it was tested](methods/ridership-validation.md) says how far off it was on real changes. Use it to rank options, not as a forecast for a grant.
- **Method**, at the bottom of every result, says what the answer goes by. A link there can be changed. Plain text is fixed, and [Adjusting the analyses](adjusting.md) says why.

**Settings** (the gear) holds what the whole project goes by. A section with **Reset** beside its name is not as usual.

## Getting it out

Everything is under **Export**:

| Choice | For |
|---|---|
| Project file | Going on elsewhere, or sending it to a colleague. The app keeps projects in this browser only, so save one now and then |
| Map image | A report. Legend, scale, north and sources are on it |
| Print or PDF | One page with the map, the figures of the selected result and how they came about |
| Route sheets | A page for each selected transit route. With none selected, for each that shows |
| Table | What the table shows, while it is open |
| GeoJSON, CSV, KML, Shapefile | GIS software |
| GTFS | Trip planners and scheduling software |
| Costing tool | Runtimes, vehicle blocks and detailed costs. It opens with the selected transit routes, or all that show, as a new project |

**Present** shows the map alone, for a meeting. Esc leaves.

## Coming from version 2

- Version 2 stays where it is and keeps its own work.
- A session file saved in version 2 opens with **Add**, **File**. Its drawings and schedules come along. Analyses are done again.
- Not in version 3: FTA Small Starts, until FTA's new guidance is final, and streets from other sources than OpenStreetMap and Overture.

## Keys

| Key | Does |
|---|---|
| V, S, L, P, T, M | Select, Point, Line, Polygon, Text, Measure |
| R | Turns Follow streets on or off while drawing a line |
| Enter, Backspace, Esc | Finish a drawing, take back its last point, give it up |
| Shift | Right angles while drawing. With a click: several points |
| Ctrl and drag | Bends a stretch of a line |
| Ctrl+Z, Ctrl+Y | Undo, redo |
| Ctrl+D, Delete, F2, H | Duplicate, delete, rename, hide |
| Ctrl+A | Selects everything |
| / or Ctrl+F | Search |
| Ctrl+P | Print or PDF |

On a Mac, Ctrl is Cmd.
