# Street prefetch: background downloads around placed points (test feature)

**Status:** complete (2026-11-30). Phases 0–5 built and tested; Phase 6 (manual timing) dropped by the user, who will report any problems from their own use. Follows `AGENTS.md` (roles, card format, review
gates, progress log). It builds on the Local FeatureServer source
(`docs/archive/local-featureserver-plan.md`).

## Goal

While a FeatureServer-style street source is switched on, the app quietly
downloads the streets around each placed point. When the user then clicks
Calculate in Walkshed (or Transit Travelshed), most or all of the streets are
already in the browser, so the result appears much sooner.

The feature is built to be safe on a hosted ArcGIS service. It is tested first
against the Local FeatureServer, then against CDOT's public road layers.

## Scope

**In scope:**
- the Local FeatureServer source;
- the CDOT source;
- one shared prefetch module that both plug into;
- an opt-in switch in each source's dialog, **off by default**.

**Out of scope:**
- OpenStreetMap (Overpass) downloads;
- FLM Walk Tiles: these are local files and already fast;
- saving prefetched streets across page reloads;
- building the street graph in advance (only considered after the Phase 0
  measurement, as a separate plan).

## User decisions already made

- CDOT may be edited, but only by adding an opt-in prefetch switch. With the
  switch off, CDOT must behave exactly as today. The proof is that
  `test/browser/cdot-source.test.mjs` still passes unchanged.
- This is a test feature, so it stays off unless the user turns it on.

## Choices approved by the user (2026-11-30): P1, P2

- **P1 — Privacy.** With prefetch on, a hosted service receives the areas
  around points as soon as they are placed, before the user asks for any
  analysis. The dialog says so next to the switch.
- **P2 — Rate limits for CDOT.** CDOT publishes none that we know of. The plan
  uses:
  - one request at a time;
  - at most 15 requests per minute;
  - at most 16 squares queued per point;
  - a 5-minute pause after any error, timeout or HTTP 429 ("too many
    requests").

  These are settings in one place (D6) and can be changed.

---

## Fixed technical decisions

- **D1 — Squares on a fixed grid.** Streets are downloaded and kept in squares
  of a fixed grid, aligned to whole multiples of the square size from
  longitude −180 and latitude −90. Today each load asks for a box shaped around
  the points, so earlier downloads can't be reused. With a fixed grid, any
  later request is served from the squares already held.
  - The square size is set per source: `0.04°` by default, about 4.4 km north
    to south by 3.4 km east to west in Colorado. A typical 15-minute walkshed
    box (about 3.4 km across) then covers 1–4 squares, so one Calculate costs
    about as many requests as today.
  - The grid helpers are a new pure engine (D9); the FLM tile grid
    (`walk-tiles.js`, 0.01°) is not changed.
- **D2 — Complete or nothing.** A square is stored only when every page of it
  (and, for CDOT, of every ticked layer) arrived and passed the same checks a
  normal load uses. A square that fails part-way is dropped and never stored.
- **D3 — Calculate keeps today's rules.** With prefetch on, the source's
  `fetchExtent(boxes, progress)` works out which squares cover the boxes, takes
  the stored ones, and downloads the missing ones in the foreground. Every
  error is shown loudly, as today. It returns the same result shape as today,
  so `js/core/road-network.js` changes by one line only (Phase 3): it
  records the squares as the loaded boxes. They cover more than was asked, so
  the existing coverage checks still pass. With prefetch off, `fetchExtent` runs
  exactly the code it runs today.
- **D4 — Prefetch never touches the live network.** Background downloads only
  fill the square store. They never replace the loaded streets, never bump the
  network epoch, and never mark analysis results out of date.
- **D5 — What is stored.**
  - Raw page features per square, plus, for CDOT, per ticked layer, in memory
    only.
  - Store key: `<source id>|<source key>|<square size>|<square key>`. Source
    keys:
    - Local FeatureServer: `key()`, which is the address plus the preset;
    - CDOT: `layersKey()` per layer, so a layer once downloaded is reused
      after other boxes are ticked.
  - At most **400 squares** in total; the least recently used square is
    dropped first.
  - Changing a source's address or layers does not clear other keys. Turning
    prefetch off clears that source's squares.
  - Features that cross a square edge appear in two squares. They are
    de-duplicated by object id when put together, using the same rules as
    today.
- **D6 — Throttle and back-off**, in one settings object, `App.streetPrefetch._limits`:
  `{ concurrency: 1, perMinute: 15, maxSquaresPerPoint: 16, debounceMs: 2000, pauseAfterErrorMs: 300000, pageCapPerSquare: 25, timeoutMs: 30000 }`.
  - Background downloads run only while the tab is visible
    (`document.visibilityState === "visible"`).
  - Any background error, timeout, malformed page or HTTP 429/503 pauses
    background work for that source for `pauseAfterErrorMs`. A foreground
    Calculate is never paused.
  - Background work never retries the same square in a loop: after a failure,
    it is retried at most once per pause period.
  - A square that hits `pageCapPerSquare` is marked "too big to prefetch" and
    left for Calculate, which uses the normal page limit.
- **D7 — Triggers.**
  - Placing, moving or deleting a Point, after a pause of `debounceMs` since
    the last change. Wiring: one line in `App.notifyProject()` (`js/app.js`)
    calls `App.streetPrefetch.onFeaturesChanged()`.
  - Turning a source's prefetch switch on.
  - The area around each point is a circle with the walkshed's current largest
    walk budget plus the snap distance. That's the same sum as
    `computeRequiredExtent` in `js/projects/walkshed.js`, exposed through a new
    read-only helper `App.walkshedReachKm()` that returns that sum in km.
  - Squares are queued nearest to the point first. A newer trigger replaces
    the queue (squares already downloading finish).
  - Points that are hidden or excluded are still prefetched; this is a cache.
- **D8 — Cancellation.** Changing the active source, its key, or turning
  prefetch off aborts the download in flight (`AbortController`) and empties
  the queue. Anything that finishes after an abort is thrown away (checked
  with a counter that goes up on every reset).
- **D9 — Code layout.**
  - `js/core/prefetch-grid.js` → `window.PrefetchGrid` (pure, golden-tested).
  - `js/core/street-prefetch.js` → `App.streetPrefetch`: store, queue,
    throttle, triggers.
  - Each source adds `fetchSquare(rect, signal) → Promise<{ok, features | layers, requests, pages} | {ok:false, error, status}>`.
    It never rejects and follows the D2 rules. The source also registers
    itself with `App.streetPrefetch.register(sourceId, adapter)`.
  - Load order: `prefetch-grid` right after `featureserver-roads`;
    `street-prefetch` right after `featureserver-source` (before
    `road-network`).
- **D10 — What the user sees.**
  - A checkbox "Download streets around points in the background (test)" in
    each source's dialog, with a privacy note and a live line such as
    "Background: 12 squares ready, 3 queued" or "Background: paused after an
    error until 14:05".
  - Calculate's status line adds "(N of M squares were ready)".
  - No other messages. Background failures appear only in that dialog line.
- **D11 — Statistics for testing.** `App.streetPrefetch.stats()` →
  `{ perSource: { <id>: { ready, queued, inFlight, bgRequests, bgErrors, pausedUntil, hits, misses } } }`.
  Calculate's `fetchExtent` result gains `squaresReady` and `squaresTotal`.

---

## Phases

| Phase | Work | Class |
|---|---|---|
| 0 | Measure where Calculate's time goes; add build timing | Opus, with the user's manual run |
| 1 | `PrefetchGrid` pure engine + golden cases | Haiku (xhigh) |
| 2 | `street-prefetch.js`: store, queue, throttle, cancellation, triggers, `App.walkshedReachKm()` | Opus (async and cancellation are Opus-only in `AGENTS.md`) |
| 3 | Local FeatureServer plug-in: `fetchSquare`, square mode in `fetchExtent`, dialog switch and status line | Sonnet, Opus review |
| 4 | Browser test against the local server | Haiku (high) |
| 5 | CDOT plug-in: the same, per layer; CDOT test unchanged and passing | Sonnet, Opus review |
| 6 | Manual timing with prefetch on and off: Local FeatureServer on real files, then real CDOT | Opus with the user |

Phases 1 and 0 can run in parallel. Phase 5 starts only after Phase 4 passes,
so faults in the shared code are found against the local server before
anything is sent to CDOT.

### Phase 0 — Measurement (Opus)

- Add a read-only `App.roadNetworkLastTimings()` to `road-network.js`:
  `{ downloadMs, buildMs }` for the last load (`buildMs` = the time spent in
  `rebuildNetwork()`). The walkshed module already measures its own run. If
  not, add `App.walkshedLastTimings()` with `{ snapMs, floodMs, shapeMs }`.
- The user times the Old Town Fort Collins and Denver points with the Local
  FeatureServer and with CDOT.
- **Decision rule:** if `buildMs` is more than about a third of the total
  after prefetch, record it as follow-up work (building the graph in
  advance). Prefetch alone will not feel instant in that case.

### Phase 1 — `PrefetchGrid` (Haiku, xhigh)

Pure ES5, no dependencies, like `cdot-roads.js`. Golden cases in
`test/cases/prefetch-grid.mjs`.

- `squareKey(col, row)` → `"c_r"`.
- `squaresForBox(box, sizeDeg)` → `[{col,row,key}]` in row-major order. Uses
  integer arithmetic scaled by 1e7 to avoid floating-point edge errors. A box
  edge exactly on a grid line does not add the next square.
- `squareRect(col, row, sizeDeg)` → `[w,s,e,n]`.
- `squaresForBoxes(boxes, sizeDeg)` → the union of the squares, de-duplicated,
  sorted by key.
- `reachBox(lon, lat, km)` → `[w,s,e,n]`. Plain trigonometry: latitude
  degrees = km / 110.574; longitude degrees = km / (111.320 · cos(lat)).
  This is a slight overestimate, never smaller than turf's circle bbox.
- `orderByDistance(squares, lon, lat, sizeDeg)` → the squares nearest the
  point's square centre first, ties by key.
- `squaresToFetch(squares, readySet, badSet, max)` → up to `max` squares that
  are neither ready nor marked too big.

Edge cases the card lists: boxes crossing ±180 (refused, empty list); a box
with zero width; negative coordinates; size ≤ 0 (throws "Invalid square
size"); NaN; a point at the pole.

### Phase 2 — `street-prefetch.js` (Opus)

Public API:

- `register(id, adapter)`. The adapter provides:
  - `isActive()` and `key()`;
  - `sizeDeg`;
  - `prefetchEnabled()`;
  - `fetchSquare(rect, signal)`;
  - `subKeys()`: the per-layer keys for CDOT, `[key()]` otherwise.
- `onFeaturesChanged()`.
- `squaresFor(id, boxes)`: returns
  `{ ready: [{key, rect, payload}], missing: [{key, rect}] }` and counts hits
  and misses.
- `store(id, squareKey, payload)`: used by the foreground path too, so a
  Calculate fills the store.
- `clear(id)`, `stats()`, `_limits`.

Other parts:

- **Queue:** a token bucket for `perMinute`, plus concurrency 1.
- **Visibility:** a `visibilitychange` listener pauses and resumes the queue.
- **Cancellation:** reset counter and abort per D8.
- **Store:** least-recently-used per D5.
- **Points:** read from `App.points`; only Point features with valid
  coordinates are used.
- **Reach:** `App.walkshedReachKm()` is added to `js/projects/walkshed.js`. If
  the walkshed module isn't loaded, a 15-minute walk at 3 mph plus the snap
  distance is used.

**Done when:**
- the golden tests pass;
- the existing browser tests `cdot-source`, `walk-tiles`, `network-cache` and
  `hidden-features` pass, showing nothing changed with prefetch off;
- a temporary in-page test against a fake adapter (in the Phase 4 test file)
  shows the queue, the rate limit, the abort and the pause rules.

### Phase 3 — Local FeatureServer plug-in (Sonnet)

- **Files:**
  - `js/core/featureserver-source.js`: adds `fetchSquare`, the square mode
    inside `fetchExtent`, the `prefetch` flag stored in the existing
    `mat-featureserver-source` value (default `false`), `register` at load,
    and the dialog checkbox and line;
  - `index.html`: the checkbox `fsPrefetch` and the line `fsPrefetchInfo`
    inside `#featureserver-popup`.
- **`fetchSquare`:** asks for the layer metadata once and caches it per key,
  then pages the square with the existing helpers. It returns the raw features
  with object ids. It obeys `pageCapPerSquare` and its own timeout.
- **Square mode in `fetchExtent`:**
  1. Get the squares for the boxes, take the ready ones, and download the
     missing ones in the foreground (any error fails the whole load, as
     today).
  2. Put every square into the store.
  3. Concatenate the features, de-duplicating by object id across squares.
  4. Convert as today.
  5. Return the existing fields plus `squaresReady`, `squaresTotal`, and
     `boxes` = the square rectangles.
- **One `road-network.js` change, allowed in this phase:** if `res.boxes` is
  present, record it as `_loadedBoxes`; otherwise keep the requested boxes.
  That keeps the coverage check correct. It's a one-line change and Opus
  reviews it.

### Phase 4 — Browser test (Haiku, high)

`test/browser/street-prefetch.test.mjs`, using the real Python server on the
generated fixture (`--delay-ms`, `--fail-mode`, `--short-pages`). The checks:

1. With prefetch off, the request log matches today's.
2. With prefetch on, placing a point causes background requests within
   `debounceMs` plus 1 s.
3. Calculate after the background downloads finish makes **zero** query
   requests and gives the same feature count as with prefetch off.
4. A failure half-way through a square stores nothing; Calculate then
   downloads that square and either succeeds or fails loudly.
5. After a background error the pause is shown in the dialog line, and no
   background requests are sent during the pause.
6. The rate limit holds: no more than `perMinute` requests per rolling minute,
   using a shortened setting in the test.
7. Changing the address mid-download aborts it, and no late result is stored.
8. A hidden tab sends no background requests (simulate with
   `document.visibilityState`).
9. Moving a point replaces the queue.
10. There are no page errors.

### Phase 5 — CDOT plug-in (Sonnet)

- **`js/core/cdot-source.js`:** adds `fetchSquare` per ticked layer (the
  payload is `{layers: {14: [...], 17: [...]}}`), the square mode inside
  `fetchExtent` behind the switch, and the `prefetch` flag in the existing
  `mat-cdot-source` value. With the flag off, the code paths are exactly
  today's.
- **`index.html`:** the checkbox `cdotPrefetch` and the line
  `cdotPrefetchInfo` in `#cdot-popup`.
- **Done when:**
  - `test/browser/cdot-source.test.mjs` passes **unchanged**;
  - new checks are added to `test/browser/street-prefetch.test.mjs` using the
    saved CDOT responses in `test/fixtures/cdot/` (the existing router answers
    by layer and offset);
  - the golden tests pass.

### Phase 6 — Manual timing (Opus with the user)

| Source | Points | Measure, prefetch off and on |
|---|---|---|
| Local FeatureServer, statewide compact | Old Town Fort Collins, Denver Union Station, Grand Junction | Time from Calculate to result; `downloadMs`, `buildMs`; background requests; squares ready |
| CDOT (real service) | the same three points | the same, plus the number of background requests per minute (from the dialog line) |

For CDOT, place each point, wait until the dialog line shows the queue empty,
then click Calculate. Record any pause shown after an error. The results go
into `docs/street-prefetch-report.md`, together with a recommendation on
building the graph in advance.

---

## Risks

- **Many small requests to CDOT.** The throttle, the cap per point and the
  pause after errors keep the load low. A square size that is too small
  multiplies requests; 0.04° is chosen so one walkshed is 1–4 squares.
- **Memory.** 400 squares of dense city streets could reach tens of MB. The
  cap can be lowered in `_limits`.
- **Stale squares.** These are in memory only, so a reload starts clean. Road
  data changes rarely within a session.
- **Behaviour with prefetch off.** The square mode is only entered when the
  flag is on, and the existing CDOT and Local FeatureServer tests guard the
  off path.

## Progress log

- 2026-11-30: Phase 6 dropped by the user. Not run: timing with prefetch on/off on real files and the real CDOT service, so the gain and the share of graph-build time are unmeasured. Plan archived.

- 2026-11-30: P1 and P2 approved; orchestration started.
- 2026-11-30: Phases 0–5 done; Phase 6 (manual timing on real files and real CDOT) waits for the user.
  - P0 timing hook: Opus. `App.roadNetworkLastTimings()` returns `{downloadMs, buildMs}`.
  - P1 PrefetchGrid: Haiku (xhigh), every golden value matched first pass (24 cases).
  - P2 engine: Opus. In-page check with a fake source covered the rate limit, the pause, the store and a key change. A key change also clears an error pause.
  - P3 Local FeatureServer plug-in: Sonnet, accepted. Opus added the "N of M squares were ready" status text and the one-line `_loadedBoxes` change.
  - P4 browser test: Haiku, 11/11 first pass.
  - P5 CDOT plug-in: Sonnet, accepted. The CDOT test passes unchanged (31/31); new `cdot-prefetch` test 8/8, fixtures only, no request to the real CDOT server.
  - Deviations:
    - CDOT stores the `prefetch` flag only when it is on, so the stored setting stays exactly as before for users who never turn it on.
    - Squares are keyed by the whole CDOT layer set, not per layer (simpler; changing the ticked layers starts a fresh set).
  - Hand-off for Phase 6: tick "Download streets around points in the background (test)" in the source's dialog, place points, wait for "0 queued" in the dialog line, then Calculate. Numbers: `App.roadNetworkLastTimings()`, `App.featureServerLastStats()`, `App.streetPrefetch.stats()`, and the walkshed table's compute time.
