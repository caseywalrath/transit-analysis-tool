# File map of the current app (2.x)

One line per file. Behavior, invariants and public API are in the reference document named in brackets, in this folder. Find the file here, then read that one document. Where it and the code disagree, the code is right: correct the document.

```
index.html                  App shell: toolbar, map, Features/Layers panel, module-panel container, script tags   [core-app]
css/style.css               All live styles, namespaced per module (.tpi-, .rf-, .fta-, .tvi-, .cs-, .rc-, .tb-, .gtfs-, .lp-, .fa-, .fm-, .ad-, .gp-)   [core-app]
css/sidebar-v2.css          Dormant legacy sidebar styles   [core-app]
js/app.js                   Startup, module registry, toolbar menus, keyboard shortcuts, renderModuleState/renderModuleInputs   [core-app]
js/core/
  config.js                 Public API keys (CARTO, Census); loads first   [core-app]
  utils.js                  VAR_META, feature IDs/refs, color cascade, line-style helpers, feature-usage hook   [core-app]
  sidebar.js                Dormant legacy sidebar manager   [core-app]
  map.js                    MapLibre map, basemap registry/switcher, CARTO key handling   [core-app]
  coord-parse.js            window.CoordParse — typed lat/lon pair reader: decimal or DMS, either order (pure)
  search.js                 Toolbar location search; a typed coordinate pair goes to App.coordPin.goTo instead of Nominatim
  walk-cost.js              window.WalkCost — crossing-penalty math (pure)   [road-network]
  walk-tiles.js             window.WalkTiles — FLM walk-tile reader: cells, manifest, merge, GeoJSON (pure)   [road-network]
  cdot-roads.js             window.CdotRoads — CDOT road-layer query URLs, page checks, class mapping (pure)   [road-network]
  featureserver-roads.js    window.FeatureServerRoads — any FeatureServer line layer: URL/metadata/page checks, field presets, conversion (pure)   [road-network]
  prefetch-grid.js          window.PrefetchGrid — fixed lon/lat square grid for street prefetch (pure)   [road-network]
  layer-palettes.js         window.LayerPalette + App layer-color cascade   [layers-and-styling]
  network-store.js          IndexedDB cache of the road network   [road-network]
  gtfs-store.js             IndexedDB cache of the loaded GTFS feed's ZIP   [gtfs]
  gtfs-schedule.js          window.GtfsSchedule — GTFS CSV reader, compact stop_times store, calendar and schedule queries (pure)   [gtfs]
  analysis-network.js       window.AnalysisNetwork — GTFS + drawn-proposal trips as one network; the synthetic trip generator (pure)   [gtfs]
  gtfs-export.js            window.GtfsExport — drawn Services → GTFS file texts, frequencies.txt windows (pure)   [gtfs]
  raptor.js                 window.Raptor — schedule router over the analysis network: earliest arrivals, departure-window profiles (pure)   [gtfs]
  gpkg-store.js             IndexedDB cache of imported GeoPackage files   [layers-and-styling]
  walk-tiles-source.js      App.walkTilesSource — FLM tile folder by address or picked folder, dialog wiring   [road-network]
  cdot-source.js            App.cdotSource — CDOT road layers as street source: setting, paged fetch, dialog   [road-network]
  featureserver-source.js   App.featureServerSource — Local FeatureServer street source: URL setting, paged fetch, dialog   [road-network]
  street-prefetch.js        App.streetPrefetch — background street downloads around points (test feature): square store, throttled queue   [road-network]
  road-network.js           Overpass download, FLM walk tiles or CDOT layers → graph → Dijkstra; walksheds, cost maps, connectors overlay   [road-network]
  network-connectors.js     Walk-network layer, connector Lines, join markers, street exclusion   [road-network]
  walk-audit.js             window.WalkAudit — sidewalk coverage classification + layer   [road-network]
  travelshed.js             window.Travelshed — transit travelshed math (pure)   [road-network]
  connector-graph.js        window.ConnectorGraph — connector planarization (pure)   [road-network]
  walk-shape.js             window.WalkShape — walkshed boundary (travel-time contour isochrones; turf at call time)   [road-network]
  gpkg-reader.js            window.GpkgReader — GeoPackage blob/WKB + projection rules (pure)   [layers-and-styling]
  gpkg-filter.js            window.GpkgFilter — layer filter rules and MapLibre expressions (pure)   [layers-and-styling]
  point-icons.js            window.PointIcons — point icon registry (pure) + icon drawing, picker, setters   [drawing-and-features]
  points.js / lines.js / routes.js / polygons.js   Drawing, buffers, rendering per type   [drawing-and-features]
  labels.js / textboxes.js  Map label and text-box annotations (DOM markers)
  measure.js                Temporary distance/area measure tool
  osm.js / osm-pois.js      Overpass reference layers (stops, routes, POIs)
  editing.js                Vertex editing, drag, map right-click feature menu   [drawing-and-features]
  coord-pin.js              App.coordPin — Coordinates tool (C): toolbar drop-down panel (go to a typed pair, clicked point, recent); labelled marker; right-click "Copy coordinates" (not saved)
  selection.js              Selection state and highlighting   [drawing-and-features]
  box-select.js             Box select tool + App.bulkFeatures group actions   [drawing-and-features]
  features.js               Features panel list, sorting, context menu, color picker   [drawing-and-features]
  feature-appearance.js     Shared Appearance popover + override rows   [drawing-and-features]
  attr-bulk.js              window.AttrBulk — multi-select shared-field rules (pure)   [drawing-and-features]
  feature-attributes.js     Attributes dock (left edge, follows selection), ATTR_FIELDS, shared editors   [drawing-and-features]
  merge.js / split.js       Feature Merge/Unmerge and Split   [drawing-and-features]
  layers-panel.js           Layers tab: drawn/analysis/reference bands, style drawers, GTFS browser   [layers-and-styling]
  gpkg-layers.js            GeoPackage import: lazy sql.js/proj4, picker, reference layers, color ramp, tables, click popup, restore   [layers-and-styling]
  gpkg-table.js             Attribute-table window for GeoPackage layers and tables   [layers-and-styling]
  gpkg-filter-ui.js         Fill and Filter controls for a GeoPackage layer's style drawer   [layers-and-styling]
  service-equity.js         window.ServiceEquity — Title VI trips-per-resident test: stop trips to block groups, four-fifths rule (pure)   [title-vi]
  service-compare.js        window.ServiceCompare — Build vs No-Build route matching, change table, major-change pre-check (pure)   [gtfs-service-analysis]
  apportion.js              window.Apportion — block-population apportionment fractions (pure)   [core-app]
  census.js / lodes.js      TIGERweb + ACS fetch/aggregation; LODES employment   [core-app]
  projections.js            Population-projection CSV additions
  cache.js                  Session save/restore/import/export, schema migrations   [core-app]
  undo.js                   Undo/redo via full-state snapshots
  popup.js                  Analysis panel manager + floating widgets   [core-app]
  service-assembly.js       Transit Service assembly for Route Costing / Trip Builder   [drawing-and-features]
  module-buffers.js         Module-owned analysis buffers   [core-app]
  analysis-network-source.js  App.buildAnalysisNetwork; App.gtfsExportInput; schedule travelshed; Build vs No-Build summaries and people near stops   [gtfs]
  gtfs-export-ui.js         Export menu → "Drawn Services as GTFS (ZIP)" dialog (App.openGtfsExportDialog, App.gtfsExportBlob)   [gtfs]
  analysis-checklist.js     Hidden-feature handling for analysis checklists   [core-app]
  choropleth.js             Shared choropleth engine (App.choropleth)   [core-app]
  present-overlays.js       Presentation-mode legend/north arrow/title   [core-app]
js/projects/                Analysis modules, one reference doc each under docs/reference/modules/:
  buffer-summary.js         Feature Area Analysis   [feature-area-analysis]
  fta-small-starts.js       FTA Small Starts   [fta-small-starts]
  tpi-scoring.js + transit-propensity.js        window.TPI engine + TPI module   [transit-propensity]
  ridership-scoring.js + ridership-forecasting.js   window.RidershipModel + RF module   [ridership-forecasting]
  corridor-scoring.js       Corridor Scoring   [corridor-scoring]
  walkshed.js               Walkshed (also supplies point walkshed study areas)   [walkshed]
  transit-travelshed.js     Transit Travelshed   [transit-travelshed]
  transit-coverage.js       Transit Coverage   [transit-coverage]
  route-costing.js          Route Costing   [route-costing]
  trip-builder.js           Trip Builder — retired: script tag commented out; kept for its golden cases   [trip-builder]
  title-vi-engine.js + title-vi.js   window.TitleVI engine + Title VI module   [title-vi]
  gtfs.js                   GTFS Feed Viewer + route browser engine + stop selection   [gtfs]
  gtfs-service-analysis.js  GTFS Service Analysis: service, cost and stop reports from the timetable   [gtfs-service-analysis]
  attribute-summary.js      Attribute Summary (system module)   [drawing-and-features]
  mitigation-needs*.js      Dormant illustration module (script tags commented out)
projects/*.html             Popup bodies and legend fragments, documented with their module
docs/                       Feature plans (historical design records) and docs/reference/
test/                       Golden, browser and UI-screenshot harnesses, comment guard
tools/build-site.sh         Collects both versions into _site/ for publishing
v3/                         Version 3 rebuild (TypeScript, React panels); see v3/README.md
tools/featureserver/        Developer tool (Python, stdlib): serves a GeoPackage read-only as a local FeatureServer; not part of the app   [road-network]
```

**Also in this folder:** `script-load-order.md` (what each file needs loaded before it), `analysis-modules.md` (adding a module, panel widths, the `core` object), `ui-layout.md` (the screen, Feature panel, dormant sidebar).
