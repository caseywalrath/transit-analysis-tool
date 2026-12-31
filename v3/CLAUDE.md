# Version 3

For work inside `v3/`. The root `CLAUDE.md` has what holds for the whole repository: the project lead, how to talk with them, branches and publishing.

## Find what you need

Read the row that fits, not every document. Each document stands on its own, and [docs/README.md](docs/README.md) lists them all.

| Working on, or a problem with | Read | Look in |
|---|---|---|
| Forecasting changes | [Session plan and progress](docs/plans/forecasting-changes.md) | `src/engines/forecast.ts`, `src/engines/riderCounts.ts` |
| Zone sharing and saved defaults | [Vehicle comparison](docs/methods/demand-response-vehicles.md) and [project versions](docs/architecture.md#changing-the-saved-shape) | `rideLimit` in `src/engines/dispatch.ts`, `zonesAsked` in `src/analyses/index.ts`, `src/project/open.ts` |
| Microtransit outputs | [Requests and completed rides](docs/methods/microtransit.md) | `src/ui/results/microtransitRows.ts`, `src/ui/results/resultTable.ts`, `src/analyses/looks.ts`, `src/project/shapesOut.ts` |
| Microtransit and Commingling simulation | [Vehicle method](docs/methods/demand-response-vehicles.md) | `seedsFor` in `src/data/microtransit.ts`, `src/data/commingling.ts`, `test/zones.test.ts` |
| New bus frequency table | [Same-market comparison](docs/methods/ridership.md#frequency-of-a-new-transit-route) | `frequencyRows` in `src/ridership.ts`, `src/ui/results/RidershipAnswer.tsx` |
| Ridership Forecast | [Method](docs/methods/ridership.md), [bus count check](docs/methods/ridership-validation.md#bus-count-warning) | `src/data/ridership.ts`, `src/ridership.ts`, `src/ui/warnings.ts`, `src/ui/results/RidershipAnswer.tsx`, `src/ui/results/resultTable.ts` |
| Boarding count files | [Import rules](docs/methods/ridership.md#boardings-from-a-file) | `src/engines/riderCounts.ts`, `src/data/openFile.ts`, `src/ui/add/counts.ts`, `src/ui/add/adding.ts` |
| A figure that looks wrong | The analysis's section in [analyses.md](docs/analyses.md), then its shared rules | The files and tests named there |
| A result that does not refresh, waits, or says Calculation failed | [How a result is worked out](docs/architecture.md#how-a-result-is-worked-out), [two builds](docs/architecture.md#the-worker-and-two-builds) | `src/results.ts`, `src/worker/` |
| A number or setting to add or change | [adjusting.md](docs/adjusting.md) | `src/project/assumptions.ts`, `src/project/settings.ts` |
| Drawing, editing, snapping, street legs | [Drawing](docs/design.md#drawing) | `src/map/tools/`, `src/project/shape.ts`, `src/streets.ts` |
| Something hidden, covered or not clickable on the map | [The map](docs/architecture.md#the-map) | `src/map/layers.ts`, `src/map/pick.ts` |
| Transit routes, stops, schedules, directions | [Shared rules](docs/analyses.md#transit-routes-drawn-or-in-a-feed) | `src/project/transit.ts`, `src/project/routes.ts` |
| Reading a feed or a timetable | [Shared rules](docs/analyses.md#transit-routes-drawn-or-in-a-feed) | `src/engines/gtfs/`, `src/data/feeds.ts` |
| Opening, saving, undo, lost work, an old file | [Saving](docs/architecture.md#saving), [the saved shape](docs/architecture.md#changing-the-saved-shape) | `src/project/open.ts`, `src/project/store.ts`, `src/storage.ts` |
| Streets, census, jobs or places that do not load | [Outside data](docs/architecture.md#outside-data) | `src/data/` |
| The costing link, or Export to the costing tool | [costing-link.md](docs/costing-link.md) | `src/costingLink.ts`, `src/project/costing*.ts` |
| A panel, word, color or layout | [design.md](docs/design.md) | `src/ui/`, `src/styles.css` |
| Print, route sheets, exports | [Adding and taking out](docs/design.md#adding-and-taking-out) | `src/ui/print/`, `src/data/writeFile.ts` |
| A new analysis | [Adding an analysis](docs/architecture.md#adding-an-analysis) | |
| Whether something was decided or left out | [decisions.md](docs/decisions.md) | |
| What is open or untested | [status.md](docs/status.md) | |

`docs/archive/` has the finished plans. Read them for reasons and history, not for rules.

## Rules

**On screen**
- Every visible word is a name, a value, a label or a warning. No instructions, subtitles, counts or success messages. If the user would have to be told what to do, change the design.
- A "line feature" is a drawing, along streets or not; a "transit route" is what riders use. Do not call a drawing a route (`RouteFeature` in code is a line that follows streets). Never "Service" for a thing.
- Design tokens from `src/styles.css`; no raw colors or font sizes in rules.

**In code**
- `src/engines/` is pure: no DOM, map, network or React. The map stays outside React.
- All browser storage goes through `src/storage.ts`, because 2.x and the costing tool share the web address.
- Never load or import app code from outside `v3/`. Tests may read the root `test/` folder.
- Every number that a method goes by has one home: an input, a setting, an assumption, or a named constant with its reason.
- Raise `METHOD` in `src/results.ts` when a calculation changes, or saved answers stay as they were.
- A change to the saved shape needs a migration, a saved sample and a note in `CHANGELOG.md` ([steps](docs/architecture.md#changing-the-saved-shape)).

**What not to touch**
- 2.x, and files outside `v3/`, unless the task names them.
- `test/golden/*.json` at the root. Where a recorded value holds a known error, test the corrected value separately and name the difference in `CHANGELOG.md`.

**Ask the lead first** before a published number changes, a default differs from 2.x, something is dropped, or a screen, panel or menu entry is added. The [full list](docs/decisions.md#what-to-ask-the-lead) says what to decide yourself.

## Checks

Run from `v3/` before committing: `pnpm typecheck`, `pnpm test`, `pnpm build`. For anything on screen, `pnpm test:e2e` as well, and look at the screen in light and dark. While working, run one file ([commands](README.md#commands)).

When an analysis is added, or what it answers, needs or cannot say changes, update its entry in `docs/analysis-guide.html`, which each result links to. A test only checks that every analysis has an entry.

When something changes what a document says, correct the document in the same commit. `CHANGELOG.md` gets what a user would notice.

The [bus frequency and microtransit plan](docs/plans/forecast-implementation.md) links the follow-up studies and review gates. Its proposed defaults and controls are separate from the current methods.

The [Part B forecasting log](docs/archive/forecasting-part-b.md) records the three forecasting studies and the final decisions.

## Study area rules

Use explicit result boundaries. The active area is only a starting choice. Keep map visibility separate from network membership. Review [geography](docs/geography.md) and [map interactions](docs/map-interaction.md) before changing either.
