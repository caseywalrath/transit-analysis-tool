// js/projects/transit-propensity.js
// Transit Propensity Index module: UI, choropleth + floating legend, export.
// Scoring lives in tpi-scoring.js. Detail: docs/reference/modules/transit-propensity.md
// Depends on: App namespace, TPI namespace (tpi-scoring.js), App.popup (popup.js), turf (CDN).
// Exports: App.getTpiWeights()

(function () {
  "use strict";
  var App = window.App = window.App || {};
  var TPI = window.TPI;

  // ---- Project-local state (persists across popup open/close) ----

  var _lastResult = null;
  var _weights = TPI.getDefaultWeights();
  var _pendingWeights = null;     // temporary copy while Adjust Weights modal is open
  // Checklist selection is remembered as the features the user UNCHECKED, by stable
  // { type, id } ref — array positions shift when an earlier feature is
  // deleted or merged. Anything not listed (including newly drawn features) is
  // checked. Run-time index arrays are still built from the live checkboxes.
  var _uncheckedRefs = [];
  var _selectedCorridor = "all";  // "all" | "route:<id>" | "line:<id>" | "point:<id>" | "polygon:<id>" (stable IDs, NOT array indices)
  var _stale = false;
  var _running = false;
  var _rescoreTimer = null;
  var _initialized = false;
  var _apportionByArea = false;
  var _apportionMethod = App.APPORTION_DEFAULT;   // "blockPop" | "area"; read only while _apportionByArea is on
  var _bufferMiles = App.ANALYSIS_BUFFER_DEFAULT_MILES;
  var _useDisplayBuffers = false;
  var _includeHidden = false;     // analyze features hidden on the map (docs/archive/hidden-features-analysis-plan.md)
  // Taken at run time so update() can tell a relevant change from an unrelated
  // hide/show (notifyProject fires on every visibility change).
  var _runSnap = null;            // { geom, hidden, refs: [{type,id}], includeHidden }

  function getTpiClass(score) {
    if (!Number.isFinite(score)) return "N/A";
    if (score < 2) return "Low";
    if (score < 3) return "Medium-Low";
    if (score < 4) return "Medium";
    if (score < 5) return "Medium-High";
    return "High";
  }

  // ---- DOM guard: only touch DOM when popup is open for this module ----

  function isPopupVisible() {
    return App.popup.isOpen() && App.popup.currentModuleId() === "transit-propensity";
  }

  // ---- Feature filter & union polygon helpers ----

  // Set by buildUnionFromFilter(), consumed immediately by runTPI() and
  // stashed on the result so getGeosInCorridor() can re-filter without a
  // re-run — gives access to the full buffer set (and its .count) without
  // changing buildUnionFromFilter's return type (still just the union polygon).
  var _lastBufferSet = null;

  function buildUnionFromFilter(filter) {
    var set = _useDisplayBuffers
      ? App.buildDisplayBufferSet(filter, { includeHidden: _includeHidden })
      : App.buildAnalysisBufferSet(filter, _bufferMiles, { includeHidden: _includeHidden });
    _lastBufferSet = set;
    return set.union;
  }

  // Record which checklist rows are unchecked (by ID). Called from every checkbox
  // change handler — never from a rebuild, so a restored selection isn't overwritten
  // by stale DOM.
  function captureChecklistSelection() {
    var el = document.getElementById("tpiFeatureChecklist");
    if (!el) return;
    var boxes = el.querySelectorAll("input[type=checkbox]");
    if (!boxes.length) return;
    var out = [];
    for (var i = 0; i < boxes.length; i++) {
      if (boxes[i].checked) continue;
      var id = parseInt(boxes[i].getAttribute("data-feature-id"), 10);
      if (Number.isFinite(id)) out.push({ type: boxes[i].getAttribute("data-type"), id: id });
    }
    _uncheckedRefs = out;
    if (App.cache && App.cache.save) App.cache.save();
  }

  function isRefUnchecked(type, id) {
    for (var i = 0; i < _uncheckedRefs.length; i++) {
      if (_uncheckedRefs[i].type === type && _uncheckedRefs[i].id === id) return true;
    }
    return false;
  }

  // { "route:<id>": bufferPolygon, ... } for every feature in an analysis buffer set.
  // byType is keyed by run-time array index; convert while those indices are live.
  function bufferSetByRef(set) {
    var out = {};
    if (!set || !set.byType) return out;
    Object.keys(set.byType).forEach(function (type) {
      var group = set.byType[type] || {};
      Object.keys(group).forEach(function (idx) {
        var key = App.featureRefKey(App.featureRef(type, parseInt(idx, 10)));
        if (key && group[idx]) out[key] = group[idx];
      });
    });
    return out;
  }

  function getFeatureFilter() {
    var el = document.getElementById("tpiFeatureChecklist");
    var routeIndices = [], lineIndices = [], pointIndices = [], polygonIndices = [];
    if (!el) {
      return { routeIndices: routeIndices, lineIndices: lineIndices,
               pointIndices: pointIndices, polygonIndices: polygonIndices };
    }
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      var cb = boxes[i];
      var type = cb.getAttribute("data-type");
      var idx  = parseInt(cb.getAttribute("data-idx"), 10);
      if (cb.checked && !cb.disabled) {   // disabled = hidden row (toggle off): kept checked, not analyzed
        if      (type === "route")   routeIndices.push(idx);
        else if (type === "line")    lineIndices.push(idx);
        else if (type === "point")   pointIndices.push(idx);
        else if (type === "polygon") polygonIndices.push(idx);
      }
    }
    return { routeIndices: routeIndices, lineIndices: lineIndices,
             pointIndices: pointIndices, polygonIndices: polygonIndices };
  }

  // Checked, enabled rows as stable refs — the features a run analyzes.
  function getRunRefs() {
    var el = document.getElementById("tpiFeatureChecklist");
    var out = [];
    if (!el) return out;
    var boxes = el.querySelectorAll("input[type=checkbox]");
    for (var i = 0; i < boxes.length; i++) {
      if (!boxes[i].checked || boxes[i].disabled) continue;
      var id = parseInt(boxes[i].getAttribute("data-feature-id"), 10);
      if (Number.isFinite(id)) out.push({ type: boxes[i].getAttribute("data-type"), id: id });
    }
    return out;
  }

  // Everything besides the hidden flag that changes a run and arrives via
  // notifyProject: feature edits (geometry/attributes), LODES, display-buffer radii.
  function runInputsSig() {
    var fs = App.featureSettings || {};
    return App.featureGeomSignature() + "#lodes:" + (App.lodesData ? (App.lodesFileName || "1") : "") +
      "#fs:" + JSON.stringify([fs.bufferRadius, fs.lineBufferRadius, fs.routeBufferRadius]);
  }

  function makeRunSnap(refs) {
    return { geom: runInputsSig(), refs: refs, hidden: App.hiddenSignature(refs), includeHidden: _includeHidden };
  }

  // True when the last run no longer matches the map: features changed, the hidden
  // state of a feature in the run's selection changed, or the toggle changed.
  function runIsOutdated() {
    if (!_runSnap) return true;
    if (_runSnap.includeHidden !== _includeHidden) return true;
    if (_runSnap.geom !== runInputsSig()) return true;
    return _runSnap.hidden !== App.hiddenSignature(_runSnap.refs);
  }

  // ---- Feature checklist ----

  function buildFeatureChecklist() {
    var el = document.getElementById("tpiFeatureChecklist");
    if (!el) return;

    el.innerHTML = "";
    var hasFeatures = false;

    function addRow(type, idx, name, badge, feature) {
      hasFeatures = true;
      var ref = App.featureRef(type, idx);
      var checked = !(ref && isRefUnchecked(type, ref.id));
      var row = document.createElement("div");
      row.className = "rf-feature-check-row";

      var cb = document.createElement("input");
      cb.type = "checkbox";
      cb.setAttribute("data-type", type);
      cb.setAttribute("data-idx", String(idx));
      if (ref) cb.setAttribute("data-feature-id", String(ref.id));
      cb.checked = checked;

      var lbl = document.createElement("label");
      lbl.style.cssText = "flex:1;cursor:pointer;";
      lbl.textContent = name;

      var badgeEl = document.createElement("span");
      badgeEl.className = "rf-feature-type-badge";
      badgeEl.textContent = badge;

      lbl.addEventListener("click", function (e) { e.preventDefault(); if (cb.disabled) return; cb.checked = !cb.checked; captureChecklistSelection(); markStale(); });
      cb.addEventListener("change", function () { captureChecklistSelection(); markStale(); });

      row.appendChild(cb);
      row.appendChild(lbl);
      row.appendChild(badgeEl);
      el.appendChild(row);
      App.decorateHiddenRow(row, cb, feature, _includeHidden);
    }

    var routes   = App.routes   || [];
    var lines    = App.lines    || [];
    var pts      = App.points   || [];
    var polys    = App.polygons || [];

    for (var ri = 0; ri < routes.length; ri++) addRow("route",   ri, (routes[ri].properties && routes[ri].properties.name) || ("Route "   + (ri + 1)), "R", routes[ri]);
    for (var li = 0; li < lines.length;  li++) addRow("line",    li, (lines[li].properties  && lines[li].properties.name)  || ("Line "    + (li + 1)), "L", lines[li]);
    for (var si = 0; si < pts.length;    si++) addRow("point",   si, (pts[si].properties    && pts[si].properties.name)    || ("Point " + (si + 1)), "S", pts[si]);
    for (var gi = 0; gi < polys.length;  gi++) addRow("polygon", gi, (polys[gi].properties  && polys[gi].properties.name)  || ("Polygon " + (gi + 1)), "P", polys[gi]);

    if (!hasFeatures) {
      el.innerHTML = '<div style="padding:6px;color:var(--muted);font-size:12px;">No features drawn.</div>';
    }

    buildCorridorDropdown();
  }

  // ---- Corridor dropdown ----

  function buildCorridorDropdown() {
    var sel = document.getElementById("tpiCorridorSelect");
    if (!sel) return;
    var prev = _selectedCorridor;   // a stable "type:<id>" key (restored sessions set it before the DOM exists)
    sel.innerHTML = '<option value="all">All features (system-wide)</option>';

    var routes   = App.routes   || [];
    var lines    = App.lines    || [];
    var pts      = App.points   || [];
    var polys    = App.polygons || [];
    var opt;

    for (var ri = 0; ri < routes.length; ri++) {
      opt = document.createElement("option");
      opt.value = App.featureRefKey(App.featureRef("route", ri));
      opt.textContent = (routes[ri].properties && routes[ri].properties.name) || ("Route " + (ri + 1));
      sel.appendChild(opt);
    }
    for (var li = 0; li < lines.length; li++) {
      opt = document.createElement("option");
      opt.value = App.featureRefKey(App.featureRef("line", li));
      opt.textContent = (lines[li].properties && lines[li].properties.name) || ("Line " + (li + 1));
      sel.appendChild(opt);
    }
    for (var si = 0; si < pts.length; si++) {
      opt = document.createElement("option");
      opt.value = App.featureRefKey(App.featureRef("point", si));
      opt.textContent = (pts[si].properties && pts[si].properties.name) || ("Point " + (si + 1));
      sel.appendChild(opt);
    }
    for (var gi = 0; gi < polys.length; gi++) {
      opt = document.createElement("option");
      opt.value = App.featureRefKey(App.featureRef("polygon", gi));
      opt.textContent = (polys[gi].properties && polys[gi].properties.name) || ("Polygon " + (gi + 1));
      sel.appendChild(opt);
    }

    // Restore previous selection if still valid
    if (prev && sel.querySelector('option[value="' + prev + '"]')) {
      sel.value = prev;
    } else {
      _selectedCorridor = "all";
      sel.value = "all";
    }
  }

  // ---- Filter geos to selected corridor ----

  function getGeosInCorridor(result, corridor) {
    if (!corridor || corridor === "all") return result.geos;
    // Buffers are looked up by stable "type:<id>" key (captured at run time), so a
    // feature deleted or merged since the run can't shift this onto another one.
    var bufferPoly = (result && result.bufferByRef) ? result.bufferByRef[corridor] : null;
    if (!bufferPoly) return result.geos;
    return result.geos.filter(function (geo) {
      try { return turf.booleanIntersects(geo, bufferPoly); } catch (e) { return false; }
    });
  }

  // ---- Geography list display ----

  function displayGeographyList(result, corridor) {
    if (!isPopupVisible()) return;

    var resultsEl = document.getElementById("tpiResults");
    var emptyEl   = document.getElementById("tpiEmptyState");
    if (resultsEl) resultsEl.style.display = "";
    if (emptyEl)   emptyEl.style.display   = "none";

    // Update corridor label
    var labelEl = document.getElementById("tpiCorridorLabel");
    if (labelEl) {
      if (!corridor || corridor === "all") {
        labelEl.textContent = "";
      } else {
        var sel = document.getElementById("tpiCorridorSelect");
        if (sel) {
          var opt = sel.querySelector('option[value="' + corridor + '"]');
          labelEl.textContent = opt ? "\u2014 " + opt.textContent : "";
        }
      }
    }

    var filteredGeos = getGeosInCorridor(result, corridor);
    var listEl = document.getElementById("tpiGeoList");
    if (!listEl) return;
    listEl.innerHTML = "";

    if (!filteredGeos.length) {
      listEl.innerHTML = '<div style="padding:8px;color:var(--muted);font-size:12px;">No geographies found in selected corridor.</div>';
      updateSummaryStats(result, []);
      return;
    }

    // Sort by composite TPI descending
    var sorted = filteredGeos.slice().sort(function (a, b) {
      var sa = result.scores.get(a.properties && a.properties.GEOID);
      var sb = result.scores.get(b.properties && b.properties.GEOID);
      var ca = (sa && Number.isFinite(sa.composite)) ? sa.composite : -1;
      var cb2 = (sb && Number.isFinite(sb.composite)) ? sb.composite : -1;
      return cb2 - ca;
    });

    // Active factors (non-zero effective weight)
    var activeFactors = TPI.FACTORS.filter(function (f) {
      return (result.effectiveWeights[f.id] || 0) > 0;
    });

    sorted.forEach(function (geo) {
      var geoid      = geo.properties && geo.properties.GEOID;
      if (!geoid) return;
      var scoreEntry = result.scores.get(geoid);
      var composite  = (scoreEntry && Number.isFinite(scoreEntry.composite)) ? scoreEntry.composite : null;
      var hasScore   = composite !== null;

      // Main row
      var row = document.createElement("div");
      row.className = "rf-route-score-row";

      var expandEl = document.createElement("span");
      expandEl.className = "rf-route-score-expand";
      expandEl.textContent = "\u25b6";

      var nameEl = document.createElement("span");
      nameEl.className = "rf-route-score-name";
      nameEl.textContent = geoid;

      var scoreEl = document.createElement("span");
      scoreEl.className = "rf-route-score-cdi";
      scoreEl.textContent = hasScore ? composite.toFixed(2) : "\u2014";

      var scaleEl = document.createElement("span");
      scaleEl.style.cssText = "font-size:10px;color:var(--muted);margin-left:2px;";
      scaleEl.textContent = "/ 5";

      row.appendChild(expandEl);
      row.appendChild(nameEl);
      row.appendChild(scoreEl);
      row.appendChild(scaleEl);

      // Detail panel
      var detail = document.createElement("div");
      detail.className = "rf-route-score-detail";
      detail.style.display = "none";

      if (hasScore && activeFactors.length) {
        var factorList = document.createElement("div");
        factorList.className = "rf-route-factor-list";

        activeFactors.forEach(function (f) {
          var fScore  = scoreEntry.factors[f.id];
          var hasF    = (fScore != null && Number.isFinite(fScore));
          var barPct  = hasF ? Math.round((fScore - 1) / 4 * 100) : 0;
          var barColor = hasF
            ? (fScore >= 4 ? "#68d391" : fScore >= 3 ? "#63b3ed" : "#fc8181")
            : "#e2e8f0";
          var ew = result.effectiveWeights[f.id] || 0;

          var fr = document.createElement("div");
          fr.className = "rf-route-factor-row";
          fr.innerHTML =
            '<span class="rf-route-factor-name">' + f.label + '</span>' +
            '<span class="rf-route-factor-weight">' + Math.round(ew) + '%</span>' +
            '<div class="rf-route-factor-bar-wrap">' +
              '<div class="rf-route-factor-bar" style="width:' + barPct + '%;background:' + barColor + ';"></div>' +
            '</div>' +
            '<span class="rf-route-factor-score">' + (hasF ? fScore.toFixed(1) : "\u2014") + '</span>';
          factorList.appendChild(fr);
        });
        detail.appendChild(factorList);
      } else {
        detail.innerHTML = '<div style="font-size:12px;color:var(--muted);padding:4px;">No factor data available.</div>';
      }

      row.addEventListener("click", function () {
        var expanded = detail.style.display !== "none";
        detail.style.display = expanded ? "none" : "";
        expandEl.textContent  = expanded ? "\u25b6" : "\u25bc";
      });

      listEl.appendChild(row);
      listEl.appendChild(detail);
    });

    updateSummaryStats(result, filteredGeos);
    updateFootnotes(result);
    updateExportButtons(true);
  }

  function updateSummaryStats(result, filteredGeos) {
    var scores = filteredGeos.map(function (g) {
      var e = result.scores.get(g.properties && g.properties.GEOID);
      return (e && Number.isFinite(e.composite)) ? e.composite : null;
    }).filter(function (s) { return s !== null; });

    var avg = scores.length
      ? scores.reduce(function (a, b) { return a + b; }, 0) / scores.length
      : null;

    var scoreEl = document.getElementById("tpiCorridorScore");
    if (scoreEl) scoreEl.textContent = avg !== null ? avg.toFixed(2) + " / 5" : "\u2014";

    var countEl = document.getElementById("tpiScoredCount");
    if (countEl) countEl.textContent = scores.length + " / " + filteredGeos.length;
  }

  function updateFootnotes(result) {
    var fallbackEl = document.getElementById("tpiFallbackNote");
    if (fallbackEl) {
      var fallbacks = result.tractFallbackFactors || [];
      if (fallbacks.length && !result.apportionByArea) {
        fallbackEl.textContent = "\u2020 Some factors only available at tract level; values applied to all block groups within each tract.";
        fallbackEl.style.display = "";
      } else {
        fallbackEl.style.display = "none";
      }
    }
    updateHiddenNote(result);
    var apportionEl = document.getElementById("tpiApportionNote");
    if (apportionEl) {
      if (result.apportionByArea) {
        var usedLabel = window.Apportion ? window.Apportion.methodLabel(result.apportionMethodUsed || "area") : "land area";
        apportionEl.textContent = "Apportionment active (" + usedLabel + "): values scaled by each geography's share inside the buffer." +
          (result.apportionNote ? " " + result.apportionNote : "");
        apportionEl.style.display = "";
      } else {
        apportionEl.style.display = "none";
      }
    }
  }

  function updateHiddenNote(result) {
    var el = document.getElementById("tpiHiddenNote");
    if (!el) return;
    var note = App.hiddenSelectionMessage((result && result.hiddenIncluded) || 0).notes;
    el.textContent = note;
    el.style.display = note ? "" : "none";
  }

  function updateExportButtons(enabled) {
    var gjBtn  = document.getElementById("tpiExportGeoJSON");
    var csvBtn = document.getElementById("tpiExportCSV");
    if (gjBtn)  gjBtn.disabled  = !enabled;
    if (csvBtn) csvBtn.disabled = !enabled;
  }

  // ---- Status + stale indicator (shared module-state UI) ----

  function setTpiStatus(msg, kind) {
    App.renderModuleState({
      statusEl: "tpiStatus",
      status: msg ? { kind: kind || "", message: msg } : null
    });
  }

  // Context-aware onboarding/empty hint shown when there are no results.
  function emptyHint() {
    var n = (App.points || []).length + (App.routes || []).length + (App.lines || []).length;
    if (!n) {
      return { need: "Draw a point, route, or line to begin.",
               action: "Then set a buffer radius and click Analyze System." };
    }
    return { need: "Select features and click Analyze System.",
             action: "Selected features define the normalization pool for scoring." };
  }

  function syncBufferControl() {
    var input = document.getElementById("tpiBufferMiles");
    var toggle = document.getElementById("tpiUseDisplayBuffers");
    if (input) {
      input.value = String(_bufferMiles);
      input.disabled = _useDisplayBuffers;
    }
    if (toggle) toggle.checked = _useDisplayBuffers;
  }

  // ---- Collapsible inputs (shared helper) ----

  function inputsSummary() {
    var geoEl = document.getElementById("tpiGeoLevel");
    var yearEl = document.getElementById("tpiYearSelect");
    var bufferEl = document.getElementById("tpiBufferMiles");
    var corridorEl = document.getElementById("tpiCorridorSelect");
    var count = document.querySelectorAll("#tpiFeatureChecklist input[type=checkbox]:checked").length;
    var geoLabel = geoEl && geoEl.value === "tract" ? "Tracts" : "Block groups";
    var corridorLabel = corridorEl && corridorEl.selectedOptions.length
      ? corridorEl.selectedOptions[0].textContent : "All features";
    return geoLabel + " \u00b7 " + (yearEl ? yearEl.value : "") + " \u00b7 " +
      (bufferEl ? bufferEl.value : _bufferMiles) + " mi \u00b7 " +
      count + " feature" + (count === 1 ? "" : "s") + " \u00b7 " + corridorLabel;
  }

  function renderInputs(collapsed) {
    App.renderModuleInputs({
      hostEl: document.querySelector(".tpi-body .rf-settings-col"),
      collapsed: collapsed,
      summary: inputsSummary(),
      onToggle: function (isCollapsed) {
        if (!App.popup || !App.popup.setLayoutMode) return;
        App.popup.setLayoutMode(isCollapsed && _lastResult ? "results" : "setup", true);
      }
    });
  }

  function markStale() {
    renderInputs();
    if (!_lastResult) return;
    _stale = true;
    if (!isPopupVisible()) return;
    App.renderModuleState({ statusEl: "tpiStatus", stale: true, onRerun: function () { runTPI(); } });
  }

  // ---- Weight sliders (live inside modal) ----

  function buildWeightSliders() {
    var container = document.getElementById("tpiWeightSliders");
    if (!container) return;
    container.innerHTML = "";

    var factors = TPI.FACTORS;
    for (var i = 0; i < factors.length; i++) {
      var f = factors[i];
      var w = (_weights[f.id] != null) ? _weights[f.id] : (f.defaultWeight || 0);

      var row = document.createElement("div");
      row.className = "tpi-slider-row";
      row.innerHTML =
        '<label class="tpi-slider-label" title="' + f.description + '">' + f.label + '</label>' +
        '<input type="range" class="tpi-slider" min="0" max="100" step="5" value="' + w + '" data-factor="' + f.id + '">' +
        '<input type="number" class="tpi-slider-value" id="tpiW_' + f.id + '" value="' + w + '" min="0" max="100" step="1" data-factor="' + f.id + '">';
      container.appendChild(row);

      var slider   = row.querySelector("input[type=range]");
      var numInput = row.querySelector("input[type=number]");
      slider.addEventListener("input",  onModalSliderChange);
      numInput.addEventListener("change", onModalNumberChange);
    }
    updateModalWeightSum();
  }

  function syncSlidersToWeights(weights) {
    var factors = TPI.FACTORS;
    for (var i = 0; i < factors.length; i++) {
      var f = factors[i];
      var w = (weights[f.id] != null) ? weights[f.id] : 0;
      var slider   = document.querySelector('.tpi-slider[data-factor="' + f.id + '"]');
      var numInput = document.getElementById("tpiW_" + f.id);
      if (slider)   slider.value   = String(w);
      if (numInput) numInput.value = String(w);
    }
    updateModalWeightSum();
  }

  function onModalSliderChange(e) {
    if (!_pendingWeights) return;
    var factorId = e.target.getAttribute("data-factor");
    _pendingWeights[factorId] = parseInt(e.target.value, 10);
    var numInput = document.getElementById("tpiW_" + factorId);
    if (numInput) numInput.value = String(_pendingWeights[factorId]);
    updateModalWeightSum();
  }

  function onModalNumberChange(e) {
    if (!_pendingWeights) return;
    var factorId = e.target.getAttribute("data-factor");
    var raw      = parseInt(e.target.value, 10);
    var clamped  = isNaN(raw) ? 0 : Math.max(0, Math.min(100, raw));
    e.target.value = String(clamped);
    _pendingWeights[factorId] = clamped;
    var slider = document.querySelector('.tpi-slider[data-factor="' + factorId + '"]');
    if (slider) slider.value = String(clamped);
    updateModalWeightSum();
  }

  function updateModalWeightSum() {
    var weights = _pendingWeights || _weights;
    var sum = 0;
    var factors = TPI.FACTORS;
    for (var i = 0; i < factors.length; i++) sum += (weights[factors[i].id] || 0);

    var sumEl      = document.getElementById("tpiWeightSum");
    var warnEl     = document.getElementById("tpiWeightWarn");
    var confirmBtn = document.getElementById("tpiWeightsConfirm");
    if (sumEl)      { sumEl.textContent = String(sum); sumEl.style.color = sum === 100 ? "" : "#e53e3e"; }
    if (warnEl)     warnEl.style.visibility = sum === 100 ? "hidden" : "visible";
    if (confirmBtn) confirmBtn.disabled = (sum !== 100);
    return sum;
  }

  function openWeightsModal() {
    _pendingWeights = Object.assign({}, _weights);
    syncSlidersToWeights(_pendingWeights);
    var modal = document.getElementById("tpiWeightsModal");
    if (modal) modal.style.display = "";
  }

  function closeWeightsModal(confirm) {
    var modal = document.getElementById("tpiWeightsModal");
    if (modal) modal.style.display = "none";
    if (confirm && _pendingWeights) {
      var oldJSON = JSON.stringify(_weights);
      _weights    = Object.assign({}, _pendingWeights);
      if (JSON.stringify(_weights) !== oldJSON) {
        var sum = 0;
        TPI.FACTORS.forEach(function (f) { sum += (_weights[f.id] || 0); });
        if (_lastResult && sum === 100) {
          clearTimeout(_rescoreTimer);
          _rescoreTimer = setTimeout(runInstantRescore, 300);
        } else {
          markStale();
        }
      }
    }
    _pendingWeights = null;
  }

  function resetModalToDefaults() {
    _pendingWeights = TPI.getDefaultWeights();
    syncSlidersToWeights(_pendingWeights);
  }

  // ---- Run TPI ----

  async function runTPI() {
    if (_running) return;
    // Everything the user ticked is hidden on the map (toggle off): say so.
    var checkedDisabled = document.querySelectorAll("#tpiFeatureChecklist input[type=checkbox]:checked:disabled").length;
    if (checkedDisabled > 0 && !getRunRefs().length) {
      setTpiStatus(App.hiddenSelectionMessage(0).error, "error");
      return;
    }
    _running = true;

    var runBtn   = document.getElementById("tpiRun");

    if (runBtn)   runBtn.disabled = true;
    setTpiStatus("Computing…", "running");
    var textEl = document.getElementById("tpiStatusText");

    try {
      var geoLevel = document.getElementById("tpiGeoLevel").value;
      var year     = document.getElementById("tpiYearSelect").value;
      _bufferMiles  = App.readAnalysisBufferMiles("tpiBufferMiles", App.ANALYSIS_BUFFER_DEFAULT_MILES);
      _useDisplayBuffers = !!(document.getElementById("tpiUseDisplayBuffers") || {}).checked;

      var featureFilter = getFeatureFilter();
      var unionPolygon  = buildUnionFromFilter(featureFilter);
      var hiddenCount   = (_lastBufferSet && _lastBufferSet.hiddenCount) || { included: 0, skipped: 0 };
      var snap          = makeRunSnap(getRunRefs());

      if (!_lastBufferSet || _lastBufferSet.count === 0) {
        if (hiddenCount.skipped > 0) throw new Error(App.hiddenSelectionMessage(hiddenCount).error);
        throw new Error("Could not build buffers for the selected features.");
      }

      if (!unionPolygon) {
        throw new Error("No features selected. Check at least one feature in the TPI Features list.");
      }

      var result = await TPI.computeTPI({
        geoLevel:       geoLevel,
        year:           year,
        weights:        _weights,
        lodesData:      App.lodesData,
        apportionByArea: _apportionByArea,
        apportionMethod: _apportionMethod,
        unionPolygon:   unionPolygon,
        growthFactors:  App.projGrowthFactors ? App.projGrowthFactors() : null,
        onProgress: function (msg) {
          if (textEl) textEl.textContent = msg;
          App.setStatus(msg);
        }
      });

      result.geoLevel    = geoLevel;
      result.year        = year;
      result.bufferMiles = _bufferMiles;
      result.bufferSet   = _lastBufferSet;
      result.bufferByRef = bufferSetByRef(_lastBufferSet);
      result.hiddenIncluded = hiddenCount.included || 0;
      _lastResult     = result;
      _runSnap        = snap;
      _stale          = false;

      // Render census overlay (clipped when area apportionment is on)
      App.renderCensusOverlay(result.apportionByArea && result.clippedGeos
        ? result.clippedGeos : result.geos);

      // Render choropleth + auto-show legend
      renderChoropleth(result);
      showTpiLegend();

      // Rebuild corridor dropdown (now has actual geos to pick from)
      buildCorridorDropdown();

      // Display geography list
      displayGeographyList(result, _selectedCorridor);
      renderInputs(true);
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");

      setTpiStatus("TPI computed successfully.", "done");
      App.setStatus("TPI computed");

    } catch (err) {
      console.error("TPI error:", err);
      setTpiStatus("Error: " + (err.message || err), "error");
      App.setStatus("TPI error");
    } finally {
      _running = false;
      // Re-enable run button if weights are valid
      var wsum = 0;
      TPI.FACTORS.forEach(function (f) { wsum += (_weights[f.id] || 0); });
      if (runBtn) runBtn.disabled = (wsum !== 100);
    }
  }

  function runInstantRescore() {
    if (!_lastResult) return;
    var rawToUse = (_apportionByArea && _lastResult.apportionedRawValues)
      ? _lastResult.apportionedRawValues
      : _lastResult.rawValues;
    var rescored = TPI.rescoreFromRaw(rawToUse, _weights, _lastResult.geoids);
    _lastResult.scores           = rescored.scores;
    _lastResult.factorScores     = rescored.factorScores;
    _lastResult.effectiveWeights = rescored.effectiveWeights;
    _stale = false;
    renderChoropleth(_lastResult);
    if (isPopupVisible()) {
      displayGeographyList(_lastResult, _selectedCorridor);
      setTpiStatus("Scores updated from cached data.", "done");
    }
  }

  // ---- Choropleth rendering ----

  // Layer ids App.choropleth.render() produces for id "tpi" via its
  // "<id>-choropleth-*" convention (js/core/choropleth.js); used by the hide toggle.
  var TPI_FILL_LAYER = "tpi-choropleth-fill";
  var TPI_LINE_LAYER = "tpi-choropleth-line";

  // Hover popup for the "tpi" choropleth.
  function tpiHoverHTML(props) {
    var score  = props.tpiScore;
    var geoid2 = props.GEOID || "\u2014";

    var html = '<div style="font-size:12px;line-height:1.4;">';
    html += "<b>GEOID:</b> " + geoid2 + "<br>";
    html += "<b>TPI Score:</b> " + (score != null ? Number(score).toFixed(2) : "N/A") + " / 5";

    var factorsObj = null;
    try { factorsObj = JSON.parse(props.factors); } catch (_) {}
    if (factorsObj) {
      html += '<br><span style="color:#666;font-size:11px;">';
      var fNames      = TPI.FACTORS;
      var fallbackIds = (_lastResult && _lastResult.tractFallbackFactors) ? _lastResult.tractFallbackFactors : [];
      for (var fi = 0; fi < fNames.length; fi++) {
        var fval = factorsObj[fNames[fi].id];
        if (fval != null) {
          var isFb = fallbackIds.indexOf(fNames[fi].id) !== -1;
          html += fNames[fi].label + ": " + fval + "/5" + (isFb ? ' <span style="color:#aaa">(T)</span>' : "") + "<br>";
        }
      }
      html += "</span>";
    }
    html += "</div>";
    return html;
  }

  // Manual breaks [1,2,3,4] with the "blues" ramp give 5 discrete classes, one per
  // integer score. A null/non-numeric tpiScore renders the engine's no-data gray.
  function renderChoropleth(result) {
    var map = App.map;
    if (!map || !result) return;

    var useClipped    = result.apportionByArea && result.clippedGeos;
    var clippedLookup = null;
    if (useClipped) {
      clippedLookup = {};
      for (var ci = 0; ci < result.clippedGeos.length; ci++) {
        var cg = result.clippedGeos[ci];
        if (cg.properties && cg.properties.GEOID) clippedLookup[cg.properties.GEOID] = cg.geometry;
      }
    }

    var features = [];
    for (var i = 0; i < result.geos.length; i++) {
      var geo       = result.geos[i];
      var geoid     = geo.properties && geo.properties.GEOID;
      var scoreData = geoid ? result.scores.get(geoid) : null;
      var composite = (scoreData && Number.isFinite(scoreData.composite)) ? scoreData.composite : null;
      var geom      = (clippedLookup && geoid && clippedLookup[geoid]) ? clippedLookup[geoid] : geo.geometry;

      features.push({
        type: "Feature",
        properties: {
          GEOID:    geoid,
          tpiScore: composite,
          factors:  JSON.stringify(scoreData ? scoreData.factors : {})
        },
        geometry: geom
      });
    }

    // Layer ids are load-bearing (Layers-panel manifest, ui-screens): id "tpi"
    // must yield tpi-choropleth-fill/-line, matching TPI_FILL_LAYER/TPI_LINE_LAYER.
    App.choropleth.render({
      id: "tpi", features: features, valueProp: "tpiScore",
      breaks: [1, 2, 3, 4], ramp: "blues",
      colors: App.resolveLayerColors ? App.resolveLayerColors("tpi") : null,
      fillOpacity: 0.55,
      hoverHTML: tpiHoverHTML, beforeLayer: "buffers-fill"
    });

    // Show and reset the hide-choropleth toggle after every successful render
    var toggleRow = document.getElementById("tpiChoroplethToggleRow");
    var hideCb    = document.getElementById("tpiHideChoropleth");
    if (toggleRow) toggleRow.style.display = "";
    if (hideCb)    hideCb.checked = false;
  }

  function removeChoropleth() {
    App.choropleth.remove("tpi");
  }

  // The legend lists high score first (5 at top) while
  // App.resolveLayerColors("tpi") runs low -> high (light -> dark), so the
  // fill iterates the colors array reversed — get this backwards and the
  // legend reads inverted against the map. Row 4's extra border (for
  // visibility against a near-white swatch) is untouched — only .background
  // is set here.
  function fillTpiLegendColors() {
    var colors = (App.resolveLayerColors && App.resolveLayerColors("tpi")) ||
      ["#eff3ff", "#bdd7e7", "#6baed6", "#3182bd", "#08519c"];
    for (var i = 0; i < 5; i++) {
      var sw = document.getElementById("tpiLegendSw" + i);
      if (sw) sw.style.background = colors[colors.length - 1 - i] || colors[0];
    }
  }

  // Shows (or re-shows) the tpi-legend widget and fills its swatch colors
  // once the widget's DOM has actually mounted — showFloatingWidget is
  // async on first creation (fetches the fragment) but synchronous when the
  // widget already exists, so this handles both without forcing every
  // caller to become async itself.
  function showTpiLegend() {
    var p = App.popup.showFloatingWidget("tpi-legend", "projects/tpi-legend.html", {
      position: "bottom-left", width: 160, title: "TPI Legend"
    });
    if (p && typeof p.then === "function") p.then(fillTpiLegendColors);
    else fillTpiLegendColors();
  }

  // Re-renders from the last result (cheap — no Census calls) so a palette
  // change picked up from the Layers panel repaints instantly, and
  // refreshes the legend swatches in place. No-op when nothing has been
  // scored yet.
  if (typeof App.registerLayerRepainter === "function") {
    App.registerLayerRepainter("tpi", function () {
      if (_lastResult) renderChoropleth(_lastResult);
      fillTpiLegendColors();
    });
  }

  function clearChoropleth() {
    removeChoropleth();
    _lastResult = null;
    _runSnap    = null;
    _stale      = false;
    App.popup.hideFloatingWidget("tpi-legend");
    if (isPopupVisible()) {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
      renderInputs(false);
      var resultsEl = document.getElementById("tpiResults");
      if (resultsEl) resultsEl.style.display = "none";
      App.renderModuleState({
        statusEl: "tpiStatus", emptyEl: "tpiEmptyState", empty: true, hint: emptyHint()
      });
      updateExportButtons(false);
      var toggleRow = document.getElementById("tpiChoroplethToggleRow");
      if (toggleRow) toggleRow.style.display = "none";
      var hideCb = document.getElementById("tpiHideChoropleth");
      if (hideCb) hideCb.checked = false;
    }
    App.setStatus("TPI cleared");
  }

  // ---- Export helpers ----

  function _buildGeoFeatureMap(geos) {
    var allFeatures = [];
    var pts    = App.points   || [];
    var lines  = App.lines    || [];
    var routes = App.routes   || [];
    var polys  = App.polygons || [];

    // "Covered by" annotation checks every drawn feature, not just the ones
    // selected for this run — build a private buffer set (module's own
    // analysis distance) covering all of them rather than reading the
    // shared Feature Settings buffers.
    var allFilter = {
      routeIndices:   routes.map(function (_, i) { return i; }),
      lineIndices:    lines.map(function (_, i) { return i; }),
      pointIndices:   pts.map(function (_, i) { return i; }),
      polygonIndices: polys.map(function (_, i) { return i; })
    };
    var bufferSet = _useDisplayBuffers
      ? App.buildDisplayBufferSet(allFilter, { includeHidden: _includeHidden })
      : App.buildAnalysisBufferSet(allFilter, _bufferMiles, { includeHidden: _includeHidden });

    for (var si = 0; si < pts.length; si++) {
      var pb = bufferSet.get("point", si);
      if (pb) allFeatures.push({ name: (pts[si].properties && pts[si].properties.name) || ("Point " + (si + 1)), coverage: pb });
    }
    for (var li = 0; li < lines.length; li++) {
      var lb = bufferSet.get("line", li);
      if (lb) allFeatures.push({ name: (lines[li].properties && lines[li].properties.name) || ("Line " + (li + 1)), coverage: lb });
    }
    for (var ri = 0; ri < routes.length; ri++) {
      var rb = bufferSet.get("route", ri);
      if (rb) allFeatures.push({ name: (routes[ri].properties && routes[ri].properties.name) || ("Route " + (ri + 1)), coverage: rb });
    }
    for (var pi = 0; pi < polys.length; pi++) {
      if (polys[pi] && polys[pi].geometry)
        allFeatures.push({ name: (polys[pi].properties && polys[pi].properties.name) || ("Polygon " + (pi + 1)), coverage: polys[pi] });
    }

    var map = {};
    for (var gi = 0; gi < geos.length; gi++) {
      var geo   = geos[gi];
      var geoid = geo.properties && geo.properties.GEOID;
      if (!geoid) continue;
      var names = [];
      for (var fi = 0; fi < allFeatures.length; fi++) {
        try { if (turf.booleanIntersects(geo, allFeatures[fi].coverage)) names.push(allFeatures[fi].name); } catch (_) {}
      }
      map[geoid] = names.join("; ");
    }
    return map;
  }

  function _dateStamp() {
    var d = new Date();
    return d.getFullYear() + "-" +
      String(d.getMonth() + 1).padStart(2, "0") + "-" +
      String(d.getDate()).padStart(2, "0");
  }

  function _triggerDownload(content, mimeType, filename) {
    var blob = new Blob([content], { type: mimeType });
    var url  = URL.createObjectURL(blob);
    var a    = document.createElement("a");
    a.href = url; a.download = filename;
    document.body.appendChild(a); a.click();
    document.body.removeChild(a); URL.revokeObjectURL(url);
  }

  function _buildTpiMetadata() {
    return {
      tool:           "Micro Analysis Tool",
      module:         "Transit Propensity Index",
      exportedAt:     new Date().toISOString(),
      geoLevel:       _lastResult ? _lastResult.geoLevel : null,
      acsYear:        _lastResult ? _lastResult.year : null,
      apportionByArea: _apportionByArea,
      apportionMethodUsed: _lastResult ? _lastResult.apportionMethodUsed : null,
      bufferMiles:    _lastResult ? _lastResult.bufferMiles : App.ANALYSIS_BUFFER_DEFAULT_MILES
    };
  }

  function _metadataCSVHeader(meta) {
    var lines = [];
    lines.push("# Micro Analysis Tool \u2014 Transit Propensity Index Export");
    lines.push("# Exported: " + meta.exportedAt);
    if (meta.geoLevel) lines.push("# Geography: " + meta.geoLevel);
    if (meta.acsYear)  lines.push("# ACS Year: "  + meta.acsYear);
    lines.push("# Apportion by Area: " + (meta.apportionByArea ? "yes" : "no"));
    if (meta.apportionByArea && window.Apportion) lines.push("# Apportionment method: " + window.Apportion.methodLabel(meta.apportionMethodUsed || "area"));
    lines.push("# Buffer distance (mi): " + meta.bufferMiles);
    return lines.join("\n");
  }

  function exportGeoJSON() {
    if (!_lastResult) return;
    var factors      = TPI.FACTORS;
    var isApportioned = _lastResult.apportionByArea && _lastResult.apportionedRawValues;
    var featureMap   = _buildGeoFeatureMap(_lastResult.geos);

    var clippedLookup = null;
    if (isApportioned && _lastResult.clippedGeos) {
      clippedLookup = {};
      for (var ci = 0; ci < _lastResult.clippedGeos.length; ci++) {
        var cg = _lastResult.clippedGeos[ci];
        if (cg.properties && cg.properties.GEOID) clippedLookup[cg.properties.GEOID] = cg.geometry;
      }
    }

    var features = _lastResult.geos.map(function (geo) {
      var geoid     = geo.properties && geo.properties.GEOID;
      var sd        = geoid ? _lastResult.scores.get(geoid) : null;
      var composite = (sd && Number.isFinite(sd.composite)) ? sd.composite : null;
      var props = {
        GEOID:    geoid || "",
        Feature:  featureMap[geoid] || "",
        tpiScore: composite != null ? parseFloat(composite.toFixed(4)) : null,
        tpiClass: composite != null ? getTpiClass(composite) : "N/A"
      };
      if (isApportioned && _lastResult.areaFractions) {
        var frac = _lastResult.areaFractions.get(geoid);
        props.areaFraction = frac != null ? parseFloat(frac.toFixed(6)) : null;
      }
      factors.forEach(function (f) {
        var rawMap = _lastResult.rawValues.get(f.id) || new Map();
        var raw    = rawMap.get(geoid);
        props[f.id + "_raw"] = (raw != null && Number.isFinite(raw)) ? parseFloat(raw.toFixed(6)) : null;
        if (isApportioned) {
          var aMap = _lastResult.apportionedRawValues.get(f.id) || new Map();
          var aVal = aMap.get(geoid);
          props[f.id + "_raw_apportioned"] = (aVal != null && Number.isFinite(aVal)) ? parseFloat(aVal.toFixed(6)) : null;
        }
        var scoreMap = _lastResult.factorScores.get(f.id) || new Map();
        var sc       = scoreMap.get(geoid);
        props[f.id + "_score"] = sc != null ? sc : null;
      });
      var geom = (clippedLookup && geoid && clippedLookup[geoid]) ? clippedLookup[geoid] : geo.geometry;
      return { type: "Feature", properties: props, geometry: geom };
    });

    var geojson = {
      type: "FeatureCollection",
      metadata: _buildTpiMetadata(),
      features: features
    };
    _triggerDownload(
      JSON.stringify(geojson, null, 2),
      "application/geo+json",
      "tpi-export-" + _dateStamp() + ".geojson"
    );
  }

  function exportCSV() {
    if (!_lastResult) return;
    var factors      = TPI.FACTORS;
    var isApportioned = _lastResult.apportionByArea && _lastResult.apportionedRawValues;
    var featureMap   = _buildGeoFeatureMap(_lastResult.geos);
    var meta         = _buildTpiMetadata();

    var header = ["GEOID", "Feature", "tpiScore", "tpiClass"];
    if (isApportioned) header.push("areaFraction");
    factors.forEach(function (f) {
      header.push(f.id + "_raw");
      if (isApportioned) header.push(f.id + "_raw_apportioned");
      header.push(f.id + "_score");
    });

    var rows = [_metadataCSVHeader(meta), header.join(",")];
    _lastResult.geoids.forEach(function (geoid) {
      var sd        = _lastResult.scores.get(geoid);
      var composite = (sd && Number.isFinite(sd.composite)) ? sd.composite : null;
      var featVal   = (featureMap[geoid] || "").replace(/"/g, '""');
      var row = [
        geoid,
        '"' + featVal + '"',
        composite != null ? composite.toFixed(4) : "",
        composite != null ? getTpiClass(composite) : ""
      ];
      if (isApportioned && _lastResult.areaFractions) {
        var frac = _lastResult.areaFractions.get(geoid);
        row.push(frac != null ? frac.toFixed(6) : "");
      }
      factors.forEach(function (f) {
        var rawMap = _lastResult.rawValues.get(f.id) || new Map();
        var raw    = rawMap.get(geoid);
        row.push((raw != null && Number.isFinite(raw)) ? raw.toFixed(6) : "");
        if (isApportioned) {
          var aMap = _lastResult.apportionedRawValues.get(f.id) || new Map();
          var aVal = aMap.get(geoid);
          row.push((aVal != null && Number.isFinite(aVal)) ? aVal.toFixed(6) : "");
        }
        var scoreMap = _lastResult.factorScores.get(f.id) || new Map();
        var sc       = scoreMap.get(geoid);
        row.push(sc != null ? String(sc) : "");
      });
      rows.push(row.join(","));
    });
    _triggerDownload(rows.join("\n"), "text/csv", "tpi-export-" + _dateStamp() + ".csv");
  }

  // ---- Init (called once on first popup open) ----

  function init(core) {
    if (_initialized) return;
    _initialized = true;

    // Analyze System
    var runBtn = document.getElementById("tpiRun");
    if (runBtn) runBtn.addEventListener("click", function () { runTPI(); });

    // Shared census-cache status line + Re-fetch
    if (runBtn && typeof App.buildCensusCacheStatus === "function") {
      var ccStatus = App.buildCensusCacheStatus({
        geoSel: document.getElementById("tpiGeoLevel"),
        yearSel: document.getElementById("tpiYearSelect"),
        onRefetch: function () { runBtn.click(); }
      });
      runBtn.parentNode.insertBefore(ccStatus, runBtn);
    }

    var geoLevelEl = document.getElementById("tpiGeoLevel");
    if (geoLevelEl) geoLevelEl.addEventListener("change", markStale);
    var yearEl = document.getElementById("tpiYearSelect");
    if (yearEl) yearEl.addEventListener("change", markStale);

    // Hide Choropleth toggle
    var hideCb = document.getElementById("tpiHideChoropleth");
    if (hideCb) {
      hideCb.addEventListener("change", function () {
        var vis = hideCb.checked ? "none" : "visible";
        var map = App.map;
        if (map.getLayer(TPI_FILL_LAYER))      map.setLayoutProperty(TPI_FILL_LAYER,      "visibility", vis);
        if (map.getLayer(TPI_LINE_LAYER))      map.setLayoutProperty(TPI_LINE_LAYER,      "visibility", vis);
        if (map.getLayer("census-geos-fill"))  map.setLayoutProperty("census-geos-fill",  "visibility", vis);
        if (map.getLayer("census-geos-line"))  map.setLayoutProperty("census-geos-line",  "visibility", vis);
        if (hideCb.checked) App.popup.hideFloatingWidget("tpi-legend");
        else                showTpiLegend();
      });
    }

    // Adjust Weights modal
    var adjustBtn = document.getElementById("tpiAdjustWeights");
    if (adjustBtn) adjustBtn.addEventListener("click", openWeightsModal);

    var confirmBtn = document.getElementById("tpiWeightsConfirm");
    if (confirmBtn) confirmBtn.addEventListener("click", function () { closeWeightsModal(true); });

    var cancelBtn = document.getElementById("tpiWeightsCancel");
    if (cancelBtn) cancelBtn.addEventListener("click", function () { closeWeightsModal(false); });

    var resetBtn = document.getElementById("tpiResetWeights");
    if (resetBtn) resetBtn.addEventListener("click", resetModalToDefaults);

    // Include hidden toggle (next to Select all | Clear)
    var actionsEl = (document.getElementById("tpiSelectAll") || {}).parentNode;
    if (actionsEl && !document.getElementById("tpiIncludeHidden")) {
      actionsEl.appendChild(App.buildIncludeHiddenToggle({
        id: "tpiIncludeHidden", checked: _includeHidden,
        onChange: function (on) {
          _includeHidden = on;
          buildFeatureChecklist();           // re-decorate rows; checked states untouched
          if (App.cache) App.cache.save();
          if (_lastResult && runIsOutdated()) markStale(); else renderInputs();
        }
      }));
    }

    // Select all / clear
    var selectAllLink = document.getElementById("tpiSelectAll");
    if (selectAllLink) {
      selectAllLink.addEventListener("click", function (e) {
        e.preventDefault();
        document.querySelectorAll("#tpiFeatureChecklist input[type=checkbox]").forEach(function (cb) { if (!cb.disabled) cb.checked = true; });
        captureChecklistSelection();
        markStale();
      });
    }
    var selectNoneLink = document.getElementById("tpiSelectNone");
    if (selectNoneLink) {
      selectNoneLink.addEventListener("click", function (e) {
        e.preventDefault();
        document.querySelectorAll("#tpiFeatureChecklist input[type=checkbox]").forEach(function (cb) { cb.checked = false; });
        captureChecklistSelection();
        markStale();
      });
    }

    // Corridor dropdown change
    var corridorSel = document.getElementById("tpiCorridorSelect");
    if (corridorSel) {
      corridorSel.addEventListener("change", function () {
        _selectedCorridor = corridorSel.value;
        renderInputs();
        if (_lastResult && isPopupVisible()) {
          displayGeographyList(_lastResult, _selectedCorridor);
        }
      });
    }

    // Export buttons
    var exportGeoJSONBtn = document.getElementById("tpiExportGeoJSON");
    if (exportGeoJSONBtn) exportGeoJSONBtn.addEventListener("click", exportGeoJSON);
    var exportCSVBtn = document.getElementById("tpiExportCSV");
    if (exportCSVBtn) exportCSVBtn.addEventListener("click", exportCSV);

    // Apportion by area
    var apportionCb = document.getElementById("tpiApportionByArea");
    if (apportionCb) {
      apportionCb.checked = _apportionByArea;
      apportionCb.addEventListener("change", function () {
        _apportionByArea = apportionCb.checked;
        var methodSel0 = document.getElementById("tpiApportionMethod");
        if (methodSel0) methodSel0.disabled = !_apportionByArea;
        markStale();
      });
    }
    var methodSel = document.getElementById("tpiApportionMethod");
    if (methodSel) {
      methodSel.value = _apportionMethod;
      methodSel.disabled = !_apportionByArea;
      methodSel.addEventListener("change", function () {
        _apportionMethod = methodSel.value;
        markStale();
      });
    }

    // Buffer distance (mi) — module-owned analysis distance, independent of
    // the Feature Settings global buffer radius.
    var bufferMilesEl = document.getElementById("tpiBufferMiles");
    if (bufferMilesEl) {
      bufferMilesEl.value = String(_bufferMiles);
      bufferMilesEl.addEventListener("change", markStale);
    }
    var displayBuffersEl = document.getElementById("tpiUseDisplayBuffers");
    if (displayBuffersEl) displayBuffersEl.addEventListener("change", function () {
      _useDisplayBuffers = displayBuffersEl.checked;
      syncBufferControl();
      markStale();
    });
    syncBufferControl();

    // Build weight sliders (in modal) with current _weights
    buildWeightSliders();
    renderInputs(_lastResult ? undefined : false);
  }

  // ---- Popup lifecycle hooks ----

  function onOpen(core) {
    document.querySelectorAll(".cc-status").forEach(function (s) { if (s.refresh) s.refresh(); });
    // Sync checkbox
    var apportionCb = document.getElementById("tpiApportionByArea");
    if (apportionCb) apportionCb.checked = _apportionByArea;
    var methodSelOpen = document.getElementById("tpiApportionMethod");
    if (methodSelOpen) { methodSelOpen.value = _apportionMethod; methodSelOpen.disabled = !_apportionByArea; }
    var bufferMilesEl = document.getElementById("tpiBufferMiles");
    if (bufferMilesEl) bufferMilesEl.value = String(_bufferMiles);
    syncBufferControl();
    var ihEl = document.getElementById("tpiIncludeHidden");
    if (ihEl) ihEl.checked = _includeHidden;

    // Rebuild checklist (features may have changed since last open)
    buildFeatureChecklist();
    renderInputs(false);

    // Refresh results display
    if (_lastResult && isPopupVisible()) {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("results");
      displayGeographyList(_lastResult, _selectedCorridor);
    } else if (isPopupVisible()) {
      if (App.popup && App.popup.setLayoutMode) App.popup.setLayoutMode("setup");
      App.renderModuleState({
        statusEl: "tpiStatus", emptyEl: "tpiEmptyState", empty: true, hint: emptyHint()
      });
    }
    if (_stale) markStale();

    // Sync hide-choropleth toggle with actual layer visibility
    var toggleRow = document.getElementById("tpiChoroplethToggleRow");
    var hideCb    = document.getElementById("tpiHideChoropleth");
    if (toggleRow) toggleRow.style.display = _lastResult ? "" : "none";
    if (hideCb && _lastResult && App.map.getLayer(TPI_FILL_LAYER)) {
      hideCb.checked = App.map.getLayoutProperty(TPI_FILL_LAYER, "visibility") === "none";
    }

    // LODES warning
    var lodesWarnBtn = document.getElementById("tpiLodesWarnBtn");
    if (lodesWarnBtn) lodesWarnBtn.style.display = App.lodesData ? "none" : "";
  }

  function onClose(core) {
    // State persists in closure
  }

  async function update(core) {
    // No union only means "everything is gone" when no features exist at all —
    // hiding every feature (now announced via notifyProject) must keep the results.
    var anyFeature = (App.points || []).length + (App.lines || []).length +
      (App.routes || []).length + (App.polygons || []).length > 0;
    if (_lastResult && !core.getUnion() && !anyFeature) {
      clearChoropleth();
    } else if (_lastResult && !_stale && runIsOutdated()) {
      // notifyProject also fires on every hide/show: only go stale on a real change.
      markStale();
    }
    if (isPopupVisible()) {
      buildFeatureChecklist();
      renderInputs();
      var lodesWarnBtn = document.getElementById("tpiLodesWarnBtn");
      if (lodesWarnBtn) lodesWarnBtn.style.display = App.lodesData ? "none" : "";
    }
  }

  // ---- Session persistence ----

  function saveTpiState(mode) {
    var data = {
      schemaVersion:    2,   // v2: corridor + checklist selection by stable feature ID (v1 = array indices)
      weights:          Object.assign({}, _weights),
      apportionByArea:  _apportionByArea,
      apportionMethod:  _apportionMethod,
      bufferMiles:      _bufferMiles,
      useDisplayBuffers: _useDisplayBuffers,
      includeHidden:    _includeHidden,   // additive, no schema bump
      selectedCorridor: _selectedCorridor,
      uncheckedFeatures: _uncheckedRefs.filter(function (r) { return App.resolveFeatureRef(r) >= 0; })
    };
    if (!_lastResult) return data;
    var tpi = _lastResult;
    data.result = {
      geoLevel:             tpi.geoLevel,
      year:                 tpi.year,
      bufferMiles:          tpi.bufferMiles,
      geoids:               tpi.geoids ? tpi.geoids.slice() : [],
      effectiveWeights:     tpi.effectiveWeights ? Object.assign({}, tpi.effectiveWeights) : {},
      tractFallbackFactors: tpi.tractFallbackFactors ? tpi.tractFallbackFactors.slice() : [],
      apportionByArea:      tpi.apportionByArea || false,
      apportionMethod:      tpi.apportionMethod || "area",
      apportionMethodUsed:  tpi.apportionMethodUsed || (tpi.apportionByArea ? "area" : null),
      apportionNote:        tpi.apportionNote || null,
      hiddenIncluded:       tpi.hiddenIncluded || 0,
      scores:               App.mapToObj(tpi.scores),
      factorScores:         App.nestedMapToObj(tpi.factorScores),
      rawValues:            App.nestedMapToObj(tpi.rawValues)
    };
    if (mode === "full" && tpi.geos) {
      data.result.geos = tpi.geos.slice();
    }
    return data;
  }

  function restoreTpiState(data) {
    if (!data) return;
    if (data.weights)          _weights          = Object.assign({}, data.weights);
    if (data.apportionByArea != null) _apportionByArea = !!data.apportionByArea;
    // Sessions saved before the method choice existed apportioned by land area.
    _apportionMethod = data.apportionMethod === "blockPop" ? "blockPop" : "area";
    var methodRestoreEl = document.getElementById("tpiApportionMethod");
    if (methodRestoreEl) { methodRestoreEl.value = _apportionMethod; methodRestoreEl.disabled = !_apportionByArea; }
    if (data.bufferMiles != null) _bufferMiles = data.bufferMiles;
    if (data.useDisplayBuffers != null) _useDisplayBuffers = !!data.useDisplayBuffers;
    if (typeof data.includeHidden === "boolean") _includeHidden = data.includeHidden;
    var ihRestoreEl = document.getElementById("tpiIncludeHidden");
    if (ihRestoreEl) ihRestoreEl.checked = _includeHidden;
    // Legacy (v1) sessions saved array indices. Features are restored in saved order
    // and given IDs before module hooks run, so an old index still names the right
    // feature RIGHT NOW — convert to IDs here.
    if (data.schemaVersion >= 2) {
      _selectedCorridor = (data.selectedCorridor && App.parseFeatureRefKey(data.selectedCorridor)) ? data.selectedCorridor : "all";
      _uncheckedRefs = Array.isArray(data.uncheckedFeatures) ? data.uncheckedFeatures.filter(function (r) {
        return r && App.featureRefKey(r);
      }) : [];
    } else {
      _selectedCorridor = (data.selectedCorridor && App.migrateIndexRefKey(data.selectedCorridor)) || "all";
      _uncheckedRefs = [];
      if (data.tpiFeatureFilter) {
        // v1 stored the CHECKED indices (never actually written by the module, but
        // honor it): everything not in the filter is unchecked.
        _uncheckedRefs = App.uncheckedRefsFromIndexFilter(data.tpiFeatureFilter, ["route", "line", "point", "polygon"]);
      }
    }
    // The popup DOM may already exist (session import while open): rebuild from the
    // restored selection.
    if (document.getElementById("tpiFeatureChecklist")) buildFeatureChecklist();

    var bufferMilesEl = document.getElementById("tpiBufferMiles");
    if (bufferMilesEl) bufferMilesEl.value = String(_bufferMiles);
    syncBufferControl();

    if (!data.result) return;
    var r = data.result;
    var restored = {
      geoLevel:             r.geoLevel,
      year:                 r.year,
      bufferMiles:          r.bufferMiles != null ? r.bufferMiles : App.ANALYSIS_BUFFER_DEFAULT_MILES,
      geoids:               r.geoids || [],
      geos:                 r.geos   || [],
      effectiveWeights:     r.effectiveWeights     || {},
      tractFallbackFactors: r.tractFallbackFactors || [],
      apportionByArea:      r.apportionByArea      || false,
      apportionMethod:      r.apportionMethod      || "area",
      apportionMethodUsed:  r.apportionMethodUsed  || (r.apportionByArea ? "area" : null),
      apportionNote:        r.apportionNote        || null,
      hiddenIncluded:       r.hiddenIncluded       || 0,
      scores:               App.objToMap(r.scores),
      factorScores:         App.nestedObjToMap(r.factorScores),
      rawValues:            App.nestedObjToMap(r.rawValues)
    };
    _lastResult = restored;
    _stale      = false;
    // Baseline for update(): the live features now, minus whatever the user had unchecked.
    var restoreRefs = [];
    [["route", App.routes], ["line", App.lines], ["point", App.points], ["polygon", App.polygons]].forEach(function (g) {
      (g[1] || []).forEach(function (f, i) {
        var ref = App.featureRef(g[0], i);
        if (ref && !isRefUnchecked(g[0], ref.id)) restoreRefs.push(ref);
      });
    });
    _runSnap = makeRunSnap(restoreRefs);

    if (restored.geos && restored.geos.length > 0) {
      renderChoropleth(restored);
      App.renderCensusOverlay(restored.geos);
      showTpiLegend();
    }
  }

  // ---- Public API ----

  App.getTpiWeights = function () { return Object.assign({}, _weights); };

  // ---- Register as analysis module ----

  // ---- Feature usage (Split / Merge dialogs) ----
  if (typeof App.registerFeatureUsage === "function") {
    App.registerFeatureUsage(function (type, id) {
      var key = type + ":" + id, out = [];
      if (_selectedCorridor === key) out.push("Transit Propensity · selected analysis corridor");
      else if (_lastResult && _lastResult.bufferByRef && _lastResult.bufferByRef[key]) out.push("Transit Propensity · part of the last results (they will show as stale)");
      return out;
    }, { module: "Transit Propensity", severity: "info" });
  }

  App.registerModule({
    id:         "transit-propensity",
    menuGroup: "demand",          // Analysis menu heading (app.js ANALYSIS_GROUPS)
    name:       "Transit Propensity Index",
    enabled:    true,
    popupWidth: 1000,
    panelWidths: { setup: 520, results: 520 },
    popupHTML:  "projects/transit-propensity-popup.html",

    floatingWidgets: [
      { id: "tpi-legend", htmlFile: "projects/tpi-legend.html", position: "bottom-left", width: 160 }
    ],

    init:  function (core) { init(core); },
    onOpen: function (core) { onOpen(core); },
    onClose: function (core) { onClose(core); },
    clear:  function ()     { clearChoropleth(); },
    update: async function (core) { await update(core); }
  });

  // Register with session cache
  if (App.cache && App.cache.registerModule) {
    App.cache.registerModule("tpi", {
      collect: saveTpiState,
      apply:   restoreTpiState
    });
  }

})();
