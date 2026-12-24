# Phases as planned

> A record: every phase is finished. The [archive](README.md) has what each brought. Numbers such as 7.6 are sections of the [old plan](README.md#where-the-plan-went).

## 9. Phases

Each phase ends merged to `main`, visible at `/v3/`, with the lead having looked at it. Classes are defined in `AGENTS.md`: **P** planner, **I** implementer, **S** structural.

| Phase | You can then… | Needs | Size | Release |
|---|---|---|---|---|
| 0. Groundwork | See the navy starter | | M | |
| 1. Frame and map | Move around the map, open and fold panels | 0 | M | |
| 2. Drawing | Draw, style, group, edit, undo, save | 1 | L | |
| 3. Transit routes | Give routes schedules and stops, see cost | 2 | L | `alpha.1` |
| 4. In and out | Open 2.x drawings, add files, export | 2, 3 for schedules | M | |
| 5. People, jobs, streets | See residents and jobs around a point | 1; engines can start after 0 | L | |
| 6. Area profile, Coverage, Reach on foot | **Use 3.0 on real work** | 3, 5 | M | `alpha.2` |
| 7. Feeds, stops, cost | Load GTFS, copy routes, reach by transit | 6 | L | `alpha.3` |
| 8. Demand and transit routes | Map demand, score transit routes, use forecasts | 6 | M | `alpha.4` |
| 9. Compare, equity, ridership | Test a proposal against today | 7, 8 | L | `beta.1` |
| 10. Finish | Present and print; switch over | 9 | M | `3.0.0` |
| 11. Costing link | Open a pair from the costing tool, keep it up to date, send lines and stops back | 7, 9 | L | |

Sizes are relative to each other. Phases 7 and 8 can run side by side after 6. Engine ports (table in 9.11) can run beside phases 1 to 4, because they touch only `src/engines/` and `test/`.

### 9.0 Groundwork
No sub-plan needed.

| Task | Class | Done when |
|---|---|---|
| 0.1 Replace the starter's tokens and font with section 4; add dark mode | I | Contrast test covers every listed pair in both modes |
| 0.2 Project types, `edit`, undo, gestures | P | Property test: any sequence of edits, undone, returns the original; redone, the final |
| 0.3 Project storage: projects, files, cache, "Not saved" | P | A browser test reloads and finds the project; a second tab does not overwrite the first |
| 0.4 `test/copy.test.ts` and the import-direction test | S | Each fails on a planted violation |
| 0.5 `checkGolden` accepts `skip` and `changed` lists, each entry with a reason | S | An unlisted missing port still fails |
| 0.6 Browser tests with Playwright and accessibility checks, network stubbed; added to `ci.yml` | I | CI runs them |
| 0.7 Shared controls: button, icon button, segmented choice, field, number with unit, select, menu, tooltip, slider, tabs, progress, warning | I | A page at `/v3/controls.html`, not published, shows every state |
| 0.8 Worker with cancel and progress | P | A canceled job never delivers a result |

Gate G1.

### 9.1 Frame and map
Sub-plan: short.

Layout and folding; MapLibre with base maps and the CARTO key fallback; layer order (reference, results, drawings, highlights) owned by one module; selection shared by map, list and table; list with groups, renaming, reordering and menus; details panel; table shell; search; keyboard shortcuts.

Map layer order, selection and hit testing are P. Everything else is I.

**Done when:** a sample project loads and every part of 6.1 to 6.3 responds; the map has at least 600 px at a 1,280 px window with both panels open.

### 9.2 Drawing
Sub-plan: yes. It must cover hit testing, snapping, editing and what each gesture commits.

Point, Line, Polygon, Text and Measure (Line and Route were two tools until L15); vertex editing, drag, midpoint insert, delete; box select within Select; duplicate, merge, split; groups; Look section with color, icon, line style, size and opacity; right-click menu; multi-select editing.

Ports: point icons, layer palettes, merge, split, box select, bulk-edit rules, coordinate reading.

**Done when:** every edit above is one undo step; Esc cancels any drawing; drawing 500 features stays smooth.

### 9.3 Transit routes
Sub-plan: yes.

Transit route details; directions and patterns, including a different return path and loops; the schedule control; stops along a path, by cross street or spacing; stop linking by dragging or drawing; live length, run time, vehicles and cost; the table for transit routes and stops.

**Done when:** the first test in 7.6 passes; a transit route with a short turn and a separate return path can be built without help; a schedule passing midnight costs correctly.

Gate G2 at the start, G3 at the end. Release `alpha.1`.

### 9.4 In and out
Sub-plan: yes, for the 2.x import.

- **2.x sessions** (saved files of every format version, 1 to 4).

| 2.x | 3.0 |
|---|---|
| Points, lines, routes, polygons, labels, text boxes | Same drawings; labels and text boxes become Text. Name, resolved color, group and hidden state kept |
| Lines and routes sharing a `serviceId` | One transit route. Opposite directions pair up; several in one direction become patterns |
| One line or route, direction "Both" or blank, with a schedule, stops or a service name | One transit route, both directions on one path |
| Loop, CW, CCW | Loop |
| A single one-way direction | One direction only |
| None of schedule, stops or service name | Stays a plain drawing |
| `service` bands, `mode`, `avgSpeed`, `runTime` | Schedule, mode, speed, run minutes. Bands go on the direction or pattern where they differ |
| Points with `associatedRoutes` or a stop ID | Stops, linked |
| Lines marked as walk connectors | Walk links |
| Name such as "15 Colfax" | Number 15, name Colfax |
| Everything else | Not imported |

- **Files:** CSV, GeoJSON, KML and KMZ, Shapefile as drawings or as a layer; project file.
- **Exports:** features in four formats, table, project file, map image.

**Done when:** a set of real 2.x sessions, including one with three-pattern routes, opens with the right number of transit routes, directions and stops, and the same weekday trips per direction as 2.x.

### 9.5 People, jobs, streets
Sub-plan: yes. Mostly P: wrong answers here still look right.

Census client and cache; jobs workflow and loader; city and county boundaries as polygon features; block-level counting (7.2); streets by map square; walking model; `near` (7.1); the study setup panel; walk links and closed streets.

Before porting anything without recorded values (street graph, walking areas, area counting), record results from 2.x for a small fixed street extract and census sample, and test the port against them.

**Done when:** selecting a point shows residents, jobs and its area, matching 2.x for the same inputs within rounding; pulling the network cable gives a warning, never a wrong number.

### 9.6 Area profile, Coverage, Reach on foot
Sub-plan: one, covering all three and the shared result frame: create, refresh, out of date, rename, hide, duplicate, delete, table, Method, export.

**Done when:** the Denver test project gives 2.x's Coverage figures for the same settings; a result refreshes as a stop is dragged; each analysis works with keyboard only.

Gate G4. Release `alpha.2`, the first goal (L11).

### 9.7 Feeds, stops, cost
Sub-plan: yes.

Feed loading in the worker; the feed as a layer with its transit routes, date, parts of the day and problems; copying a transit route with schedule and stops; feeds as networks; Service and cost; Stops with transfers; the hours chart; ridership counts by route, day type and stop; Reach by transit; GTFS export.

**Done when:** copied trips per day equal the timetable's; two feeds can be open at once; an exported feed loads back with the same trips.

### 9.8 Demand and transit routes
Sub-plan: yes.

One score (7.3); Demand map with its measures, supported frequency and Not near transit; Route scores; Travel times; seven more census figures; population forecasts (7.4); GeoPackage layers with filter, color and table; places and OpenStreetMap transit layers; timetables from a public catalog. [Sub-plan](8-demand-and-routes.md).

**Done when:** a score does not depend on what else is chosen, and follows real riders better than 2.x's does; a forecast's total is preserved; a regional agency's zones load without other software. Matching 2.x's recorded scores was dropped with its method (G5).

Gates G4a and G5, both decided.

**8a**, after the lead read the [consultant studies](../research/consultant-studies.md): Frequency, Coverage by frequency and group, Underserved, standards, riders against frequency, and route scores without the timetable. [Sub-plan](8a-after-studies.md).

### 9.9 Compare, equity, ridership
**9c**, after the lead's first visit as someone new: Route reach, what a result is about first, Run for slow ones, classes that can be set, and no dead ends. [Sub-plan](9c-first-use.md).

Two sub-plans: Compare with Service equity, then Ridership. Each starts with a written method for the lead (G6, G7) before any building.

**Done when:** sections 8.8 and 8.9 are met, and the method notes for both are in `v3/docs/methods/`. Release `beta.1`.

### 9.10 Finish
Sub-plan: [Phase 10](10-finish.md), with the steps of the switch in its section 5. Everything but the switch is built.

Present; PDF, whose method line names every setting that is not as usual (`isAdjusted` in `src/project/settings.ts`); transit route sheets; a pass over every screen against section 2; performance targets; accessibility review by hand; tablet layout; a short user guide in the repository, not in the app; the switch: 3.0 to the main address, 2.x to `/v2/`, old addresses still working.

Gate G8. Release `3.0.0`.

### 9.11 Engine ports

Mechanical, one task card each, class S unless noted. File names are under `js/core/` or `js/projects/`; test names are in `test/cases/`.

| 2.x engine | Recorded cases | For phase | Notes |
|---|---|---|---|
| walk-cost | 17 | done | |
| coord-parse | 19 | 1 | |
| point-icons, layer-palettes | 36, 44 | 2 | Skip 2.x style-cascade cases |
| merge, split, box-select, attr-bulk | 79, 64, 58, 14 | 2 | I. Geometry only; transit fields follow the new model |
| analysis-network | 26 | 3 | I. Input becomes `TransitRoute` |
| route-costing | 29 | 3 | P. `changed`: both directions always counted |
| gpkg-reader, gpkg-filter | 87, 47 | 8 | |
| prefetch-grid, connector-graph, walk-shape | 28, 20, 7 | 5 | |
| apportion, choropleth | 20, 17 | 5, 6 | |
| gtfs-schedule | 226 | 3 | I. Largest port; split reading, storing and querying |
| gtfs-browse, gtfs-export, raptor | 43, 19, 14 | 7 | |
| service-compare, service-equity | 9, 24 | 9 | |
| ridership-scoring | 25 | 9 | Only the frequency and span functions; skip the rest |
| transit-coverage | 34 | 6 | Only the frequency functions; skip text formatting |

Not ported: tpi-scoring, cdot-roads, featureserver-roads, walk-tiles, walk-audit, travelshed, trip-builder, module-buffers, corridor-scoring, feature-ids, feature-refs.

### 9.12 Costing link
Sub-plan: [Phase 11](11-costing-link.md), which covers both repositories. All parts are built.

Stops from another scenario; linked pairs with a flag and a drawer in both apps; lines and stops sent back. It does not wait for G8, nor G8 for it.

Gates G9 to G12, answered as recommended.

## 15. Coverage check

Where each part of 2.x lands. A sub-plan that finds something missing from this table adds it here before building.

| 2.x | 3.0 | Phase |
|---|---|---|
| Point, line, route, polygon | Same | 2 |
| Labels, text boxes | Text | 2 |
| Measure, Coordinates | Measure; Search for "go to" | 1, 2 |
| Box select, bulk edit | Select | 2 |
| Merge, unmerge, split | ⋯ and right-click menus. Unmerge becomes undo | 2 |
| Attributes dock, Appearance, style drawers | Details | 1, 2 |
| Attribute Summary, GeoPackage table | Table | 1, 3, 8 |
| Features and Layers tabs | List | 1 |
| Services, time bands, directions | Transit routes and the schedule control | 3 |
| Display and analysis buffers, walkshed points | Near | 5 |
| Save State, autosave, recents | Project file, autosave, project list | 0, 4 |
| CSV, KML, Shapefile, GeoJSON import and export | Add, Export | 4 |
| GeoPackage | Layer | 8 |
| GTFS viewer, route browser, stop selection, day parts | Feed layer, groups, study setup | 7 |
| GTFS export | Export | 7 |
| City boundaries | Polygon features | 5 |
| OSM stops, routes, places | Layers | 8 |
| LODES upload | Automatic | 5 |
| Projections CSV | Population forecast | 8 |
| Feature Area Analysis | Area profile | 6 |
| Transit Coverage | Coverage | 6 |
| Walkshed | Reach, and Near | 5, 6 |
| Transit Travelshed | Reach, by transit | 7 |
| Transit Propensity | Demand map | 8 |
| Corridor Scoring | Route reach | 8, 9c |
| Route Costing, GTFS Service & Cost | Service and cost | 3, 7 |
| GTFS stop reports | Stops | 7 |
| GTFS Compare | Compare | 9 |
| Title VI | Service equity | 9 |
| Ridership Forecasting | Ridership | 9 |
| Present mode, legends | Present, one legend | 1, 10 |
| FTA Small Starts | Waiting on FTA | |
