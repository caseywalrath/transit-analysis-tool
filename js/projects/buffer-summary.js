// js/projects/buffer-summary.js — Feature Area Analysis module (ACS/LODES summaries over drawn features).
// Variable checkboxes are built from VAR_META (utils.js) inside this module's popup.
// Depends on: App (utils, census, lodes), App.popup, App.cache.  Detail: docs/reference/modules/feature-area-analysis.md

(function () {
  "use strict";
  var App = window.App;

  // ---- State ----

  var _state = {
    geoLevel: "bg",
    year: "2024",
    apportionMethod: App.APPORTION_DEFAULT, // effective method: "blockPop" | "area" | "whole" (checkbox unchecked)
    checkedVars: [], // persisted checkbox values (restored before DOM exists)
    featureFilter: null, // null (= all checked) or an array of CHECKED { type, id } stable feature refs
    bufferMiles: App.ANALYSIS_BUFFER_DEFAULT_MILES,
    useDisplayBuffers: false,
    includeHidden: false, // analyze features hidden on the map (docs/archive/hidden-features-analysis-plan.md)
    gtfsStops: true // the "GTFS stop selection" row's checkbox; it only shows checked while stops are selected
  };
  var _initialized = false;
  var _hasResults = false; // true once a summary has been computed this session
  var _stale = false; // true when features/walksheds changed since the last run
  // Snapshot taken at run time so update() can tell a relevant change from an
  // unrelated hide/show (notifyProject fires on every visibility change).
  var _runSnap = null; // { geom: string, hidden: string, includeHidden: bool, gtfs: null | { feed, ids: string } }

  // Currently selected #basMapVar value ("" = none / gray outline). Persisted
  // via the cache collect/apply handlers below — geometry is not
  // persisted, so the selection is only re-applied once a fresh run repopulates
  // the dropdown (see populateBasMapVarDropdown()).
  var _mapVar = "";

  // Currently selected #basMapNorm value: "count" (raw value, default) |
  // "percent" (of the variable's resolved denominator) | "density" (per sq
  // mi, whole-geography area). Persisted alongside _mapVar.
  var _mapNorm = "count";

  // Currently selected #basMapRamp (App.choropleth.RAMPS key, default
  // "blues") and #basMapClasses ("quantile" default | "equal" | "continuous")
  // values. Persisted alongside _mapVar/_mapNorm.
  var _mapRamp = "blues";
  var _mapClasses = "quantile";

  // Per-geography detail retained from the last successful run (null until
  // then). Populated during runSummary()'s existing fetch/aggregate loop —
  // no additional fetches. Consumed by the choropleth map and its
  // hover popup. Shape:
  //   {
  //     geoLevel, year, apportionByArea,
  //     geos,            // full TIGERweb features (bg or tract per geoLevel)
  //     clippedGeos,     // clipped-for-display set when apportioned, else null
  //     fractions,       // Map<GEOID, frac> from App.computeApportionFractions (methodUsed, apportionNote kept beside it)
  //     tractGeos,       // tractGeosForFallback, or null if no tract-fallback var was fetched
  //     tractFractions,  // Map for tractGeos, or null
  //     displayVars,     // user-checked codes, table order
  //     perGeo,          // varCode -> { level: "geo"|"tract", values: Map<GEOID, number> }
  //                      // (mandatory denominator vars are included too, keyed by code,
  //                      // even though they get no table row)
  //     perGeoParts,     // ratio varCode -> { num: Map, den: Map } (numerator/denominator
  //                      // maps, for a hover popup showing the parts of a ratio)
  //     denomVars,       // varCode -> App.getDenominator(varCode) result, for hover %
  //     areas            // "<level>:<GEOID>" -> whole-geography area in sq mi (lazy-built on first "Density" request)
  //   }
  var _lastGeoData = null;

  // Reusable warning icon for median variables.
  var WARN_ICON = '<span class="var-warn-icon" title="Median estimate \u2014 displayed as an area-weighted average of overlapping geographies\u2019 values. This is not a true median for the buffer area. Use with caution.">\u26A0</span>';

  // Always fetched and always shown in results, regardless of checkbox state.
  var MANDATORY_VARS = ["B01003_001E", "B11001_001E", "B25001_001E", "B25003_003E"];

  // Section order for the checkbox UI. Categories not listed appear after.
  var CATEGORY_ORDER = ["Demographics", "Equity", "Travel", "Housing", "Employment"];

  // Expands group checkbox codes into their member variable codes via the
  // single-source-of-truth helper in utils.js. Non-group codes pass through.
  function expandGroups(codes) {
    var result = [], seen = {};
    for (var i = 0; i < codes.length; i++) {
      var members = App.getCheckboxGroupMembers(codes[i]);
      var list = members.length ? members : [codes[i]];
      for (var j = 0; j < list.length; j++) {
        if (!seen[list[j]]) { seen[list[j]] = true; result.push(list[j]); }
      }
    }
    return result;
  }

  // Builds the variable checkbox markup from VAR_META + GROUP_INFO.
  // Items are grouped by their `category` field; within each section the order
  // follows VAR_META declaration order. Group checkboxes appear once per group
  // at the position of their first member; group-member entries are not rendered
  // individually. Variables with neither `displayInChecklist` nor `group` are
  // hidden (denominator-only / mandatory totals).
  function buildVarChecklistHTML() {
    var meta = App.VAR_META;
    var groupInfo = App.GROUP_INFO;
    var bySection = {};       // category → [{ html, code }]
    var renderedGroup = {};   // groupKey → true once that group's checkbox is emitted

    Object.keys(meta).forEach(function (code) {
      var m = meta[code];
      var category = m.category || "Other";
      if (!bySection[category]) bySection[category] = [];

      if (m.group) {
        if (renderedGroup[m.group]) return;
        renderedGroup[m.group] = true;
        var info = groupInfo[m.group] || { label: m.group };
        bySection[category].push(
          '<label class="var-check"><input type="checkbox" value="' + m.group + '"> ' +
          escapeHtml(info.label) + '</label>'
        );
        return;
      }

      if (!m.displayInChecklist) return;

      var warn = (m.agg === "avg") ? " " + WARN_ICON : "";
      var idAttr = (code === "LODES_WAC_C000") ? ' id="lodesCheckbox"' : '';
      bySection[category].push(
        '<label class="var-check"><input type="checkbox"' + idAttr +
        ' value="' + code + '"> ' + escapeHtml(m.label) + warn + '</label>'
      );
    });

    var out = [];
    var seenCat = {};
    CATEGORY_ORDER.forEach(function (cat) {
      if (!bySection[cat]) return;
      seenCat[cat] = true;
      out.push('<div class="var-group-label">' + escapeHtml(cat) + '</div>');
      out.push(bySection[cat].join(""));
    });
    Object.keys(bySection).forEach(function (cat) {
      if (seenCat[cat]) return;
      out.push('<div class="var-group-label">' + escapeHtml(cat) + '</div>');
      out.push(bySection[cat].join(""));
    });
    return out.join("");
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // "blockPop" and "area" both count partial overlap; only "whole" takes full geographies.
  function aggDescription(meta, method) {
    if (meta.source === "LODES") return "Sum (block internal points)";
    if (meta.agg === "ratio") return meta.ratioLabel || "Calculated ratio";
    if (method === "blockPop") return meta.agg === "sum" ? "Sum (block-population apportioned)" : "Average weighted by share of residents inside (blocks)";
    if (method === "area") return meta.agg === "sum" ? "Sum (area-apportioned)" : "Area-weighted average";
    return meta.agg === "sum" ? "Sum (all overlapping geos)" : "Simple average (all overlapping geos)";
  }

  // Checkbox off = whole geographies; on = the select's method.
  function readApportionMethod() {
    var cb = document.getElementById("basApportionByArea");
    var sel = document.getElementById("basApportionMethod");
    if (cb && !cb.checked) return "whole";
    var v = sel ? sel.value : App.APPORTION_DEFAULT;
    return v === "area" ? "area" : "blockPop";
  }

  function syncApportionSelect() {
    var cb = document.getElementById("basApportionByArea");
    var sel = document.getElementById("basApportionMethod");
    if (sel && cb) sel.disabled = !cb.checked;
  }

  // Context-aware onboarding/empty hint shown until a summary is calculated.
  function emptyHint() {
    var hasFeatures = (App.points || []).length + (App.lines || []).length +
                      (App.routes || []).length + (App.polygons || []).length > 0;
    if (!hasFeatures) {
      return { need: "Draw a point, line, or route to begin.",
               action: "Buffers around your features define the area summarized." };
    }
    return { need: "Select variables and click Calculate Summary.",
             action: "Pick Census/LODES variables above to summarize within your buffers." };
  }

  // ---- Feature selection and analysis-buffer controls ----

  function getFeatureFilter() {
    var el = document.getElementById("basFeatureChecklist");
    var routeIndices = [], lineIndices = [], pointIndices = [], polygonIndices = [];
    if (!el) return { routeIndices: routeIndices, lineIndices: lineIndices,
                      pointIndices: pointIndices, polygonIndices: polygonIndices };
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      if (!cb.checked || cb.disabled) continue;   // disabled = hidden row (toggle off): kept checked, not analyzed
      var type = cb.getAttribute("data-type");
      var idx = parseInt(cb.getAttribute("data-idx"), 10);
      if (type === "route") routeIndices.push(idx);
      else if (type === "line") lineIndices.push(idx);
      else if (type === "point") pointIndices.push(idx);
      else if (type === "polygon") polygonIndices.push(idx);
    }
    return { routeIndices: routeIndices, lineIndices: lineIndices,
             pointIndices: pointIndices, polygonIndices: polygonIndices };
  }

  // ---- GTFS stop selection ----

  // The selected stops that exist in the loaded feed with usable coordinates, as point
  // features. The selection can name stops the feed lacks (a list imported for another
  // feed) and a feed can omit coordinates; neither may reach turf.circle.
  function gtfsStopPoints() {
    var feed = typeof App.gtfsSchedule === "function" ? App.gtfsSchedule() : null;
    if (!feed || !feed._stops || !App.gtfsStops) return [];
    var out = [];
    App.gtfsStops.ids().forEach(function (id) {
      var s = feed._stops[id];
      if (!s || typeof s.lat !== "number" || typeof s.lon !== "number" ||
          !Number.isFinite(s.lat) || !Number.isFinite(s.lon)) return;
      out.push({ type: "Feature", properties: { stop_id: id, name: s.name },
        geometry: { type: "Point", coordinates: [s.lon, s.lat] } });
    });
    return out;
  }

  function hasGtfsFeed() {
    return typeof App.gtfsSchedule === "function" && !!App.gtfsSchedule();
  }

  // True when the row exists, is enabled and ticked: the run will add the stops.
  function gtfsRowChecked() {
    var cb = document.querySelector("#basFeatureChecklist input[data-type=gtfs]");
    return !!cb && cb.checked && !cb.disabled;
  }

  // Keeps _state.gtfsStops in step with the visible box; a disabled row (no stops) shows
  // unchecked without meaning the user turned it off.
  function syncGtfsState() {
    var cb = document.querySelector("#basFeatureChecklist input[data-type=gtfs]");
    if (cb && !cb.disabled) _state.gtfsStops = cb.checked;
  }

  // What a run's GTFS stops depend on; compared with the snapshot taken at run time.
  function gtfsSig() {
    return { feed: App.gtfsSchedule(), ids: gtfsStopPoints().map(function (f) { return f.properties.stop_id; }).join("|") };
  }

  // Signature of everything about the drawn features that affects a run EXCEPT
  // the hidden flag (geometry + properties + attributes), so update() can ignore
  // hide/show notifications. Includes the road-network epoch (walksheds).
  function featureGeomSig() {
    var parts = [];
    ["points", "lines", "routes", "polygons"].forEach(function (k) {
      parts.push(k + ":" + (App[k] || []).map(function (f) {
        return JSON.stringify([f.geometry, f.properties, ]
          , function (key, val) { return (key === "hidden" || key === "_mergedFrom") ? undefined : val; });
      }).join("|"));
    });
    parts.push("epoch:" + (App.roadNetworkEpoch ? App.roadNetworkEpoch() : 0));
    // Same walkshed fold as App.featureGeomSignature (analysis-checklist.js):
    // only when a point is flagged, so non-walkshed signatures are unchanged.
    if (App.hasWalkshedPoints && App.hasWalkshedPoints()) parts.push("ws:" + App.walkshedSignature());
    return parts.join("#");
  }

  // Hidden flag of each feature that was in the run's selection.
  function selectedHiddenSig(filter) {
    var out = [];
    [["route", App.routes, filter.routeIndices], ["line", App.lines, filter.lineIndices],
     ["point", App.points, filter.pointIndices], ["polygon", App.polygons, filter.polygonIndices]
    ].forEach(function (g) {
      (g[2] || []).forEach(function (idx) {
        var f = (g[1] || [])[idx];
        out.push(g[0] + ":" + (f && f.properties ? f.properties[App.FEATURE_ID_PROP[g[0]]] : "?") + "=" +
          ((f && f.properties && f.properties.hidden) ? 1 : 0));
      });
    });
    return out.join(",");
  }

  function currentRunFilter() {
    var filter = _runSnap && _runSnap.filterRefs;
    if (!filter) return null;
    var out = { routeIndices: [], lineIndices: [], pointIndices: [], polygonIndices: [] };
    var map = { route: "routeIndices", line: "lineIndices", point: "pointIndices", polygon: "polygonIndices" };
    filter.forEach(function (r) {
      var idx = App.resolveFeatureRef(r);
      if (idx >= 0) out[map[r.type]].push(idx);
    });
    return out;
  }

  // True when the last run no longer matches the map: features changed, the
  // hidden state of a feature in the run's selection changed, or the toggle changed.
  function runIsOutdated() {
    if (!_runSnap) return true;
    if (_runSnap.includeHidden !== !!_state.includeHidden) return true;
    if (_runSnap.geom !== featureGeomSig()) return true;
    if (_runSnap.gtfs) {
      var g = hasGtfsFeed() ? gtfsSig() : null;
      if (!g || g.feed !== _runSnap.gtfs.feed || g.ids !== _runSnap.gtfs.ids) return true;
    }
    var f = currentRunFilter();
    return !!f && _runSnap.hidden !== selectedHiddenSig(f);
  }

  // The checked rows as stable { type, id } refs — what _state.featureFilter stores
  // and the session persists. (getFeatureFilter() above returns run-time array
  // indices and is only for the run in progress.)
  function getCheckedRefs() {
    var out = [];
    var boxes = document.querySelectorAll("#basFeatureChecklist input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      if (!boxes[i].checked) continue;
      var id = parseInt(boxes[i].getAttribute("data-feature-id"), 10);
      if (Number.isFinite(id)) out.push({ type: boxes[i].getAttribute("data-type"), id: id });
    }
    return out;
  }

  function filterHas(filter, type, id) {
    if (!filter) return true;
    return Array.isArray(filter) && filter.some(function (r) { return r.type === type && r.id === id; });
  }

  function applyFeatureFilterToCheckboxes(filter) {
    var boxes = document.querySelectorAll("#basFeatureChecklist input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].getAttribute("data-type") === "gtfs") continue;   // not a drawn feature; _state.gtfsStops owns it
      boxes[i].checked = filterHas(filter, boxes[i].getAttribute("data-type"),
        parseInt(boxes[i].getAttribute("data-feature-id"), 10));
    }
  }

  function buildFeatureChecklist() {
    var el = document.getElementById("basFeatureChecklist");
    if (!el) return;
    var previous = {};
    var existing = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < existing.length; i++) {
      previous[existing[i].getAttribute("data-type") + ":" + existing[i].getAttribute("data-feature-id")] = existing[i].checked;
    }
    el.innerHTML = "";
    var hasFeatures = false;

    function addRow(type, idx, feature, fallback, badge) {
      hasFeatures = true;
      var ref = App.featureRef(type, idx);
      var key = ref ? App.featureRefKey(ref) : type + ":?";
      var row = document.createElement("div");
      row.className = "rf-feature-check-row";
      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-type", type);
      cb.setAttribute("data-idx", String(idx));
      if (ref) cb.setAttribute("data-feature-id", String(ref.id));
      cb.checked = Object.prototype.hasOwnProperty.call(previous, key)
        ? previous[key] : filterHas(_state.featureFilter, type, ref ? ref.id : null);
      var label = document.createElement("label");
      label.style.cssText = "flex:1;cursor:pointer;";
      label.textContent = (feature.properties && feature.properties.name) || fallback;
      var badgeEl = document.createElement("span");
      badgeEl.className = "rf-feature-type-badge";
      badgeEl.textContent = badge;
      label.addEventListener("click", function (event) {
        event.preventDefault();
        if (cb.disabled) return;
        cb.checked = !cb.checked;
        _state.featureFilter = getCheckedRefs();
        if (App.cache) App.cache.save();
        renderInputs();
      });
      cb.addEventListener("change", function () {
        _state.featureFilter = getCheckedRefs();
        if (App.cache) App.cache.save();
        renderInputs();
      });
      row.appendChild(cb);
      row.appendChild(label);
      row.appendChild(badgeEl);
      el.appendChild(row);
      App.decorateHiddenRow(row, cb, feature, _state.includeHidden);
    }

    (App.routes || []).forEach(function (feature, idx) { addRow("route", idx, feature, "Route " + (idx + 1), "R"); });
    (App.lines || []).forEach(function (feature, idx) { addRow("line", idx, feature, "Line " + (idx + 1), "L"); });
    (App.points || []).forEach(function (feature, idx) { addRow("point", idx, feature, "Point " + (idx + 1), "S"); });
    (App.polygons || []).forEach(function (feature, idx) { addRow("polygon", idx, feature, "Polygon " + (idx + 1), "P"); });
    if (hasGtfsFeed()) {
      var gtfsPts = gtfsStopPoints();
      var n = gtfsPts.length;
      var gLabel = document.createElement("div");
      gLabel.className = "bas-feature-group-label";
      gLabel.textContent = "GTFS";
      el.appendChild(gLabel);
      var gRow = document.createElement("div");
      gRow.className = "rf-feature-check-row";
      gRow.title = "Buffered as plain circles at the Buffer distance below. Use Display Buffers does not apply to GTFS stops.";
      var gCb = document.createElement("input");
      gCb.type = "checkbox";
      gCb.setAttribute("data-type", "gtfs");
      gCb.disabled = n === 0;
      gCb.checked = n > 0 && _state.gtfsStops;
      var gText = document.createElement("label");
      gText.style.cssText = "flex:1;cursor:pointer;";
      gText.textContent = n > 0 ? "GTFS stop selection (" + n + " stop" + (n === 1 ? "" : "s") + ")"
        : "GTFS stop selection (no stops selected)";
      gText.addEventListener("click", function (event) {
        event.preventDefault();
        if (gCb.disabled) return;
        gCb.checked = !gCb.checked;
        onGtfsRowChange();
      });
      gCb.addEventListener("change", onGtfsRowChange);
      gRow.appendChild(gCb);
      gRow.appendChild(gText);
      el.appendChild(gRow);
    } else if (!hasFeatures) {
      el.innerHTML = '<div class="rf-empty-note">No features drawn.</div>';
    }
  }

  function onGtfsRowChange() {
    syncGtfsState();
    if (App.cache) App.cache.save();
    renderInputs();
  }

  function syncBufferControl() {
    var input = document.getElementById("basBufferMiles");
    var toggle = document.getElementById("basUseDisplayBuffers");
    if (input) {
      input.value = String(_state.bufferMiles);
      input.disabled = _state.useDisplayBuffers;
    }
    if (toggle) toggle.checked = _state.useDisplayBuffers;
  }

  function gtfsNote(n) {
    return "Includes " + n + " GTFS stop" + (n === 1 ? "" : "s") + " (stop selection).";
  }

  // ---- Summary runner ----

  async function runSummary() {
    _lastGeoData = null;

    var selectedVars = expandGroups(App.getSelectedVars());
    if (selectedVars.length === 0) {
      App.setStatus("No variables selected");
      App.renderModuleState({ statusEl: "basStatus", emptyEl: "basEmptyState", empty: true, hint: emptyHint() });
      return;
    }

    var displayVars = selectedVars.slice();

    // Always fetch mandatory denominator variables for percent calculations,
    // but do NOT create table rows for them unless the user explicitly selected them.
    var _seen = {};
    for (var mi = 0; mi < selectedVars.length; mi++) _seen[selectedVars[mi]] = true;
    for (var mdi = 0; mdi < MANDATORY_VARS.length; mdi++) {
      if (!_seen[MANDATORY_VARS[mdi]]) { _seen[MANDATORY_VARS[mdi]] = true; selectedVars.push(MANDATORY_VARS[mdi]); }
    }

    var year = document.getElementById("basYearSelect").value;
    var geoLevel = document.getElementById("basGeoLevel").value;
    var apportionMethod = readApportionMethod();
    var apportionByArea = apportionMethod !== "whole";
    var featureFilter = getFeatureFilter();
    var checkedDisabled = document.querySelectorAll("#basFeatureChecklist input[type=checkbox]:checked:disabled").length;
    var selectedCount = featureFilter.routeIndices.length + featureFilter.lineIndices.length +
      featureFilter.pointIndices.length + featureFilter.polygonIndices.length;
    // The GTFS row counts as a selection only when it will contribute a geometry.
    var gtfsPoints = gtfsRowChecked() ? gtfsStopPoints() : [];
    if (!selectedCount && !gtfsPoints.length && checkedDisabled > 0) {
      // Everything the user ticked is hidden on the map (toggle off).
      var hiddenErr = App.hiddenSelectionMessage(0).error;
      App.setStatus(hiddenErr);
      setStatus(hiddenErr, "error");
      return;
    }
    if (!selectedCount && !gtfsPoints.length) {
      App.setStatus("No features selected");
      App.renderModuleState({ statusEl: "basStatus", emptyEl: "basEmptyState", empty: true,
        hint: { need: "Select at least one feature to analyze.", action: "Choose a point, line, route, or polygon above." } });
      return;
    }
    _state.bufferMiles = App.readAnalysisBufferMiles("basBufferMiles", App.ANALYSIS_BUFFER_DEFAULT_MILES);
    _state.useDisplayBuffers = !!(document.getElementById("basUseDisplayBuffers") || {}).checked;
    _state.featureFilter = getCheckedRefs();
    var hiddenOpts = { includeHidden: !!_state.includeHidden };
    var bufferSet = _state.useDisplayBuffers
      ? App.buildDisplayBufferSet(featureFilter, hiddenOpts)
      : App.buildAnalysisBufferSet(featureFilter, _state.bufferMiles, hiddenOpts);
    var hiddenCount = bufferSet.hiddenCount || { included: 0, skipped: 0 };
    // Pairwise and yielding: a whole system's stops would freeze the page under a one-at-a-time fold.
    var gtfsSigAtRun = gtfsPoints.length ? gtfsSig() : null;   // read before the await: the feed may change while it merges
    var gtfsUnion = gtfsPoints.length ? await App.unionManyPolygons(App.buildStopCircles(gtfsPoints, _state.bufferMiles)) : null;
    _runSnap = {
      gtfs: gtfsUnion ? gtfsSigAtRun : null,
      geom: featureGeomSig(), hidden: selectedHiddenSig(featureFilter),
      includeHidden: !!_state.includeHidden, filterRefs: getCheckedRefs().filter(function (r) {
        // only refs that were actually in the run filter (enabled boxes)
        var cbs = document.querySelectorAll("#basFeatureChecklist input[type=checkbox]");
        for (var q = 0; q < cbs.length; q++) {
          if (cbs[q].getAttribute("data-type") === r.type && parseInt(cbs[q].getAttribute("data-feature-id"), 10) === r.id) return !cbs[q].disabled;
        }
        return false;
      })
    };
    var unionFeat = gtfsUnion ? App.foldAnalysisUnion([bufferSet.union, gtfsUnion].filter(Boolean)) : bufferSet.union;
    var gtfsStopCount = gtfsUnion ? gtfsPoints.length : 0;

    _state.year = year;
    _state.geoLevel = geoLevel;
    _state.apportionMethod = apportionMethod;
    if (typeof App.cache !== "undefined") App.cache.save();

    // Separate ACS vs LODES selections
    var acsVars = [];
    var lodesVars = [];
    for (var i = 0; i < selectedVars.length; i++) {
      var meta = App.getMeta(selectedVars[i]);
      if (meta.source === "LODES") {
        lodesVars.push(selectedVars[i]);
      } else {
        acsVars.push(selectedVars[i]);
      }
    }

    var tbody = document.getElementById("basResultsTbody");
    tbody.innerHTML = "";
    var tableEl = document.getElementById("basResultsTable");
    tableEl.style.display = "";
    App.renderModuleState({ statusEl: "basStatus", emptyEl: "basEmptyState" });   // hide onboarding hint + any prior pill
    var progressEl = document.getElementById("basResultsProgress");
    var notesEl = document.getElementById("basResultsNotes");
    notesEl.textContent = "";

    var codeToRows = {};
    var resultsMap = {};
    for (var j = 0; j < displayVars.length; j++) {
      var code = displayVars[j];
      var m = App.getMeta(code);
      var tr = document.createElement("tr");
      tr.className = "result-pending";
      tr.innerHTML =
        "<td>" + (m.category || "\u2014") + "</td>" +
        "<td>" + (m.label || code) + "</td>" +
        "<td>Computing\u2026</td>" +
        "<td>\u2014</td>" +
        "<td>" + aggDescription(m, apportionMethod) + "</td>";
      tbody.appendChild(tr);
      if (!codeToRows[code]) codeToRows[code] = [];
      codeToRows[code].push(tr);
    }

    // Check for the selected analysis union.
    if (!unionFeat) {
      var errMsg = (App.points.length === 0 && App.lines.length === 0 &&
                    App.routes.length === 0 && App.polygons.length === 0)
        ? "No features placed"
        : (hiddenCount.skipped > 0
            ? App.hiddenSelectionMessage(hiddenCount).error
            : "No buffers set");
      for (var k = 0; k < displayVars.length; k++) {
        var errRows = codeToRows[displayVars[k]] || [];
        for (var ei = 0; ei < errRows.length; ei++) {
          errRows[ei].className = "result-error";
          errRows[ei].children[2].textContent = errMsg;
        }
      }
      progressEl.textContent = "";
      App.setStatus("No buffers");
      setStatus(errMsg, "error");
      return;
    }

    // Retain per-geography detail for this run (choropleth map).
    // Populated below as the existing fetch/aggregate loop runs — no
    // additional fetches happen anywhere in this function because of it.
    _lastGeoData = {
      geoLevel: geoLevel, year: year, apportionByArea: apportionByArea,
      apportionMethod: apportionMethod, methodUsed: apportionMethod, apportionNote: null,
      geos: null, clippedGeos: null, fractions: null,
      tractGeos: null, tractFractions: null,
      displayVars: displayVars.slice(),
      perGeo: {}, perGeoParts: {}, denomVars: {}, gtfsStopCount: gtfsStopCount
    };

    // Deduplicate ACS vars so each unique code is only fetched once
    var acsVarsUniq = [];
    var seenAcs = {};
    for (var si = 0; si < acsVars.length; si++) {
      if (!seenAcs[acsVars[si]]) { seenAcs[acsVars[si]] = true; acsVarsUniq.push(acsVars[si]); }
    }
    var lodesVarsUniq = [];
    var seenLodes = {};
    for (var sl = 0; sl < lodesVars.length; sl++) {
      if (!seenLodes[lodesVars[sl]]) { seenLodes[lodesVars[sl]] = true; lodesVarsUniq.push(lodesVars[sl]); }
    }

    var completed = 0;
    var total = acsVarsUniq.length + lodesVarsUniq.length;

    function updateProgress() {
      completed++;
      if (completed < total) {
        progressEl.textContent = "Computing: " + completed + " / " + total + " variables done\u2026";
      } else {
        progressEl.textContent = "All " + total + " variables computed.";
      }
    }

    function updateRows(code, result, varMeta, useTractFallback) {
      resultsMap[code] = result.value;
      var rows = codeToRows[code] || [];
      for (var ri = 0; ri < rows.length; ri++) {
        rows[ri].className = "";
        rows[ri].children[2].textContent = App.formatValue(result.value, varMeta);
        if (useTractFallback) {
          rows[ri].children[4].textContent += " \u2014 Tract-level data (not available at block group)";
        }
      }
    }

    function markRowsError(code, msg) {
      var rows = codeToRows[code] || [];
      for (var ri = 0; ri < rows.length; ri++) {
        rows[ri].className = "result-error";
        rows[ri].children[2].textContent = msg;
      }
    }

    // Shared TIGERweb geometry fetch for all ACS variables
    var geos = null;
    var tractGeosForFallback = null;
    var clippedGeos = null;
    var fractions = null;
    var tractFractions = null;
    var apportionMethodUsed = apportionMethod;
    var apportionNoteText = null;
    if (acsVarsUniq.length > 0) {
      App.setStatus("Querying TIGERweb\u2026");
      progressEl.textContent = "Fetching census geometries\u2026";
      geos = await App.fetchTigerwebGeos(geoLevel, unionFeat);
      _lastGeoData.geos = geos;

      // Overlap fractions computed once per run (not per variable); also used by the
      // choropleth hover popup's apportioned-share display.
      var apRes = await App.computeApportionFractions(unionFeat, geos, apportionMethod, { onProgress: App.setStatus });
      fractions = apRes.fractions;
      _lastGeoData.fractions = fractions;
      apportionMethodUsed = apRes.methodUsed;
      apportionNoteText = apRes.note;
      _lastGeoData.methodUsed = apRes.methodUsed;
      _lastGeoData.apportionNote = apRes.note;

      // When apportioning by area, clip each geo to the union so the map
      // display matches the math (same pattern as computeAreaFractions in tpi-scoring.js).
      if (apportionByArea) {
        var clippedForDisplay = [];
        geos.forEach(function (f) {
          try {
            var inter = turf.intersect(f, unionFeat);
            if (inter) clippedForDisplay.push({
              type: "Feature",
              properties: f.properties,
              geometry: inter.geometry
            });
          } catch (_) {}
        });
        clippedGeos = clippedForDisplay.length ? clippedForDisplay : geos;
        _lastGeoData.clippedGeos = clippedGeos;
        App.renderCensusOverlay(clippedGeos);
      } else {
        App.renderCensusOverlay(geos);
      }

      if (geos.length === 0) {
        for (var gi = 0; gi < acsVarsUniq.length; gi++) {
          markRowsError(acsVarsUniq[gi], "No intersecting geographies");
          updateProgress();
        }
      } else {
        var geoids = geos.map(function (f) { return f.properties.GEOID; }).filter(Boolean);

        // Fetch + aggregate each unique ACS variable
        for (var ai = 0; ai < acsVarsUniq.length; ai++) {
          var varCode = acsVarsUniq[ai];
          var varMeta = App.getMeta(varCode);
          var useTractFallback = (geoLevel === "bg" && varMeta.tractOnly);

          try {
            App.setStatus("Fetching ACS: " + (varMeta.label || varCode) + "\u2026");
            progressEl.textContent = "Computing " + (varMeta.label || varCode) +
              " (" + (completed + 1) + "/" + total + ")\u2026";

            var fetchGeoLevel, fetchGeos, fetchGeoids;
            if (useTractFallback) {
              if (!tractGeosForFallback) {
                progressEl.textContent = "Fetching tract geometries for tract-level variables\u2026";
                tractGeosForFallback = await App.fetchTigerwebGeos("tract", unionFeat);
                var tractAp = await App.computeApportionFractions(unionFeat, tractGeosForFallback, apportionMethod, { onProgress: App.setStatus });
                tractFractions = tractAp.fractions;
                if (tractAp.note && !apportionNoteText) { apportionNoteText = tractAp.note; _lastGeoData.apportionNote = tractAp.note; }
                _lastGeoData.tractGeos = tractGeosForFallback;
                _lastGeoData.tractFractions = tractFractions;
              }
              fetchGeoLevel = "tract";
              fetchGeos = tractGeosForFallback;
              fetchGeoids = tractGeosForFallback.map(function (f) { return f.properties.GEOID; }).filter(Boolean);
            } else {
              fetchGeoLevel = geoLevel;
              fetchGeos = geos;
              fetchGeoids = geoids;
            }

            var fracsToUse = useTractFallback ? tractFractions : fractions;
            var geoDataLevel = useTractFallback ? "tract" : "geo";

            var result;
            if (varMeta.agg === "ratio") {
              var numMap = await App.fetchACSValues(fetchGeoLevel, year, varMeta.numerator, fetchGeoids);
              var denMap = await App.fetchACSValues(fetchGeoLevel, year, varMeta.denominator, fetchGeoids);
              var numAgg = App.aggregateWithinUnion(unionFeat, fetchGeos, numMap, "sum", { apportionByArea: apportionByArea, fractions: fracsToUse });
              var denAgg = App.aggregateWithinUnion(unionFeat, fetchGeos, denMap, "sum", { apportionByArea: apportionByArea, fractions: fracsToUse });
              var ratioVal = (denAgg.value > 0) ? (numAgg.value / denAgg.value) : NaN;
              result = { value: ratioVal, used: numAgg.used };

              // Per-geo derived ratio (num/den where den > 0), plus the raw
              // parts, for the choropleth hover popup.
              var ratioMap = new Map();
              numMap.forEach(function (nv, geoid) {
                var dv = denMap.get(geoid);
                if (dv != null && dv > 0) ratioMap.set(geoid, nv / dv);
              });
              _lastGeoData.perGeo[varCode] = { level: geoDataLevel, values: ratioMap };
              _lastGeoData.perGeoParts[varCode] = { num: numMap, den: denMap };
            } else {
              var valueMap;
              if (varMeta.codes && varMeta.codes.length > 0) {
                valueMap = await App.fetchACSMultiValues(fetchGeoLevel, year, varMeta.codes, fetchGeoids);
              } else {
                valueMap = await App.fetchACSValues(fetchGeoLevel, year, varCode, fetchGeoids);
              }
              result = App.aggregateWithinUnion(unionFeat, fetchGeos, valueMap, varMeta.agg, { apportionByArea: apportionByArea, fractions: fracsToUse });
              _lastGeoData.perGeo[varCode] = { level: geoDataLevel, values: valueMap };
            }
            updateRows(varCode, result, varMeta, useTractFallback);
          } catch (e) {
            markRowsError(varCode, "Error: " + (e.message || e));
          }
          updateProgress();
        }
      }
    }

    // LODES variables
    for (var li = 0; li < lodesVarsUniq.length; li++) {
      var lCode = lodesVarsUniq[li];

      if (!App.lodesData) {
        markRowsError(lCode, "LODES file not loaded");
        updateProgress();
        continue;
      }

      try {
        App.setStatus("Computing LODES employment\u2026");
        progressEl.textContent = "Computing LODES employment (" + (completed + 1) + "/" + total + ")\u2026";

        var blocksInside = await App.fetchBlocksInternalPointsInUnion(unionFeat);
        var lodesSum = 0;
        for (var geoid of blocksInside) {
          var v = App.lodesData.get(geoid);
          if (v != null) { lodesSum += v; }
        }

        var lRows = codeToRows[lCode] || [];
        for (var lri = 0; lri < lRows.length; lri++) {
          lRows[lri].className = "";
          lRows[lri].children[2].textContent = lodesSum.toLocaleString(undefined, { maximumFractionDigits: 0 });
        }

        // Per-geography rollup for the choropleth map + CSV export.
        // Reuses TPI's block-GEOID-prefix aggregator rather than new math; the
        // union-level number above (whole-block internal-points test) and this
        // per-geo rollup (block-prefix rollup) can differ slightly at buffer
        // edges — disclosed in the results-notes footer below. `geoids` was
        // already fetched above (mandatory ACS vars guarantee acsVarsUniq is
        // always non-empty, so this is never re-fetched here).
        if (window.TPI && typeof TPI.aggregateLodesToGeo === "function" && geoids && geoids.length) {
          try {
            var lodesPerGeo = TPI.aggregateLodesToGeo(App.lodesData, geoids, geoLevel);
            _lastGeoData.perGeo[lCode] = { level: "geo", values: lodesPerGeo, source: "LODES" };
          } catch (lodesGeoErr) {
            console.warn("LODES per-geography rollup failed:", lodesGeoErr);
          }
        } else if (!window.TPI) {
          console.warn("window.TPI not available; skipping LODES per-geography rollup for the choropleth/export.");
        }
      } catch (e) {
        markRowsError(lCode, "Error: " + (e.message || e));
      }
      updateProgress();
    }

    // ---- Percent column pass ----
    var allPctCodes = Object.keys(codeToRows);
    for (var pi = 0; pi < allPctCodes.length; pi++) {
      var pCode = allPctCodes[pi];
      var pDenom = App.getDenominator(pCode);
      if (pDenom) _lastGeoData.denomVars[pCode] = pDenom;
      var pRows = codeToRows[pCode] || [];
      var pct = null;
      if (pDenom && Number.isFinite(resultsMap[pCode])) {
        var den;
        if (pDenom.type === "var") {
          den = resultsMap[pDenom.code];
        } else {
          den = 0;
          for (var dgi = 0; dgi < pDenom.codes.length; dgi++) {
            var gv = resultsMap[pDenom.codes[dgi]];
            if (!Number.isFinite(gv)) { den = null; break; }
            den += gv;
          }
        }
        if (Number.isFinite(den) && den > 0) pct = (resultsMap[pCode] / den) * 100;
      }
      for (var pri = 0; pri < pRows.length; pri++) {
        pRows[pri].children[3].textContent = pct !== null ? pct.toFixed(1) + "%" : "\u2014";
      }
    }

    // Build notes footer
    var geoLabel = (geoLevel === "tract") ? "tracts" : "block groups";
    var notesParts = [];
    if (geos && geos.length > 0) {
      notesParts.push("ACS " + year + " 5-year; " + geos.length + " intersecting " + geoLabel + ".");
    }
    if (tractGeosForFallback && tractGeosForFallback.length > 0) {
      notesParts.push(tractGeosForFallback.length + " tract(s) used for variables not available at block group level.");
    }
    if (lodesVarsUniq.length > 0 && App.lodesData) {
      notesParts.push("LODES file: " + App.lodesFileName + ".");
      var lodesHasPerGeo = lodesVarsUniq.some(function (c) {
        var e = _lastGeoData.perGeo[c];
        return e && e.source === "LODES";
      });
      if (lodesHasPerGeo) {
        notesParts.push("LODES per-geography map/export values use a whole-block GEOID rollup, which can differ " +
          "slightly from the union-level total above (whole-block internal-points test) at buffer edges.");
      }
    }
    var hiddenNote = App.hiddenSelectionMessage(hiddenCount).notes;
    if (hiddenNote) notesParts.push(hiddenNote);
    if (gtfsStopCount > 0) notesParts.push(gtfsNote(gtfsStopCount));
    var apportionNote = apportionMethodUsed === "whole"
      ? "counts include all intersecting geographies in full (no apportionment)"
      : "residents of partly covered geographies are counted by " + Apportion.methodLabel(apportionMethodUsed);
    var bufferNote = _state.useDisplayBuffers
      ? "the selected displayed buffers"
      : "a " + _state.bufferMiles + " mi analysis buffer around the selected features";
    var methodNote = 'Summaries are computed within the <b>dissolved union</b> of ' + bufferNote + '. Polygons are included without a buffer. For ACS, ' + apportionNote + '. Medians are shown as an estimate: an average weighted by ' + (apportionMethodUsed === "blockPop" ? "each geography's share of residents inside" : apportionMethodUsed === "whole" ? "whole geographies" : "area inside") + '.';
    notesEl.innerHTML = (notesParts.length ? notesParts.join(" ") + "<br>" : "") + methodNote +
      (apportionNoteText
        ? '<div class="rf-status rf-status-stale u-mt-2"><span class="rf-status-text">' + escapeHtml(apportionNoteText) + '</span></div>'
        : "");

    _hasResults = true;
    renderInputs(true);
    if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");

    populateBasMapVarDropdown();

    App.setStatus("Done");
    if (typeof App.notifyProject === "function") await App.notifyProject();
    // This run's own results didn't change — re-assert good state after the
    // broadcast (notifyProject's update() pass would otherwise mark us stale
    // again; same fix as walkshed.js's useAsStudyAreas()).
    _stale = false;
    setStatus("Done", "done");
  }

  // ---- Choropleth ----

  // Per-geography percent, mirroring the aggregate percent-column pass
  // (above) but evaluated at a single GEOID using the retained perGeo maps.
  // Returns null whenever the denominator doesn't resolve at this GEOID —
  // including the case where a tract-only variable's own per-geo map (tract
  // GEOIDs) is checked against a non-tract-only denominator's map (bg
  // GEOIDs): the key lookup simply misses, which is the correct "doesn't
  // resolve per-geo" outcome rather than a special case to detect.
  function perGeoPctValue(varCode, geoid) {
    var pDenom = _lastGeoData.denomVars[varCode];
    if (!pDenom) return null;
    var numEntry = _lastGeoData.perGeo[varCode];
    if (!numEntry) return null;
    var numVal = numEntry.values.get(geoid);
    if (typeof numVal !== "number" || !Number.isFinite(numVal)) return null;

    var denVal;
    if (pDenom.type === "var") {
      var denEntry = _lastGeoData.perGeo[pDenom.code];
      if (!denEntry) return null;
      denVal = denEntry.values.get(geoid);
    } else {
      denVal = 0;
      for (var i = 0; i < pDenom.codes.length; i++) {
        var ge = _lastGeoData.perGeo[pDenom.codes[i]];
        if (!ge) return null;
        var gv = ge.values.get(geoid);
        if (typeof gv !== "number" || !Number.isFinite(gv)) return null;
        denVal += gv;
      }
    }
    if (typeof denVal !== "number" || !Number.isFinite(denVal) || denVal <= 0) return null;
    return (numVal / denVal) * 100;
  }

  // Hover popup for the "bas" choropleth. `props.payload` is a JSON string built in
  // renderBasChoropleth() (stringify-a-nested-object pattern, as in transit-propensity.js) so
  // the formatting lives in one place rather than being re-derived on every mousemove.
  function basHoverHTML(props) {
    if (!props || !props.payload) return null;
    var payload;
    try { payload = JSON.parse(props.payload); } catch (_) { return null; }
    if (!payload) return null;

    var html = '<div style="font-size:12px;line-height:1.4;">';
    html += "<b>GEOID:</b> " + escapeHtml(props.GEOID || "—") + "<br>";
    html += "<b>" + escapeHtml(payload.varLabel) + ":</b> " + escapeHtml(payload.valueFmt);
    var extras = [];
    if (payload.pctFmt) extras.push(escapeHtml(payload.pctFmt));
    if (payload.densityFmt) extras.push("density: " + escapeHtml(payload.densityFmt));
    if (payload.apportionedFmt) extras.push("apportioned share: " + escapeHtml(payload.apportionedFmt));
    if (extras.length) html += " · " + extras.join(" · ");
    html += "<br>";

    if (payload.lodesNote) {
      html += '<span style="color:#666;font-size:11px;">' + escapeHtml(payload.lodesNote) + "</span><br>";
    }

    if (payload.others && payload.others.length) {
      html += '<span style="color:#666;font-size:11px;">';
      for (var i = 0; i < payload.others.length; i++) {
        html += escapeHtml(payload.others[i].label) + ": " + escapeHtml(payload.others[i].valueFmt) + "<br>";
      }
      if (payload.moreCount) html += "… " + payload.moreCount + " more<br>";
      html += "</span>";
    }
    html += "</div>";
    return html;
  }

  // ---- Shade-by normalization ----

  var SQ_MILE_IN_SQ_M = 2589988.110336;

  // Whole-geography area in square miles, cached per "<level>:<GEOID>" key on
  // _lastGeoData.areas (built lazily, once per level, the first time density
  // shading is requested for that level).
  function ensureAreaCache(level) {
    if (!_lastGeoData.areas) _lastGeoData.areas = {};
    var geomSet = (level === "tract") ? _lastGeoData.tractGeos : _lastGeoData.geos;
    if (!geomSet) return;
    for (var i = 0; i < geomSet.length; i++) {
      var f = geomSet[i];
      var geoid = f.properties && f.properties.GEOID;
      if (!geoid) continue;
      var key = level + ":" + geoid;
      if (_lastGeoData.areas[key] != null) continue;
      try { _lastGeoData.areas[key] = turf.area(f) / SQ_MILE_IN_SQ_M; }
      catch (_) { _lastGeoData.areas[key] = null; }
    }
  }

  function getGeoAreaMi2(level, geoid) {
    ensureAreaCache(level);
    var v = _lastGeoData.areas[level + ":" + geoid];
    return (typeof v === "number" && Number.isFinite(v) && v > 0) ? v : null;
  }

  // Whether the "Percent of denominator" shade-by option can be computed for
  // `varCode` with the data this run retained. Ratio/avg variables are
  // already rates (getDenominator returns null for agg:"ratio"; avg-agg vars
  // carry no `denominator` in VAR_META, so this also returns false for them).
  // A $group denominator additionally needs every member's per-geo map to
  // have been fetched this run (true only when that group's checkbox — which
  // expands to all members — was checked).
  function percentShadeAvailable(varCode) {
    if (!_lastGeoData) return false;
    var meta = App.getMeta(varCode);
    if (meta.agg === "avg") return false;
    var denom = App.getDenominator(varCode);
    if (!denom) return false;
    if (denom.type === "group") {
      for (var i = 0; i < denom.codes.length; i++) {
        if (!_lastGeoData.perGeo[denom.codes[i]]) return false;
      }
      return true;
    }
    return !!_lastGeoData.perGeo[denom.code];
  }

  // Rebuilds #basMapNorm's option availability for the currently selected
  // #basMapVar and falls back to "count" when the active selection becomes
  // unavailable (e.g. switching to a variable with no denominator while
  // "Percent" was selected).
  function updateMapNormSelect() {
    var sel = document.getElementById("basMapNorm");
    if (!sel) return;
    var pctOpt = sel.querySelector('option[value="percent"]');
    var pctOk = _mapVar ? percentShadeAvailable(_mapVar) : false;
    if (pctOpt) {
      pctOpt.disabled = !pctOk;
      pctOpt.title = pctOk ? "" : "No denominator was fetched this run for this variable.";
    }
    if (_mapNorm === "percent" && !pctOk) _mapNorm = "count";
    sel.value = _mapNorm;
  }

  // Legend row labels for the "bas" choropleth. Classed methods (quantile /
  // equal interval) use the shared range-label formatter as before.
  // Continuous mode has no breaks to label (App.choropleth.render() returns
  // breaks: [] for it) — instead this labels each of the gradient's own
  // evenly-spaced color stops with its point value, so the legend rows line
  // up exactly with the colors actually used in the interpolate expression.
  function basLegendLabels(renderResult, fmt) {
    if (_mapClasses !== "continuous") {
      return App.choropleth.formatBreakLabels(renderResult.breaks, renderResult.min, renderResult.max, fmt);
    }
    if (renderResult.min == null) return [];
    if (renderResult.min === renderResult.max) return [fmt(renderResult.min)];
    var stops = renderResult.colors.length;
    var labels = [];
    for (var i = 0; i < stops; i++) {
      labels.push(fmt(renderResult.min + (renderResult.max - renderResult.min) * (i / (stops - 1))));
    }
    return labels;
  }

  // varCode === "" removes the choropleth and falls back to the plain gray
  // "geographies analyzed" overlay. Otherwise builds one feature per
  // geography (whole-geography values from _lastGeoData.perGeo — clipped
  // geometry, uncut values, the settled design decision), shaded by the
  // current #basMapNorm choice, and renders through the shared
  // App.choropleth engine.
  function renderBasChoropleth(varCode) {
    _mapVar = varCode || "";
    var sel = document.getElementById("basMapVar");
    if (sel && sel.value !== _mapVar) sel.value = _mapVar;
    updateMapNormSelect();
    var rampEl = document.getElementById("basMapRamp");
    if (rampEl && rampEl.value !== _mapRamp) rampEl.value = _mapRamp;
    var classesEl = document.getElementById("basMapClasses");
    if (classesEl && classesEl.value !== _mapClasses) classesEl.value = _mapClasses;

    if (!_mapVar) {
      App.choropleth.remove("bas");
      if (App.popup && App.popup.hideFloatingWidget) App.popup.hideFloatingWidget("bas-legend");
      if (_lastGeoData) {
        var overlayGeos = _lastGeoData.apportionByArea
          ? (_lastGeoData.clippedGeos || _lastGeoData.geos)
          : _lastGeoData.geos;
        if (overlayGeos) App.renderCensusOverlay(overlayGeos);
      }
      return;
    }

    if (!_lastGeoData) return;
    var entry = _lastGeoData.perGeo[_mapVar];
    if (!entry) return;
    var meta = App.getMeta(_mapVar);
    var norm = _mapNorm;
    var isLodes = entry.source === "LODES";

    var geomSet = (entry.level === "tract")
      ? _lastGeoData.tractGeos
      : (_lastGeoData.apportionByArea ? (_lastGeoData.clippedGeos || _lastGeoData.geos) : _lastGeoData.geos);
    var fracSet = (entry.level === "tract") ? _lastGeoData.tractFractions : _lastGeoData.fractions;
    if (!geomSet) return;

    var denomLabelText = "";
    if (norm === "percent") {
      var pDenomForTitle = App.getDenominator(_mapVar);
      if (pDenomForTitle) {
        denomLabelText = (pDenomForTitle.type === "var")
          ? (App.getMeta(pDenomForTitle.code).label || pDenomForTitle.code)
          : ((App.GROUP_INFO[meta.group] && App.GROUP_INFO[meta.group].label) || "group total");
      }
    }

    var features = [];
    for (var gi = 0; gi < geomSet.length; gi++) {
      var geo = geomSet[gi];
      var geoid = geo.properties && geo.properties.GEOID;
      if (!geoid) continue;
      var raw = entry.values.get(geoid);
      var value = (typeof raw === "number" && Number.isFinite(raw)) ? raw : null;
      var pctVal = perGeoPctValue(_mapVar, geoid);

      var shadeValue = value;
      var densityVal = null;
      if (norm === "percent") {
        shadeValue = pctVal;
      } else if (norm === "density") {
        var areaMi2 = getGeoAreaMi2(entry.level, geoid);
        densityVal = (value !== null && areaMi2) ? (value / areaMi2) : null;
        shadeValue = densityVal;
      }

      var payload = { varLabel: meta.label || _mapVar, valueFmt: App.formatValue(value, meta) };

      var frac = fracSet ? fracSet.get(geoid) : null;
      if (typeof frac === "number" && Number.isFinite(frac)) {
        if (_lastGeoData.apportionByArea && value !== null) {
          payload.apportionedFmt = App.formatValue(value * frac, meta);
        }
      }

      if (pctVal !== null) payload.pctFmt = pctVal.toFixed(1) + "%";
      if (densityVal !== null) payload.densityFmt = densityVal.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " / mi²";
      if (isLodes) payload.lodesNote = "Whole-block rollup; area apportionment not applied.";

      var others = [];
      for (var di = 0; di < _lastGeoData.displayVars.length; di++) {
        var oCode = _lastGeoData.displayVars[di];
        if (oCode === _mapVar) continue;
        var oEntry = _lastGeoData.perGeo[oCode];
        if (!oEntry) continue;
        var oRaw = oEntry.values.get(geoid);
        if (typeof oRaw !== "number" || !Number.isFinite(oRaw)) continue;
        var oMeta = App.getMeta(oCode);
        others.push({ label: oMeta.label || oCode, valueFmt: App.formatValue(oRaw, oMeta) });
      }
      if (others.length > 10) {
        payload.moreCount = others.length - 10;
        others = others.slice(0, 10);
      }
      payload.others = others;

      features.push({
        type: "Feature",
        properties: { GEOID: geoid, value: shadeValue, payload: JSON.stringify(payload) },
        geometry: geo.geometry
      });
    }

    var renderResult = App.choropleth.render({
      id: "bas", method: _mapClasses, classes: 5, ramp: _mapRamp,
      valueProp: "value", features: features, hoverHTML: basHoverHTML, beforeLayer: "buffers-fill"
    });
    if (!renderResult) return;

    // The gray overlay would otherwise sit under the choropleth.
    if (typeof App.clearCensusOverlay === "function") App.clearCensusOverlay();

    var hideCb = document.getElementById("basHideChoropleth");
    if (hideCb) hideCb.checked = false;
    App.choropleth.setVisible("bas", true);

    var legendTitle = meta.label;
    var legendFmt = function (v) { return App.formatValue(v, meta); };
    var classesLabel = (_mapClasses === "equal") ? "equal interval (5)"
      : (_mapClasses === "continuous") ? "continuous"
      : "quantile (5)";
    var legendNoteParts = ["Classes: " + classesLabel + "."];
    if (norm === "percent") {
      legendTitle += denomLabelText ? (" — percent of " + denomLabelText) : " — percent";
      legendFmt = function (v) { return v.toFixed(1) + "%"; };
      legendNoteParts.push("Percent uses whole-geography values.");
    } else if (norm === "density") {
      legendTitle += " — density (per mi²)";
      legendFmt = function (v) { return v.toLocaleString(undefined, { maximumFractionDigits: 1 }) + " / mi²"; };
      legendNoteParts.push("Density divides the whole-geography value by that geography's own area.");
    } else {
      legendNoteParts.push("Values are whole-geography estimates.");
    }
    if (isLodes) legendNoteParts.push("LODES: whole-block rollup; area apportionment not applied.");

    if (App.popup && App.popup.showFloatingWidget) {
      App.popup.showFloatingWidget("bas-legend", "projects/choropleth-legend.html", {
        position: "bottom-left", width: 190, title: "Map Legend"
      }).then(function () {
        var widgetEl = document.querySelector('.floating-widget[data-widget-id="bas-legend"]');
        if (!widgetEl) return;
        var labels = basLegendLabels(renderResult, legendFmt);
        App.choropleth.fillLegend(widgetEl, {
          title: legendTitle,
          labels: labels,
          colors: renderResult.colors,
          note: legendNoteParts.join(" ")
        });
      });
    }
  }

  // Populates #basMapVar from _lastGeoData.displayVars after a successful
  // run. LODES codes are included when their per-geo rollup succeeded (App.lodesData
  // loaded + window.TPI present); otherwise
  // simply absent from perGeo and skipped like any other missing entry. The
  // previous selection is kept when the variable is still present in this
  // run's results; otherwise falls back to "None".
  function populateBasMapVarDropdown() {
    var sel = document.getElementById("basMapVar");
    var rowEl = document.getElementById("basMapRow");
    var exportBtn = document.getElementById("basExportGeoCsv");
    if (!sel || !rowEl || !_lastGeoData) return;

    var options = ['<option value="">— None (gray outline) —</option>'];
    var validCodes = {};
    for (var i = 0; i < _lastGeoData.displayVars.length; i++) {
      var code = _lastGeoData.displayVars[i];
      var meta = App.getMeta(code);
      var entry = _lastGeoData.perGeo[code];
      if (!entry) continue;
      validCodes[code] = true;
      var label = meta.label + (entry.level === "tract" ? " (tract level)" : "");
      options.push('<option value="' + escapeHtml(code) + '">' + escapeHtml(label) + '</option>');
    }
    sel.innerHTML = options.join("");
    rowEl.style.display = "";
    if (exportBtn) exportBtn.disabled = false;

    var keep = validCodes[_mapVar] ? _mapVar : "";
    renderBasChoropleth(keep);
  }

  // ---- Per-geography CSV export ----

  function _dateStamp() {
    var d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function _triggerDownload(content, mimeType, filename) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  function _csvField(val) {
    if (val == null) return "";
    var s = String(val);
    if (s.indexOf(",") !== -1 || s.indexOf('"') !== -1 || s.indexOf("\n") !== -1) {
      s = '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  // One row per base-geoLevel GEOID (_lastGeoData.geos — the full, uncut
  // TIGERweb set, never the clipped display copy). Tract-fallback variables
  // (perGeo entry level "tract") get their own trailing "<code>_tract"
  // columns; their value/pct/apportioned cells are looked up via the child
  // block group's parent-tract GEOID (first 11 chars — the same slicing
  // convention TPI's static tract fallback uses) and are therefore repeated
  // identically across every block group sharing that tract.
  function exportByGeographyCSV() {
    if (!_lastGeoData || !_lastGeoData.geos) return;

    var geoLabel = _lastGeoData.geoLevel;
    var apportioned = !!_lastGeoData.apportionByArea;

    var baseVars = [], tractVars = [];
    for (var i = 0; i < _lastGeoData.displayVars.length; i++) {
      var code = _lastGeoData.displayVars[i];
      var entry = _lastGeoData.perGeo[code];
      if (!entry) continue;
      (entry.level === "tract" ? tractVars : baseVars).push(code);
    }

    var header = ["GEOID", "geoLevel", "overlap_fraction"];
    function addVarHeaders(code, suffix) {
      var base = code + suffix;
      header.push(base);
      if (App.getDenominator(code)) header.push(base + "_pct");
      if (apportioned) header.push(base + "_apportioned");
    }
    baseVars.forEach(function (c) { addVarHeaders(c, ""); });
    tractVars.forEach(function (c) { addVarHeaders(c, "_tract"); });

    function appendVarCells(row, code, lookupGeoid, fracForVar) {
      var entry = _lastGeoData.perGeo[code];
      var raw = (entry && lookupGeoid) ? entry.values.get(lookupGeoid) : undefined;
      var val = (typeof raw === "number" && Number.isFinite(raw)) ? raw : null;
      row.push(val !== null ? val : "");
      if (App.getDenominator(code)) {
        var pct = lookupGeoid ? perGeoPctValue(code, lookupGeoid) : null;
        row.push(pct !== null ? pct.toFixed(2) : "");
      }
      if (apportioned) {
        var apportionedVal = (val !== null && typeof fracForVar === "number" && Number.isFinite(fracForVar))
          ? (val * fracForVar) : null;
        row.push(apportionedVal !== null ? apportionedVal : "");
      }
    }

    var lines = ["# Apportionment: " + Apportion.methodLabel(_lastGeoData.methodUsed)];
    if (_lastGeoData.apportionNote) lines.push("# " + _lastGeoData.apportionNote);
    if (_lastGeoData.gtfsStopCount > 0) lines.push("# " + gtfsNote(_lastGeoData.gtfsStopCount));
    lines.push(header.join(","));
    for (var gi = 0; gi < _lastGeoData.geos.length; gi++) {
      var geo = _lastGeoData.geos[gi];
      var geoid = geo.properties && geo.properties.GEOID;
      if (!geoid) continue;
      var frac = _lastGeoData.fractions ? _lastGeoData.fractions.get(geoid) : null;
      var row = [geoid, geoLabel, (typeof frac === "number" && Number.isFinite(frac)) ? frac.toFixed(4) : ""];

      baseVars.forEach(function (code) { appendVarCells(row, code, geoid, frac); });

      var parentTract = (geoLabel === "bg") ? geoid.slice(0, 11) : null;
      var tractFrac = (parentTract && _lastGeoData.tractFractions) ? _lastGeoData.tractFractions.get(parentTract) : null;
      tractVars.forEach(function (code) { appendVarCells(row, code, parentTract, tractFrac); });

      lines.push(row.map(_csvField).join(","));
    }

    _triggerDownload(lines.join("\n"), "text/csv", "feature-area-by-geography_" + _dateStamp() + ".csv");
  }

  // ---- Apply state to popup DOM ----

  function applyStateToDOM() {
    var geoEl = document.getElementById("basGeoLevel");
    if (geoEl) geoEl.value = _state.geoLevel;
    var yearEl = document.getElementById("basYearSelect");
    if (yearEl) yearEl.value = _state.year;
    var apportionEl = document.getElementById("basApportionByArea");
    if (apportionEl) apportionEl.checked = _state.apportionMethod !== "whole";
    var apMethodEl = document.getElementById("basApportionMethod");
    if (apMethodEl) apMethodEl.value = _state.apportionMethod === "area" ? "area" : "blockPop";
    syncApportionSelect();
    syncBufferControl();
    applyFeatureFilterToCheckboxes(_state.featureFilter);
    var ihEl = document.getElementById("basIncludeHidden");
    if (ihEl) ihEl.checked = !!_state.includeHidden;

    // Restore checkbox selections (LODES checkbox lives inside #varSelect).
    if (_state.checkedVars && _state.checkedVars.length > 0) {
      var checkedSet = {};
      for (var i = 0; i < _state.checkedVars.length; i++) checkedSet[_state.checkedVars[i]] = true;
      var boxes = document.querySelectorAll('#varSelect input[type="checkbox"]');
      for (var j = 0; j < boxes.length; j++) boxes[j].checked = !!checkedSet[boxes[j].value];
    }
  }

  function collectCheckedVars() {
    var boxes = document.querySelectorAll('#varSelect input[type="checkbox"]:checked');
    var codes = [];
    for (var i = 0; i < boxes.length; i++) codes.push(boxes[i].value);
    return codes;
  }

  // ---- Status + stale helpers ----

  function isPopupVisible() {
    return !!(App.popup && App.popup.isOpen() && App.popup.currentModuleId() === "buffer-summary");
  }

  // Local #basStatus pill — distinct from the global App.setStatus(...) toolbar
  // line used throughout runSummary() for fetch-progress messages.
  function setStatus(msg, kind) {
    App.renderModuleState({
      statusEl: "basStatus",
      status: msg ? { kind: kind || "", message: msg } : null
    });
  }

  function showStale() {
    _stale = true;
    if (!isPopupVisible()) return;
    App.renderModuleState({ statusEl: "basStatus", stale: true, onRerun: runSummary });
  }

  // ---- Collapsible inputs (shared helper) ----

  function inputsSummary() {
    var geoEl = document.getElementById("basGeoLevel");
    var yearEl = document.getElementById("basYearSelect");
    var apportionEl = document.getElementById("basApportionByArea");
    var count = collectCheckedVars().length;
    var featureCount = document.querySelectorAll("#basFeatureChecklist input[type=checkbox]:checked:not(:disabled):not([data-type=gtfs])").length;
    var geoLabel = geoEl && geoEl.value === "tract" ? "Tracts" : "Block groups";
    return count + " variable" + (count === 1 ? "" : "s") + " \u00b7 " +
      geoLabel + " \u00b7 " + (yearEl ? yearEl.value : _state.year) + " \u00b7 " +
      (apportionEl && !apportionEl.checked ? "whole geographies"
        : (readApportionMethod() === "area" ? "area apportioned" : "block-population apportioned")) + " \u00b7 " +
      featureText(featureCount);
  }

  // "2 features", "2 features + 3 GTFS stops", or "3 GTFS stops" when only the stop row is ticked.
  function featureText(featureCount) {
    var drawn = featureCount + " feature" + (featureCount === 1 ? "" : "s");
    if (!gtfsRowChecked()) return drawn;
    var n = gtfsStopPoints().length, stops = n + " GTFS stop" + (n === 1 ? "" : "s");
    return featureCount > 0 ? drawn + " + " + stops : stops;
  }

  function renderInputs(collapsed) {
    App.renderModuleInputs({
      hostEl: document.querySelector(".bas-body .rf-settings-col"),
      collapsed: collapsed,
      summary: inputsSummary(),
      onToggle: function (isCollapsed) {
        if (!App.popup || !App.popup.setLayoutMode) return;
        App.popup.setLayoutMode(isCollapsed && _hasResults ? "results" : "setup", true);
      }
    });
  }

  // ---- Clear (Clear / Reset Session lifecycle hook) ----

  // Tears down every trace of a run: the choropleth layers/source, the
  // legend widget, and the gray census overlay all live on the map and must
  // be removed regardless of whether this popup is currently open. Popup-DOM
  // resets (results table, map row, status pill) only run while visible —
  // onOpen() rebuilds that DOM state correctly the next time the popup opens.
  function clearAll() {
    App.choropleth.remove("bas");
    if (App.popup && App.popup.hideFloatingWidget) App.popup.hideFloatingWidget("bas-legend");
    if (typeof App.clearCensusOverlay === "function") App.clearCensusOverlay();
    _lastGeoData = null;
    _hasResults = false;
    _stale = false;
    _runSnap = null;
    _mapVar = "";
    _mapNorm = "count";
    _mapRamp = "blues";
    _mapClasses = "quantile";
    if (!isPopupVisible()) return;
    if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
    renderInputs(false);
    var tableEl = document.getElementById("basResultsTable");
    if (tableEl) tableEl.style.display = "none";
    var tbodyEl = document.getElementById("basResultsTbody");
    if (tbodyEl) tbodyEl.innerHTML = "";
    var notesEl = document.getElementById("basResultsNotes");
    if (notesEl) notesEl.textContent = "";
    var progressEl = document.getElementById("basResultsProgress");
    if (progressEl) progressEl.textContent = "";
    var mapRowEl = document.getElementById("basMapRow");
    if (mapRowEl) mapRowEl.style.display = "none";
    var mapVarEl = document.getElementById("basMapVar");
    if (mapVarEl) mapVarEl.innerHTML = "";
    var mapNormEl = document.getElementById("basMapNorm");
    if (mapNormEl) mapNormEl.value = "count";
    var mapRampEl = document.getElementById("basMapRamp");
    if (mapRampEl) mapRampEl.value = "blues";
    var mapClassesEl = document.getElementById("basMapClasses");
    if (mapClassesEl) mapClassesEl.value = "quantile";
    var hideCb = document.getElementById("basHideChoropleth");
    if (hideCb) hideCb.checked = false;
    var exportBtn = document.getElementById("basExportGeoCsv");
    if (exportBtn) exportBtn.disabled = true;
    App.renderModuleState({ statusEl: "basStatus", emptyEl: "basEmptyState", empty: true, hint: emptyHint() });
  }

  // ---- Module registration ----

  App.registerModule({
    id: "buffer-summary",
    menuGroup: "general",          // Analysis menu heading (app.js ANALYSIS_GROUPS)
    name: "Feature Area Analysis",
    enabled: true,
    popupWidth: 1000,
    // One width for both modes, under the 620px @container breakpoint, so the panel stays a
    // narrow stacked task panel and never resizes on run. 600 (not the ~520 settings column)
    // because the 5-column results table needs ~556px; at 520 the popup body scrolled sideways.
    panelWidths: { setup: 600, results: 600 },
    popupHTML: "projects/buffer-summary-popup.html",

    init: function (core) {
      _initialized = true;

      // Populate #varSelect from VAR_META; must run before any querySelectorAll on the checkbox list.
      var varSelectEl = document.getElementById("varSelect");
      if (varSelectEl) varSelectEl.innerHTML = buildVarChecklistHTML();
      buildFeatureChecklist();

      var apCb = document.getElementById("basApportionByArea");
      if (apCb) apCb.addEventListener("change", syncApportionSelect);
      syncApportionSelect();

      document.getElementById("basRun").addEventListener("click", async function () {
        try {
          await runSummary();
        } catch (e) {
          var msg = "Error: " + (e && e.message ? e.message : e);
          App.setStatus(msg);
          setStatus(msg, "error");
        }
      });

      // Wire Select All / Clear All buttons (LODES is a normal #varSelect checkbox).
      document.getElementById("varSelectAll").addEventListener("click", function () {
        var boxes = document.querySelectorAll('#varSelect input[type="checkbox"]');
        for (var i = 0; i < boxes.length; i++) boxes[i].checked = true;
        _state.checkedVars = collectCheckedVars();
        if (typeof App.cache !== "undefined") App.cache.save();
        renderInputs();
      });
      document.getElementById("varClearAll").addEventListener("click", function () {
        var boxes = document.querySelectorAll('#varSelect input[type="checkbox"]');
        for (var i = 0; i < boxes.length; i++) boxes[i].checked = false;
        _state.checkedVars = [];
        if (typeof App.cache !== "undefined") App.cache.save();
        renderInputs();
      });

      document.getElementById("basFeatureSelectAll").addEventListener("click", function (event) {
        event.preventDefault();
        document.querySelectorAll("#basFeatureChecklist input[type=checkbox]").forEach(function (cb) { if (!cb.disabled) cb.checked = true; });
        syncGtfsState();
        _state.featureFilter = getCheckedRefs();
        if (App.cache) App.cache.save();
        renderInputs();
      });
      document.getElementById("basFeatureSelectNone").addEventListener("click", function (event) {
        event.preventDefault();
        document.querySelectorAll("#basFeatureChecklist input[type=checkbox]").forEach(function (cb) { cb.checked = false; });
        syncGtfsState();
        _state.featureFilter = getCheckedRefs();
        if (App.cache) App.cache.save();
        renderInputs();
      });

      var actionsEl = (document.getElementById("basFeatureSelectAll") || {}).parentNode;
      if (actionsEl && !document.getElementById("basIncludeHidden")) {
        actionsEl.appendChild(App.buildIncludeHiddenToggle({
          id: "basIncludeHidden", checked: _state.includeHidden,
          onChange: function (on) {
            _state.includeHidden = on;
            buildFeatureChecklist();           // re-decorate rows; checked states untouched
            if (App.cache) App.cache.save();
            if (_hasResults && runIsOutdated()) showStale();
            renderInputs();
          }
        }));
      }

      var bufferMilesEl = document.getElementById("basBufferMiles");
      if (bufferMilesEl) bufferMilesEl.addEventListener("change", function () {
        _state.bufferMiles = App.readAnalysisBufferMiles(bufferMilesEl, App.ANALYSIS_BUFFER_DEFAULT_MILES);
        syncBufferControl();
        if (App.cache) App.cache.save();
        renderInputs();
      });
      var displayBuffersEl = document.getElementById("basUseDisplayBuffers");
      if (displayBuffersEl) displayBuffersEl.addEventListener("change", function () {
        _state.useDisplayBuffers = displayBuffersEl.checked;
        syncBufferControl();
        if (App.cache) App.cache.save();
        renderInputs();
      });

      var mapVarEl = document.getElementById("basMapVar");
      if (mapVarEl) mapVarEl.addEventListener("change", function () {
        renderBasChoropleth(mapVarEl.value);
        if (App.cache) App.cache.save();
      });
      var mapNormEl = document.getElementById("basMapNorm");
      if (mapNormEl) mapNormEl.addEventListener("change", function () {
        _mapNorm = mapNormEl.value;
        renderBasChoropleth(_mapVar);
        if (App.cache) App.cache.save();
      });
      var mapRampEl = document.getElementById("basMapRamp");
      if (mapRampEl) mapRampEl.addEventListener("change", function () {
        _mapRamp = mapRampEl.value;
        renderBasChoropleth(_mapVar);
        if (App.cache) App.cache.save();
      });
      var mapClassesEl = document.getElementById("basMapClasses");
      if (mapClassesEl) mapClassesEl.addEventListener("change", function () {
        _mapClasses = mapClassesEl.value;
        renderBasChoropleth(_mapVar);
        if (App.cache) App.cache.save();
      });
      var exportGeoCsvEl = document.getElementById("basExportGeoCsv");
      if (exportGeoCsvEl) exportGeoCsvEl.addEventListener("click", exportByGeographyCSV);
      var hideChoroplethEl = document.getElementById("basHideChoropleth");
      if (hideChoroplethEl) hideChoroplethEl.addEventListener("change", function () {
        App.choropleth.setVisible("bas", !hideChoroplethEl.checked);
        if (hideChoroplethEl.checked) {
          if (App.popup && App.popup.hideFloatingWidget) App.popup.hideFloatingWidget("bas-legend");
        } else if (_mapVar) {
          if (App.popup && App.popup.showFloatingWidget) {
            App.popup.showFloatingWidget("bas-legend", "projects/choropleth-legend.html",
              { position: "bottom-left", width: 190, title: "Map Legend" });
          }
        }
      });

      document.querySelectorAll('#varSelect input[type="checkbox"]').forEach(function (cb) {
        cb.addEventListener("change", function () {
          _state.checkedVars = collectCheckedVars();
          if (typeof App.cache !== "undefined") App.cache.save();
          renderInputs();
        });
      });

      // The stop selection or feed changed: refresh the row's count while the panel is open and
      // go stale when the shown results used the stops. Subscribed here, not at load, because
      // gtfs.js loads after this file.
      if (typeof App.gtfsOnInputsChange === "function") {
        App.gtfsOnInputsChange(function () {
          if (isPopupVisible()) { buildFeatureChecklist(); renderInputs(); }
          if (_hasResults && runIsOutdated()) showStale();
        });
      }

      applyStateToDOM();
      renderInputs(_hasResults ? undefined : false);
      var settingsEl = document.querySelector(".bas-body .rf-settings-col");
      if (settingsEl) settingsEl.addEventListener("change", function () { renderInputs(); });
    },

    onOpen: function (core) {
      buildFeatureChecklist();
      applyStateToDOM();
      renderInputs(false);
      // Show results table if we have results, else a friendly onboarding hint
      var tableEl = document.getElementById("basResultsTable");
      if (tableEl && _hasResults) {
        if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");
        tableEl.style.display = "";
        App.renderModuleState({ emptyEl: "basEmptyState" });   // hide hint
        if (_stale) showStale(); else setStatus("Done", "done");
      } else {
        if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
        App.renderModuleState({ statusEl: "basStatus", emptyEl: "basEmptyState", empty: true, hint: emptyHint() });
      }
    },

    onClose: function (core) {
      // Capture current checkbox state on close
      if (document.getElementById("varSelect")) {
        _state.checkedVars = collectCheckedVars();
      }
      if (document.getElementById("basFeatureChecklist")) { syncGtfsState(); _state.featureFilter = getCheckedRefs(); }
    },

    clear: function () { clearAll(); },

    update: function (core) {
      // Features/walksheds changed (this hook only fires via App.notifyProject()).
      // Stale-but-visible with a Re-run banner is the suite convention — the
      // choropleth and results table are left on the map/screen as-is.
      // notifyProject also fires on every hide/show, so only go stale when the
      // run's inputs really changed (see runIsOutdated()).
      if (isPopupVisible()) { buildFeatureChecklist(); renderInputs(); }
      if (_hasResults && runIsOutdated()) showStale();
    }
  });

  // ---- Cache integration ----

  if (typeof App.cache !== "undefined" && typeof App.cache.registerModule === "function") {
    App.cache.registerModule("buffer-summary", {
      collect: function (mode) {
        // If popup is open, read checkboxes from DOM; otherwise use stored state
        var vars = document.getElementById("varSelect") ? collectCheckedVars() : (_state.checkedVars || []);
        return {
          geoLevel: _state.geoLevel,
          year: _state.year,
          apportionMethod: _state.apportionMethod,
          apportionByArea: _state.apportionMethod !== "whole",   // older readers
          checkedVars: vars,
          // Schema v2: checked features as stable { type, id } refs, or null (= all).
          // v1 saved a { routeIndices, ... } index filter, migrated in apply().
          schemaVersion: 2,
          featureRefs: (function () {
            var refs = document.getElementById("basFeatureChecklist") ? getCheckedRefs() : _state.featureFilter;
            return Array.isArray(refs) ? refs.filter(function (r) { return App.resolveFeatureRef(r) >= 0; }) : null;
          })(),
          bufferMiles: _state.bufferMiles,
          useDisplayBuffers: _state.useDisplayBuffers,
          includeHidden: !!_state.includeHidden,   // additive, no schema bump
          gtfsStops: (function () { syncGtfsState(); return !!_state.gtfsStops; })(),   // additive; the stop ids belong to the GTFS module's own save
          mapVar: _mapVar,
          mapNorm: _mapNorm,
          mapRamp: _mapRamp,
          mapClasses: _mapClasses
        };
      },
      apply: function (data) {
        if (data.geoLevel) _state.geoLevel = data.geoLevel;
        if (data.year) _state.year = data.year;
        // Sessions saved before the method choice keep the method they were run with.
        if (data.apportionMethod === "blockPop" || data.apportionMethod === "area" || data.apportionMethod === "whole") {
          _state.apportionMethod = data.apportionMethod;
        } else if (typeof data.apportionByArea === "boolean") {
          _state.apportionMethod = App.apportionMethodFromLegacy(data.apportionByArea);
        } else {
          _state.apportionMethod = App.apportionMethodFromLegacy(undefined);
        }
        if (Array.isArray(data.checkedVars)) _state.checkedVars = data.checkedVars;
        // v1 sessions saved checked array indices. Features are restored in saved
        // order and given IDs before module hooks run, so an old index still names
        // the right feature RIGHT NOW — convert to IDs here.
        if (data.schemaVersion >= 2) {
          if (Array.isArray(data.featureRefs)) {
            _state.featureFilter = data.featureRefs.filter(function (r) { return r && App.featureRefKey(r); });
          }
        } else if (data.featureFilter) {
          _state.featureFilter = App.indexFilterToRefs(data.featureFilter);
        }
        if (Number.isFinite(data.bufferMiles)) _state.bufferMiles = data.bufferMiles;
        if (typeof data.useDisplayBuffers === "boolean") _state.useDisplayBuffers = data.useDisplayBuffers;
        if (typeof data.includeHidden === "boolean") _state.includeHidden = data.includeHidden;
        _state.gtfsStops = typeof data.gtfsStops === "boolean" ? data.gtfsStops : true;   // older sessions: on
        // Geometry/results are not persisted (see clearAll()/_lastGeoData) — this
        // only restores which variable the dropdown will re-select on the next
        // successful run (populateBasMapVarDropdown() reads _mapVar as "keep").
        if (typeof data.mapVar === "string") _mapVar = data.mapVar;
        if (data.mapNorm === "count" || data.mapNorm === "percent" || data.mapNorm === "density") _mapNorm = data.mapNorm;
        if (App.choropleth && App.choropleth.RAMPS && App.choropleth.RAMPS[data.mapRamp]) _mapRamp = data.mapRamp;
        if (data.mapClasses === "quantile" || data.mapClasses === "equal" || data.mapClasses === "continuous") _mapClasses = data.mapClasses;
        // DOM may not exist yet; applyStateToDOM() is called in onOpen()
      }
    });
  }

})();
