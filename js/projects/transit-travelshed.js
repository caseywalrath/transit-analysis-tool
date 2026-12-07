// js/projects/transit-travelshed.js
// Transit Travelshed module: walk -> wait -> ride (drawn routes/lines) -> walk
// isochrones from a clicked origin, at most one transfer, rendered as 1-3 banded
// rings. Graph work via road-network.js; math via window.Travelshed.
// Detail: docs/reference/modules/transit-travelshed.md
// Depends on: App.registerModule, App.popup, App.map, App.cache,
//   App.getEffectiveServiceBands (service-assembly.js), App.foldAnalysisUnion
//   (module-buffers.js), road-network.js exports, turf (CDN), maplibregl (CDN),
//   window.Travelshed (travelshed.js).
// Two service modes: "headway" (drawn routes, Travelshed engine) and "schedule"
// (GTFS + drawn proposals as timetables, App.computeScheduleTravelshed).
// No public API.

(function () {
  "use strict";
  var App = window.App = window.App || {};

  // ---- Defaults + module-local state (persists across popup open/close) ----

  var DEFAULT_SETTINGS = {
    budgets: [15, 30, null],
    walkSpeedMph: 3.1,
    dayType: "weekday",
    timeOfDay: "08:00",
    maxWaitMin: 10,
    boardPenaltyMin: 1,
    stopSpacingMi: 0.25,
    shedMode: "transit",      // "transit" (walk legs capped) | "door" (walk legs uncapped)
    maxAccessWalkMi: 0.5,
    maxEgressWalkMi: 0.25,
    maxTransferWalkMi: 0.25,
    serviceMode: "headway",   // "headway" (drawn routes) | "schedule" (GTFS + proposals)
    windowFrom: "07:00",      // schedule mode: first departure sampled
    windowTo: "08:00",        // schedule mode: window end (exclusive)
    stepMin: 2,               // schedule mode: minutes between sampled departures
    statistic: "typical",     // "typical" (median) | "best" | "worst" (90th percentile)
    includeHidden: false
  };
  var SETTINGS_VERSION = 3;
  var KM_PER_MILE = 1.609344; // engine graph weights are in km; UI/attributes are in mph
  var TRANSFER_CAP = 1;
  var FT_PER_KM = 3280.84; // grid sizes are stored in km and shown in feet

  var _settings     = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  var _origin        = null;   // [lng, lat] | null — probe pattern, not an App.points feature
  var _originMarker  = null;   // maplibregl.Marker | null
  var _lastResult    = null;
  var _stale         = false;
  var _running       = false;
  var _initialized   = false;
  var _feedIds = new WeakMap(), _feedSeq = 0; // loaded-feed identity, as Title VI's service equity signature
  var _savedSelectedRouteIds = null; // routeIdx/lineIdx-based ids restored from session cache, applied once the checklist exists

  // Per-stop walk-flood cache, keyed "stopKey|epoch|budgetKm.toFixed(3)" ->
  // { cost: {nodeKey: distKm}, access: [{nodeKey, extraKm} x2] } | null (null =
  // stop snapped >0.5km off-network). One flood per stop per (epoch, budget,
  // speed), ever — re-runs with only wait/time/band changes reuse every flood.
  // The epoch is embedded in the key, so a network re-download invalidates
  // naturally (stale entries just become unreferenced, never explicitly purged
  // — same convention as the Walkshed module's settingsKey cache).
  var _floodCache = new Map();

  // ---- DOM guard: only touch DOM when popup is open for this module ----

  function isPopupVisible() {
    return App.popup && App.popup.isOpen() && App.popup.currentModuleId() === "transit-travelshed";
  }

  function isSchedule() { return _settings.serviceMode === "schedule"; }

  // A reloaded feed is a new object, so a result computed on the old one must read as stale even when
  // the analysis date happens to be unchanged.
  function feedId() {
    var feed = typeof App.gtfsSchedule === "function" ? App.gtfsSchedule() : null;
    if (!feed) return "none";
    if (!_feedIds.has(feed)) _feedIds.set(feed, ++_feedSeq);
    return String(_feedIds.get(feed));
  }

  function isoDate(d) {
    return /^\d{8}$/.test(String(d || "")) ? d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8) : String(d || "");
  }

  // Shows only the inputs that belong to the chosen service mode.
  function applyServiceMode() {
    var sched = isSchedule();
    var root = document.querySelector(".ts-body");
    if (!root) return;
    Array.prototype.forEach.call(root.querySelectorAll(".ts-headway-only"), function (el) { el.style.display = sched ? "none" : ""; });
    Array.prototype.forEach.call(root.querySelectorAll(".ts-schedule-only"), function (el) { el.style.display = sched ? "" : "none"; });
    var fh = document.getElementById("tsFootHeadway"), fs = document.getElementById("tsFootSchedule");
    if (fh) fh.style.display = sched ? "none" : "";
    if (fs) fs.style.display = sched ? "" : "none";
    var run = document.getElementById("tsRunBtn");
    if (run) run.textContent = sched ? "Calculate travelshed (schedule)" : "Calculate travelshed";
    updateWalkCapInputsEnabled();
    refreshDateLine();
  }

  function refreshDateLine() {
    var el = document.getElementById("tsDateLine");
    if (!el) return;
    var feed = typeof App.gtfsSchedule === "function" ? App.gtfsSchedule() : null;
    if (!feed) { el.textContent = "No GTFS feed: drawn Services only."; return; }
    var date = App.gtfsAnalysisDate ? App.gtfsAnalysisDate.get() : null;
    if (!date) { el.textContent = "No analysis date set (change it in GTFS Feed Attributes)."; return; }
    var dayType = window.GtfsSchedule.dayType(feed, date).dayType;
    el.textContent = "GTFS analysis date: " + isoDate(date) + " (" + dayType + ") (change it in GTFS Feed Attributes).";
  }

  // A schedule result depends on the feed and date as well as the inputs.
  function scheduleSourceChanged() {
    refreshDateLine();
    if (_lastResult && _lastResult.serviceMode === "schedule") markStale();
  }

  // ---- Route/line checklist (annotates features with no schedule) ----

  function featureHasAnySchedule(feature) {
    var attrs = (feature.properties && feature.properties.attributes) || {};
    var svc = attrs.service || null;
    var days = ["weekday", "saturday", "sunday"];
    for (var i = 0; i < days.length; i++) {
      var bands = App.getEffectiveServiceBands ? App.getEffectiveServiceBands(svc, days[i]) : [];
      for (var j = 0; j < bands.length; j++) {
        var f = parseFloat(bands[j] && bands[j].frequency);
        if (Number.isFinite(f) && f > 0) return true;
      }
    }
    return false;
  }

  function buildRouteChecklist() {
    var el = document.getElementById("tsRouteList");
    if (!el) return;

    var prevState = {};
    var prev = el.querySelectorAll("input[type=checkbox]");
    for (var pi = 0; pi < prev.length; pi++) {
      prevState[prev[pi].getAttribute("data-type") + ":" + prev[pi].getAttribute("data-idx")] = prev[pi].checked;
    }

    el.innerHTML = "";
    var hasFeatures = false;

    function addRow(type, idx, feature, badge) {
      hasFeatures = true;
      var key = type + ":" + idx;
      var checked = (key in prevState) ? prevState[key] : true;
      var hasSchedule = featureHasAnySchedule(feature);

      var row = document.createElement("div");
      row.className = "rf-feature-check-row";

      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-type", type);
      cb.setAttribute("data-idx", String(idx));
      cb.checked = checked;

      var lbl = document.createElement("label");
      lbl.style.cssText = "flex:1;cursor:pointer;";
      lbl.textContent = ((feature.properties && feature.properties.name) || (type.charAt(0).toUpperCase() + type.slice(1) + " " + (idx + 1))) +
        (hasSchedule ? "" : " (no schedule)");
      if (!hasSchedule) lbl.style.color = "var(--muted)";

      var badgeEl = document.createElement("span");
      badgeEl.className = "rf-feature-type-badge";
      badgeEl.textContent = badge;

      lbl.addEventListener("click", function (e) { e.preventDefault(); cb.checked = !cb.checked; markStale(); });
      cb.addEventListener("change", markStale);

      row.appendChild(cb);
      row.appendChild(lbl);
      row.appendChild(badgeEl);
      el.appendChild(row);
    }

    var routes = App.routes || [];
    var lines  = App.lines  || [];
    for (var ri = 0; ri < routes.length; ri++) addRow("route", ri, routes[ri], "R");
    for (var li = 0; li < lines.length;  li++) addRow("line",  li, lines[li],  "L");

    if (!hasFeatures) {
      el.innerHTML = '<div style="padding:6px;color:var(--muted);font-size:12px;">No routes or lines drawn.</div>';
    }
  }

  function getSelectedRouteFilter() {
    var el = document.getElementById("tsRouteList");
    var routeIndices = [], lineIndices = [];
    if (!el) return { routeIndices: routeIndices, lineIndices: lineIndices };
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      if (!cb.checked) continue;
      var type = cb.getAttribute("data-type");
      var idx  = parseInt(cb.getAttribute("data-idx"), 10);
      if      (type === "route") routeIndices.push(idx);
      else if (type === "line")  lineIndices.push(idx);
    }
    return { routeIndices: routeIndices, lineIndices: lineIndices };
  }

  // Stable checklist id, based on the draw-time counter (routeIdx/lineIdx) that
  // survives deletes elsewhere, NOT the array index used for live checkbox
  // data-idx (editing.js findRouteIndexByProp is the scan precedent). Used only
  // for session persistence — resolveRoutes()'s routeId stays array-index-based
  // since indices don't shift mid-run.
  function buildStableRouteId(type, feature) {
    var idProp = (type === "route") ? "routeIdx" : "lineIdx";
    var stableIdx = feature.properties && feature.properties[idProp];
    return type + "-" + stableIdx;
  }

  function collectSelectedRouteIds() {
    var el = document.getElementById("tsRouteList");
    if (!el) return _savedSelectedRouteIds || [];
    var ids = [];
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      if (!cb.checked) continue;
      var type = cb.getAttribute("data-type");
      var idx  = parseInt(cb.getAttribute("data-idx"), 10);
      var feature = (type === "route" ? App.routes : App.lines)[idx];
      if (feature) ids.push(buildStableRouteId(type, feature));
    }
    return ids;
  }

  // Re-check checklist entries by resolving each stable id against the CURRENT
  // array index (indices shift on delete, the routeIdx/lineIdx counter doesn't).
  function applySelections(stableIds) {
    var el = document.getElementById("tsRouteList");
    if (!el) return;
    var wanted = {};
    stableIds.forEach(function (id) { wanted[id] = true; });
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      var type = cb.getAttribute("data-type");
      var idx  = parseInt(cb.getAttribute("data-idx"), 10);
      var feature = (type === "route" ? App.routes : App.lines)[idx];
      cb.checked = !!(feature && wanted[buildStableRouteId(type, feature)]);
    }
  }

  // ---- Small formatting / DOM helpers ----

  function minToHHMM(mins) {
    var t = ((Math.round(mins) % 1440) + 1440) % 1440;
    var h = Math.floor(t / 60);
    var m = t - h * 60;
    return h + ":" + (m < 10 ? "0" : "") + m;
  }

  function formatBandLabel(band) {
    return minToHHMM(band.fromMin) + "–" + minToHHMM(band.toMin) + " @ " + band.headwayMin + " min";
  }

  function escapeHtml(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function _dateStamp() {
    var d = new Date();
    function p(n) { return (n < 10 ? "0" : "") + n; }
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }

  function _triggerDownload(content, mimeType, filename) {
    var blob = new Blob([content], { type: mimeType });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  // ---- Stop resolution (turf-dependent, module-local) ----

  // Resolves each selected route/line into an engine-ready record. Bands select
  // the active headway at (dayType, analysisMin); a route with no active band is
  // marked excluded but still returned (disclosed in #tsRouteDetail, dropped
  // from compute by the caller). Real stops (Points whose associatedRoutes
  // references this feature) win over synthetic stops sampled at spacingMi.
  function resolveRoutes(selected, dayType, analysisMin, spacingMi) {
    var out = [];
    var routes = App.routes || [];
    var lines  = App.lines  || [];

    function processFeature(type, idx, feature) {
      if (!feature) return;
      var attrs = (feature.properties && feature.properties.attributes) || {};
      var name = (feature.properties && feature.properties.name) ||
        (type.charAt(0).toUpperCase() + type.slice(1) + " " + (idx + 1));
      var routeId = type + "-" + idx;

      var lengthMi = 0;
      try { lengthMi = turf.length(feature, { units: "miles" }); } catch (e) { lengthMi = 0; }

      var direction = attrs.direction || "Both";
      var mode = (direction === "Both") ? "both" : "forward";
      var runTimeMin = (attrs.runTime > 0) ? attrs.runTime : 0;
      var avgSpeedMph = attrs.avgSpeed || 14;

      // Loop/CW/CCW rides one-way in drawn order; if the geometry is also
      // closed (first/last coords within ~15 m), the ride wraps around the
      // full cycle instead of stopping at the drawn end (an open loop rides
      // linear — disclosed via `loop === null` in the route detail).
      var loop = null;
      if (direction === "Loop" || direction === "CW" || direction === "CCW") {
        var coords = feature.geometry && feature.geometry.coordinates;
        if (coords && coords.length >= 2) {
          var closeKm = Infinity;
          try { closeKm = turf.distance(turf.point(coords[0]), turf.point(coords[coords.length - 1]), { units: "kilometers" }); }
          catch (e) { closeKm = Infinity; }
          if (closeKm <= 0.015) {
            loop = { cycleMin: Travelshed.rideMinAtDistance(lengthMi, lengthMi, runTimeMin, avgSpeedMph) };
          }
        }
      }

      var bands = App.getEffectiveServiceBands ? App.getEffectiveServiceBands(attrs.service || null, dayType) : [];
      var band = Travelshed.selectActiveBand(bands, analysisMin);
      if (!band) {
        out.push({
          routeId: routeId, feature: feature, name: name, lengthMi: lengthMi,
          mode: mode, loop: loop, headwayMin: null, bandLabel: null,
          stopSource: null, stops: [], excluded: "no-service"
        });
        return;
      }

      // Real stops: Points whose attributes.associatedRoutes references this
      // feature by its draw-time counter (routeIdx/lineIdx), resolved by
      // SCANNING App.points (never the array index — indices shift on delete,
      // the counter doesn't; editing.js findRouteIndexByProp is the precedent).
      var idProp = (type === "route") ? "routeIdx" : "lineIdx";
      var featureId = feature.properties && feature.properties[idProp];
      var realStops = [];
      var points = App.points || [];
      for (var pi = 0; pi < points.length; pi++) {
        var pf = points[pi];
        if (!pf.properties || pf.properties.hidden) continue;
        var assoc = (pf.properties.attributes && pf.properties.attributes.associatedRoutes) || [];
        for (var ai = 0; ai < assoc.length; ai++) {
          var ref = assoc[ai];
          if (ref.featureType === type && ref.featureId === featureId) {
            var distAlongMi = 0;
            try { distAlongMi = turf.nearestPointOnLine(feature, pf, { units: "miles" }).properties.location; }
            catch (e) { distAlongMi = 0; }
            realStops.push({
              stopKey: pf.geometry.coordinates.join(","),
              coord: pf.geometry.coordinates.slice(),
              distAlongMi: distAlongMi
            });
            break; // one match per point is enough
          }
        }
      }

      var stopSource, rawStops;
      if (realStops.length) {
        realStops.sort(function (a, b) { return a.distAlongMi - b.distAlongMi; });
        stopSource = "real";
        rawStops = realStops;
      } else {
        stopSource = "sampled";
        rawStops = Travelshed.sampleStopPositions(lengthMi, spacingMi).map(function (d) {
          var coord;
          try { coord = turf.along(feature, d, { units: "miles" }).geometry.coordinates; }
          catch (e) { coord = feature.geometry.coordinates[0]; }
          return { stopKey: coord.join(","), coord: coord, distAlongMi: d };
        });
      }

      var stops = rawStops.map(function (s) {
        return {
          stopKey: s.stopKey,
          coord: s.coord,
          distAlongMi: s.distAlongMi,
          rideMin: Travelshed.rideMinAtDistance(s.distAlongMi, lengthMi, runTimeMin, avgSpeedMph)
        };
      });

      out.push({
        routeId: routeId, feature: feature, name: name, lengthMi: lengthMi,
        mode: mode, loop: loop, headwayMin: band.headwayMin, bandLabel: formatBandLabel(band),
        stopSource: stopSource, stops: stops, excluded: null
      });
    }

    (selected.routeIndices || []).forEach(function (idx) { processFeature("route", idx, routes[idx]); });
    (selected.lineIndices  || []).forEach(function (idx) { processFeature("line",  idx, lines[idx]);  });

    return out;
  }

  // ---- Snap + flood caches (chunked async) ----

  function floodCacheKey(stopKey, epoch, budgetKm) {
    return stopKey + "|" + epoch + "|" + budgetKm.toFixed(3);
  }

  // Fills _floodCache for every stop in stopsByKey not already cached at this
  // (epoch, budgetKm). Yields every 5 stops or every >=50ms of work (whichever
  // comes first) rather than after EVERY stop flood — a bare setTimeout(0)
  // costs only microseconds, but nested inside an async/await chain across
  // hundreds of stops it costs roughly 4ms each (browsers clamp nested-timer
  // resolution), which adds up to real time on a big system. The status pill
  // still updates every stop (onProgress is cheap; only the paint-yielding
  // setTimeout is throttled), so the visible counter stays accurate the next
  // time the UI actually gets to repaint.
  //
  // Flood budget: the caller sizes budgetKm as an upper bound on any walk after
  // a boarding, so one flood per stop serves every boarding time, band and
  // re-run with unchanged budget/speed/caps — never re-flood per remaining
  // budget. Radius choice: see the flood-budget comment in runTravelshed().
  async function ensureFloods(stopsByKey, budgetKm, onProgress) {
    var epoch = (typeof App.roadNetworkEpoch === "function") ? App.roadNetworkEpoch() : 0;
    var keys = Object.keys(stopsByKey);
    var cached = 0, fresh = 0;
    var snapMs = 0, floodMs = 0; // summed over FRESH computations only — cache hits do no work
    var sinceYield = 0;
    var workStart = Date.now();
    for (var i = 0; i < keys.length; i++) {
      var stopKey = keys[i];
      var cacheKey = floodCacheKey(stopKey, epoch, budgetKm);
      if (_floodCache.has(cacheKey)) { cached++; continue; }

      var coord = stopsByKey[stopKey].coord;
      var res = App.computeWalkCostMap ? App.computeWalkCostMap(coord, budgetKm) : null;
      if (!res) {
        _floodCache.set(cacheKey, null);
      } else {
        var costObj = {};
        res.distMap.forEach(function (d, k) { costObj[k] = d; });
        _floodCache.set(cacheKey, { cost: costObj, access: res.accessNodes });
        snapMs += res.snapMs || 0;
        floodMs += res.floodMs || 0;
      }
      fresh++;
      sinceYield++;
      if (onProgress) onProgress(i + 1, keys.length);
      if (sinceYield >= 5 || (Date.now() - workStart) >= 50) {
        sinceYield = 0;
        await new Promise(function (r) { setTimeout(r, 0); });
        workStart = Date.now();
      }
    }
    return { cached: cached, fresh: fresh, snapMs: snapMs, floodMs: floodMs };
  }

  // ---- Collapsible inputs + status / stale / empty (shared helpers) ----
  var DAY_LABEL_TS = { weekday: "Weekday", saturday: "Saturday", sunday: "Sunday" };
  var STAT_LABEL = { typical: "typical (median)", best: "best case", worst: "worst case (90th percentile)" };

  function inputsSummary() {
    if (!_lastResult) return "";
    var budgets = (_lastResult.budgets || []).filter(function (b) { return b != null; });
    if (_lastResult.serviceMode === "schedule") {
      var q = _lastResult.sched;
      return [budgets.join("/") + " min", "Schedule " + q.from + "\u2013" + q.to + " every " + q.stepMin + " min",
        STAT_LABEL[q.statistic] || q.statistic, q.walkMph + " mph"].join(" \u00b7 ");
    }
    var parts = [
      budgets.join("/") + " min",
      (DAY_LABEL_TS[_settings.dayType] || _settings.dayType) + " " + _settings.timeOfDay,
      _settings.walkSpeedMph + " mph"
    ];
    parts.push(_settings.shedMode === "door"
      ? "walk uncapped"
      : "walk " + _settings.maxAccessWalkMi + "/" + _settings.maxEgressWalkMi + "/" + _settings.maxTransferWalkMi + " mi");
    return parts.join(" \u00b7 ");
  }

  function renderInputs(collapsed) {
    App.renderModuleInputs({
      hostEl: document.querySelector(".ts-body .rf-settings-col"),
      collapsed: collapsed,
      summary: inputsSummary(),
      onToggle: function (isCollapsed) {
        if (!App.popup || !App.popup.setLayoutMode) return;
        App.popup.setLayoutMode(isCollapsed && _lastResult ? "results" : "setup", true);
      }
    });
  }

  function setStatus(msg, kind) {
    App.renderModuleState({
      statusEl: "tsStatus",
      emptyEl: "tsEmptyState",
      status: msg ? { kind: kind || "", message: msg } : null
    });
  }

  function emptyHint() {
    if (isSchedule()) {
      if (!_origin) return { need: "Select an origin on the map.", action: "Click \u201cSelect Origin\u201d, then click a starting point." };
      return { need: "Click Calculate.", action: "Schedule mode rides the loaded GTFS feed and drawn Services with schedules, sampled across the departure window." };
    }
    var nFeat = (App.routes || []).length + (App.lines || []).length;
    if (!nFeat) {
      return { need: "Draw a route or line with service bands.", action: "Use the Route or Line tool, then click it and set bands in the attributes panel." };
    }
    if (!_origin) {
      return { need: "Select an origin on the map.", action: "Click “Select Origin”, then click a starting point." };
    }
    return { need: "Select routes/lines and click Calculate.", action: "A travelshed shows everywhere reachable by walk + transit within your time budgets." };
  }

  function showEmpty() {
    App.renderModuleState({ statusEl: "tsStatus", emptyEl: "tsEmptyState", empty: true, hint: emptyHint() });
  }

  function showStale() {
    _stale = true;
    App.renderModuleState({ statusEl: "tsStatus", emptyEl: "tsEmptyState", stale: true, onRerun: runTravelshed });
  }

  function markStale() {
    if (App.cache && App.cache.save) App.cache.save();
    if (!_lastResult) return;
    _stale = true;
    if (isPopupVisible()) { setExportEnabled(false); showStale(); }
  }

  function setExportEnabled(on) {
    var b = document.getElementById("tsExportBtn");
    if (b) b.disabled = !on;
  }

  // ---- Network availability ----
  // No network never disables Calculate — it routes into the scoped
  // prompt-to-download offer (computeRequiredExtent + the coverage check in
  // runTravelshed). #tsNetWarn is purely informational.

  function refreshNetWarn() {
    var loaded = App.roadNetworkLoaded && App.roadNetworkLoaded();
    var warn = document.getElementById("tsNetWarn");
    if (warn) {
      warn.style.display = loaded ? "none" : "";
      if (!loaded) warn.textContent = "No street network loaded — Calculate will offer a scoped download. Or load one via Add Data.";
    }
  }

  // ---- Prompt-to-download extent ----

  var _pendingDownloadExtent = null; // Feature<Polygon> | null — set by the last coverage check, consumed by #tsDownloadBtn

  // Rectangle covering everything the analysis could touch: the origin's walk
  // circle, unioned with a walk buffer around each selected route/line. In
  // "door" mode both radii are the full time-budget walk distance (egress walk
  // is bounded only by the remaining budget). In "transit" mode the origin only needs to cover the access
  // cap, and features only need to cover the larger of the egress/transfer
  // caps — smaller downloads, consistent with the capped floods in
  // runTravelshed(). Coarse (ignores wait/ride time already spent) but safe:
  // it only ever asks for MORE coverage than strictly needed, never less.
  function computeRequiredExtent(originLngLat, selectedFeatures, maxBudgetMin, walkSpeedMph, shedMode, accessCapMi, stopCapMi) {
    var maxWalkKm = walkSpeedMph * KM_PER_MILE * (maxBudgetMin / 60);
    var isTransit = shedMode !== "door";
    var originRadiusKm = isTransit ? Math.min(maxWalkKm, accessCapMi * KM_PER_MILE) : maxWalkKm;
    var stopRadiusKm = isTransit ? Math.min(maxWalkKm, stopCapMi * KM_PER_MILE) : maxWalkKm;
    var pieces = [turf.circle(originLngLat, originRadiusKm, { units: "kilometers", steps: 16 })];
    selectedFeatures.forEach(function (f) {
      var b = null;
      try { b = turf.buffer(f.feature, stopRadiusKm, { units: "kilometers" }); } catch (e) { /* skip */ }
      if (b) pieces.push(b);
    });
    var union = App.foldAnalysisUnion(pieces);
    return union ? turf.bboxPolygon(turf.bbox(union)) : null;
  }

  function networkCovers(extent) {
    if (typeof App.roadNetworkCoversExtent === "function") return App.roadNetworkCoversExtent(extent);
    return turf.booleanContains(App.getRoadDownloadExtent(), extent);
  }

  function setCoverageWarn(msg) {
    var el = document.getElementById("tsCoverageWarn");
    if (!el) return;
    if (msg) { el.textContent = msg; el.style.display = ""; }
    else { el.style.display = "none"; }
  }

  function tilesActive() { return !!(App.walkTilesSource && App.walkTilesSource.isActive()); }
  function cdotActive() { return !!(App.cdotSource && App.cdotSource.isActive()); }
  function fsActive() { return !!(App.featureServerSource && App.featureServerSource.isActive()); }

  // Names the street source only when the live network really came from FLM tiles:
  // an active tile source does not prove that (a stored download may be loaded).
  function streetsSuffix() {
    if (typeof App.roadNetworkSource === "function" && App.roadNetworkSource() === "cdot") {
      return " Streets: CDOT " + App.roadNetworkCdotLayers() + ".";
    }
    if (typeof App.roadNetworkSource === "function" && App.roadNetworkSource() === "featureserver") {
      return " Streets: Local FeatureServer " + String(App.roadNetworkFeatureServerKey()).split("|")[0] +
        ". Data \u00a9 OpenStreetMap contributors.";
    }
    var rel = typeof App.roadNetworkTileRelease === "function" ? App.roadNetworkTileRelease() : "";
    if (!rel) return "";
    // Repeated here because the coverage warning sits with the inputs, which
    // collapse after a successful run.
    var beyond = typeof App.walkTilesExtentBeyondPrepared === "function" &&
      App.walkTilesExtentBeyondPrepared(_pendingDownloadExtent);
    return " Streets: FLM tiles " + rel + "." +
      (beyond ? " Part of this area is outside the prepared FLM area, so results may be clipped there." : "");
  }

  function labelDownloadBtn() {
    var btn = document.getElementById("tsDownloadBtn");
    if (btn) {
      btn.textContent = fsActive() ? "Download Local FeatureServer streets for this area"
        : cdotActive() ? "Download CDOT streets for this area"
        : tilesActive() ? "Load FLM tiles for this area" : "Download streets for this area";
    }
  }
  // The label must follow the source even while the button is already showing:
  // the click does whatever the source says at that moment.
  document.addEventListener("walk-tiles-source-changed", labelDownloadBtn);
  document.addEventListener("street-source-changed", labelDownloadBtn);

  function showDownloadBtn(show) {
    var btn = document.getElementById("tsDownloadBtn");
    labelDownloadBtn();
    if (btn) btn.style.display = show ? "" : "none";
  }

  // Downloads roads for the last computed required extent, then re-runs
  // automatically on success — the flood cache self-invalidates via the
  // network epoch embedded in its keys, so nothing needs manual clearing.
  async function downloadNetworkForPendingExtent() {
    if (!_pendingDownloadExtent || !App.fetchRoadNetworkForExtent) return;
    var btn = document.getElementById("tsDownloadBtn");
    if (btn) btn.disabled = true;
    var tiles = tilesActive();
    var cdot = cdotActive();
    var fs = fsActive();
    try {
      var ok = await App.fetchRoadNetworkForExtent(_pendingDownloadExtent);
      if (ok) runTravelshed();
      // The reason is otherwise only in the global status line, which clears itself.
      else if (fs) setStatus((typeof App.featureServerLastError === "function" && App.featureServerLastError()) || "Local FeatureServer streets could not be loaded for this area.", "error");
      else if (cdot) setStatus((typeof App.cdotLastError === "function" && App.cdotLastError()) || "CDOT streets could not be loaded for this area.", "error");
      else if (tiles) setStatus((typeof App.walkTilesLastError === "function" && App.walkTilesLastError()) || "FLM tiles could not be loaded for this area.", "error");
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  // ---- Settings <-> inputs ----

  function readSettingsFromInputs() {
    var b1 = document.getElementById("tsBudget1");
    var b2 = document.getElementById("tsBudget2");
    var b3 = document.getElementById("tsBudget3");
    var budgets = [b1, b2, b3].map(function (el) {
      if (!el || el.value === "") return null;
      var v = parseFloat(el.value);
      return (Number.isFinite(v) && v > 0) ? v : null;
    }).filter(function (v) { return v != null; });
    if (budgets.length) _settings.budgets = budgets;

    var speed = document.getElementById("tsWalkSpeed");
    if (speed && +speed.value > 0) _settings.walkSpeedMph = +speed.value;

    var day = document.getElementById("tsDayType");
    if (day) _settings.dayType = day.value;

    var time = document.getElementById("tsTimeOfDay");
    if (time && time.value) _settings.timeOfDay = time.value;

    var maxWait = document.getElementById("tsMaxWait");
    if (maxWait && +maxWait.value >= 0) _settings.maxWaitMin = +maxWait.value;

    var penalty = document.getElementById("tsBoardPenalty");
    if (penalty && +penalty.value >= 0) _settings.boardPenaltyMin = +penalty.value;

    var spacing = document.getElementById("tsStopSpacing");
    if (spacing && +spacing.value > 0) _settings.stopSpacingMi = +spacing.value;

    var shedMode = document.getElementById("tsShedMode");
    if (shedMode && (shedMode.value === "transit" || shedMode.value === "door")) _settings.shedMode = shedMode.value;

    var accessWalk = document.getElementById("tsAccessWalk");
    if (accessWalk && +accessWalk.value > 0) _settings.maxAccessWalkMi = +accessWalk.value;

    var egressWalk = document.getElementById("tsEgressWalk");
    if (egressWalk && +egressWalk.value > 0) _settings.maxEgressWalkMi = +egressWalk.value;

    var transferWalk = document.getElementById("tsTransferWalk");
    if (transferWalk && +transferWalk.value > 0) _settings.maxTransferWalkMi = +transferWalk.value;

    var mode = document.getElementById("tsServiceMode");
    if (mode && (mode.value === "headway" || mode.value === "schedule")) _settings.serviceMode = mode.value;

    var wFrom = document.getElementById("tsWindowFrom");
    if (wFrom && wFrom.value) _settings.windowFrom = wFrom.value;
    var wTo = document.getElementById("tsWindowTo");
    if (wTo && wTo.value) _settings.windowTo = wTo.value;
    var step = document.getElementById("tsStepMin");
    if (step && +step.value >= 1) _settings.stepMin = Math.round(+step.value);
    var stat = document.getElementById("tsStatistic");
    if (stat && STAT_LABEL[stat.value]) _settings.statistic = stat.value;
    var hid = document.getElementById("tsIncludeHidden");
    if (hid) _settings.includeHidden = !!hid.checked;

    updateWalkCapInputsEnabled();

    if (App.cache && App.cache.save) App.cache.save();
  }

  // Snap tolerance is global state, not a module setting — write straight to
  // App.networkSettings and re-run the connector overlay. Shared with Walkshed.
  function onSnapTolChange() {
    var el = document.getElementById("tsSnapTol");
    if (!el || !(+el.value > 0)) return;
    if (App.networkSettings) App.networkSettings.snapToleranceFt = +el.value;
    if (App.cache && App.cache.save) App.cache.save();
    if (typeof App.refreshNetworkConnectors === "function") App.refreshNetworkConnectors();
    markStale();
  }

  // The three cap inputs are only meaningful in "transit" mode — gray them
  // out (but keep their values intact) while "door" mode is selected.
  function updateWalkCapInputsEnabled() {
    var enabled = isSchedule() || _settings.shedMode !== "door";
    ["tsAccessWalk", "tsEgressWalk", "tsTransferWalk"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.disabled = !enabled;
    });
  }

  function syncInputsFromSettings() {
    var budgets = _settings.budgets || [];
    var b1 = document.getElementById("tsBudget1");
    var b2 = document.getElementById("tsBudget2");
    var b3 = document.getElementById("tsBudget3");
    if (b1) b1.value = (budgets[0] != null) ? budgets[0] : "";
    if (b2) b2.value = (budgets[1] != null) ? budgets[1] : "";
    if (b3) b3.value = (budgets[2] != null) ? budgets[2] : "";

    var speed = document.getElementById("tsWalkSpeed");
    if (speed) speed.value = _settings.walkSpeedMph;

    var day = document.getElementById("tsDayType");
    if (day) day.value = _settings.dayType;

    var time = document.getElementById("tsTimeOfDay");
    if (time) time.value = _settings.timeOfDay;

    var maxWait = document.getElementById("tsMaxWait");
    if (maxWait) maxWait.value = _settings.maxWaitMin;

    var penalty = document.getElementById("tsBoardPenalty");
    if (penalty) penalty.value = _settings.boardPenaltyMin;

    var spacing = document.getElementById("tsStopSpacing");
    if (spacing) spacing.value = _settings.stopSpacingMi;


    // Snap tolerance reads the GLOBAL App.networkSettings, not _settings — see
    // onSnapTolChange() above.
    var snapTol = document.getElementById("tsSnapTol");
    if (snapTol && App.networkSettings) snapTol.value = App.networkSettings.snapToleranceFt;

    var shedMode = document.getElementById("tsShedMode");
    if (shedMode) shedMode.value = _settings.shedMode;

    var accessWalk = document.getElementById("tsAccessWalk");
    if (accessWalk) accessWalk.value = _settings.maxAccessWalkMi;

    var egressWalk = document.getElementById("tsEgressWalk");
    if (egressWalk) egressWalk.value = _settings.maxEgressWalkMi;

    var transferWalk = document.getElementById("tsTransferWalk");
    if (transferWalk) transferWalk.value = _settings.maxTransferWalkMi;

    var mode = document.getElementById("tsServiceMode");
    if (mode) mode.value = _settings.serviceMode;
    var wFrom = document.getElementById("tsWindowFrom");
    if (wFrom) wFrom.value = _settings.windowFrom;
    var wTo = document.getElementById("tsWindowTo");
    if (wTo) wTo.value = _settings.windowTo;
    var step = document.getElementById("tsStepMin");
    if (step) step.value = _settings.stepMin;
    var stat = document.getElementById("tsStatistic");
    if (stat) stat.value = _settings.statistic;
    var hid = document.getElementById("tsIncludeHidden");
    if (hid) hid.checked = !!_settings.includeHidden;

    applyServiceMode();
    if (App.syncWalkShapeInputs) App.syncWalkShapeInputs("ts");

    var originLabel = document.getElementById("tsOriginLabel");
    if (originLabel) originLabel.textContent = _origin ? (_origin[1].toFixed(5) + ", " + _origin[0].toFixed(5)) : "Not set";
    var clearBtn = document.getElementById("tsClearOriginBtn");
    if (clearBtn) clearBtn.style.display = _origin ? "" : "none";
  }

  // ---- Origin picker (probe pattern — a clicked map point, NOT an App.points feature) ----

  // Arm the one-shot picker while leaving the click-through popup open. The
  // shared App.drawMode makes editing/selection handlers (which already early-
  // return on any truthy drawMode) get out of the way, and shows a crosshair.
  function armOriginPicker() {
    App.drawMode = "ts-origin";
    if (App.map) App.map.getCanvas().style.cursor = "crosshair";
    App.setStatus("Click the map to set the travelshed origin (Esc to cancel)");
  }

  function disarmOriginPicker() {
    App.drawMode = null;
    if (App.map) App.map.getCanvas().style.cursor = "default";
  }

  // Drop/update the single origin marker (measure.js's createLabel/createVertexDot
  // pattern — a plain maplibregl.Marker, .remove()'d on clear/replace).
  function setOrigin(lng, lat) {
    _origin = [lng, lat];
    if (_originMarker) _originMarker.remove();
    _originMarker = new maplibregl.Marker({ color: "#7c3aed" }).setLngLat(_origin).addTo(App.map);
    disarmOriginPicker();
    syncInputsFromSettings();
    markStale();
    if (App.cache && App.cache.save) App.cache.save();
  }

  function clearOrigin() {
    if (_originMarker) { _originMarker.remove(); _originMarker = null; }
    _origin = null;
    syncInputsFromSettings(); // refresh the "Not set" label + hide the clear button
    markStale();
    if (App.cache && App.cache.save) App.cache.save();
  }

  // Map click handler + Escape-while-armed, registered ONCE (first popup open).
  // Both early-return unless this module's own drawMode value is active, so no
  // other file needs to change (editing/selection handlers already early-return
  // on any truthy App.drawMode — textboxes.js's _initDrawMode is the precedent).
  function initOriginPickerHandlers() {
    if (App.map) {
      App.map.on("click", function (e) {
        if (App.drawMode !== "ts-origin") return;
        setOrigin(e.lngLat.lng, e.lngLat.lat);
      });
    }
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      if (App.drawMode !== "ts-origin") return;
      disarmOriginPicker();
      App.setStatus("Ready");
    });
  }

  // ---- Rendering ----

  var TS_SOURCE     = "ts-travelshed";
  var TS_FILL_LAYER = "ts-travelshed-fill";
  var TS_LINE_LAYER = "ts-travelshed-line";
  // The outline has its own source so outline modes can change its data.
  var TS_LINE_SRC   = "ts-travelshed-line-src";
  var TS_FADE_ALPHA = [1, 0.6, 0.35];
  var _lastRings = [];   // rings from the last render, to rebuild outline geometry on a style change

  // 3-class Blues, innermost (band 0 = shortest budget) darkest. Resolved through
  // the layer color cascade; a missing layer-palettes.js degrades to the
  // hardcoded colors rather than throwing.
  function shedStyle() {
    return (typeof App.resolveShedStyle === "function") ? App.resolveShedStyle("transit-travelshed")
      : { outline: "none", widthPx: null, tone: "match", bandFade: false };
  }
  // kind: "fill" (band fade) | "line" (outline tone) | other = plain.
  function tsColorExpr(kind) {
    if (typeof window.LayerPalette === "undefined") {
      return ["match", ["get", "band"], 0, "#1d4ed8", 1, "#3b82f6", 2, "#93c5fd", "#93c5fd"];
    }
    var LP = window.LayerPalette;
    var colors = App.resolveLayerColors("transit-travelshed") || ["#1d4ed8", "#3b82f6", "#93c5fd"];
    var st = shedStyle();
    if (kind === "fill" && st.bandFade) {
      // Alpha baked into the color so it multiplies with the opacity slider.
      colors = colors.map(function (c, i) { return LP.withAlpha(c, TS_FADE_ALPHA[Math.min(i, TS_FADE_ALPHA.length - 1)]); });
    } else if (kind === "line") {
      if (st.tone === "dark") colors = colors.map(function (c) { return LP.shade(c, 0.35); });
      else if (st.tone === "white") return "#ffffff";
    }
    return LP.matchExpr("band", colors);
  }

  // Outline geometry: "merged" draws every band ring's edges (one origin set,
  // so the rings already are the merged per-band boundaries); otherwise empty
  // (the Layers panel owns visibility).
  function outlineFeatures(rings, features) {
    return shedStyle().outline === "merged" ? features : [];
  }

  // Re-applies paint properties from the current cascade without re-running
  // the analysis, so a palette change is instant. No-op when the layers
  // aren't currently on the map.
  function repaintTravelshedLayers() {
    fillTravelshedLegendColors();
    var map = App.map;
    if (!map || !map.getLayer(TS_FILL_LAYER)) return;
    var st = shedStyle();
    map.setPaintProperty(TS_FILL_LAYER, "fill-color", tsColorExpr("fill"));
    map.setPaintProperty(TS_LINE_LAYER, "line-color", tsColorExpr("line"));
    map.setPaintProperty(TS_LINE_LAYER, "line-width", st.widthPx || 1.5);
  }
  if (typeof App.registerLayerRepainter === "function") {
    App.registerLayerRepainter("transit-travelshed", function () {
      // Turning outlines on/off is a geometry change, not just paint.
      if (_lastRings.length && App.map && App.map.getSource(TS_LINE_SRC)) {
        App.map.getSource(TS_LINE_SRC).setData({ type: "FeatureCollection",
          features: outlineFeatures(_lastRings, ringFeatures(_lastRings)) });
      }
      repaintTravelshedLayers();
    });
  }

  function ringFeatures(rings) {
    var features = [];
    rings.forEach(function (r) {
      if (!r.ring) return;
      features.push({ type: "Feature", properties: { band: r.band, budgetMin: r.budgetMin }, geometry: r.ring.geometry });
    });
    return features;
  }

  function renderTravelshedLayers(rings) {
    var map = App.map;
    if (!map) return;
    _lastRings = rings;
    var features = ringFeatures(rings);
    var fc = { type: "FeatureCollection", features: features };
    var lineFc = { type: "FeatureCollection", features: outlineFeatures(rings, features) };

    if (!map.getSource(TS_SOURCE)) {
      map.addSource(TS_SOURCE, { type: "geojson", data: fc });
      map.addLayer({
        id: TS_FILL_LAYER, type: "fill", source: TS_SOURCE,
        paint: { "fill-color": tsColorExpr("fill"), "fill-opacity": 0.35 }
      });
      map.addSource(TS_LINE_SRC, { type: "geojson", data: lineFc });
      map.addLayer({
        id: TS_LINE_LAYER, type: "line", source: TS_LINE_SRC,
        layout: { "line-join": "round" },
        paint: { "line-color": tsColorExpr("line"), "line-width": shedStyle().widthPx || 1.5, "line-opacity": 0.9 }
      });
    } else {
      map.getSource(TS_SOURCE).setData(fc);
      if (map.getSource(TS_LINE_SRC)) map.getSource(TS_LINE_SRC).setData(lineFc);
      repaintTravelshedLayers(); // pick up a palette changed while results were on screen
    }
  }

  function clearTravelshedLayers() {
    var map = App.map;
    if (!map) return;
    _lastRings = [];
    if (map.getLayer(TS_LINE_LAYER)) map.removeLayer(TS_LINE_LAYER);
    if (map.getLayer(TS_FILL_LAYER)) map.removeLayer(TS_FILL_LAYER);
    if (map.getSource(TS_LINE_SRC))  map.removeSource(TS_LINE_SRC);
    if (map.getSource(TS_SOURCE))    map.removeSource(TS_SOURCE);
  }

  // Smallest band (band 0 = shortest budget) first, matching
  // App.resolveLayerColors("transit-travelshed")'s array order — no
  // reversal needed here, unlike TPI/Corridor Scoring's high-first legends.
  function fillTravelshedLegendColors() {
    var colors = (App.resolveLayerColors && App.resolveLayerColors("transit-travelshed")) ||
      ["#1d4ed8", "#3b82f6", "#93c5fd"];
    for (var i = 0; i < 3; i++) {
      var sw = document.getElementById("tsLegendSw" + i);
      var c = colors[i] || colors[colors.length - 1];
      if (sw) sw.style.background = (shedStyle().bandFade && window.LayerPalette)
        ? window.LayerPalette.withAlpha(c, TS_FADE_ALPHA[i]) : c;
    }
  }

  // Widget options (position/width/title) only apply at creation, so this is
  // safe to call on every run — an already-shown widget just becomes visible
  // again and we re-fill its labels either way.
  async function showLegend(budgets) {
    if (!App.popup || !App.popup.showFloatingWidget) return;
    await App.popup.showFloatingWidget("ts-legend", "projects/transit-travelshed-legend.html", {
      position: "bottom-left", width: 200, title: "Transit Travelshed"
    });
    fillTravelshedLegendColors();
    var note = document.getElementById("tsLegendNote");
    if (note) {
      note.textContent = isSchedule() ? "Walk \u2192 ride scheduled trips \u2192 walk, \u22642 transfers."
        : "Walk \u2192 wait \u2192 ride \u2192 walk, \u22641 transfer.";
    }
    for (var i = 0; i < 3; i++) {
      var row = document.getElementById("tsLegendRow" + i);
      var label = document.getElementById("tsLegendLabel" + i);
      if (!row) continue;
      if (i < budgets.length) {
        row.style.display = "";
        if (label) label.textContent = "≤ " + budgets[i] + " min";
      } else {
        row.style.display = "none";
      }
    }
  }

  // ---- Results + route detail + export ----

  function renderResults(result) {
    var container   = document.getElementById("tsResultsTable");
    var resultsWrap = document.getElementById("tsResults");
    var emptyState  = document.getElementById("tsEmptyState");
    if (!container || !resultsWrap) return;
    if (emptyState) emptyState.style.display = "none";
    resultsWrap.style.display = "";

    var M2_TO_MI2 = 3.861021585e-7;
    var M2_TO_KM2 = 1e-6;

    var sched = result.serviceMode === "schedule";
    var rows = "";
    result.bands.forEach(function (b) {
      var areaM2 = b.ring ? turf.area(b.ring) : 0;
      rows += "<tr><td>" + b.budgetMin + " min</td>" +
        "<td>" + (areaM2 * M2_TO_MI2).toFixed(3) + " mi&sup2;<span class='ws-sub'> / " +
          (areaM2 * M2_TO_KM2).toFixed(3) + " km&sup2;</span></td>" +
        (sched ? "" : "<td>" + b.nodeCount + "</td>") + "</tr>";
    });

    // Schedule runs have no per-stop flood cache, so the footer is just timing.
    if (sched) {
      container.innerHTML =
        '<table class="ts-table"><thead><tr><th>Budget</th><th>Area</th></tr></thead><tbody>' +
        rows + "</tbody></table>" +
        '<p class="tiny" style="margin-top:6px;color:var(--muted);">' + result.computeMs + " ms total &middot; routing " +
          result.schedule.routeMs + " ms</p>" +
        ((result.schedule.gridKmUsed && result.contourGridAskedKm && result.schedule.gridKmUsed > result.contourGridAskedKm * 1.001)
          ? '<p class="tiny" id="tsGridNote" style="margin-top:2px;color:var(--muted);">Grid coarsened to ' +
            Math.round(result.schedule.gridKmUsed * FT_PER_KM) + " ft for this size.</p>" : "") +
        connectionReportHTML() +
        coverageReportHTML();
      return;
    }

    container.innerHTML =
      '<table class="ts-table"><thead><tr><th>Budget</th><th>Area</th><th>Nodes</th></tr></thead><tbody>' +
      rows + "</tbody></table>" +
      '<p class="tiny" style="margin-top:6px;color:var(--muted);">' +
        result.computeMs + " ms &middot; " + result.floodStats.fresh + " flood(s) computed, " +
        result.floodStats.cached + " reused" +
        (result.offNetworkStopCount ? " &middot; " + result.offNetworkStopCount + " stop(s) off-network (skipped)" : "") +
      "</p>" +
      '<p class="tiny" style="margin-top:2px;color:var(--muted);">' +
        "snap " + result.floodStats.snapMs + " ms &middot; flood " + result.floodStats.floodMs + " ms" +
      "</p>" +
      // Grids coarsen on large (city-scale) travelsheds to stay under the cell cap.
      ((result.contourGridKm && result.contourGridAskedKm && result.contourGridKm > result.contourGridAskedKm * 1.001)
        ? '<p class="tiny" id="tsGridNote" style="margin-top:2px;color:var(--muted);">Grid coarsened to ' +
          Math.round(result.contourGridKm * FT_PER_KM) + " ft for this size.</p>"
        : "") +
      connectionReportHTML() +
      coverageReportHTML();
  }

  // Connection-report footer: only when at least one walk connector exists;
  // warning color (#b45309) when a connector end isn't joined to the network.
  // Same as Walkshed's footer line.
  function connectionReportHTML() {
    var summary = typeof App.getConnectorReportSummary === "function"
      ? App.getConnectorReportSummary() : null;
    if (!summary) return "";
    var color = summary.warn ? "#b45309" : "var(--muted)";
    return '<p class="tiny" style="margin-top:6px;color:' + color + ';">' +
      escapeHtml(summary.text) +
      (summary.detail ? "<br>" + escapeHtml(summary.detail) : "") +
      "</p>";
  }

  // Sidewalk coverage footer: only when a network is loaded — absent, not "0%",
  // when there isn't one. Same as Walkshed's footer line.
  function coverageReportHTML() {
    var summary = typeof App.getSidewalkCoverageSummary === "function"
      ? App.getSidewalkCoverageSummary() : null;
    if (!summary) return "";
    var color = summary.warn ? "#b45309" : "var(--muted)";
    return '<p class="tiny" style="margin-top:6px;color:' + color + ';">' +
      escapeHtml(summary.text) +
      (summary.detail ? "<br>" + escapeHtml(summary.detail) : "") +
      "</p>";
  }

  function renderRouteDetail(resolved) {
    var el = document.getElementById("tsRouteDetail");
    if (!el) return;
    var html = '<div class="ts-route-detail">';
    resolved.forEach(function (r) {
      html += '<div class="ts-route-detail-row">';
      html += '<div class="ts-route-detail-name">' + escapeHtml(r.name) + '</div>';
      if (r.excluded === "no-service") {
        html += '<div class="ts-route-detail-sub ts-route-detail-excluded">Excluded — no service at ' +
          escapeHtml(_settings.timeOfDay) + " on " + escapeHtml(_settings.dayType) + '.</div>';
      } else {
        var wait = Travelshed.initialWait(r.headwayMin, _settings.maxWaitMin, _settings.boardPenaltyMin);
        var stopsLabel = (r.stopSource === "real")
          ? ("real (" + r.stops.length + ")")
          : ("sampled (" + r.stops.length + " @ " + _settings.stopSpacingMi + " mi)");
        var dirLabel = (r.mode === "both") ? "both directions" : (r.loop ? "loop (wraps around)" : "one-way, drawn order");
        html += '<div class="ts-route-detail-sub">' +
          "Band: " + escapeHtml(r.bandLabel) +
          " &middot; Wait: min(H/2, " + _settings.maxWaitMin + ") + " + _settings.boardPenaltyMin +
            " = " + wait.toFixed(1) + " min" +
          " &middot; Stops: " + stopsLabel +
          " &middot; Direction: " + dirLabel +
          (r.loop ? (" (cycle " + r.loop.cycleMin.toFixed(1) + " min)") : "") +
          "</div>";
      }
      html += "</div>";
    });
    html += "</div>";
    html += '<p class="tiny" style="margin-top:6px;color:var(--muted);">' +
      (_settings.shedMode === "door"
        ? "Door-to-door — walk uncapped."
        : "Walk caps: access " + _settings.maxAccessWalkMi + " mi &middot; egress " + _settings.maxEgressWalkMi +
          " mi &middot; transfer " + _settings.maxTransferWalkMi + " mi") +
      "</p>";
    el.innerHTML = html;
  }

  function fmtMiles(mi) {
    return mi === 0.25 ? "\u00bc" : mi === 0.5 ? "\u00bd" : mi === 0.75 ? "\u00be" : String(mi);
  }

  // Summary of a schedule run in the results column: what was sampled, what the network held, and the
  // assumptions the walk legs rest on.
  function renderScheduleDetail(result) {
    var el = document.getElementById("tsRouteDetail");
    if (!el) return;
    var r = result.schedule, q = result.sched;
    var html = '<div class="ts-route-detail">';
    html += '<div class="ts-route-detail-row"><div class="ts-route-detail-name">' +
      r.departures + " departures " + escapeHtml(q.from) + "\u2013" + escapeHtml(q.to) + " every " + q.stepMin + " min \u00b7 " +
      escapeHtml(STAT_LABEL[q.statistic] || q.statistic) + " \u00b7 " + r.stopsReached + " stops within reach \u00b7 " +
      r.accessStops + " stops within walk of the origin</div>";
    html += '<div class="ts-route-detail-sub">' +
      (r.date ? "Analysis date " + escapeHtml(isoDate(r.date)) + " (" + escapeHtml(r.dayType) + ")"
              : "No GTFS feed: drawn Services only (" + escapeHtml(r.dayType) + " bands)") +
      " &middot; " + r.gtfsTrips + " GTFS trips, " + r.proposalTrips + " drawn trips</div></div>";
    (r.notes || []).forEach(function (n) {
      html += '<div class="ts-route-detail-row"><div class="ts-route-detail-sub">' + escapeHtml(n) + "</div></div>";
    });
    if (r.egressUnsnapped > 0) {
      html += '<div class="ts-route-detail-row"><div class="ts-route-detail-sub">' + r.egressUnsnapped +
        " reached stops are beyond the loaded streets, so no walk is drawn from them.</div></div>";
    }
    var skipped = r.proposalsSkipped || [];
    if (skipped.length) {
      html += '<div class="ts-route-detail-row"><div class="ts-route-detail-sub ts-route-detail-excluded">Skipped drawn Services: ' +
        skipped.map(function (k) { return escapeHtml((k.name || k.key) + " (" + k.reason + ")"); }).join(", ") + "</div></div>";
    }
    html += "</div>";
    html += '<p class="tiny" style="margin-top:6px;color:var(--muted);">Transfers: walk up to ' + fmtMiles(q.transferMi) +
      " mi, straight line &times; 1.3. Walk caps: access " + fmtMiles(q.accessMi) + " mi &middot; egress " + fmtMiles(q.egressMi) + " mi.</p>";
    el.innerHTML = html;
  }

  function exportGeoJSON() {
    if (!_lastResult) return;
    var features = [];
    _lastResult.bands.forEach(function (b) {
      if (!b.ring) return;
      features.push({
        type: "Feature",
        properties: { band: b.band, budgetMin: b.budgetMin, areaM2: turf.area(b.ring), nodeCount: b.nodeCount == null ? null : b.nodeCount },
        geometry: b.ring.geometry
      });
    });
    features.push({
      type: "Feature",
      properties: { kind: "origin" },
      geometry: { type: "Point", coordinates: _lastResult.origin }
    });

    var sched = _lastResult.serviceMode === "schedule";
    var scheduleMeta = sched ? {
      serviceMode: "schedule",
      window: _lastResult.sched.from + "-" + _lastResult.sched.to,
      stepMin: _lastResult.sched.stepMin,
      statistic: _lastResult.sched.statistic,
      departures: _lastResult.schedule.departures,
      analysisDate: _lastResult.schedule.date || null,
      dayType: _lastResult.schedule.dayType,
      includeHidden: _lastResult.sched.includeHidden,
      budgets: _lastResult.budgets,
      walkSpeedMph: _lastResult.sched.walkMph,
      maxAccessWalkMi: _lastResult.sched.accessMi,
      maxEgressWalkMi: _lastResult.sched.egressMi,
      maxTransferWalkMi: _lastResult.sched.transferMi
    } : { serviceMode: "headway" };
    var fc = {
      type: "FeatureCollection",
      metadata: sched ? Object.assign({
        generator: "micro-analysis-tool transit-travelshed",
        generated: new Date().toISOString(),
        networkEpoch: (typeof App.roadNetworkEpoch === "function") ? App.roadNetworkEpoch() : null
      }, scheduleMeta) : {
        generator: "micro-analysis-tool transit-travelshed",
        generated: new Date().toISOString(),
        serviceMode: scheduleMeta.serviceMode,
        waitModel: "initial=min(headway/2," + _settings.maxWaitMin + ")+" + _settings.boardPenaltyMin +
          "; transfer=headway/2+" + _settings.boardPenaltyMin,
        budgets: _lastResult.budgets,
        dayType: _settings.dayType,
        timeOfDay: _settings.timeOfDay,
        stopSpacingMi: _settings.stopSpacingMi,
        shedMode: _settings.shedMode,
        maxAccessWalkMi: _settings.maxAccessWalkMi,
        maxEgressWalkMi: _settings.maxEgressWalkMi,
        maxTransferWalkMi: _settings.maxTransferWalkMi,
        networkEpoch: (typeof App.roadNetworkEpoch === "function") ? App.roadNetworkEpoch() : null
      },
      features: features
    };
    _triggerDownload(JSON.stringify(fc, null, 2), "application/geo+json", "transit-travelshed-" + _dateStamp() + ".geojson");
  }

  // ---- Orchestration ----

  // Checks that the loaded streets cover the analysis area and offers the download when they don't.
  // Returns "go", "stop" (the reason is in the coverage warning) or "rerun" (a stored network covering
  // the area was just restored).
  async function coverageGate(requiredExtent, afterRestore) {
    _pendingDownloadExtent = requiredExtent;
    var netLoaded = App.roadNetworkLoaded && App.roadNetworkLoaded();
    var downloadedExtent = App.getRoadDownloadExtent ? App.getRoadDownloadExtent() : null;
    // Before offering a download, look for a stored network that covers this
    // area (e.g. one the user only removed from the map).
    if (afterRestore !== true && requiredExtent && typeof App.restoreNetworkCovering === "function" &&
        (!netLoaded || (downloadedExtent && !networkCovers(requiredExtent)))) {
      if (await App.restoreNetworkCovering(requiredExtent)) {
        if (typeof App.notifyProject === "function") App.notifyProject();
        return "rerun";
      }
    }
    if (!netLoaded) {
      setCoverageWarn("No street network loaded.");
      showDownloadBtn(true);
      return "stop";
    }
    if (downloadedExtent === null) {
      // File-imported network — extent unknown. Soft warning; proceed anyway.
      setCoverageWarn("Imported network — can't verify it covers this analysis; results near the edge may be clipped.");
      showDownloadBtn(false);
    } else if (requiredExtent && !networkCovers(requiredExtent)) {
      setCoverageWarn(fsActive() ? "Loaded Local FeatureServer streets don't cover this analysis area."
        : cdotActive() ? "Loaded CDOT streets don't cover this analysis area."
        : tilesActive() ? "Loaded FLM tiles don't cover this analysis area." : "Loaded streets don't cover this analysis area.");
      showDownloadBtn(true);
      return "stop";
    } else {
      setCoverageWarn(typeof App.walkTilesExtentBeyondPrepared === "function" &&
        App.walkTilesExtentBeyondPrepared(requiredExtent)
        ? "Part of this analysis area is outside the prepared FLM area \u2014 results may be clipped there." : null);
      showDownloadBtn(false);
    }
    return "go";
  }


  // Ring differencing largest-first so the innermost band stays solid; a
  // turf.difference failure falls back to the un-differenced polygon for
  // that band rather than discarding the run.
  function buildRings(polys) {
    var rings = [];
    for (var ri = polys.length - 1; ri >= 0; ri--) {
      var band = polys[ri];
      var ringPoly = band.polygon;
      if (ringPoly && ri > 0 && polys[ri - 1].polygon) {
        try {
          var diffed = turf.difference(ringPoly, polys[ri - 1].polygon);
          if (diffed) ringPoly = diffed;
        } catch (e) { /* fall back to the un-differenced polygon for this band */ }
      }
      if (ringPoly) {
        ringPoly.properties = ringPoly.properties || {};
        ringPoly.properties.band = ri;
        ringPoly.properties.budgetMin = band.budgetMin;
      }
      rings.unshift({ band: ri, budgetMin: band.budgetMin, ring: ringPoly, nodeCount: band.nodeCount });
    }
    return rings;
  }


  // Schedule mode: the loaded GTFS feed and drawn Services as timetables, sampled over the departure
  // window (App.computeScheduleTravelshed). Bands are drawn exactly like the headway mode's.
  async function runScheduleTravelshed(budgets, afterRestore) {
    var fromMin = Travelshed.parseHHMMtoMin(_settings.windowFrom);
    var toMin = Travelshed.parseHHMMtoMin(_settings.windowTo);
    // A window ending at or before its start runs past midnight (23:00–01:00); the network keeps GTFS's
    // after-midnight times above 24:00, so later departures still find those trips.
    if (fromMin != null && toMin != null && toMin < fromMin) toMin += 1440;
    if (fromMin == null || toMin == null || toMin <= fromMin) {
      setStatus("Set a departure window that ends after it starts.", "error");
      return;
    }
    var maxBudgetMin = budgets[budgets.length - 1];

    // The origin's access circle plus the drawn lines; GTFS stops far from both depend on what is loaded.
    var feats = [];
    (App.routes || []).concat(App.lines || []).forEach(function (f) {
      if (f && (_settings.includeHidden || !(f.properties && f.properties.hidden))) feats.push({ feature: f });
    });
    var requiredExtent = computeRequiredExtent(_origin, feats, maxBudgetMin, _settings.walkSpeedMph, "transit",
      _settings.maxAccessWalkMi, Math.max(_settings.maxEgressWalkMi, _settings.maxTransferWalkMi));
    var gate = await coverageGate(requiredExtent, afterRestore);
    if (gate === "rerun") return runTravelshed(true);
    if (gate === "stop") return;

    var sched = {
      from: _settings.windowFrom, to: _settings.windowTo, stepMin: _settings.stepMin, statistic: _settings.statistic,
      includeHidden: _settings.includeHidden, walkMph: _settings.walkSpeedMph, accessMi: _settings.maxAccessWalkMi,
      egressMi: _settings.maxEgressWalkMi, transferMi: _settings.maxTransferWalkMi
    };
    var snapshotFeed = feedId();
    var snapshotOrigin = _origin.slice();

    _running = true;
    var t0 = Date.now();
    var runBtn = document.getElementById("tsRunBtn");
    if (runBtn) runBtn.disabled = true;
    try {
      var res;
      try {
        res = await App.computeScheduleTravelshed({
          origin: snapshotOrigin, budgetsMin: budgets, fromSec: fromMin * 60, toSec: toMin * 60,
          stepSec: sched.stepMin * 60, statistic: sched.statistic, walkMph: sched.walkMph,
          accessMi: sched.accessMi, egressMi: sched.egressMi, transferMi: sched.transferMi,
          includeHidden: sched.includeHidden,
          onProgress: function (text) { setStatus(text, "running"); }
        });
      } catch (e) {
        setStatus(e && e.message ? e.message : String(e), "error");
        return;
      }

      setStatus("Building isochrones…", "running");
      await new Promise(function (r) { setTimeout(r, 0); });
      var rings = buildRings(budgets.map(function (B, k) {
        return { budgetMin: B, polygon: res.bands[k] || null, nodeCount: null };
      }));
      var shapeOpt = App.walkShapeFor();
      _lastResult = {
        serviceMode: "schedule",
        origin: snapshotOrigin,
        budgets: budgets,
        bands: rings,
        resolved: [],
        schedule: res,
        sched: sched,
        feedId: snapshotFeed,
        offNetworkStopCount: 0,
        floodStats: { fresh: 0, cached: 0, snapMs: 0, floodMs: 0 },
        computeMs: Date.now() - t0,
        contourGridAskedKm: window.WalkShape.scaledGridKm(shapeOpt.gridKm,
          budgets[budgets.length - 1] * _settings.walkSpeedMph * KM_PER_MILE / 60 / 1.25)
      };
      _stale = false;

      renderTravelshedLayers(rings);
      renderResults(_lastResult);
      renderScheduleDetail(_lastResult);
      await showLegend(budgets);
      setExportEnabled(true);
      if (res.accessStops === 0) {
        setStatus("No stops within walking distance of the origin." + streetsSuffix(), "");
      } else {
        var drawn = rings.filter(function (r) { return r.ring; }).length;
        setStatus("Calculated travelshed — " + drawn + " band(s), " + res.stopsReached + " stops reached." + streetsSuffix(), "done");
      }
      renderInputs(true);
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");
    } finally {
      _running = false;
      if (runBtn) runBtn.disabled = false;
    }
  }

  // `afterRestore` marks the re-run after a stored-network restore, so a
  // restore that still doesn't pass the coverage check can't loop.
  async function runTravelshed(afterRestore) {
    if (_running) return;

    readSettingsFromInputs();

    if (!_origin) { setStatus("Pick an origin on the map first.", "error"); return; }

    var budgets = (_settings.budgets || []).filter(function (v) { return Number.isFinite(v) && v > 0; });
    budgets = Array.from(new Set(budgets)).sort(function (a, b) { return a - b; });
    if (!budgets.length) { setStatus("Enter at least one time budget.", "error"); return; }

    if (isSchedule()) return runScheduleTravelshed(budgets, afterRestore);

    var filter = getSelectedRouteFilter();
    if (!filter.routeIndices.length && !filter.lineIndices.length) {
      setStatus("Select at least one route or line.", "error");
      return;
    }

    var maxBudgetMin = budgets[budgets.length - 1];

    // Prompt-to-download extent check. Computed against the RAW selected
    // geometries (not resolveRoutes' band-filtered output) since it only needs
    // shapes, not schedules.
    var selectedFeatures = [];
    filter.routeIndices.forEach(function (idx) { if (App.routes[idx]) selectedFeatures.push({ feature: App.routes[idx] }); });
    filter.lineIndices.forEach(function (idx) { if (App.lines[idx]) selectedFeatures.push({ feature: App.lines[idx] }); });
    var stopCapMi = Math.max(_settings.maxEgressWalkMi, _settings.maxTransferWalkMi);
    var requiredExtent = computeRequiredExtent(_origin, selectedFeatures, maxBudgetMin, _settings.walkSpeedMph,
      _settings.shedMode, _settings.maxAccessWalkMi, stopCapMi);
    _pendingDownloadExtent = requiredExtent;

    var gate = await coverageGate(requiredExtent, afterRestore);
    if (gate === "rerun") return runTravelshed(true);
    if (gate === "stop") return;

    var walkSpeedKmh = _settings.walkSpeedMph * KM_PER_MILE;
    var budgetKm = walkSpeedKmh * (maxBudgetMin / 60);

    // Flood budgets: "transit" mode floods only as far as the relevant walk
    // cap (never past the full budget either); "door" mode floods at the full
    // max-budget radius. One stop flood must serve
    // both egress merging and transfer walks, so it uses the LARGER of the
    // two caps.
    var isTransitMode = _settings.shedMode !== "door";
    var accessCapKm = _settings.maxAccessWalkMi * KM_PER_MILE;
    var egressCapKm = _settings.maxEgressWalkMi * KM_PER_MILE;
    var transferCapKm = _settings.maxTransferWalkMi * KM_PER_MILE;
    var accessCapMin = (_settings.maxAccessWalkMi / _settings.walkSpeedMph) * 60;
    var egressCapMin = (_settings.maxEgressWalkMi / _settings.walkSpeedMph) * 60;
    var transferCapMin = (_settings.maxTransferWalkMi / _settings.walkSpeedMph) * 60;
    var originFloodKm = isTransitMode ? Math.min(budgetKm, accessCapKm) : budgetKm;
    var stopFloodKm = isTransitMode ? Math.min(budgetKm, Math.max(egressCapKm, transferCapKm)) : budgetKm;

    var analysisMin = Travelshed.parseHHMMtoMin(_settings.timeOfDay);
    if (analysisMin == null) analysisMin = 480; // 08:00 fallback

    _running = true;
    var t0 = Date.now();
    var runBtn = document.getElementById("tsRunBtn");
    if (runBtn) runBtn.disabled = true;

    try {
      setStatus("Resolving routes…", "running");
      var resolved = resolveRoutes(filter, _settings.dayType, analysisMin, _settings.stopSpacingMi);
      var active = resolved.filter(function (r) { return !r.excluded; });

      if (!active.length) {
        setStatus("No selected route has service at " + _settings.timeOfDay + ".", "error");
        renderRouteDetail(resolved);
        return;
      }

      setStatus("Walking from origin…", "running");
      await new Promise(function (r) { setTimeout(r, 0); });
      var originFlood = App.computeWalkCostMap ? App.computeWalkCostMap(_origin, originFloodKm) : null;
      if (!originFlood) {
        setStatus("Origin is more than 0.5 km from a loaded street.", "error");
        return;
      }
      var originCost = {};
      originFlood.distMap.forEach(function (d, k) { originCost[k] = d; });

      // Union of all stops across active routes, keyed by stopKey (a real stop
      // shared by two routes is only flooded once).
      var stopsByKey = {};
      active.forEach(function (r) {
        r.stops.forEach(function (s) { if (!stopsByKey[s.stopKey]) stopsByKey[s.stopKey] = s; });
      });

      var floodStats = await ensureFloods(stopsByKey, stopFloodKm, function (done, total) {
        setStatus("Walking from stop " + done + "/" + total + "…", "running");
      });
      // Roll the origin flood's own snap/flood split into the totals so the
      // diagnostic below covers every network query this run made, not just
      // the per-stop ones.
      floodStats.snapMs += originFlood.snapMs || 0;
      floodStats.floodMs += originFlood.floodMs || 0;
      // Snap vs. flood timing, logged (not just shown in the footer) so a slow
      // run can be diagnosed on a real network without re-running with dev
      // tools open. Snapping once dominated on city-scale networks; see the
      // grid-accelerated snapToNetwork() in road-network.js.
      console.log("[transit-travelshed] snap " + floodStats.snapMs + " ms, flood " + floodStats.floodMs +
        " ms, across " + floodStats.fresh + " fresh + " + floodStats.cached + " cached flood(s)");

      // Assemble the pure-engine input from cached floods; stops that snapped
      // off-network (cached as null) are skipped and counted.
      var epoch = (typeof App.roadNetworkEpoch === "function") ? App.roadNetworkEpoch() : 0;
      var offNetworkStopCount = 0;
      var stopCosts = {};
      Object.keys(stopsByKey).forEach(function (k) {
        var entry = _floodCache.get(floodCacheKey(k, epoch, stopFloodKm));
        if (entry) stopCosts[k] = entry.cost;
      });

      var engineRoutes = [];
      active.forEach(function (r) {
        var stops = [];
        r.stops.forEach(function (s) {
          var entry = _floodCache.get(floodCacheKey(s.stopKey, epoch, stopFloodKm));
          if (!entry) { offNetworkStopCount++; return; }
          stops.push({ stopKey: s.stopKey, rideMin: s.rideMin, access: entry.access });
        });
        if (!stops.length) return; // every stop on this route was off-network
        engineRoutes.push({ routeId: r.routeId, mode: r.mode, loop: r.loop, headwayMin: r.headwayMin, stops: stops });
      });

      setStatus("Computing arrival times…", "running");
      await new Promise(function (r) { setTimeout(r, 0); });

      var engineResult = Travelshed.computeArrivalTimes({
        budgetMin: maxBudgetMin,
        walkSpeedKmh: walkSpeedKmh,
        maxInitialWaitMin: _settings.maxWaitMin,
        boardingPenaltyMin: _settings.boardPenaltyMin,
        transferCap: TRANSFER_CAP,
        accessMaxMin: isTransitMode ? accessCapMin : null,
        transferMaxMin: isTransitMode ? transferCapMin : null,
        egressMaxMin: isTransitMode ? egressCapMin : null,
        originCost: originCost,
        routes: engineRoutes,
        stopCosts: stopCosts
      });

      // bandNodeSets drives only the per-band node counts in the results
      // table, not geometry (see below).
      var bandSets = Travelshed.bandNodeSets(engineResult.nodeTimes, budgets);

      setStatus("Building isochrones…", "running");
      await new Promise(function (r) { setTimeout(r, 0); });

      // One travel-time surface from the engine's per-node arrival minutes
      // (already the fastest path, with access/egress walk caps applied),
      // traced at every budget. Only segments with BOTH
      // ends reached are sampled: extending past a node that sits at a walk
      // cap would walk beyond the cap. Disjoint clusters stay disjoint because
      // grid points beyond offStreetKm of every sample are unreachable. (This
      // replaced a per-cluster concave-hull union; see
      // docs/archive/walkshed-simplified-shape.md.)
      var walkMinPerKm = 60 / walkSpeedKmh;
      var shapeOpt = App.walkShapeFor();
      var tsGridKm = window.WalkShape.scaledGridKm(shapeOpt.gridKm, maxBudgetMin / 15);
      var cRes = window.WalkShape.contour(
        App.contourSamples(engineResult.nodeTimes, maxBudgetMin, tsGridKm * window.WalkShape.SAMPLE_STEP_CELLS, walkMinPerKm, false),
        budgets,
        { gridKm: tsGridKm, offStreetKm: shapeOpt.offStreetKm, costPerKm: walkMinPerKm,
          holeAcres: shapeOpt.holeAcres, roundKm: shapeOpt.roundKm });
      var contourGridKm = cRes.gridKmUsed, contourGridPlannedKm = cRes.gridKmPlanned;
      var polys = budgets.map(function (B, k) {
        return { budgetMin: B, polygon: cRes.bands[k], nodeCount: bandSets[k].nodeKeys.length };
      });

      var rings = buildRings(polys);

      _lastResult = {
        origin: _origin.slice(),
        budgets: budgets,
        bands: rings,
        resolved: resolved,
        offNetworkStopCount: offNetworkStopCount,
        floodStats: floodStats,
        computeMs: Date.now() - t0,
        contourGridKm: contourGridKm,
        contourGridAskedKm: contourGridPlannedKm
      };
      _stale = false;

      renderTravelshedLayers(rings);
      renderResults(_lastResult);
      renderRouteDetail(resolved);
      await showLegend(budgets);
      setExportEnabled(true);
      var renderedBands = rings.filter(function (r) { return r.ring; }).length;
      setStatus("Calculated travelshed — " + renderedBands + " band(s), " +
        engineResult.stats.nodesReached + " nodes reached." + streetsSuffix(), "done");
      // Collapse only on success — a run that bailed out (no origin, no
      // coverage, no active band) leaves the inputs open where they're needed.
      renderInputs(true);
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");
    } finally {
      _running = false;
      if (runBtn) runBtn.disabled = false;
    }
  }

  // ---- Lifecycle ----

  function init(core) {
    if (_initialized) return;
    _initialized = true;

    syncInputsFromSettings();
    initOriginPickerHandlers();

    var pickBtn = document.getElementById("tsPickOriginBtn");
    if (pickBtn) pickBtn.addEventListener("click", armOriginPicker);

    var clearOriginBtn = document.getElementById("tsClearOriginBtn");
    if (clearOriginBtn) clearOriginBtn.addEventListener("click", clearOrigin);

    ["tsBudget1", "tsBudget2", "tsBudget3", "tsWalkSpeed", "tsDayType", "tsTimeOfDay",
     "tsMaxWait", "tsBoardPenalty", "tsStopSpacing",
     "tsShedMode", "tsAccessWalk", "tsEgressWalk", "tsTransferWalk",
     "tsWindowFrom", "tsWindowTo", "tsStepMin", "tsStatistic", "tsIncludeHidden"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("change", function () { readSettingsFromInputs(); markStale(); });
    });

    var modeEl = document.getElementById("tsServiceMode");
    if (modeEl) modeEl.addEventListener("change", function () {
      readSettingsFromInputs();
      applyServiceMode();
      markStale();
      if (!_lastResult) showEmpty();
    });

    // Opened panels follow the GTFS analysis date; a reloaded feed fires it too.
    if (App.gtfsAnalysisDate && typeof App.gtfsAnalysisDate.onChange === "function") {
      App.gtfsAnalysisDate.onChange(scheduleSourceChanged);
    }

    if (App.wireWalkShapeInputs) App.wireWalkShapeInputs("ts");

    var snapEl = document.getElementById("tsSnapTol");
    if (snapEl) snapEl.addEventListener("change", onSnapTolChange);

    var waitBtn = document.getElementById("tsWaitInfoBtn");
    var waitText = document.getElementById("tsWaitInfoText");
    if (waitBtn && waitText) {
      waitBtn.addEventListener("click", function () {
        waitText.style.display = (waitText.style.display === "none") ? "" : "none";
      });
    }

    var walkCapsBtn = document.getElementById("tsWalkCapsInfoBtn");
    var walkCapsText = document.getElementById("tsWalkCapsInfoText");
    if (walkCapsBtn && walkCapsText) {
      walkCapsBtn.addEventListener("click", function () {
        walkCapsText.style.display = (walkCapsText.style.display === "none") ? "" : "none";
      });
    }

    var selectAll = document.getElementById("tsRouteSelectAll");
    if (selectAll) {
      selectAll.addEventListener("click", function (e) {
        e.preventDefault();
        document.querySelectorAll("#tsRouteList input[type=checkbox]").forEach(function (cb) { cb.checked = true; });
        markStale();
      });
    }
    var selectNone = document.getElementById("tsRouteSelectNone");
    if (selectNone) {
      selectNone.addEventListener("click", function (e) {
        e.preventDefault();
        document.querySelectorAll("#tsRouteList input[type=checkbox]").forEach(function (cb) { cb.checked = false; });
        markStale();
      });
    }

    var runBtn = document.getElementById("tsRunBtn");
    if (runBtn) runBtn.addEventListener("click", runTravelshed);

    var exportBtn = document.getElementById("tsExportBtn");
    if (exportBtn) exportBtn.addEventListener("click", exportGeoJSON);

    var downloadBtn = document.getElementById("tsDownloadBtn");
    if (downloadBtn) downloadBtn.addEventListener("click", downloadNetworkForPendingExtent);
  }

  function onOpen(core) {
    syncInputsFromSettings();
    buildRouteChecklist();
    if (_savedSelectedRouteIds) applySelections(_savedSelectedRouteIds);
    refreshNetWarn();
    if (_lastResult && _lastResult.serviceMode === "schedule" && _lastResult.feedId !== feedId()) _stale = true;
    renderInputs(_lastResult ? undefined : false);
    if (_lastResult) {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");
      renderResults(_lastResult);
      if (_lastResult.serviceMode === "schedule") renderScheduleDetail(_lastResult);
      else renderRouteDetail(_lastResult.resolved);
      setExportEnabled(!_stale);
      if (_stale) showStale(); else setStatus("", "");
    } else {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
      setExportEnabled(false);
      showEmpty();
    }
  }

  function onClose(core) { /* state persists in closure */ }

  // Clears everything: layers before sources (clearTravelshedLayers
  // already orders line->fill->source), the legend widget, the origin marker,
  // disarming the picker if it was left armed, and any pending download-offer
  // state — nothing from an in-progress or completed run should survive Clear.
  function clearAll() {
    clearTravelshedLayers();
    if (App.popup && App.popup.hideFloatingWidget) App.popup.hideFloatingWidget("ts-legend");
    if (_originMarker) { _originMarker.remove(); _originMarker = null; }
    _origin = null;
    if (App.drawMode === "ts-origin") disarmOriginPicker();
    _pendingDownloadExtent = null;
    _lastResult = null;
    _stale = false;
    if (isPopupVisible()) {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
      renderInputs(false);
      var resultsEl = document.getElementById("tsResults");
      if (resultsEl) resultsEl.style.display = "none";
      setExportEnabled(false);
      setCoverageWarn(null);
      showDownloadBtn(false);
      syncInputsFromSettings(); // refresh the origin label back to "Not set"
      showEmpty();
    }
  }

  if (typeof App.onWalkShapeChange === "function") App.onWalkShapeChange(function () { markStale(); });

  async function update(core) {
    var noFeatures = (App.routes || []).length === 0 && (App.lines || []).length === 0;
    // A schedule result can rest on the GTFS feed alone, so only a headway result needs drawn features.
    if (_lastResult && noFeatures && _lastResult.serviceMode !== "schedule") clearAll();
    if (!isPopupVisible()) return;
    buildRouteChecklist();
    refreshNetWarn();
    refreshDateLine();
    if (_lastResult) markStale();
  }

  // ---- Session persistence (settings only — polygons recompute cheaply and ----
  // ---- the road network isn't persisted anyway) ----

  function collect() {
    var budgets = _settings.budgets || [];
    return {
      v: SETTINGS_VERSION,
      origin: _origin ? _origin.slice() : null,
      budgets: [budgets[0] != null ? budgets[0] : null, budgets[1] != null ? budgets[1] : null, budgets[2] != null ? budgets[2] : null],
      walkSpeedMph: _settings.walkSpeedMph,
      dayType: _settings.dayType,
      timeOfDay: _settings.timeOfDay,
      maxWaitMin: _settings.maxWaitMin,
      boardPenaltyMin: _settings.boardPenaltyMin,
      stopSpacingMi: _settings.stopSpacingMi,
      shedMode: _settings.shedMode,
      maxAccessWalkMi: _settings.maxAccessWalkMi,
      maxEgressWalkMi: _settings.maxEgressWalkMi,
      maxTransferWalkMi: _settings.maxTransferWalkMi,
      selectedRouteIds: collectSelectedRouteIds(),
      serviceMode: _settings.serviceMode,
      windowFrom: _settings.windowFrom,
      windowTo: _settings.windowTo,
      stepMin: _settings.stepMin,
      statistic: _settings.statistic,
      includeHidden: _settings.includeHidden
    };
  }

  // Restores inputs and re-places the origin marker. Results stay empty (and
  // export disabled) until a fresh run, since geometry is not persisted. v1
  // payloads lack shedMode/cap fields; the DEFAULT_SETTINGS values already in
  // _settings cover them, so no migration is needed.
  function apply(data) {
    if (!data) return;

    if (Array.isArray(data.origin) && data.origin.length === 2) {
      _origin = data.origin.slice();
      if (_originMarker) _originMarker.remove();
      _originMarker = new maplibregl.Marker({ color: "#7c3aed" }).setLngLat(_origin).addTo(App.map);
    }

    if (Array.isArray(data.budgets)) {
      var restored = data.budgets.filter(function (v) { return v != null && Number.isFinite(+v) && +v > 0; }).map(Number);
      if (restored.length) _settings.budgets = restored;
    }
    if (+data.walkSpeedMph > 0) _settings.walkSpeedMph = +data.walkSpeedMph;
    if (data.dayType) _settings.dayType = data.dayType;
    if (data.timeOfDay) _settings.timeOfDay = data.timeOfDay;
    if (+data.maxWaitMin >= 0) _settings.maxWaitMin = +data.maxWaitMin;
    if (+data.boardPenaltyMin >= 0) _settings.boardPenaltyMin = +data.boardPenaltyMin;
    if (+data.stopSpacingMi > 0) _settings.stopSpacingMi = +data.stopSpacingMi;
    if (data.shedMode === "transit" || data.shedMode === "door") _settings.shedMode = data.shedMode;
    if (+data.maxAccessWalkMi > 0) _settings.maxAccessWalkMi = +data.maxAccessWalkMi;
    if (+data.maxEgressWalkMi > 0) _settings.maxEgressWalkMi = +data.maxEgressWalkMi;
    if (+data.maxTransferWalkMi > 0) _settings.maxTransferWalkMi = +data.maxTransferWalkMi;

    // v1/v2 sessions predate schedule mode and keep the headway behavior they were saved with.
    var v3 = +data.v >= 3;
    _settings.serviceMode = (v3 && data.serviceMode === "schedule") ? "schedule" : "headway";
    if (v3) {
      if (/^\d{1,2}:\d{2}$/.test(String(data.windowFrom || ""))) _settings.windowFrom = data.windowFrom;
      if (/^\d{1,2}:\d{2}$/.test(String(data.windowTo || ""))) _settings.windowTo = data.windowTo;
      if (+data.stepMin >= 1) _settings.stepMin = Math.round(+data.stepMin);
      if (STAT_LABEL[data.statistic]) _settings.statistic = data.statistic;
      _settings.includeHidden = !!data.includeHidden;
    }

    _savedSelectedRouteIds = Array.isArray(data.selectedRouteIds) ? data.selectedRouteIds : null;
  }

  // ---- Register ----

  App.registerModule({
    id:         "transit-travelshed",
    menuGroup: "access",          // Analysis menu heading (app.js ANALYSIS_GROUPS)
    name:       "Transit Travelshed",
    enabled:    true,
    popupWidth: 940,
    // One width for both modes, under the 620px @container breakpoint, so the
    // panel stays stacked and never resizes on run (see buffer-summary.js).
    panelWidths: { setup: 600, results: 600 },
    popupHTML:  "projects/transit-travelshed-popup.html",

    init:    function (core) { init(core); },
    onOpen:  function (core) { onOpen(core); },
    onClose: function (core) { onClose(core); },
    clear:   function ()     { clearAll(); },
    update:  async function (core) { await update(core); }
  });

  if (App.cache && App.cache.registerModule) {
    App.cache.registerModule("transit-travelshed", { collect: collect, apply: apply });
  }

})();
