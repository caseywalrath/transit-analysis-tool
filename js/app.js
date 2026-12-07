// js/app.js
// Startup: module registry, shared module-state/inputs UI, Feature Settings,
// toolbar/keyboard wiring and session restore (all inside the map "load" handler).
// Loads after all core files; modules (js/projects/) load after it and register here.
// Detail: docs/reference/core-app.md

(function () {
  var App = window.App;

  // ---- Draw mode ----

  App.drawMode = null; // null | "point" | "line" | "route" | "polygon" | "label" | "measure" | "box-select"

  // ---- Module registry ----

  var _modules = new Map(); // Map<id, moduleConfig>

  App.registerModule = function (config) {
    _modules.set(config.id, config);
  };

  // Backward-compat alias.
  App.registerProject = App.registerModule;

  // ---- Shared module-state UI (stale banner + empty/onboarding state) ----
  // Every analysis module uses this for its stale banner (with a working Re-run
  // button) and empty/onboarding hint. The .rf-status / .rf-info-box classes are
  // shared by all modules despite the rf- prefix.
  //
  // opts = {
  //   statusEl,            // .rf-status pill element OR its id string
  //   emptyEl,             // .rf-info-box element OR its id string
  //   empty:  bool,        // true => show emptyEl + hint, hide pill (wins over all)
  //   hint:   string | { need, action },  // empty-state / onboarding copy
  //   stale:  bool,        // true => stale pill with Re-run button
  //   status: { kind, message },          // explicit pill: kind = running|done|error
  //   onRerun: function    // wired to the Re-run button (used when stale)
  // }
  // Resolves id strings via getElementById and no-ops on missing elements, so it
  // is safe to call from update() while the popup is closed.
  App.renderModuleState = function (opts) {
    opts = opts || {};
    var statusEl = typeof opts.statusEl === "string"
      ? document.getElementById(opts.statusEl) : opts.statusEl;
    var emptyEl = typeof opts.emptyEl === "string"
      ? document.getElementById(opts.emptyEl) : opts.emptyEl;

    function hide(el) { if (el) el.style.display = "none"; }

    if (opts.empty) {
      hide(statusEl);
      if (emptyEl) {
        emptyEl.style.display = "";
        emptyEl.classList.add("rf-info-box");
        var hint = opts.hint;
        if (hint && typeof hint === "object") {
          emptyEl.innerHTML =
            '<p><strong>' + _escHtml(hint.need || "") + '</strong></p>' +
            (hint.action ? '<p class="rf-state-action">' + _escHtml(hint.action) + '</p>' : "");
        } else if (typeof hint === "string" && hint) {
          emptyEl.innerHTML = '<p>' + hint + '</p>';
        }
        // No hint passed: keep the popup HTML's static markup.
      }
      return;
    }

    if (emptyEl) hide(emptyEl);
    if (!statusEl) return;

    if (opts.status) {
      _paintStatus(statusEl, opts.status.kind || "", opts.status.message || "", null);
      return;
    }

    if (opts.stale) {
      _paintStatus(
        statusEl, "stale",
        "Inputs changed — re-run to update.",
        typeof opts.onRerun === "function" ? opts.onRerun : null
      );
      return;
    }

    hide(statusEl);
  };

  function _paintStatus(statusEl, kind, message, onRerun) {
    statusEl.style.display = "";
    statusEl.className = "rf-status" +
      (kind === "done"    ? " rf-status-done"    :
       kind === "stale"   ? " rf-status-stale"   :
       kind === "error"   ? " rf-status-error"   :
       kind === "running" ? " rf-status-running" : "");

    // Reuse the popup's <span id="...StatusText"> when present so id references stay valid.
    var textEl = statusEl.querySelector("[id$='StatusText'], .rf-status-text");
    if (!textEl) {
      statusEl.innerHTML = "";
      textEl = document.createElement("span");
      textEl.className = "rf-status-text";
      statusEl.appendChild(textEl);
    }
    textEl.textContent = message || "";

    var oldBtn = statusEl.querySelector(".rf-status-rerun");
    if (oldBtn) oldBtn.parentNode.removeChild(oldBtn);
    if (onRerun) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "rf-status-rerun";
      btn.textContent = "Re-run";
      btn.addEventListener("click", onRerun);
      statusEl.appendChild(btn);
    }
  }

  function _escHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  // ---- Shared collapsible module inputs ----
  // WHY: in a narrow/stacked panel (see the @container rule in style.css) the
  // settings column sits ABOVE the results, so leaving it expanded pushes the
  // answer below the fold. A successful run collapses it; the header keeps a
  // one-line summary of what was run.
  // Inputs vs. Settings convention: see CLAUDE.md.
  //
  // opts = {
  //   hostEl,     // the module's .rf-settings-col element OR its id string
  //   collapsed,  // bool — desired state; omit to leave the current state alone
  //   summary,    // string shown in the header when collapsed
  //   label,      // header label, default "Inputs"
  //   onToggle    // optional callback(collapsedBool) when the user clicks
  // }
  // On first call the host's existing children are moved into a body wrapper and
  // a clickable header is prepended. Moving nodes preserves event listeners and
  // element ids, so modules need no markup changes. Later calls only update the
  // summary/state. No-ops on a missing host, so it is safe to call while the
  // popup is closed.
  App.renderModuleInputs = function (opts) {
    opts = opts || {};
    var host = typeof opts.hostEl === "string"
      ? document.getElementById(opts.hostEl) : opts.hostEl;
    if (!host) return null;

    var body = host.querySelector(":scope > .module-inputs-body");

    if (!body) {
      host.classList.add("module-inputs");

      body = document.createElement("div");
      body.className = "module-inputs-body";
      while (host.firstChild) body.appendChild(host.firstChild);

      var header = document.createElement("button");
      header.type = "button";
      header.className = "module-inputs-header";
      header.setAttribute("aria-label", "Toggle analysis inputs");

      var caret = document.createElement("span");
      caret.className = "lp-caret module-inputs-caret";
      caret.innerHTML = "&#9662;";

      var label = document.createElement("span");
      label.className = "module-inputs-label";

      var summary = document.createElement("span");
      summary.className = "module-inputs-summary";

      header.appendChild(caret);
      header.appendChild(label);
      header.appendChild(summary);

      header.addEventListener("click", function () {
        var nowCollapsed = !host.classList.contains("module-inputs-collapsed");
        _setInputsCollapsed(host, nowCollapsed);
        if (typeof opts.onToggle === "function") opts.onToggle(nowCollapsed);
      });

      host.appendChild(header);
      host.appendChild(body);
    }

    var labelEl = host.querySelector(":scope > .module-inputs-header .module-inputs-label");
    var sumEl = host.querySelector(":scope > .module-inputs-header .module-inputs-summary");
    if (labelEl) labelEl.textContent = opts.label || "Inputs";
    if (sumEl) sumEl.textContent = opts.summary || "";

    if (typeof opts.collapsed === "boolean") _setInputsCollapsed(host, opts.collapsed);
    return host;
  };

  function _setInputsCollapsed(host, collapsed) {
    // Caret rotation is driven by this class alone in CSS (no second state).
    host.classList.toggle("module-inputs-collapsed", collapsed);
    var header = host.querySelector(":scope > .module-inputs-header");
    if (header) header.setAttribute("aria-expanded", collapsed ? "false" : "true");
  }

  // Override bufferUnionPolygon to include line and route buffers alongside point buffers.
  // Must happen before any user interaction; census.js and lodes.js call this at runtime.
  var _pointUnion = App.bufferUnionPolygon;
  App.bufferUnionPolygon = function () {
    var su = _pointUnion();
    var lu = App.lineBufferUnionPolygon ? App.lineBufferUnionPolygon() : null;
    var ru = App.routeBufferUnionPolygon ? App.routeBufferUnionPolygon() : null;
    var pu = App.polygonUnionPolygon ? App.polygonUnionPolygon() : null;
    var combined = su || null;
    if (lu) combined = combined ? turf.union(combined, lu) : lu;
    if (ru) combined = combined ? turf.union(combined, ru) : ru;
    if (pu) combined = combined ? turf.union(combined, pu) : pu;
    return combined;
  };

  // The `core` object passed to module hooks; rebuilt per call so values like lodesData are current.
  function buildCore() {
    return {
      points: App.points,
      buffers: App.buffers,
      routes: App.routes,
      routeBuffers: App.routeBuffers,
      map: App.map,
      lodesData: App.lodesData,
      lodesFileName: App.lodesFileName,
      getUnion: function () { return App.bufferUnionPolygon(); },
      fetchTigerwebGeos: App.fetchTigerwebGeos,
      fetchACSValues: App.fetchACSValues,
      fetchACSCountyValues: App.fetchACSCountyValues,
      aggregateWithinUnion: App.aggregateWithinUnion,
      computeAcsValueOnly: App.computeAcsValueOnly,
      computeEmploymentServedOnly: App.computeEmploymentServedOnly,
      fetchBlocksInternalPointsInUnion: App.fetchBlocksInternalPointsInUnion,
      utils: {
        setStatus: App.setStatus,
        parseCSV: App.parseCSV,
        toNumberSafe: App.toNumberSafe,
        normalizeTractGEOID: App.normalizeTractGEOID,
        guessHeader: App.guessHeader,
        fillSelect: App.fillSelect,
        enableSelect: App.enableSelect,
        formatValue: App.formatValue,
        getMeta: App.getMeta,
        setAggUI: App.setAggUI
      }
    };
  }

  // Notify all registered modules that data has changed.
  // Modules run sequentially to avoid overwhelming the Census API.
  async function notifyProject() {
    var core = buildCore();
    for (var entry of _modules.values()) {
      if (typeof entry.update === "function") {
        await entry.update(core);
      }
    }
    if (typeof App.refreshLayersPanel === "function") App.refreshLayersPanel();
    // Cheap no-op unless a Line's networkRole/geometry changed (network-connectors.js).
    if (typeof App.refreshNetworkConnectors === "function") App.refreshNetworkConnectors();
    // Points may have moved: queue background street downloads around them
    // (does nothing unless a source has its prefetch switch on).
    if (App.streetPrefetch) App.streetPrefetch.onFeaturesChanged();
  }
  App.notifyProject = notifyProject;

  // Clear all module state (choropleths, legends, results).
  // Called by Clear and Reset Session buttons.
  function clearModules() {
    for (var entry of _modules.values()) {
      if (typeof entry.clear === "function") {
        entry.clear();
      }
    }
  }

  // Clear one module's outputs through its own `clear` hook (the Layers panel's
  // Remove layer). Returns false when the module is unknown or has no hook, so
  // callers can tell "nothing to remove" from "removed".
  App.clearModule = function (id) {
    var m = _modules.get(id);
    if (!m || typeof m.clear !== "function") return false;
    m.clear();
    return true;
  };
  // Lets the Layers panel offer Remove layer only for modules that can honour it.
  App.moduleHasClear = function (id) {
    var m = _modules.get(id);
    return !!(m && typeof m.clear === "function");
  };

  // ---- Analysis toolbar menu HTML ----

  function buildAnalysisButtonsHTML() {
    var html = '<div class="analysis-module-list">';
    var generalIds = ["buffer-summary", "walkshed"];
    var rendered = {};

    function renderEntry(entry) {
      var isEnabled = entry.enabled !== false;
      var disabledAttr = isEnabled ? '' : ' disabled';
      return '<button class="analysis-module-btn"' +
              ' data-module-id="' + entry.id + '"' + disabledAttr + '>' +
              (entry.name || entry.id) +
              (isEnabled ? '' : ' <span class="coming-soon">(coming soon)</span>') +
              '</button>';
    }

    var generalHtml = "";
    generalIds.forEach(function (id) {
      var entry = _modules.get(id);
      if (!entry || entry.system === true) return;
      rendered[id] = true;
      generalHtml += renderEntry(entry);
    });
    if (generalHtml) {
      html += '<div class="add-data-heading">General</div>' + generalHtml;
    }

    // All other non-system analyses belong to Transit Planning. Sorting by the
    // visible module name keeps the menu stable as modules are registered in
    // script-load order and automatically includes future modules.
    var transitEntries = [];
    for (var entry of _modules.values()) {
      if (entry.system === true || rendered[entry.id]) continue;
      transitEntries.push(entry);
    }
    transitEntries.sort(function (a, b) {
      return String(a.name || a.id).localeCompare(String(b.name || b.id));
    });
    if (transitEntries.length) {
      html += '<div class="add-data-heading">Transit Planning</div>';
      transitEntries.forEach(function (entry) { html += renderEntry(entry); });
    }
    html += '</div>';
    return html;
  }

  // ---- Overlap offset computation ----

  var _computingOffsets = false;
  var OVERLAP_PROXIMITY_MI = 0.015; // ~80ft — same-street detection
  var OFFSET_PX = 3;

  App.computeOverlapOffsets = function () {
    if (_computingOffsets) return;
    _computingOffsets = true;
    try {
      var features = [];
      // Only include features without a manual offset override — manually-offset
      // features keep their value and are excluded from auto computation.
      (App.lines || []).forEach(function (f, i) {
        if (!f.properties.hidden && !f.properties._offsetManual) features.push({ src: "line", idx: i, feature: f });
      });
      (App.routes || []).forEach(function (f, i) {
        if (!f.properties.hidden && !f.properties._offsetManual) features.push({ src: "route", idx: i, feature: f });
      });

      // Clear all auto-managed offsets first (manual ones are already excluded)
      for (var k = 0; k < features.length; k++) {
        if (features[k].feature.properties) features[k].feature.properties._offset = 0;
      }

      if (features.length < 2) { _pushOffsetSources(); _computingOffsets = false; return; }

      var miniBufs = [];
      for (var i = 0; i < features.length; i++) {
        try {
          miniBufs.push(turf.buffer(features[i].feature, OVERLAP_PROXIMITY_MI, { units: "miles", steps: 4 }));
        } catch (e) { miniBufs.push(null); }
      }

      var adj = [];
      for (var i = 0; i < features.length; i++) adj.push([]);
      for (var i = 0; i < features.length; i++) {
        if (!miniBufs[i]) continue;
        for (var j = i + 1; j < features.length; j++) {
          if (!miniBufs[j]) continue;
          try {
            if (turf.booleanIntersects(miniBufs[i], miniBufs[j])) {
              adj[i].push(j);
              adj[j].push(i);
            }
          } catch (e) { /* skip */ }
        }
      }

      // BFS connected components → assign spread offsets
      var visited = [];
      for (var i = 0; i < features.length; i++) visited.push(false);

      for (var i = 0; i < features.length; i++) {
        if (visited[i] || adj[i].length === 0) continue;
        var group = [];
        var queue = [i];
        visited[i] = true;
        while (queue.length > 0) {
          var cur = queue.shift();
          group.push(cur);
          for (var ni = 0; ni < adj[cur].length; ni++) {
            var nb = adj[cur][ni];
            if (!visited[nb]) { visited[nb] = true; queue.push(nb); }
          }
        }
        var n = group.length;
        for (var gi = 0; gi < n; gi++) {
          var offset = (gi - (n - 1) / 2) * OFFSET_PX;
          features[group[gi]].feature.properties._offset = offset;
        }
      }

      _pushOffsetSources();
    } finally {
      _computingOffsets = false;
    }
  };

  App.clearOverlapOffsets = function () {
    if (_computingOffsets) return;
    _computingOffsets = true;
    try {
      // Preserve manual per-feature offsets when the global toggle is turned off.
      (App.lines || []).forEach(function (f) {
        if (f.properties && !f.properties._offsetManual) f.properties._offset = 0;
      });
      (App.routes || []).forEach(function (f) {
        if (f.properties && !f.properties._offsetManual) f.properties._offset = 0;
      });
      _pushOffsetSources();
    } finally {
      _computingOffsets = false;
    }
  };

  // Shallow-copies each feature and stamps resolvedColor, matching the
  // linesGeoJSON()/routesGeoJSON() builders in lines.js/routes.js — the
  // "lines"/"routes" sources' paint expressions read resolvedColor directly
  // (see App.resolveFeatureColor in utils.js), so any direct setData onto
  // them must supply it or the feature goes colorless.
  function _withResolvedColorForOffset(featureType, arr) {
    return arr.filter(function (f) { return !f.properties.hidden; }).map(function (f) {
      var props = {};
      for (var k in f.properties) { if (k !== "_mergedFrom" && Object.prototype.hasOwnProperty.call(f.properties, k)) props[k] = f.properties[k]; }
      props.resolvedColor = App.resolveFeatureColor(featureType, f);
      return { type: "Feature", properties: props, geometry: f.geometry };
    });
  }

  function _pushOffsetSources() {
    var map = App.map;
    if (!map) return;
    var ls = map.getSource("lines");
    if (ls) ls.setData({ type: "FeatureCollection", features: _withResolvedColorForOffset("line", App.lines || []) });
    var rs = map.getSource("routes");
    if (rs) rs.setData({ type: "FeatureCollection", features: _withResolvedColorForOffset("route", App.routes || []) });
  }

  // ---- Feature deletion hook (called by features.js) ----

  App.onFeatureDelete = function () {
    if (typeof App.exitEditMode === "function") App.exitEditMode();
    if (typeof App.clearSelection === "function") App.clearSelection();
    if (typeof App.refreshFeaturePanel === "function") App.refreshFeaturePanel();
    notifyProject();
    if (typeof App.cache !== "undefined") App.cache.save();
  };

  // ---- Feature Settings: centralized state + apply helpers ----

  App.featureSettings = {
    pointOpacity:       100,
    pointIcon:          "dot",   // type default icon id (js/core/point-icons.js)
    lineOpacity:        100,
    routeOpacity:       100,
    polygonFillOpacity: 15,
    polygonLineOpacity: 80,
    bufferFillOpacity:  8,
    bufferLineOpacity:  40,
    bufferRadius:       0,
    lineBufferRadius:   0,
    routeBufferRadius:  0,
    pointLineWidth:     1,
    pointStrokeWidth:   1,
    lineLineWidth:      1,
    routeLineWidth:     1,
    polygonLineWidth:   1,
    bufferLineWidth:    1,
    bufferMerge:        false   // display only: draw overlapping buffers as one shape
  };

  var MERGED_BUF_SRC  = "buffers-merged";
  var MERGED_BUF_FILL = "buffers-merged-fill";
  var MERGED_BUF_LINE = "buffers-merged-line";

  function _safeSetPaint(layerId, prop, val) {
    if (App.map && App.map.getLayer(layerId)) {
      App.map.setPaintProperty(layerId, prop, val);
    }
  }

  function _safeSetLayout(layerId, prop, val) {
    if (App.map && App.map.getLayer(layerId)) {
      App.map.setLayoutProperty(layerId, prop, val);
    }
  }

  function _polyOpacityValues(S) {
    if (S <= 50) {
      var t = S / 50;
      return { fill: 0.15 * t, border: 0.8 * t };
    }
    var t = (S - 50) / 50;
    return { fill: 0.15 + 0.85 * t, border: 0.8 + 0.2 * t };
  }

  function _bufOpacityValues(S) {
    if (S <= 50) {
      var t = S / 50;
      return { fill: 0.08 * t, border: 0.4 * t };
    }
    var t = (S - 50) / 50;
    return { fill: 0.08 + 0.92 * t, border: 0.4 + 0.6 * t };
  }

  App._polyOpacityValues = _polyOpacityValues;
  App._bufOpacityValues  = _bufOpacityValues;

  App.applyFeatureOpacity = function (type) {
    var fs = App.featureSettings;
    if (type === "point" || type === "all") {
      var op = fs.pointOpacity / 100;
      var opExpr = ["case", ["has", "_opacity"], ["get", "_opacity"], op];
      _safeSetPaint("points-layer", "circle-opacity", opExpr);
      _safeSetPaint("points-layer", "circle-stroke-opacity", opExpr);
      _safeSetPaint("points-icon-layer", "icon-opacity", opExpr);
    }
    if (type === "line" || type === "all") {
      App.lineStyleLayerIds("line").forEach(function (lid) { _safeSetPaint(lid, "line-opacity",
        ["case", ["has", "_opacity"], ["get", "_opacity"], fs.lineOpacity / 100]); });
    }
    if (type === "route" || type === "all") {
      App.lineStyleLayerIds("route").forEach(function (lid) { _safeSetPaint(lid, "line-opacity",
        ["case", ["has", "_opacity"], ["get", "_opacity"], fs.routeOpacity / 100]); });
    }
    if (type === "polygon" || type === "all") {
      _safeSetPaint("polygons-fill", "fill-opacity",
        ["case", ["has", "_fillOpacity"], ["get", "_fillOpacity"], fs.polygonFillOpacity / 100]);
      _safeSetPaint("polygons-outlines-layer", "line-opacity",
        ["case", ["has", "_borderOpacity"], ["get", "_borderOpacity"], fs.polygonLineOpacity / 100]);
    }
    if (type === "buffer" || type === "all") {
      var fillOp = fs.bufferFillOpacity / 100;
      var lineOp = fs.bufferLineOpacity / 100;
      // Dissolved display: the per-feature layers stay in the style (hover and
      // click hit-testing and the choropleth anchor read "buffers-fill") but
      // draw nothing; the merged layers draw instead.
      var merged = !!fs.bufferMerge;
      var featFill = merged ? 0 : fillOp;
      var featLine = merged ? 0 : lineOp;
      _safeSetPaint("buffers-fill", "fill-opacity", featFill);
      _safeSetPaint("buffers-line", "line-opacity", featLine);
      _safeSetPaint("line-buffers-fill", "fill-opacity", featFill);
      _safeSetPaint("line-buffers-line", "line-opacity", featLine);
      _safeSetPaint("route-buffers-fill", "fill-opacity", featFill);
      _safeSetPaint("route-buffers-line", "line-opacity", featLine);
      _safeSetPaint(MERGED_BUF_FILL, "fill-opacity", fillOp);
      _safeSetPaint(MERGED_BUF_LINE, "line-opacity", lineOp);
      if (App.map && App.map.getLayer(MERGED_BUF_FILL)) {
        App.map.setLayoutProperty(MERGED_BUF_FILL, "visibility", merged ? "visible" : "none");
        App.map.setLayoutProperty(MERGED_BUF_LINE, "visibility", merged ? "visible" : "none");
      }
    }
  };

  App.applyLineWidth = function (type) {
    var fs = App.featureSettings;
    if (type === "point" || type === "all") {
      _safeSetPaint("points-layer", "circle-radius",
        ["case", ["has", "_lineWidth"], ["*", 6, ["get", "_lineWidth"]], 6 * fs.pointLineWidth]);
      _safeSetPaint("points-layer", "circle-stroke-width",
        ["case", ["has", "_lineWidth"], ["*", 2, ["get", "_lineWidth"]], 2 * fs.pointStrokeWidth]);
      // Icons: Size scales the whole symbol (1 = its natural size). Width
      // (pointStrokeWidth) only applies to Dot — an icon's white ring is part
      // of its bitmap.
      _safeSetLayout("points-icon-layer", "icon-size",
        ["case", ["has", "_lineWidth"], ["get", "_lineWidth"], fs.pointLineWidth]);
    }
    if (type === "line" || type === "all") {
      App.lineStyleLayerIds("line").forEach(function (lid) { _safeSetPaint(lid, "line-width",
        ["case", ["has", "_lineWidth"], ["*", 3, ["get", "_lineWidth"]], 3 * fs.lineLineWidth]); });
    }
    if (type === "route" || type === "all") {
      App.lineStyleLayerIds("route").forEach(function (lid) { _safeSetPaint(lid, "line-width",
        ["case", ["has", "_lineWidth"], ["*", 3, ["get", "_lineWidth"]], 3 * fs.routeLineWidth]); });
    }
    if (type === "polygon" || type === "all") {
      _safeSetPaint("polygons-outlines-layer", "line-width",
        ["case", ["has", "_lineWidth"], ["*", 3, ["get", "_lineWidth"]], 3 * fs.polygonLineWidth]);
    }
  };

  App.applyBufferLineWidth = function () {
    var w = App.featureSettings.bufferLineWidth;
    _safeSetPaint("buffers-line", "line-width", 2 * w);
    _safeSetPaint("line-buffers-line", "line-width", 2 * w);
    _safeSetPaint("route-buffers-line", "line-width", 2 * w);
    _safeSetPaint(MERGED_BUF_LINE, "line-width", 2 * w);
  };

  // ---- Dissolved buffer display ("Dissolve overlaps" in the Layers panel) ----
  // Display only: App.buffers / lineBuffers / routeBuffers stay one polygon per
  // feature, so every analysis and per-feature hit-test is unchanged. The
  // merged layers draw the union of those polygons, so overlapping
  // translucent fills no longer stack and inner outlines disappear.
  // Same-colored buffers fuse; different colors still overlap where they cross.
  var _mergedInputs = null;   // last [buffer, color] list, to skip identical recomputes
  var _mergePending = false;

  function _ensureMergedBufferLayers() {
    var map = App.map;
    if (map.getSource(MERGED_BUF_SRC)) return;
    map.addSource(MERGED_BUF_SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    // Above the point/line/route buffer layers, below the drawn features.
    // Never below "buffers-fill": analysis overlays anchor there and must stay under buffers.
    var before = map.getLayer("points-layer") ? "points-layer" : undefined;
    map.addLayer({ id: MERGED_BUF_FILL, type: "fill", source: MERGED_BUF_SRC,
      layout: { visibility: "none" },
      paint: { "fill-color": ["get", "color"], "fill-opacity": 0.08 } }, before);
    map.addLayer({ id: MERGED_BUF_LINE, type: "line", source: MERGED_BUF_SRC,
      layout: { visibility: "none" },
      paint: { "line-color": ["get", "color"], "line-width": 2, "line-opacity": 0.4 } }, before);
  }

  // [{buffer, color}] in draw order. Point buffers share the point section
  // color (renderPointLayers); line/route buffers carry their own.
  function _displayBufferInputs() {
    var pointColor = (App.sectionColors && App.sectionColors.point) || "#2b6cb0";
    var out = [];
    (App.buffers || []).forEach(function (b) { if (b) out.push({ buffer: b, color: pointColor }); });
    (App.lineBuffers || []).forEach(function (b) { if (b) out.push({ buffer: b, color: b.properties.resolvedColor }); });
    (App.routeBuffers || []).forEach(function (b) { if (b) out.push({ buffer: b, color: b.properties.resolvedColor }); });
    return out;
  }

  function _sameInputs(a, b) {
    if (!a || !b || a.length !== b.length) return false;
    for (var i = 0; i < a.length; i++) {
      if (a[i].buffer !== b[i].buffer || a[i].color !== b[i].color) return false;
    }
    return true;
  }

  function _dissolveByColor(inputs) {
    var groups = {}, order = [];
    inputs.forEach(function (it) {
      if (!groups[it.color]) { groups[it.color] = []; order.push(it.color); }
      groups[it.color].push(it.buffer);
    });
    var features = [];
    order.forEach(function (color) {
      var acc = null, loose = [];
      groups[color].forEach(function (b) {
        if (!acc) { acc = b; return; }
        // A buffer turf.union rejects (invalid geometry) is drawn as-is
        // rather than dropped, so it never silently vanishes from the map.
        try {
          var u = turf.union(acc, b);
          if (u) acc = u; else loose.push(b);
        } catch (e) { loose.push(b); }
      });
      [acc].concat(loose).forEach(function (f) {
        if (f) features.push({ type: "Feature", properties: { color: color }, geometry: f.geometry });
      });
    });
    return { type: "FeatureCollection", features: features };
  }

  App.refreshMergedBuffers = function () {
    var map = App.map;
    if (!map || !map.getSource) return;
    if (App.featureSettings.bufferMerge) {
      _ensureMergedBufferLayers();
      var inputs = _displayBufferInputs();
      if (!_sameInputs(inputs, _mergedInputs)) {
        _mergedInputs = inputs;
        map.getSource(MERGED_BUF_SRC).setData(_dissolveByColor(inputs));
      }
    }
    App.applyFeatureOpacity("buffer");
    App.applyBufferLineWidth();
  };

  // Rebuilds fire in bursts (session restore runs all three), so recompute once per tick.
  function _scheduleMergedBuffers() {
    if (_mergePending || !(App.featureSettings && App.featureSettings.bufferMerge)) return;
    _mergePending = true;
    Promise.resolve().then(function () {
      _mergePending = false;
      App.refreshMergedBuffers();
    });
  }

  // Follow the buffer sources themselves. points/lines/routes.js re-render
  // through their own closure-local functions (addPoint, movePoint, drags, …),
  // which bypass any App.* wrapper, but every one ends in setData on these sources.
  var _BUF_SOURCES = { "buffers": 1, "line-buffers": 1, "route-buffers": 1 };
  App.map.on("sourcedata", function (e) {
    if (e.sourceId && _BUF_SOURCES[e.sourceId]) _scheduleMergedBuffers();
  });

  // ---- Map load: wire everything ----

  App.map.on("load", async function () {
    App.setStatus("Ready");
    App.renderPointLayers();
    App.renderLineLayers();
    App.renderRouteLayers();
    App.renderPolygonLayers();
    if (typeof App.renderLabelMarkers === "function") App.renderLabelMarkers();

    // Initialize measure tool layers
    if (typeof App.initMeasureLayers === "function") App.initMeasureLayers();

    // Initialize feature editing (point drag, vertex editing)
    if (typeof App._initEditing === "function") App._initEditing();

    // Initialize hover/selection highlight layers
    if (typeof App.initHighlightLayers === "function") App.initHighlightLayers();

    App.popup.wire(_modules, buildCore);

    // Public opener for the Attribute Summary "system" module (registered with
    // system: true so it does NOT appear in the Analysis dropdown).
    App.openAttributeSummary = function () {
      App.popup.open("attribute-summary", _modules, buildCore);
    };

    var asBtn = document.getElementById("open-attribute-summary");
    if (asBtn) {
      asBtn.addEventListener("click", function () {
        if (typeof App.openAttributeSummary === "function") App.openAttributeSummary();
      });
    }

    // Open a registered module's popup by id (used by the Layers panel ⋯ menu)
    App.openModulePopup = function (id) {
      if (App.popup && typeof App.popup.open === "function") {
        App.popup.open(id, _modules, buildCore);
      }
    };

    var analysisDropdown = document.getElementById("analysis-dropdown");
    if (analysisDropdown && _modules.size > 0) {
      analysisDropdown.innerHTML = buildAnalysisButtonsHTML();
      analysisDropdown.addEventListener("click", function (e) {
        var btn = e.target.closest("[data-module-id]");
        if (!btn || btn.disabled) return;
        analysisDropdown.style.display = "none";
        App.popup.open(btn.getAttribute("data-module-id"), _modules, buildCore);
      });
    }

    // ---- Toolbar: draw mode buttons ----
    var toolBtns = document.querySelectorAll(".tool-btn");
    toolBtns.forEach(function (btn) {
      btn.addEventListener("click", function () {
        var prevMode = App.drawMode;
        var clickedMode = btn.getAttribute("data-mode");

        // Toggle: clicking the active button deselects it
        if (App.drawMode === clickedMode) {
          App.drawMode = null;
          btn.classList.remove("active");
        } else {
          App.drawMode = clickedMode;
          toolBtns.forEach(function (b) { b.classList.remove("active"); });
          btn.classList.add("active");
        }

        // Cancel in-progress drawing when leaving a draw mode
        if (prevMode === "line" && App.drawMode !== "line") {
          App.cancelLineDrawing();
        }
        if (prevMode === "route" && App.drawMode !== "route") {
          App.cancelRouteDrawing();
        }
        if (prevMode === "polygon" && App.drawMode !== "polygon") {
          App.cancelPolygonDrawing();
        }
        if (prevMode === "measure" && App.drawMode !== "measure") {
          if (typeof App.clearMeasure === "function") App.clearMeasure();
        }

        // Clear any lingering preview coordinates
        if (typeof App.setLinePreview === "function") App.setLinePreview(null);
        if (typeof App.setRoutePreview === "function") App.setRoutePreview(null);
        if (typeof App.setPolygonPreview === "function") App.setPolygonPreview(null);
        if (typeof App.setMeasurePreview === "function") App.setMeasurePreview(null);

        // Street-exclusion editing and a draw tool both claim map clicks; the draw tool wins.
        if (App.drawMode && typeof App.setWayExclusionMode === "function") App.setWayExclusionMode(false);

        // Clear feature selection when entering a draw mode
        // (box select keeps it — Shift/Ctrl drags add to / remove from it).
        if (App.drawMode && App.drawMode !== "box-select" && typeof App.clearSelection === "function") App.clearSelection();

        // Update cursor for draw mode
        if (App.drawMode) {
          App.map.getCanvas().style.cursor = "crosshair";
        } else {
          App.map.getCanvas().style.cursor = "default";
        }

        App.setStatus(App.drawMode === "box-select"
          ? "Box select: drag to select (Shift adds, Ctrl removes, Alt = fully inside)"
          : App.drawMode
          ? App.drawMode.charAt(0).toUpperCase() + App.drawMode.slice(1) + " mode"
          : "Ready");
      });
    });

    // Exit draw mode (called by save functions after completing a line/route/polygon)
    App.exitDrawMode = function () {
      App.drawMode = null;
      document.querySelectorAll(".tool-btn").forEach(function (b) {
        b.classList.remove("active");
      });
      App.map.getCanvas().style.cursor = "default";
    };

    // Finish (commit) the in-progress line/route/polygon — the same commit path as
    // snap-to-close, exposed so the Enter shortcut can reuse it. saveRoute is async.
    App.finishDrawing = function () {
      var mode = App.drawMode;
      function after() {
        if (App.undo) App.undo.updateButtons();
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      }
      if (mode === "line" && typeof App.saveLine === "function") {
        App.saveLine(); after();
      } else if (mode === "polygon" && typeof App.savePolygon === "function") {
        App.savePolygon(); after();
      } else if (mode === "route" && typeof App.saveRoute === "function") {
        var p = App.saveRoute();
        (p && typeof p.then === "function") ? p.then(after) : after();
      }
    };

    // Dark mode toggle
    var _darkBtn = document.getElementById("darkmode-btn");
    var _DARK_KEY = "mat-dark-mode";
    if (_darkBtn) {
      _darkBtn.setAttribute("aria-pressed", document.body.classList.contains("dark-mode") ? "true" : "false");
      _darkBtn.addEventListener("click", function () {
        var isDark = document.body.classList.toggle("dark-mode");
        _darkBtn.setAttribute("aria-pressed", isDark ? "true" : "false");
        localStorage.setItem(_DARK_KEY, isDark ? "1" : "0");
        // Resolve via the map's registry rather than hardcoding the CARTO
        // ids — those basemaps are absent when no CARTO key is configured.
        if (typeof App.switchBasemap === "function" &&
            typeof App.getThemeBasemapId === "function") {
          App.switchBasemap(App.getThemeBasemapId(isDark));
        }
      });
    }
    // Restore basemap to match dark mode preference (class set by the first script in <body>).
    if (document.body.classList.contains("dark-mode") &&
        typeof App.switchBasemap === "function" &&
        typeof App.getThemeBasemapId === "function") {
      App.switchBasemap(App.getThemeBasemapId(true));
    }

    // Present mode
    App.setPresentMode = function (enabled) {
      var isEnabled = !!enabled;
      document.body.classList.toggle("present-mode", isEnabled);
      var presentBtn = document.getElementById("present-btn");
      if (presentBtn) presentBtn.setAttribute("aria-pressed", isEnabled ? "true" : "false");
      App.map.resize();
      document.dispatchEvent(new CustomEvent("mat:present-mode-change", {
        detail: { enabled: isEnabled }
      }));
    };

    document.getElementById("present-btn").addEventListener("click", function () {
      App.setPresentMode(true);
    });
    document.getElementById("present-exit").addEventListener("click", function () {
      App.setPresentMode(false);
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && document.body.classList.contains("present-mode")) {
        App.setPresentMode(false);
        return;
      }
      if (e.key === "Escape" && App.drawMode === "measure") {
        if (typeof App.clearMeasure === "function") App.clearMeasure();
        App.exitDrawMode();
        App.setStatus("Ready");
        return;
      }
      // One Escape closes one layer: the attributes dock sits above the
      // analysis panel. Popovers over the dock stop the event themselves.
      // While drawing, Escape belongs to the draw tool.
      if (e.key === "Escape" && !App.drawMode && App.isAttrDockOpen && App.isAttrDockOpen()) {
        App.closeAttrDock();
        return;
      }
      if (e.key === "Escape" && App.popup.isOpen()) {
        App.popup.close();
      }
      if (App.drawMode === "split-pick") return; // Split out section… pick: no undo/redo/delete until it ends
      var tag = e.target.tagName;
      // Ctrl+Z / Cmd+Z = Undo
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === "z" || e.key === "Z")) {
        if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;
        document.getElementById("undo-btn").click();
        e.preventDefault();
        return;
      }
      // Ctrl+Shift+Z / Cmd+Shift+Z = Redo
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === "z" || e.key === "Z")) {
        if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;
        document.getElementById("redo-btn").click();
        e.preventDefault();
        return;
      }
      if (e.key === "Delete" || e.key === "Backspace") {
        if (tag === "INPUT" || tag === "TEXTAREA" || e.target.isContentEditable) return;
        var ed = App._editing;
        if (ed && ed.type === "vertex-edit") {
          var ft = ed.featureType, fi = ed.featureIndex;
          App.exitEditMode();
          if (ft === "line")         App.removeLine(fi);
          else if (ft === "route")   App.removeRoute(fi);
          else if (ft === "polygon") App.removePolygon(fi);
          if (typeof App.onFeatureDelete === "function") App.onFeatureDelete();
          e.preventDefault();
          return;
        }
        // Delete on a feature selection → confirm dialog (one undo step).
        if (tag === "SELECT" || (App.drawMode && App.drawMode !== "box-select")) return;
        // Box select targeting GTFS stops (or any non-feature target): Delete
        // must never remove drawn features the user isn't looking at.
        if (App.drawMode === "box-select" && App.boxSelect && App.boxSelect.currentTarget &&
            App.boxSelect.currentTarget() !== "features") return;
        // Analysis panels are non-modal: only a key pressed inside one is ignored.
        if (e.target && e.target.closest && e.target.closest("#module-popup, #attr-dock, #fp-mini-popup")) return;
        if (App.merge && App.merge.isDialogOpen && App.merge.isDialogOpen()) return;
        if (App.bulkFeatures && typeof App.getSelectedFeatures === "function") {
          var bsel = App.bulkFeatures.usable(App.getSelectedFeatures());
          if (bsel.length) {
            App.bulkFeatures.confirmRemove(bsel);
            e.preventDefault();
          }
        }
      }
    });

    // Draw-tool shortcuts (S/L/R/P/M/T/B/A) + Enter-to-finish. Kept as a separate
    // listener so it stays isolated from the Escape/Ctrl+Z/Delete handler above.
    var TOOL_KEYS = {
      s: "point", l: "line", r: "route", p: "polygon",
      b: "label", t: "textbox", m: "measure", a: "box-select"
    };
    document.addEventListener("keydown", function (e) {
      // Never hijack typing, dropdown navigation, or modifier combos (Ctrl+Z etc.).
      var tag = e.target.tagName;
      if (App.drawMode === "split-pick") return; // Split out section… pick mode owns the keyboard
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      // Enter finishes an in-progress line / route / polygon.
      if (e.key === "Enter") {
        if (App.drawMode === "line" || App.drawMode === "route" || App.drawMode === "polygon") {
          App.finishDrawing();
          e.preventDefault();
        }
        return;
      }

      // Single-key tool toggles. Skip while a module popup is open (the map is
      // behind it, so switching draw mode would be surprising).
      if (App.popup && App.popup.isOpen()) return;
      var mode = TOOL_KEYS[(e.key || "").toLowerCase()];
      if (mode) {
        var btn = document.querySelector('.tool-btn[data-mode="' + mode + '"]');
        if (btn) { btn.click(); e.preventDefault(); }
      }
    });

    // ---- Feature Settings slider popover ----

    var BUFFER_RADIUS_STEPS = [0, 0.125, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

    var _fpActiveBtn = null;

    function _closeFpSlider() {
      var pop = document.getElementById("fp-slider-popover");
      if (pop) pop.style.display = "none";
      if (_fpActiveBtn) { _fpActiveBtn.classList.remove("fp-sib-active"); _fpActiveBtn = null; }
    }

    function _valueToIdx(val, values) {
      var bestIdx = 0, bestDist = Infinity;
      for (var i = 0; i < values.length; i++) {
        var d = Math.abs(values[i] - val);
        if (d < bestDist) { bestDist = d; bestIdx = i; }
      }
      return bestIdx;
    }

    function _roundToStep(v, step) {
      if (!step) return v;
      var decimals = (String(step).split(".")[1] || "").length;
      return parseFloat(v.toFixed(decimals));
    }

    function _fmtScrubValue(v, cfg) {
      if (cfg.values) return parseFloat(v.toFixed(3)).toString();
      if (cfg.step && cfg.step < 1) return parseFloat(v).toFixed(1);
      return Math.round(v).toString();
    }

    // Compact numeric control: decrement / typed-or-dragged value / increment
    // / unit. cfg = { min, max, step, unit, value, onChange(v) } for a
    // continuous range, or { values: [...], unit, value, onChange(v) } for a
    // fixed step list. Presentation-only — callers own persistence.
    function buildScrubber(cfg) {
      var el = document.createElement("div");
      el.className = "fp-scrubber";

      var dec = document.createElement("button");
      dec.type = "button";
      dec.className = "fp-scrub-btn fp-scrub-dec";
      dec.textContent = "−";
      dec.setAttribute("aria-label", "Decrease");

      var input = document.createElement("input");
      input.className = "fp-scrub-input";
      input.type = cfg.values ? "text" : "number";
      input.inputMode = "decimal";
      if (!cfg.values) {
        input.min  = cfg.min;
        input.max  = cfg.max;
        input.step = cfg.step;
      }

      var inc = document.createElement("button");
      inc.type = "button";
      inc.className = "fp-scrub-btn fp-scrub-inc";
      inc.textContent = "+";
      inc.setAttribute("aria-label", "Increase");

      el.appendChild(dec);
      el.appendChild(input);
      el.appendChild(inc);

      if (cfg.unit) {
        var unitEl = document.createElement("span");
        unitEl.className = "fp-scrub-unit";
        unitEl.textContent = cfg.unit;
        el.appendChild(unitEl);
      }

      var curVal = (cfg.value != null) ? cfg.value : (cfg.values ? cfg.values[0] : cfg.min);
      if (cfg.values) curVal = cfg.values[_valueToIdx(curVal, cfg.values)];

      function render() { input.value = _fmtScrubValue(curVal, cfg); }
      render();

      function commit(v) {
        if (cfg.values) {
          v = cfg.values[_valueToIdx(v, cfg.values)];
        } else {
          v = _roundToStep(v, cfg.step);
          v = Math.max(cfg.min, Math.min(cfg.max, v));
        }
        curVal = v;
        render();
        cfg.onChange(v);
      }

      input.addEventListener("change", function () {
        var parsed = parseFloat(input.value);
        if (!isFinite(parsed)) { render(); return; }
        commit(parsed);
      });
      input.addEventListener("keydown", function (e) {
        if (e.key === "Enter") input.blur();
      });

      dec.addEventListener("click", function () {
        if (cfg.values) {
          var idx = _valueToIdx(curVal, cfg.values);
          commit(cfg.values[Math.max(0, idx - 1)]);
        } else {
          commit(curVal - cfg.step);
        }
      });
      inc.addEventListener("click", function () {
        if (cfg.values) {
          var idx = _valueToIdx(curVal, cfg.values);
          commit(cfg.values[Math.min(cfg.values.length - 1, idx + 1)]);
        } else {
          commit(curVal + cfg.step);
        }
      });

      // Drag-to-scrub: only engages past a small movement threshold, so a
      // plain click still focuses the input for typing.
      input.style.cursor = "ew-resize";
      input.addEventListener("mousedown", function (e) {
        var startX = e.clientX;
        var startVal = curVal;
        var dragging = false;

        function onMove(e2) {
          var dx = e2.clientX - startX;
          if (!dragging) {
            if (Math.abs(dx) < 3) return;
            dragging = true;
            document.body.style.userSelect = "none";
          }
          e2.preventDefault();
          if (cfg.values) {
            var startIdx = _valueToIdx(startVal, cfg.values);
            var steps = Math.round(dx / 8);
            var idx = Math.max(0, Math.min(cfg.values.length - 1, startIdx + steps));
            commit(cfg.values[idx]);
          } else {
            commit(startVal + Math.round(dx / 4) * cfg.step);
          }
        }
        function onUp() {
          document.removeEventListener("mousemove", onMove);
          document.removeEventListener("mouseup", onUp);
          document.body.style.userSelect = "";
        }
        document.addEventListener("mousemove", onMove);
        document.addEventListener("mouseup", onUp);
      });

      el.refresh = function (v) {
        curVal = cfg.values ? cfg.values[_valueToIdx(v, cfg.values)] : v;
        render();
      };

      return el;
    }

    function _openFpSlider(btn, cfg) {
      // Toggle off if same button clicked again
      if (_fpActiveBtn === btn) { _closeFpSlider(); return; }
      _closeFpSlider();

      var pop = document.getElementById("fp-slider-popover");
      if (!pop) return;
      pop.innerHTML = "";

      var initVal = (cfg.value != null) ? cfg.value : (cfg.key ? App.featureSettings[cfg.key] : 0);

      var scrubber = buildScrubber({
        min: cfg.min,
        max: cfg.max,
        step: cfg.step,
        unit: cfg.unit,
        values: cfg.values,
        value: initVal,
        onChange: function (v) {
          if (cfg.key) {
            App.featureSettings[cfg.key] = v;
            if (typeof App.cache !== "undefined") App.cache.save();
          }
          cfg.onChange(v);
        }
      });
      pop.appendChild(scrubber);

      // Position popover below (or above) the icon
      var rect = btn.getBoundingClientRect();
      var popW = 150, popH = 40;
      var left = rect.left + rect.width / 2 - popW / 2;
      var top  = rect.bottom + 6;
      if (top + popH > window.innerHeight - 8) top = rect.top - popH - 6;
      left = Math.max(4, Math.min(left, window.innerWidth - popW - 4));
      pop.style.left    = Math.round(left) + "px";
      pop.style.top     = Math.round(top)  + "px";
      pop.style.display = "flex";

      btn.classList.add("fp-sib-active");
      _fpActiveBtn = btn;
    }

    // Close on outside mousedown (not click — avoids missing fast drags)
    document.addEventListener("mousedown", function (e) {
      if (!_fpActiveBtn) return;
      var pop = document.getElementById("fp-slider-popover");
      if (!pop) return;
      if (!pop.contains(e.target) && e.target !== _fpActiveBtn && !_fpActiveBtn.contains(e.target)) {
        _closeFpSlider();
      }
    }, true);

    // Expose slider infrastructure for per-feature overrides in feature-attributes.js
    App._openFpSlider      = _openFpSlider;
    App._closeFpSlider     = _closeFpSlider;
    App.BUFFER_RADIUS_STEPS = BUFFER_RADIUS_STEPS;
    App.buildScrubber      = buildScrubber;

    // Offset overlapping lines/routes toggle
    document.getElementById("offsetOverlap").addEventListener("change", function () {
      if (this.checked) {
        App.computeOverlapOffsets();
      } else {
        App.clearOverlapOffsets();
      }
      if (typeof App.cache !== "undefined") App.cache.save();
    });

    // Feature Settings buffer-radius inputs
    var BUFFER_INPUTS = [
      { id: "fp-buf-point", key: "bufferRadius",      rebuild: "rebuildBuffers"      },
      { id: "fp-buf-line",  key: "lineBufferRadius",  rebuild: "rebuildLineBuffers"  },
      { id: "fp-buf-route", key: "routeBufferRadius", rebuild: "rebuildRouteBuffers" }
    ];

    function syncBufferInputs() {
      BUFFER_INPUTS.forEach(function (cfg) {
        var el = document.getElementById(cfg.id);
        if (el) el.value = App.featureSettings[cfg.key];
      });
    }

    BUFFER_INPUTS.forEach(function (cfg) {
      var el = document.getElementById(cfg.id);
      if (!el) return;
      el.addEventListener("change", function () {
        var v = parseFloat(el.value);
        if (!isFinite(v)) {
          el.value = App.featureSettings[cfg.key];
          return;
        }
        v = Math.max(0, Math.min(2, v));
        el.value = v;
        App.featureSettings[cfg.key] = v;
        App[cfg.rebuild](v);
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      });
    });

    syncBufferInputs();
    App.syncBufferInputs = syncBufferInputs;

    // Map click: dispatch based on draw mode
    App.map.on("click", function (e) {
      if (App.drawMode === "point") {
        App.addPoint(e.lngLat.lng, e.lngLat.lat);
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      } else if (App.drawMode === "line") {
        App.handleLineClick(e.lngLat);
        if (App.undo) App.undo.updateButtons();
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      } else if (App.drawMode === "route") {
        App.handleRouteClick(e.lngLat).then(function () {
          if (App.undo) App.undo.updateButtons();
          notifyProject();
          if (typeof App.cache !== "undefined") App.cache.save();
        });
      } else if (App.drawMode === "polygon") {
        App.handlePolygonClick(e.lngLat);
        if (App.undo) App.undo.updateButtons();
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      } else if (App.drawMode === "label") {
        App.addLabel(e.lngLat.lng, e.lngLat.lat);
        App.drawMode = null;
        var _lb = document.querySelector('[data-mode="label"]');
        if (_lb) _lb.classList.remove("active");
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      } else if (App.drawMode === "measure") {
        App.handleMeasureClick(e.lngLat);
      }
    });

    // Map mousemove: rubber-band preview for line/route/polygon drawing
    App.map.on("mousemove", function (e) {
      if (App.drawMode === "line") {
        App.setLinePreview(e.lngLat);
      } else if (App.drawMode === "route") {
        App.setRoutePreview(e.lngLat);
      } else if (App.drawMode === "polygon") {
        App.setPolygonPreview(e.lngLat);
      } else if (App.drawMode === "measure") {
        App.setMeasurePreview(e.lngLat);
      }
    });

    // Clear all features
    document.getElementById("clear").addEventListener("click", function () {
      if (!confirm("Clear all features?")) return;
      if (App.undo && !App.undo.isRestoring()) App.undo.push();
      if (typeof App.exitEditMode === "function") App.exitEditMode();
      App.clearPoints();
      App.clearLines();
      App.clearRoutes();
      App.clearPolygons();
      if (typeof App.clearLabels    === "function") App.clearLabels();
      if (typeof App.clearTextBoxes === "function") App.clearTextBoxes();
      // Unload only: Clear removes map content, not the downloaded streets.
      if (typeof App.unloadRoadNetwork === "function") App.unloadRoadNetwork();
      if (typeof App.osmClearLayers === "function") App.osmClearLayers();
      // Same as GTFS, which clearModules() removes: Clear empties the map of
      // loaded data too, not only drawn features.
      if (typeof App.gpkgClearAll === "function") App.gpkgClearAll();
      if (typeof App.refreshFeaturePanel === "function") App.refreshFeaturePanel();
      if (typeof App.clearCensusOverlay === "function") App.clearCensusOverlay();
      App.setStatus("Cleared");
      if (typeof App.clearPresentOverlays === "function") App.clearPresentOverlays();
      clearModules();
      notifyProject();
      if (typeof App.cache !== "undefined") App.cache.save();
    });

    // Undo — remove last waypoint if drawing, otherwise pop undo stack
    document.getElementById("undo-btn").addEventListener("click", function () {
      if (App.drawMode === "line" && App._lineDrawingInProgress && App._lineDrawingInProgress()) {
        App.undoLastLine();
        return;
      }
      if (App.drawMode === "route" && App._routeDrawingInProgress && App._routeDrawingInProgress()) {
        App.undoLastRoute();
        return;
      }
      if (App.drawMode === "polygon" && App._polygonDrawingInProgress && App._polygonDrawingInProgress()) {
        App.undoLastPolygon();
        return;
      }
      if (App.drawMode === "measure" && App._measureDrawingInProgress && App._measureDrawingInProgress()) {
        App.undoLastMeasurePoint();
        return;
      }
      App.undo.undo();
      notifyProject();
    });

    // Redo
    document.getElementById("redo-btn").addEventListener("click", function () {
      App.undo.redo();
      notifyProject();
    });

    // ---- LODES handlers (Add Data dropdown → LODES popup) ----
    var lodesFileInput = document.getElementById("lodesFile");
    var lodesPopup = document.getElementById("lodes-popup");
    var streetNetPopup = document.getElementById("street-net-popup");

    // Build state checkbox list once
    var LODES_STATES = [
      { name: "Alabama", abbr: "al" }, { name: "Alaska", abbr: "ak" },
      { name: "Arizona", abbr: "az" }, { name: "Arkansas", abbr: "ar" },
      { name: "California", abbr: "ca" }, { name: "Colorado", abbr: "co" },
      { name: "Connecticut", abbr: "ct" }, { name: "Delaware", abbr: "de" },
      { name: "District of Columbia", abbr: "dc" }, { name: "Florida", abbr: "fl" },
      { name: "Georgia", abbr: "ga" }, { name: "Hawaii", abbr: "hi" },
      { name: "Idaho", abbr: "id" }, { name: "Illinois", abbr: "il" },
      { name: "Indiana", abbr: "in" }, { name: "Iowa", abbr: "ia" },
      { name: "Kansas", abbr: "ks" }, { name: "Kentucky", abbr: "ky" },
      { name: "Louisiana", abbr: "la" }, { name: "Maine", abbr: "me" },
      { name: "Maryland", abbr: "md" }, { name: "Massachusetts", abbr: "ma" },
      { name: "Michigan", abbr: "mi" }, { name: "Minnesota", abbr: "mn" },
      { name: "Mississippi", abbr: "ms" }, { name: "Missouri", abbr: "mo" },
      { name: "Montana", abbr: "mt" }, { name: "Nebraska", abbr: "ne" },
      { name: "Nevada", abbr: "nv" }, { name: "New Hampshire", abbr: "nh" },
      { name: "New Jersey", abbr: "nj" }, { name: "New Mexico", abbr: "nm" },
      { name: "New York", abbr: "ny" }, { name: "North Carolina", abbr: "nc" },
      { name: "North Dakota", abbr: "nd" }, { name: "Ohio", abbr: "oh" },
      { name: "Oklahoma", abbr: "ok" }, { name: "Oregon", abbr: "or" },
      { name: "Pennsylvania", abbr: "pa" }, { name: "Rhode Island", abbr: "ri" },
      { name: "South Carolina", abbr: "sc" }, { name: "South Dakota", abbr: "sd" },
      { name: "Tennessee", abbr: "tn" }, { name: "Texas", abbr: "tx" },
      { name: "Utah", abbr: "ut" }, { name: "Vermont", abbr: "vt" },
      { name: "Virginia", abbr: "va" }, { name: "Washington", abbr: "wa" },
      { name: "West Virginia", abbr: "wv" }, { name: "Wisconsin", abbr: "wi" },
      { name: "Wyoming", abbr: "wy" }
    ];
    var lodesStateList = document.getElementById("lodes-state-list");
    if (lodesStateList) {
      LODES_STATES.forEach(function (s) {
        var lbl = document.createElement("label");
        lbl.className = "lodes-state-item";
        var rb = document.createElement("input");
        rb.type = "radio";
        rb.name = "lodes-state";
        rb.value = s.abbr;
        lbl.appendChild(rb);
        lbl.appendChild(document.createTextNode(" " + s.name));
        lodesStateList.appendChild(lbl);
      });
    }

    // Open/close LODES popup
    document.getElementById("lodes-employment-btn").addEventListener("click", function () {
      addDataDropdown.style.display = "none";
      if (streetNetPopup) streetNetPopup.style.display = "none";
      lodesPopup.style.display = lodesPopup.style.display === "none" ? "block" : "none";
    });
    document.getElementById("lodes-popup-close").addEventListener("click", function () {
      lodesPopup.style.display = "none";
    });

    // ---- Street Network dialog: one place for every street source ----
    // Each source keeps its own panel (#walk-tiles-popup, #cdot-popup,
    // #featureserver-popup) wired by its *-source.js; this only picks which
    // panel shows and keeps the status line current. The radio chooses a
    // panel to look at; each panel's own button switches its source on.
    var SN_PANELS = { osm: "sn-panel-osm", tiles: "walk-tiles-popup", cdot: "cdot-popup", fs: "featureserver-popup" };
    var SN_NAMES = { osm: "OpenStreetMap", tiles: "FLM Walk Tiles", cdot: "CDOT road layers", fs: "Local FeatureServer" };
    // Same precedence as road-network.js: tiles, then FeatureServer, then CDOT.
    function snActiveSource() {
      if (App.walkTilesSource && App.walkTilesSource.isActive()) return "tiles";
      if (App.featureServerSource && App.featureServerSource.isActive()) return "fs";
      if (App.cdotSource && App.cdotSource.isActive()) return "cdot";
      return "osm";
    }
    var SN_LOADED_NAMES = { overpass: "OpenStreetMap", "walk-tiles": "FLM Walk Tiles", cdot: "CDOT road layers", featureserver: "Local FeatureServer", file: "a file" };
    function snRenderStatus() {
      var el = document.getElementById("snStatus");
      if (!el) return;
      var line1 = "Next downloads use: " + SN_NAMES[snActiveSource()];
      var line2;
      if (typeof App.roadNetworkLoaded === "function" && App.roadNetworkLoaded()) {
        var src = typeof App.roadNetworkSource === "function" ? App.roadNetworkSource() : "";
        line2 = "Streets loaded" + (SN_LOADED_NAMES[src] ? " from " + SN_LOADED_NAMES[src] : "") + ".";
      } else {
        line2 = "No streets loaded yet. Analyses download them when needed.";
      }
      el.textContent = "";
      var b = document.createElement("strong"); b.textContent = line1;
      el.appendChild(b);
      el.appendChild(document.createElement("br"));
      el.appendChild(document.createTextNode(line2));
    }
    function snShowPanel(key) {
      Object.keys(SN_PANELS).forEach(function (k) {
        var p = document.getElementById(SN_PANELS[k]);
        if (p) p.style.display = k === key ? "block" : "none";
      });
      var rb = streetNetPopup && streetNetPopup.querySelector('input[name="sn-source"][value="' + key + '"]');
      if (rb) rb.checked = true;
      if (key === "tiles" && App.walkTilesSource) App.walkTilesSource.renderInfo();
      if (key === "cdot" && App.cdotSource) App.cdotSource.renderInfo();
      if (key === "fs" && App.featureServerSource) App.featureServerSource.renderInfo();
    }
    function snClose() {
      if (!streetNetPopup) return;
      streetNetPopup.style.display = "none";
      // Hide the panels too: the source modules redraw a panel only while it shows.
      Object.keys(SN_PANELS).forEach(function (k) {
        var p = document.getElementById(SN_PANELS[k]);
        if (p) p.style.display = "none";
      });
    }
    // App.openStreetNetwork(key?) opens the dialog on a source's panel (default: the active one).
    App.openStreetNetwork = function (key) {
      if (!streetNetPopup) return;
      addDataDropdown.style.display = "none";
      lodesPopup.style.display = "none";
      streetNetPopup.style.display = "block";
      snShowPanel(SN_PANELS[key] ? key : snActiveSource());
      snRenderStatus();
    };
    var snBtn = document.getElementById("ad-street-network");
    if (snBtn && streetNetPopup) {
      snBtn.addEventListener("click", function () {
        if (streetNetPopup.style.display !== "none") snClose();
        else App.openStreetNetwork();
      });
      document.getElementById("street-net-popup-close").addEventListener("click", snClose);
      streetNetPopup.querySelectorAll('input[name="sn-source"]').forEach(function (rb) {
        rb.addEventListener("change", function () { if (rb.checked) snShowPanel(rb.value); });
      });
      document.getElementById("road-net-download").addEventListener("click", async function () {
        if (typeof App.fetchRoadNetwork === "function") await App.fetchRoadNetwork();
        snRenderStatus();
      });
      ["street-source-changed", "walk-tiles-source-changed"].forEach(function (ev) {
        document.addEventListener(ev, function () {
          if (streetNetPopup.style.display !== "none") snRenderStatus();
        });
      });
    }

    // Download
    document.getElementById("lodes-popup-download").addEventListener("click", function () {
      var selected = lodesStateList ? lodesStateList.querySelector("input[type=radio]:checked") : null;
      if (!selected) { App.setStatus("No state selected."); return; }
      var abbr = selected.value;
      var year = "2023";
      var url = "https://lehd.ces.census.gov/data/lodes/LODES8/" + abbr + "/wac/" + abbr + "_wac_S000_JT00_" + year + ".csv.gz";
      App.startDownload(url, abbr + "_wac_S000_JT00_" + year + ".csv.gz");
      App.setStatus("Downloading " + abbr.toUpperCase() + " LODES data\u2026");
    });

    // Add to Map
    document.getElementById("lodes-popup-add").addEventListener("click", function () {
      lodesFileInput.value = "";
      lodesFileInput.click();
    });

    lodesFileInput.addEventListener("change", async function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      this.value = "";
      try {
        var jobsMap = await App.parseLodesFromUploadedFile(file);
        App.mergeLodesFile(jobsMap, file.name);
        App.setStatus("LODES loaded (" + file.name + ")");
        updateAddDataClearIcons();
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      } catch (err) {
        App.setStatus("LODES error: " + String(err && err.message ? err.message : err));
      }
    });

    // Reset session button: clear everything AND localStorage
    var resetBtn = document.getElementById("reset");
    if (resetBtn) {
      resetBtn.addEventListener("click", function () {
        if (!confirm("Reset session? This clears all features, settings, and saved data. This cannot be undone.")) return;
        if (typeof App.cache !== "undefined") App.cache.reset();
        if (typeof App.clearRoadNetwork === "function") App.clearRoadNetwork();
        if (typeof App.clearCensusOverlay === "function") App.clearCensusOverlay();
        if (typeof App.clearPresentOverlays === "function") App.clearPresentOverlays();
        clearModules();
        notifyProject();
      });
    }

    // ---- Import / Export / Add Data (toolbar buttons) ----
    var importFileInput = document.getElementById("fp-import-file");
    var exportDropdown = document.getElementById("export-dropdown");
    var addDataDropdown = document.getElementById("add-data-dropdown");

    // Export scope toggle (All vs Visible only) — read by the format handler below.
    var exportScope = "all";
    var exportScopeRow = document.getElementById("export-scope-row");
    if (exportScopeRow) {
      // Prevent the document-level "close all dropdowns" click listener (below)
      // from closing this dropdown before the user can pick a format button.
      exportScopeRow.addEventListener("click", function (e) { e.stopPropagation(); });
      exportScopeRow.addEventListener("change", function (e) {
        if (e.target && e.target.name === "export-scope") exportScope = e.target.value;
      });
    }

    // Import file button (inside Add Data dropdown) → open file picker
    document.getElementById("import-file-btn").addEventListener("click", function () {
      addDataDropdown.style.display = "none";
      importFileInput.value = "";
      importFileInput.click();
    });

    // GeoPackage menu item → its own hidden file input, so the picked file goes straight
    // to the GeoPackage loader and never through the extension router
    var gpkgFileInput = document.getElementById("ad-gpkg-file");
    document.getElementById("ad-gpkg").addEventListener("click", function () {
      addDataDropdown.style.display = "none";
      gpkgFileInput.value = "";
      gpkgFileInput.click();
    });
    gpkgFileInput.addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      if (typeof App.gpkgOpenFile === "function") App.gpkgOpenFile(file);
      e.target.value = "";
    });

    // Municipal Boundaries toggle
    var _muniBoundariesActive = false;
    // Any caller that hides the boundaries (the Layers panel's Remove layer, too)
    // must also reset this flag, or the next Add Data click toggles them "off"
    // again and the × icon lies about what is on the map.
    if (typeof App.toggleMuniBoundaries === "function") {
      var _toggleMuni = App.toggleMuniBoundaries;
      App.toggleMuniBoundaries = function (show) {
        if (!show) {
          _muniBoundariesActive = false;
          var mb = document.getElementById("muni-boundaries-btn");
          if (mb) mb.classList.remove("add-data-active");
        }
        return _toggleMuni.apply(this, arguments);
      };
    }
    document.getElementById("muni-boundaries-btn").addEventListener("click", function () {
      addDataDropdown.style.display = "none";
      _muniBoundariesActive = !_muniBoundariesActive;
      this.classList.toggle("add-data-active", _muniBoundariesActive);
      if (typeof App.toggleMuniBoundaries === "function") App.toggleMuniBoundaries(_muniBoundariesActive);
    });

    // ---- Add Data clear + eye icons ----
    var _CLRSVG = '<svg width="11" height="11" viewBox="0 0 11 11" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="5.5" cy="5.5" r="4.5"/><line x1="3.5" y1="3.5" x2="7.5" y2="7.5"/><line x1="7.5" y1="3.5" x2="3.5" y2="7.5"/></svg>';
    var _EYESVG_OPEN   = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1 6s2.5-4 5-4 5 4 5 4-2.5 4-5 4-5-4-5-4z"/><circle cx="6" cy="6" r="1.5"/></svg>';
    var _EYESVG_CLOSED = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><path d="M1 6s2.5-4 5-4 5 4 5 4-2.5 4-5 4-5-4-5-4z"/><circle cx="6" cy="6" r="1.5"/><line x1="2" y1="10" x2="10" y2="2"/></svg>';

    var _adClrCfgs = [
      {
        // One Add Data row for every GeoPackage import: the eye toggles them
        // all, × removes them all; the Layers panel handles them one by one.
        btnId: "ad-gpkg",
        isLoaded: function () { return typeof App.gpkgLoaded === "function" && App.gpkgLoaded(); },
        clear: function () { if (typeof App.gpkgClearAll === "function") App.gpkgClearAll(); },
        hasEye: true,
        isVisible: function () { return typeof App.gpkgVisible === "function" && App.gpkgVisible(); },
        setVisible: function (v) { if (typeof App.gpkgSetVisible === "function") App.gpkgSetVisible(v); }
      },
      {
        btnId: "gtfs-load-btn",
        isLoaded: function () {
          return !!(App.map && typeof App.map.getLayer === "function" && App.map.getLayer("gtfs-shapes-layer"));
        },
        clear: function () {
          if (typeof App.clearGTFS === "function") App.clearGTFS();
        },
        hasEye: true,
        isVisible: function () {
          return !!(App.map.getLayer("gtfs-shapes-layer") &&
            App.map.getLayoutProperty("gtfs-shapes-layer", "visibility") !== "none");
        },
        setVisible: function (v) {
          if (typeof App.setGtfsLayersVisible === "function") App.setGtfsLayersVisible(v);
        }
      },
      {
        btnId: "lodes-employment-btn",
        isLoaded: function () { return !!App.lodesData; },
        clear: function () {
          if (typeof App.clearLodesData === "function") App.clearLodesData();
        }
      },
      {
        osmCat: "bus_stops",
        isLoaded: function () {
          return typeof App.osmActiveCategory === "function" && App.osmActiveCategory() === "bus_stops";
        },
        clear: function () {
          if (typeof App.osmToggleCategory === "function") App.osmToggleCategory("bus_stops");
        },
        hasEye: true,
        isVisible: function () {
          return !!(App.map.getLayer("osm-points-layer") &&
            App.map.getLayoutProperty("osm-points-layer", "visibility") !== "none");
        },
        setVisible: function (v) {
          if (App.map.getLayer("osm-points-layer"))
            App.map.setLayoutProperty("osm-points-layer", "visibility", v ? "visible" : "none");
        }
      },
      {
        osmCat: "transit_routes",
        isLoaded: function () {
          return typeof App.osmActiveCategory === "function" && App.osmActiveCategory() === "transit_routes";
        },
        clear: function () {
          if (typeof App.osmToggleCategory === "function") App.osmToggleCategory("transit_routes");
        },
        hasEye: true,
        isVisible: function () {
          return !!(App.map.getLayer("osm-lines-layer") &&
            App.map.getLayoutProperty("osm-lines-layer", "visibility") !== "none");
        },
        setVisible: function (v) {
          if (App.map.getLayer("osm-lines-layer"))
            App.map.setLayoutProperty("osm-lines-layer", "visibility", v ? "visible" : "none");
        }
      },
      {
        btnId: "osm-poi-btn",
        isLoaded: function () {
          return typeof App.osmPoiLoaded === "function" && App.osmPoiLoaded();
        },
        clear: function () {
          if (typeof App.clearOsmPois === "function") App.clearOsmPois();
        },
        hasEye: true,
        isVisible: function () {
          return !!(App.map.getLayer("osm-poi-layer") &&
            App.map.getLayoutProperty("osm-poi-layer", "visibility") !== "none");
        },
        setVisible: function (v) {
          if (typeof App.setOsmPoiLayerVisible === "function") App.setOsmPoiLayerVisible(v);
        }
      },
      {
        // × unloads the streets; the chosen source stays (switch it in the dialog).
        btnId: "ad-street-network",
        isLoaded: function () {
          return typeof App.roadNetworkLoaded === "function" && App.roadNetworkLoaded();
        },
        // × unloads; the stored copy stays (Layers panel "Delete downloaded streets" removes it).
        clear: function () {
          if (typeof App.unloadRoadNetwork === "function") App.unloadRoadNetwork();
        }
      },
      {
        btnId: "muni-boundaries-btn",
        isLoaded: function () { return _muniBoundariesActive; },
        clear: function () {
          _muniBoundariesActive = false;
          var b = document.getElementById("muni-boundaries-btn");
          if (b) b.classList.remove("add-data-active");
          if (typeof App.toggleMuniBoundaries === "function") App.toggleMuniBoundaries(false);
        },
        hasEye: true,
        isVisible: function () {
          return !!(App.map.getLayer("muni-boundaries-line") &&
            App.map.getLayoutProperty("muni-boundaries-line", "visibility") !== "none");
        },
        setVisible: function (v) {
          if (typeof App.setMuniBoundariesLayerVisible === "function") App.setMuniBoundariesLayerVisible(v);
        }
      }
    ];

    _adClrCfgs.forEach(function (cfg) {
      var btn = cfg.btnId
        ? document.getElementById(cfg.btnId)
        : addDataDropdown.querySelector("button[data-osm='" + cfg.osmCat + "']");
      if (!btn) return;

      // Eye icon (left of clear) — only for items with a persistent map layer
      if (cfg.hasEye) {
        var eyeSpan = document.createElement("span");
        eyeSpan.className = "add-data-eye";
        eyeSpan.style.display = "none";
        eyeSpan.addEventListener("click", function (e) {
          e.stopPropagation();
          cfg.setVisible(!cfg.isVisible());
          updateAddDataClearIcons();
        });
        btn.appendChild(eyeSpan);
        cfg._eyeSpan = eyeSpan;
      }

      // Clear icon (right)
      var span = document.createElement("span");
      span.className = "add-data-clr";
      span.innerHTML = _CLRSVG;
      span.style.display = "none";
      span.addEventListener("click", function (e) {
        e.stopPropagation();
        cfg.clear();
        updateAddDataClearIcons();
        notifyProject();
        if (typeof App.cache !== "undefined") App.cache.save();
      });
      btn.appendChild(span);
      cfg._span = span;
    });

    function updateAddDataClearIcons() {
      _adClrCfgs.forEach(function (cfg) {
        var loaded = cfg.isLoaded();
        if (cfg._span) cfg._span.style.display = loaded ? "inline-flex" : "none";
        if (cfg._eyeSpan) {
          cfg._eyeSpan.style.display = loaded ? "inline-flex" : "none";
          if (loaded) cfg._eyeSpan.innerHTML = cfg.isVisible() ? _EYESVG_OPEN : _EYESVG_CLOSED;
        }
      });
      // Keep the Layers panel in sync when reference layers load/clear/toggle.
      if (typeof App.refreshLayersPanel === "function") App.refreshLayersPanel();
    }
    App.updateAddDataClearIcons = updateAddDataClearIcons;

    // Route imported file by extension
    importFileInput.addEventListener("change", function (e) {
      var file = e.target.files && e.target.files[0];
      if (!file) return;
      var ext = (file.name.split(".").pop() || "").toLowerCase();
      if (ext === "geojson") {
        if (typeof App.loadRoadNetworkFromFile === "function") App.loadRoadNetworkFromFile(file);
        return;
      }
      // A GeoPackage is read directly by gpkg-layers.js and does not need App.cache
      if (ext === "gpkg") {
        if (typeof App.gpkgOpenFile === "function") App.gpkgOpenFile(file);
        return;
      }
      if (typeof App.cache === "undefined") return;
      if (ext === "json") {
        App.cache.importFromFile(file);
      } else if (ext === "csv") {
        App.cache.importCSV(file);
      } else if (ext === "kml" || ext === "kmz") {
        App.cache.importKML(file);
      } else if (ext === "shp" || ext === "zip") {
        App.cache.importSHP(file);
      } else {
        alert("Unsupported file format: ." + ext + "\nSupported: .json, .csv, .kml, .kmz, .shp, .zip, .geojson, .gpkg");
      }
    });

    // Analysis button → toggle dropdown
    document.getElementById("analysis-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      exportDropdown.style.display = "none";
      if (addDataDropdown) addDataDropdown.style.display = "none";
      if (saveStateDropdown) saveStateDropdown.style.display = "none";
      var isOpen = analysisDropdown.style.display !== "none";
      analysisDropdown.style.display = isOpen ? "none" : "block";
    });

    // Export button → toggle dropdown
    document.getElementById("export-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      if (addDataDropdown) addDataDropdown.style.display = "none";
      if (analysisDropdown) analysisDropdown.style.display = "none";
      if (saveStateDropdown) saveStateDropdown.style.display = "none";
      var isOpen = exportDropdown.style.display !== "none";
      exportDropdown.style.display = isOpen ? "none" : "block";
      // Selected GTFS stops (CSV): only while a feed is loaded and stops are selected.
      var stopBtn = document.getElementById("export-gtfs-stops");
      if (stopBtn) {
        var stopCount = 0, feedOn = false;
        if (App.gtfsStops && typeof App.gtfsStops.count === "function") {
          stopCount = App.gtfsStops.count().total;
          feedOn = typeof App.gtfsRouteIndex === "function" && !!App.gtfsRouteIndex() ||
            (typeof App.gtfsStops.isAvailable === "function" &&
             App.gtfsStops.isAvailable().reason !== "Load a GTFS feed first");
        }
        var showStops = feedOn && stopCount > 0;
        stopBtn.style.display = showStops ? "" : "none";
        if (showStops) stopBtn.textContent = "Selected GTFS stops (CSV) · " + stopCount;
      }
    });

    // Export dropdown item click
    exportDropdown.addEventListener("click", function (e) {
      var btn = e.target.closest("button[data-format]");
      if (!btn) return;
      exportDropdown.style.display = "none";
      var fmt = btn.getAttribute("data-format");
      if (fmt === "road-network") {
        if (typeof App.exportRoadNetwork === "function") App.exportRoadNetwork();
        return;
      }
      if (fmt === "gtfs-stops") {
        if (App.gtfsStops && typeof App.gtfsStops.exportCSV === "function") App.gtfsStops.exportCSV();
        return;
      }
      if (fmt === "gtfs-export") { if (typeof App.openGtfsExportDialog === "function") App.openGtfsExportDialog(); return; }
      if (typeof App.cache === "undefined") return;
      if (fmt === "json-features") App.cache.exportFeaturesOnly(exportScope);
      else if (fmt === "json-all") App.cache.exportToFile(exportScope);
      else if (fmt === "csv") App.cache.exportCSV(exportScope);
      else if (fmt === "kml") App.cache.exportKML(exportScope);
      else if (fmt === "shp") App.cache.exportSHP(exportScope);
      else if (fmt === "share-link") App.cache.exportShareLink();
    });

    // ---- Add Data dropdown ----
    document.getElementById("add-data-btn").addEventListener("click", function (e) {
      e.stopPropagation();
      exportDropdown.style.display = "none";
      if (analysisDropdown) analysisDropdown.style.display = "none";
      if (saveStateDropdown) saveStateDropdown.style.display = "none";
      // The street dialog opens at the menu's own position, so the two would overlap.
      if (streetNetPopup && streetNetPopup.style.display !== "none") snClose();
      var isOpen = addDataDropdown.style.display !== "none";
      addDataDropdown.style.display = isOpen ? "none" : "block";
      // Highlight active category
      if (!isOpen) {
        var active = typeof App.osmActiveCategory === "function" ? App.osmActiveCategory() : null;
        addDataDropdown.querySelectorAll("button[data-osm]").forEach(function (btn) {
          btn.classList.toggle("add-data-active", btn.getAttribute("data-osm") === active);
        });
        updateAddDataClearIcons();
      }
    });

    addDataDropdown.addEventListener("click", function (e) {
      // OSM layer buttons
      var btn = e.target.closest("button[data-osm]");
      if (!btn) return;
      addDataDropdown.style.display = "none";
      var cat = btn.getAttribute("data-osm");
      if (typeof App.osmToggleCategory === "function") App.osmToggleCategory(cat);
    });

    // ---- Save / Load State dropdown ----
    var saveStateBtn       = document.getElementById("save-state-btn");
    var saveStateDropdown  = document.getElementById("save-state-dropdown");
    var saveStateFileInput = document.getElementById("save-state-file-input");
    var saveStateRecents   = document.getElementById("save-state-recents");

    var _hasFSA = typeof window.showOpenFilePicker === "function";

    function _formatRecentDate(ts) {
      if (!ts) return "";
      var d = new Date(ts);
      var now = Date.now();
      var diffHours = (now - ts) / 3600000;
      if (diffHours < 24) {
        return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
      }
      return d.toLocaleDateString([], { month: "short", day: "numeric" });
    }

    var _recentById = {};   // listed entries, so a click has the handle without an IDB await

    function renderRecents() {
      if (!saveStateRecents) return;
      if (!_hasFSA || !App.cache || typeof App.cache.listRecents !== "function") {
        saveStateRecents.style.display = "none";
        return;
      }
      App.cache.listRecents().then(function (entries) {
        _recentById = {};
        (entries || []).forEach(function (en) { _recentById[en.id] = en; });
        if (!entries || entries.length === 0) {
          saveStateRecents.style.display = "none";
          saveStateRecents.innerHTML = "";
          return;
        }
        var html = '<div class="save-state-recents-header">RECENT PROJECTS</div>';
        for (var i = 0; i < entries.length; i++) {
          var e = entries[i];
          var nameEsc = String(e.name).replace(/[&<>"']/g, function (c) {
            return { "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" }[c];
          });
          html +=
            '<div class="save-state-recent-item" data-id="' + e.id + '" title="' + nameEsc + '">' +
              '<span class="save-state-recent-name">' + nameEsc + '</span>' +
              '<span class="save-state-recent-date">' + _formatRecentDate(e.savedAt) + '</span>' +
              '<button class="save-state-recent-remove" data-id="' + e.id + '" title="Remove from list" aria-label="Remove">&times;</button>' +
            '</div>';
        }
        saveStateRecents.innerHTML = html;
        saveStateRecents.style.display = "block";
      });
    }

    // Let cache.js notify us when recents change (after add/remove from elsewhere)
    App.onRecentsChanged = renderRecents;

    if (saveStateBtn && saveStateDropdown) {
      saveStateBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        exportDropdown.style.display = "none";
        addDataDropdown.style.display = "none";
        if (analysisDropdown) analysisDropdown.style.display = "none";
        var isOpen = saveStateDropdown.style.display !== "none";
        saveStateDropdown.style.display = isOpen ? "none" : "block";
        if (!isOpen) renderRecents();
      });

      var saveBtn = document.getElementById("save-state-save");
      if (saveBtn) {
        saveBtn.addEventListener("click", function () {
          saveStateDropdown.style.display = "none";
          if (App.cache && typeof App.cache.exportFullState === "function") {
            App.cache.exportFullState();
          }
        });
      }

      var loadBtn = document.getElementById("save-state-load");
      if (loadBtn) {
        loadBtn.addEventListener("click", async function () {
          saveStateDropdown.style.display = "none";
          if (_hasFSA) {
            try {
              var handles = await window.showOpenFilePicker({
                types: [{ description: "JSON Session File", accept: { "application/json": [".json"] } }],
                multiple: false
              });
              var handle = handles && handles[0];
              if (!handle) return;
              var file = await handle.getFile();
              App.cache.importFullState(file, handle);
            } catch (err) {
              if (err && err.name === "AbortError") return;
              console.warn("Load state failed:", err);
              App.setStatus("Load state failed: " + (err.message || err));
            }
          } else if (saveStateFileInput) {
            saveStateFileInput.value = "";
            saveStateFileInput.click();
          }
        });
      }

      // Fallback hidden input (used on Firefox/Safari only)
      if (saveStateFileInput) {
        saveStateFileInput.addEventListener("change", function (e) {
          var file = e.target.files && e.target.files[0];
          if (!file) return;
          if (App.cache && typeof App.cache.importFullState === "function") {
            App.cache.importFullState(file);
          }
        });
      }

      // Recent Projects: open / remove handlers (event delegation)
      if (saveStateRecents) {
        saveStateRecents.addEventListener("click", function (e) {
          e.stopPropagation();
          var removeBtn = e.target.closest(".save-state-recent-remove");
          if (removeBtn) {
            var rid = parseInt(removeBtn.getAttribute("data-id"), 10);
            if (!isNaN(rid) && App.cache && typeof App.cache.removeRecent === "function") {
              App.cache.removeRecent(rid).then(renderRecents);
            }
            return;
          }
          var item = e.target.closest(".save-state-recent-item");
          if (item) {
            var id = parseInt(item.getAttribute("data-id"), 10);
            if (!isNaN(id) && App.cache && typeof App.cache.openRecent === "function") {
              saveStateDropdown.style.display = "none";
              App.cache.openRecent(id, _recentById[id]);
            }
          }
        });
      }
    }

    // Close dropdowns on outside click or Escape
    var searchResults = document.getElementById("search-results");
    document.addEventListener("click", function () {
      exportDropdown.style.display = "none";
      addDataDropdown.style.display = "none";
      if (analysisDropdown) analysisDropdown.style.display = "none";
      if (saveStateDropdown) saveStateDropdown.style.display = "none";
    });
    document.addEventListener("keydown", function (e) {
      if (e.key === "Escape") {
        exportDropdown.style.display = "none";
        addDataDropdown.style.display = "none";
        if (analysisDropdown) analysisDropdown.style.display = "none";
        if (saveStateDropdown) saveStateDropdown.style.display = "none";
        if (searchResults) searchResults.style.display = "none";
        if (typeof _closeFpSlider === "function") _closeFpSlider();
      }
    });

    // ---- Whole-row click for feature checklists (UI only) ----
    // Rows are div.rf-feature-check-row > input[type=checkbox] + label + span.badge.
    // Only the box and label toggled; clicks on row padding or the badge did nothing.
    // One delegated listener covers every module: it toggles the checkbox and
    // dispatches a real "change" event so each module's handler runs as normal.
    document.addEventListener("click", function (e) {
      var row = e.target.closest && e.target.closest(".rf-feature-check-row");
      if (!row) return;
      if (e.target.tagName === "INPUT") return;          // the box itself
      var cb = row.querySelector('input[type="checkbox"]');
      if (!cb || cb.disabled) return;
      var lbl = e.target.closest("label");
      if (lbl) {
        // Skip labels that already toggle on their own: most modules attach a
        // handler that calls preventDefault() (which has run by the time this
        // bubbles to document), and a for=/wrapping label toggles natively.
        if (e.defaultPrevented || lbl.htmlFor || lbl.contains(cb)) return;
      }
      cb.checked = !cb.checked;
      cb.dispatchEvent(new Event("change", { bubbles: true }));
    });

    // Re-apply opacity + line width after layers are recreated.
    (function () {
      function _wrapRender(fnName, applyFn) {
        var orig = App[fnName];
        if (typeof orig !== "function") return;
        App[fnName] = function () {
          orig.apply(this, arguments);
          applyFn();
        };
      }
      _wrapRender("rebuildBuffers",     function () { App.applyFeatureOpacity("buffer"); App.applyBufferLineWidth(); });
      _wrapRender("rebuildLineBuffers", function () { App.applyFeatureOpacity("buffer"); App.applyBufferLineWidth(); });
      _wrapRender("rebuildRouteBuffers",function () { App.applyFeatureOpacity("buffer"); App.applyBufferLineWidth(); });
      _wrapRender("renderPointLayers",  function () { App.applyFeatureOpacity("point");  App.applyLineWidth("point"); });
      _wrapRender("renderLineLayers",   function () { App.applyFeatureOpacity("line");   App.applyLineWidth("line"); });
      _wrapRender("renderRouteLayers",  function () { App.applyFeatureOpacity("route");  App.applyLineWidth("route"); });
      _wrapRender("renderPolygonLayers",function () { App.applyFeatureOpacity("polygon"); App.applyLineWidth("polygon"); });
    })();

    // Restore session: shared link takes priority over localStorage
    var _sharedLoaded = typeof App.cache !== "undefined" && App.cache.loadShareLink();
    if (_sharedLoaded) {
      notifyProject();
    } else if (typeof App.cache !== "undefined" && App.cache.restore()) {
      App.setStatus("Session restored");
      notifyProject();
    }

    // The road network is too large for the session cache, so it lives in its
    // own IndexedDB store and restores separately (and asynchronously) — see
    // App.restoreCachedNetwork() in js/core/road-network.js. Runs after the
    // session restore above so connectors and excluded ways are already
    // registered and get re-applied by the rebuild it triggers. notifyProject()
    // re-runs so modules gated on "is a network loaded" (Walkshed's Calculate
    // button, Transit Travelshed's coverage warning) pick it up.
    if (typeof App.restoreCachedNetwork === "function") {
      App.restoreCachedNetwork().then(function (restored) {
        if (restored) notifyProject();
      }).catch(function (e) {
        console.warn("Road network cache restore failed:", e);
      });
    }

    // CDOT first, so the tile dialog knows at once that it is paused.
    if (App.cdotSource && typeof App.cdotSource.restore === "function") {
      App.cdotSource.restore();
    }
    if (App.featureServerSource && typeof App.featureServerSource.restore === "function") {
      App.featureServerSource.restore();
    }

    // The FLM tile source is a per-browser setting (a URL), not session data, so
    // it restores on its own; the source refreshes the menu and open panels itself.
    if (App.walkTilesSource && typeof App.walkTilesSource.restore === "function") {
      App.walkTilesSource.restore();
    }

    // Same idea for the GTFS feed: the session autosave holds only the stop
    // selection and hidden routes, so the feed's ZIP is kept in IndexedDB and
    // re-parsed here — see App.restoreCachedGTFS() in js/projects/gtfs.js. Also
    // after the session restore above, so the stop list and hidden sets are in
    // place before the feed arrives.
    if (typeof App.restoreCachedGTFS === "function") {
      App.restoreCachedGTFS().then(function (restored) {
        if (restored) notifyProject();
      }).catch(function (e) {
        console.warn("GTFS cache restore failed:", e);
      });
    }

    // GeoPackage imports, same approach: original file bytes in IndexedDB,
    // re-opened through the normal import path (App.restoreCachedGpkg in
    // js/core/gpkg-layers.js). Reference layers only, so nothing else waits on it.
    if (typeof App.restoreCachedGpkg === "function") App.restoreCachedGpkg();

    // "Start fresh" link in view-only banner
    var _viewOnlyFreshBtn = document.getElementById("view-only-start-fresh");
    if (_viewOnlyFreshBtn) {
      _viewOnlyFreshBtn.addEventListener("click", function (e) {
        e.preventDefault();
        window.location.hash = "";
        window.location.reload();
      });
    }
  });
})();
