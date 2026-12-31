# Architecture

How version 3 is put together, and the rules the code does not show by itself. The shape of a project is in `src/project/types.ts`. Each source file starts with a line on what it is for.

- [Folders and imports](#folders-and-imports)
- [Where each thing is decided](#where-each-thing-is-decided)
- [The project](#the-project) · [Undo](#undo) · [Saving](#saving) · [Changing the saved shape](#changing-the-saved-shape)
- [How a result is worked out](#how-a-result-is-worked-out) · [Adding an analysis](#adding-an-analysis)
- [The worker, and two builds](#the-worker-and-two-builds)
- [The map](#the-map) · [Outside data](#outside-data) · [Speed](#speed) · [Testing](#testing) · [Workflows](#workflows)

## Folders and imports

| Folder in `src/` | What | May import |
|---|---|---|
| `engines/` | Calculations. Pure: no page, map, network or React | Only itself |
| `project/` | The saved project: types, edits, undo, files, opening older ones | `engines/`, `storage.ts` |
| `data/` | Fetching, keeping, and answering an analysis from it | `engines/`, `project/`, `storage.ts`, `config.ts` |
| `worker/` | Runs jobs off the page's main thread | `engines/`, `project/`, `data/` |
| `analyses/` | What each analysis asks, and the classes and colors of its map | Those above, `ui/controls/`, `ui/warnings.ts`, `view.ts`, `format.ts` |
| `map/` | MapLibre: layers, drawing, editing, hit testing. No React | Anything but `ui/` |
| `ui/` | React: frame, panels, table, controls | Anything but `map/` |

`map/` and `ui/` meet in the project store and in `src/view.ts` (selection, tool, open panels), which is neither saved nor undone. `src/timeline.ts` keeps the area in service at every time of day for the ADA service area that is selected. It is not saved either. `src/corridors.ts` does the same for the corridor of each transit route in it. Files directly in `src/` belong to the page and tie the folders together. `test/imports.test.ts` holds all of this, and which folder may use which package.

**Libraries** are bundled; nothing loads from elsewhere. A new one needs a reason, since GeoPackages, ZIPs and polygons already have small ones. The first load is held to 600 KB compressed without the map library.

## Where each thing is decided

Change the rule there and nowhere else.

| Question | Place |
|---|---|
| Which transit routes are meant, drawn or in a feed | `chosenRoutes`, `networkMeant` in `src/project/routes.ts`. A transit route is a `routeKey`, a stop a `stopKey`; in a feed that is `layer/id` |
| What is near a thing | `aroundOf` in `src/project/around.ts` |
| Changes to a transit route | `src/project/transit.ts` |
| Whether a line is a `LineFeature` or `RouteFeature` | `savedAs` in `src/project/shape.ts` |
| One thing standing in for another, results included | `replaceInResults` in `src/project/arrange.ts`. Call it wherever one thing becomes another |
| How often something runs | `src/engines/often.ts`, the same for drawn transit routes and feeds |
| Residents, likely riders, households and jobs of a block, in any year | `livingNear` in `src/data/living.ts`. Only `src/data/forecast.ts` knows about the future |
| Classes, colors and shapes of a result: map, legend, panel, exports | `src/analyses/looks.ts` |
| The numbers a method takes as given, and settings | `src/project/assumptions.ts`, `src/project/settings.ts` ([guide](adjusting.md)) |
| What an old answer was asked, for its labels | `saidOf` in `src/project/asAnswered.ts` |
| What a printed page says about inputs and settings | `src/ui/print/said.ts` |
| The words of a problem | `src/ui/warnings.ts`, and what can be done about it in `src/ui/results/fixes.ts` |
| What stands above what on the map | `src/map/layers.ts` |
| Names of datasets, their credit and years | `src/sources.ts` |

## The project

One plain, unchanging object. Results, exports, undo and saving all read it. What its types cannot say:

- **IDs are random strings,** never positions in a list, and never used again.
- **A two-way path is one drawing used by two directions,** the second with `reversed: true`. 2.x's "Both" value halved the cost of such a line.
- **A drawing that a transit route uses is not listed by itself.** The transit route stands for it.
- **Stops are shared.** One can belong to many patterns. Deleting it takes it out of each.
- **A network** is a feed, drawn transit routes, or a feed with some of its transit routes replaced (`replaces`, one or several). That is how a proposal is compared with today.
- **No analysis invents data.** A transit route without stops goes by its path, and the result says so.
- **Shared settings are in `study` once.** A result's inputs hold a value of their own only where the user changed it there.
- `brokenLinks` in `src/project/check.ts` lists every rule a sound project keeps. It runs on opened files and in tests.

## Undo

`store.edit(label, change)` in `src/project/store.ts` is the only way to change a project. It keeps the object from before, so undo cannot miss a change.

- A drag, a slider or typing in one field is one step: `beginGesture`, `endGesture`, `cancelGesture`.
- `store.derive` is for what follows from the project, such as an answer. It is never a step of its own.
- Adding a file, deleting a result and removing a layer are ordinary edits. Undo keeps 100 steps.

## Saving

- **In the browser,** half a second after a change. All storage goes through `src/storage.ts`, which puts `mat3:` before every name, because 2.x and the costing tool share the address.

| Database | Holds | Can be lost |
|---|---|---|
| `mat3:projects` | Projects | No |
| `mat3:files` | Feeds, GeoPackages, shapes of layers. One that no project uses is deleted a day later | No |
| `mat3:cache` | Downloads. Emptied by itself when there is no room | Yes |
| `mat3:link`, `mat3:costing` | What is shared with the costing tool ([Costing link](costing-link.md)) | Until the costing tool publishes again |

- **Two tabs** never save the same project. The second one says **Open in another tab** (`claim` in `src/storage.ts`).
- **The browser is asked once not to clear saved projects** when it runs out of room, after the first change (`askToKeep` in `src/session.ts`). Firefox puts that question to the user. The others decide by themselves.
- **A failed save** shows **Not saved** in the header with a way to save a file.
- **A project file** (`.transitproject`) is a ZIP of `project.json` and the files it uses. A missing file does not stop the rest.

## Changing the saved shape

Project files are **version 26**. Version 26 marks previously enabled sharing as Long detours for polygon zones and both analyses. An omitted choice now means Short detours. Version 25 stores prior weekend demand percentages when opening older projects. Version 24 gave the ratings of supported service one density each, with the minutes that they stand for, in place of households and jobs. It also added the network that the densities were tuned to, and dropped the level of every 10 minutes. Version 23 added segments to the routes of Market Analysis, both directions and trips between areas to Travel Times, hexagons and polygons to Area Profile and Service Equity, and GTFS layers that share a file. Version 22 took residents and jobs out of the streets of Service Levels, and gave its **People** a measure and the routes of Market Analysis a time of day. Version 21 changed Commute Flows to one list of locations and a number of arrows, replaced walksheds in Market Analysis with places that are separate areas, and added a second distance to the ADA service area, what Paratransit shows, and zones without shared rides. Version 20 added several hubs, set points and a given number of vehicles to microtransit zones, and corridors and street names to Service Levels. Version 19 added microtransit zones, which are polygons with a service of their own. Version 18 added travelsheds by transit alone, and the area of each place of a Travelshed. Version 17 added Commute Flows. Version 16 adds which legends stay open, and keeps every legend open in a project from before. Version 15 added Commingling. Version 14 added Microtransit and the assumptions of on-demand zones. Version 13 added Paratransit, the agency's paratransit figures and the ranges of the forecast. Version 12 added ADA Service Area and which transit routes carry the paratransit requirement. Version 10 boundaries are copied to the results that used them. Study areas are polygons. The project list derives membership from the result inputs in `src/project/studyAreas.ts`. The last area used is a local preference keyed by project ID in `src/areaState.ts`. It cannot change a saved answer. For any change to what is saved:

1. Raise `version` in `src/project/types.ts`, and add a `fromVersionN` to the chain in `src/project/open.ts`.
2. Save a sample of the version before in `test/fixtures/projects/`. `test/openFile.test.ts` opens every one of them. (There is none for version 8; the test makes that one itself.)
3. Extend `brokenLinks` if there is something new to point at.
4. Name it in `CHANGELOG.md`.

A new optional field that older code would ignore safely, and that a missing value explains, needs no new version. The app refuses a file from a newer version (**Made by a newer version**), and calls one that breaks a rule **Damaged**.

## How a result is worked out

1. `src/analyses/index.ts` turns a result into a question (`ask`): plain data with everything the answer depends on.
2. `src/results.ts` compares the question's fingerprint with the one the answer was worked out for (`inputsHash`). Where they differ, the result is out of date and is asked again. So nothing has to say that something changed.
3. The question goes to the worker as a job named after the analysis (`src/worker/jobs.ts`), which is a function in `src/data/`. That gets what it needs and calls the engines.
4. The answer, or a problem from `src/data/answering.ts`, comes back and is stored with `derive`.

- **`METHOD` in `src/results.ts`** is part of the fingerprint. Raise it when a calculation changes, or saved answers stay as they were. Method 25 refreshes unlocked results to include optional main pattern minutes in Ridership Forecast. Older locked results without those minutes omit the comparison. Method 21 has both directions of a location and trips between areas in Travel Times. Method 19 uses one frequency for a transit route in every table. Method 14 measures the span of a transit route to the end of its last trip. Method 12 counts poverty out of all residents and places households by homes. Method 10 adds demographic numerators to whole census areas for map shading and export. The selected map unit uses the existing shade field.
- The selected result goes first, then those that show. A hidden one waits until it shows.
- An answer that takes over 5 seconds waits for **Run**, and says **Out of date** until then. Jobs within reach waits from the start. So does a map of more than 10,000 hexagons, and a map around more than about 300 square miles of transit routes and places (`src/mapSize.ts`), also when it was just added from the menu. A feed is read before the app decides.
- What a tab was working on when it crashed waits for **Run** after a reload. The tab notes it in its session storage while it works, and clears the note when it is done or the page is left.
- The last 20 answers of the open project are kept in memory, so going back to a setting shows its answer at once. **Run** and **Retry** work it out again. An answer that lacks a download is not kept.
- An answer that compares has `before` in its output.
- **Ridership** is worked out on the page from its answer and the counts (`src/ridership.ts`), so a new count asks nothing again.

## Adding an analysis

1. **Question:** its inputs and output in `src/project/types.ts`, an entry with `start` and `ask` in `src/analyses/index.ts`, and its place under a heading there.
2. **Answer:** a job in `src/data/`, listed in `src/worker/jobs.ts`, with the calculation in `src/engines/`.
3. **Map:** its classes and shapes in `src/analyses/looks.ts`.
4. **Panel:** a `…Subject` (what it is about) and `…Inputs` in `src/ui/results/inputs.tsx`, its figures in `answers.tsx`, with the main ones from `figures.ts`, which Search reads too, its table in `resultTable.ts`.
5. **Words:** a sentence for the menu in `src/ui/about.ts`, its Method in `src/ui/SourcesDialog.tsx`, its inputs in `src/ui/print/said.ts`. If the panel names an input, `saidOf` too.
6. **Numbers:** as in [Adjusting the analyses](adjusting.md#how-to-add-one).
7. **Checks:** a saved project with it opens; `brokenLinks` knows what its inputs point at; a section in [Analyses](analyses.md); an entry in `analysis-guide.html`; the settings that it uses in `src/analyses/usedBy.ts`; a line in the [guide](guide.md) and in `CHANGELOG.md`.

A new analysis needs the lead's approval first ([what to ask](decisions.md#what-to-ask-the-lead)).

## The worker, and two builds

`run(job, input, { signal, onProgress, slot })` in `src/worker/run.ts` runs a job. A newer one in the same slot cancels the older. Engines take and return plain data, so tests call them directly.

- **The page and its worker are two files,** and a browser may keep an old copy of one. Both carry the build they are from, and a worker does nothing for another build. The app then says **App was updated**, with Reload.
- **It starts early,** once the page has drawn, so that the first analysis does not wait for it.
- **What stays open in the worker** is on one shelf, `src/data/shelf.ts`: feeds, jobs by state and tables of the survey, up to a size in megabytes together. What was used longest ago goes first. All of it can be read again from the browser's storage.
- **What no layer uses any more** is let go 20 seconds after the layer was removed, on the page and in the worker (`src/release.ts`). A layer that comes back with Undo is read again.
- **In the background,** a tab finishes the result it is on and starts only those that someone told to run. After five minutes without work the worker ends, and the next job starts a new one. The map draws nothing meanwhile, because browsers do not ask a hidden page for frames.
- **Stop, or a newer job in the slot,** cancels the older one, which ends at its next `pause()`. A worker that does not even hear this within 2 seconds is stuck in one long step. It is ended, and whatever else waits is asked of a new one.
- **Very many areas** are joined in halves by `joinAreas` in `src/engines/clip.ts`. Joining thousands of overlapping circles at once takes minutes and gigabytes.
- **A crash,** usually for lack of memory, starts a new worker and fails what was running. The result says **Calculation failed** with **Copy details**: the analysis, the build, the error and the browser, and nothing of the project.

## The map

- The map is outside React. `src/map/scene.ts` turns the project into map data, a pure function. `src/map/sources.ts` sends only what changed. No other file adds a source or a layer.
- **Order,** from the bottom: base map, layers, results, polygons, glow, lines, points, icons, text, what is being drawn, handles. Within one kind, higher in the list is on top.
- `HIT_LAYERS` in `src/map/layers.ts` are those that a click can find. `src/map/pick.ts` chooses among them.
- `buildScene` is told whether the base map is dark, which decides the palettes. It is drawn again when that changes, also while a picture for paper is taken.
- `src/map/fades.ts` has the only two moments when colors fade by themselves. `src/tripTo.ts` has the trip to a place that was clicked in an area by transit, which `src/map/scene.ts` draws. `src/map/replay.ts` plays a simulated day of microtransit when someone asks for it, with the opacities that `fades.ts` uses too. `src/map/flow.ts` moves the dashes on the chosen arrow of Commute Flows, and stops while a picture is taken.
- Drawing is in `src/map/tools/draw.ts`, and editing in `src/map/tools/edit.ts`.
- `src/map/routeMaps.ts` draws the maps of route sheets on a second map out of sight.

## Outside data

Every source goes through `src/data/` and `fetchJson.ts`: a time limit, one more try, and a named reason when it fails. No analysis calls `fetch`.

| Data | Source | Worth knowing |
|---|---|---|
| Census areas, block populations, city and county outlines | TIGERweb | Areas and blocks of 2010, for an area profile over time, are in its service `tigerWMS_Census2010` |
| Census figures | Census API | The key is public (`src/config.ts`). A new survey year needs its price factor in `src/engines/overTime.ts`, and `test/overTime.test.ts` fails without it once that year is in its list |
| Jobs | Our own site, `/data/jobs/` | The Census jobs server refuses browsers. A [workflow](#workflows) copies them. States have different newest years, and a study across two warns |
| Jobs by year | Our own site, `/data/jobs-history/` | From `tools/jobs-history.mjs` in the same workflow: one file for each state, with every block and every year since 2010 |
| Commutes | Our own site, `/data/flows/` | The same server and the same workflow. One packed file for each state, up to 7 MB, with every commute that has an end there. The layout is described in `tools/flows.mjs` |
| Streets | Overture's copy of OpenStreetMap, in parts of one large file | Fetched in map squares, 500 at most, and kept for 30 days. Overpass answers when Overture cannot. The two are never mixed: their streets would not meet |
| Cross streets, places, transit in OpenStreetMap | Overpass, two servers | Free, shared and often busy, so one question at a time |
| The way along streets for a drawing | OSRM, two servers | |
| Timetables | [Mobility Database](https://mobilitydatabase.org) | A list of what agencies publish, with a copy of each. The list is kept for a day |
| Search places | Nominatim | On request only, never while typing. The Mobility Database's list is searched with it, in the browser. Everything else that Search finds is in the app |
| Base maps | CARTO, Esri, OpenStreetMap | Esri's grays stand in when CARTO refuses the key |

**Kept in the browser:** census figures and squares for good, streets, cross streets and each state's jobs, jobs by year and commutes for 30 days, and where Overture's newest file is for a day. All of it is in `mat3:cache`, which the app can lose.

**Fetched ahead:** when a project gets a study area, or the Analyze menu opens, `src/fetchAhead.ts` downloads the census figures and jobs of that area. It skips an area of more than 40 map squares and a browser that saves data. It never asks for streets, whose servers are shared. A failure says nothing, since the analysis asks again.

## Speed

On an ordinary laptop:

| Action | Target | Measured 2026-12-23 |
|---|---|---|
| A drag or slider | No freeze over 100 ms | 91 ms for Coverage's slider; 142 to 152 ms dragging a point, of which 126 ms is the browser drawing the map without a graphics card |
| Loading a large agency's feed (1.7 million stop times) | 15 s, freezes under 250 ms | 10.9 s, 194 ms |
| Coverage for 100 stops, data downloaded | 2 s | 0.4 s |
| First load | 600 KB compressed without the map library | 350 KB |

## Testing

Commands are in the [README](../README.md#commands).

| Tests | Where | What to know |
|---|---|---|
| Unit | `test/*.test.ts` | One file for each subject. The current analyses are in `analyses.test.ts` and in files of their own |
| Recorded values of 2.x | `checkGolden` in `test/golden.ts`, with the values in the root `test/golden/` | A corrected 2.x error is listed under `changed` with its reason, and has a test of its own. Never edit the recorded files for version 3 |
| Reference project | `test/fixtures/denver/` | Real data of one neighborhood, prepared answers of the outside servers, and what 2.x says. `record.mjs` makes them again |
| Browser | `test/e2e/`, with `helpers.ts` | `openApp` opens the app with prepared answers. A request that has none, or an error in the console, fails the test. `checkAccess` runs the accessibility check |
| Rules of the project | `imports`, `copy`, `contrast`, `adjusting`, `docs` in `test/` | They fail with the reason |

- Browser tests build the app with `--gallery`, which adds `controls.html` and puts `window.map` and `window.session` within reach. The published build has neither.
- Tests use made-up data or public files. No agency's feed, counts or unpublished document goes into the repository.
- The costing link needs both apps. Neither repository's checks cover them together: see [Costing link](costing-link.md#checking-both-apps-together).

## Service Levels

Use `src/project/serviceLevels.ts` for metric labels, thresholds and classification so the map, legend and results agree. `src/data/serviceNear.ts` finds the area around the stops of each class for **People**. `serviceAlong` in `src/engines/sharedStreets.ts` has the figures of a corridor. `naming` finds the names of streets. It is given the streets of a few map squares at a time, so that a large region does not have to be in memory at once.

## Workflows

In `.github/workflows/` at the root:

| File | Runs | Does |
|---|---|---|
| `ci.yml` | Every pull request, or by hand | 2.x's recorded values, then version 3's types, tests, browser tests and build |
| `pages.yml` | Every merge to `main` | Publishes both versions with `tools/build-site.sh` |
| `jobs-data.yml` | Every January 15, by hand, or when its script changes | Copies jobs by census block, for the newest year and for every year since 2010, and commutes by tract and city, to the branch `data`, and publishes |
