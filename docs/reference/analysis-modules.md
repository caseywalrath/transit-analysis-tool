# Analysis modules

Optional analyses that plug into the core. Each registers itself at load time and appears in the toolbar Analysis menu unless it is marked `system: true`. How each behaves: `modules/`.

## Registration

A module registers itself at load time by calling:

```js
App.registerModule({
  id: "my-analysis",
  name: "Human-readable Name",
  enabled: true,                                  // false = button shown grayed out
  menuGroup: "access",                            // Analysis menu heading: general | access | demand | service
  popupWidth: 720,                                // dialog width in px
  panelWidths: { setup: 520, results: 760 },      // optional adaptive widths; popupWidth is fallback
  popupHTML: "projects/my-analysis-popup.html",   // popup body HTML fragment path

  init: function (core) {
    // Called once, the first time the popup opens (lazy init).
    // Wire event listeners, build dynamic UI, etc.
    // DOM elements from popupHTML are accessible at this point.
  },

  onOpen: function (core) {
    // Called every time the popup opens. Refresh display from current state.
  },

  onClose: function (core) {
    // Called when the popup closes. Cleanup is optional — state persists in closure.
  },

  update: async function (core) {
    // Called whenever core data changes (features, LODES, etc.).
    // Fires even when popup is closed — guard DOM writes with App.popup.isOpen().
  }
});
```

`App.registerProject` is a backward-compat alias for `App.registerModule`.

## Adding one

1. Create `js/projects/my-analysis.js` with an `App.registerModule({...})` call
2. Create `projects/my-analysis-popup.html` with the popup body markup
3. Add `<script src="js/projects/my-analysis.js"></script>` to `index.html` (after `app.js`)
4. The module button automatically appears in the toolbar Analysis menu. Its heading comes from the module's `menuGroup` (`"general"`, `"access"`, `"demand"` or `"service"`, shown in that order as General / Access / Demand & Land Use / Service & Cost; see `ANALYSIS_GROUPS` in `js/app.js`); entries are alphabetized within a group and a module with no `menuGroup` lands under **Other**.

Multiple modules can be active simultaneously. No core code needs to change.

## Running with none

Remove all module `<script>` tags from `index.html`. The toolbar Analysis menu will be empty. The core app (map, drawing, data layers, session save/restore) works independently; Feature Area Analysis, which produces ACS summaries, is itself a module.

## Adaptive single-step panel widths

`App.popup.setLayoutMode("setup" | "results" | "workspace")` applies the active module's `panelWidths`, resets drag offset by default (inputs expand/collapse passes a flag to keep it), and caps at 90vw. Panels ≤ 620px are marked narrow so `.rf-section-row` stacks vertically. Single-step tools only.

**Rule: keep both widths ≤ 620 and EQUAL.** A `results` width > 620 un-stacks the panel after a run; unequal widths make it jump on run and on every inputs expand/collapse. Both are bugs.

Current: Walkshed 460; Transit Propensity 520; FTA Ratings 520 (+ Data Inputs **workspace** 1000, the one deliberate wide mode); Feature Area Analysis, Corridor Scoring, Transit Coverage, Transit Travelshed 600 — their multi-column results tables overflow at 520 (FAA needs ~556px). Prefer widening toward 600 over restyling a table.

Not in this pattern: Route Costing and Trip Builder (wide layouts), Ridership Forecasting, Title VI, GTFS, system modules, dormant Mitigation Needs.

**Input order:** selection → Census geography → buffer/study-area (incl. apportionment) → module settings → extra settings in a modal or `<details>`. Transit Travelshed starts with **Select Origin**, then route/line selection. Presentation-only: keep existing IDs and listeners when reordering.

## The `core` object

Passed to `init()`, `onOpen()`, `onClose()`, `update()`:

| Key | Description |
|-----|-------------|
| `points`, `buffers`, `routes`, `routeBuffers` | Current feature / buffer arrays (routes carry `properties.waypoints`) |
| `map` | MapLibre map |
| `lodesData`, `lodesFileName` | Parsed LODES Map (w_geocode → C000) or null; file name |
| `getUnion()` | Dissolved buffer union or null |
| `fetchTigerwebGeos(level, union)`, `fetchACSValues(level, year, code, geoids)`, `fetchACSCountyValues(year, code, counties)`, `aggregateWithinUnion(union, geos, values, mode)`, `computeAcsValueOnly(code, year, level)`, `computeEmploymentServedOnly()`, `fetchBlocksInternalPointsInUnion(union)` | Census/LODES helpers |
| `utils.*` | `setStatus`, `parseCSV`, `toNumberSafe`, `normalizeTractGEOID`, `guessHeader`, `fillSelect`, `enableSelect`, `formatValue`, `getMeta`, `setAggUI` |

New modules should prefer `core.*`; FTA still reads `App.*` directly.
