# Transit Analysis Tool: design and function audit

> A record of 2026-12-22, about 2.x and a first design. The [current documents](../README.md) replace it where they differ: old projects, street sources, share link, FTA Small Starts, fixes to the current app, and the word "Services".

Written as if we were rebuilding the app on the Transit Map Builder's design principles. Neither app was changed.

## The short version

1. **The app is really about areas around things.** Almost every analysis draws a buffer or walkshed around drawn features, then counts what falls inside. Routes matter, but the buffer is the shared idea. A rebuild should be organized around it. My first prototypes were organized around routes, which was wrong for this app.
2. **Use two side panels, each with one job.** Left: everything in the project (features, layers, saved results). Right: the one thing you are working on (a route, a layer or an analysis). A shared table opens along the bottom. Today four different surfaces compete for that space.
3. **Set the study up once.** Seven analyses each ask for the census year, and most of them ask for a buffer distance too, with different labels and defaults.
4. **Most of the calculating code can be kept.** The rework is in the screens, the shared setup and how results are stored.
5. **Of today's 12 analysis menu entries, nine tools would remain,** plus FTA Small Starts if you use it. Little is lost; most of the reduction is merging.
6. **I found errors that affect published numbers.** The most serious: a route drawn as one two-way line is costed at half its real price. See [Problems found](#problems-found).

## How this was done

- Five smaller agents each read one part of the code, and I checked their most important claims.
- I ran the real app with a Denver test network: 5 routes, 94 stops, 3 hub sites, 1 concept line and 1 study area, using live Census, jobs and CDOT street data.
- The new prototypes show results the app itself calculated from that network, so their numbers are real for those sample routes. The route frequencies and stop placement are mine.

"Confirmed" below means I saw it happen in the running app. "From code" means it was read, not run.

---

## 1. What the app is today

| | Count |
|---|---|
| Things you can draw | 6 (point, line, route, polygon, label, text box) |
| Toolbar buttons always showing | About 20, without words |
| Analysis menu entries | 12 |
| Ways to bring data in | 13, across 8 file formats and 5 online sources |
| Places to change a feature's color | at least 8 |

**Space.** On a 1,440-pixel laptop screen, the right panel takes 250, most analysis panels take 600 and the attributes dock takes 320. With all three open, about 245 pixels of map are left. The proposed layout leaves about 780.

**What already works well and should survive**
- The attributes dock that follows your selection.
- Editing several features at once, including "Mixed" values.
- Copying a GTFS route as an editable route with its schedule and stops.
- Counting residents by census block, with a visible fallback when that fails.
- Walksheds traced along real streets.
- Keeping results on screen, marked out of date, where that is implemented.
- Sessions that hold everything, including the GTFS feed and jobs data.

---

## 2. The new layout

### Two panels, not one and not four

| Place | Holds | Replaces |
|---|---|---|
| **Left: Project** | One list: saved analyses, your features in groups, reference layers. Show and hide, search, reorder | Features tab, Layers tab, parts of Add Data |
| **Right: Details** | Whatever is selected: a feature, a layer or an analysis. Closed when nothing is | Attributes dock, 12 floating analysis windows, style drawers, Appearance popover |
| **Bottom: Table** | Rows for whatever is on the right. Closed until asked for | Attribute Summary, GeoPackage table window, long result lists |
| **Map** | Drawing tools along the top, one shared legend, zoom and base map | Draw buttons in the toolbar, separate legend windows that overlap |

**Why not one panel, like the Map Builder?** The Map Builder edits one thing at a time, so one panel works. Here you often need to switch layers on and off or pick another route *while reading a result*. With one panel, each of those means leaving the result and coming back. I mocked up the single-panel version too, so you can compare. It is the better choice on small screens.

### Five changes that do most of the work

**A. The buffer belongs to the feature.** Each feature has one buffer rule: a circle or along streets, at a distance or a walking time. Each type has a default (stops, routes, sites) and any feature can differ. Every analysis uses it.
- Today there are display buffers, separate analysis buffers, a "Use Display Buffers" checkbox, a hidden "walkshed" setting on points, and separate bus and rail distances in Coverage.
- An analysis can still use a different distance, and says so plainly.

**B. One study setup.** Census level, ACS year, how partly covered areas are counted, jobs data, day and time, and study area are set once. Each analysis shows them in one line.

**C. Results are things you keep.** Each run becomes a row in the project list. You can rename it, hide it, compare it or run it again. Today each module holds one result, and some results vanish on reload.

**D. One demand score.** Transit Propensity, Corridor Scoring and Ridership Forecasting run the same scoring engine with different settings, so one route gets several scores. From my test run:

| Route | Transit Propensity | Corridor Scoring | Ridership Forecasting defaults* |
|---|---|---|---|
| 15 Colfax | 3.30 | 3.32 | 3.48 |
| 0 Broadway | 3.55 (Medium) | 3.64 (Medium) | **4.15 (High)** |
| 24 University | 2.67 | 2.74 | 2.99 |

*\*Calculated with the app's scoring engine using that module's default weights, not through its screen.*

With one score, the demand map shows it by area and Corridor Scoring averages it along each route. The mockups use one shared set of areas for both, so their scores differ slightly from this table (Colfax 3.38, Broadway 3.67).

**E. Stops know their routes.** Drawing a route offers stops along the way, named by cross street and linked automatically. Today every stop must be linked by hand. With fewer than two linked stops, schedule-based analyses invent stops every quarter mile without saying so.

---

## 3. Feature by feature

**Keep** = bring over much as it is. **Rethink** = keep the purpose, change how it works. **Merge** = becomes part of something else. **Drop** = leave out.

### Drawing

| Today | Verdict | In the rebuild |
|---|---|---|
| Point | **Rethink** | Choose *Stop* (links to nearby routes) or *Site* (has its own buffer) |
| Line | **Keep** | Freehand lines and concepts |
| Route | **Rethink** | Street-following, with optional automatic stops, live length and cost, and the return direction included |
| Polygon | **Keep** | Called Area; can be marked as the study area |
| Label and Text box | **Merge** | One Text tool |
| Measure and Coordinates | **Merge** | One Measure tool: distance, area, position |
| Box select | **Merge** | Part of Select |
| Merge, Unmerge, Split, Split out section | **Keep** | Valuable, but only reachable by right-click today. Show them in the feature's panel |
| Clear and Reset buttons | **Rethink** | Move to the project menu. Two similar red-flag buttons do not belong beside Undo |
| Undo | **Rethink** | Rebuild it. It is unreliable today |

Tools go from nine to seven, with words under the icons.

### Features and attributes

| Today | Verdict | In the rebuild |
|---|---|---|
| Features tab and Layers tab | **Merge** | One Project list |
| Groups | **Rethink** | Groups become useful in analysis: "Frequent network" can be chosen as a set. No analysis uses groups today |
| Service name typed on each direction | **Rethink** | One route holds both directions |
| Direction, mode, speed, run time, schedule | **Keep** | Schedule becomes a small visual timeline with one editor |
| Stop ID, polygon notes | **Keep** | No analysis reads them, but they matter for exports and records |
| Buffer per type and per feature | **Rethink** | See change A |
| Walk connector (a Line with a hidden role) | **Rethink** | A "Walk link" option on the Line tool |
| Attribute Summary | **Merge** | The bottom table, with sorting and bulk edit |
| Color, icon, line style, size, opacity, offset | **Keep** | One Look section in the right panel |
| 31 point icons | **Keep** | |

### Layers and imported data

| Today | Verdict | In the rebuild |
|---|---|---|
| Drawn, analysis and reference sections | **Keep** | As sections of the Project list |
| Color ramps (11 presets, custom, reverse) | **Keep** | In the right panel; fewer shown at first |
| GeoPackage layers: filter, table, color ramp, copy to features | **Keep** | The strongest import path. The others should match it |
| GTFS route browser | **Rethink** | Hidden behind a small icon today; becomes the feed's own panel |
| Legends | **Rethink** | One legend for whatever is showing, reused when presenting |
| Two base map pickers | **Merge** | One, on the map |

### Bringing data in

| Today | Verdict | In the rebuild |
|---|---|---|
| CSV, KML, Shapefile, JSON | **Rethink** | One "Add data" door that recognizes the file, previews it, matches columns, and **adds** rather than replaces |
| GeoJSON | **Rethink** | Currently loads as streets. Should be an ordinary import |
| GeoPackage | **Keep** | |
| GTFS | **Keep** | The date, parts of the day and feed health move out of "analysis" and onto the feed itself |
| LODES jobs | **Rethink** | One click. Today you download a file, then upload it back |
| OpenStreetMap stops, routes, places; city boundaries | **Keep** | They change silently as you pan. Freeze them when added, with a refresh button |
| FTA files (CRE, ESS, LBAR), ridership counts, projections | **Rethink** | Same Add data door; today they are uploaded inside modules and mostly lost on reload |
| Streets: OpenStreetMap, FLM tiles | **Keep** | Pick the best source automatically and say what is missing |
| Streets: CDOT | **Rethink** | See the Colfax problem below |
| Streets: Local FeatureServer | **Drop** from the main app | A developer test source |

### Getting work out

| Today | Verdict | In the rebuild |
|---|---|---|
| JSON, CSV, KML, Shapefile exports | **Keep** | |
| GTFS export of drawn services | **Keep** | |
| Session file and recent projects | **Keep** | Old sessions must open |
| Share link | **Rethink** | Leaves out all analysis settings and results; "read-only" can be bypassed with shortcut keys (from code) |
| Present mode | **Rethink** | The legend cannot include analysis layers today, and there is no image or PDF export |
| Printing | **Add** | Map image and a one-page results summary |

### Analyses

| Today | Verdict | In the rebuild |
|---|---|---|
| Feature Area Analysis | **Keep** | **Area profile.** Can profile any feature, group or walkshed |
| Transit Coverage | **Keep** | **Coverage.** The best-built module. Leads with the answer and updates as you change it |
| Walkshed and Transit Travelshed | **Merge** | **Reach.** "On foot" or "on foot and transit". Adds people and jobs reached |
| Transit Propensity Index | **Keep** | **Demand map.** Named places instead of 12-digit census codes; live weights |
| Corridor Scoring | **Keep** | **Corridor scores.** Same score and colors as the demand map, all factors side by side |
| Ridership Forecasting | **Rethink** | **Ridership.** Two steps: match to real counts, then compare options. Takes speed, frequency and cost from the routes. No forecast without calibration |
| Route Costing and GTFS Service & Cost tab | **Merge** | **Service and cost.** One method, live on every route |
| GTFS stop spacing, consolidation, service per stop | **Keep** | **Stops** |
| GTFS Compare tab | **Rethink** | **Compare** becomes a project-wide choice of Build and No-Build that any analysis can use, so it is not a menu entry |
| Title VI | **Rethink** | **Title VI.** Keep the service equity test. The major-change test should take its changes from Compare instead of retyped hours and hand-paired lines |
| FTA Small Starts | **Rethink, or drop if unused** | Five separate area statistics, no Mobility rating. Breakpoints should be checked against FTA guidance |
| GTFS Feed Attributes | **Merge** | Into the feed's own panel |
| Trip Builder, Mitigation Needs, old sidebar | **Drop** | Already switched off; about 2,600 lines |

**The nine:** Area profile, Coverage, Reach, Demand map, Corridor scores, Ridership, Service and cost, Stops, Title VI. FTA Small Starts would be a tenth if you keep it.

---

## 4. How four analyses change

**Coverage.** One sentence first ("43.9% of residents are within ½ mile of a stop"), then people and jobs split into frequent service, other service and not covered, in the map's colors. Straight line against along streets is one switch, and it matters: in the test network the figure falls from **43.9% to 32.6%**.

**Walkshed.** Sites compared in one table with area, residents and jobs at each time. Today it reports area, "nodes" and milliseconds, and no people. "Use this as the site's buffer" is one switch. Missing streets are flagged on the map.

**Propensity.** Weights sit beside the map and it recolors as you move them. They no longer need to total exactly 100. The legend shows how many areas fall in each band, and clicking a band isolates it.

**Corridor scoring.** Every factor for every corridor is visible at once, in place of opening one row at a time. Weights are shared with the demand map.

---

## Problems found

### Affecting numbers

| Problem | Status |
|---|---|
| **Route Costing charges half for a route drawn as one line with direction "Both".** It counts trips in one direction but vehicles for two. Colfax, weekdays: **$4.2M** as one line, **$8.4M** as two directions. "Both" is what an unset route displays. | Confirmed |
| **The CDOT street source leaves out some state highways.** Colfax Avenue and Colorado Boulevard are missing where they cross. The 15-minute walkshed there was 0.43 square miles, against 0.97 and 1.04 at the other two sites, with no warning. The along-streets coverage figure above is probably low for the same reason. | Confirmed |
| Propensity and Corridor Scoring with "Apportion to buffer" on shrink *percentages* and *densities*, not just counts, so an area half inside the buffer looks half as poor. Off by default. | From code |
| Without jobs data, Propensity gives different scores on the first run and after a weight change. | From code |
| Ridership Forecasting shows a "ridership" of about 1 to 5 riders when not calibrated, without a warning. | From code |
| Population projections give every block group its whole tract's growth. | From code |
| GTFS Compare ignores hidden routes on one side only, so they appear as "Added". | From code |
| Title VI's "Full existing route buffer" includes proposed routes. | From code |

### Results that look current but are not

| Problem | Status |
|---|---|
| Route Costing still says "Costed" after a frequency changes. | Confirmed |
| Feature Area Analysis still says "Done" after the ACS year changes. | Confirmed |
| Corridor Scoring ignores moved routes; FTA never marks results out of date; Walkshed and Travelshed miss changes made while closed. | From code |

### Losing work

| Problem | Status |
|---|---|
| Undo does not reverse an attribute edit such as direction. One of the smaller agents saw the same for renaming and for dragging a point. | Confirmed |
| Importing a CSV replaces everything you have drawn, and Undo does not bring it back. A warning is shown first. KML and Shapefile use the same path. | Confirmed for CSV |
| Reset Session leaves text boxes, type colors and some layers behind. | From code |

### Confusing

| Problem | Status |
|---|---|
| A `.geojson` file chosen under "Spatial Data" loads as streets, not features. | Confirmed |
| Esc does not cancel a line you are drawing. | Confirmed |
| "Nothing selected yet" guidance never appears in five modules plus Travelshed, because its place in the page is missing. | Confirmed |
| Coverage's stop count note reads "5 of 5 features; along the line for the rest". | Confirmed |
| Title VI messages point to a tab that does not exist. | From code |

---

## 5. What this means for the rebuild

**Order I would build in**
1. Shared base: features, groups, buffer rules, study setup, working undo, opening old sessions.
2. The layout: Project list, right panel, table, map tools, Add data.
3. Coverage, Area profile and Reach. They prove the shared buffer idea.
4. Demand map and Corridor scores, on one score.
5. Service and cost, Stops, the GTFS feed panel.
6. Compare, then Title VI, then Ridership. These depend on everything above.

**Technology.** TypeScript, with React for the panels, table and dialogs only. The map stays on MapLibre, outside React. The calculating code moves over file by file and is checked against the 1,267 recorded test values. The same values also protect the errors above, so those must be fixed on purpose, not copied.

**Hardest parts**
- Old sessions whose routes, directions and stops are loosely linked.
- Two directions drawn as separate lines becoming one route.
- Four separate buffer settings becoming one rule without changing saved results.

**Worth fixing in the current app whatever you decide:** the Route Costing error, undo on attribute edits, and results that look current when they are not.

---

## Not checked

- FTA breakpoints against FTA's published guidance.
- Real use on a phone or tablet.
- Very large projects in this pass.
- Every "from code" item above. They are credible but should be reproduced before anyone fixes them.
- Which modules you and your colleagues actually use. That would change the keep and drop decisions most.
