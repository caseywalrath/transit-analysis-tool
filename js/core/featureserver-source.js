/* Local FeatureServer street source — App.featureServerSource.
 * Remembers whether an ArcGIS FeatureServer line layer (for example the local
 * GeoPackage server in tools/featureserver) should answer street requests,
 * downloads every page of that layer for a list of boxes, and wires the
 * "Local FeatureServer" dialog. Knows nothing about graphs or the road network:
 * the caller turns the returned GeoJSON into streets.
 * The setting is per browser (localStorage), never in the session file: a
 * session is shared with other people and this is a personal choice of source.
 * Pure helpers (address, metadata, URLs, page checks, field mapping) live in
 * window.FeatureServerRoads.
 */
(function () {
  "use strict";

  var App = window.App = window.App || {};

  var STORAGE_KEY = "mat-featureserver-source";
  var DEFAULT_URL = "http://127.0.0.1:8085/arcgis/rest/services/pedestrian_network/FeatureServer/0";
  // Read at call time through App.featureServerSource so a test can shorten them.
  var TIMEOUT_MS = 60000;
  var MAX_PAGES = 500;
  // Prefetch grid square size in degrees (about 4 km); also part of the engine's store key.
  // Small squares (about 0.85 x 1.1 km in Colorado) keep a load close to the
  // walk box it needs; with large ones a dense city loads several times that.
  // Many small requests are cheap here: the server is normally on this computer.
  var SQUARE_DEG = 0.01;
  var PREFETCH_LIMITS = { perMinute: 120, maxSquaresPerPoint: 80 };

  var FAILED = "Local FeatureServer download failed: ";
  var STOPPED = "Local FeatureServer download stopped: ";

  // In-memory values: still work for the session when storage throws.
  var _active = false;
  var _url = DEFAULT_URL;
  var _preset = window.FeatureServerRoads.DEFAULT_PRESET;
  var _prefetch = false;
  // Metadata check for the square downloads, reused until the layer address or preset changes.
  var _squareMeta = null;
  var _registered = false;
  // True while this source switches itself off because CDOT took over, so the
  // event that switch dispatches is not handled as another CDOT change.
  var _yielding = false;

  function setStatus(text) {
    if (typeof App.setStatus === "function") App.setStatus(text);
  }

  function tilesHaveSource() {
    return !!(App.walkTilesSource && typeof App.walkTilesSource.hasSource === "function" &&
      App.walkTilesSource.hasSource());
  }

  function cdotActive() {
    return !!(App.cdotSource && typeof App.cdotSource.isActive === "function" && App.cdotSource.isActive());
  }

  function persist() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ active: _active, url: _url, preset: _preset, prefetch: _prefetch }));
    } catch (e) { /* private mode: the choice lasts for this session only */ }
  }

  function isActive() { return _active; }
  function url() { return _url; }
  function preset() { return _preset; }
  function key() { return _url + "|" + _preset; }
  function prefetchEnabled() { return _prefetch; }

  // street-prefetch.js loads after this file, so the adapter is handed over on
  // first use instead of at load time.
  function ensureRegistered() {
    if (_registered || !App.streetPrefetch) return;
    _registered = true;
    App.streetPrefetch.register("featureserver", {
      isActive: isActive,
      prefetchEnabled: prefetchEnabled,
      storeKey: function () { return key(); },
      sizeDeg: SQUARE_DEG,
      limits: PREFETCH_LIMITS,
      fetchSquare: fetchSquare
    });
    App.streetPrefetch.onSourceChanged();
  }

  // Every setting change ends here.
  function afterChange() {
    renderInfo();
    if (typeof App.updateAddDataClearIcons === "function") App.updateAddDataClearIcons();
    if (App.walkTilesSource && typeof App.walkTilesSource.renderInfo === "function") {
      App.walkTilesSource.renderInfo();
    }
    if (App.cdotSource && typeof App.cdotSource.renderInfo === "function") {
      App.cdotSource.renderInfo();
    }
    // Open analysis panels relabel their "load streets" button from these. Not
    // App.notifyProject(): that marks results stale, and the loaded streets
    // have not changed. The tiles event is kept because existing panels
    // listen to it.
    try { document.dispatchEvent(new CustomEvent("street-source-changed")); } catch (e) { /* no DOM events */ }
    try { document.dispatchEvent(new CustomEvent("walk-tiles-source-changed")); } catch (e2) { /* no DOM events */ }
  }

  function setActive(on) {
    ensureRegistered();
    var next = !!on;
    // The two ArcGIS sources must not both answer; switch CDOT off first so its
    // event fires while this source is still inactive.
    if (next && cdotActive()) App.cdotSource.setActive(false);
    var changed = next !== _active;
    _active = next;
    if (changed) {
      persist();
      if (next) {
        setStatus("Local FeatureServer will supply streets for new downloads. Loaded streets stay until replaced." +
          (tilesHaveSource() ? " FLM tile source paused." : ""));
      } else if (App.walkTilesSource && typeof App.walkTilesSource.isActive === "function" &&
          App.walkTilesSource.isActive()) {
        setStatus("FLM tiles will supply streets for new downloads.");
      } else {
        setStatus("OpenStreetMap will supply streets for new downloads.");
      }
    }
    afterChange();
  }

  function setPrefetch(on) {
    ensureRegistered();
    _prefetch = on === true;
    persist();
    if (!_prefetch && App.streetPrefetch) App.streetPrefetch.clear("featureserver");
    afterChange();
  }

  function setUrl(text) {
    var parsed = window.FeatureServerRoads.parseLayerUrl(typeof text === "string" ? text.trim() : text);
    if (!parsed.ok) return { ok: false, error: parsed.error };
    _url = parsed.base;
    persist();
    afterChange();
    return { ok: true };
  }

  function restore() {
    var active = false;
    var u = DEFAULT_URL;
    var p = window.FeatureServerRoads.DEFAULT_PRESET;
    var pre = false;
    try {
      var raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        var obj = JSON.parse(raw);
        if (obj && typeof obj === "object") {
          active = obj.active === true;
          pre = obj.prefetch === true;
          var parsed = window.FeatureServerRoads.parseLayerUrl(obj.url);
          if (parsed.ok) u = parsed.base;
          if (typeof obj.preset === "string" &&
              Object.prototype.hasOwnProperty.call(window.FeatureServerRoads.PRESETS, obj.preset)) {
            p = obj.preset;
          }
        }
      }
    } catch (e) { /* storage unavailable or malformed: defaults */ }
    _active = active;
    _url = u;
    _preset = p;
    _prefetch = pre;
    ensureRegistered();
    afterChange();
  }

  // ---- Fetch ----

  function messageOf(e) {
    return (e && e.message) || String(e) || "unknown error";
  }

  function validBox(b) {
    if (!Array.isArray(b) || b.length !== 4) return false;
    for (var i = 0; i < 4; i++) {
      if (typeof b[i] !== "number" || !isFinite(b[i])) return false;
    }
    return true;
  }

  function hostOf(address) {
    try { return new URL(address).host; } catch (e) { return address; }
  }

  // One request. Resolves { json } or { error }; never rejects. `what` names the
  // request in messages: "metadata" or "page <n>".
  // An optional caller `signal` aborts the request; that is reported as
  // { error: "aborted", aborted: true }.
  async function requestJson(requestUrl, what, signal) {
    var controller = new AbortController();
    var timedOut = false;
    var onAbort = null;
    if (signal) {
      if (signal.aborted) return { error: "aborted", aborted: true };
      onAbort = function () { controller.abort(); };
      signal.addEventListener("abort", onAbort);
    }
    var seconds = Math.round(App.featureServerSource._timeoutMs / 1000);
    var timeoutError = FAILED + what + " timed out after " + seconds + " s";
    var timer = setTimeout(function () {
      timedOut = true;
      controller.abort();
    }, App.featureServerSource._timeoutMs);
    try {
      var resp;
      try {
        resp = await fetch(requestUrl, { signal: controller.signal });
      } catch (e) {
        if (timedOut) return { error: timeoutError };
        if (signal && signal.aborted) return { error: "aborted", aborted: true };
        return { error: FAILED + "could not reach " + hostOf(requestUrl) +
          " — is the local server running? (" + messageOf(e) + ")" };
      }
      if (!resp.ok) return { error: FAILED + what + " returned HTTP " + resp.status };
      var json;
      try {
        json = await resp.json();
      } catch (e2) {
        if (timedOut) return { error: timeoutError };
        if (signal && signal.aborted) return { error: "aborted", aborted: true };
        return { error: FAILED + what + ": response is not JSON" };
      }
      // ArcGIS reports many query errors as HTTP 200 with an error body.
      if (json && json.error && typeof json.error === "object") {
        var err = json.error;
        return { error: FAILED + what + ": server error " + (err.code != null ? err.code + " " : "") +
          (err.message || "") +
          (Array.isArray(err.details) && err.details.length ? " (" + err.details.join("; ") + ")" : "") };
      }
      return { json: json };
    } finally {
      clearTimeout(timer);
      if (signal && onAbort) signal.removeEventListener("abort", onAbort);
    }
  }

  // One grid square for the background prefetch engine. Never rejects and never
  // stores anything itself.
  async function fetchSquare(rect, signal, opts) {
    var FSR = window.FeatureServerRoads;
    var requests = 0;
    var pages = 0;
    function fail(error, extra) {
      var out = { ok: false, error: error, requests: requests, pages: pages };
      if (extra) out.tooBig = true;
      return out;
    }
    try {
      var cap = opts && typeof opts.pageCap === "number" ? opts.pageCap : 25;
      var k = key();
      var base = url();
      if (!_squareMeta || _squareMeta.key !== k) {
        requests++;
        var m = await requestJson(base + "?f=json", "metadata", signal);
        if (m.aborted) return fail("aborted");
        if (m.error) return fail(m.error);
        var chk = FSR.checkMetadata(m.json, preset());
        if (!chk.ok) return fail(FAILED + chk.error);
        _squareMeta = { key: k, meta: chk };
      }
      var meta = _squareMeta.meta;
      var oidField = meta.objectIdField;
      var seen = Object.create(null);
      var features = [];
      var offset = 0;
      var n = 1;
      for (;;) {
        if (n > cap) return fail("too big", true);
        requests++;
        pages++;
        var where = "page " + n;
        var r = await requestJson(
          FSR.pageUrl(base, rect, offset, oidField, meta.outFields, meta.maxRecordCount),
          where, signal);
        if (r.aborted) return fail("aborted");
        if (r.error) return fail(r.error);
        var page = r.json;
        var check = FSR.validatePage(page, oidField);
        if (!check.ok) return fail(FAILED + where + ": " + check.error);
        for (var i = 0; i < page.features.length; i++) {
          var f = page.features[i];
          var id = String(f.properties[oidField]);
          if (seen[id] === true) return fail(FAILED + where + ": object id " + id + " was sent twice");
          seen[id] = true;
          features.push(f);
        }
        if (!FSR.hasMore(page)) break;
        if (page.features.length === 0) {
          return fail(FAILED + where + ": server reported more features but sent none");
        }
        offset += page.features.length;
        n++;
      }
      return { ok: true, payload: { features: features, objectIdField: oidField }, requests: requests, pages: pages };
    } catch (e) {
      return fail(FAILED + messageOf(e));
    }
  }

  function fetchExtent(boxes, progress) {
    ensureRegistered();
    return fetchExtentInner(boxes, progress).catch(function (e) {
      return { ok: false, error: FAILED + messageOf(e) };
    });
  }

  async function fetchExtentInner(boxes, progress) {
    var FSR = window.FeatureServerRoads;
    var list = Array.isArray(boxes) && boxes.length && !validBox(boxes) ? boxes : [boxes];
    var valid = [];
    for (var b = 0; b < list.length; b++) {
      if (validBox(list[b])) valid.push(list[b]);
    }
    if (!valid.length) return { ok: false, error: FAILED + "no area to download" };

    if (_prefetch && App.streetPrefetch && window.PrefetchGrid) {
      return fetchExtentSquares(valid, progress);
    }

    var base = url();
    var presetName = preset();
    var requests = 0;
    var pages = 0;
    var t0 = Date.now();

    function say(text) {
      if (typeof progress !== "function") return;
      try { progress(text); } catch (e) { /* progress is cosmetic */ }
    }

    requests++;
    var m = await requestJson(base + "?f=json", "metadata");
    if (m.error) return { ok: false, error: m.error };
    var meta = FSR.checkMetadata(m.json, presetName);
    if (!meta.ok) return { ok: false, error: FAILED + meta.error };

    var oidField = meta.objectIdField;
    // Boxes overlap, so one feature may legitimately arrive from two boxes.
    var seenAll = Object.create(null);
    var all = [];

    for (var k = 0; k < valid.length; k++) {
      // Within one box a repeated id means the server's paging is unstable.
      var seenBox = Object.create(null);
      var offset = 0;
      var n = 1;
      for (;;) {
        say("Downloading Local FeatureServer streets… page " + n +
          (valid.length > 1 ? " (area " + (k + 1) + " of " + valid.length + ")" : ""));
        requests++;
        pages++;
        var where = "box " + (k + 1) + " page " + n;
        var r = await requestJson(
          FSR.pageUrl(base, valid[k], offset, oidField, meta.outFields, meta.maxRecordCount),
          "page " + n);
        if (r.error) return { ok: false, error: r.error };
        var page = r.json;
        var check = FSR.validatePage(page, oidField);
        if (!check.ok) return { ok: false, error: FAILED + where + ": " + check.error };
        for (var i = 0; i < page.features.length; i++) {
          var f = page.features[i];
          var id = String(f.properties[oidField]);
          if (seenBox[id] === true) {
            return { ok: false, error: FAILED + where + ": object id " + id + " was sent twice" };
          }
          seenBox[id] = true;
          if (seenAll[id] !== true) {
            seenAll[id] = true;
            all.push(f);
          }
        }
        if (!FSR.hasMore(page)) break;
        if (page.features.length === 0) {
          return { ok: false, error: FAILED + where + ": server reported more features but sent none" };
        }
        if (n >= App.featureServerSource._maxPages) {
          return { ok: false, error: STOPPED + "box " + (k + 1) + " exceeded " +
            App.featureServerSource._maxPages + " pages; the area is too large." };
        }
        offset += page.features.length;
        n++;
      }
    }

    var conv = FSR.toRoadGeoJSON(all, presetName, oidField);
    if (conv.report.skipped > 0) {
      return { ok: false, error: FAILED + conv.report.skipped +
        " features had no usable geometry or object id" };
    }
    conv.report.missingOptional = meta.missingOptional;
    return {
      ok: true,
      geojson: conv.geojson,
      report: conv.report,
      requests: requests,
      pages: pages,
      features: conv.report.features,
      ms: Date.now() - t0
    };
  }

  // Square mode: every grid square is taken from the prefetch store or
  // downloaded and stored there, so later runs reuse it.
  async function fetchExtentSquares(valid, progress) {
    var FSR = window.FeatureServerRoads;
    var t0 = Date.now();
    var requests = 0;
    var pages = 0;
    var plan = App.streetPrefetch.squaresFor("featureserver", valid);
    var fresh = [];
    for (var s = 0; s < plan.missing.length; s++) {
      var sq = plan.missing[s];
      if (typeof progress === "function") {
        try {
          progress("Downloading Local FeatureServer streets… square " + (s + 1) + " of " + plan.missing.length);
        } catch (e) { /* progress is cosmetic */ }
      }
      var r = await fetchSquare(sq.rect, null, { pageCap: App.featureServerSource._maxPages });
      requests += r.requests || 0;
      pages += r.pages || 0;
      if (!r.ok) {
        if (r.tooBig) {
          return { ok: false, error: STOPPED + "square " + sq.key + " exceeded " +
            App.featureServerSource._maxPages + " pages; the area is too large." };
        }
        return { ok: false, error: r.error };
      }
      App.streetPrefetch.store("featureserver", sq, r.payload);
      fresh.push(r.payload);
    }

    var payloads = [];
    for (var a = 0; a < plan.ready.length; a++) payloads.push(plan.ready[a].payload);
    payloads = payloads.concat(fresh);
    var oidField = payloads.length ? payloads[0].objectIdField : "";
    var seen = Object.create(null);
    var all = [];
    for (var p = 0; p < payloads.length; p++) {
      if (payloads[p].objectIdField !== oidField) {
        return { ok: false, error: FAILED + "stored squares disagree on the object id field" };
      }
      var fs = payloads[p].features;
      for (var i = 0; i < fs.length; i++) {
        var id = String(fs[i].properties[oidField]);
        if (seen[id] === true) continue;
        seen[id] = true;
        all.push(fs[i]);
      }
    }

    var conv = FSR.toRoadGeoJSON(all, preset(), oidField);
    if (conv.report.skipped > 0) {
      return { ok: false, error: FAILED + conv.report.skipped +
        " features had no usable geometry or object id" };
    }
    conv.report.missingOptional = _squareMeta && _squareMeta.key === key() ? _squareMeta.meta.missingOptional : [];
    // One rectangle per requested box (its whole block of squares, all loaded
    // now), not one per square: the coverage check needs each box inside a
    // single loaded rectangle, and a walkshed box usually spans several squares.
    var rects = [];
    for (var q = 0; q < valid.length; q++) {
      var cover = window.PrefetchGrid.coverRect(valid[q], SQUARE_DEG);
      if (cover) rects.push(cover);
    }
    return {
      ok: true,
      geojson: conv.geojson,
      report: conv.report,
      requests: requests,
      pages: pages,
      features: conv.report.features,
      ms: Date.now() - t0,
      squaresReady: plan.ready.length,
      squaresTotal: plan.ready.length + plan.missing.length,
      boxes: rects
    };
  }

  // ---- Dialog ----

  function addLine(parent, text) {
    var div = document.createElement("div");
    div.textContent = text;
    parent.appendChild(div);
    return div;
  }

  function renderPrefetchInfo() {
    var el = document.getElementById("fsPrefetchInfo");
    if (el) el.textContent = App.streetPrefetch ? App.streetPrefetch.statusLine("featureserver") : "";
  }

  function renderInfo() {
    if (typeof document === "undefined" || !document.getElementById) return;
    var input = document.getElementById("fsUrl");
    // Keep what the user is typing while the dialog is focused.
    if (input && document.activeElement !== input) input.value = _url;
    var useBtn = document.getElementById("fsUse");
    if (useBtn) {
      useBtn.textContent = _active
        ? (tilesHaveSource()
          ? "Using Local FeatureServer — switch back to FLM tiles"
          : "Using Local FeatureServer — switch back to OpenStreetMap")
        : "Use Local FeatureServer for street downloads";
    }
    var pf = document.getElementById("fsPrefetch");
    if (pf) pf.checked = _prefetch;
    renderPrefetchInfo();
    var info = document.getElementById("fsInfo");
    if (!info) return;
    while (info.firstChild) info.removeChild(info.firstChild);
    if (_active) {
      addLine(info, "Layer: " + _url);
      addLine(info, "Fields: preset " + _preset);
      addLine(info, "Per browser setting; not saved in the session file.");
      addLine(info, "Data © OpenStreetMap contributors.");
      if (tilesHaveSource()) addLine(info, "FLM tile source paused.");
    } else {
      addLine(info, "OpenStreetMap supplies streets unless another source is set.");
    }
  }

  function wireDialog() {
    var popup = document.getElementById("featureserver-popup");
    if (!popup) return;

    var closeBtn = document.getElementById("featureserver-popup-close");
    if (closeBtn) closeBtn.addEventListener("click", function () { popup.style.display = "none"; });

    var input = document.getElementById("fsUrl");
    var msg = document.getElementById("fsUrlMsg");
    if (input) input.value = _url;

    function save() {
      var res = setUrl(input ? input.value : "");
      if (msg) {
        if (res.ok) {
          msg.style.display = "none";
        } else {
          msg.textContent = res.error;
          msg.style.display = "";
        }
      }
      if (res.ok && input) input.value = _url;
    }

    var saveBtn = document.getElementById("fsUrlSave");
    if (saveBtn) saveBtn.addEventListener("click", save);
    if (input) {
      input.addEventListener("keydown", function (ev) {
        if (ev.key === "Enter") { ev.preventDefault(); save(); }
      });
    }

    var useBtn = document.getElementById("fsUse");
    if (useBtn) useBtn.addEventListener("click", function () { setActive(!isActive()); });

    var pf = document.getElementById("fsPrefetch");
    if (pf) pf.addEventListener("change", function () { setPrefetch(pf.checked); });

    // Only the status line changes while squares arrive, so only it is redrawn.
    document.addEventListener("street-prefetch-changed", function () {
      if (popup.style.display !== "none") renderPrefetchInfo();
    });
  }

  // CDOT switched on while this source was active: yield to it.
  document.addEventListener("street-source-changed", function () {
    if (_yielding || !_active || !cdotActive()) return;
    _yielding = true;
    try {
      _active = false;
      persist();
      setStatus("Local FeatureServer switched off: CDOT now supplies streets.");
      afterChange();
    } finally {
      _yielding = false;
    }
  });

  App.featureServerSource = {
    isActive: isActive,
    setActive: setActive,
    url: url,
    setUrl: setUrl,
    prefetchEnabled: prefetchEnabled,
    setPrefetch: setPrefetch,
    fetchSquare: fetchSquare,
    preset: preset,
    key: key,
    fetchExtent: fetchExtent,
    restore: restore,
    renderInfo: renderInfo,
    _timeoutMs: TIMEOUT_MS,
    _maxPages: MAX_PAGES,
    SQUARE_DEG: SQUARE_DEG,
    PREFETCH_LIMITS: PREFETCH_LIMITS
  };

  wireDialog();
})();
