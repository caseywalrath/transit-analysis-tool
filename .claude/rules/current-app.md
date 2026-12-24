---
paths:
  - "index.html"
  - "js/**"
  - "css/**"
  - "projects/**"
  - "test/**"
  - "docs/reference/**"
---

# Version 2 (2.x)

For work on version 2, which is published at `/v2/`: everything outside `v3/`. Older documents call it the current app. It is a browser-only app without a build step, a backend or npm. Open `index.html` and it runs. All data stay in the browser.

## Find what you need

1. Find the file in `docs/reference/file-map.md`. It names the one reference document for each.
2. Read that document before changing the file. Where they disagree, the code is right: correct the document in the same commit.

`docs/reference/` also has `script-load-order.md`, `analysis-modules.md` (adding a module, panel widths, the `core` object) and `ui-layout.md`. Finished plans are in `docs/archive/`, and `docs/REVIEW.md` is the last review of the whole app, with what is still open.

## Changes that need a second place

- **ACS variables: one file.** `VAR_META` in `js/core/utils.js` is the only source for metadata, checkbox groups and percent denominators. The checklist, percent column and group expansion follow it. Per entry:
  - `displayInChecklist: true` → its own checkbox.
  - `group: "GROUP_X"` → shown only inside group X's checkbox (never together with `displayInChecklist`); labels in `GROUP_INFO`.
  - `denominator: "<code>"` → percent of that variable; `"$group"` → of the sum of the group's members; omit for no percent column.
- **Feature attributes: both the dock and Attribute Summary.** The schema is written twice, in `js/core/feature-attributes.js` (`ATTR_FIELDS`) and `js/projects/attribute-summary.js` (`renderPoints` / `renderLineLike` / `renderPolygons` / `renderMarkers`). Adding, removing, renaming or retyping a `feature.properties.attributes.*` field, or a `feature.properties.*` field shown on screen, changes both in one commit. A column also changes its grid template in `css/style.css` (`.as-grid-points` / `-routelike` / `-polygons` / `-marker`), which header and data rows share. A multi-row editor (Time Bands, Route Picker) is a shared helper in `feature-attributes.js` (`App.buildXBadge` + `App.openXPopup`), not a second copy.
- **A new top-level file or folder** the app loads goes into `tools/build-site.sh`, or the live site lacks it.

## Where the code misleads

- **The attributes dock follows the selection; only gestures open it.** `#attr-dock` re-targets through `App.syncAttrDock()` on every selection change and closes when nothing is selected. A click or a finished drawing calls `App.openAttrDock()`; a selection made by code never does. Close it (`App.closeAttrDock({keepSelection: true})`) before any delete, since deletes shift indices. Read-only views from other modules (GTFS stop and route details) go through `App.openDockView`, not a fake selection. A popover above the dock stops Escape in the capture phase. Editing several at once follows flags on `ATTR_FIELDS` read by `js/core/attr-bulk.js` (`bulk: false` = identity field, `bulk: "replace"` = complex editor, `skipIf` = left out per feature), not rules per pair of types. Tests: `test/browser/attr-dock.test.mjs`, `attr-dock-multi.test.mjs`, `test/cases/attr-bulk.mjs`.
- **Points are drawn in two layers.** Dot is `points-layer`; every other icon is `points-icon-layer` right above it. For clicks and paint use `App.pointLayerIds()` / `App.isPointLayerId(id)`. Code that builds point GeoJSON itself (drag previews, highlights) calls `App.stampPointIcon(props, feature, color)`, or the icon turns into a dot. Write icons through `App.setFeaturePointIcon` / `App.setTypePointIcon`. A new icon is one entry in `js/core/point-icons.js` (`ICONS`, plus a `GLYPHS` path). Test: `test/browser/point-icons.test.mjs`.
- **Lines and routes are drawn in three layers each,** solid, `-dashed` and `-dotted`, because MapLibre's `line-dasharray` cannot be a data expression. Use `App.lineStyleLayerIds(type?)`, `App.lineStyleLayerType(layerId)`, `App.addLineStyleLayers(map, type, sourceId, paint)` and `App.setFeatureLineStyle(type, index, style)`. Test: `test/browser/line-style.test.mjs`.
- **The only bare `"points-layer"`, `lines-layer` or `routes-layer` allowed** are the insert-below anchors. New code uses the shared `App.firstUserLayer()` in `js/core/network-connectors.js`.
- **Dormant code.** `#sidebar-wrap`, `css/sidebar-v2.css` and `js/core/sidebar.js` ship hidden and unused: data actions are in the toolbar's Add Data menu and analyses in its Analysis menu. Mitigation Needs (dormant) and Trip Builder (retired, replaced by the GTFS export) have their script tags commented out.
- **Load order.** A file may use only what loads before it at load time. `config.js` is first, since `map.js` and `census.js` read its keys at startup; `merge.js` before `attribute-summary.js`; each `*-scoring.js` or `*-engine.js` before its module; `present-overlays.js` after all modules.

## Conventions

- **Plain `<script>` tags, older JavaScript.** Files in `js/` use `var` and plain or `async` functions, without `const`, arrow functions or template strings. Tests may use modern syntax. Libraries come from CDNs. Shared state and functions are on `window.App`; each file is an IIFE that reads `var App = window.App`. Pure engines have a namespace of their own (the file map names them) and read `App` or the map only when called, so the golden harness can load them alone.
- **Module state stays in the closure** (`_lastResult`, `_stale`, `_running`), never on `App`.
- **Analysis panels** float over a live map and are managed by `App.popup`. Single-step modules declare `panelWidths` and call `App.popup.setLayoutMode("setup" | "results" | "workspace")`. A successful run collapses Inputs through `App.renderModuleInputs()`; a failed one leaves them open. Movable input sections go in `data-input-group` wrappers, Run buttons in `.module-input-actions`. Required choices are inline; optional tuning is behind a button, a modal or `<details>`.
- **Stale banners and empty hints** come from `App.renderModuleState()`, usually through thin local `setStatus`, `showStale()` and `emptyHint()` → `{need, action}`. Exception (gate G4b): GTFS details and the GTFS Overview are schedule-only, redraw at once, and have neither Run nor a stale banner, apart from Count residents in the stop Coverage tab.
- **Tabbed popups** use a `[data-tab]` bar and `switchTab(id)`, with their state in the closure. **Inline help** is an `.rf-info-btn` that toggles a sibling `<div>`; no tooltip libraries.
- **CSS** is namespaced by module (`.tpi-`, `.rf-`, `.fta-`, `.tvi-`, `.gp-`, …). `.rf-status*` and `.rf-info-box` are shared by every module on purpose: do not rename or fork them.
- **Design tokens.** Chrome uses the semantic tokens in `:root` / `body.dark-mode` (`--bg`, `--surface*`, `--text-*`, `--border*`, `--accent`, status tokens), `--space-*` and the font variables (Inter only). Data colors (features, ramps, pills, legends, map symbols) are exempt. Extend the shared primitives (`.form-field`, `.form-section`, `.btn-row`, `.rf-select`, `.rf-number-input`, `.rf-action-primary`, `.rf-btn-sm`, `.u-*`) before adding a module's own.
- **Comments** say why: invariants, past bugs, quirks. Plan phases and history go in the plan.

## Checks

Run what matches the change, and record each in the commit message as a `Verified:` line.

| After changing | Run | Clean run ends |
|---|---|---|
| A formula, constant or pure helper | `node test/run-golden.mjs` | `PASS — N/N cases passed` |
| Saving, startup order, adding or removing map layers, hide and show | `bash test/browser/run-browser.sh`, or one file: `NODE_PATH=/opt/node-tools/node_modules node test/browser/<file>.test.mjs` | `PASS — n/n checks passed` |
| `module-buffers.js`, `analysis-checklist.js`, or a module's checklist | `test/browser/hidden-features.test.mjs`, the same way | the same |
| App shell, shared CSS, popups, module markup | `test/ui-screens/capture.mjs`, then look at the images | |
| Comments or documents only | `NODE_PATH=/opt/node-tools/node_modules node test/comment-guard.mjs [base-rev]` | |
| A public `App.*` or `window.*` name | `node test/doc-coverage.mjs` lists those that no document names | With none added to the list |

- **Golden values fail, and the numbers were not meant to move:** fix the code, not the golden files. **They were meant to:** confirm the difference, record again with `--update`, commit the changed `test/golden/*.json` with it, and say which numbers moved and why.
- A new or changed pure function gets a case in `test/cases/<module>.mjs`. One private to a closure needs a `__MAT_TEST__`-guarded `App._xxTest` hook (example: `route-costing.js`). Title VI is left out on purpose (`features.md`).
- Browser tests catch what golden values and images cannot, such as an IndexedDB store that fails only on the real startup path. New ones reuse `test/browser/harness.mjs`, shared with `test/ui-screens/capture.mjs`, and poll what can be seen rather than wait a fixed time.
- More: `test/README.md`, `test/browser/README.md`, `test/ui-screens/README.md`.

## Known issue

CDN script tags have no integrity hashes (SRI).
