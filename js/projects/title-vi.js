// js/projects/title-vi.js
// Title VI Service Equity Analysis — module UI: popup lifecycle, tabs,
// feature checklists, map overlay, session persistence, exports. Math lives
// in title-vi-engine.js (window.TitleVI), which must load first.
// Depends on: App, window.TitleVI, turf (CDN). Exports: none (self-registers).
// Detail: docs/reference/modules/title-vi.md

(function () {
  "use strict";
  var App = window.App = window.App || {};
  var TV  = window.TitleVI;

  // ---- Module-local state ----

  var _policy            = TV.defaultPolicy();
  var _scenarios         = [TV.createScenario("Scenario A")];
  var _activeScenarioIdx = 0;
  var _baseline          = null;
  var _results           = {};  // scenarioId -> analysis result
  var _stale             = false;
  var _running           = false;
  var _initialized       = false;
  var _activeTab         = "policies";
  var _core              = null;   // captured in init() for the stale-banner Re-run button
  var _baselineFeatureFilter = null;

  // Service Equity tab: the settings live in _policy.serviceEquity; the last result carries the
  // signature of the inputs it was computed from, so staleness is derived rather than latched.
  var _seResult          = null;
  var _seIncludeHidden   = false;
  var _seRunning         = false;
  var _seGen             = 0;      // bumped by clearAll() so a run that finishes after a Clear is dropped

  // Cached demographics per scenario (for instant threshold re-evaluation)
  var _cachedDemographics = {};  // scenarioId -> demographics object
  var _cachedImpactedGeom = {};  // scenarioId -> GeoJSON geometry

  function isPopupVisible() {
    return App.popup && App.popup.isOpen() && App.popup.currentModuleId() === "title-vi";
  }

  // ---- Tab switching ----

  function switchTab(id) {
    _activeTab = id;
    var tabs = document.querySelectorAll(".tvi-tab");
    var panes = document.querySelectorAll(".tvi-tab-content");
    for (var i = 0; i < tabs.length; i++) {
      if (tabs[i].getAttribute("data-tab") === id) {
        tabs[i].classList.add("tvi-tab-active");
      } else {
        tabs[i].classList.remove("tvi-tab-active");
      }
    }
    for (var j = 0; j < panes.length; j++) {
      if (panes[j].getAttribute("data-tab") === id) {
        panes[j].classList.add("tvi-tab-visible");
      } else {
        panes[j].classList.remove("tvi-tab-visible");
      }
    }
    // Scope or date changes made elsewhere while another tab was showing are caught here.
    if (id === "service") { refreshSeDateLine(); refreshSeStale(); }
  }

  // ---- Policy read/write from DOM ----

  function readPolicyFromDOM() {
    _policy.majorChange.routeMilesPct.enabled   = !!document.getElementById("tviRuleRouteMiles").checked;
    _policy.majorChange.routeMilesPct.threshold  = parseFloat(document.getElementById("tviThreshRouteMiles").value) || 25;
    _policy.majorChange.revenueHoursPct.enabled  = !!document.getElementById("tviRuleRevHours").checked;
    _policy.majorChange.revenueHoursPct.threshold = parseFloat(document.getElementById("tviThreshRevHours").value) || 25;
    _policy.majorChange.spanHoursPct.enabled     = !!document.getElementById("tviRuleSpan").checked;
    _policy.majorChange.spanHoursPct.threshold   = parseFloat(document.getElementById("tviThreshSpan").value) || 25;
    _policy.majorChange.routeElimination.enabled    = !!document.getElementById("tviRuleElimination").checked;
    _policy.majorChange.eliminatedMilesPct.enabled  = !!document.getElementById("tviRuleEliminatedMiles").checked;
    _policy.majorChange.eliminatedMilesPct.threshold = parseFloat(document.getElementById("tviThreshEliminatedMiles").value) || 25;
    _policy.majorChange.fareChangePct.enabled       = !!document.getElementById("tviRuleFare").checked;
    _policy.majorChange.fareChangePct.threshold  = parseFloat(document.getElementById("tviThreshFare").value) || 10;

    _policy.disparateImpactThresholdPpt       = parseFloat(document.getElementById("tviDiThreshold").value) || 15;
    _policy.disproportionateBurdenThresholdPpt = parseFloat(document.getElementById("tviDbThreshold").value) || 15;

    var geoEl = document.getElementById("tviGeoLevel");
    if (geoEl) _policy.geoLevel = geoEl.value;
    var yearEl = document.getElementById("tviYearSelect");
    if (yearEl) _policy.acsYear = yearEl.value;
    var apEl = document.getElementById("tviApportionMethod");
    if (apEl) _policy.apportionMethod = apEl.value === "area" ? "area" : "blockPop";
    var liEl = document.getElementById("tviLowIncomeDef");
    if (liEl) _policy.lowIncomeDefinition = liEl.value === "poverty200" ? "poverty200" : "poverty100";
    readServiceEquityInputs();
  }

  // "Residents counted by <label>." plus the fallback note, for results and CSVs.
  function apportionLine(methodUsed, method) {
    return "Residents counted by " + Apportion.methodLabel(methodUsed || method) + ".";
  }

  // Results saved before the setting existed were counted as below poverty.
  function lowIncomeLine(definition) {
    return "Low-income: " + window.ServiceEquity.lowIncomeSpec(definition).label + ".";
  }

  function positiveOr(el, fallback) {
    var v = parseFloat(el.value);
    return Number.isFinite(v) && v > 0 ? v : fallback;
  }

  // Every element is optional: collectState and tab switches call this before the popup body exists.
  function readServiceEquityInputs() {
    var dflt = TV.defaultServiceEquity();
    var se = _policy.serviceEquity = Object.assign(TV.defaultServiceEquity(), _policy.serviceEquity || {});
    var el = document.getElementById("tviSeBusMi");
    if (el) se.busBufferMiles = positiveOr(el, dflt.busBufferMiles);
    el = document.getElementById("tviSeRailMi");
    if (el) se.railBufferMiles = positiveOr(el, dflt.railBufferMiles);
    el = document.getElementById("tviSeFrequent");
    if (el) se.frequentHalfMile = !!el.checked;
    el = document.getElementById("tviSeHeadway");
    if (el) se.frequentHeadwayMin = positiveOr(el, dflt.frequentHeadwayMin);
    el = document.getElementById("tviSeFourFifths");
    if (el) {
      // A ratio threshold above 1 would flag even equal service; anything outside (0, 1] is a typo.
      var ff = parseFloat(el.value);
      se.fourFifths = Number.isFinite(ff) && ff > 0 && ff <= 1 ? ff : dflt.fourFifths;
    }
    el = document.getElementById("tviSeIncludeHidden");
    if (el) _seIncludeHidden = !!el.checked;
  }

  function writeServiceEquityInputs() {
    var se = Object.assign(TV.defaultServiceEquity(), _policy.serviceEquity || {});
    var set = function (id, v) { var el = document.getElementById(id); if (el) el.value = v; };
    set("tviSeBusMi", se.busBufferMiles);
    set("tviSeRailMi", se.railBufferMiles);
    set("tviSeHeadway", se.frequentHeadwayMin);
    set("tviSeFourFifths", se.fourFifths);
    var fq = document.getElementById("tviSeFrequent");
    if (fq) fq.checked = !!se.frequentHalfMile;
    var hid = document.getElementById("tviSeIncludeHidden");
    if (hid) hid.checked = !!_seIncludeHidden;
    syncFrequentHeadwayEnabled();
  }

  function syncFrequentHeadwayEnabled() {
    var fq = document.getElementById("tviSeFrequent");
    var hw = document.getElementById("tviSeHeadway");
    if (fq && hw) hw.disabled = !fq.checked;
  }

  function writePolicyToDOM() {
    document.getElementById("tviRuleRouteMiles").checked   = _policy.majorChange.routeMilesPct.enabled;
    document.getElementById("tviThreshRouteMiles").value    = _policy.majorChange.routeMilesPct.threshold;
    document.getElementById("tviRuleRevHours").checked      = _policy.majorChange.revenueHoursPct.enabled;
    document.getElementById("tviThreshRevHours").value      = _policy.majorChange.revenueHoursPct.threshold;
    document.getElementById("tviRuleSpan").checked          = _policy.majorChange.spanHoursPct.enabled;
    document.getElementById("tviThreshSpan").value          = _policy.majorChange.spanHoursPct.threshold;
    document.getElementById("tviRuleElimination").checked      = _policy.majorChange.routeElimination.enabled;
    document.getElementById("tviRuleEliminatedMiles").checked  = _policy.majorChange.eliminatedMilesPct.enabled;
    document.getElementById("tviThreshEliminatedMiles").value  = _policy.majorChange.eliminatedMilesPct.threshold;
    document.getElementById("tviRuleFare").checked             = _policy.majorChange.fareChangePct.enabled;
    document.getElementById("tviThreshFare").value          = _policy.majorChange.fareChangePct.threshold;

    document.getElementById("tviDiThreshold").value = _policy.disparateImpactThresholdPpt;
    document.getElementById("tviDbThreshold").value = _policy.disproportionateBurdenThresholdPpt;

    var geoEl = document.getElementById("tviGeoLevel");
    if (geoEl) geoEl.value = _policy.geoLevel;
    var yearEl = document.getElementById("tviYearSelect");
    if (yearEl) yearEl.value = _policy.acsYear;
    var apEl = document.getElementById("tviApportionMethod");
    if (apEl) apEl.value = _policy.apportionMethod === "area" ? "area" : "blockPop";
    var liEl = document.getElementById("tviLowIncomeDef");
    if (liEl) liEl.value = _policy.lowIncomeDefinition === "poverty200" ? "poverty200" : "poverty100";
    writeServiceEquityInputs();
  }

  // ---- Feature checklist helpers ----

  // Checklist rows carry the feature's stable ID (data-feature-id), not its
  // array index, so a saved/remembered filter survives deleting or merging an
  // earlier feature.
  function makeFeatureCheckRow(type, id, name, checked) {
    var row = document.createElement("div");
    row.className = "rf-feature-check-row";
    var cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = checked;
    cb.setAttribute("data-feature-type", type);
    cb.setAttribute("data-feature-id", String(id));
    var badge = document.createElement("span");
    badge.className = "rf-feature-type-badge";
    badge.textContent = type === "route" ? "R" : type === "line" ? "L" : "P";
    var lbl = document.createElement("label");
    lbl.textContent = name;
    row.appendChild(cb);
    row.appendChild(badge);
    row.appendChild(lbl);
    return row;
  }

  function populateFeatureList(containerId, previousFilter, includePolygons) {
    var container = document.getElementById(containerId);
    if (!container) return;
    container.innerHTML = "";
    var routes = App.routes || [];
    var lines = App.lines || [];
    var polygons = (includePolygons && App.polygons) ? App.polygons : [];
    if (routes.length === 0 && lines.length === 0 && polygons.length === 0) {
      container.innerHTML = '<div class="tiny" style="color:var(--muted);">Draw features on the map first.</div>';
      return;
    }
    for (var ri = 0; ri < routes.length; ri++) {
      var name = (routes[ri].properties && routes[ri].properties.name) || ("Route " + (ri + 1));
      var rid = routes[ri].properties && routes[ri].properties.routeIdx;
      var checked = !previousFilter || !previousFilter.routeIds || previousFilter.routeIds.indexOf(rid) !== -1;
      container.appendChild(makeFeatureCheckRow("route", rid, name, checked));
    }
    for (var li = 0; li < lines.length; li++) {
      var lname = (lines[li].properties && lines[li].properties.name) || ("Line " + (li + 1));
      var lid = lines[li].properties && lines[li].properties.lineIdx;
      var lchecked = !previousFilter || !previousFilter.lineIds || previousFilter.lineIds.indexOf(lid) !== -1;
      container.appendChild(makeFeatureCheckRow("line", lid, lname, lchecked));
    }
    for (var pi = 0; pi < polygons.length; pi++) {
      var pname = (polygons[pi].properties && polygons[pi].properties.name) || ("Polygon " + (pi + 1));
      var pid = polygons[pi].properties && polygons[pi].properties.polyIdx;
      var pchecked = !previousFilter || !previousFilter.polygonIds || previousFilter.polygonIds.indexOf(pid) !== -1;
      container.appendChild(makeFeatureCheckRow("polygon", pid, pname, pchecked));
    }
  }

  function readFeatureFilter(containerId) {
    var container = document.getElementById(containerId);
    if (!container) return null;
    var cbs = container.querySelectorAll('input[type="checkbox"]');
    if (cbs.length === 0) return null;
    var routeIds = [], lineIds = [], polygonIds = [];
    var allChecked = true;
    for (var i = 0; i < cbs.length; i++) {
      var type = cbs[i].getAttribute("data-feature-type");
      var fid = parseInt(cbs[i].getAttribute("data-feature-id"), 10);
      if (cbs[i].checked) {
        if (type === "route") routeIds.push(fid);
        else if (type === "line") lineIds.push(fid);
        else if (type === "polygon") polygonIds.push(fid);
      } else {
        allChecked = false;
      }
    }
    if (allChecked) return null;
    return { routeIds: routeIds, lineIds: lineIds, polygonIds: polygonIds };
  }

  function wireFeatureSelectLinks(selectAllId, selectNoneId, containerId) {
    var allLink = document.getElementById(selectAllId);
    var noneLink = document.getElementById(selectNoneId);
    if (allLink) {
      allLink.addEventListener("click", function (e) {
        e.preventDefault();
        var cbs = document.querySelectorAll("#" + containerId + ' input[type="checkbox"]');
        for (var i = 0; i < cbs.length; i++) cbs[i].checked = true;
      });
    }
    if (noneLink) {
      noneLink.addEventListener("click", function (e) {
        e.preventDefault();
        var cbs = document.querySelectorAll("#" + containerId + ' input[type="checkbox"]');
        for (var i = 0; i < cbs.length; i++) cbs[i].checked = false;
      });
    }
  }

  // ---- Impact method radio handling ----

  function getSelectedImpactMethod() {
    var radios = document.querySelectorAll('input[name="tviImpactMethod"]');
    for (var i = 0; i < radios.length; i++) {
      if (radios[i].checked) return radios[i].value;
    }
    return "service_loss_area";
  }

  // ---- Route alteration pairing ----

  function fmt(v) {
    return Number.isFinite(v) ? v.toFixed(1) : "\u2014";
  }

  function getActiveScenario() {
    return _scenarios[_activeScenarioIdx] || null;
  }

  function buildFeatureOptions() {
    // Build a list of all drawable features (routes + lines) for dropdown
    var options = [];
    var routes = App.routes || [];
    var lines = App.lines || [];
    for (var ri = 0; ri < routes.length; ri++) {
      var rname = (routes[ri].properties && routes[ri].properties.name) || ("Route " + (ri + 1));
      options.push({ featureType: "route", featureId: routes[ri].properties && routes[ri].properties.routeIdx, label: rname });
    }
    for (var li = 0; li < lines.length; li++) {
      var lname = (lines[li].properties && lines[li].properties.name) || ("Line " + (li + 1));
      options.push({ featureType: "line", featureId: lines[li].properties && lines[li].properties.lineIdx, label: lname });
    }
    return options;
  }

  function buildFeatureSelect(selectedRef) {
    var sel = document.createElement("select");
    sel.className = "rf-select";
    sel.style.fontSize = "11px";
    sel.innerHTML = '<option value="">(select feature)</option>';
    var opts = buildFeatureOptions();
    // A ref whose feature was deleted (or whose legacy index no longer
    // resolved) gets its own selected "(deleted feature)" option, so the card
    // shows the truth instead of silently falling back to "(select feature)"
    // or to a different feature. Re-selecting it is a no-op (see parseFeatureRef).
    if (selectedRef && !TV.resolveFeature(selectedRef)) {
      var missEl = document.createElement("option");
      missEl.value = selectedRef.featureType + ":" + (selectedRef.featureId == null ? "" : selectedRef.featureId);
      missEl.textContent = "(deleted feature" + (selectedRef.featureName ? ": " + selectedRef.featureName : "") + ")";
      missEl.setAttribute("data-missing", "1");
      missEl.setAttribute("data-name", selectedRef.featureName || "");
      missEl.selected = true;
      sel.appendChild(missEl);
    }
    for (var i = 0; i < opts.length; i++) {
      var o = opts[i];
      var optEl = document.createElement("option");
      optEl.value = o.featureType + ":" + o.featureId;
      optEl.textContent = o.label;
      if (selectedRef && selectedRef.featureType === o.featureType && selectedRef.featureId === o.featureId) {
        optEl.selected = true;
      }
      sel.appendChild(optEl);
    }
    return sel;
  }

  function parseFeatureRef(selectEl) {
    var val = selectEl.value;
    if (!val) return null;
    var parts = val.split(":");
    var featureType = parts[0];
    var featureId = parseInt(parts[1], 10);
    var feat = App.featureById(featureType, featureId);
    if (!feat) {
      // The "(deleted feature)" option: keep the dangling ref (and its last
      // known name) so the card keeps showing it as missing.
      var opt = selectEl.options[selectEl.selectedIndex];
      return { featureType: featureType, featureId: Number.isFinite(featureId) ? featureId : null,
               featureName: (opt && opt.getAttribute("data-name")) || "" };
    }
    var featureName = (feat.properties && feat.properties.name) || (featureType + " " + featureId);
    return { featureType: featureType, featureId: featureId, featureName: featureName };
  }

  function addAlteration() {
    var scenario = getActiveScenario();
    if (!scenario) return;
    var alt = TV.createAlteration("Adjustment " + (scenario.alterations.length + 1));
    scenario.alterations.push(alt);
    renderAlterationCards();
    markStale();
    saveState();
  }

  function removeAlteration(idx) {
    var scenario = getActiveScenario();
    if (!scenario) return;
    scenario.alterations.splice(idx, 1);
    renderAlterationCards();
    markStale();
    saveState();
  }

  function onAlterationChanged(idx) {
    readPolicyFromDOM();
    var scenario = getActiveScenario();
    if (!scenario || !scenario.alterations[idx]) return;
    var alt = scenario.alterations[idx];
    var card = document.querySelector('[data-alteration-idx="' + idx + '"]');
    if (!card) return;

    var typeSelect = card.querySelector(".tvi-alt-type");
    if (typeSelect) alt.changeType = typeSelect.value;

    // Read feature refs
    var beforeSelect = card.querySelector(".tvi-alt-before");
    var afterSelect = card.querySelector(".tvi-alt-after");
    if (beforeSelect) alt.before = parseFeatureRef(beforeSelect);
    if (afterSelect) alt.after = parseFeatureRef(afterSelect);

    var nameInput = card.querySelector(".tvi-alt-name");
    if (nameInput) alt.name = nameInput.value;

    // Read manual inputs
    alt.manual = readManualInputs(card);

    // Show/hide before/after rows based on change type
    var beforeRow = card.querySelector(".tvi-before-row");
    var afterRow = card.querySelector(".tvi-after-row");
    if (beforeRow) beforeRow.style.display = alt.changeType === "new_route" ? "none" : "flex";
    if (afterRow) afterRow.style.display = alt.changeType === "elimination" ? "none" : "flex";

    // Compute metrics if sufficient features selected
    var canCompute = false;
    if (alt.changeType === "adjustment" && alt.before && alt.after) canCompute = true;
    if (alt.changeType === "elimination" && alt.before) canCompute = true;
    if (alt.changeType === "new_route" && alt.after) canCompute = true;
    // A ref to a deleted feature is never computed against anything else.
    if (TV.findMissingRefs({ alterations: [alt] }).length) canCompute = false;
    updateMissingNote(card, alt);

    if (canCompute) {
      var bufferMiles = _policy.bufferDistanceMiles || 0.5;
      alt.computed = TV.computeAlterationMetrics(alt, bufferMiles);
      displayComputedMetrics(card, alt);
    } else {
      alt.computed = null;
      clearComputedMetrics(card);
    }

    markStale();
    saveState();
  }

  // Shows/hides the per-card warning for refs whose feature no longer exists.
  function updateMissingNote(card, alt) {
    var note = card.querySelector(".tvi-alt-missing");
    if (!note) return;
    var missing = TV.findMissingRefs({ alterations: [alt] });
    if (missing.length) {
      note.textContent = "A selected feature was deleted or merged away. Pick another feature " +
        "(or remove this adjustment) before running the analysis.";
      note.style.display = "block";
    } else {
      note.style.display = "none";
    }
  }

  function readManualInputs(card) {
    function numVal(selector) {
      var el = card.querySelector(selector);
      if (!el) return null;
      var v = parseFloat(el.value);
      return Number.isFinite(v) ? v : null;
    }
    return {
      revenueHours: { before: numVal(".tvi-man-revhrs-before"), after: numVal(".tvi-man-revhrs-after") },
      spanHours:    { before: numVal(".tvi-man-span-before"),    after: numVal(".tvi-man-span-after") },
      fare:         { before: numVal(".tvi-man-fare-before"),    after: numVal(".tvi-man-fare-after") }
    };
  }

  function setMscFlag(card, spanClass, triggered) {
    var el = card.querySelector("." + spanClass);
    if (!el) return;
    if (triggered) {
      el.textContent = "\u26A0";
      el.title = "Qualifies as a Major Service Change";
    } else {
      el.textContent = "";
      el.title = "";
    }
  }

  function displayComputedMetrics(card, alt) {
    var section = card.querySelector(".tvi-computed-section");
    if (!section) return;
    section.style.display = "block";
    var c = alt.computed || {};
    var mc = _policy.majorChange || {};

    section.querySelector(".tvi-cm-before-mi").textContent = fmt(c.beforeMiles) + " mi";
    section.querySelector(".tvi-cm-after-mi").textContent = fmt(c.afterMiles) + " mi";
    section.querySelector(".tvi-cm-miles-pct").textContent = c.routeMilesPct !== null ? (c.routeMilesPct >= 0 ? "+" : "") + fmt(c.routeMilesPct) + "%" : "\u2014";
    var alteredStr = c.alteredPct !== null ? fmt(c.alteredPct) + "% (" + fmt(c.alteredMiles) + " mi)" : "\u2014";
    section.querySelector(".tvi-cm-altered").textContent = alteredStr;

    var revhrsEl = section.querySelector(".tvi-cm-revhrs-pct");
    if (revhrsEl) revhrsEl.textContent = c.revenueHoursPct !== null && Number.isFinite(c.revenueHoursPct) ? (c.revenueHoursPct >= 0 ? "+" : "") + fmt(c.revenueHoursPct) + "%" : "\u2014";
    var spanEl = section.querySelector(".tvi-cm-span-pct");
    if (spanEl) spanEl.textContent = c.spanHoursPct !== null && Number.isFinite(c.spanHoursPct) ? (c.spanHoursPct >= 0 ? "+" : "") + fmt(c.spanHoursPct) + "%" : "\u2014";
    var fareEl = section.querySelector(".tvi-cm-fare-pct");
    if (fareEl) fareEl.textContent = c.farePct !== null && Number.isFinite(c.farePct) ? (c.farePct >= 0 ? "+" : "") + fmt(c.farePct) + "%" : "\u2014";

    var lossEl = section.querySelector(".tvi-cm-loss");
    var gainEl = section.querySelector(".tvi-cm-gain");
    if (lossEl) lossEl.textContent = c.serviceLossArea ? "Yes" : "None";
    if (gainEl) gainEl.textContent = c.serviceGainArea ? "Yes" : "None";

    // MSC flags
    var milesCfg = mc.routeMilesPct || {};
    setMscFlag(card, "tvi-cm-flag-miles",
      milesCfg.enabled && Number.isFinite(c.routeMilesPct) && Math.abs(c.routeMilesPct) >= milesCfg.threshold);

    var elimCfg = mc.routeElimination || {};
    var elimMilesCfg = mc.eliminatedMilesPct || {};
    var elimFlagTriggered =
      (elimCfg.enabled && alt.changeType === "elimination") ||
      (elimMilesCfg.enabled && Number.isFinite(c.alteredPct) && Math.abs(c.alteredPct) >= elimMilesCfg.threshold);
    setMscFlag(card, "tvi-cm-flag-elim", elimFlagTriggered);

    var revhrsCfg = mc.revenueHoursPct || {};
    setMscFlag(card, "tvi-cm-flag-revhrs",
      revhrsCfg.enabled && Number.isFinite(c.revenueHoursPct) && Math.abs(c.revenueHoursPct) >= revhrsCfg.threshold);

    var spanCfg = mc.spanHoursPct || {};
    setMscFlag(card, "tvi-cm-flag-span",
      spanCfg.enabled && Number.isFinite(c.spanHoursPct) && Math.abs(c.spanHoursPct) >= spanCfg.threshold);

    var fareCfg = mc.fareChangePct || {};
    setMscFlag(card, "tvi-cm-flag-fare",
      fareCfg.enabled && Number.isFinite(c.farePct) && Math.abs(c.farePct) >= fareCfg.threshold);
  }

  function clearComputedMetrics(card) {
    var section = card.querySelector(".tvi-computed-section");
    if (section) section.style.display = "none";
  }

  function renderAlterationCards() {
    var container = document.getElementById("tviAlterationsContainer");
    var emptyEl = document.getElementById("tviAlterationsEmpty");
    if (!container) return;
    container.innerHTML = "";

    var scenario = getActiveScenario();
    if (!scenario || scenario.alterations.length === 0) {
      if (emptyEl) emptyEl.style.display = "block";
      return;
    }
    if (emptyEl) emptyEl.style.display = "none";

    for (var i = 0; i < scenario.alterations.length; i++) {
      var alt = scenario.alterations[i];
      var card = buildAlterationCard(i, alt);
      container.appendChild(card);
    }
    // Cards are rebuilt from scratch here (the one choke point every caller
    // goes through), so their loss/gain swatches need re-tinting each time.
    fillSwatchColors();
  }

  function buildAlterationCard(idx, alt) {
    var card = document.createElement("div");
    card.className = "tvi-alteration-card";
    card.setAttribute("data-alteration-idx", String(idx));

    // Header: name input + type dropdown + delete button
    var header = document.createElement("div");
    header.className = "tvi-alteration-header";

    var nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.className = "tvi-alt-name";
    nameInput.value = alt.name || "";
    nameInput.placeholder = "Adjustment name";

    var typeSelect = document.createElement("select");
    typeSelect.className = "tvi-alt-type";
    typeSelect.innerHTML =
      '<option value="adjustment">Adjustment</option>' +
      '<option value="elimination">Elimination</option>' +
      '<option value="new_route">New Route</option>';
    typeSelect.value = alt.changeType || "adjustment";

    var delBtn = document.createElement("button");
    delBtn.className = "tvi-alt-delete";
    delBtn.textContent = "\u00D7";
    delBtn.title = "Remove adjustment";

    header.appendChild(nameInput);
    header.appendChild(typeSelect);
    header.appendChild(delBtn);
    card.appendChild(header);

    // Before feature row
    var beforeRow = document.createElement("div");
    beforeRow.className = "tvi-alt-feature-row tvi-before-row";
    var beforeLabel = document.createElement("label");
    beforeLabel.textContent = "Before:";
    var beforeSel = buildFeatureSelect(alt.before);
    beforeSel.className += " tvi-alt-before";
    beforeRow.appendChild(beforeLabel);
    beforeRow.appendChild(beforeSel);
    if (alt.changeType === "new_route") beforeRow.style.display = "none";
    card.appendChild(beforeRow);

    // After feature row
    var afterRow = document.createElement("div");
    afterRow.className = "tvi-alt-feature-row tvi-after-row";
    var afterLabel = document.createElement("label");
    afterLabel.textContent = "After:";
    var afterSel = buildFeatureSelect(alt.after);
    afterSel.className += " tvi-alt-after";
    afterRow.appendChild(afterLabel);
    afterRow.appendChild(afterSel);
    if (alt.changeType === "elimination") afterRow.style.display = "none";
    card.appendChild(afterRow);

    // Warning shown when a before/after feature no longer exists
    var missingNote = document.createElement("div");
    missingNote.className = "tiny tvi-alt-missing";
    missingNote.style.color = "var(--danger)";
    missingNote.style.display = "none";
    card.appendChild(missingNote);
    updateMissingNote(card, alt);

    // Computed metrics section (hidden until computed)
    var computedSection = document.createElement("div");
    computedSection.className = "tvi-computed-section";
    computedSection.style.display = alt.computed ? "block" : "none";
    computedSection.innerHTML =
      '<div class="tvi-computed-grid">' +
        '<div><span class="tvi-metric-label">Before miles:</span> <span class="tvi-metric-value tvi-cm-before-mi">\u2014</span></div>' +
        '<div><span class="tvi-metric-label">After miles:</span> <span class="tvi-metric-value tvi-cm-after-mi">\u2014</span></div>' +
        '<div><span class="tvi-metric-label">Miles change:</span> <span class="tvi-metric-value tvi-cm-miles-pct">\u2014</span><span class="tvi-msc-flag tvi-cm-flag-miles"></span></div>' +
        '<div><span class="tvi-metric-label">Eliminated:</span> <span class="tvi-metric-value tvi-cm-altered">\u2014</span><span class="tvi-msc-flag tvi-cm-flag-elim"></span></div>' +
        '<div><span class="tvi-metric-label"><span class="tvi-loss-swatch"></span>Service loss:</span> <span class="tvi-metric-value tvi-cm-loss">\u2014</span></div>' +
        '<div><span class="tvi-metric-label"><span class="tvi-gain-swatch"></span>Service gain:</span> <span class="tvi-metric-value tvi-cm-gain">\u2014</span></div>' +
        '<div><span class="tvi-metric-label">Rev hours change:</span> <span class="tvi-metric-value tvi-cm-revhrs-pct">\u2014</span><span class="tvi-msc-flag tvi-cm-flag-revhrs"></span></div>' +
        '<div><span class="tvi-metric-label">Span change:</span> <span class="tvi-metric-value tvi-cm-span-pct">\u2014</span><span class="tvi-msc-flag tvi-cm-flag-span"></span></div>' +
        '<div><span class="tvi-metric-label">Fare change:</span> <span class="tvi-metric-value tvi-cm-fare-pct">\u2014</span><span class="tvi-msc-flag tvi-cm-flag-fare"></span></div>' +
      '</div>';
    card.appendChild(computedSection);

    // If already computed, fill in values
    if (alt.computed) displayComputedMetrics(card, alt);

    // Manual inputs section
    var manualSection = document.createElement("div");
    manualSection.className = "tvi-manual-section";
    manualSection.innerHTML =
      '<div class="tiny" style="font-weight:600;margin-bottom:4px;">Service Characteristics</div>' +
      buildManualRow("Rev hours:", "tvi-man-revhrs", alt.manual && alt.manual.revenueHours) +
      buildManualRow("Span (hrs):", "tvi-man-span", alt.manual && alt.manual.spanHours) +
      buildManualRow("Fare:", "tvi-man-fare", alt.manual && alt.manual.fare);
    card.appendChild(manualSection);

    // Wire events
    var capturedIdx = idx;
    nameInput.addEventListener("change", function () { onAlterationChanged(capturedIdx); });
    typeSelect.addEventListener("change", function () { onAlterationChanged(capturedIdx); });
    beforeSel.addEventListener("change", function () { onAlterationChanged(capturedIdx); });
    afterSel.addEventListener("change", function () { onAlterationChanged(capturedIdx); });
    delBtn.addEventListener("click", function () { removeAlteration(capturedIdx); });

    // Manual input change events
    var manInputs = manualSection.querySelectorAll('input[type="number"]');
    for (var m = 0; m < manInputs.length; m++) {
      manInputs[m].addEventListener("change", function () { onAlterationChanged(capturedIdx); });
    }

    return card;
  }

  function buildManualRow(labelText, classPrefix, values) {
    var b = (values && Number.isFinite(values.before)) ? values.before : "";
    var a = (values && Number.isFinite(values.after)) ? values.after : "";
    return '<div class="tvi-manual-row">' +
      '<label>' + labelText + '</label>' +
      '<input type="number" step="any" class="' + classPrefix + '-before" value="' + b + '" placeholder="\u2014">' +
      '<span class="tvi-arrow">\u2192</span>' +
      '<input type="number" step="any" class="' + classPrefix + '-after" value="' + a + '" placeholder="\u2014">' +
      '</div>';
  }

  // ---- Stale detection ----

  function markStale() {
    _stale = true;
    App.renderModuleState({
      statusEl: "tviStaleWarning",
      stale: true,
      onRerun: function () { if (_core) runAnalysis(_core); }
    });
  }

  function clearStale() {
    _stale = false;
    App.renderModuleState({ statusEl: "tviStaleWarning" });
  }

  // ---- Baseline computation ----

  async function runBaseline(core) {
    if (_running) return;
    _running = true;
    var statusEl = document.getElementById("tviAnalysisStatus");
    if (statusEl) statusEl.textContent = "Computing system baseline...";

    try {
      readPolicyFromDOM();
      _baselineFeatureFilter = readFeatureFilter("tviBaselineFeatureList");

      // Build system union polygon from selected features
      var unionGeom = null;
      if (_baselineFeatureFilter) {
        unionGeom = buildUnionFromFilter(_baselineFeatureFilter);
      } else {
        unionGeom = App.bufferUnionPolygon ? App.bufferUnionPolygon() : (core.getUnion ? core.getUnion() : null);
      }

      if (!unionGeom) {
        if (statusEl) statusEl.textContent = _baselineFeatureFilter
          ? "Error: None of the selected baseline features exist any more. Re-select features."
          : "Error: No features drawn. Draw routes/lines on the map first.";
        _running = false;
        return;
      }

      var demographics = await TV.fetchDemographics(core, unionGeom, _policy.geoLevel, _policy.acsYear,
        { apportionMethod: _policy.apportionMethod, lowIncomeDefinition: _policy.lowIncomeDefinition });

      _baseline = {
        type: "system_population",
        geoLevel: _policy.geoLevel,
        year: _policy.acsYear,
        minorityShare: demographics.minorityShare,
        lowIncomeShare: demographics.lowIncomeShare,
        totalPop: demographics.totalPop,
        minorityPop: demographics.minorityPop,
        lowIncomePop: demographics.lowIncomePop,
        geoCount: demographics.geoCount,
        apportionMethod: _policy.apportionMethod,
        lowIncomeDefinition: _policy.lowIncomeDefinition,
        apportionMethodUsed: demographics.apportionMethodUsed,
        apportionNote: demographics.apportionNote,
        computedAt: new Date().toISOString()
      };

      displayBaseline();
      if (statusEl) statusEl.textContent = "Baseline computed successfully.";
      saveState();
    } catch (e) {
      if (statusEl) statusEl.textContent = "Error computing baseline: " + e.message;
    }
    _running = false;
  }

  function displayBaseline() {
    if (!_baseline) return;
    var box = document.getElementById("tviBaselineBox");
    if (box) box.style.display = "block";
    var minEl = document.getElementById("tviBaselineMinority");
    if (minEl) minEl.textContent = (_baseline.minorityShare * 100).toFixed(1) + "%";
    var liEl = document.getElementById("tviBaselineLowIncome");
    if (liEl) liEl.textContent = (_baseline.lowIncomeShare * 100).toFixed(1) + "%";
    var geoEl = document.getElementById("tviBaselineGeos");
    if (geoEl) geoEl.textContent = String(_baseline.geoCount);
    var popEl = document.getElementById("tviBaselinePop");
    if (popEl) popEl.textContent = _baseline.totalPop.toLocaleString();
    setApportionLine("tviBaselineApportion", _baseline.apportionMethodUsed, _baseline.apportionNote,
      _baseline.lowIncomeDefinition);
  }

  // Method line plus, when block data was unavailable, the fallback note, then the low-income definition.
  function setApportionLine(id, methodUsed, note, lowIncomeDefinition) {
    var el = document.getElementById(id);
    if (!el) return;
    if (!methodUsed) { el.textContent = ""; return; }
    el.textContent = apportionLine(methodUsed) + (note ? " " + note : "") + " " + lowIncomeLine(lowIncomeDefinition);
  }

  // ---- Build union from feature filter ----

  function buildUnionFromFilter(filter) {
    var bufs = [];
    var routeBuffers = App.routeBuffers || [];
    var lineBuffers = App.lineBuffers || [];
    // The filter holds stable IDs; resolve each to its CURRENT index here, at
    // use time. IDs whose feature was deleted are skipped (never retargeted).
    if (filter.routeIds) {
      for (var i = 0; i < filter.routeIds.length; i++) {
        var ri = App.resolveFeatureRef({ type: "route", id: filter.routeIds[i] });
        if (ri >= 0 && routeBuffers[ri]) bufs.push(routeBuffers[ri]);
      }
    }
    if (filter.lineIds) {
      for (var j = 0; j < filter.lineIds.length; j++) {
        var li = App.resolveFeatureRef({ type: "line", id: filter.lineIds[j] });
        if (li >= 0 && lineBuffers[li]) bufs.push(lineBuffers[li]);
      }
    }
    if (filter.polygonIds) {
      var polygons = App.polygons || [];
      for (var k = 0; k < filter.polygonIds.length; k++) {
        var pi = App.resolveFeatureRef({ type: "polygon", id: filter.polygonIds[k] });
        if (pi >= 0 && polygons[pi]) bufs.push(polygons[pi]);
      }
    }
    if (bufs.length === 0) return null;
    var result = bufs[0];
    for (var u = 1; u < bufs.length; u++) {
      try { result = turf.union(result, bufs[u]); } catch (e) { /* skip */ }
    }
    return result;
  }

  // ---- Run equity analysis ----

  async function runAnalysis(core) {
    if (_running) return;
    if (!_baseline) {
      var statusEl = document.getElementById("tviAnalysisStatus");
      if (statusEl) statusEl.textContent = "Compute a system baseline first.";
      return;
    }
    _running = true;
    var statusEl = document.getElementById("tviAnalysisStatus");
    if (statusEl) statusEl.textContent = "Running equity analysis...";

    try {
      readPolicyFromDOM();
      // Comparing an impacted area and a baseline counted by different methods
      // would mix two definitions of "residents inside"; older baselines were by area.
      var baseMethod = _baseline.apportionMethod || "area";
      if (baseMethod !== _policy.apportionMethod) {
        if (statusEl) statusEl.textContent = "The system baseline counted residents by " +
          Apportion.methodLabel(baseMethod) + ". Recompute the baseline so both use the same method.";
        _running = false;
        return;
      }
      // The same holds for the low-income definition: shares under two definitions are not comparable.
      var baseLow = _baseline.lowIncomeDefinition || "poverty100";
      if (baseLow !== _policy.lowIncomeDefinition) {
        if (statusEl) statusEl.textContent = "The system baseline used low-income: " +
          window.ServiceEquity.lowIncomeSpec(baseLow).label + ". Recompute the baseline so both use the same definition.";
        _running = false;
        return;
      }
      var scenario = _scenarios[_activeScenarioIdx];

      // Update scenario's impact method from DOM
      scenario.impactMethod = getSelectedImpactMethod();

      // Refuse to run against a deleted/merged-away feature: the engine would
      // otherwise skip the alteration (null metrics), quietly understating it.
      var missingRefs = TV.findMissingRefs(scenario);
      if (missingRefs.length) {
        if (statusEl) statusEl.textContent = "Error: " + missingRefs.map(function (m) {
          return "\"" + (m.altName || "(unnamed)") + "\" " + m.which + " feature was deleted";
        }).join("; ") + ". Re-select or remove it in Policies & Inputs.";
        _running = false;
        return;
      }

      // Compute alteration metrics (ensure all are up-to-date)
      var bufferMiles = _policy.bufferDistanceMiles || 0.5;
      for (var ai = 0; ai < scenario.alterations.length; ai++) {
        scenario.alterations[ai].computed = TV.computeAlterationMetrics(scenario.alterations[ai], bufferMiles);
      }

      // 1. Major Change evaluation
      var mcResult = TV.evaluateMajorChange(_policy, scenario);

      // 2. Build impacted area
      var impactedArea = TV.buildImpactedArea(scenario);
      if (!impactedArea.geometry) {
        if (statusEl) statusEl.textContent = "Error: No impacted area geometry. Draw features or select an impact method with available features.";
        _running = false;
        return;
      }

      // 3. Fetch demographics for impacted area
      var demographics = await TV.fetchDemographics(core, impactedArea.geometry, _policy.geoLevel, _policy.acsYear,
        { apportionMethod: _policy.apportionMethod, lowIncomeDefinition: _policy.lowIncomeDefinition });

      // 4. Evaluate findings
      var findings = TV.evaluateFindings(demographics, _baseline, _policy);

      // 5. Cache for instant re-evaluation
      _cachedDemographics[scenario.id] = demographics;
      _cachedImpactedGeom[scenario.id] = impactedArea.geometry;

      // 6. Store result
      var result = {
        scenarioId: scenario.id,
        scenarioName: scenario.name,
        scenario: scenario,
        majorChangeResult: mcResult,
        demographics: demographics,
        findings: findings,
        lowIncomeDefinition: _policy.lowIncomeDefinition,
        impactedAreaGeometry: impactedArea.geometry,
        computedAt: new Date().toISOString()
      };
      _results[scenario.id] = result;

      // 7. Display
      displayResults(result);
      renderImpactedArea(impactedArea.geometry);
      clearStale();

      if (statusEl) statusEl.textContent = "Analysis complete.";
      saveState();
    } catch (e) {
      if (statusEl) statusEl.textContent = "Error: " + e.message;
    }
    _running = false;
  }

  // ---- Instant re-evaluation (threshold changes only) ----

  function runInstantReevaluation() {
    var scenario = _scenarios[_activeScenarioIdx];
    if (!scenario) return;
    var cached = _cachedDemographics[scenario.id];
    if (!cached || !_baseline) return;
    // Shares counted under two low-income definitions are not comparable (runAnalysis refuses the same).
    var cachedRes = _results[scenario.id];
    if ((cachedRes && cachedRes.lowIncomeDefinition || "poverty100") !== (_baseline.lowIncomeDefinition || "poverty100")) return;

    readPolicyFromDOM();

    var mcResult = TV.evaluateMajorChange(_policy, scenario);
    var findings = TV.evaluateFindings(cached, _baseline, _policy);

    var result = _results[scenario.id];
    if (result) {
      result.majorChangeResult = mcResult;
      result.findings = findings;
      displayResults(result);
    }
  }

  // ---- Display results ----

  function displayResults(result) {
    var emptyEl = document.getElementById("tviResultsEmpty");
    var wrapEl = document.getElementById("tviResultsWrap");
    if (emptyEl) emptyEl.style.display = "none";
    if (wrapEl) wrapEl.style.display = "block";

    // Major Change
    var mcVerdict = document.getElementById("tviMcVerdict");
    if (mcVerdict) {
      if (result.majorChangeResult.triggered) {
        setPill(mcVerdict, "Major Change Triggered", "high");
      } else {
        setPill(mcVerdict, "Not a Major Change", "low");
      }
    }

    var mcRulesEl = document.getElementById("tviMcRules");
    if (mcRulesEl) {
      mcRulesEl.innerHTML = "";
      var rr = result.majorChangeResult.ruleResults || [];
      for (var i = 0; i < rr.length; i++) {
        var rule = rr[i];
        var div = document.createElement("div");
        div.className = "tvi-rule-result";
        var pillClass = rule.triggered ? "high" : "mh";
        var valueStr = typeof rule.metricValue === "number"
          ? (rule.metricValue >= 0 ? "+" : "") + rule.metricValue.toFixed(1) + "%"
          : rule.metricValue;
        div.innerHTML =
          '<span class="pill ' + pillClass + '" style="font-size:11px;">' + (rule.triggered ? "TRIGGERED" : "OK") + '</span> ' +
          '<span class="tiny">' + rule.label + ' — ' + rule.routeName +
          ' (' + valueStr + (rule.threshold ? ' vs ' + rule.threshold + '%' : '') + ')</span>';
        mcRulesEl.appendChild(div);
      }
      if (rr.length === 0) {
        mcRulesEl.innerHTML = '<div class="tiny" style="color:var(--muted);">No route alterations defined. Add alterations in Policies & Inputs tab.</div>';
      }
    }

    // Minority / Disparate Impact
    displayFinding("Di", result.findings.minority);

    // Low-Income / Disproportionate Burden
    displayFinding("Db", result.findings.lowIncome);

    // Summary stats
    var geoEl = document.getElementById("tviSummaryGeos");
    if (geoEl) geoEl.textContent = String(result.demographics.geoCount);
    var popEl = document.getElementById("tviSummaryPop");
    if (popEl) popEl.textContent = result.demographics.totalPop.toLocaleString();
    setApportionLine("tviSummaryApportion", result.demographics.apportionMethodUsed, result.demographics.apportionNote,
      result.lowIncomeDefinition);

    // Enable export buttons
    var csvBtn = document.getElementById("tviExportCSV");
    if (csvBtn) csvBtn.disabled = false;
    var geoBtn = document.getElementById("tviExportGeoJSON");
    if (geoBtn) geoBtn.disabled = false;

    // Update comparison table
    updateComparisonTable();
  }

  function displayFinding(prefix, finding) {
    var verdict = document.getElementById("tvi" + prefix + "Verdict");
    if (verdict) {
      if (finding.exceedsThreshold) {
        setPill(verdict, finding.finding, "high");
      } else {
        setPill(verdict, finding.finding, "mh");
      }
    }
    var impEl = document.getElementById("tvi" + prefix + "Impacted");
    if (impEl) impEl.textContent = (finding.impactedShare * 100).toFixed(1) + "%";
    var baseEl = document.getElementById("tvi" + prefix + "Baseline");
    if (baseEl) baseEl.textContent = (finding.baselineShare * 100).toFixed(1) + "%";
    var diffEl = document.getElementById("tvi" + prefix + "Diff");
    if (diffEl) diffEl.textContent = (finding.diffPpt >= 0 ? "+" : "") + finding.diffPpt.toFixed(1) + " ppt";
    var threshEl = document.getElementById("tvi" + prefix + "Thresh");
    if (threshEl) threshEl.textContent = finding.thresholdPpt + " ppt";
  }

  function setPill(el, text, cls) {
    el.textContent = text;
    el.className = "pill " + cls;
  }

  // ---- Map overlay for impacted area ----

  // Colors resolve through the layer style cascade: a categorical spec with two
  // classes, [loss, gain]. Both the fill and the outline of each class share
  // one color, so a class is one swatch, not two. The fallback array is
  // byte-identical to the spec's defaultColors so a missing layer-palettes.js
  // degrades to the original red/green rather than throwing.
  var TVI_DEFAULT_COLORS = ["#e53e3e", "#38a169"];
  function tviColors() {
    return (typeof App.resolveLayerColors === "function" &&
            App.resolveLayerColors("title-vi")) || TVI_DEFAULT_COLORS;
  }

  // The loss/gain swatches next to each alteration card's computed metrics
  // are styled by CSS class, so they'd keep showing red/green after a recolor
  // — the in-panel equivalent of a legend lying about the map. There can be
  // one pair per alteration card, so this fills every instance.
  function fillSwatchColors() {
    if (typeof window.LayerPalette === "undefined") return;
    var c = tviColors();
    [[".tvi-loss-swatch", c[0]], [".tvi-gain-swatch", c[1]]].forEach(function (pair) {
      var bg = window.LayerPalette.rgba(pair[1], 0.4);
      var els = document.querySelectorAll(pair[0]);
      for (var i = 0; i < els.length; i++) {
        if (bg) els[i].style.background = bg;
        els[i].style.borderColor = pair[1];
      }
    });
  }

  // Paint-only refresh across whichever of the four layers are on the map,
  // plus the in-panel swatches. No re-analysis — a palette change is instant.
  function repaintOverlay() {
    var map = App.map;
    if (!map) return;
    var c = tviColors();
    var byLayer = [
      ["tvi-impacted-fill", "fill-color", c[0]],
      ["tvi-impacted-outline", "line-color", c[0]],
      ["tvi-gain-fill", "fill-color", c[1]],
      ["tvi-gain-outline", "line-color", c[1]]
    ];
    byLayer.forEach(function (L) {
      if (map.getLayer(L[0])) map.setPaintProperty(L[0], L[1], L[2]);
    });
    fillSwatchColors();
  }

  if (typeof App.registerLayerRepainter === "function") {
    App.registerLayerRepainter("title-vi", repaintOverlay);
  }

  function renderImpactedArea(geometry) {
    clearOverlay();
    var map = App.map;
    if (!map || !geometry) return;
    var geojson = geometry.type === "FeatureCollection" ? geometry
      : geometry.type === "Feature" ? { type: "FeatureCollection", features: [geometry] }
      : { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: geometry }] };

    var c = tviColors();
    map.addSource("tvi-impacted", { type: "geojson", data: geojson });
    map.addLayer({
      id: "tvi-impacted-fill",
      type: "fill",
      source: "tvi-impacted",
      paint: { "fill-color": c[0], "fill-opacity": 0.15 }
    });
    map.addLayer({
      id: "tvi-impacted-outline",
      type: "line",
      source: "tvi-impacted",
      paint: { "line-color": c[0], "line-width": 2, "line-opacity": 0.6 }
    });

    // Also render service gain areas (green) from alterations
    renderServiceGainOverlay();
  }

  function renderServiceGainOverlay() {
    var map = App.map;
    if (!map) return;
    // Clean up previous gain layer
    if (map.getLayer("tvi-gain-fill")) map.removeLayer("tvi-gain-fill");
    if (map.getLayer("tvi-gain-outline")) map.removeLayer("tvi-gain-outline");
    if (map.getSource("tvi-gain")) map.removeSource("tvi-gain");

    var scenario = getActiveScenario();
    if (!scenario) return;
    var gainAreas = [];
    for (var i = 0; i < scenario.alterations.length; i++) {
      var c = scenario.alterations[i].computed;
      if (c && c.serviceGainArea) gainAreas.push(c.serviceGainArea);
    }
    if (gainAreas.length === 0) return;

    var gainUnion = gainAreas[0];
    for (var g = 1; g < gainAreas.length; g++) {
      try { gainUnion = turf.union(gainUnion, gainAreas[g]); } catch (e) { /* skip */ }
    }

    var gainGeojson = gainUnion.type === "Feature"
      ? { type: "FeatureCollection", features: [gainUnion] }
      : { type: "FeatureCollection", features: [{ type: "Feature", properties: {}, geometry: gainUnion }] };

    var gc = tviColors();
    map.addSource("tvi-gain", { type: "geojson", data: gainGeojson });
    map.addLayer({
      id: "tvi-gain-fill",
      type: "fill",
      source: "tvi-gain",
      paint: { "fill-color": gc[1], "fill-opacity": 0.15 }
    });
    map.addLayer({
      id: "tvi-gain-outline",
      type: "line",
      source: "tvi-gain",
      paint: { "line-color": gc[1], "line-width": 2, "line-opacity": 0.6 }
    });
    fillSwatchColors();
  }

  function clearOverlay() {
    var map = App.map;
    if (!map) return;
    if (map.getLayer("tvi-impacted-fill")) map.removeLayer("tvi-impacted-fill");
    if (map.getLayer("tvi-impacted-outline")) map.removeLayer("tvi-impacted-outline");
    if (map.getSource("tvi-impacted")) map.removeSource("tvi-impacted");
    if (map.getLayer("tvi-gain-fill")) map.removeLayer("tvi-gain-fill");
    if (map.getLayer("tvi-gain-outline")) map.removeLayer("tvi-gain-outline");
    if (map.getSource("tvi-gain")) map.removeSource("tvi-gain");
  }

  // Drops computed output only (map overlay, results, baseline, caches, stale
  // flag); scenarios, policy and other inputs stay. Called by Clear and Reset
  // Session via the module registry, so the popup may never have been opened.
  function clearAll() {
    clearOverlay();
    _results = {};
    _baseline = null;
    _cachedDemographics = {};
    _cachedImpactedGeom = {};
    _stale = false;
    _seResult = null;
    _seGen++;
    _seRunning = false;
    if (!_initialized) return;
    var seRunBtn = document.getElementById("tviSeRun");
    if (seRunBtn) seRunBtn.disabled = false;
    App.renderModuleState({ statusEl: "tviStaleWarning" });
    App.renderModuleState({ statusEl: "tviSeStaleWarning" });
    setSeStatus("");
    displayServiceEquity();
    refreshSeDateLine();
    var baseBox = document.getElementById("tviBaselineBox");
    if (baseBox) baseBox.style.display = "none";
    var emptyEl = document.getElementById("tviResultsEmpty");
    var wrapEl = document.getElementById("tviResultsWrap");
    if (emptyEl) emptyEl.style.display = "";
    if (wrapEl) wrapEl.style.display = "none";
    updateComparisonTable();
  }

  // ---- Service Equity tab ----

  var SE_BANDS = {
    "disparity":    { text: "Potential disparity", cls: "low" },
    "no-disparity": { text: "No disparity",        cls: "mh" },
    "insufficient": { text: "Not enough data",     cls: "na" }
  };

  function byId(id) { return document.getElementById(id); }

  function setText(id, text) {
    var el = byId(id);
    if (el) el.textContent = text;
  }

  function setSeStatus(text) { setText("tviSeStatus", text); }

  function isoDate(d) {
    return /^\d{8}$/.test(String(d || "")) ? d.slice(0, 4) + "-" + d.slice(4, 6) + "-" + d.slice(6, 8) : String(d || "");
  }

  // A saved result keeps this short hash instead of the whole signature string, which carries every
  // drawn feature's geometry and would bloat each autosave.
  function hashStr(str) {
    var h = 5381;
    for (var i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0;
    return (h >>> 0).toString(36) + "." + str.length.toString(36);
  }

  // Everything a run reads: its settings, the feed, the analysis date, day parts, the routes in scope and the
  // drawn features (with their hidden flags).
  // The street-network epoch is dropped because this test measures walk distance in a straight line, so a
  // network loading afterwards must not stale it (same reasoning as Transit Coverage's straight-line runs).
  var _seFeedIds = new WeakMap(), _seFeedSeq = 0;

  // Identity of the loaded feed: a different feed with the same date and routes is a different result.
  function seFeedId() {
    var feed = typeof App.gtfsSchedule === "function" ? App.gtfsSchedule() : null;
    if (!feed) return "none";
    if (!_seFeedIds.has(feed)) _seFeedIds.set(feed, ++_seFeedSeq);
    return String(_seFeedIds.get(feed));
  }

  // Hidden drawn Routes/Lines drop out of the network unless Include hidden is on, so their hidden
  // flags matter (featureGeomSignature deliberately ignores them).
  function seHiddenSig() {
    if (_seIncludeHidden || typeof App.hiddenSignature !== "function") return "";
    var refs = [];
    (App.routes || []).forEach(function (f) { refs.push({ type: "route", id: f.properties && f.properties.routeIdx }); });
    (App.lines || []).forEach(function (f) { refs.push({ type: "line", id: f.properties && f.properties.lineIdx }); });
    return App.hiddenSignature(refs);
  }

  function seSignature() {
    var settings = JSON.stringify([_policy.serviceEquity, _policy.lowIncomeDefinition, _policy.geoLevel,
      _policy.acsYear, _seIncludeHidden,
      // Day parts set the peak headway that decides frequent stops.
      App.gtfsDayParts && App.gtfsDayParts.get ? App.gtfsDayParts.get() : null]);
    var date = App.gtfsAnalysisDate ? (App.gtfsAnalysisDate.get() || "") : "";
    var scope = typeof App.gtfsScopeRouteIds === "function" ? JSON.stringify(App.gtfsScopeRouteIds(_seIncludeHidden)) : "";
    var geom = typeof App.featureGeomSignature === "function" ? App.featureGeomSignature().replace(/#epoch:\d+/, "") : "";
    var parts = App.gtfsDayParts ? JSON.stringify(App.gtfsDayParts.get()) : "";
    return hashStr(settings + "|" + seFeedId() + "|" + date + "|" + scope + "|" + parts + "|" + seHiddenSig() + "|" + geom);
  }

  // Derived, not latched: reverting an input un-stales the result. A restored result whose feed is not
  // loaded yet reads as stale until the feed (and its date) are back.
  function refreshSeStale() {
    if (!_seResult || _seRunning) {
      if (!_seResult) App.renderModuleState({ statusEl: "tviSeStaleWarning" });
      return;
    }
    if (_seResult.signature !== seSignature()) {
      App.renderModuleState({
        statusEl: "tviSeStaleWarning",
        stale: true,
        onRerun: function () { if (_core) runServiceEquityTest(_core); }
      });
    } else {
      App.renderModuleState({ statusEl: "tviSeStaleWarning" });
    }
  }

  function refreshSeDateLine() {
    var el = byId("tviSeDate");
    if (!el) return;
    var feed = typeof App.gtfsSchedule === "function" ? App.gtfsSchedule() : null;
    if (!feed) { el.textContent = "No GTFS feed: drawn Services only."; return; }
    var date = App.gtfsAnalysisDate ? App.gtfsAnalysisDate.get() : null;
    if (!date) { el.textContent = "No analysis date set. Change it in GTFS Feed Attributes."; return; }
    var dayType = _seResult && _seResult.date === date ? _seResult.dayType : window.GtfsSchedule.dayType(feed, date).dayType;
    el.textContent = "Analysis date: " + isoDate(date) + " (" + dayType + "). Change it in GTFS Feed Attributes.";
  }

  function per1000(group) {
    return group.pop > 0 ? (group.perCapita * 1000).toFixed(1) : "—";
  }

  function fillSeCard(prefix, g) {
    var band = SE_BANDS[g.band] || SE_BANDS.insufficient;
    var verdict = byId("tviSe" + prefix + "Verdict");
    if (verdict) setPill(verdict, band.text, band.cls);
    setText("tviSe" + prefix + "Protected", per1000(g.protected));
    setText("tviSe" + prefix + "Other", per1000(g.other));
    setText("tviSe" + prefix + "Ratio", g.ratio === null || !Number.isFinite(g.ratio) ? "—" : g.ratio.toFixed(2));
    setText("tviSe" + prefix + "Geos", (g.protected.geoCount + g.other.geoCount) + " geographies, regional share " +
      (g.avgShare * 100).toFixed(1) + "%");
  }

  function seNotes(r) {
    var out = (r.notes || []).slice();
    if (r.unallocatedStops > 0) {
      out.push(r.unallocatedStops + (r.unallocatedStops === 1 ? " stop had" : " stops had") +
        " no residents within their walk distance (" + Math.round(r.unallocatedTrips) + " trips not counted).");
    }
    (r.proposalsSkipped || []).forEach(function (p) {
      out.push("Skipped: " + p.name + " (" + p.reason + ")");
    });
    if (r.settings && r.settings.frequentHalfMile) {
      out.push("½ mile used at " + r.frequentStops + " frequent stops.");
    }
    out.push(lowIncomeLine(r.lowIncomeDefinition));
    out.push("Residents counted by 2020 census-block population.");
    return out;
  }

  function displayServiceEquity() {
    var emptyEl = byId("tviSeEmpty");
    var wrapEl = byId("tviSeResultsWrap");
    var csvBtn = byId("tviSeExportCSV");
    if (!_seResult) {
      if (emptyEl) emptyEl.style.display = "";
      if (wrapEl) wrapEl.style.display = "none";
      if (csvBtn) csvBtn.disabled = true;
      return;
    }
    var r = _seResult, ev = r.result;
    if (emptyEl) emptyEl.style.display = "none";
    if (wrapEl) wrapEl.style.display = "block";
    if (csvBtn) csvBtn.disabled = false;
    fillSeCard("Min", ev.minority);
    fillSeCard("Low", ev.lowIncome);
    var scored = ev.minority.protected.geoCount + ev.minority.other.geoCount;
    setText("tviSeSummary", r.stopCount + " stops · " + r.gtfsTrips + " GTFS trips + " + r.proposalTrips +
      " proposal trips · " + scored + " geographies · " + isoDate(r.date));
    var list = byId("tviSeNotes");
    if (list) {
      list.innerHTML = "";
      seNotes(r).forEach(function (t) {
        var li = document.createElement("li");
        li.textContent = t;
        list.appendChild(li);
      });
    }
  }

  async function runServiceEquityTest(core) {
    if (_seRunning) return;
    readPolicyFromDOM();
    // Taken before the first await: edits made while the run is in flight must read as stale afterwards.
    var sig = seSignature();
    var includeHidden = _seIncludeHidden;
    var gen = _seGen;
    var runBtn = byId("tviSeRun");
    _seRunning = true;
    if (runBtn) runBtn.disabled = true;
    setSeStatus("Running service equity test…");
    try {
      var res = await TV.runServiceEquity(core, _policy, {
        includeHidden: includeHidden,
        onProgress: function (text) { if (gen === _seGen) setSeStatus(text); }
      });
      if (gen !== _seGen) return;   // Clear ran meanwhile: the run's output no longer belongs to anything
      res.signature = sig;
      res.includeHidden = includeHidden;
      _seResult = res;
      displayServiceEquity();
      refreshSeDateLine();
      setSeStatus("Service equity test complete.");
      saveState();
    } catch (e) {
      if (gen === _seGen) setSeStatus(e.message);
    } finally {
      // After a Clear the run no longer owns the flag or the button: clearAll() already reset them and a
      // newer run may be in flight.
      if (gen === _seGen) {
        _seRunning = false;
        if (runBtn) runBtn.disabled = false;
      }
      refreshSeStale();
    }
  }

  function exportServiceEquityCSV() {
    if (!_seResult) return;
    var r = _seResult, ev = r.result, se = r.settings || {};
    var lines = [];
    lines.push("# Service equity test, analysis date " + isoDate(r.date) + " (" + r.dayType + ")");
    lines.push("# Settings: bus walk " + se.busBufferMiles + " mi, rail walk " + se.railBufferMiles + " mi, " +
      (se.frequentHalfMile ? "1/2 mile at stops with peak headway <= " + se.frequentHeadwayMin + " min" : "no 1/2 mile rule") +
      ", four-fifths threshold " + se.fourFifths + (r.includeHidden ? ", hidden routes and Services included" : ""));
    [["Minority", ev.minority], ["Low-income", ev.lowIncome]].forEach(function (pair) {
      var g = pair[1], band = SE_BANDS[g.band] || SE_BANDS.insufficient;
      lines.push("# " + pair[0] + ": " + band.text + ", ratio " +
        (g.ratio === null || !Number.isFinite(g.ratio) ? "n/a" : g.ratio.toFixed(2)) +
        " (" + per1000(g.protected) + " vs " + per1000(g.other) + " trips per 1,000 residents)");
    });
    lines.push("# " + lowIncomeLine(r.lowIncomeDefinition));
    lines.push("geoid,residents,trips,trips_per_1000,minority_share_pct,low_income_share_pct,minority_area,low_income_area");
    (ev.geos || []).forEach(function (g) {
      lines.push([
        csvEscape(g.geoid), Math.round(g.pop), g.trips.toFixed(2), (g.perCapita * 1000).toFixed(2),
        (g.minorityShare * 100).toFixed(1), (g.lowIncomeShare * 100).toFixed(1),
        g.isMinority ? "yes" : "no", g.isLowIncome ? "yes" : "no"
      ].join(","));
    });
    downloadFile(lines.join("\n"), "title-vi-service-equity-" + dateStamp() + ".csv", "text/csv");
  }

  function onSeInputChanged() {
    readPolicyFromDOM();
    syncFrequentHeadwayEnabled();
    refreshSeStale();
  }

  // ---- Scenario management ----

  function populateScenarioDropdown() {
    var sel = document.getElementById("tviScenarioSelect");
    if (!sel) return;
    sel.innerHTML = "";
    for (var i = 0; i < _scenarios.length; i++) {
      var opt = document.createElement("option");
      opt.value = String(i);
      opt.textContent = _scenarios[i].name;
      if (i === _activeScenarioIdx) opt.selected = true;
      sel.appendChild(opt);
    }
  }

  function switchScenario(idx) {
    _activeScenarioIdx = idx;
    var scenario = _scenarios[idx];
    if (!scenario) return;

    // Render alteration cards for this scenario
    renderAlterationCards();

    // Set impact method radio
    var radios = document.querySelectorAll('input[name="tviImpactMethod"]');
    for (var i = 0; i < radios.length; i++) {
      radios[i].checked = radios[i].value === (scenario.impactMethod || "service_loss_area");
    }

    // Display results if available
    var result = _results[scenario.id];
    if (result) {
      displayResults(result);
    } else {
      // Clear results display
      var emptyEl = document.getElementById("tviResultsEmpty");
      var wrapEl = document.getElementById("tviResultsWrap");
      if (emptyEl) emptyEl.style.display = "block";
      if (wrapEl) wrapEl.style.display = "none";
    }
  }

  function duplicateScenario() {
    var source = _scenarios[_activeScenarioIdx];
    var newScenario = TV.createScenario(source.name + " (copy)");
    newScenario.type = source.type;
    // Deep-copy alterations, stripping computed geometry (will be recomputed)
    newScenario.alterations = JSON.parse(JSON.stringify(source.alterations || []));
    for (var a = 0; a < newScenario.alterations.length; a++) {
      newScenario.alterations[a].computed = null;
    }
    newScenario.impactMethod = source.impactMethod;
    newScenario.notes = source.notes;
    _scenarios.push(newScenario);
    _activeScenarioIdx = _scenarios.length - 1;
    populateScenarioDropdown();
    switchScenario(_activeScenarioIdx);
    saveState();
  }

  function renameScenario() {
    var scenario = _scenarios[_activeScenarioIdx];
    var newName = prompt("Enter new scenario name:", scenario.name);
    if (newName && newName.trim()) {
      scenario.name = newName.trim();
      populateScenarioDropdown();
      saveState();
    }
  }

  function deleteScenario() {
    if (_scenarios.length <= 1) return;
    var scenario = _scenarios[_activeScenarioIdx];
    if (!confirm("Delete scenario \"" + scenario.name + "\"?")) return;
    delete _results[scenario.id];
    delete _cachedDemographics[scenario.id];
    delete _cachedImpactedGeom[scenario.id];
    _scenarios.splice(_activeScenarioIdx, 1);
    _activeScenarioIdx = Math.min(_activeScenarioIdx, _scenarios.length - 1);
    populateScenarioDropdown();
    switchScenario(_activeScenarioIdx);
    updateComparisonTable();
    saveState();
  }

  // ---- Comparison table ----

  function updateComparisonTable() {
    var analyzedResults = [];
    for (var i = 0; i < _scenarios.length; i++) {
      var r = _results[_scenarios[i].id];
      if (r) analyzedResults.push(r);
    }

    var emptyEl = document.getElementById("tviCompEmpty");
    var tableEl = document.getElementById("tviComparisonTable");
    if (analyzedResults.length === 0) {
      if (emptyEl) emptyEl.style.display = "block";
      if (tableEl) tableEl.style.display = "none";
      var expBtn = document.getElementById("tviExportCompCSV");
      if (expBtn) expBtn.disabled = true;
      var sesBtn = document.getElementById("tviExportSessionJSON");
      if (sesBtn) sesBtn.disabled = true;
      return;
    }

    if (emptyEl) emptyEl.style.display = "none";
    if (tableEl) tableEl.style.display = "table";

    var comparison = TV.compareScenarios(analyzedResults);

    var thead = document.getElementById("tviCompThead");
    if (thead) {
      var headerRow = "<tr><th></th>";
      for (var h = 0; h < comparison.length; h++) {
        headerRow += "<th>" + comparison[h].scenarioName + "</th>";
      }
      headerRow += "</tr>";
      thead.innerHTML = headerRow;
    }

    var tbody = document.getElementById("tviCompTbody");
    if (tbody) {
      var rows = [
        { label: "Major Change", key: "majorChangeTriggered", format: function (v) { return v ? '<span class="pill high" style="font-size:11px;">Yes</span>' : '<span class="pill mh" style="font-size:11px;">No</span>'; } },
        { label: "Routes Affected", key: "routesAffected", format: String },
        { label: "Impacted Pop.", key: "totalPop", format: function (v) { return v.toLocaleString(); } },
        { label: "Minority Share", key: "minorityShare", format: function (v) { return (v * 100).toFixed(1) + "%"; } },
        { label: "Low-Income Share", key: "lowIncomeShare", format: function (v) { return (v * 100).toFixed(1) + "%"; } },
        { label: "DI Finding", key: "minorityFinding", format: function (v, item) { return '<span class="pill ' + (item.minorityExceeds ? "high" : "mh") + '" style="font-size:11px;">' + v + '</span>'; } },
        { label: "DB Finding", key: "lowIncomeFinding", format: function (v, item) { return '<span class="pill ' + (item.lowIncomeExceeds ? "high" : "mh") + '" style="font-size:11px;">' + v + '</span>'; } },
        { label: "Minority Diff (ppt)", key: "minorityDiffPpt", format: function (v) { return (v >= 0 ? "+" : "") + v.toFixed(1); } },
        { label: "Low-Income Diff (ppt)", key: "lowIncomeDiffPpt", format: function (v) { return (v >= 0 ? "+" : "") + v.toFixed(1); } }
      ];

      tbody.innerHTML = "";
      for (var r = 0; r < rows.length; r++) {
        var tr = document.createElement("tr");
        tr.innerHTML = '<td class="tiny" style="font-weight:600;">' + rows[r].label + '</td>';
        for (var c = 0; c < comparison.length; c++) {
          var td = document.createElement("td");
          td.className = "tiny";
          td.style.textAlign = "center";
          td.innerHTML = rows[r].format(comparison[c][rows[r].key], comparison[c]);
          tr.appendChild(td);
        }
        tbody.appendChild(tr);
      }
    }

    var expBtn = document.getElementById("tviExportCompCSV");
    if (expBtn) expBtn.disabled = false;
    var sesBtn = document.getElementById("tviExportSessionJSON");
    if (sesBtn) sesBtn.disabled = false;
  }

  // ---- Exports ----

  function downloadFile(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  function dateStamp() {
    return new Date().toISOString().slice(0, 10);
  }

  function exportMSCResultsCSV() {
    readPolicyFromDOM();
    var scenario = getActiveScenario();
    if (!scenario) return;
    var mc = _policy.majorChange || {};
    var milesCfg      = mc.routeMilesPct     || {};
    var revhrsCfg     = mc.revenueHoursPct   || {};
    var spanCfg       = mc.spanHoursPct      || {};
    var elimCfg       = mc.routeElimination  || {};
    var elimMilesCfg  = mc.eliminatedMilesPct || {};
    var fareCfg       = mc.fareChangePct     || {};

    function mscVal(enabled, value, threshold) {
      if (!enabled) return "";
      if (!Number.isFinite(value)) return "";
      return Math.abs(value) >= threshold ? "Y" : "N";
    }
    function mscBool(enabled, triggered) {
      if (!enabled) return "";
      return triggered ? "Y" : "N";
    }

    var lines = [];
    var mscRes = _results[scenario.id];
    var mscDem = (mscRes && mscRes.demographics) || {};
    lines.push("# " + apportionLine(mscDem.apportionMethodUsed, _policy.apportionMethod));
    if (mscDem.apportionNote) lines.push("# " + mscDem.apportionNote);
    lines.push("# " + lowIncomeLine(mscRes ? mscRes.lowIncomeDefinition : _policy.lowIncomeDefinition));
    lines.push([
      "adjustment_name", "change_type",
      "route_miles_change_pct", "route_miles_msc",
      "rev_hours_before", "rev_hours_after", "rev_hours_change_pct", "rev_hours_msc",
      "span_before", "span_after", "span_change_pct", "span_msc",
      "eliminated", "elimination_msc",
      "eliminated_miles_pct", "eliminated_miles_msc",
      "fare_before", "fare_after", "fare_change_pct", "fare_msc",
      "overall_msc"
    ].join(","));

    var alts = scenario.alterations || [];
    for (var i = 0; i < alts.length; i++) {
      var alt = alts[i];
      var c = alt.computed || {};
      var man = alt.manual || {};
      var rh = man.revenueHours || {};
      var sh = man.spanHours || {};
      var fa = man.fare || {};
      var isElim = alt.changeType === "elimination";

      var overallMsc = (
        mscVal(milesCfg.enabled, c.routeMilesPct, milesCfg.threshold) === "Y" ||
        mscVal(revhrsCfg.enabled, c.revenueHoursPct, revhrsCfg.threshold) === "Y" ||
        mscVal(spanCfg.enabled, c.spanHoursPct, spanCfg.threshold) === "Y" ||
        mscBool(elimCfg.enabled, isElim) === "Y" ||
        mscVal(elimMilesCfg.enabled, c.alteredPct, elimMilesCfg.threshold) === "Y" ||
        mscVal(fareCfg.enabled, c.farePct, fareCfg.threshold) === "Y"
      ) ? "Y" : "N";

      var row = [
        csvEscape(alt.name || ""),
        csvEscape(alt.changeType || ""),
        numOrEmpty(c.routeMilesPct),
        mscVal(milesCfg.enabled, c.routeMilesPct, milesCfg.threshold),
        numOrEmpty(rh.before), numOrEmpty(rh.after),
        numOrEmpty(c.revenueHoursPct),
        mscVal(revhrsCfg.enabled, c.revenueHoursPct, revhrsCfg.threshold),
        numOrEmpty(sh.before), numOrEmpty(sh.after),
        numOrEmpty(c.spanHoursPct),
        mscVal(spanCfg.enabled, c.spanHoursPct, spanCfg.threshold),
        isElim ? "Y" : "N",
        mscBool(elimCfg.enabled, isElim),
        numOrEmpty(c.alteredPct),
        mscVal(elimMilesCfg.enabled, c.alteredPct, elimMilesCfg.threshold),
        numOrEmpty(fa.before), numOrEmpty(fa.after),
        numOrEmpty(c.farePct),
        mscVal(fareCfg.enabled, c.farePct, fareCfg.threshold),
        overallMsc
      ];
      lines.push(row.join(","));
    }

    downloadFile(lines.join("\n"), "title-vi-msc-results-" + dateStamp() + ".csv", "text/csv");
  }

  function exportFindingsCSV() {
    var lines = [];
    var apDem = null, apRes = null;
    for (var ai0 = 0; ai0 < _scenarios.length && !apDem; ai0++) {
      var r0 = _results[_scenarios[ai0].id];
      if (r0 && r0.demographics) { apDem = r0.demographics; apRes = r0; }
    }
    apDem = apDem || {};
    lines.push("# " + apportionLine(apDem.apportionMethodUsed, _policy.apportionMethod));
    if (apDem.apportionNote) lines.push("# " + apDem.apportionNote);
    lines.push("# " + lowIncomeLine(apRes ? apRes.lowIncomeDefinition : _policy.lowIncomeDefinition));
    lines.push("scenario_name,alteration_name,change_type,major_change_triggered," +
      "before_miles,after_miles,pct_change_miles,altered_pct,altered_miles," +
      "before_rev_hours,after_rev_hours,pct_change_rev_hours," +
      "impacted_total_pop,impacted_minority_share,impacted_lowincome_share," +
      "baseline_minority_share,baseline_lowincome_share," +
      "di_diff_ppt,di_threshold,di_finding," +
      "db_diff_ppt,db_threshold,db_finding,policy_name");

    for (var s = 0; s < _scenarios.length; s++) {
      var sc = _scenarios[s];
      var result = _results[sc.id];
      if (!result) continue;

      var alts = sc.alterations || [{ name: "(system)", changeType: "" }];
      for (var r = 0; r < alts.length; r++) {
        var alt = alts[r];
        var c = alt.computed || {};
        var man = alt.manual || {};
        var f = result.findings || {};
        var fm = f.minority || {};
        var fl = f.lowIncome || {};
        var d = result.demographics || {};
        var row = [
          csvEscape(sc.name),
          csvEscape(alt.name || ""),
          csvEscape(alt.changeType || ""),
          result.majorChangeResult.triggered ? "Yes" : "No",
          numOrEmpty(c.beforeMiles), numOrEmpty(c.afterMiles), numOrEmpty(c.routeMilesPct),
          numOrEmpty(c.alteredPct), numOrEmpty(c.alteredMiles),
          numOrEmpty(man.revenueHours && man.revenueHours.before),
          numOrEmpty(man.revenueHours && man.revenueHours.after),
          numOrEmpty(c.revenueHoursPct),
          d.totalPop || "", pctOrEmpty(d.minorityShare), pctOrEmpty(d.lowIncomeShare),
          pctOrEmpty(_baseline ? _baseline.minorityShare : null),
          pctOrEmpty(_baseline ? _baseline.lowIncomeShare : null),
          numOrEmpty(fm.diffPpt), numOrEmpty(fm.thresholdPpt), csvEscape(fm.finding || ""),
          numOrEmpty(fl.diffPpt), numOrEmpty(fl.thresholdPpt), csvEscape(fl.finding || ""),
          csvEscape(_policy.name)
        ];
        lines.push(row.join(","));
      }
    }

    downloadFile(lines.join("\n"), "title-vi-findings-" + dateStamp() + ".csv", "text/csv");
  }

  function csvEscape(s) {
    if (!s) return "";
    s = String(s);
    if (s.indexOf(",") >= 0 || s.indexOf('"') >= 0 || s.indexOf("\n") >= 0) {
      return '"' + s.replace(/"/g, '""') + '"';
    }
    return s;
  }

  function numOrEmpty(v) {
    return Number.isFinite(v) ? v.toFixed(2) : "";
  }

  function pctOrEmpty(v) {
    return Number.isFinite(v) ? (v * 100).toFixed(2) + "%" : "";
  }

  function exportImpactedGeoJSON() {
    var scenario = _scenarios[_activeScenarioIdx];
    var result = _results[scenario.id];
    if (!result || !result.impactedAreaGeometry) return;

    var geom = result.impactedAreaGeometry;
    var feature = geom.type === "Feature" ? geom : { type: "Feature", properties: {}, geometry: geom };
    feature.properties = {
      scenario: scenario.name,
      impactMethod: scenario.impactMethod,
      totalPop: result.demographics.totalPop,
      minorityShare: (result.demographics.minorityShare * 100).toFixed(1) + "%",
      lowIncomeShare: (result.demographics.lowIncomeShare * 100).toFixed(1) + "%",
      diFinding: result.findings.minority.finding,
      dbFinding: result.findings.lowIncome.finding,
      generatedAt: new Date().toISOString()
    };

    var fc = { type: "FeatureCollection", features: [feature] };
    downloadFile(JSON.stringify(fc, null, 2), "title-vi-impacted-area-" + dateStamp() + ".geojson", "application/geo+json");
  }

  function exportSessionJSON() {
    var state = collectState("full");
    downloadFile(JSON.stringify(state, null, 2), "title-vi-session-" + dateStamp() + ".json", "application/json");
  }

  function exportComparisonCSV() {
    var analyzedResults = [];
    for (var i = 0; i < _scenarios.length; i++) {
      var r = _results[_scenarios[i].id];
      if (r) analyzedResults.push(r);
    }
    if (analyzedResults.length === 0) return;

    var comparison = TV.compareScenarios(analyzedResults);
    var lines = [];
    var cmpDem = (analyzedResults[0] && analyzedResults[0].demographics) || {};
    lines.push("# " + apportionLine(cmpDem.apportionMethodUsed, _policy.apportionMethod));
    if (cmpDem.apportionNote) lines.push("# " + cmpDem.apportionNote);
    lines.push("# " + lowIncomeLine(analyzedResults[0].lowIncomeDefinition));
    lines.push("metric," + comparison.map(function (c) { return csvEscape(c.scenarioName); }).join(","));

    var metrics = [
      { label: "Major Change", key: "majorChangeTriggered", fmt: function (v) { return v ? "Yes" : "No"; } },
      { label: "Routes Affected", key: "routesAffected", fmt: String },
      { label: "Impacted Population", key: "totalPop", fmt: String },
      { label: "Minority Share", key: "minorityShare", fmt: function (v) { return (v * 100).toFixed(1) + "%"; } },
      { label: "Low-Income Share", key: "lowIncomeShare", fmt: function (v) { return (v * 100).toFixed(1) + "%"; } },
      { label: "DI Finding", key: "minorityFinding", fmt: String },
      { label: "DB Finding", key: "lowIncomeFinding", fmt: String },
      { label: "Minority Diff (ppt)", key: "minorityDiffPpt", fmt: function (v) { return v.toFixed(1); } },
      { label: "Low-Income Diff (ppt)", key: "lowIncomeDiffPpt", fmt: function (v) { return v.toFixed(1); } }
    ];

    for (var m = 0; m < metrics.length; m++) {
      var row = csvEscape(metrics[m].label);
      for (var c = 0; c < comparison.length; c++) {
        row += "," + csvEscape(metrics[m].fmt(comparison[c][metrics[m].key]));
      }
      lines.push(row);
    }

    downloadFile(lines.join("\n"), "title-vi-comparison-" + dateStamp() + ".csv", "text/csv");
  }

  // ---- Session import ----

  function importSessionJSON(file) {
    if (!file) return;
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var data = JSON.parse(e.target.result);
        applyState(data);
        if (isPopupVisible()) {
          writePolicyToDOM();
          populateScenarioDropdown();
          switchScenario(_activeScenarioIdx);
          displayBaseline();
          updateComparisonTable();
          displayServiceEquity();
          refreshSeDateLine();
          refreshSeStale();
        }
      } catch (err) {
        alert("Failed to import session: " + err.message);
      }
    };
    reader.readAsText(file);
  }

  // ---- Session persistence ----

  function collectState(mode) {
    // The popup body is lazy-loaded; before the first open (e.g. an autosave
    // right after a page reload) there is no DOM to read and _policy, already
    // restored by applyState, is the truth. Without this guard the read threw
    // and the module's whole saved state was silently dropped from the session.
    if (document.getElementById("tviRuleRouteMiles")) readPolicyFromDOM();

    // Deep-copy scenarios, stripping computed geometry in light mode
    var scenariosCopy = JSON.parse(JSON.stringify(_scenarios));
    if (mode === "light") {
      for (var si = 0; si < scenariosCopy.length; si++) {
        var alts = scenariosCopy[si].alterations || [];
        for (var ai = 0; ai < alts.length; ai++) {
          if (alts[ai].computed) {
            delete alts[ai].computed.serviceLossArea;
            delete alts[ai].computed.serviceGainArea;
          }
        }
      }
    }

    var state = {
      // v3: alteration before/after refs are { featureType, featureId, featureName }
      // and the baseline filter is { routeIds, lineIds, polygonIds } (stable IDs);
      // v1/v2 stored array indices (featureIndex / *Indices) — migrated on apply.
      // v4: policy.lowIncomeDefinition / policy.serviceEquity, seIncludeHidden and the last Service
      // Equity result (without the census geometries); v1-v3 load with the defaults.
      version: 4,
      baselineFeatureFilter: _baselineFeatureFilter ? JSON.parse(JSON.stringify(_baselineFeatureFilter)) : null,
      policy: JSON.parse(JSON.stringify(_policy)),
      scenarios: scenariosCopy,
      activeScenarioIdx: _activeScenarioIdx,
      baseline: _baseline ? JSON.parse(JSON.stringify(_baseline)) : null,
      stale: _stale,
      activeTab: _activeTab,
      seIncludeHidden: _seIncludeHidden,
      serviceEquity: null
    };
    if (_seResult) {
      // result.geos (TIGERweb features) and result.region are large map geometry; the per-geography rows
      // in result.result.geos are plain numbers and stay, so the CSV export still works after a restore.
      var seCopy = {};
      Object.keys(_seResult).forEach(function (k) { if (k !== "geos" && k !== "region") seCopy[k] = _seResult[k]; });
      state.serviceEquity = JSON.parse(JSON.stringify(seCopy));
    }

    // Store results (without geos in light mode)
    var results = {};
    Object.keys(_results).forEach(function (key) {
      var r = JSON.parse(JSON.stringify(_results[key]));
      if (mode === "light") {
        delete r.impactedAreaGeometry;
        if (r.demographics) delete r.demographics.geos;
      }
      results[key] = r;
    });
    state.results = results;
    return state;
  }

  // Legacy (v1/v2) refs remembered a feature by array index. Convert to the ID
  // form. Only correct while that index still points at the saved feature —
  // true inside the cache apply() hook (cache.applyState pushes the features in
  // saved order first); for a standalone session-file import it is a
  // best-effort against the live features, exactly what the old code resolved
  // against. An index that no longer resolves becomes a missing ref
  // (featureId null), never a different feature.
  function migrateRef(ref) {
    if (!ref || typeof ref.featureId === "number" || ref.featureId === null) {
      if (ref) delete ref.featureIndex;
      return ref;
    }
    var r = App._featureRefIn({ route: App.routes, line: App.lines }, ref.featureType, ref.featureIndex);
    return { featureType: ref.featureType, featureId: r ? r.id : null, featureName: ref.featureName || "" };
  }

  function migrateIndexFilter(f) {
    if (!f) return null;
    if (f.routeIds || f.lineIds || f.polygonIds) return f;
    function ids(type, list) {
      var out = [];
      (list || []).forEach(function (idx) {
        var r = App._featureRefIn({ route: App.routes, line: App.lines, polygon: App.polygons }, type, idx);
        if (r) out.push(r.id);
      });
      return out;
    }
    return { routeIds: ids("route", f.routeIndices), lineIds: ids("line", f.lineIndices),
             polygonIds: ids("polygon", f.polygonIndices) };
  }

  function applyState(data) {
    if (!data || (data.version !== 1 && data.version !== 2 && data.version !== 3 && data.version !== 4)) return;
    if (data.policy) _policy = data.policy;
    if (_policy.lowIncomeDefinition !== "poverty200") _policy.lowIncomeDefinition = "poverty100";
    _policy.serviceEquity = Object.assign(TV.defaultServiceEquity(), _policy.serviceEquity || {});
    _seIncludeHidden = data.version >= 4 ? !!data.seIncludeHidden : false;
    _seResult = data.version >= 4 && data.serviceEquity ? data.serviceEquity : null;
    // Sessions saved before the method choice were computed by land area.
    if (!data.policy || !data.policy.apportionMethod) _policy.apportionMethod = "area";
    if (data.scenarios) {
      _scenarios = data.scenarios;
      // v1 migration: convert affectedRoutes → alterations
      for (var i = 0; i < _scenarios.length; i++) {
        if (!_scenarios[i].alterations) _scenarios[i].alterations = [];
        if (_scenarios[i].impactMethod === "selected_routes") _scenarios[i].impactMethod = "full_route_buffer";
        // v1/v2 → v3: index refs → stable-ID refs (idempotent for v3 data)
        _scenarios[i].alterations.forEach(function (alt) {
          alt.before = migrateRef(alt.before);
          alt.after  = migrateRef(alt.after);
        });
      }
    }
    if (typeof data.activeScenarioIdx === "number") _activeScenarioIdx = data.activeScenarioIdx;
    if (data.baselineFeatureFilter !== undefined) _baselineFeatureFilter = migrateIndexFilter(data.baselineFeatureFilter);
    if (data.baseline) _baseline = data.baseline;
    if (data.results) _results = data.results;
    if (typeof data.stale === "boolean") _stale = data.stale;
    if (data.activeTab) _activeTab = data.activeTab;
  }

  function saveState() {
    if (App.cache && App.cache.save) App.cache.save();
  }

  // ---- Module lifecycle ----

  function init(core) {
    if (_initialized) return;
    _initialized = true;
    _core = core;   // captured for the stale-banner Re-run button

    // Tab switching
    var tabs = document.querySelectorAll(".tvi-tab");
    for (var i = 0; i < tabs.length; i++) {
      tabs[i].addEventListener("click", function () {
        readPolicyFromDOM();
        switchTab(this.getAttribute("data-tab"));
      });
    }

    // Add alteration button
    var addAltBtn = document.getElementById("tviAddAlteration");
    if (addAltBtn) addAltBtn.addEventListener("click", addAlteration);

    // MSC export button
    var mscExpBtn = document.getElementById("tviExportMSCBtn");
    if (mscExpBtn) mscExpBtn.addEventListener("click", exportMSCResultsCSV);

    var apSel = document.getElementById("tviApportionMethod");
    if (apSel) apSel.addEventListener("change", function () {
      readPolicyFromDOM();
      if (Object.keys(_results).length > 0) markStale();
    });

    var liSel = document.getElementById("tviLowIncomeDef");
    if (liSel) liSel.addEventListener("change", function () {
      readPolicyFromDOM();
      if (Object.keys(_results).length > 0) markStale();
      refreshSeStale();
    });

    // Geography level and year feed the Service Equity run too.
    ["tviGeoLevel", "tviYearSelect"].forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("change", onSeInputChanged);
    });

    // Service Equity tab
    ["tviSeBusMi", "tviSeRailMi", "tviSeFrequent", "tviSeHeadway", "tviSeFourFifths", "tviSeIncludeHidden"]
      .forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener("change", onSeInputChanged);
      });
    var seRunBtn = document.getElementById("tviSeRun");
    if (seRunBtn) seRunBtn.addEventListener("click", function () { runServiceEquityTest(core); });
    var seCsvBtn = document.getElementById("tviSeExportCSV");
    if (seCsvBtn) seCsvBtn.addEventListener("click", exportServiceEquityCSV);
    if (App.gtfsAnalysisDate && typeof App.gtfsAnalysisDate.onChange === "function") {
      App.gtfsAnalysisDate.onChange(function () { refreshSeDateLine(); refreshSeStale(); });
    }

    // Impact method radios (mark stale on change)
    var radios = document.querySelectorAll('input[name="tviImpactMethod"]');
    for (var r = 0; r < radios.length; r++) {
      radios[r].addEventListener("change", function () { markStale(); });
    }
    wireFeatureSelectLinks("tviBaselineSelectAll", "tviBaselineSelectNone", "tviBaselineFeatureList");

    // Baseline button
    var baselineBtn = document.getElementById("tviComputeBaseline");
    if (baselineBtn) baselineBtn.addEventListener("click", function () { runBaseline(core); });

    // Shared census-cache status line + Re-fetch (policy geo/year)
    if (baselineBtn && typeof App.buildCensusCacheStatus === "function") {
      var ccStatus = App.buildCensusCacheStatus({
        geoSel: document.getElementById("tviGeoLevel"),
        yearSel: document.getElementById("tviYearSelect"),
        onRefetch: function () { baselineBtn.click(); }
      });
      baselineBtn.parentNode.insertBefore(ccStatus, baselineBtn);
    }

    // Analysis button
    var analysisBtn = document.getElementById("tviRunAnalysis");
    if (analysisBtn) analysisBtn.addEventListener("click", function () { runAnalysis(core); });

    // Threshold change -> instant re-evaluation
    var thresholdInputs = ["tviDiThreshold", "tviDbThreshold",
      "tviThreshRouteMiles", "tviThreshRevHours", "tviThreshSpan", "tviThreshFare"];
    var ruleCheckboxes = ["tviRuleRouteMiles", "tviRuleRevHours", "tviRuleSpan", "tviRuleElimination", "tviRuleFare"];
    thresholdInputs.concat(ruleCheckboxes).forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener("change", runInstantReevaluation);
    });

    // Scenario management
    var scenarioSelect = document.getElementById("tviScenarioSelect");
    if (scenarioSelect) scenarioSelect.addEventListener("change", function () {
      switchScenario(parseInt(this.value, 10));
    });

    var dupBtn = document.getElementById("tviDuplicateScenario");
    if (dupBtn) dupBtn.addEventListener("click", duplicateScenario);

    var renBtn = document.getElementById("tviRenameScenario");
    if (renBtn) renBtn.addEventListener("click", renameScenario);

    var delBtn = document.getElementById("tviDeleteScenario");
    if (delBtn) delBtn.addEventListener("click", deleteScenario);

    // Export buttons
    var csvExpBtn = document.getElementById("tviExportCSV");
    if (csvExpBtn) csvExpBtn.addEventListener("click", exportFindingsCSV);

    var geoExpBtn = document.getElementById("tviExportGeoJSON");
    if (geoExpBtn) geoExpBtn.addEventListener("click", exportImpactedGeoJSON);

    var compExpBtn = document.getElementById("tviExportCompCSV");
    if (compExpBtn) compExpBtn.addEventListener("click", exportComparisonCSV);

    var sesExpBtn = document.getElementById("tviExportSessionJSON");
    if (sesExpBtn) sesExpBtn.addEventListener("click", exportSessionJSON);

    // Session import
    var importFile = document.getElementById("tviImportSessionFile");
    if (importFile) importFile.addEventListener("change", function () { importSessionJSON(this.files[0]); });
  }

  function onOpen(core) {
    writePolicyToDOM();
    document.querySelectorAll(".cc-status").forEach(function (s) { if (s.refresh) s.refresh(); });
    switchTab(_activeTab);
    populateScenarioDropdown();

    // Populate feature checklists
    populateFeatureList("tviBaselineFeatureList", _baselineFeatureFilter);

    // Restore scenario display
    var scenario = _scenarios[_activeScenarioIdx];
    renderAlterationCards();

    // Set impact method radio
    if (scenario) {
      var radios = document.querySelectorAll('input[name="tviImpactMethod"]');
      for (var i = 0; i < radios.length; i++) {
        radios[i].checked = radios[i].value === (scenario.impactMethod || "service_loss_area");
      }
    }

    // Restore results display
    if (scenario && _results[scenario.id]) {
      displayResults(_results[scenario.id]);
    }

    // Restore baseline display
    displayBaseline();

    // Update comparison table
    updateComparisonTable();

    displayServiceEquity();
    refreshSeDateLine();
    refreshSeStale();

    // Show stale warning if needed
    if (_stale) markStale();
  }

  function onClose() {
    readPolicyFromDOM();
  }

  async function update(core) {
    // Features changed — mark stale
    if (Object.keys(_results).length > 0) {
      markStale();
    }
    // notifyProject also fires on hide/show; the signature ignores the hidden flag, so only real edits stale it.
    refreshSeStale();

    if (!isPopupVisible()) return;

    // Refresh feature checklists and alteration cards (feature list may have changed)
    populateFeatureList("tviBaselineFeatureList", _baselineFeatureFilter);
    renderAlterationCards();
  }

  // ---- Register with App.cache ----

  if (App.cache && App.cache.registerModule) {
    App.cache.registerModule("title-vi", {
      collect: function (mode) { return collectState(mode); },
      apply: function (data) { applyState(data); }
    });
  }

  // ---- Hand-off from GTFS Service Analysis (Build vs No-Build) ----

  // The major-change rules as the user set them (a copy), for pre-checking changed routes.
  App.titleViMajorChangePolicy = function () {
    return JSON.parse(JSON.stringify((_policy && _policy.majorChange) || {}));
  };

  // spec = { name, alterations: [{ name, changeType, after (feature ref or null), revenueHours: {before, after},
  //          spanHours: {before, after} }] }. Adds a scenario, makes it active and returns its name. Route geometry
  // (before / after Lines) is left for the user to pick: GTFS routes are not drawn features.
  App.titleViAddScenario = function (spec) {
    spec = spec || {};
    var sc = TV.createScenario(spec.name || "Service change");
    (spec.alterations || []).forEach(function (a) {
      var alt = TV.createAlteration(a.name || "");
      alt.changeType = a.changeType === "elimination" || a.changeType === "new_route" ? a.changeType : "adjustment";
      alt.after = a.after || null;
      ["revenueHours", "spanHours"].forEach(function (k) {
        var v = a[k] || {};
        alt.manual[k] = { before: Number.isFinite(v.before) ? v.before : null, after: Number.isFinite(v.after) ? v.after : null };
      });
      sc.alterations.push(alt);
    });
    _scenarios.push(sc);
    _activeScenarioIdx = _scenarios.length - 1;
    if (_initialized) { populateScenarioDropdown(); switchScenario(_activeScenarioIdx); }
    saveState();
    return sc.name;
  };

  // ---- Feature usage (Split / Merge dialogs) ----
  // A before/after reference points at ONE feature: after a split it covers
  // only part of the route; after a merge it resolves to the survivor or goes
  // missing. Reads closure state only (safe before the popup is ever opened).
  if (typeof App.registerFeatureUsage === "function") {
    App.registerFeatureUsage(function (type, id) {
      var out = [];
      (_scenarios || []).forEach(function (sc) {
        ((sc && sc.alterations) || []).forEach(function (alt) {
          ["before", "after"].forEach(function (w) {
            var r = alt && alt[w];
            if (r && r.featureType === type && r.featureId === id) {
              out.push("Title VI · " + (sc.name || "Scenario") + " · '" + w + "' of " + (alt.name || "an adjustment"));
            }
          });
        });
      });
      return out;
    }, { module: "Title VI", severity: "warn" });
  }

  // ---- Module registration ----

  App.registerModule({
    id: "title-vi",
    menuGroup: "service",          // Analysis menu heading (app.js ANALYSIS_GROUPS)
    name: "Title VI Service Equity",
    enabled: true,
    popupWidth: 1000,
    popupHTML: "projects/title-vi-popup.html",
    init: function (core) { init(core); },
    onOpen: function (core) { onOpen(core); },
    onClose: function () { onClose(); },
    update: async function (core) { await update(core); },
    clear: clearAll
  });

})();
