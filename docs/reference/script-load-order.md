# Script load order

Plain `<script>` tags in `index.html`, in this order (verified against `index.html`). Order matters: a file may only use, **at load time**, what earlier files defined. Most files touch `App.*` only inside functions.

Engine files (`coord-parse`, `walk-cost`, `gtfs-schedule`, `analysis-network`, `gtfs-export`, `raptor`, `walk-tiles`, `cdot-roads`, `featureserver-roads`, `prefetch-grid`, `gpkg-reader`, `gpkg-filter`, `layer-palettes`, `point-icons`, `travelshed`, `connector-graph`, `walk-shape`, `attr-bulk`, `apportion`, `service-equity`, `service-compare`, `choropleth`) read `App` and the map only when called, so that the golden harness can load them alone.

CDN libraries load first: MapLibre GL, Turf, pako, PapaParse, JSZip, shapefile. sql.js and proj4 are not script tags: `gpkg-layers.js` loads them from cdnjs the first time a `.gpkg` is opened.

```
js/core/
config.js            MUST be first — App.CARTO_API_KEY / CENSUS_API_KEY read by map.js/census.js at init
utils.js             no deps; defines the App namespace helpers (VAR_META, feature IDs/refs, usage hook)
sidebar.js           dormant legacy sidebar
map.js               creates App.map + basemap switcher; reads App.CARTO_API_KEY
coord-parse.js       pure, no deps; window.CoordParse (read at call time by search.js and coord-pin.js)
search.js            needs App.map; App.coordPin at call time
walk-cost.js         pure, no deps; window.WalkCost (before road-network.js)
walk-tiles.js        pure, no deps; window.WalkTiles (before walk-tiles-source.js and road-network.js)
cdot-roads.js        pure, no deps; window.CdotRoads (before cdot-source.js)
featureserver-roads.js pure, no deps; window.FeatureServerRoads (before featureserver-source.js)
prefetch-grid.js     pure, no deps; window.PrefetchGrid (before street-prefetch.js)
layer-palettes.js    pure window.LayerPalette + App cascade (App.* only at call time); before every consumer
network-store.js     IndexedDB only; App.networkStore (before road-network.js, its only consumer)
gtfs-store.js        IndexedDB only; App.gtfsStore (before gtfs.js, its only consumer, which guards every call so the golden sandbox, which has no IndexedDB, still loads gtfs.js)
gtfs-schedule.js     Pure engine, window.GtfsSchedule; reads nothing at load time (golden-tested alone). Before gtfs.js, which calls it only at load-feed time
analysis-network.js  Pure engine, window.AnalysisNetwork; reads window.GtfsSchedule at call time only. Before gtfs-export.js, which calls proposalTrips at call time
raptor.js            Pure engine, window.Raptor; reads only the network passed in. After analysis-network.js
gtfs-export.js       Pure engine, window.GtfsExport; reads window.AnalysisNetwork at call time only (after raptor.js)
gpkg-store.js        needs App (assigns App.gpkgStore at load); IndexedDB only; before gpkg-layers.js, its only consumer, which guards every call
walk-tiles-source.js reads WalkTiles at call time; App.walkTilesSource + FLM dialog wiring (before road-network.js)
cdot-source.js       reads CdotRoads, App.walkTilesSource at call time; App.cdotSource + CDOT dialog wiring (before road-network.js)
featureserver-source.js reads FeatureServerRoads, App.cdotSource, App.walkTilesSource at call time; App.featureServerSource + dialog wiring (before road-network.js)
street-prefetch.js   reads PrefetchGrid, App.points, App.walkshedReachKm at call time; App.streetPrefetch; sources look it up at call time (before road-network.js)
road-network.js      needs App.map, turf, window.WalkCost, App.networkStore (optional, guarded)
network-connectors.js needs road-network.js; App.refreshWalkNetworkLayer etc.
walk-audit.js        pure window.WalkAudit + App block (call time); after road-network/network-connectors
travelshed.js        pure; window.Travelshed
connector-graph.js   pure; window.ConnectorGraph
walk-shape.js        window.WalkShape; reads turf at CALL time only (road-network.js calls it for both boundary shapes)
gpkg-reader.js       pure window.GpkgReader; no App, DOM, map or sql.js use at any time; before gpkg-layers.js, which calls it at call time
gpkg-filter.js       pure window.GpkgFilter; no App, DOM or map use at any time; before gpkg-layers.js, which calls it at call time
point-icons.js      pure window.PointIcons + App block (call time); before points.js, whose rendering calls App.stampPointIcon
points.js / lines.js / routes.js / polygons.js   need App.map, turf
labels.js            App.labels, addLabel/removeLabel/…
textboxes.js         App.addTextBox/removeTextBox/renderTextBoxMarkers/…
measure.js           App.handleMeasureClick/clearMeasure/…
osm.js               OSM reference layers (App.osmToggleCategory/osmClearLayers)
osm-pois.js          App.osmPoiFeatures/clearOsmPois/…
editing.js           needs the four feature arrays + move/update functions
coord-pin.js         after editing.js (which reads App.coordPin at right-click time); App.coordPin
selection.js         App.setSelection/selectFeature/getSelectedFeatures/…
box-select.js        after selection.js; defines App.boxSelect, App.bulkFeatures
features.js          feature panel; App.showContextMenu, App.buildColorPickerBody, App.collectDrawnFeatures
feature-appearance.js needs App.buildColorPickerBody (features.js) inside handlers; App.openAppearancePopup, App.buildFeatureOverrideRows
attr-bulk.js         window.AttrBulk (pure multi-select field rules; no App at load); before feature-attributes.js
feature-attributes.js needs window.AttrBulk in multi mode; App.openAttrDock/closeAttrDock/syncAttrDock/isAttrDockOpen/getAttrDockFeature
merge.js             App.mergeGeom/mergeAttrs/merge; must precede attribute-summary.js (uses App.mergeAttrs.fieldHasValue)
split.js             after merge.js (uses App.merge._dialogKit); App.splitGeom, App.split
layers-panel.js      App.refreshLayersPanel
gpkg-layers.js       needs App (var App at load); App.map, window.GpkgReader, window.LayerPalette, App.registerLayerStyle, App.firstUserLayer, App.cache, App.gpkgStore at call time; sql.js and proj4 lazy-loaded from cdnjs
gpkg-table.js        needs App (assigns App.gpkgOpenTable/gpkgCloseTable at load); App.popup and window.GpkgReader at call time only; after gpkg-layers.js, which calls App.gpkgOpenTable only at call time, behind a typeof guard
gpkg-filter-ui.js    needs App (assigns App.gpkgBuildLayerControls at load); App.buildScrubber and window.GpkgFilter at call time only; gpkg-layers.js calls it only at call time, behind a typeof guard
apportion.js         pure, no deps; window.Apportion (before census.js)
service-equity.js    pure, no deps; window.ServiceEquity (before title-vi.js)
service-compare.js   Pure engine, window.ServiceCompare (Build vs No-Build); no App, DOM or turf. After service-equity.js
census.js            needs App.bboxStringFromFeature, App.getMeta, turf
lodes.js             needs App.bufferUnionPolygon, pako, turf
projections.js       population-projection CSV (App.parseProjectionsCSV/setProjectionsData/projGrowthFactors/…)
cache.js             session save/restore; App.cache
undo.js              App.undo (snapshots via cache state)
popup.js             App.popup
service-assembly.js  App.buildTransitServices/getEffectiveServiceBands/migrateServiceKey/… (Route Costing, Trip Builder, Travelshed, Coverage)
module-buffers.js    App.foldAnalysisUnion, App.buildAnalysisBufferSet, …; App.getPointWalkshed optional
analysis-network-source.js  App.buildAnalysisNetwork; reads App.gtfsSchedule, buildTransitServices, associatedStopPoints and turf at call time
gtfs-export-ui.js    App.openGtfsExportDialog / App.gtfsExportBlob; needs App.gtfsExportInput (analysis-network-source.js) and JSZip at call time
analysis-checklist.js App.decorateHiddenRow/buildIncludeHiddenToggle/hiddenSelectionMessage
choropleth.js        App.map/maplibregl only inside map functions (math loads in the golden sandbox); App.choropleth
js/app.js            wires everything, toolbar menus, App.registerModule; calls App.cache.restore()
js/projects/ (each calls App.registerModule)
buffer-summary.js    needs App.choropleth
fta-small-starts.js
tpi-scoring.js       window.TPI
transit-propensity.js needs TPI
ridership-scoring.js needs TPI; window.RidershipModel
ridership-forecasting.js needs RidershipModel, TPI
corridor-scoring.js  needs TPI, RidershipModel
walkshed.js          needs road-network.js exports
transit-travelshed.js needs window.Travelshed, road-network.js exports, App.getEffectiveServiceBands
transit-coverage.js  needs census.js, lodes.js, App.getEffectiveServiceBands
(mitigation-needs-data.js, mitigation-needs.js — commented out, dormant)
route-costing.js   needs service-assembly.js (trip-builder.js is retired: tag commented out)
title-vi-engine.js   window.TitleVI
title-vi.js          needs TitleVI
gtfs.js              needs JSZip, PapaParse
gtfs-service-analysis.js  needs App.gtfsSchedule, gtfsStops and gtfsAnalysisDate from gtfs.js, and window.GtfsSchedule, at call time
attribute-summary.js system module, opened via App.openAttributeSummary(); needs App.openAppearancePopup, App.buildPointRouteBadge, App.buildTimeBandsBadge
js/core/present-overlays.js  after modules; listens for `mat:present-mode-change`
```

**Call-time cross-file names** (used inside functions, so only presence matters): feature arrays `App.points`/`App.lines`/`App.routes`/`App.polygons`; `App.setStatus`, `App.exitDrawMode`, `App.getSelectedFeatures`, `App.selectFeature`, `App.removePoint`, `App.rerenderForType`, `App.onFeatureDelete`, `App.nextFeatureId`, `App._nextColorSeq`, `App.featureRef`; appearance — `App.buildScrubber`, `App._openFpSlider`, `App.openColorPicker`, `App.updateFeatureColor`, `App.applyFeatureOpacity`, `App.applyLineWidth`, `App.applyBufferLineWidth`, `App._polyOpacityValues`, `App.sectionColors`, `App.featureSettings`, `App.layerStyles`, `App.closeAppearancePopup`, `App.isAppearancePopupOpen`; attributes — `App.closeAttrDock`, `App.isAttrDockOpen`, `App.getAttrDockFeature`; network/buffers — `App.roadNetworkLoaded`, `App.computeWalkshed`, `App.fetchRouteGeometry`, `App.ensurePointWalksheds`, `App.refreshBuffers`, `App.buildAnalysisBuffer`, `App.readAnalysisBufferMiles`, `App.ANALYSIS_BUFFER_DEFAULT_MILES`; `App.renderCensusOverlay` (TPI, RF).

**Active modules:** Feature Area Analysis (`buffer-summary`), Transit Propensity, FTA Small Starts, Ridership Forecasting, Corridor Scoring, Walkshed, Transit Travelshed, Transit Coverage, Route Costing, Title VI, GTFS Feed Viewer. Attribute Summary is a **system module** (`system: true`, hidden from the Analysis menu).

**Dormant module:** Wetland & Channel Mitigation Needs (`js/projects/mitigation-needs.js` + `mitigation-needs-data.js`, `projects/mitigation-needs-popup.html` + `mitigation-needs-legend.html`) — illustration only; its two script tags are commented out in `index.html`. Re-enable by uncommenting both.
