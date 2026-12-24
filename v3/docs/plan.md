# Transit Analysis Tool 3.0: implementation plan

**Status:** phases 0 to 10 are built, except the switch of addresses at the end of phase 10, which waits for gate G8. Phase 11, the link with the costing tool, is built and waits to be merged. All other gates are answered. No pre-release has been made on GitHub yet.
**Sources:** [audit.md](audit.md), the nine-screen prototype set ([private link](https://claude.ai/artifact/9EGhGyN8qbBES9BsUw22js)), and the project lead's notes and answers of 2026-12-22.
**Order of authority:** section 1 of this plan, then the rest of this plan, then the audit, then the prototypes. The prototypes predate several decisions; section 6 lists what changed.

| If you are | Read |
|---|---|
| The project lead | Sections 1, 2, 9 and 12 |
| Planning or building a phase | Everything, once. Then sections 2 to 8 and your phase |
| Building one task card | The card, sections 2 to 4, and what the card names |

## Contents

1. [Decisions](#1-decisions)
2. [Design rules](#2-design-rules)
3. [Words](#3-words)
4. [Look](#4-look)
5. [How it is built](#5-how-it-is-built)
6. [Screens](#6-screens)
7. [Calculation rules](#7-calculation-rules)
8. [The analyses](#8-the-analyses)
9. [Phases](#9-phases)
10. [How agents work on this](#10-how-agents-work-on-this)
11. [Testing](#11-testing)
12. [Still to decide](#12-still-to-decide)
13. [Left out](#13-left-out)
14. [Risks](#14-risks)
15. [Coverage check](#15-coverage-check)
16. [Progress log](#16-progress-log)

---

## 1. Decisions

Settled by the project lead. Do not reopen them in a sub-plan. If one turns out to be unworkable, stop and explain why.

| # | Subject | Decision | What it means for the build |
|---|---|---|---|
| L1 | Transit terms | "Services" goes. Drawing features keep their names; transit routes are their own thing | Section 3 |
| L2 | Color | Muted navy, close to 2.x. Not the Transit Map tool's purple | Section 4 |
| L3 | Parsimony | No explanatory text, unnecessary counts or other filler. If the user must be told what to do, change the design | Section 2. Checked at every review |
| L4 | Old projects | A 2.x session brings its drawings and schedules only | No migration of analysis settings, results, feeds, jobs or layers |
| L5 | Layout | Project list on the left, details on the right, table along the bottom | Section 6 |
| L6 | FTA Small Starts | Not in 3.0 until FTA's rules are final | Area profile must still report the station-area figures it would need |
| L7 | Streets | OpenStreetMap only | No CDOT, First and Last Mile tiles, FeatureServer or street-file import |
| L8 | Title VI | One equity tool driven by Compare, with editable policy limits, named Service equity | Section 8.9 |
| L9 | Ridership | Two cases: change an existing route, or add a new one. Always a range. No estimate without real counts | Section 8.8 |
| L10 | Future population | Any agency's file, any years. The app does the crosswalk. Any analysis can use a future year | Section 7.4 |
| L11 | First goal | Draw, Coverage and Reach | Phases 0 to 6 |
| L12 | Near a stop | Straight line by default; along streets is a switch | Section 7.1 |
| L13 | 2.x | Left alone while 3.0 is built. No fixes, no features | Do not edit anything outside `v3/`, except shared workflow files a task names |
| L14 | Sharing | Project file, map image and PDF. No share link | Section 6.7 |
| L15 | Drawing lines | One Line tool instead of Line and Route, with **Follow streets** and **Transit route** switches that show before drawing. Follow streets can change partway through a line | [Sub-plan](plans/4a-drawing-tools.md). Refines L1: "route" is no longer a kind of drawing |
| L16 | Placing points | The Point tool offers **Point** and **Stop** before placing. What is chosen is what is placed: only a stop joins a transit route. Every point and stop shows what is near it, so there is no third kind for that | [Sub-plan](plans/4a-drawing-tools.md), changed by [5a](plans/5a-after-testing.md) |

Two facts behind L6 and L8, checked on 2026-12-22:

- U.S. DOT removed disparate-impact liability from its Title VI regulations, effective June 11, 2026 ([Federal Register 2026-11790](https://www.federalregister.gov/documents/2026/06/11/2026-11790/rescinding-portions-of-department-of-transportations-title-vi-regulations-to-conform-more-closely)). Whether FTA has revised Circular 4702.1B was not confirmed. Agencies may still test equity under board policy, state law or grant terms.
- FTA proposed new Capital Investment Grants guidance on October 1, 2026, with one cost-effectiveness measure for all project types and changed land use scoring. It takes effect as soon as it is final ([notice 2026-20179](https://www.govinfo.gov/content/pkg/FR-2026-10-01/pdf/2026-20179.pdf)).

---

## 2. Design rules

### 2.1 What may appear on screen

Every visible word or number is one of these, or it is removed:

1. A **name** the user or the data gave something.
2. A **value** that answers a question the user asked.
3. A **label** for a control or a value, three words or fewer where possible.
4. A **warning** that a number is wrong, incomplete or out of date.

### 2.2 What does not appear

- Subtitles or descriptions under titles, and instructions ("Select a route to…").
- Counts of things the user can see: features in a group, stops on a route, areas on a map, rows in a file.
- Notes about how the app works ("Used by every analysis", "Nothing is replaced").
- Success messages. The result appearing is the message.
- Empty-state text. An empty section is not drawn at all, heading included.
- Info buttons, tours and tips.
- In a result, settings that repeat the study setup or that few people change. They are in Settings, and Method links to them ([Adjusting the analyses](adjusting.md)).

### 2.3 Where necessary information goes instead

| Information | Place |
|---|---|
| Method, sources, dates, settings used | Exports, and **Method** at the bottom of a result. There, what is a link can be changed, and what is plain text is fixed |
| A problem with a number | Beside that number, in a few words, with the action that fixes it if there is one |
| Something the user cannot do yet | The control is not shown. If its absence would puzzle, show it disabled with a tooltip |
| A long-running step | A thin progress bar on the thing being worked on, with Stop |
| An action that failed | One line where the action was taken, with Retry |

### 2.4 Behavior that replaces explanation

- Show the effect while the user is choosing: buffers, stops, lengths and costs update live.
- Good defaults, so a first result needs no setup.
- Everything can be undone, so no "are you sure" except when leaving unsaved files behind.
- Results refresh by themselves, downloads included. The old answer stays, faded, until the new one is there. Only one that takes more than about 5 seconds waits for **Run**, and says **Out of date** until then ([9c](plans/9c-first-use.md)).

### 2.5 The review question

At every review gate, list the visible words and numbers in each new screenshot and mark each one name, value, label or warning. Anything unmarked is removed or the control is redesigned. Record the count removed in the progress log.

A test enforces the mechanical part (`test/copy.test.ts`, phase 0): text in `src/ui/` longer than six words fails unless it is defined in `src/ui/warnings.ts` or `src/ui/about.ts`, and the banned terms in section 3 fail anywhere in `src/ui/`.

---

## 3. Words

### On screen

| Term | Means |
|---|---|
| **Point, Line, Polygon, Text** | The drawing tools and what they make |
| **Follow streets** | Whether a stretch of a line runs along streets or straight |
| **Transit route** | The thing riders use: number, name, mode, schedule, cost. Same word for bus and rail, as in GTFS |
| **Direction** | Eastbound, Inbound and so on, within a transit route |
| **Pattern** | One path that trips follow. Shown only when a direction has more than one |
| **Stop** | A point where a transit route stops |
| **Near** | How far around a point or stop counts, and who is there |
| **Study area** | The polygon that results are limited to |
| **Frequency, Hours** | How often, and from when to when. "Headway" is accepted in tables and exports |
| **Network** | **Existing** or **Proposed**. Each transit route is in one or both |
| **Service** | The general sense only: "frequent service", "service equity" |

Banned in the interface: "Service" or "Services" for a thing that can be created, chosen or listed; "service area" for the area around a stop; "CDI", "TPI", "MSC", "LODES", "ACS", "GEOID" outside Method, Sources and exports; "isochrone", "travelshed", "walkshed" (use **Reach**).

A drawing is never called a route (L15). "Route" alone is fine where it can only mean a transit route, as in "Route 1". Otherwise write "transit route". The prototypes' "Area" tool goes back to **Polygon**.

### Between people and agents

"Line feature", "polygon feature" and "point feature" for drawings. "Transit route" for transit. Never "route" alone in a task card. In code a line feature is a `LineFeature`, or a `RouteFeature` when some of it follows streets ("route feature" in older notes). Also: `TransitRoute`, `Direction`, `Pattern`.

---

## 4. Look

2.x's family: white surfaces, cool grays, one restrained navy, Inter. The accent marks what is active or selected and the one main action on a surface. It never decorates.

| Token | Light | Dark | Use |
|---|---|---|---|
| `--ink` | `#263245` | `#e4e9f0` | Text |
| `--ink-2` | `#445064` | `#c9d2de` | Secondary text, icons |
| `--muted` | `#5b6779` | `#a3afc0` | Labels |
| `--surface` | `#ffffff` | `#1a2230` | Panels, header |
| `--panel` | `#f4f6f8` | `#232d3d` | Table headers, inset areas |
| `--rule` | `#e2e6eb` | `#303b4d` | Dividers |
| `--control-edge` | `#7c8a9e` | `#7a899e` | Input borders |
| `--navy` | `#2b4a70` | `#a9c3e3` | Active text and icons, links |
| `--navy-fill` | `#2b4a70` | `#3d6491` | The main button |
| `--navy-hover` | `#213a59` | `#4a729f` | |
| `--soft` | `#e6ecf3` | `#2b3a50` | Selected row, active tool |
| `--focus` | `#6f88a8` | `#7f97b5` | Focus outline |
| `--danger` | `#b3363e` | `#f0959b` | Errors, delete |
| `--warn` on `--warn-soft` | `#7a5210` on `#fbf3e0` | `#e8c77a` on `#3a3220` | Out of date, incomplete |

Checked in both modes: text colors reach 4.5 to 1 on `--surface` and `--panel`, `--muted` also on `--soft`, and white on both button fills. Control edges and focus reach 3 to 1 on `--surface` and `--panel`.

- Type: Inter, 11 / 12 / 13 / 14 / 17 / 22 px, weights 400, 500, 600. Numbers in tables and values use tabular figures. The starter page's DM Sans is replaced.
- Space 4 / 8 / 12 / 16 / 24. Corners 6 px on controls, 10 px on floating map elements. One shadow, for things that float over the map.
- Icons: one outline set (Lucide, as in the Transit Map tool). Drawing tools have a word under the icon. Other icon buttons have a tooltip. Each analysis in a menu has a sentence on hover, as the lead asked (`src/ui/about.ts`).
- Map data colors are separate from interface colors and never use the interface navy. Ramps and the 31 point icons carry over from 2.x (`js/core/layer-palettes.js`, `js/core/point-icons.js`).
- Dark mode exists from phase 0, through tokens only.
- Transit routes default to eight distinct colors in a fixed order. Any can be changed.

---

## 5. How it is built

### 5.1 Shape

```
v3/src/
  project/     The saved project: types, edits, undo, file format, 2.x import
  engines/     Calculations. Pure: no page, map, network or React
  data/        Fetching and caching: census, jobs, streets, places, basemaps
  worker/      Runs heavy engines off the page's main thread
  analyses/    One folder per analysis: inputs, run, result, panel, map layers, export
  map/         MapLibre: layers, drawing, editing, hit testing. No React
  ui/          React: shell, panels, table, controls, warnings.ts
  storage.ts   All browser storage
  styles.css   Tokens and shared styles
```

Dependency direction, enforced by a test in phase 0: `engines` imports nothing outside itself. `project` may import `engines`. `data` and `worker` may import `project` and `engines`. `analyses` may import all of those. `map` and `ui` may import anything except each other; they communicate through the project store and `src/view.ts`.

Libraries allowed: MapLibre GL, React, Turf (separate packages), Immer, fflate (ZIP), Lucide, a shapefile reader, and proj4 for projections. GeoPackages are read by our own small reader (`src/engines/files/sqlite.ts`), which is far smaller than sql.js. Anything else needs a reason in the sub-plan. All are bundled; nothing loads from a CDN.

### 5.2 The project

One plain, immutable object. Results, exports, undo and saving all read it.

```ts
interface Project {
  format: 'transit-analysis'; version: 7
  id: string; name: string
  study: Study
  features: Record<Id, Feature>            // point | line | route | polygon | text
  transitRoutes: Record<Id, TransitRoute>
  groups: Record<Id, Group>                // hold features and transit routes
  layers: Record<Id, Layer>                // reference data
  results: Record<Id, Result>
  order: Id[]                              // list and drawing order
  files: Record<Id, FileRef>               // feeds and GeoPackages, stored apart
  feedDetails?: FeedDetails                // agency and dates of the last GTFS export
}

interface PointFeature  { type: 'point'; at: LngLat; role: 'stop' | null; stopCode?: string; near?: NearRule }
interface LineFeature   { type: 'line'; path: LngLat[]; walkLink?: boolean }
interface RouteFeature  { type: 'route'; path: LngLat[]; waypoints: number[]; straight?: number[] }
                                         // waypoints are positions in path; straight lists legs that leave the streets
interface PolygonFeature{ type: 'polygon'; parts: LngLat[][][] }   // cities and counties can have several areas
interface TextFeature   { type: 'text'; at: LngLat; text: string }
// every feature: id, name, groupId?, look?, notes?, hidden?

interface TransitRoute {
  id: Id; number: string; name: string; mode: Mode; color: string; groupId?: Id
  loop: boolean
  directions: Direction[]                  // one if loop, else two unless one-way
  schedule: Schedule
  speedMph: number; costPerHour?: number; hidden?: boolean
  riders?: Riders                          // average boardings by type of day; stops have them too
  replaces?: RouteKey                      // `layer/route` of a feed that it stands in for
  network?: 'existing' | 'both'            // proposed otherwise. A feed has its own, and one for any of its transit routes
}
interface Direction { id: 0 | 1; name: string; patterns: Pattern[] }
interface Pattern {
  id: Id; name?: string
  path: { featureId: Id; reversed: boolean }
  stopIds: Id[]                            // point features; order comes from the path
  schedule?: Schedule; runMinutes?: number // only where it differs
}
interface Schedule { weekday: Band[]; saturday: Band[] | 'none'; sunday: Band[] | 'saturday' | 'none' }
interface Band { from: Minutes; to: Minutes; everyMin: number }   // may pass midnight

interface Study {
  areaId: Id | null
  census: { level: 'blockGroup' | 'tract'; year: number; partial: 'residents' | 'land' | 'whole' }
  future: { layerId: Id; year: number } | null
  near: { point: NearRule; bus: NearRule; rail: NearRule }
  day: 'weekday' | 'saturday' | 'sunday'; dayParts: DayParts   // each feed has its own dates, on its layer
  walking: { speedMph: number; majorCrossingSec: number; minorCrossingSec: number; closedStreets: number[] }
  cost: CostSettings
  lowIncome: 'poverty' | 'twicePoverty'
  assumptions?: Partial<Record<AssumptionId, number>>   // only what is not usual. src/project/assumptions.ts has the rest
}
interface NearRule { along: 'straight' | 'streets'; miles?: number; minutes?: number }

interface Result { id: Id; kind: AnalysisKind; name: string; inputs: unknown; inputsHash: string; output: unknown; look?: Look; hidden?: boolean }
```

Rules the types cannot show:

- **IDs are random strings**, never positions in a list, and are never reused.
- **A two-way path is one drawing used by two directions**, the second with `reversed: true`. This removes the "Both" value and the half-price error with it.
- **A drawing used by a transit route is not listed separately.** The transit route represents it.
- **Stops are shared.** One stop can belong to many patterns. Deleting it removes it from each.
- **A network can be a feed, drawn transit routes, or a feed with some routes replaced.** That last case is how a proposal is tested against today's service.
- **No analysis invents data.** A transit route without stops uses its path and says so in the result. An analysis that needs stops offers to add them.
- **Shared settings live in `study` once.** An analysis stores a different value only if the user changed it there.

### 5.3 Changing the project, and undo

`edit(label, change)` is the only way to change a project. It keeps the previous object for undo, so undo cannot miss an edit. That is the 2.x fault this design exists to prevent.

- A drag, a slider or typing in one field is one step, through `beginGesture()` and `endGesture()`.
- The view (selection, open panel, map position) is kept apart and is not undone.
- Saving a result, deleting one, importing a file and removing a layer are all ordinary edits.
- Undo keeps 100 steps. Large files stay in the file store and are referred to by ID.

### 5.4 Saving

- Projects autosave to the browser as `mat3:projects`, and files as `mat3:files`. Downloaded data sits in `mat3:cache` and can always be cleared without loss.
- **Project file:** `.transitproject`, a ZIP of `project.json` and the original data files. Opening one never replaces the current project; it opens as another.
- `version` starts at 1. Any change to the saved shape adds a migration and a saved sample to `test/fixtures/projects/`.
- If storage is full, the header shows **Not saved** with **Save file**.

### 5.5 Heavy work

Streets, walking areas, large unions, feed reading and trip routing run in one worker with `run(job, input, { signal, onProgress })`. A newer request for the same thing cancels the older one. Engines receive and return plain data, so they run the same way in tests.

Targets on an ordinary laptop, carried over from 2.x where it had them:

| Action | Target |
|---|---|
| Any drag or slider | No visible lag; no page freeze over 100 ms |
| Load a feed the size of Denver's RTD | 15 s, freezes under 250 ms |
| Coverage for 100 stops, data already downloaded | 2 s |
| First load of the app | 600 KB compressed, not counting maps and data |

### 5.6 Outside data

Every source goes through `src/data/`, with a cache, a timeout, one retry, cancellation and a typed failure. No analysis calls `fetch`.

| Data | Source | Notes |
|---|---|---|
| Census boundaries, block populations | TIGERweb | Works from the browser |
| Census figures | Census API | Same public key as 2.x, in `src/config.ts` |
| Jobs | Our own site | The Census jobs server does not allow browser downloads (checked 2026-12-22), which is why 2.x needs a download and re-upload. A workflow fetches each state's file, keeps the block code, total jobs and earnings columns, and saves them to a `data` branch. `pages.yml` copies that branch to `/v3/data/`. All states are 14 MB, 0.3 MB for Colorado. The newest year differs by state: 2024 for most, 2021 for Michigan, 2016 for Alaska, none for Puerto Rico. The workflow takes each state's newest year and records it; a study crossing states with different years gets a warning |
| Streets | Overture Maps (OpenStreetMap's streets, published monthly), otherwise Overpass | Fetched in fixed map squares around what is needed and cached, reusing `js/core/prefetch-grid.js`. Overture's is one file on Amazon's storage, read in parts, so no server can be busy. The two are never mixed, because their streets would not meet. About 1 MB for each square mile and a half of a dense city. Cross streets for naming stops still come from Overpass, whose answers for a whole route are far smaller |
| Snapping a route feature to streets | Cached streets where present, otherwise OSRM | As in 2.x |
| Places, transit stops and routes | Overpass | Whatever the map shows, a layer for each kind, which stays put. **Refresh** in its ⋯ menu asks again for the same area |
| Timetables | [Mobility Database](https://mobilitydatabase.org) | A public list of what agencies publish, with a daily copy of each. The list is kept for a day. The last day of each is read from the end of its file, without the rest |
| City and county boundaries | TIGERweb | Polygon features, from Search |
| Location search | Nominatim | On Enter only, never as you type |
| Base maps | CARTO, Esri, OpenStreetMap | As in 2.x |

---

## 6. Screens

Prototype names in parentheses. "Changed" lists what the build must do differently from the prototype.

### 6.1 Frame (Main)

```
[mark] Project name   undo redo            Add   Analyze   Export   Present
+--------------+-------------------------------------+------------------+
| Search       |  Select Point Line Polygon Text     |  Details         |
| Results      |             Measure                 |  (only when      |
| Transit      |                                     |   something is   |
|  routes      |              Map                    |   selected)      |
| Features     |                                     |                  |
| Layers       |  legend                    zoom     |                  |
|              +-------------------------------------+                  |
|              |  Table (only when opened)           |                  |
+--------------+-------------------------------------+------------------+
```

- Left panel 280 px, right panel 340 px, both can be folded away. The map keeps at least 600 px at a 1,280 px window; below 1,100 px the left panel folds by default.
- **Project name** opens the project in the right panel: name, and the study setup. This replaces the separate study setup screen.
- **Search** finds things in the project as you type, and places or coordinates on Enter. It replaces the location search box and the Coordinates tool's "go to".
- **Changed:** no counts, lengths or percentages in the list. No "Edit all" links: clicking a group selects its members. No subtitles. Eye icons appear on hover and stay visible only for hidden things. Polygon, not Area. A Transit routes section, separate from Features.

### 6.2 List

- Sections in fixed order: Results, Transit routes, Features, Layers. An empty section is not drawn.
- Click selects. Double-click renames. Drag reorders or moves into a group. Right-click or ⋯ gives the same menu as on the map.
- Groups can hold transit routes and features, and can be chosen in any analysis.
- A feed opens like a group to its transit routes, which can be selected, hidden and found by searching. It starts closed.
- An out-of-date result has a small dot. Nothing else is appended to rows.

### 6.3 Details (Main, DrawRoute)

Selecting several things shows the fields they share, with "Mixed" where they differ (rules from `js/core/attr-bulk.js`).

| Selected | Shows |
|---|---|
| **Transit route** | Number, name, color, mode. Schedule. Directions (patterns only if more than one). Length, vehicles, cost per year. Look |
| **Point** | Name. Near: distance, residents (their margin of error on hover), jobs, area |
| **Stop** | The same, with its stop code and the transit routes serving it |
| **Several points or stops** | One area around all of them, nobody counted twice |
| **Line** | Name, length, **Transit route** (None, New, or an existing one). Look |
| **Polygon** | Name, area. **Study area** switch. Look, with Fill and Border apart |
| **Layer** | Forecast, if it has one. Filter. Look, with **Color by**: any column of numbers in classes, or of text with a color for each value |
| **Result** | Section 8 |

Notes sit behind ⋯ until there is one. Merge, split and duplicate are in ⋯ and in the right-click menu.

**Schedule control.** Weekday, Saturday, Sunday tabs over a bar of time periods. Drag an edge to change hours, click a period to set its frequency, click a gap to add one. The same control edits one transit route, one direction or several at once. It is the only schedule editor.

**Project and settings.** The project's name opens a menu under itself: its name to edit, New, Open, and the other projects. **Settings**, at the right of the header, opens the right panel over whatever is selected, which comes back when it closes. It always lists every section, folded, so that a setting can be found before it matters. A link from a result opens the section it is about.

**Sources**, a link at the bottom of a point's details, is the one place that names the datasets: source, years, how many census areas, what jobs leave out, and the **Partly inside** choice in use, which opens Settings.

### 6.4 Drawing (DrawRoute)

- One bar under the toolbar. For Line it opens with the tool and starts with two switches, **Follow streets** and **Transit route**, both remembered (L15). For Point it opens with the tool and has only **Point** and **Stop**, remembered (L16), centered under the tool. For Polygon it opens with Freeform, Rectangle, Square, Hexagon and Circle. While drawing, any tool's bar has length, Undo point and Finish. Esc cancels; Enter or double-click finishes.
- New points snap to existing features, transit routes and stops.
- **Stops along a transit route:** Cross streets, a spacing, or None, in its details. Stops are named by cross street.
- **Changed:** no stop list in the panel (the map and table show it) and no "Click to add…" text.
- Right-click a stretch of a line to switch **Follow streets** or **Bend** for that stretch. A right-click on a point is only about that point.
- One point or stop at a time; Shift+click places several. Shift holds right angles in lines, polygons and measurements.
- A dot in the middle of each stretch becomes a point with a click, and a bend with Ctrl. Details in [phase 7b](plans/7b-drawing-controls.md).

### 6.5 Add (AddData)

- A menu of three: **File** opens the computer's file chooser, **Timetables** lists the agencies around what the map shows, **Places** has kinds to choose from. Dropping any file anywhere on the window does the same as File.
- A file with several layers, such as a GeoPackage, has a switch for each.
- A city, county or other boundary arrives as a polygon feature, so it can be the study area.
- The app recognizes the file. It asks only what it cannot work out, such as which column holds the name, and previews the result on the map before adding.
- Adding never replaces anything and is one undo step.
- Jobs load by themselves for the states in view when an analysis needs them, so the Jobs entry is only for choosing a year.
- **Changed:** no cards with descriptions, no file-type lists, no row and column counts. A row without coordinates is shown as a warning.

### 6.6 Analyze (Analyses)

A menu, not a screen: eleven names under three headings. Choosing one creates a result with default inputs and runs it.

| Who is nearby | Where to run | What runs |
|---|---|---|
| Area profile | Demand map | Frequency |
| Coverage | Route reach | Service and cost |
| Reach | Travel times | Ridership |
| Service equity | | Stops |

Compare is not here. It is a choice of **Network** in each analysis once there are two.

### 6.7 Results, table, export, present

- **Result panel order:** name, answer, breakdown, inputs. Inputs stay visible and live; there is no separate setup step.
- **Names:** a result is named for what it is about ("Route 200 Coverage") and follows its inputs until renamed. A new one starts with the distances and times of the last of its kind.
- **Table:** a bar at the bottom edge always shows its tabs and opens it. Filter puts a field under each column. Follows what is selected: transit routes, stops, features, a layer's rows, or a result's detail. Sort, edit in place, copy and paste cells, export. Replaces Attribute Summary and the GeoPackage table.
- **Legend:** one, showing visible layers and results only. It is the same one that is presented and exported.
- **Export:** map image, PDF, table, features (GeoJSON, CSV, KML, Shapefile), GTFS, project file, and transit routes straight to the costing tool (8.10). The menu lists only what the project can export.
- **PDF:** one page: title, map, legend, main figures, method line. Made with the browser's own print to PDF, from **Print or PDF** in Export or Ctrl+P.
- **Maps for reports:** exported and presented maps carry a scale bar, a north arrow, the unit under the legend's title, and the sources with their years.
- **Transit route sheets:** PDF of the selected transit routes, one page each: map, frequency and hours by day type, revenue hours, trips, stops, transfers, riders where there are counts, and the route's own notes. Nothing extra to fill in.
- **Hours chart:** the table of transit routes can be shown as bars on one clock, a row per route, colored by frequency, for weekdays, Saturdays or Sundays. It uses the schedule control's bars. A bar ends at the last departure.
- **Present:** hides everything but map, legend, title and north arrow. Esc leaves.

### 6.8 Smaller windows, keyboard and access

Built for laptop and desktop. At tablet width, panels slide over the map. Phone editing is not supported, but the project must open and be readable. All panel functions work by keyboard, focus is always visible, and automated accessibility checks run in CI. 2.x's shortcuts carry over where the tool still exists.

---

## 7. Calculation rules

Shared by every analysis. Each lives in one engine and nowhere else.

### 7.1 Near

`near(thing, rule)` returns the area around a point, stop, path or polygon. It replaces four separate ways that 2.x captures walking areas: the Walkshed module, the hidden setting on points, Coverage's along-streets option and Travelshed's walking legs.

- Defaults: bus stops ¼ mile, rail stops ½ mile, other points ½ mile, all straight line. A stop that both serve counts as rail.
- Along streets takes a distance or a time and uses one walking model everywhere: contour shape (`js/core/walk-shape.js`), crossing delays (`walkCost.ts`), walk links and closed streets.
- Hole filling, grid detail and off-street reach become fixed values, set to 2.x's defaults.
- A stop that cannot reach the street network falls back to straight line, and the result names those stops.

### 7.2 Counting people and jobs

- Residents of partly covered areas are counted by 2020 census block, as in 2.x, falling back to land area with a warning.
- Survey figures show their margin of error at 90% confidence. For several areas it is the root of the summed squares, each by the area's share, with only the largest of those for areas where nobody lives.
- **Only counts are scaled.** Percentages and densities always come from the whole census area. 2.x shrinks them too, which is wrong.
- Jobs are counted by whole block.
- Figures published only for tracts are spread to block groups by rate multiplied by residents, never copied.

### 7.3 One demand score

Decided 2026-12-23 (G5). The rules in full, and what they were tested on, are in the [sub-plan](plans/8-demand-and-routes.md).

- **Demand per acre** is residents, adjusted for how much people with none, one or more vehicles at home ride transit there, plus two for each job.
- It has no weights to set, and its classes mean the same in every region. Ratios are pulled toward 1 by their margin of error, because few people ride in most places.
- The demand map and ridership read the same score. Route reach (8.5) has plain counts instead, since 9c.
- 2.x's nine weighted factors are not carried over. Its scores depended on what else was selected.

### 7.4 Future years

- **Input:** polygons with residents or jobs in one or more years (traffic zones, tracts, districts), or a table by census area. Fields may be totals or changes. The columns are recognized by name and can be corrected.
- Each zone's **change** is shared among the census blocks inside it in proportion to their residents or jobs today, evenly where there are none. Never by land area. No block goes below zero. A zone's total change is kept, apart from losses larger than everyone there today, which Sources names.
- Percentages stay at current values, and so does household size, so households grow with residents. Method says so.
- **Forecast** in Settings applies to every analysis, and each result can have its own. A result using a future year has the year in its name.

### 7.5 Transit service

- Drawn transit routes become trips from their schedules, using `js/core/analysis-network.js`. From there, drawn and feed trips are treated the same.
- Every timetable question (trips, hours, spans, frequency at a stop) goes through one schedule engine, ported from `js/core/gtfs-schedule.js`.
- Cost covers both directions, always. Rate times revenue hours by default, or platform hours.

### 7.6 Known errors that must not be carried over

Each needs a test that would fail with the 2.x behavior.

| 2.x error | Test in 3.0 |
|---|---|
| A two-way line costs half | One two-way path and two separate directions give the same cost, vehicles and hours |
| "Apportion" shrinks percentages and densities | An area half inside keeps its poverty rate and density |
| Demand differs between first run and reweighting without jobs data | Run then reweight equals reweight then run |
| Forecast growth copied to every block group in a tract | Added residents equal the file's total |
| Compare ignores hidden routes on one side | Identical networks give no changes, whatever is hidden |
| Title VI "existing" area includes proposed routes | A new route does not change the existing network's figures |
| An uncalibrated forecast shows 1 to 5 riders | Without counts there is no number |
| Results look current when they are not | Changing any input in `inputs` or `study` that a result uses marks it out of date |
| Undo misses attribute edits | Every field in the details panel is undone by one step |

---

## 8. The analyses

"Decide" items belong to the sub-plan for that phase. Items marked ◆ go to the project lead (section 12).

### 8.1 Area profile
- **Answers:** who lives and works around this?
- **Inputs:** any features, transit routes or groups; distance; for transit routes, from their stops or the whole line.
- **Shows:** residents, jobs, households, residents and jobs per square mile, then themes (income, vehicles, age, housing, commuting). Selecting any row shades the map by it.
- **Table:** one row per feature, one column per figure, plus a total that counts shared areas once.
- **From 2.x:** `buffer-summary.js`, `choropleth.js`, `VAR_META` in `utils.js`. The checklist of about 60 variables goes: everything is fetched as needed and shown in the table.
- **Decide:** which figures lead each theme. Must include the station-area figures FTA land use scoring uses.

### 8.2 Coverage
- **Answers:** what share of people and jobs is near transit?
- **Inputs:** network or group; day; time of day; distance; straight line or streets.
- **Shows:** percent of residents and of jobs, each as a bar split by how often transit comes, in the map's colors, then the same for each of five groups. Since 8a, transit routes that share a stop count together.
- **Table:** transit routes with residents, jobs, and residents near no other.
- **From 2.x:** `transit-coverage.js`, `multiWalkPolygon`, `unionManyPolygons`.
- **Changed from the prototype:** the figure and its label, not a sentence.

### 8.3 Reach
- **Answers:** how far can people get from here?
- **Inputs:** one or more points or stops; on foot, or on foot and transit; up to three times; for transit, a departure period.
- **Shows:** for each of them, residents, jobs and square miles at the selected time.
- **From 2.x:** `walk-shape.js`, `raptor.js`, `computeScheduleTravelshed`. The separate frequency-based mode is dropped: drawn schedules become trips and use the same router.
- **Decide:** default departure period and the typical-time statistic (2.x: 7 to 8 am, median).

### 8.4 Demand map
- **Answers:** where is transit demand likely highest?
- **Inputs:** area (the project, a polygon, or within a mile of chosen transit routes and places), forecast, and what to show: everywhere, **Not near transit** or **Underserved**.
- **Shows:** hexagons in fixed classes per acre, so two maps can be compared, and the residents and jobs in each class. It opens on supported frequency. Any figure can be put on the map instead: demand, residents, jobs, or one group.
- **Supported frequency:** the frequency that the homes or jobs per acre of a place can support, whichever is higher.
- **Not near transit** keeps only the people and jobs a network does not reach, by Coverage's own distances.
- **Underserved** (8a) keeps those with half the trips that their place supports, or fewer.
- **From 2.x:** the idea of `tpi-scoring.js`, not its method (7.3).

### 8.5 Route reach
2.x calls this Corridor Scoring, and phases 8 and 8a called it Route scores. The lead asked what a score means to someone new, and it became plain counts in [9c](plans/9c-first-use.md). The service that runs is not part of it, since [8a](plans/8a-after-studies.md#the-route-score-without-the-timetable): service and riders cause each other, so a figure with both would partly measure itself.

- **Answers:** how many residents and jobs can someone get to on this transit route or line alone, if it came every 15 minutes?
- **Inputs:** transit routes, lines, time limit (45 min), day.
- **Shows:** transit routes ranked by residents and jobs within the limit, with the frequency each runs and the one its homes and jobs support, so that a long reach with little service stands out. **Table:** demand, first and last trip, trips, both ways, directness, speed, residents and jobs beside them.
- A loop reaches little because the way back is long.

### 8.5a Travel times
Added by G4a.

- **Answers:** how long does it take by transit between these places, to this place from everywhere, or how many jobs are within reach?
- **Inputs:** which of the three, places, time, area (as in 8.4), transit routes, day, period. Jobs within reach waits for Run.
- **Shows:** a grid of times between places, or a map of hexagons with the median resident as the headline.

### 8.5b Frequency
Added by [8a](plans/8a-after-studies.md).

- **Answers:** how often does something come along each street?
- **Inputs:** transit routes, day, time of day.
- **Shows:** each street once, colored by all the trips that go the same way on it, with the miles in each class. **Table:** streets with their transit routes.

### 8.6 Service and cost
- **Answers:** what does this network take to run?
- **Inputs:** network or group; cost settings from the project.
- **Shows:** cost per year, vehicles, the fleet with spares, revenue hours. **Table:** transit routes by day type and year.
- **Riders, where there are counts:** weekday, Saturday and Sunday boardings, per revenue hour and per trip. The network's figure is all boardings divided by all hours, never an average of the routes' own figures.
- **Riders per hour by frequency** (8a): a dot for each transit route, once four have riders.
- **Standards** (8a): classes in Settings with the least frequency, hours and riders per hour. The table of transit routes names what each falls short of.
- **From 2.x:** `route-costing.js` for drawn routes, `routeServiceDay` and `serviceYear` in `gtfs-schedule.js` for feeds. Same columns and rate basis for both.
- **Decide:** peak vehicles for drawn routes from the cycle formula or from overlapping trips. Recommended: the formula, since it matches planning practice and needs no blocks. State the method in exports.
- **Layover and deadhead** are shares of the hours that they are part of: revenue hours = running ÷ (1 − layover), platform hours = revenue ÷ (1 − deadhead). The costing tool defines them the same way, so a share that its blocks gave can be typed here and gives the hours of those blocks. A one-way line adds its empty trips back to that.
- **Vehicles of transit routes in a feed** (after phase 10): the most at once. A bus is with the chosen transit routes from the start of a trip until its next one, when that is on them too, and otherwise until its wait is over, an hour at most. The same rule gives the figure of one transit route, of a few and of the network, and matches how hours are counted.
  - *Tested* on a weekday of 762 bus routes of six agencies. All 194 whose buses never change count as before, and so does every network. A route of 83 hours a day went from 27 vehicles to 7.
  - *Without blocks,* the layover setting comes close: within one vehicle on 96% of them.
  - *It does not say* how many buses a cut saves, and the figures do not add up to the network's, since transit routes peak at different times.

### 8.7 Stops
- **Answers:** are stops well spaced, and which ones matter?
- **Shows:** spacing along each direction, trips and frequency per stop, and pairs that are close enough to combine.
- **Riders, where there are counts:** stops sized by boardings, matched by stop code.
- **Transfers:** for one stop, with those up to 660 feet away, or a group, the usual wait from each transit route to each other, by direction. From an arrival to the next departure that can still be made; the middle wait, with the shortest and longest. Works for a proposal as well as for today.
- **Decide:** the least time a transfer needs, and that drawn transit routes without set times show no waits, since their clock times are made up.
- **From 2.x:** the Stops tab of `gtfs-service-analysis.js` and `stopSpacingStats`.

### 8.8 Ridership
- **Answers:** how many riders would this change or this new route bring?
- **Needs:** real average weekday boardings, typed on a transit route or added from a file and matched by number or name. The file may also hold Saturdays, Sundays and boardings by stop, which 8.6 and 8.7 use.
- **Existing route:** start from its boardings and adjust for the change in trips, speed and likely riders near its stops. The range comes from low and high published responses, not a flat percentage.
- **New route:** find the project's counted routes most like it in demand per acre and trips a day, and apply their range of boardings per revenue hour. The peers used are listed, and any can be excluded. Fewer than three peers gives no estimate.
- **Shows:** a range first, then cost per rider.
- **Sub-plan must:** cite the source for every response value; test the peer method by predicting each known route from the others and report the error; widen the range when that error is large; handle one-way loops (see the directionality note in `features.md`); and say when a change is too large for the method.
- ◆ G6 before building: the [method](methods/ridership.md) and the [sub-plan](plans/9b-ridership.md).
- **From 2.x:** `computeFrequencyEffect` and `computeSpanEffect` only. Calibration factors, service-type premiums, the five tabs and the four scenario columns go.

### 8.9 Compare and Service equity
**Compare** pairs two networks. Each transit route is **Existing**, **Proposed** or both. Once the two differ, Coverage, Reach, Frequency, Travel times, Service and cost, the Demand map and Service equity can show both and the difference, and Ridership always does. Transit routes are matched by number, then name (`js/core/service-compare.js`), and can be re-paired in the table.

**Service equity**
- **Answers:** who gains and who loses service?
- **Inputs:** the two networks; the agency's policy: what counts as a major change, and the limit for a finding.
- **Shows:** for minority and low-income residents, their share of trips gained and lost beside their share of residents, and whether the difference passes the limit. **Table:** changed transit routes, with miles, hours, span, trips and which rule each one triggers.
- **Method:** trips within reach of each census block, times residents, before and after. With one network it shows today's trips per resident for each group, which replaces 2.x's separate Service Equity tab.
- **Sub-plan must:** support a limit as percentage points or as a ratio, since agency policies use both; reproduce the hand-calculated figures in `test/browser/title-vi-service-equity.test.mjs` for the single-network case; record new hand-calculated cases for the comparison; and recheck the federal position at that date.
- ◆ G7 before building: the [method](methods/service-equity.md) and the [sub-plan](plans/9-compare-and-equity.md).

---

### 8.10 Costing tool
- **What it is:** the lead's own tool for runtimes, vehicle blocks and costs (`caseywalrath/transit-costing-tool`). Both are published at one address, so they share the browser's storage.
- **Export, Costing tool** leaves the transit routes there as a GTFS file, with the project's name and the days per year, and opens the costing tool. That shows them ready to import, as a new project. `src/costingTool.ts` sends. What it leaves is agreed in the costing tool's Decision 0098, so a change needs both.
- **Takes** the selected transit routes, or all that show, that have trips. A timetable's own do not go along: the costing tool reads the agency's file itself, and **Edit a copy** makes one of them a drawn one.
- **Stays behind:** layover, deadhead and rate. The costing tool works them out from its blocks or asks for them.
- **Afterward** the two projects are linked, as below. The first **Update** here puts the costing tool's timetables in place of the drawn transit routes, which keep their riders, class and network.
- **Costing link** ([Phase 11](plans/11-costing-link.md)): a project here can be one baseline and one proposal of the costing tool. **Open in analysis tool** there makes it.
  - *What it is here:* each side is a layer with a timetable, in the Existing or the Proposed network. Trips, hours and cost are the costing tool's and are not edited here. **Edit a copy** makes a drawn transit route that can be, with version 3's own estimate at the same rate, layover and days.
  - *The link icon* beside the project's name shows only in a linked project, with a dot when something waits. It opens the drawer, which says for each transit route what differs or is missing, and where that is dealt with.
  - *Update* brings in what waits, as one step to undo. Nothing changes by itself.
  - *Send* takes the changed lines and stops of copies there, and the transit routes that it does not have. Someone goes through them there. The next Update shows the original again, with the changes in it, in place of the copy. A timepoint is never removed that way, and trips, runtimes and blocks stay as they are.
  - *Cost from* is Estimate until both sides are fully blocked, then Blocks. It can be chosen.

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

One score (7.3); Demand map with its measures, supported frequency and Not near transit; Route scores; Travel times; seven more census figures; population forecasts (7.4); GeoPackage layers with filter, color and table; places and OpenStreetMap transit layers; timetables from a public catalog. [Sub-plan](plans/8-demand-and-routes.md).

**Done when:** a score does not depend on what else is chosen, and follows real riders better than 2.x's does; a forecast's total is preserved; a regional agency's zones load without other software. Matching 2.x's recorded scores was dropped with its method (G5).

Gates G4a and G5, both decided.

**8a**, after the lead read the [consultant studies](research/consultant-studies.md): Frequency, Coverage by frequency and group, Underserved, standards, riders against frequency, and route scores without the timetable. [Sub-plan](plans/8a-after-studies.md).

### 9.9 Compare, equity, ridership
**9c**, after the lead's first visit as someone new: Route reach, what a result is about first, Run for slow ones, classes that can be set, and no dead ends. [Sub-plan](plans/9c-first-use.md).

Two sub-plans: Compare with Service equity, then Ridership. Each starts with a written method for the lead (G6, G7) before any building.

**Done when:** sections 8.8 and 8.9 are met, and the method notes for both are in `v3/docs/methods/`. Release `beta.1`.

### 9.10 Finish
Sub-plan: [Phase 10](plans/10-finish.md), with the steps of the switch in its section 5. Everything but the switch is built.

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
Sub-plan: [Phase 11](plans/11-costing-link.md), which covers both repositories. All parts are built.

Stops from another scenario; linked pairs with a flag and a drawer in both apps; lines and stops sent back. It does not wait for G8, nor G8 for it.

Gates G9 to G12, answered as recommended.

---

## 10. How agents work on this

`AGENTS.md` governs roles, card format, the rules block and review gates. Additions for 3.0:

- **The lead agent is planner class.** It writes sub-plans, owns `src/project/`, `src/worker/`, map layer order, selection and every calculation change, reviews everything, and verifies in a browser. It hands bounded work to smaller agents when a complete card costs less than doing the task.
- **One phase, one branch, one pull request** (two or three for a large phase, each leaving `/v3/` working). The lead merges.
- **`v3/` conventions replace the 2.x ones** in cards: TypeScript, not ES5; `pnpm typecheck`, `pnpm test`, `pnpm build` and the browser tests as "Done when" commands.
- **2.x is the reference, not a template.** Read its engine for the math and its reference doc for past bugs. Do not copy its interface or its state handling.

### Sub-plans
In `v3/docs/plans/<phase>.md`, no longer than needed, containing: what the user can do afterward; choices made and why; anything that differs from this plan; task cards; tests with expected values; gate questions. Settle its open questions before cards are launched.

### What an agent decides, and what it asks

| Decide and record | Ask the project lead |
|---|---|
| Code structure, library use within 5.1, file names | Anything that changes a published number compared with 2.x, beyond 7.6 |
| Spacing, wording within section 3, control choice | A new screen, panel or menu entry |
| Default values that match 2.x | A default that differs from 2.x |
| Performance trade-offs that do not change results | Dropping something in section 8, or adding something in section 13 |

Ask one question at a time, or up to four as multiple choice. Give the choices, what each means in use, and a recommendation. No code terms. Show it working at `/v3/` where possible, since a live choice beats a described one.

---

## 11. Testing

| Kind | Covers | Runs |
|---|---|---|
| Recorded values | Ported engines against `test/golden/` | Every change |
| Correctness tests | Section 7.6, each with a hand-checked figure | Every change |
| Reference project | The Denver test network from the audit, stored in `v3/test/fixtures/projects/` with stubbed data. One expected-results file for every analysis | Every change from phase 6 |
| Project files | One saved sample per format version still opens | Every change from phase 4 |
| Browser | Drawing, undo, saving, each analysis from start to export, two tabs | Every pull request |
| Access | Automated check on each screen, light and dark | Every pull request |
| Screens | Pictures of each screen at 1,280 and 1,440 px, looked at by the reviewer against section 2 | Every phase |
| Live services | Census, TIGERweb, Overpass and jobs files respond as expected | Weekly, and never blocking |

Never edit `test/golden/*.json` for 3.0. A deliberate difference goes in the test's `changed` list, in `CHANGELOG.md`, and in the affected analysis's Method.

---

## 12. Still to decide

Raised at the time shown, as a live preview or a short method note, one at a time.

| Gate | Phase | Question | Recommendation going in |
|---|---|---|---|
| G1 | 0 | Does the navy look right, light and dark? | **Decided 2026-12-22:** yes |
| G2 | 3, start | How does a drawing become a transit route? | **Decided 2026-12-22:** a **Transit route** switch on the drawing bar: on for the Route tool, off for Line, remembered. Any drawing can be changed later in its details. **Changed the same day by L15:** one Line tool, with the switch showing before drawing |
| G3 | 3, end | Cost defaults: hourly rate, layover, spare vehicles, days per year | **Decided 2026-12-22:** $200 per revenue hour; layover a share of the round trip, 15%, adjustable; 255 weekdays, 52 Saturdays, 58 Sundays; deadhead 15% when the rate covers platform hours. **Since 2026-12-23** layover is 13% of revenue hours and deadhead 12% of platform hours, which come to about the same, so that shares measured from blocks fit |
| G4 | 6 | Are Area profile, Coverage and Reach ready for real work? What is missing? | **Tested 2026-12-23:** yes, with the changes in [7a](plans/7a-after-testing.md) |
| G4a | 8, start | From the second test: seven more census figures, a Travel times analysis, and timetables from a public catalog | **Decided 2026-12-23:** all three, [as described](plans/7a-after-testing.md#raised-by-the-lead-with-a-recommendation) |
| G5 | 8 | Which demand score: nine weighted factors, or adjusted residents plus twice the jobs. Hexagons or census areas. What the corridor scores are for | **Decided 2026-12-23:** adjusted residents plus twice the jobs; hexagons filled from census blocks; Route scores, which rate transit routes by the demand they connect. As they ran at first, and whatever they run since 8a |
| G6 | 9 | Ridership method note: response values, peer rules, how the range is shown | **Decided 2026-12-23:** a response of 0.3 to 1.0 to a day's trips, and the 8 most similar counted transit routes for a new one. [Method](methods/ridership.md) |
| G7 | 9 | Equity method note: measure, limits and names, given federal rules at that date | **Decided 2026-12-23:** both measures show, the kind of limit decides, 5 points to start with, neutral names. [Method](methods/service-equity.md) |
| G8 | 10 | Switch 3.0 to the main address? | When a real project has been finished in it |
| G9 to G12 | 11 | The costing link: its drawer, where it opens from, which cost basis, whose miles | **Decided 2026-12-24:** [as described](plans/11-costing-link.md#9-gates) |

Outside the phases: add FTA Small Starts when FTA's guidance is final (L6). On 2026-10-01 it proposed a new version, so on 2026-12-22 it was not, nor on 2026-12-23. Check the [CIG page](https://www.transit.dot.gov/CIG) at the start of phases 6 and 9.

---

## 13. Left out

Not in 3.0 unless the project lead asks. Items marked • were chosen by the planner, not the lead, so they are worth a look.

| Left out | Instead |
|---|---|
| CDOT roads, First and Last Mile tiles, FeatureServer (L7) | OpenStreetMap |
| • Importing or exporting a street file | OpenStreetMap |
| • Sidewalk coverage layer | Walk links and closed streets stay |
| • Comparing a walking area with earlier settings | Two results side by side |
| Share link (L14) | Project file, image, PDF |
| 2.x analysis settings, results, feeds, jobs and layers (L4) | Added again; 2.x stays online |
| • Frequency-only transit reach | One method, using schedules |
| • Browsing a feed's raw files | The feed's transit routes and stops in the table |
| • Fare-change rule in Title VI | Service changes only. Fare equity needs rider survey data the app does not have |
| • Impact area drawn by hand in Title VI | Computed from the two networks |
| • Ridership calibration files and service-type premiums | Real counts and peers |
| Nine weighted factors and their presets (G5) | One demand score without weights |
| • Interlining groups | Were switched off in 2.x |
| Trip Builder, Mitigation Needs, old sidebar | Retired in 2.x |

Later ideas from `features.md` that this design leaves room for: jobs reachable by the average resident, transit against driving, snapping to feed shapes, notes on the map.

Ideas from 20 studies by six consulting firms are in [consultant studies](research/consultant-studies.md). Five are built (8a), two belong to phases 9 and 10, and one waits.

Later ideas from a planning study the lead supplied (2026-12-22):

| Idea | Why it waits |
|---|---|
| Riders by transit route and hour | Comes after counts by day type, and few agencies share it in one form |
| Share of groceries, clinics and schools near transit | Places are layers since phase 8, so little is missing |
| Hexagons filled by address | Better than 2020 blocks where homes are new. Overture publishes addresses beside its streets |
| On-time share on the route sheet | A figure to copy in, nothing to work out |
| Sidewalk gaps along a transit route | Left out above; the study names them on many routes, so ask the lead again |
| Street corners per square mile | Needs every street of a county |
| Peer agencies, ten-year trends, passenger loads | Not from a map or a schedule |

---

## 14. Risks

| Risk | Response |
|---|---|
| Numbers differ from 2.x and nobody can say why | Every deliberate difference is listed (7.6, `changed`, Method). The reference project shows both |
| Overture stops publishing its file or changes it | Overpass answers instead, straight line is the default, and squares are cached. No analysis depends on streets unless asked |
| OpenStreetMap is missing paths | Walk links, and unreachable stops are named |
| The rebuild stalls halfway | Every phase ships something usable. 2.x stays online and unchanged |
| 2.x's costing error is used in the meantime (L13) | Draw both directions in 2.x, or double the cost of a two-way line |
| Browser storage is cleared | "Not saved" warning, project files, and `navigator.storage.persist()` |
| The jobs data copy goes out of date | Year shown in Method. The workflow is rerun yearly |
| CARTO's free base maps are for non-commercial use, as `js/core/config.js` notes | The lead confirms their work qualifies, or 3.0 starts on a map that needs no key |
| Filler creeps back in | Section 2.5 at every gate, and `copy.test.ts` |

---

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

---

## 16. Progress log

Newest first. For each phase: what shipped, who did which task (by class), send-backs, differences from this plan, words removed under 2.5, and the names and shapes the next phase depends on.

- **2026-12-24, phase 11, part c** Lines, stops and new transit routes go back to the costing tool, and a handoff becomes a link (8.10). Tests are in the [sub-plan](plans/11-costing-link.md#12-progress-log).
- **2026-12-24, phase 11, parts a and b** A pair of trip profiles from the costing tool as one project (8.10). Differences and tests are in the [sub-plan](plans/11-costing-link.md#12-progress-log). Project files are version 10.
- **2026-12-24, plan for a lasting link with the costing tool** [Phase 11](plans/11-costing-link.md), written after a trial with a real project. Nothing built.
- **2026-12-24, link with the costing tool** Asked for by the lead, in two parts.
  - *Who:* P.
  - *Layover and deadhead* are shares of the hours that they are part of, with 13% and 12% as usual values (8.6). Project files are version 9.
  - *Costing tool* in Export (8.10). Its other half is in the costing tool's repository. It works once both are published.
  - *Tested:* both apps as published, side by side at one address. Five transit routes with 1,330 trips arrived whole, with 255, 52 and 58 days a year, a second after the click. A second send used the same tab.
  - *Not verified:* Safari and Firefox.
- **2026-12-23, vehicles of a transit route in a feed** Approved by the lead: a shared bus counts only while it works there. Method and test are in 8.6. A fault of the current app as well, which has no recorded case with a shared bus. Vehicles are back on the route sheets, and saved results are worked out again.
- **2026-12-23, phase 10** Built all of 9.10 but the switch. Choices, measured speeds and a trial of the switch are in the [sub-plan](plans/10-finish.md).
  - *Who:* P.
  - *Different from this plan:* the pages go through the browser's own print window, so there is no PDF library. Route sheets have the cost as well.
  - *Fixed after review:* at tablet width, credits over the rows of the table; on a phone, drawing tools over the details; colors beside printed figures were those of the dark theme; printing could not be asked for again when a browser never said that its window had closed; after one route sheet failed, the window that shows how far it is came back and stayed.
  - *Not verified:* real printers, Safari and Firefox. The test browser made PDFs of every kind of result and of route sheets of a real feed.
  - *Words removed under 2.5:* one, the second "Method" in the window of that name.
  - *For the next phase:* `printing.ts` makes pages and `said.ts` puts inputs and settings in words (`askedOf`, `adjustedFor`, `sourcesOf`). A new input or setting needs a line there. `test/adjusting.test.ts` fails for a setting without words, but nothing does for an input.
- **2026-12-23, phase 9c, the first use of each analysis** Built all four parts of [9c](plans/9c-first-use.md), as the lead approved them.
  - *Who:* P.
  - *Built:* **Route reach** in place of the route score. What a result is about above its figures in every panel, and an area **Within 1 mi of** what is chosen. **Run** for what takes long. Natural breaks at round numbers, with method, number and ends of classes in Look, for results and layers. A way on from each warning.
  - *Files:* `src/engines/classBreaks.ts` (natural breaks, rounding), `src/data/routeReach.ts`, `src/ui/results/fields.tsx` (shared fields), `src/ui/results/fixes.ts`, `src/project/asAnswered.ts`. Project files are version 8.
  - *Found while looking at it:* an answer that waits for Run took on the label of the inputs that were just changed, so 45 minutes' jobs read as 30's. A result now keeps what its answer was asked.
  - *Differs from 2.x:* maps with free classes have other ends than its quantiles. No figure does.
  - *Checked:* 1,342 unit tests and 163 in the browser. By eye with the whole timetable of Salt Lake City: with route 2 chosen first, Travel times took 2.9 seconds, against 16 to 19 for the region.
  - *For the next analysis:* it has a `…Subject` and an `…Inputs` in `src/ui/results/inputs.tsx`. One with free classes uses `classesOf` in `src/analyses/looks.ts`. One whose panel names an input adds it to `saidOf`.
- **2026-12-23, ridership validation written down** Every test run again with the published method, with its data, tables and limits in one place: [Ridership: validation](methods/ridership-validation.md). The method note keeps only the method.
  - *Who:* P.
  - *Corrected:* the note gave how often the range of a change held with the ups and downs of any transit route allowed for (66%). The app shows it without, which is 60%, and both are now given. New to the note: eight deep cuts in Pittsburgh lost fewer riders than estimated.
- **2026-12-23, first use of each analysis** The lead's notes from a first visit, measured: [9c](plans/9c-first-use.md). Four questions for the lead, all answered with the recommendation.
- **2026-12-23, "Calculation failed" in Ridership** Found by the lead on the published site, right after phase 9. The page and its worker are two files, and the browser had kept the worker of the version before, which did not know the new analysis. Others would have gone by old rules without a word.
  - *Who:* P.
  - *Built:* both carry the build they are from (`BUILD`, made of the source by `build.mjs`). The page asks for the worker of its own build, and a worker does nothing for another one. The app then says **App was updated**, with Reload, which also asks for each file again.
- **2026-12-23, the time a transfer takes** Decided by the lead: 2 minutes at least, or the walk when that is longer, in Reach and Travel times as in Stops. It is **Transfer time** under Trips by transit in Settings, for all three.
  - *Who:* P.
  - *Differs from 2.x:* Reach by transit and Travel times find a little less, since a ride that leaves within 2 minutes of getting off is no longer caught. With 0 they are as before, which the recorded values still hold.
  - *In the router:* the walk between two stops counts toward the least time, as in Stops. 2.x's unused option added it to the walk.
- **2026-12-23, adjusting the analyses** The lead asked of every analysis: can the user get under the hood, is the control where they would look, and is the next one easy to add? The answer for each is in [Adjusting the analyses](adjusting.md), which is also the recipe.
  - *Who:* P.
  - *Found:* the parts that refresh, save and undo were ready for any new setting. But 19 numbers of the methods could not be changed at all, some of which 2.x offered. Method showed them as text typed by hand, and left out a few that a result goes by.
  - *Built:* **Trips by transit**, **Supported frequency** and **Ridership elasticity** in Settings; spare vehicles, saved since phase 3 and never shown; links from Method straight to the right section; sections that fold, so that Settings is an overview; Reset for each, there only where something was changed.
  - *No figure changes* until someone changes a setting. The one new figure is the fleet with spares, as in 2.x.
  - *One home for each number:* `src/project/assumptions.ts` has what methods take as given, and `src/project/settings.ts` the sections and what Reset puts back. `test/adjusting.test.ts` fails when a number does nothing, or when the guide does not say which analyses go by it.
  - *Not made adjustable, on purpose:* the weight of a job (G5), what Route scores take every transit route to run (8a), and the range of a new transit route. The guide has the reasons.
- **2026-12-23, ridership tested again** The method unchanged, on 420 bus routes of five agencies, two of them new to it, on 16 launched transit routes, and on changes in a second agency. [Results](methods/ridership-validation.md).
  - *Holds:* the right size for 94%, and the response to a change in frequency.
  - *Does not hold:* the range of a new transit route was too narrow for a launch (8 of 16), and its riders follow frequency too strongly.
  - *No lean:* 51% of estimates were too high and 49% too low. The typical estimate is not raised or lowered.
  - *Decided by the lead:* a range of at least half to twice the middle for a new transit route, shown as three scenarios. Built: Conservative, Typical and Optimistic, in the panel and the table, with two digits for new transit routes. "Conservative" instead of "pessimistic", as consultants write it.
  - *Open:* how riders of a new transit route follow its frequency.
- **2026-12-23, phase 9** Compare, Service equity and Ridership. Built to their sub-plans, [9](plans/9-compare-and-equity.md) and [9b](plans/9b-ridership.md).
  - *Who:* P.
  - *Different from this plan:* no separate networks to set up and nothing in Settings: a field on each transit route, and Network in each analysis. The menu keeps three headings, because "What changes" would hide that Service equity and Ridership also answer for one network. Ridership takes a day's trips, not periods, and minutes per mile, not minutes: a longer route is not a slower one.
  - *Checked against real networks:* Pittsburgh's timetables of 2019 and 2026 in every analysis, equity against a separate calculation, and the peer method in the app against the test of the method note.
  - *Faster:* anything along streets, by looking only at the streets that a walk can get to. Service equity for all of Pittsburgh along streets went from many minutes to about half of one.
  - *For the next phase:* a result has one `output` with `before` when it compares. `src/ridership.ts` works out riders on the page from the counts, so nothing is asked again when a count changes. The agency's equity policy is `policyOf(study)`.
  - *Left for later:* a look by eye at Reach with two networks, and one more run of the whole browser suite. Its last run had 155 of 157 pass; the other two expected the table without its Network column and with modes in lowercase, were corrected, and pass by themselves.
- **2026-12-23, phase 9 methods** Written and tested before building: [Service equity](methods/service-equity.md) (G7), [Ridership](methods/ridership.md) (G6) and the [Compare sub-plan](plans/9-compare-and-equity.md). The lead decided both gates, and one proposal in a project.
  - *Who:* P.
  - *Tested:* the response of riders to trips on 50 real changes in Pittsburgh; the peer method on 277 bus routes of three agencies; two ways of measuring equity on Pittsburgh's timetables of 2019 and 2026.
  - *Different from this plan:* one response to all of a day's trips instead of one for frequency and one for hours by period. The single-network equity figures of 2.x would change, because residents are counted in their own group instead of by area.
  - *Not verified:* TCRP Report 95 and the Federal Transit Administration's own pages could not be opened. Their figures and status come from the sources named in the notes.
- **2026-12-23, phase 8a** Built ideas 1 to 5 of the studies, and took the timetable out of the route score. Reasons, research and choices are in the [sub-plan](plans/8a-after-studies.md).
  - *Who:* P.
  - *Different from this plan:* the switch **Same frequency and hours** and the **Frequent** slider are gone. Transfers in the route score were dropped.
  - *Changed on purpose:* Coverage counts at midday, and transit routes that share a stop together. Projects are saved as version 6.
  - *Review:* one problem, fixed: near stops that almost coincide, the map drew a stripe across Coverage. Reach had the same weakness.
  - *Not verified:* the papers on ridership were read as abstracts and summaries.
  - *For the next phase:* `routeArounds` in `data/transit.ts` gives what is near transit by any set of frequencies, and `sharedStreets` the streets of any network. Compare can run both twice.
- **2026-12-23, consultant studies** Agents (S, I) read 20 projects by six firms; P checked the figures and wrote the [review](research/consultant-studies.md). A second test of the route score, on Washington's bus lines, corrects what phase 8 claimed for it: trips a day alone follows riders as well or better ([evidence](plans/8-demand-and-routes.md#a-second-agency)).
- **2026-12-23, phase 8** Built all of 9.8. Choices, and the test of the route score against real riders, are in the [sub-plan](plans/8-demand-and-routes.md).
  - *Who:* P.
  - *Different from this plan:* the lead asked what the corridor scores are for, and they became Route scores. With the nine factors gone, 2.x's recorded scores no longer apply. GeoPackages are read by our own reader instead of sql.js. Add is a menu instead of a file chooser.
  - *Changed on purpose:* projects are saved as version 5. Only one result fills the map at a time.
  - *Checked:* the finished app gives the route scores of the test, 0.86. The live list of timetables, and three agencies' files from it.
  - *Review:* five findings, all fixed: Timetables asked for the last day of every timetable at once, thousands with a whole country on the map; a project with the new results would have broken a preview page still open from before; a column with both 1 and "1" could not color a layer; transit routes from OpenStreetMap came without their lines; the Places panel stayed closed over what was not found.
  - *Not verified:* places from the two OpenStreetMap servers the app uses. Neither answered from the building environment that night, so queries and answers were checked with the Swiss one. No regional agency's own forecast file was at hand; the tests use made-up zones. The route score was tested on one agency.
  - *Words removed under 2.5:* weights, presets, factors, corridor.
  - *For the next phase:* `livingNear` in `src/data/living.ts` gives residents, likely riders, households and jobs for every census block, in any forecast year. `scoreOf` in `src/engines/connections.ts` scores any set of trips between places. `growthNear` in `src/data/forecast.ts` is the only place that knows about the future. `censusFor` in `src/project/forecast.ts` must give every question its census. `legsOf` in `src/engines/trips.ts` takes a trip apart into walks, waits and rides. `openPanel` in `src/ui/add/adding.ts` opens a panel for choosing from what others publish. The jobs workflow has to run once after this is merged, which it does by itself, before the low-wage and all-day jobs show.
- **2026-12-23, phase 7b** Drawing controls from the lead's notes: one point at a time, right angles, bends, dots in the middle of stretches, regular shapes, splitting transit routes, and what each analysis is on hover. Built by P. Choices are in [phase 7b](plans/7b-drawing-controls.md).
- **2026-12-23, phase 7a** The lead's second test, on the preview with two agencies' timetables. Changes and recommendations are in [phase 7a](plans/7a-after-testing.md).
  - *Who:* P.
  - *Changed on purpose:* the map can be turned and tilted, which phase 1 had ruled out. Saved answers are worked out again once.
  - *Checked:* trips on all 276 combinations of transit route and type of day of the feed with the missing mornings equal an independent count, and copies of its 92 transit routes keep every trip.
  - *Not verified:* turning the map with two fingers.
  - *Words removed under 2.5:* the list of transit routes in a feed's details, All transit routes.
  - *For the next phase:* `newName` in `src/resultNames.ts` names a result. `KEPT` in `src/results.ts` lists the inputs that carry over to the next one. `withFeedRoutes` in `src/ui/list/feedRows.ts` puts a feed's transit routes in the list, and `filterRows` in `src/ui/table/tableModel.ts` filters any table (`isList` for a column of several values). `AmountField` is a slider with its number.
- **2026-12-23, phase 7** Built all of 9.7. Choices are in the [sub-plan](plans/7-feeds-stops-cost.md).
  - *Who:* P.
  - *Different from this plan:* two commits instead of one, engines first. Each feed has its own dates instead of one date for the project, because two feeds rarely cover the same days. A feed is a network by itself: "all transit routes" is what is drawn and what is in every feed, without those a copy replaces, so nothing has to be named yet. An export writes every trip out instead of a frequency table, which some programs ignore.
  - *Changed on purpose:* projects are saved as version 4. Earlier ones still open. A frequency is measured at the stops from the timetable, for feeds and drawings alike. In 2.x a feed's came from fixed hours, and a copy could give another answer than the original.
  - *Checked:* see the sub-plan. Copied trips equal the timetable's on all 441 transit routes of three large public feeds; two feeds add up; an export loads back with the same trips, cost and coverage. The hours of a copy with several patterns can be cut a little differently from the original's, with the same trips.
  - *Review:* thirteen findings, all fixed. Among them: a project with an Area profile around a feed's stop could not be opened again; figures could stay those of another date; a feed that failed to load said Loading forever; dates were hard to type; a CSV of headways was taken for riders; short turns were copied at full length when the feed gives them the long path; a feed exported as shapes was an empty file.
  - *Not verified:* feeds larger than 25 MB, and touch on a real tablet.
  - *Words removed under 2.5:* none.
  - *For the next phase:* `chosenRoutes` in `src/project/routes.ts` says which transit routes are meant, drawn or in feeds, and `routesMeant` in `src/feeds.ts` the same for the page. A transit route is named by `routeKey`, a stop by `stopKey`. `openParts` and `linesOfFeeds` in `src/data/transit.ts` read them in the worker. `riddenFrom` in `src/data/answers.ts` is reach by transit from any places. `ridersOf` in `src/project/riders.ts` has counts by key, and `oftenOf` in `src/engines/often.ts` is the only rule for a frequency.
- **2026-12-23, phase 6** Built all of 9.6, and the lead's notes on the preview. Choices are in the [sub-plan](plans/6-first-analyses.md).
  - *Who:* P.
  - *Different from this plan:* results refresh by themselves even when that needs a download, since most of it is kept after the first time; **Update** shows only after **Stop**. **Method** and **Sources** are links at the bottom of the panel instead of entries in ⋯, where the lead did not look for them. Counts color the map by density, or large census areas would always look fullest. An area's transit routes that do not run on the chosen day cover nothing, and one without a timetable counts as less often. Reach is on foot until phase 7. Joining areas uses a faster library, with the exact one where that gives up.
  - *The lead's notes:* reached streets gray again; walking times start at 15 minutes; margins of error on hover; Sources at the bottom of the panel; a color panel with 50 colors, those in use and exact values; Fill and Border apart; labels resized by their frame; the length of every segment while measuring. Several walking areas at once are Reach.
  - *Changed on purpose:* projects are saved as version 3, for Fill and the width of labels. Versions 1 and 2 still open. A preview page that is still open from before cannot open a version 3 project.
  - *Checked:* coverage of the Denver test project is what 2.x gives for the same settings and the same circles. With live data, a straight half mile gives 43.3% of residents and 70.3% of jobs in the study area, and along streets 36.3% and 59.7%. The audit's 43.9% is the next survey year, which v3 gives as 44.0%. Its 32.6% along streets came from a road layer without footpaths. The first answer took 4 s straight and 17 s along streets, later ones 0.5 s and 4 s.
  - *Review:* seven findings, all fixed: a project could not be opened again after a transit route in a result became a drawing; merging could delete a result; a time typed in the last field could add two; a profile of a transit route's stop said None; an older project could open with its study area filled in; a short label could not be moved by touch; a failed jobs download hid the residents too.
  - *Not verified:* touch on a real tablet.
  - *Words removed under 2.5:* none. The margin of error left the panel for a tooltip.
  - *For the next phase:* an analysis is one entry in `src/analyses/index.ts` (`start`, `ask`), one job in `src/data/answers.ts`, its classes in `src/analyses/looks.ts`, and its panel, inputs and table in `src/ui/results/`. `src/results.ts` does the rest. `aroundOf` in `src/project/around.ts` is the only place that decides what is near a thing. `replaceInResults` in `src/project/arrange.ts` must be called wherever one thing becomes another. `routesIn` needs the network once there are several.
- **2026-12-22, phase 5a** Built everything in [phase 5a](plans/5a-after-testing.md): streets from Overture, points without a Site type, the seven fixes, margins of error, Sources, the project menu and Settings.
  - *Who:* P.
  - *Different from the sub-plan:* Settings lists every section all the time instead of only what changes something. It opens over the selection instead of clearing it. The data layer's lookup is one job, `findArea`, for circles and walks together.
  - *Changed on purpose:* projects are saved as version 2. Version 1 still opens, and a preview page that is still open from before cannot open a version 2 project.
  - *Checked:* the nine walks recorded from 2.x give areas within 0.5% from either source, except one that the old sample does not cover fully. Of 4,410 ways in central Denver 22 are missing from Overture, mostly pedestrian plazas.
  - *Review:* four findings, all fixed: the map jumped in while points were placed or chosen in other ways than a click, the Settings button closed a panel that was not showing, and every update waited for Overture again while it could not be reached. It is now left alone for five minutes.
  - *Not verified:* reading Overture from the published site. Its server does allow any website to read it, in parts too.
  - *Words removed under 2.5:* Site.
  - *For the next phase:* `run('findArea', { straight, walks, closed, links })` takes any number of places with different distances, and `run('countIn', …)` returns `margin`, `years` and `areas` with each figure. `SOURCES` and `creditOf` in `src/sources.ts` name the datasets for Method and exports. `marginOf` in `src/engines/people.ts` works for any count. Walking distances around every stop of a region would download a lot: about 1 MB for each street tile of a dense city.
- **2026-12-22, a planning study** The lead supplied a study as a guide to what the tool should do. An agent (I) compared it with this plan; P checked its findings, rebuilt the study's ratios from census tables and wrote the changes: 6.7, 7.3, 8.4, 8.6 to 8.8, 9.7, 9.8, 9.10, G5 and section 13. The study is not public: keep it, its agency's name and its figures out of this repository.
- **2026-12-22, the lead's first test** Phases 4 and 5 work on the preview, live streets and jobs included, which settles what phase 5 could not verify. Seven fixes, two additions and a sturdier source for streets are in [phase 5a](plans/5a-after-testing.md).
- **2026-12-22, phase 5** Built all of 9.5. Choices are in the [sub-plan](plans/5-people-jobs-streets.md).
  - *Who:* P.
  - *Different from this plan:* distances for bus and rail stops are saved but have no rows until Coverage uses them. The study setup sits in the project panel and shows only what changes something. Where a line follows streets it still asks OSRM.
  - *Fixed after review:* a failed street download could be reported as a failed count; a survey with no figures for a place counted as nobody living there; closing "a street" closed only one stretch of it, and now says so. Found by GitHub's faster machine after the first push: an area that came quickly was cleared as if it were old when its figures took longer. Older than this phase: a thing chosen in the list could not be dragged on the first try, and the page loaded 140 KB of file-reading code meant for the worker, which the import check missed.
  - *Not verified:* downloading streets. The building environment cannot reach OpenStreetMap's query servers, so check a site with "min walking" on the published preview. The jobs workflow runs only once merged; its script was run by hand for every state.
  - *Words removed under 2.5:* none.
  - *For the next phase:* `run('findWalkArea', …)` and `run('countIn', …)` take any number of places, `walkArea` in `src/engines/near.ts` names the places no street reaches (`missed`), `sharesInside` in `src/engines/people.ts` gives each census area's share for other figures, `nearProblems` in `src/ui/warnings.ts` words the warnings, and `openApp` in the browser tests answers for a mile of central Denver.
- **2026-12-22, phase 4** Finished 9.4. Choices are in the [sub-plan](plans/4-files.md).
  - *Who:* reading and writing CSV, GeoJSON, KML and Shapefile: I, no send-backs. Everything else: P.
  - *Different from this plan:* sessions of all four 2.x formats open, not only the last. No Add screen: the button opens the computer's file chooser. A project file whose layer file is missing still opens, and the layer says so.
  - *Fixed after review:* one bad point made a whole map file "in another projection"; two files of the same name shared their settings; a project file the browser had no room for did nothing; exporting the table of a layer without its file gave the table before it.
  - *Not verified:* real 2.x sessions from the lead's own work. The test sessions were made by driving 2.x.
  - *Words removed under 2.5:* none.
  - *For the next phase:* `openFiles` in `src/data/openFile.ts` recognizes files, `gather` in `src/engines/files/fields.ts` skips bad rows, `library.addFile` and `readFile` hold large files, `layerData` in `src/layerData.ts` shares a layer's shapes, and `Notice` with `warnings` says what is wrong. `test/fixtures/projects/version-1.transitproject` must open forever.
- **2026-12-22, Line and Point tools** Built L15 and L16 as in the [sub-plan](plans/4a-drawing-tools.md), after a mock-up.
  - *Who:* P.
  - *Added while building:* a closed line along streets stays closed when its first point is moved or deleted, since closing one is now ordinary. Merging a plain line with one along streets keeps the streets, whichever was selected first.
  - *For the next phase:* `src/drawSettings.ts` holds what the tools make next. `savedAs` in `src/project/shape.ts` is the only place that decides between `line` and `route`, and `typeOf` in `src/project/items.ts` the only one that names a drawing's kind.
- **2026-12-22, phase 3** Built all of 9.3. Choices are in the [sub-plan](plans/3-transit-routes.md).
  - *Who:* rules, cost, stop placing, cross streets, panels, table columns: P. Schedule control: I. One send-back, to make several transit routes differ day by day.
  - *Different from this plan:* a transit route's direction names and its loop are worked out from its path instead of saved. A short turn runs between two stops of the same drawing. Stops are placed from the details, not from the drawing bar.
  - *Fixed after review:* eleven mistakes, among them stops not joining a transit route whose streets arrived late, settings of the way back lost on Separate paths, and an answer from a busy street server taken as "no cross streets".
  - *Not verified:* cross streets were tested with prepared answers only. The building environment cannot reach OpenStreetMap's query servers, so check Place, Cross streets on the published preview.
  - *Words removed under 2.5:* spare vehicles, until something shows them.
  - *For the next phase:* `src/project/transit.ts` is the only place that changes transit routes (`makeTransitRoute`, `addPath`, `setWays`, `setSchedule`, `setStops`, `joinStops`, `costOf`, `tripPath`, `stopsOf`). `brokenLinks` requires directions numbered in order.
- **2026-12-22, phase 2** Built all of 9.2: drawing, street following, reshaping, box select, merge, split, duplicate, looks, measuring.
  - *Who:* shapes, street legs, snapping, map tools, saving fixes: P. Toolbar, drawing bar, Look section, icon picker, menus: I. No send-backs.
  - *Different from this plan:* a leg waiting for streets is saved as part of the drawing (`pending`), so undo, a drag or closing the page cannot leave it straight for good. The list's eye shows what a click will do.
  - *Fixed after review:* switching projects could lose unsaved work; undo after a save conflict led back to the other tab's copy; the last edit before closing could be lost; a project open in another tab could be deleted. The project panel now says why a project cannot be opened.
  - *Measured:* a drag step with 500 route features of 300 points each takes under 5 ms before drawing.
  - *Words removed under 2.5:* none.
  - *For the next phase:* `streets` in `src/streets.ts` (retry, dismiss), `shape.ts` functions return the drawing itself, `store.inGesture()`, `miles` and `squareMiles` in `src/format.ts`, `LookSection`, `itemMenu`, `ScheduleField` in `src/ui/schedule/`.
- **2026-12-22, phase 1** Built all of 9.1: map, project list, details, project panel, table, search, shortcuts.
  - *Who:* view store, list order and edits, map: P. Frame, list, details, table: I. Place search: S. No send-backs.
  - *Different from this plan:* panels lie over the map, which glides when they would cover what was clicked. The map stays north up. A route feature keeps its clicked points as positions in its path, and a polygon can have several areas (cities do). Deleting a project asks first, since it is the one deletion that cannot be undone. A folded list is not remembered per project.
  - *Found by tests:* a list row lost its highlight when the pointer came from the map; the map's credits covered the Table button.
  - *Words removed under 2.5:* none; every visible word is a name, value, label or warning. "4 selected" stays as a warning about what an edit will touch.
  - *For the next phase:* `useField` in `src/ui/details/`, `itemMenu` in `src/ui/actions.ts`, `SHORTCUTS` in `src/ui/shortcuts.ts`, `DataTable` (its parent needs a set height), `searchPlaces` and `fetchJson` in `src/data/`, `buildScene` and `LAYERS` in `src/map/`, `sampleProject()` in `test/fixtures/`. Browser tests: `window.map`, a coarse map through `window.mapPixelRatio`.
- **2026-12-22, phase 0** Built all of 9.0.
  - *Who:* tokens, project store, saving, worker, recorded-value options: P. Controls, browser tests, timetable engine, line geometry: I. Wording and import checks, the other nine ports: S. No send-backs.
  - *Ports finished early* (9.11): coord-parse, point-icons, layer-palettes, merge and split (geometry), box-select, gpkg-reader, gpkg-filter, prefetch-grid, connector-graph, apportion, choropleth, gtfs-schedule. `attr-bulk` is not ported: shared fields follow the new types in phase 2. Not yet: walk-shape (phase 5, needs recorded results first), analysis-network, route-costing.
  - *Different from this plan:* the Turf rule is unused so far. Text on the map can use page fonts, so no font files are needed.
  - *Found by tests:* a failed database write kept its first half; a change in the last half second before closing was lost. Both fixed.
  - *For the next phase:* `store` (`get`, `edit`, `derive`, `beginGesture`, `endGesture`, `cancelGesture`, `undo`, `redo`), `library`, `autosave`, `openSaved`, `openNew` in `src/session.ts`; `run(job, input, { signal, onProgress, slot })` in `src/worker/run.ts`; `checkGolden(name, functions, { skip, changed, tolerance })`; `openApp`, `stub`, `checkAccess`, `useTheme` in `test/e2e/helpers.ts`; `window.session` exists only in the browser-test build.
- **2026-12-22** Starter page, publishing, storage prefix, recorded-value checks and the crossing-delay port are live. Plan written.
