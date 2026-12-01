/* Background street prefetch — App.streetPrefetch.
 * While a FeatureServer-style street source is on and its prefetch switch is
 * ticked, downloads the grid squares around placed points one request at a
 * time, so a later Calculate finds most streets already in the browser.
 * Sources plug in with register(id, adapter); this file knows nothing about
 * any service. It never touches the live road network (a prefetch must never
 * replace loaded streets or mark results stale) and never shows messages: its
 * state is read by the sources' dialogs through statusLine()/stats().
 * Squares live in memory only. Detail: docs/archive/street-prefetch-plan.md and
 * docs/reference/road-network.md.
 *
 * adapter = {
 *   isActive() -> bool            source is the street source now
 *   prefetchEnabled() -> bool     the user's test switch
 *   storeKey() -> string          configuration the squares depend on (address, layers)
 *   sizeDeg                       square size in degrees
 *   limits                        optional per-source overrides of perMinute and
 *                                 maxSquaresPerPoint (small squares need more of both)
 *   fetchSquare(rect, signal, opts) -> Promise<{ok:true, payload, requests}
 *                                  | {ok:false, error, tooBig?, requests}>, never rejects;
 *                                  opts.pageCap: stop and report tooBig past this many pages
 * }
 */
(function () {
  "use strict";

  var App = window.App = window.App || {};

  var LIMITS = {
    concurrency: 1,          // one request stream per source; kept as a setting for the record
    perMinute: 15,           // square downloads started per rolling minute, per source
    maxSquaresPerPoint: 16,
    maxSquares: 4000,        // all sources together; least recently used dropped first
    // Memory guard. Square counts alone are no measure: a dense city square
    // holds thousands of segments, a rural one a handful.
    maxStoredFeatures: 400000,
    debounceMs: 2000,
    pauseAfterErrorMs: 300000,
    pageCapPerSquare: 25,
    timeoutMs: 30000
  };

  var _sources = Object.create(null);
  // storeKey -> { id, payload }. Map keeps insertion order, so re-inserting on
  // every read makes the first entry the least recently used.
  var _store = new Map();
  var _debounce = null;

  function now() { return Date.now(); }

  function limits() { return App.streetPrefetch._limits; }

  function emit() {
    try { document.dispatchEvent(new CustomEvent("street-prefetch-changed")); } catch (e) { /* no DOM events */ }
  }

  function src(id) { return _sources[id] || null; }

  function fullKey(s, sq) {
    return s.id + "|" + s.adapter.storeKey() + "|" + s.adapter.sizeDeg + "|" + sq.key;
  }

  function getPayload(s, sq) {
    var k = fullKey(s, sq);
    if (!_store.has(k)) return null;
    var entry = _store.get(k);
    _store.delete(k);
    _store.set(k, entry);
    return entry.payload;
  }

  function hasPayload(s, sq) { return _store.has(fullKey(s, sq)); }

  var _storedFeatures = 0;

  function featureCount(payload) {
    if (!payload) return 0;
    if (Array.isArray(payload.features)) return payload.features.length;
    var n = 0;
    if (payload.layers && typeof payload.layers === "object") {
      for (var id in payload.layers) {
        if (Array.isArray(payload.layers[id])) n += payload.layers[id].length;
      }
    }
    return n;
  }

  function dropKey(k) {
    var entry = _store.get(k);
    if (!entry) return;
    _storedFeatures -= entry.n;
    _store.delete(k);
  }

  function putPayload(s, sq, payload) {
    var k = fullKey(s, sq);
    dropKey(k);
    var n = featureCount(payload);
    _store.set(k, { id: s.id, payload: payload, n: n });
    _storedFeatures += n;
    var cap = limits().maxSquares, capF = limits().maxStoredFeatures;
    // Never drops the square just stored: a Calculate needs it this moment.
    while (_store.size > 1 && (_store.size > cap || _storedFeatures > capF)) {
      dropKey(_store.keys().next().value);
    }
  }

  // A per-source override wins over the shared setting.
  function lim(s, name) {
    var o = s.adapter.limits;
    if (o && typeof o[name] === "number" && o[name] > 0) return o[name];
    return limits()[name];
  }

  function readyCount(s) {
    var prefix = s.id + "|" + s.adapter.storeKey() + "|" + s.adapter.sizeDeg + "|";
    var n = 0;
    _store.forEach(function (v, k) { if (k.indexOf(prefix) === 0) n++; });
    return n;
  }

  function wanted(s) {
    try { return !!(s.adapter.isActive() && s.adapter.prefetchEnabled()); } catch (e) { return false; }
  }

  // Drops the queue and abandons the download in flight. Anything that
  // resolves later is discarded because it carries an older generation.
  function reset(s) {
    s.gen++;
    s.queue = [];
    if (s.ctrl) { try { s.ctrl.abort(); } catch (e) { /* already done */ } }
    s.ctrl = null;
    s.inFlight = null;
  }

  function register(id, adapter) {
    _sources[id] = {
      id: id, adapter: adapter, queue: [], inFlight: null, ctrl: null, gen: 0,
      starts: [], bad: Object.create(null), lastKey: "", wasWanted: false,
      bgRequests: 0, bgErrors: 0, pausedUntil: 0, lastError: "", hits: 0, misses: 0, timer: null
    };
  }

  function visible() {
    return typeof document === "undefined" || document.visibilityState !== "hidden";
  }

  function reachKm(point) {
    if (typeof App.walkshedReachKm === "function") {
      try {
        var r = App.walkshedReachKm(point);
        if (typeof r === "number" && isFinite(r) && r > 0) return r;
      } catch (e) { /* fall through to the default */ }
    }
    // 15 minutes at 3 mph plus the snap allowance: the walkshed default.
    return 3 * 1.609344 * 0.25 + (App.ROAD_SNAP_MAX_KM || 0.5);
  }

  function pointCoords(p) {
    var c = p && p.geometry && p.geometry.type === "Point" && p.geometry.coordinates;
    if (!c || typeof c[0] !== "number" || typeof c[1] !== "number" || !isFinite(c[0]) || !isFinite(c[1])) return null;
    return c;
  }

  // Rebuilds one source's queue from the current points: nearest squares
  // first, point by point, at most maxSquaresPerPoint new squares per point.
  function plan(s) {
    if (!wanted(s) || typeof PrefetchGrid === "undefined") { if (s.queue.length) { s.queue = []; emit(); } return; }
    var size = s.adapter.sizeDeg;
    var pts = App.points || [];
    var queue = [];
    var seen = Object.create(null);
    for (var i = 0; i < pts.length; i++) {
      var c = pointCoords(pts[i]);
      if (!c) continue;
      var box = PrefetchGrid.reachBox(c[0], c[1], reachKm(pts[i]));
      if (!box) continue;
      var squares = PrefetchGrid.orderByDistance(PrefetchGrid.squaresForBox(box, size), c[0], c[1], size);
      var ready = Object.create(null);
      for (var j = 0; j < squares.length; j++) {
        if (seen[squares[j].key] || hasPayload(s, squares[j])) ready[squares[j].key] = true;
      }
      var pick = PrefetchGrid.squaresToFetch(squares, ready, s.bad, lim(s, "maxSquaresPerPoint"));
      for (var k = 0; k < pick.length; k++) {
        seen[pick[k].key] = true;
        queue.push(pick[k]);
      }
    }
    s.queue = queue;
    emit();
    pump(s);
  }

  function schedule(s, ms) {
    if (s.timer) return;
    s.timer = setTimeout(function () { s.timer = null; pump(s); }, Math.max(ms, 50));
  }

  function pump(s) {
    if (s.inFlight || !s.queue.length || !wanted(s) || !visible()) return;
    var t = now();
    if (s.pausedUntil > t) { schedule(s, s.pausedUntil - t); return; }
    s.starts = s.starts.filter(function (x) { return t - x < 60000; });
    if (s.starts.length >= lim(s, "perMinute")) { schedule(s, 60000 - (t - s.starts[0]) + 10); return; }

    var sq = s.queue.shift();
    if (hasPayload(s, sq) || s.bad[sq.key]) { pump(s); return; }
    s.starts.push(t);
    var gen = s.gen;
    var key = s.adapter.storeKey();
    var ctrl = typeof AbortController === "function" ? new AbortController() : null;
    s.ctrl = ctrl;
    s.inFlight = sq.key;
    var rect = PrefetchGrid.squareRect(sq.col, sq.row, s.adapter.sizeDeg);
    var timedOut = false;
    var timer = setTimeout(function () { timedOut = true; if (ctrl) ctrl.abort(); }, limits().timeoutMs);
    emit();

    Promise.resolve()
      .then(function () { return s.adapter.fetchSquare(rect, ctrl ? ctrl.signal : null, { pageCap: limits().pageCapPerSquare }); })
      .catch(function (e) { return { ok: false, error: (e && e.message) || String(e) }; })
      .then(function (r) {
        clearTimeout(timer);
        // A reset or a configuration change happened meanwhile: the result
        // belongs to a source state that no longer exists.
        if (gen !== s.gen) return;
        s.inFlight = null;
        s.ctrl = null;
        if (key !== s.adapter.storeKey()) { emit(); pump(s); return; }
        r = r || { ok: false, error: "no result" };
        s.bgRequests += r.requests || 0;
        if (r.ok) {
          putPayload(s, sq, r.payload);
        } else if (r.tooBig) {
          // Left for Calculate, which has the normal page limit.
          s.bad[sq.key] = true;
        } else {
          s.bgErrors++;
          s.lastError = timedOut ? "timed out" : (r.error || "error");
          s.pausedUntil = now() + limits().pauseAfterErrorMs;
          // Not retried in a loop: back on the queue only for the next period.
          s.queue.unshift(sq);
        }
        emit();
        pump(s);
      });
  }

  function planAll() {
    for (var id in _sources) plan(_sources[id]);
  }

  function onFeaturesChanged() {
    if (_debounce) clearTimeout(_debounce);
    _debounce = setTimeout(function () { _debounce = null; planAll(); }, limits().debounceMs);
  }

  // A source switched off, its prefetch unticked or its address/layers
  // changed: abandon what it was doing. Turning prefetch off also forgets its squares.
  function onSourceChanged() {
    for (var id in _sources) {
      var s = _sources[id];
      var w = wanted(s);
      var k = "";
      try { k = s.adapter.storeKey(); } catch (e) { k = ""; }
      var enabled = false;
      try { enabled = !!s.adapter.prefetchEnabled(); } catch (e2) { enabled = false; }
      if (!enabled && s.wasEnabled) clear(id);
      if (!w || k !== s.lastKey) {
        reset(s);
        s.bad = Object.create(null);
      }
      // A new address or layer set is a different service state: an error
      // pause from the old one does not apply.
      if (k !== s.lastKey) { s.pausedUntil = 0; s.lastError = ""; }
      var turnedOn = w && (!s.wasWanted || k !== s.lastKey);
      s.wasWanted = w;
      s.wasEnabled = enabled;
      s.lastKey = k;
      if (turnedOn) plan(s);
    }
    emit();
  }

  // For Calculate: which squares cover these boxes, and which are already held.
  function squaresFor(id, boxes) {
    var s = src(id);
    if (!s || typeof PrefetchGrid === "undefined") return { ready: [], missing: [] };
    var size = s.adapter.sizeDeg;
    var squares = PrefetchGrid.squaresForBoxes(boxes, size);
    var ready = [], missing = [];
    for (var i = 0; i < squares.length; i++) {
      var sq = squares[i];
      var rect = PrefetchGrid.squareRect(sq.col, sq.row, size);
      var payload = getPayload(s, sq);
      if (payload !== null) ready.push({ key: sq.key, col: sq.col, row: sq.row, rect: rect, payload: payload });
      else missing.push({ key: sq.key, col: sq.col, row: sq.row, rect: rect });
    }
    s.hits += ready.length;
    s.misses += missing.length;
    emit();
    return { ready: ready, missing: missing };
  }

  // Foreground downloads land here too, so the next Calculate reuses them.
  function store(id, sq, payload) {
    var s = src(id);
    if (!s) return;
    putPayload(s, sq, payload);
    if (s.bad[sq.key]) delete s.bad[sq.key];
    emit();
  }

  function clear(id) {
    var s = src(id);
    if (!s) return;
    reset(s);
    var drop = [];
    _store.forEach(function (v, k) { if (v.id === id) drop.push(k); });
    drop.forEach(dropKey);
    s.bad = Object.create(null);
    emit();
  }

  function stats() {
    var out = { perSource: {} };
    for (var id in _sources) {
      var s = _sources[id];
      out.perSource[id] = {
        ready: readyCount(s), queued: s.queue.length, inFlight: s.inFlight ? 1 : 0,
        bgRequests: s.bgRequests, bgErrors: s.bgErrors, pausedUntil: s.pausedUntil,
        lastError: s.lastError, hits: s.hits, misses: s.misses
      };
    }
    out.stored = _store.size;
    out.storedFeatures = _storedFeatures;
    return out;
  }

  function hhmm(ms) {
    var d = new Date(ms);
    return (d.getHours() < 10 ? "0" : "") + d.getHours() + ":" + (d.getMinutes() < 10 ? "0" : "") + d.getMinutes();
  }

  // One line for a source's dialog.
  function statusLine(id) {
    var s = src(id);
    if (!s) return "";
    var enabled = false;
    try { enabled = !!s.adapter.prefetchEnabled(); } catch (e) { enabled = false; }
    if (!enabled) return "Background downloads are off.";
    if (!s.adapter.isActive()) return "Background downloads wait until this source supplies streets.";
    var line = "Background: " + readyCount(s) + " squares ready, " + (s.queue.length + (s.inFlight ? 1 : 0)) + " queued.";
    if (s.pausedUntil > now()) line += " Paused after an error (" + s.lastError + ") until " + hhmm(s.pausedUntil) + ".";
    else if (!visible()) line += " Paused while this tab is hidden.";
    return line;
  }

  if (typeof document !== "undefined" && document.addEventListener) {
    document.addEventListener("visibilitychange", function () {
      if (visible()) for (var id in _sources) pump(_sources[id]);
      emit();
    });
    document.addEventListener("street-source-changed", onSourceChanged);
  }

  App.streetPrefetch = {
    register: register,
    onFeaturesChanged: onFeaturesChanged,
    onSourceChanged: onSourceChanged,
    squaresFor: squaresFor,
    store: store,
    clear: clear,
    stats: stats,
    statusLine: statusLine,
    _limits: LIMITS
  };
})();
