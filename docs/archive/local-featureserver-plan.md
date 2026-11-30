# Local FeatureServer street source — implementation plan

**Status:** complete (2026-11-30). Phases 1–7 built and tested in the cloud; Phase 8 accepted by the user on their own manual testing (the formal runs in `local-featureserver-phase8-instructions.md` were not done). Source brief: "Brief: local FeatureServer street
source for walksheds" (uploaded 2026-11-30). Follows `AGENTS.md` (roles, card
format, review gates, progress log).

**Where this runs.** Phases 1–7 are built and tested in the cloud container
against a small GeoPackage that the tests generate. Phase 0 and Phase 8 need the
real GeoPackages, which exist only on the user's Windows computer
(`C:\Users\13852\...`). Those phases run there, either through a Remote Control
folder attached to the session or by the user running the listed commands and
pasting the output back.

---

## 1. Review of the brief: errors and ambiguities

Each item says what is wrong or unclear and how this plan settles it. Items
marked **[confirm]** change how something behaves for the user and should be
approved before Phase 6. The rest are fixed in §2.

### Errors or gaps in the brief

1. **The CDOT request does more than the brief's "minimum" list.**
   `CdotRoads.pageUrl` (`js/core/cdot-roads.js`) also sends `returnZ=false` and
   `returnM=false`. A server built only to the list would reject or ignore them
   in an undefined way. → The server accepts both and ignores them.
2. **"The same requests the CDOT source sends" can't be literal.** CDOT sorts by
   `orderByFields=OBJECTID`, and its page check needs a numeric
   `properties.OBJECTID` (`validatePage`). A GeoPackage has no `OBJECTID`; its
   key is the table's integer primary key, usually `fid`. → The server reports
   the real key name as `objectIdField` in the layer metadata. The new source
   reads that name from the metadata and never hard-codes `OBJECTID`.
3. **Joining by node ID isn't a drop-in change.** The whole engine works with
   coordinate keys: `_graph` and `_nodeTier`, snapping, `keyToCoord`,
   `connector-graph.js` and the walk-network layer (`road-network.js`
   `nodeKey`, line 62). Replacing the keys is a shared-system rewrite (Opus-only
   under `AGENTS.md`), and it would change behaviour for other sources, which
   the brief says to ask about first. → If coordinate joining turns out to be
   unreliable, the new source fixes it **before** the engine sees the data. It
   moves each edge's first and last point onto one shared coordinate per node
   ID ("endpoint canonicalisation", decision D8). `road-network.js` stays
   unchanged.
4. **The brief misses a second way joining can go wrong.** `buildGraph` makes a
   graph node from *every* vertex, not just endpoints. So the check can fail in
   three ways, not one:
   - (a) one node ID gets two different coordinate keys (a **split**);
   - (b) two node IDs share one coordinate key (a **false merge**, for example
     ends that lie within about 0.1 m of each other);
   - (c) an interior vertex of one edge has the same key as a vertex of another
     edge where the data has no node (a **false crossing**, for example a
     bridge).

   → Phase 0 measures all three, with and without the Web Mercator round trip.
   Canonicalisation fixes (a) only. If (b) or (c) is not zero, that goes to the
   user with counts and examples, because fixing it would mean changing the
   engine.
5. **Theory predicts the round trip won't cause splits.** The round trip is a
   fixed calculation, so two identical input coordinates always give identical
   outputs. Splits can only come from inputs that were already different.
   Rounding can, however, move a value across a 6-decimal boundary, so (b) and
   (c) can change. → Phase 0 measures this instead of assuming it.
6. **The walking direction field has no use in the engine.** `addGraphEdge`
   always adds edges in both directions. Honouring one-way walking would change
   walkshed behaviour, which the brief says to ask about first. → The field is
   ignored. Phase 0 reports how many edges are one-way, so the user can decide
   later.
7. **`length_ft` likewise.** The engine measures length from the geometry
   (`turf.distance`). → `length_ft` is ignored for routing. Phase 0 compares it
   with the measured length as a data check (median and 99th-percentile
   difference).
8. **The brief doesn't say where the field mapping lives.** It says moving to a
   hosted service should mean "changing the service URL and field settings".
   → The field mapping is a named **preset** (`flm-pedestrian`) in the pure
   engine. The user sets the URL in the dialog. The source checks the layer
   metadata for every field the preset needs and stops with
   `Service lacks field "<name>"` if one is missing. A hosted service that
   renames fields gets a new preset: a one-file change.
9. **Browser security rules aren't mentioned.** Recent Chrome versions apply
   "Private Network Access" rules. When the app is served from a public `https:`
   address (for example GitHub Pages), Chrome asks the local server for
   permission first and expects `Access-Control-Allow-Private-Network: true`
   in the answer. → The server answers `OPTIONS` requests with these headers as
   well as the usual CORS headers. The README explains what to do if the
   browser still blocks the request: open the app from a local copy or use
   another browser.
10. **"ArcGIS-like precision" is not defined.** → Coordinates are converted to
    spherical Web Mercator, snapped to a 0.0001 m grid (the default precision
    of ArcGIS hosted layers in that projection; adjustable with
    `--mercator-resolution`), and converted back.
11. **"Bounding box filtering" doesn't say how exact the test is.** The R-tree
    finds features whose bounding *boxes* overlap the requested area. ArcGIS
    `esriSpatialRelIntersects` tests the real geometry. → The server does the
    exact test (each line segment against the rectangle) after the R-tree
    lookup, so its answers match a hosted service.
12. **"Requests, pages" are not defined.** → Requests = every HTTP call,
    including the metadata call. Pages = query calls. Both are counted by the
    source and printed in the server's request log.
13. **The two Larimer inclusive paths are easy to mix up.** The Larimer
    inclusive file and the statewide file are both named
    `larimer_pedestrian_network.gpkg`, and the Larimer one has to be found by
    searching. → Phase 0 lists the candidates with their size, row count and
    extent, so a wrong file is caught before any test runs.
14. **The brief doesn't say how to compare the compact and inclusive files.**
    → At the same points, compare: features downloaded, edges kept after the
    pedestrian rules, walkshed area at 5/10/15 minutes, and reachable street
    length. Differences over 5 % get a short explanation.
15. **The Walk Tiles comparison needs a matching tile build.** Tiles load whole
    cells, which covers more area than the source's box, but the walkshed
    should still match. A tile release built from *these* GeoPackages may not
    exist. → Phase 0 checks for one. Where none exists, the comparison is
    reported as not run, not as failed.
16. **The brief doesn't set a speed target for "returns in seconds".** →
    Target: under 5 s per page with a cold start, under 1 s with the file
    cached by the operating system, for a 3 × 3 km box in Denver on the
    statewide file.
17. **"Read-only" isn't strict enough on its own.** SQLite opened in normal
    read-only mode can still create `-wal`/`-shm` files next to a database in
    WAL mode. → The server opens the file with `mode=ro&immutable=1`. That
    never creates files in the folder and never takes locks. The file URI is
    built with `pathlib.Path.as_uri()`, which handles spaces.
18. **The point layer adds nothing for walksheds.** → It is exposed as layer 1,
    because it costs nothing and helps Phase 0. The app does not read it.

### Decisions approved by the user (2026-11-30): C1, C2, C3

- **C1 — Which source wins.** Today an active CDOT source pauses the FLM tile
  source. The new source does the same. CDOT and the local FeatureServer are
  **mutually exclusive**: turning one on turns the other off. This is done
  entirely in the new file, which reacts to `street-source-changed` events, so
  `cdot-source.js` is not edited. It does change what a user sees when they
  turn CDOT on while the new source is active.
- **C2 — Attribution.** "© OpenStreetMap contributors" appears in the
  source's dialog, in the "streets loaded" status message, and in the walkshed
  results line ("Streets: Local FeatureServer … © OpenStreetMap
  contributors"). It does not add a map attribution control.
- **C3 — A Python program in a front-end repository.** `CLAUDE.md` says "no
  backend". The server is a separate developer tool in `tools/featureserver/`.
  The app itself still has no backend and works without it. It uses only the
  Python standard library (no new dependency). Python is already used in this
  repository for `test/fixtures/make-gpkg-fixture.py`.

---

## 2. Fixed technical decisions

- **D1 Runtime.** Python 3.9+ standard library only: `sqlite3`, `http.server`
  (`ThreadingHTTPServer`), `json`, `argparse`, `urllib.parse`, `struct`,
  `math`, `pathlib`. At startup the server checks that SQLite includes the
  R-tree module and that the layer's `rtree_<table>_<geomcol>` table exists.
  If either is missing it exits with a clear message instead of scanning the
  whole table. Each thread opens its own read-only connection.
- **D2 Address and binding.** The server always binds to `127.0.0.1`; there is
  no option to change it. Service root:
  `http://127.0.0.1:<port>/arcgis/rest/services/<name>/FeatureServer`.
  `<name>` is the file name without `.gpkg`, with anything except
  `[A-Za-z0-9_]` replaced by `_`, and can be changed with `--service-name`.
  The command line is
  `python gpkg_featureserver.py "<path to .gpkg>" --port 8085 [options]`.
- **D3 Layers.** The server reads `gpkg_contents` (`data_type='features'`) and
  `gpkg_geometry_columns`, and orders layers line layers first, then point
  layers, then others. Each layer's spatial reference must be 4326, or the
  server exits with an error. Startup never counts rows; the extent comes from
  `gpkg_contents`.
- **D4 Fields.** `objectIdField` = the table's `INTEGER PRIMARY KEY` column
  (`esriFieldTypeOID`). Other types: INTEGER → `esriFieldTypeInteger` (or
  `BigInteger` when declared `INT64`/`BIGINT`), REAL/DOUBLE →
  `esriFieldTypeDouble`, TEXT → `esriFieldTypeString`, anything else →
  `esriFieldTypeString`. The geometry column is not listed in `fields`.
- **D5 Query rules.**
  - `where` must be empty or `1=1`. Anything else → error 400
    `'where' parameter is invalid`.
  - `geometry` is `xmin,ymin,xmax,ymax` or an envelope JSON object.
    `geometryType` must be `esriGeometryEnvelope`. `spatialRel` must be absent
    or `esriSpatialRelIntersects`. `inSR`/`outSR` must be absent, `4326`, or
    `{"wkid":4326}`.
  - `outFields` is `*` or a comma-separated list. An unknown name → error 400
    `Invalid field: <name>`.
  - `orderByFields` must be absent or the object-ID field, optionally followed
    by `ASC`.
  - `returnGeometry=false` → `"geometry": null`. `returnZ`/`returnM` are
    accepted and ignored; Z and M values are always dropped.
  - `f` = `geojson`, `json` or `pjson`. A query with `f=json` → error 400
    `Only f=geojson is supported for query`. Metadata accepts `json`/`pjson`.
  - Matching: R-tree box overlap, then rows ordered by object ID, then the
    exact segment-against-rectangle test in Python. Paging slices the exactly
    matched, ordered list:
    `page = min(resultRecordCount or maxRecordCount, maxRecordCount, shortPages or ∞)`.
    `exceededTransferLimit: true` (at the top level **and** under
    `properties`) only when more matching rows follow.
  - Each feature: `{"type":"Feature","id":<oid>,"geometry":…,"properties":{…}}`.
    Properties hold the requested fields and always include the object-ID
    field.
- **D6 Errors.** HTTP 200 with
  `{"error":{"code":<n>,"message":"Unable to complete operation.","details":["<detail>"]}}`,
  as ArcGIS does. An unknown path gives code 400 with detail `Invalid URL`.
  A geometry blob that can't be read gives code 500 with detail
  `Bad geometry in row <oid>`; the request fails, the row is never skipped.
- **D7 CORS.** Every response includes `Access-Control-Allow-Origin: *`.
  `OPTIONS` requests get `204` with `Access-Control-Allow-Methods: GET, OPTIONS`,
  `Access-Control-Allow-Headers: *` and
  `Access-Control-Allow-Private-Network: true`. Only `GET` is served.
- **D8 Connectivity (default, adjusted after Phase 0).** The pure engine's
  converter applies endpoint canonicalisation when the preset says
  `nodeIds: true`. The first time it sees a node ID it stores the edge's
  endpoint coordinate. Later edges with that node ID have their first or last
  coordinate replaced by the stored one. Phase 0 decides whether the preset
  turns this on. The report keeps the counts (a)/(b)/(c) whatever the outcome.
- **D9 The app's source.** Two new files, written to look like the CDOT pair
  but **not** sharing code with it (rewriting `cdot-source.js` to share code is
  forbidden by "keep CDOT unchanged" and by the `AGENTS.md` Opus-only rule):
  - `js/core/featureserver-roads.js` → `window.FeatureServerRoads` (pure);
  - `js/core/featureserver-source.js` → `App.featureServerSource`.

  The setting lives in `localStorage` key `mat-featureserver-source` as
  `{active, url, preset}`; it is per browser and never in the session file.
  The default URL is
  `http://127.0.0.1:8085/arcgis/rest/services/<name>/FeatureServer/0`.
- **D10 Way IDs.** Street exclusions are stored by numeric `wayId`. If Phase 0
  confirms that the way-ID field holds real OpenStreetMap way IDs, those are
  used as they are, so an exclusion made on OpenStreetMap streets also applies
  here. Otherwise `wayId = 3e10 + objectId`, which is above the CDOT range
  (`layer × 1e10`) and still a safe integer.
- **D11 Limits.** Up to 500 pages per box (the short-pages switch makes pages
  smaller, so CDOT's 50 is too low). Timeout 60 s per request, adjustable
  through `App.featureServerSource._timeoutMs` (the CDOT pattern). Each of the
  following stops the whole load with a message, and nothing is loaded:
  - the page limit is reached;
  - a page has `exceededTransferLimit` but no features;
  - the same object ID appears on two pages (unstable paging);
  - a page has a geometry type other than LineString/MultiLineString;
  - a coordinate is out of range;
  - an object ID is missing.
- **D12 Network cache.** The network is saved with source tag `featureserver`,
  record id `featureserver:<url>|<preset>`, label `<url>|<preset>` and its
  boxes. It is never matched by area for a fresh run (the CDOT rule).
- **D13 Tests.**
  - Server tests: `test/featureserver-server.test.mjs` (Node). It starts
    `python3 -I tools/featureserver/gpkg_featureserver.py` on a fixture built
    into a temporary folder **whose name contains a space**.
  - Fixture generator: `test/fixtures/make-featureserver-fixture.py <out.gpkg>`.
    The fixture is generated each run and never committed.
  - Converter golden cases: `test/cases/featureserver-roads.mjs`.
  - Browser test: `test/browser/featureserver-source.test.mjs`. It runs the
    real Python server; it does not intercept requests.

---

## 3. Phases

Each phase ends with an Opus review gate and one commit (`AGENTS.md`).

| Phase | Work | Class | Runs where |
|---|---|---|---|
| 0 | Look at the schema and test connectivity on the real files | Sonnet writes the script; Opus runs it and decides | Script in the cloud, run on the user's computer |
| 1 | Fixture generator | Haiku (high) | cloud |
| 2 | Server program + README | Sonnet | cloud |
| 3 | Server tests | Haiku (high) | cloud |
| 4 | Pure engine `FeatureServerRoads` + golden cases | Haiku (xhigh), mapping table from Opus | cloud |
| 5 | Source file + dialog markup + Add Data menu item | Sonnet | cloud |
| 6 | `road-network.js`, `walkshed.js`, `transit-travelshed.js` wiring, cache | Opus | cloud |
| 7 | Browser test | Haiku (high) | cloud |
| 8 | Manual runs, measurements, report | Opus with the user | user's computer |

Phases 1, 2 and 4 touch separate files and can run in parallel once Phase 0's
mapping is known. Phase 4 needs the mapping; Phases 1–3 do not.

### Phase 0 — Probe (Sonnet writes, Opus runs)

- **Goal:** `tools/featureserver/inspect_gpkg.py` prints the schema, value
  counts and connectivity evidence for one GeoPackage. It only reads; it never
  writes.
- **Files you may change:** `tools/featureserver/inspect_gpkg.py`,
  `tools/featureserver/gpkg_common.py` (new; shared GeoPackage-blob/WKB
  reader, also used by Phase 2).
- **Contract:** `python inspect_gpkg.py "<gpkg>" [--bbox w,s,e,n] [--limit-edges N]`
  prints JSON to stdout:
  - `layers`: name, geometry type, srs, columns with declared types, rtree
    present, extent;
  - `value_counts` for every TEXT column with at most 50 distinct values in the
    first 200,000 rows;
  - `nulls` per column;
  - `connectivity` for the edges inside `--bbox` (default: the whole file for
    files with ≤ 1M rows, otherwise the bbox is required):
    - `{edges, node_ids, split_raw, merge_raw, false_cross_raw, split_merc, merge_merc, false_cross_merc}`;
    - up to 10 examples of each;
  - `length_ft_vs_geodesic`: median and 99th-percentile ratio;
  - `oneway_count`.
- `gpkg_common.py` reads:
  - the GeoPackage header: magic `GP`, version, flags, envelope types 0–4,
    empty flag, both byte orders;
  - WKB types 2 (LineString), 5 (MultiLineString) and 1 (Point), plus their
    Z/M/ZM forms (1000/2000/3000 offsets and the EWKB high bits).

  Anything else raises `ValueError("unsupported geometry type <n>")`.
- **Done when:** it runs on the Phase 1 fixture in the cloud and prints valid
  JSON (`python3 -I ... | python3 -c "import json,sys;json.load(sys.stdin)"`
  exits 0).
- **Opus then:**
  1. Run on the user's computer: compact Larimer (whole file), inclusive
     Larimer (whole file), and the statewide file with Denver and Grand
     Junction boxes.
  2. Write the field-mapping table into §4. Set the preset's `nodeIds`.
  3. Record the evidence in the progress log.

### Phase 1 — Fixture generator (Haiku, high)

- **Files:** `test/fixtures/make-featureserver-fixture.py` (new).
- **Contract:** `python3 -I make-featureserver-fixture.py <out.gpkg>` writes a
  valid GeoPackage with `application_id` `0x47504B47`, the standard tables,
  srs 4326, tables `pedestrian_edges` (LineString) and `pedestrian_nodes`
  (Point), and the rtree tables filled in. Edge columns are the ones the brief
  lists. Phase 0 must confirm the exact names; until then, use
  `segment_id TEXT, way_id TEXT, from_node_id TEXT, to_node_id TEXT, direction TEXT, length_ft REAL, highway TEXT, name TEXT, sidewalk TEXT, footway TEXT, foot TEXT` (the real names); `pedestrian_nodes` has `node_id TEXT`.
- **Rows (exact; the tests rely on them):**
  - a grid of 3 × 3 nodes at 0.001° spacing starting at (-105.000, 40.000):
    12 edges, fids 1–12, in row order then column order;
  - fid 13: MultiLineString;
  - fid 14: a big-endian WKB blob;
  - fid 15: an edge with a header envelope of type 1;
  - fid 16: `sidewalk` NULL;
  - fid 17: an edge far away at (-108.5, 39.06), which no grid box covers;
  - fid 18: an edge whose bounding box overlaps box B (see Phase 3) but whose
    line does not cross it (a diagonal).
- **Done when:** after running the script, both `sqlite3` row counts match,
  and `PRAGMA integrity_check` prints `ok`.

### Phase 2 — Server (Sonnet)

- **Files:** `tools/featureserver/gpkg_featureserver.py`,
  `tools/featureserver/README.md`, `tools/featureserver/gpkg_common.py` (only
  to fix bugs).
- **Contract:** D1–D7. Options:

  | Option | Default | Effect |
  |---|---|---|
  | `--port` | 8085 | Port to listen on |
  | `--service-name` | derived from the file name (D2) | Name in the URL |
  | `--max-record-count` | 2000 | Advertised and enforced page size |
  | `--short-pages N` | off | Pages hold at most N features, while the metadata still advertises the maximum |
  | `--mercator-roundtrip` | off | Converts coordinates through Web Mercator and back |
  | `--mercator-resolution` | 0.0001 | Grid size in metres for the round trip |
  | `--fail-on-request K` | off | The K-th query request fails (1-based) |
  | `--fail-mode` | `error` | `error` (200 + error body), `http500`, `malformed` (200 + `{"type":"Feature`), or `timeout` (sleeps `--timeout-sleep` s, default 90, then closes the connection) |
  | `--delay-ms` | 0 | Delay before each query response |
  | `--quiet` | off | Turns off the request log |

  - The request log prints one line per request to stderr: time, path,
    offset, features returned, `exceeded`, ms.
  - Ctrl+C stops cleanly.
- **README:** what the program does; that it is read-only and local-only;
  starting it on Windows (`py -3 gpkg_featureserver.py "C:\path with spaces\x.gpkg" --port 8085`);
  every option; the URL to paste into the app; the CORS / private-network note;
  and the attribution note.
- **Edge cases:**
  1. The path doesn't exist or isn't a GeoPackage → exit 2 with a message.
  2. No R-tree → exit 2.
  3. An empty result → an empty FeatureCollection, without
     `exceededTransferLimit`.
  4. `resultOffset` beyond the end → an empty page.
  5. A negative or non-integer offset or count → error 400.
  6. A box with west > east or south > north → error 400.
  7. A request for layer 99 → error 400 `Invalid layer`.
  8. An empty geometry flag → the feature with `"geometry": null`. The app
     treats that as a malformed page.
- **Done when:** Phase 3's test passes. The reviewer also times one page on
  the user's statewide file in Phase 8.

### Phase 3 — Server tests (Haiku, high)

- **Files:** `test/featureserver-server.test.mjs` (new).
- **Contract:** Node ESM using only built-in modules. It builds the fixture
  into `mkdtemp(join(tmpdir(),"fs fixture "))`, starts the server on a free
  port for each switch combination, polls until the server answers, and kills
  it in `finally`. Exits 0/1; the last line is `PASS — n/n checks passed`.
- **Checks (expected values):**
  1. Service metadata: `layers[0].name === "pedestrian_edges"`,
     `maxRecordCount === 2000`.
  2. Layer metadata: `objectIdField === "fid"`;
     `geometryType === "esriGeometryPolyline"`; fields include `from_node_id`.
  3. Box A covers the whole grid → fids 1–16 and 18 come back; fid 17 does not.
  4. Box B → fid 18 is **not** returned (exact test).
  5. `--max-record-count 5`, box A → pages of 5, 5, 5, 2; the first three have
     `exceededTransferLimit` at the top level and under `properties`; the last
     page has neither.
  6. `--short-pages 3` → metadata still says 2000; pages of 3.
  7. `where=x=1` → HTTP 200, `error.code === 400`.
  8. `outFields=nope` → `error.code === 400`.
  9. `--fail-on-request 2 --fail-mode http500` → the second query gets HTTP
     500 and the first is fine.
  10. `malformed` mode → the body fails `JSON.parse`.
  11. `timeout` mode with `--timeout-sleep 2` and a 1 s client abort → the
      client times out.
  12. `--mercator-roundtrip` → every coordinate is within 1e-8° of the plain
      run and at least one differs.
  13. `OPTIONS` → 204 with the private-network header.
  14. The fixture file's SHA-256 is unchanged after all runs, and the folder
      holds no new files.
  15. The server is not listening on the machine's non-loopback address
      (connecting there fails).
  16. Big-endian fid 14 and MultiLineString fid 13 come back with the
      coordinates the fixture wrote.

### Phase 4 — Pure engine (Haiku, xhigh)

- **Files:** `js/core/featureserver-roads.js`,
  `test/cases/featureserver-roads.mjs`, golden JSON (seeded with `--update`),
  and an `index.html` script tag immediately after
  `<script src="js/core/cdot-roads.js"></script>`.
- **Contract:** ES5, a pure module like `cdot-roads.js`:
  - `PRESETS["flm-pedestrian"] = {fields:{…}, nodeIds:bool, classMap:{…}, footRules:…, sidewalkMap:{…}}`.
    The values come from §4.
  - `layerUrlOk(url)` → `{ok, base}`. It accepts `http(s)://…/FeatureServer/<n>`
    with no query string.
  - `checkMetadata(meta, preset)` → `{ok, objectIdField, maxRecordCount}` or
    `{ok:false, error}`.
  - `pageUrl(base, bbox, offset, objectIdField, outFields, pageSize)`. Its
    parameter order is the CDOT order.
  - `validatePage(page, objectIdField)`. Same order of checks as CDOT; the ID
    field is passed in.
  - `hasMore(page)`.
  - `toRoadGeoJSON(features, preset)` →
    `{geojson, report:{features, unclassified, canonicalised, missingNode}}`.
    The output properties are exactly what `buildGraph` reads:
    `highway, foot, name, sidewalk, footway, wayId`, plus `fsId`.
- **Edge cases:** the planner writes these with the mapping table (null
  fields, unknown types, missing node IDs, MultiLineString endpoints, a
  duplicate object ID → `report.duplicates` and a failure in the source).
- **Done when:** `node test/run-golden.mjs` ends `PASS`.

### Phase 5 — Source and dialog (Sonnet)

- **Files:**
  - `js/core/featureserver-source.js` (new; script tag immediately after
    `<script src="js/core/cdot-source.js"></script>`);
  - `index.html`: an Add Data button `ad-featureserver` immediately after
    `ad-cdot-roads`, and a `#featureserver-popup` built like `#cdot-popup`;
  - `js/app.js`: wiring next to the two `ad-cdot-roads` occurrences (search
    `ad-cdot-roads`).
- **Contract:**
  - `App.featureServerSource = {isActive, setActive, url, setUrl, preset, key, fetchExtent(boxes, progress) → {ok, geojson, report, requests, pages, features, ms} | {ok:false, error}, restore, renderInfo, _timeoutMs}`.
  - Every error text starts with `Local FeatureServer download failed:`.
  - `fetchExtent` asks for the metadata once per call, then pages each box in
    turn. It never rejects.
  - The C1 exclusivity is handled through `street-source-changed`.
- **Edge cases:** the D11 list; the URL changes while a load is running
  (compare `key()` as CDOT does); the server is not running (`could not reach
  127.0.0.1:<port> — is the local server started?`).

### Phase 6 — Engine wiring (Opus)

- `road-network.js`:
  - a `featureServerActive()` branch in `fetchRoadNetworkForExtent`;
  - `loadNetworkFromFeatureServer`, a copy of `loadNetworkFromCdot`'s tail;
  - `loadStoredRecord` / `restoreNetworkCovering` `want` with the
    `featureserver` tag;
  - `roadNetworkCoversExtent` key check;
  - `App.featureServerLastError`.
- `walkshed.js` and `transit-travelshed.js`: `autoSource`, `sourceError`,
  `streetsSuffix` and `needStreetsMsg` learn the new source.
- Doc updates in the same commit:
  - `CLAUDE.md` file map and load order;
  - a `docs/reference/road-network.md` section with the mapping table;
  - this plan's progress log.
- **Done when:**
  - `node test/run-golden.mjs` passes;
  - these browser tests pass: `cdot-source`, `walk-tiles`, `network-cache`,
    `hidden-features`. This is the proof that CDOT, OpenStreetMap and tiles
    are unchanged.

### Phase 7 — Browser test (Haiku, high)

- **File:** `test/browser/featureserver-source.test.mjs`. It uses the harness,
  starts the Python server on the fixture, and routes no requests to
  `127.0.0.1:<port>`.
- **Checks:**
  1. Turning the source on from the dialog is remembered after a reload.
  2. A walkshed on the grid loads with zero Overpass requests and
     `App.roadNetworkSource() === "featureserver"`.
  3. The status text includes the attribution.
  4. `--short-pages 3` gives the same edge count as default pages.
  5. Each `--fail-mode` leaves the previous network in place and shows the
     error text.
  6. A page-cap test (`_maxPages` set to 2 through a test hook) gives a
     "stopped" message.
  7. Turning CDOT on turns this source off.
  8. A stored record restores after a refresh.

### Phase 8 — Manual runs and report (Opus with the user)

On the user's computer, with Chrome and the server running:

| Set | Points |
|---|---|
| Larimer compact **and** inclusive | 1. Old Town Fort Collins; 2. a suburban subdivision (e.g. south-east Fort Collins near Harmony/Ziegler); 3. a trail-heavy area (Spring Creek Trail at Lemay); 4. a rural edge (Bellvue or Masonville); 5. downtown Loveland |
| Statewide | Denver Union Station; Grand Junction downtown; plus point 1 again to check it matches the Larimer files |

- Each point is run with default settings, then again with
  `--mercator-roundtrip`. A third run with `--short-pages 500` is optional.
- For each run, record: requests, pages, features, edges after the pedestrian
  rules, load time, walkshed time, and area at 5/10/15 minutes.
- Where a tile release from the same build exists, run the tile source at the
  same points and report the difference in area and the reason for any
  difference over 1 %.
- Report: `docs/local-featureserver-report.md`, with Pass / Fail / Not run
  tables, exact commands and observations.

---

## 4. Field mapping (from the statewide compact write-up, 2026-11-30)

Source: read-only inspection of the statewide compact file (2,302,735 edges).
The engine reads exactly `highway, foot, name, sidewalk, footway, wayId`
(`buildGraph`), and the file holds raw OpenStreetMap tags, so most fields pass
straight through.

| GeoPackage field | Engine property | Rule | Used? |
|---|---|---|---|
| `highway` | `highway` | Copied as is (never NULL). | yes |
| — | `foot` | Always `"yes"`. Every line already passed the network's pedestrian rules, and the data says trunk/primary lines are walkable. The FLM tile reader does the same (`walk-tiles.js` sets `foot: "yes"`), so the two sources agree. Without this, the engine would block 15,441 `trunk`/`trunk_link` lines. | yes |
| `name` | `name` | NULL → `""` | yes |
| `sidewalk` | `sidewalk` | NULL → `""` (unknown). Copied as is. | yes |
| `footway` | `footway` | NULL → `""`. Copied as is (`sidewalk`, `crossing`, …). | yes |
| `way_id` | `wayId` | `Number(way_id)`: real OSM way IDs (≤ 11 digits, safe integers), so street exclusions match the OpenStreetMap source (D10). Not a whole number → page rejected. | yes |
| `fid` | `fsId`, and the ID used for paging | object-ID field | yes |
| `from_node_id` / `to_node_id` | check only | D8 result: coordinate joining matched node IDs exactly, raw and after the round trip (Denver 18,747 edges, Grand Junction 10,313; 0 splits, merges or false joins). `nodeIds: false`. The converter still counts splits and merges in each download and reports them in the status text, so a near-duplicate node elsewhere is visible. | check |
| `direction` | — | `both` on every row; ignored | no |
| `length_ft` | — | Ignored, like other sources. Geometry length is up to 13 % shorter on simplified curves (99th percentile 1.6 %), so walksheds are very slightly generous. Noted in the report. | no |
| `segment_id`, `sidewalk_left/right/both`, `access`, `crossing`, `oneway*`, the other OSM tag columns, `source_*` | — | ignored | no |

Geometry: GeoPackage header flags `0x03` (little-endian, envelope type 1),
2D LineString WKB. The fixture still covers the other encodings.

**Any correctly prepared file must work** (user, 2026-11-30): the source is
not tied to one file. The preset therefore splits fields into:

- **Required:** `highway`. If the layer metadata lacks it, the source stops with
  `Local FeatureServer download failed: service lacks field "highway"`.
- **Optional, used when present:** `name`, `sidewalk`, `footway` (absent →
  `""`, meaning unknown); `way_id` (absent or not a whole number →
  `3e10 + objectId`, D10); `from_node_id`/`to_node_id` (absent → the split and
  merge counts are skipped, and the status says so).
- `outFields` asks only for the fields that the layer metadata lists, so a
  file without an optional column never causes an `Invalid field` error.

Phase 8 uses whichever prepared files the user picks; the brief's file list is
an example, not a requirement. No tile release exists, so the tile comparison
is reported as not run.

## Progress log

- 2026-11-30: Phase 8 closed by the user: their manual testing with the real GeoPackages was satisfactory. Not run: the scripted per-point measurements, the compact vs inclusive comparison and the FLM Walk Tiles comparison (no matching tile release). Plan archived.

- 2026-11-30: Phases 1–7 done.
  - P1 fixture generator: Haiku, accepted first pass.
  - P2 server: Sonnet, accepted. Opus fix: R-tree query forced as the outer loop (CROSS JOIN).
  - P3 server tests: Haiku, 20/20 first pass.
  - P4 pure engine: Haiku (xhigh), every golden value matched the card first pass.
  - P5 source and dialog: Sonnet, accepted. Request errors say "page n" without "box k".
  - P6 engine wiring and docs: Opus. Also edited `walk-tiles-source.js` (tiles pause for this source, and choosing tiles turns it off), which the plan had not listed.
  - P7 browser test: Haiku, 14/14 (the failure check split into three modes).
  - Hand-off for Phase 8: start the server with `py -3 tools\featureserver\gpkg_featureserver.py "<gpkg>" --port 8085`, paste the layer URL in Add Data → Local FeatureServer, Use. Per-load numbers: `App.featureServerLastStats()` in the browser console, plus the server's request log.
  - Not run: the `code-review` skill. Gates were the re-run "Done when" commands plus reading key code.
  - The `point-icons` browser test failed once during P4 and passed on rerun; it is unrelated to this work and possibly flaky.

- 2026-11-30: Source must accept any correctly prepared file; required/optional field split added to §4.
- 2026-11-30: Phase 0 done from the local agent's write-up of the statewide compact file (§4). Probe script dropped. Field mapping and `nodeIds: false` fixed.
- 2026-11-30: C1, C2, C3 approved by the user. Phase 0 evidence to come from a write-up by an agent on the user's computer (request text in the session), in place of the probe script.
