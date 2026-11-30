// js/core/road-network.js
// Offline road network: Overpass download/file import → graph → Dijkstra
// (driving route snapping, walk floods). Graph weights are km.
// Invariant: every graph change goes through rebuildNetwork() (one epoch bump).
// Depends on: App.map, App.setStatus, turf (CDN), window.ConnectorGraph,
//             window.WalkCost (optional — crossing penalties), App.networkStore.
// Exports: see "Expose on App namespace" at the bottom.
// Detail: docs/reference/road-network.md

(function () {
  "use strict";
  var App = window.App;

  var OVERPASS_URL = "https://overpass-api.de/api/interpreter";
  var SNAP_MAX_KM = 0.5; // max snap distance to road network (500 m)
  var DOWNLOAD_EXPAND = 1.5;     // grow the map view by this factor (each side) before downloading roads
  var MAX_AREA_WARN_KM2 = 2000;  // warn before downloading an expanded area larger than this (~a large county)
  var RDL_SRC = "road-dl-area";       // map source for the downloaded-area outline
  var RDL_LAYER = "road-dl-area-line"; // map layer for the downloaded-area outline
  // A restored network younger than this is reported like any other load; an
  // older one additionally tells the user to re-download. OSM street geometry
  // does not meaningfully move in two days, so nagging below this would be noise.
  var NET_CACHE_FRESH_MS = 48 * 60 * 60 * 1000;

  // ---- Private state ----

  var _roadGeoJSON = null;  // raw GeoJSON FeatureCollection (for export)
  var _graph = null;        // Map<nodeKey, [{node, weight, coords}]>
  var _segmentIndex = null; // Array of {startKey, endKey, startCoord, endCoord, pedBlocked, carBlocked, kind} per segment
  var _segGrid = null;      // Map<"gx,gy", int[]> of _segmentIndex indices — snap acceleration, see buildSegGrid()
  var _nodeTier = null;     // Map<nodeKey, "major"|"minor"> — crossing-penalty tier per intersection node, see buildNodeTierMap()
  var _featureCount = 0;
  var _networkEpoch = 0;    // bumped on every (re)build/clear — lets caches (e.g. walkshed) invalidate
  var _downloadedBboxPolygon = null; // turf Polygon of the last Overpass download extent (for the on-map outline)
  var _tileRelease = "";   // release id when the live network was built from FLM walk tiles, else ""
  var _lastTileError = ""; // user text of the last failed tile load, "" after a success
  var _tileCells = null;  // lookup "col_row" -> true of the cells the live tile load asked for; null for every other network
  var _networkSource = null; // "overpass" | "file" | "walk-tiles" | "cdot" | null — where the live network came from
  var _loadedBoxes = null;  // [[w,s,e,n], ...] the boxes a piecewise load (CDOT, or OpenStreetMap by point) asked for; null otherwise
  var _cdotLayers = "";   // layersKey of the live CDOT network
  var _lastCdotError = "";
  var _fsKey = "";        // App.featureServerSource.key() of the live Local FeatureServer network
  var _lastFsError = "";
  var _lastFsStats = null;
  // Where a load's time went, for measuring whether prefetching streets pays
  // off: {downloadMs (null when the load downloaded nothing), buildMs}.
  var _lastTimings = null;
  var _pendingDownloadMs = null; // {requests, pages, features, ms, ...} of the last successful Local FeatureServer load

  // ---- Network Connectors overlay state ----
  // Plain geometry only — never reads App.lines or attributes (network-connectors.js
  // translates). Preserved across a base-network reload so the overlay re-applies.
  var _connectors = [];        // [{ id, coords: [[lng,lat], ...] }]
  var _connectorOpts = {};     // { snapToleranceKm }
  var _lastOverlayReport = null; // last applyConnectorOverlay() result, returned by setNetworkConnectors()

  // ---- Manual street exclusion state ----
  // Set<wayId>; sole write path is App.setExcludedWays(). Read inside
  // buildGraph(), so exclusions re-apply automatically after a re-download.
  var _excludedWays = new Set();

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1048576) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / 1048576).toFixed(1) + " MB";
  }

  // 6-decimal key; connector-graph.js uses the same quantum to detect shared nodes.
  function nodeKey(coord) {
    return coord[0].toFixed(6) + "," + coord[1].toFixed(6);
  }

  function keyToCoord(key) {
    var parts = key.split(",");
    return [parseFloat(parts[0]), parseFloat(parts[1])];
  }

  // ---- Pedestrian / vehicle traversability by OSM highway class ----
  // The offline network is shared by two consumers: the driving route-snapper
  // (findLocalRoute) and the walking isochrone (computeWalkshed). Each edge and
  // segment is tagged with pedBlocked / carBlocked so each consumer traverses
  // only the classes appropriate to its mode — one download, two interpretations.

  // Classes a pedestrian may not use: limited-access highways and their ramps.
  var PED_FORBIDDEN_HWY = {
    motorway: 1, trunk: 1, motorway_link: 1, trunk_link: 1
  };
  // Pedestrian/bike-only classes a car may not use.
  var CAR_FORBIDDEN_HWY = {
    footway: 1, path: 1, steps: 1, pedestrian: 1, cycleway: 1
  };

  // An explicit foot=* tag overrides the class default in both directions
  // (e.g. a trunk road signed foot=yes is walkable; a service road foot=no is not).
  function isPedForbidden(hwy, foot) {
    if (foot === "yes" || foot === "designated" || foot === "permissive") return false;
    if (foot === "no") return true;
    return !!PED_FORBIDDEN_HWY[hwy];
  }

  function isCarForbidden(hwy) {
    return !!CAR_FORBIDDEN_HWY[hwy];
  }

  // ---- Graph construction ----

  // Pushes a bidirectional edge; used by buildGraph() and applyConnectorOverlay().
  function addGraphEdge(graph, fromKey, toKey, weight, coordPair, pedBlocked, carBlocked, hwy) {
    hwy = hwy || "";
    if (!graph.has(fromKey)) graph.set(fromKey, []);
    graph.get(fromKey).push({ node: toKey, weight: weight, coords: coordPair, pedBlocked: pedBlocked, carBlocked: carBlocked, hwy: hwy });
    if (!graph.has(toKey)) graph.set(toKey, []);
    graph.get(toKey).push({ node: fromKey, weight: weight, coords: coordPair.slice().reverse(), pedBlocked: pedBlocked, carBlocked: carBlocked, hwy: hwy });
  }

  // Crossing-penalty tier per intersection node. A node's adjacency-list length
  // equals its incident segment count (each segment contributes one directed
  // edge to each endpoint's array) — the count WalkCost.nodeTier() needs.
  // No-penalty nodes are omitted rather than stored as null.
  function buildNodeTierMap(graph) {
    var map = new Map();
    if (!graph || typeof window.WalkCost === "undefined") return map;
    graph.forEach(function (edges, key) {
      var hwyList = edges.map(function (e) { return e.hwy || ""; });
      var tier = window.WalkCost.nodeTier(hwyList);
      if (tier) map.set(key, tier);
    });
    return map;
  }

  // Removes the first edge fromKey -> toKey from _graph, so a split/welded base
  // segment's replacement edges are the only path through that point.
  function removeGraphEdge(fromKey, toKey) {
    var edges = _graph.get(fromKey);
    if (!edges) return;
    for (var i = 0; i < edges.length; i++) {
      if (edges[i].node === toKey) { edges.splice(i, 1); break; }
    }
  }

  function buildGraph(geojson) {
    var graph = new Map();
    var segments = [];
    var features = geojson.features || [];

    var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;

    for (var i = 0; i < features.length; i++) {
      var f = features[i];
      var geom = f.geometry;
      if (!geom) continue;

      // Imported networks may lack a highway/foot tag — unknown classes are
      // traversable by both modes so legacy road-network files still route.
      var props = f.properties || {};
      var hwy = props.highway || "";
      // Sidewalk fields go on segments only, never on graph edges (hot path:
      // hundreds of thousands of edges). Legacy imports lack them.
      var sidewalk = props.sidewalk || "";
      var footway = props.footway || "";
      var wayId = props.wayId != null ? props.wayId : null;
      // For the walk-network hover tooltip.
      var name = props.name || "";
      // A user-excluded way is pedBlocked like motorway/trunk, but userExcluded
      // is kept separately so getWalkNetworkSegments() and connector-graph.js's
      // weld guard can tell "blocked by the user" from "blocked by class".
      // carBlocked is untouched: exclusion never affects driving.
      var userExcluded = !!(wayId != null && _excludedWays.has(wayId));
      var pedBlocked = isPedForbidden(hwy, props.foot) || userExcluded;
      var carBlocked = isCarForbidden(hwy);

      var coordArrays = [];
      if (geom.type === "LineString" && geom.coordinates && geom.coordinates.length >= 2) {
        coordArrays.push(geom.coordinates);
      } else if (geom.type === "MultiLineString" && geom.coordinates) {
        for (var m = 0; m < geom.coordinates.length; m++) {
          if (geom.coordinates[m].length >= 2) coordArrays.push(geom.coordinates[m]);
        }
      }

      for (var a = 0; a < coordArrays.length; a++) {
        var coords = coordArrays[a];
        for (var j = 0; j < coords.length - 1; j++) {
          var c1 = coords[j];
          var c2 = coords[j + 1];
          var k1 = nodeKey(c1);
          var k2 = nodeKey(c2);
          var dist = turf.distance(turf.point(c1), turf.point(c2), { units: "kilometers" });
          addGraphEdge(graph, k1, k2, dist, [c1, c2], pedBlocked, carBlocked, hwy);
          segments.push({
            startKey: k1,
            endKey: k2,
            startCoord: c1,
            endCoord: c2,
            pedBlocked: pedBlocked,
            carBlocked: carBlocked,
            hwy: hwy,
            sidewalk: sidewalk,
            footway: footway,
            wayId: wayId,
            userExcluded: userExcluded,
            name: name,
            kind: "base"
          });

          if (c1[0] < minLng) minLng = c1[0]; if (c1[0] > maxLng) maxLng = c1[0];
          if (c1[1] < minLat) minLat = c1[1]; if (c1[1] > maxLat) maxLat = c1[1];
          if (c2[0] < minLng) minLng = c2[0]; if (c2[0] > maxLng) maxLng = c2[0];
          if (c2[1] < minLat) minLat = c2[1]; if (c2[1] > maxLat) maxLat = c2[1];
        }
      }
    }

    _graph = graph;
    _segmentIndex = segments;
    _segGrid = buildSegGrid(segments, minLat, maxLat, minLng, maxLng);
    _nodeTier = buildNodeTierMap(_graph);
    _featureCount = features.length;
  }

  // Single choke point for every base load, connector change and exclusion
  // change: rebuild, re-apply the overlay, bump the epoch exactly once.
  // Connectors are never merged into _roadGeoJSON, so they survive a wholesale
  // base replacement. Does NOT refresh map sources — callers also call updateUI().
  function rebuildNetwork() {
    var t0 = Date.now();
    if (_roadGeoJSON) buildGraph(_roadGeoJSON);
    applyConnectorOverlay();
    _networkEpoch++;
    _lastTimings = { downloadMs: _pendingDownloadMs, buildMs: Date.now() - t0 };
    _pendingDownloadMs = null;
  }

  // ---- Network Connectors overlay ----
  // Welds/splits _connectors into the freshly built base graph. Runs before the
  // epoch bump in rebuildNetwork(), so epoch-keyed consumers see one atomic update.
  function applyConnectorOverlay() {
    if (!_graph || !_segmentIndex) {
      _lastOverlayReport = { reason: "no-base-network" };
      return;
    }
    if (!_connectors.length) {
      _lastOverlayReport = { addEdges: 0, removeSegIds: 0, joins: [], orphans: [] };
      return;
    }

    var candidates = collectCandidateSegments(_connectors);
    var snapToleranceKm = (_connectorOpts && _connectorOpts.snapToleranceKm) || 0;
    var result = window.ConnectorGraph.planarizeConnectors(_connectors, candidates, {
      snapToleranceKm: snapToleranceKm,
      weldVertices: true,
      splitCrossings: true
    });

    // Split/welded base segments are replaced entirely by result.addEdges.
    // removeSegIds arrive as strings (Object.keys in connector-graph.js); the
    // index filter below compares numbers, so convert or nothing is removed.
    var removeSet = new Set(result.removeSegIds.map(Number));
    removeSet.forEach(function (idx) {
      var seg = _segmentIndex[idx];
      if (!seg) return;
      removeGraphEdge(seg.startKey, seg.endKey);
      removeGraphEdge(seg.endKey, seg.startKey);
    });

    var newSegmentIndex = [];
    var minLat = Infinity, maxLat = -Infinity, minLng = Infinity, maxLng = -Infinity;
    function trackBbox(c) {
      if (c[0] < minLng) minLng = c[0]; if (c[0] > maxLng) maxLng = c[0];
      if (c[1] < minLat) minLat = c[1]; if (c[1] > maxLat) maxLat = c[1];
    }
    for (var i = 0; i < _segmentIndex.length; i++) {
      if (removeSet.has(i)) continue;
      var kept = _segmentIndex[i];
      newSegmentIndex.push(kept);
      trackBbox(kept.startCoord); trackBbox(kept.endCoord);
    }

    // Connector edges are walk-only (carBlocked) — they must never affect driving.
    for (var e = 0; e < result.addEdges.length; e++) {
      var edge = result.addEdges[e];
      var a = edge.coords[0], b = edge.coords[1];
      var ka = nodeKey(a), kb = nodeKey(b);
      var distKm = turf.distance(turf.point(a), turf.point(b), { units: "kilometers" });
      addGraphEdge(_graph, ka, kb, distKm, [a, b], false, true);
      newSegmentIndex.push({
        startKey: ka, endKey: kb, startCoord: a, endCoord: b,
        pedBlocked: false, carBlocked: true, kind: "connector"
      });
      trackBbox(a); trackBbox(b);
    }

    _segmentIndex = newSegmentIndex;
    _segGrid = buildSegGrid(_segmentIndex, minLat, maxLat, minLng, maxLng);
    _nodeTier = buildNodeTierMap(_graph);

    _lastOverlayReport = {
      addEdges: result.addEdges.length,
      removeSegIds: result.removeSegIds.length,
      joins: result.joins,
      orphans: result.orphans
    };
  }

  // Base segments near the connectors: each connector sub-segment's cell range,
  // expanded by 1 cell so an endpoint near a cell boundary still finds
  // neighbors across it. Deduped by segment index.
  function collectCandidateSegments(connectors) {
    var idxSet = new Set();
    for (var ci = 0; ci < connectors.length; ci++) {
      var coords = connectors[ci].coords;
      for (var j = 0; j < coords.length - 1; j++) {
        var cellA = gridCellOf(coords[j][0], coords[j][1]);
        var cellB = gridCellOf(coords[j + 1][0], coords[j + 1][1]);
        var gxMin = Math.min(cellA[0], cellB[0]) - 1, gxMax = Math.max(cellA[0], cellB[0]) + 1;
        var gyMin = Math.min(cellA[1], cellB[1]) - 1, gyMax = Math.max(cellA[1], cellB[1]) + 1;
        for (var gx = gxMin; gx <= gxMax; gx++) {
          for (var gy = gyMin; gy <= gyMax; gy++) {
            var bucket = _segGrid.get(gridKey(gx, gy));
            if (!bucket) continue;
            for (var bi = 0; bi < bucket.length; bi++) idxSet.add(bucket[bi]);
          }
        }
      }
    }
    var candidates = [];
    idxSet.forEach(function (idx) {
      var seg = _segmentIndex[idx];
      // userExcluded lets connectors still weld to user-excluded streets while
      // real motorways/trunks stay rejected (see connector-graph.js).
      candidates.push({ segId: idx, coords: [seg.startCoord, seg.endCoord], pedBlocked: seg.pedBlocked, userExcluded: !!seg.userExcluded });
    });
    return candidates;
  }

  // ---- Spatial grid over segments (snap acceleration) ----
  // A whole-network turf scan per snap cost 1-3 s/call on city networks (the
  // real Transit Travelshed bottleneck). ~0.5 km cells (= SNAP_MAX_KM) let
  // snapToNetwork query only nearby segments. Cell size must stay >= SNAP_MAX_KM.

  // Cell size in degrees, derived from the network's own bbox mid-latitude so
  // a cell is close to a real 0.5 km square regardless of where the network
  // is (longitude degrees shrink toward the poles; latitude degrees don't).
  var _gridLatDeg = 0.5 / 110.574;
  var _gridLngDeg = 0.5 / 111.32; // recomputed per network from mid-latitude below

  function gridCellOf(lng, lat) {
    return [Math.floor(lng / _gridLngDeg), Math.floor(lat / _gridLatDeg)];
  }

  function gridKey(gx, gy) { return gx + "," + gy; }

  function buildSegGrid(segments, minLat, maxLat, minLng, maxLng) {
    var grid = new Map();
    if (!segments.length) return grid;

    var midLat = (minLat + maxLat) / 2;
    _gridLatDeg = 0.5 / 110.574;
    _gridLngDeg = 0.5 / (111.32 * Math.cos(midLat * Math.PI / 180));

    for (var i = 0; i < segments.length; i++) {
      var seg = segments[i];
      var lngA = seg.startCoord[0], latA = seg.startCoord[1];
      var lngB = seg.endCoord[0], latB = seg.endCoord[1];
      var cellA = gridCellOf(lngA, latA);
      var cellB = gridCellOf(lngB, latB);
      var gxMin = Math.min(cellA[0], cellB[0]), gxMax = Math.max(cellA[0], cellB[0]);
      var gyMin = Math.min(cellA[1], cellB[1]), gyMax = Math.max(cellA[1], cellB[1]);

      for (var gx = gxMin; gx <= gxMax; gx++) {
        for (var gy = gyMin; gy <= gyMax; gy++) {
          var key = gridKey(gx, gy);
          var bucket = grid.get(key);
          if (!bucket) { bucket = []; grid.set(key, bucket); }
          bucket.push(i);
        }
      }
    }
    return grid;
  }

  // ---- Snap to network ----

  // Nearest point on segment A-B to the query point, all in local km space
  // (equirectangular projection around the query point — accurate at the
  // sub-km scale SNAP_MAX_KM operates at, with no turf feature allocation).
  // The query point is the local origin (0,0), so the standard point-segment
  // projection formula collapses to just A/B/t. Returns { distKm, lng, lat }.
  function nearestOnSegmentKm(queryLng, queryLat, kmPerDegLng, kmPerDegLat, aLng, aLat, bLng, bLat) {
    var ax = (aLng - queryLng) * kmPerDegLng, ay = (aLat - queryLat) * kmPerDegLat;
    var bx = (bLng - queryLng) * kmPerDegLng, by = (bLat - queryLat) * kmPerDegLat;
    var dx = bx - ax, dy = by - ay;
    var t;
    if (dx === 0 && dy === 0) {
      t = 0;
    } else {
      t = -(ax * dx + ay * dy) / (dx * dx + dy * dy);
      if (t < 0) t = 0; else if (t > 1) t = 1;
    }
    var nx = ax + t * dx, ny = ay + t * dy;
    return {
      distKm: Math.sqrt(nx * nx + ny * ny),
      lng: queryLng + nx / kmPerDegLng,
      lat: queryLat + ny / kmPerDegLat
    };
  }

  //   mode: "walk" | "drive" | undefined — snap only to segments that mode can
  //   traverse; undefined = all segments.
  // Queries the 3x3 cell neighborhood, which always covers the SNAP_MAX_KM
  // radius (anything beyond one cell is >= SNAP_MAX_KM away), so results
  // match a full scan.
  function snapToNetwork(lngLat, mode) {
    if (!_segmentIndex || _segmentIndex.length === 0 || !_segGrid) return null;

    var blockedField = null;
    if (mode === "walk") blockedField = "pedBlocked";
    else if (mode === "drive") blockedField = "carBlocked";

    var queryLng = lngLat[0], queryLat = lngLat[1];
    var kmPerDegLat = 110.574;
    var kmPerDegLng = 111.32 * Math.cos(queryLat * Math.PI / 180);

    var cell = gridCellOf(queryLng, queryLat);
    var gx0 = cell[0], gy0 = cell[1];

    var seen = new Set(); // a segment can span multiple cells; dedupe
    var bestDist = Infinity;
    var bestSeg = null;
    var bestLng = null, bestLat = null;

    for (var gx = gx0 - 1; gx <= gx0 + 1; gx++) {
      for (var gy = gy0 - 1; gy <= gy0 + 1; gy++) {
        var bucket = _segGrid.get(gridKey(gx, gy));
        if (!bucket) continue;
        for (var bi = 0; bi < bucket.length; bi++) {
          var idx = bucket[bi];
          if (seen.has(idx)) continue;
          seen.add(idx);

          var seg = _segmentIndex[idx];
          if (blockedField && seg[blockedField]) continue; // skip segments this mode can't use

          var np = nearestOnSegmentKm(queryLng, queryLat, kmPerDegLng, kmPerDegLat,
            seg.startCoord[0], seg.startCoord[1], seg.endCoord[0], seg.endCoord[1]);
          if (np.distKm < bestDist) {
            bestDist = np.distKm;
            bestSeg = seg;
            bestLng = np.lng;
            bestLat = np.lat;
          }
        }
      }
    }

    if (!bestSeg || bestDist > SNAP_MAX_KM) return null;

    var snappedCoord = [bestLng, bestLat];

    return {
      coord: snappedCoord,
      key: nodeKey(snappedCoord),
      segStartKey: bestSeg.startKey,
      segEndKey: bestSeg.endKey,
      segStartCoord: bestSeg.startCoord,
      segEndCoord: bestSeg.endCoord,
      dist: bestDist
    };
  }

  // ---- Dijkstra shortest path ----

  function MinHeap() {
    this.data = [];
  }
  MinHeap.prototype.push = function (item) {
    this.data.push(item);
    this._bubbleUp(this.data.length - 1);
  };
  MinHeap.prototype.pop = function () {
    var top = this.data[0];
    var last = this.data.pop();
    if (this.data.length > 0) {
      this.data[0] = last;
      this._sinkDown(0);
    }
    return top;
  };
  MinHeap.prototype.size = function () { return this.data.length; };
  MinHeap.prototype._bubbleUp = function (i) {
    while (i > 0) {
      var parent = (i - 1) >> 1;
      if (this.data[i].dist < this.data[parent].dist) {
        var tmp = this.data[i]; this.data[i] = this.data[parent]; this.data[parent] = tmp;
        i = parent;
      } else break;
    }
  };
  MinHeap.prototype._sinkDown = function (i) {
    var n = this.data.length;
    while (true) {
      var left = 2 * i + 1, right = 2 * i + 2, smallest = i;
      if (left < n && this.data[left].dist < this.data[smallest].dist) smallest = left;
      if (right < n && this.data[right].dist < this.data[smallest].dist) smallest = right;
      if (smallest === i) break;
      var tmp = this.data[i]; this.data[i] = this.data[smallest]; this.data[smallest] = tmp;
      i = smallest;
    }
  };

  function dijkstra(startKey, endKey) {
    if (!_graph || !_graph.has(startKey) || !_graph.has(endKey)) return null;
    if (startKey === endKey) return [keyToCoord(startKey)];

    var dist = new Map();
    var prev = new Map();
    var heap = new MinHeap();

    dist.set(startKey, 0);
    heap.push({ node: startKey, dist: 0 });

    while (heap.size() > 0) {
      var current = heap.pop();
      if (current.dist > (dist.get(current.node) || Infinity)) continue;
      if (current.node === endKey) break;

      var neighbors = _graph.get(current.node);
      if (!neighbors) continue;

      for (var i = 0; i < neighbors.length; i++) {
        var nb = neighbors[i];
        if (nb.carBlocked) continue; // driving router never routes over pedestrian-only ways
        var newDist = current.dist + nb.weight;
        if (newDist < (dist.get(nb.node) || Infinity)) {
          dist.set(nb.node, newDist);
          prev.set(nb.node, { from: current.node, coords: nb.coords });
          heap.push({ node: nb.node, dist: newDist });
        }
      }
    }

    if (!prev.has(endKey) && startKey !== endKey) return null;

    // Reconstruct path
    var path = [];
    var cur = endKey;
    while (cur !== startKey) {
      var step = prev.get(cur);
      if (!step) return null;
      path.unshift(keyToCoord(cur));
      cur = step.from;
    }
    path.unshift(keyToCoord(startKey));
    return path;
  }

  // ---- Public route finder ----

  function findLocalRoute(waypoints) {
    if (!_graph || waypoints.length < 2) return null;

    // Snap nodes are injected temporarily and removed in `finally`.
    var tempEdges = [];

    function injectSnapNode(snap) {
      var k = snap.key;
      if (_graph.has(k)) return; // already a real node

      _graph.set(k, []);

      var d1 = turf.distance(turf.point(snap.coord), turf.point(snap.segStartCoord), { units: "kilometers" });
      var d2 = turf.distance(turf.point(snap.coord), turf.point(snap.segEndCoord), { units: "kilometers" });

      _graph.get(k).push({ node: snap.segStartKey, weight: d1, coords: [snap.coord, snap.segStartCoord] });
      _graph.get(k).push({ node: snap.segEndKey, weight: d2, coords: [snap.coord, snap.segEndCoord] });

      if (_graph.has(snap.segStartKey)) {
        _graph.get(snap.segStartKey).push({ node: k, weight: d1, coords: [snap.segStartCoord, snap.coord] });
        tempEdges.push({ mapKey: snap.segStartKey, node: k });
      }
      if (_graph.has(snap.segEndKey)) {
        _graph.get(snap.segEndKey).push({ node: k, weight: d2, coords: [snap.segEndCoord, snap.coord] });
        tempEdges.push({ mapKey: snap.segEndKey, node: k });
      }

      tempEdges.push({ mapKey: k, isNew: true });
    }

    function cleanupTempNodes() {
      for (var i = 0; i < tempEdges.length; i++) {
        var te = tempEdges[i];
        if (te.isNew) {
          _graph.delete(te.mapKey);
        } else {
          var edges = _graph.get(te.mapKey);
          if (edges) {
            for (var j = edges.length - 1; j >= 0; j--) {
              if (edges[j].node === te.node) { edges.splice(j, 1); break; }
            }
          }
        }
      }
    }

    var allCoords = [];

    try {
      for (var i = 0; i < waypoints.length - 1; i++) {
        var fromWp = waypoints[i];
        var toWp = waypoints[i + 1];

        var snapFrom = snapToNetwork(fromWp, "drive");
        var snapTo = snapToNetwork(toWp, "drive");

        if (!snapFrom || !snapTo) return null; // waypoint outside network coverage

        injectSnapNode(snapFrom);
        injectSnapNode(snapTo);

        var path = dijkstra(snapFrom.key, snapTo.key);
        if (!path || path.length < 2) return null; // no route found

        if (allCoords.length > 0) {
          path = path.slice(1); // junction point already appended by the previous leg
        }
        allCoords = allCoords.concat(path);
      }
    } finally {
      cleanupTempNodes();
    }

    return allCoords.length >= 2 ? allCoords : null;
  }

  // ---- Overpass download ----

  // Streamed Overpass fetch + graph build for a caller-supplied extent.
  //   bounds        : { s, w, n, e } — Overpass query bbox (south, west, north, east)
  //   extentPolygon : Feature<Polygon> — recorded as the downloaded extent (drives
  //                   the on-map outline and App.getRoadDownloadExtent()).
  //   boxes         : optional [[w,s,e,n], ...]; when given, one query statement per box replaces bounds
  // REPLACES the loaded network wholesale and bumps _networkEpoch via
  // rebuildNetwork(), so epoch-keyed module caches invalidate. Returns Promise<boolean>.
  async function fetchNetworkForBounds(bounds, extentPolygon, boxes) {
    var piecewise = Array.isArray(boxes) && boxes.length > 0;
    // Guard against very large downloads. Overpass file size is unknowable up front,
    // so gate on the extent area (km\u00b2): warn and let the user cancel above the threshold.
    var areaKm2 = 0;
    if (piecewise) {
      for (var bi = 0; bi < boxes.length; bi++) areaKm2 += turf.area(turf.bboxPolygon(boxes[bi])) / 1e6;
    } else {
      areaKm2 = turf.area(extentPolygon) / 1e6;
    }
    if (areaKm2 > MAX_AREA_WARN_KM2) {
      var proceed = window.confirm(
        "This will download roads for ~" + Math.round(areaKm2).toLocaleString() + " km\u00b2.\n\n" +
        "That may be a large, slow download and Overpass can time out on very big areas. Continue?");
      if (!proceed) {
        App.setStatus("Road network download cancelled");
        return false;
      }
    }

    // Vehicle roads AND pedestrian-only ways, so walksheds follow real walking
    // connections; buildGraph() tags each class pedBlocked/carBlocked.
    var wayFilter = 'way["highway"~"^(motorway|trunk|primary|secondary|tertiary|' +
      'residential|unclassified|service|motorway_link|trunk_link|' +
      'primary_link|secondary_link|tertiary_link|' +
      'living_street|pedestrian|footway|path|steps|cycleway)$"]';
    // One statement per box inside one union: Overpass returns a way once even
    // when two boxes both contain it.
    var parts = (piecewise ? boxes : [[bounds.w, bounds.s, bounds.e, bounds.n]]).map(function (b) {
      return wayFilter + '(' + clampLat(b[1]) + ',' + b[0] + ',' + clampLat(b[3]) + ',' + b[2] + ');';
    });
    var query = '[out:json][timeout:60];(' + parts.join('') + ');out geom;';

    App.setStatus("Downloading road network\u2026");

    try {
      var resp = await fetch(OVERPASS_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: "data=" + encodeURIComponent(query)
      });

      if (!resp.ok) throw new Error("Overpass API error: " + resp.status);

      // Streamed to report download progress.
      var contentLength = parseInt(resp.headers.get("Content-Length") || "0", 10);
      var reader = resp.body.getReader();
      var receivedBytes = 0;
      var chunks = [];
      var lastUpdate = 0;

      while (true) {
        var result = await reader.read();
        if (result.done) break;
        chunks.push(result.value);
        receivedBytes += result.value.length;

        var now = Date.now();
        if (now - lastUpdate > 200) {
          lastUpdate = now;
          var msg = "Downloading road network\u2026 " + formatBytes(receivedBytes);
          if (contentLength > 0) {
            msg += " / " + formatBytes(contentLength) +
              " (" + Math.round((receivedBytes / contentLength) * 100) + "%)";
          }
          App.setStatus(msg);
        }
      }

      App.setStatus("Parsing road network (" + formatBytes(receivedBytes) + ")\u2026");
      var combined = new Uint8Array(receivedBytes);
      var offset = 0;
      for (var c = 0; c < chunks.length; c++) {
        combined.set(chunks[c], offset);
        offset += chunks[c].length;
      }
      var data = JSON.parse(new TextDecoder().decode(combined));
      var elements = data.elements || [];

      if (elements.length === 0) {
        App.setStatus("No roads found in this area");
        return false;
      }

      var features = [];
      for (var i = 0; i < elements.length; i++) {
        var el = elements[i];
        if (el.type !== "way" || !el.geometry || el.geometry.length < 2) continue;
        var coords = el.geometry.map(function (g) { return [g.lon, g.lat]; });
        features.push({
          type: "Feature",
          properties: {
            highway: (el.tags || {}).highway || "",
            name: (el.tags || {}).name || "",
            oneway: (el.tags || {}).oneway || "",
            foot: (el.tags || {}).foot || "",
            // `out geom;` already returns every tag and the id — parse-side only.
            sidewalk: (el.tags || {}).sidewalk || "",
            footway: (el.tags || {}).footway || "",
            crossing: (el.tags || {}).crossing || "",
            wayId: el.id
          },
          geometry: { type: "LineString", coordinates: coords }
        });

        // Yield every 500 elements to keep the UI responsive.
        if (i % 500 === 0 && i > 0) {
          App.setStatus("Building routing graph (" +
            (i + 1).toLocaleString() + " / " + elements.length.toLocaleString() + " ways)\u2026");
          await new Promise(function (r) { setTimeout(r, 0); });
        }
      }

      var geojson = { type: "FeatureCollection", features: features };

      _roadGeoJSON = geojson;
      rebuildNetwork();
      _downloadedBboxPolygon = piecewise ? boxesOutline(boxes) : extentPolygon; // on-map outline
      _tileRelease = "";
      _tileCells = null;
      _networkSource = "overpass";
      _loadedBoxes = piecewise ? boxes.map(function (b) { return b.slice(); }) : null;
      _cdotLayers = "";
      _fsKey = "";

      updateUI(true);
      // A piecewise download must never be area-matched (it would claim the gap
      // between points), so it is stored under a non-"bbox:" id.
      if (piecewise) {
        persistNetwork("osm-boxes:" + extentCacheId(extentPolygon).slice(5), "overpass", "", null, _loadedBoxes);
      } else {
        persistNetwork(extentCacheId(extentPolygon), "overpass", "");
      }
      App.setStatus(_featureCount.toLocaleString() + " road segments loaded \u2014 local routing enabled");
      return true;
    } catch (e) {
      App.setStatus("Road network download failed: " + (e.message || e));
      return false;
    }
  }

  async function fetchRoadNetwork() {
    if (!App.map) return;

    var btn = document.getElementById("road-net-download");
    if (btn) btn.disabled = true;

    try {
      // Expand the view by DOWNLOAD_EXPAND about its centroid so routes/walksheds
      // near the visible edge don't hit missing streets.
      var b = App.map.getBounds();
      var viewPoly = turf.bboxPolygon([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
      var scaled = turf.transformScale(viewPoly, DOWNLOAD_EXPAND);
      var eb = turf.bbox(scaled); // [west, south, east, north]
      var west = eb[0], south = clampLat(eb[1]), east = eb[2], north = clampLat(eb[3]);

      await fetchNetworkForBounds({ s: south, w: west, n: north, e: east }, scaled);
    } finally {
      if (btn) btn.disabled = false;
    }
  }

  function tileSourceActive() { return !!(App.walkTilesSource && App.walkTilesSource.isActive()); }
  function cdotSourceActive() { return !!(App.cdotSource && App.cdotSource.isActive()); }
  function fsSourceActive() { return !!(App.featureServerSource && App.featureServerSource.isActive()); }

  function cellLookup(keys) {
    var o = Object.create(null);
    for (var i = 0; i < keys.length; i++) o[keys[i]] = true;
    return o;
  }

  // Outline of a piecewise load: the union of each rectangle. Display only.
  // Coverage is answered from _tileCells / _loadedBoxes, so a union that
  // fails can only leave the outline incomplete.
  function boxesOutline(rects) {
    var out = null;
    for (var i = 0; i < rects.length; i++) {
      var poly = turf.bboxPolygon(rects[i]);
      if (!out) { out = poly; continue; }
      try { out = turf.union(out, poly) || out; } catch (e) { /* keep what we have */ }
    }
    return out;
  }

  // True when every needed box lies inside one loaded box.
  function boxesContain(loaded, need) {
    if (!Array.isArray(loaded) || !loaded.length || !Array.isArray(need) || !need.length) return false;
    for (var n = 0; n < need.length; n++) {
      var b = need[n], inside = false;
      for (var j = 0; j < loaded.length && !inside; j++) {
        var L = loaded[j];
        inside = b[0] >= L[0] && b[1] >= L[1] && b[2] <= L[2] && b[3] <= L[3];
      }
      if (!inside) return false;
    }
    return true;
  }

  function tileOutline(boxes) {
    return boxesOutline(WalkTiles.cellRectsForBboxes(boxes));
  }

  // Loads the FLM tiles covering extentPolygon and makes them the live network
  // through the same tail a download uses. Returns Promise<boolean>, never
  // rejects; on any failure the previously loaded network is left untouched.
  async function loadNetworkFromTiles(extentPolygon, pieces) {
    function fail(msg) { _lastTileError = msg; App.setStatus(msg); return false; }
    try {
      if (!tileSourceActive() || typeof WalkTiles === "undefined" || !extentPolygon) {
        return fail("FLM tiles could not be loaded: no tile source is set");
      }
      var manifest = App.walkTilesSource.manifest();
      var rel = App.walkTilesSource.releaseId();
      // One box per selected point when the caller supplies them, so two distant
      // points read only their own tiles and not every tile between them.
      var boxes = (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)];
      var cells = WalkTiles.cellsForBboxes(boxes);
      var entries = WalkTiles.tilesForCells(manifest, cells);
      function outsideMsg() {
        var cb = manifest.coverage.bbox;
        return "Outside the prepared FLM area (" + rel + "). Prepared area: " +
          cb[0].toFixed(3) + ", " + cb[1].toFixed(3) + " to " + cb[2].toFixed(3) + ", " + cb[3].toFixed(3) + ".";
      }
      if (entries.length === 0) return fail(outsideMsg());

      App.setStatus("Reading " + entries.length + " FLM tiles…");
      var done = 0;
      var tiles;
      try {
        tiles = await Promise.all(entries.map(function (entry) {
          return App.walkTilesSource.readTile(entry.path).then(function (t) {
            done++;
            if (cells.length > 36 && done % 8 === 0) {
              App.setStatus("Reading FLM tiles (" + done + " / " + entries.length + ")…");
            }
            return t;
          });
        }));
      } catch (err) {
        // The message is already the full user text; a failed tile is never treated as empty.
        return fail(err.message || String(err));
      }

      if (!tileSourceActive() || App.walkTilesSource.releaseId() !== rel) {
        return fail("FLM tile source changed while loading; nothing was loaded.");
      }
      var merged = WalkTiles.mergeTiles(tiles);
      if (!merged.ok) return fail("FLM tiles are inconsistent: " + merged.error);
      var geojson = WalkTiles.toRoadGeoJSON(merged.segments);
      if (geojson.features.length === 0) return fail(outsideMsg());

      _roadGeoJSON = geojson;
      rebuildNetwork();
      // The cells ASKED FOR, not the tiles found: a cell with no tile has no
      // exported streets, per the tile contract, so it still counts as covered.
      _tileCells = cellLookup(WalkTiles.cellKeys(cells));
      _downloadedBboxPolygon = tileOutline(boxes);
      _tileRelease = rel;
      _networkSource = "walk-tiles";
      _loadedBoxes = null;
      _cdotLayers = "";
      _fsKey = "";
      _lastTileError = "";
      updateUI(true);
      // Not a "bbox:" id: network-store matches those by rectangle, and a load
      // of separate pieces must never claim the gap between them. One slot per release.
      persistNetwork("tiles:" + rel, "walk-tiles", rel, WalkTiles.cellKeys(cells));
      App.setStatus(merged.segments.length.toLocaleString() + " FLM tile segments loaded from " + entries.length + " tiles (" + rel + ") — local routing enabled");
      return true;
    } catch (e) {
      return fail("FLM tiles could not be loaded: " + (e.message || e));
    }
  }

  // Loads CDOT road layers for the given boxes and makes them the live network
  // through the same tail a download uses. Returns Promise<boolean>, never
  // rejects; on any failure the previously loaded network is left untouched.
  async function loadNetworkFromCdot(extentPolygon, pieces) {
    function fail(msg) { _pendingDownloadMs = null; _lastCdotError = msg; App.setStatus(msg); return false; }
    try {
      if (!cdotSourceActive() || typeof CdotRoads === "undefined" || !extentPolygon) {
        return fail("CDOT road download failed: CDOT is not the street source");
      }
      // One box per selected point when the caller supplies them, so two distant
      // points download only their own roads and not every road between them.
      var boxes = (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)];
      var areaKm2 = 0;
      for (var i = 0; i < boxes.length; i++) areaKm2 += turf.area(turf.bboxPolygon(boxes[i])) / 1e6;
      if (areaKm2 > MAX_AREA_WARN_KM2) {
        var proceed = window.confirm(
          "This will download CDOT roads for ~" + Math.round(areaKm2).toLocaleString() + " km\u00b2.\n\n" +
          "That may be a large, slow download. Continue?");
        if (!proceed) return fail("Road network download cancelled");
      }

      var key = App.cdotSource.layersKey();
      var tDownload = Date.now();
      var res = await App.cdotSource.fetchExtent(boxes, App.setStatus);
      _pendingDownloadMs = Date.now() - tDownload;
      if (!res.ok) return fail(res.error);
      if (!cdotSourceActive() || App.cdotSource.layersKey() !== key) {
        return fail("CDOT source changed while loading; nothing was loaded.");
      }
      var nFeatures = res.geojson.features.length;
      if (nFeatures === 0) return fail("No CDOT roads found in this area (layers " + key + ").");

      _roadGeoJSON = res.geojson;
      rebuildNetwork();
      // With prefetch on, the source loads whole grid squares and reports them:
      // they hold more than the boxes asked for, and coverage checks must know.
      _loadedBoxes = (Array.isArray(res.boxes) && res.boxes.length ? res.boxes : boxes).map(function (b) { return b.slice(); });
      _downloadedBboxPolygon = boxesOutline(_loadedBoxes);
      _tileRelease = "";
      _tileCells = null;
      _networkSource = "cdot";
      _cdotLayers = key;
      _fsKey = "";
      _lastCdotError = "";
      updateUI(true);
      // Not a "bbox:" id: network-store matches those by rectangle, so a load of
      // separate boxes must never claim the gap between them.
      persistNetwork("cdot:" + key, "cdot", key, null, _loadedBoxes);
      var msg = nFeatures.toLocaleString() + " CDOT road segments loaded (layers " + key + ") \u2014 local routing enabled";
      if (res.squaresTotal) msg += " (" + res.squaresReady + " of " + res.squaresTotal + " squares were ready)";
      var unclassified = res.report && res.report.unclassified;
      if (unclassified > 0) {
        msg += " " + unclassified + " segments had no recognised class and were treated as unclassified streets.";
      }
      App.setStatus(msg);
      return true;
    } catch (e) {
      return fail("CDOT road download failed: " + (e.message || e));
    }
  }

  // ---- File import / export ----

  function loadRoadNetworkFromFile(file) {
    App.setStatus("Loading road network from file\u2026");
    var reader = new FileReader();
    reader.onload = function (e) {
      try {
        var geojson = JSON.parse(e.target.result);
        if (!geojson.features || geojson.features.length === 0) {
          App.setStatus("No features found in file");
          return;
        }
        _roadGeoJSON = geojson;
        rebuildNetwork();
        _downloadedBboxPolygon = null; // imported file has no "download area" — draw no outline
        _tileRelease = "";
        _tileCells = null;
        _networkSource = "file";
        _loadedBoxes = null;
        _cdotLayers = "";
        _fsKey = "";
        updateUI(true);
        persistNetwork("file:" + file.name, "file", file.name);
        App.setStatus(_featureCount.toLocaleString() + " road segments loaded from " + file.name);
      } catch (err) {
        App.setStatus("Failed to parse road network: " + (err.message || err));
      }
    };
    reader.readAsText(file);
  }

  function exportRoadNetwork() {
    if (!_roadGeoJSON) {
      App.setStatus("No road network to export");
      return;
    }
    var blob = new Blob([JSON.stringify(_roadGeoJSON)], { type: "application/geo+json" });
    var url = URL.createObjectURL(blob);
    var a = document.createElement("a");
    a.href = url;
    a.download = "road-network-" + new Date().toISOString().slice(0, 10) + ".geojson";
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // ---- Offline persistence (js/core/network-store.js) ----
  // Overpass is the app's least reliable dependency — a failed query commonly
  // needs three or four retries — so the built network is kept in IndexedDB and
  // restored on the next page load instead of being re-downloaded. Writing is
  // fire-and-forget: the in-memory network is already usable, and a browser may
  // evict the store at any time, so nothing here is allowed to fail loudly.

  // Same extent re-downloaded => same key, so a repeat download of an area
  // replaces its stored copy instead of accumulating near-duplicates.
  function extentCacheId(extentPolygon) {
    var bb = turf.bbox(extentPolygon); // [w, s, e, n]
    return "bbox:" + bb.map(function (v) { return v.toFixed(3); }).join(",");
  }

  function persistNetwork(id, source, label, tileCells, boxes) {
    if (!App.networkStore || !App.networkStore.supported() || !_roadGeoJSON) return;
    var geojson = _roadGeoJSON;
    var extent = _downloadedBboxPolygon;
    var count = _featureCount;
    // Deferred: serializing a city-scale network blocks for a few hundred ms and
    // nothing downstream is waiting on the write.
    setTimeout(function () {
      var json;
      try {
        json = JSON.stringify(geojson);
      } catch (e) {
        return; // too large to serialize — the live network is unaffected
      }
      App.networkStore.save({
        id: id,
        savedAt: Date.now(),
        source: source,
        label: label || "",
        featureCount: count,
        extent: extent || null,
        tileCells: tileCells || null,
        boxes: boxes || null,
        geojson: json
      });
    }, 0);
  }

  function formatAge(ms) {
    function plural(n, unit) { return n + " " + unit + (n === 1 ? "" : "s"); }
    var min = Math.round(ms / 60000);
    if (min < 60) return plural(Math.max(1, min), "minute");
    var hrs = Math.round(min / 60);
    if (hrs < 48) return plural(hrs, "hour");
    return plural(Math.round(hrs / 24), "day");
  }

  function fsLayerOf(key) { return String(key || "").split("|")[0]; }

  // Loads the Local FeatureServer layer for the given boxes and makes it the live
  // network through the same tail a download uses. Returns Promise<boolean>,
  // never rejects; on any failure (a partial download included) the previously
  // loaded network is left untouched.
  async function loadNetworkFromFeatureServer(extentPolygon, pieces) {
    function fail(msg) { _pendingDownloadMs = null; _lastFsError = msg; App.setStatus(msg); return false; }
    try {
      if (!fsSourceActive() || typeof FeatureServerRoads === "undefined" || !extentPolygon) {
        return fail("Local FeatureServer download failed: it is not the street source");
      }
      var boxes = (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)];
      var areaKm2 = 0;
      for (var i = 0; i < boxes.length; i++) areaKm2 += turf.area(turf.bboxPolygon(boxes[i])) / 1e6;
      if (areaKm2 > MAX_AREA_WARN_KM2) {
        var proceed = window.confirm(
          "This will download Local FeatureServer streets for ~" + Math.round(areaKm2).toLocaleString() + " km\u00b2.\n\n" +
          "That may be a large, slow download. Continue?");
        if (!proceed) return fail("Road network download cancelled");
      }

      var key = App.featureServerSource.key();
      var tDownload = Date.now();
      var res = await App.featureServerSource.fetchExtent(boxes, App.setStatus);
      _pendingDownloadMs = Date.now() - tDownload;
      if (!res.ok) return fail(res.error);
      if (!fsSourceActive() || App.featureServerSource.key() !== key) {
        return fail("Local FeatureServer source changed while loading; nothing was loaded.");
      }
      var nFeatures = res.geojson.features.length;
      if (nFeatures === 0) return fail("No Local FeatureServer streets found in this area (" + fsLayerOf(key) + ").");

      _roadGeoJSON = res.geojson;
      rebuildNetwork();
      // With prefetch on, the source loads whole grid squares and reports them:
      // they hold more than the boxes asked for, and coverage checks must know.
      _loadedBoxes = (Array.isArray(res.boxes) && res.boxes.length ? res.boxes : boxes).map(function (b) { return b.slice(); });
      _downloadedBboxPolygon = boxesOutline(_loadedBoxes);
      _tileRelease = "";
      _tileCells = null;
      _networkSource = "featureserver";
      _cdotLayers = "";
      _fsKey = key;
      _lastFsError = "";
      var rep = res.report || {};
      _lastFsStats = {
        requests: res.requests, pages: res.pages, features: nFeatures, ms: res.ms,
        nodeCheck: !!rep.nodeCheck, splits: rep.splits || 0, merges: rep.merges || 0
      };
      updateUI(true);
      // Not a "bbox:" id, for the same reason as CDOT: separate boxes must never
      // claim the gap between them.
      persistNetwork("featureserver:" + key, "featureserver", key, null, _loadedBoxes);
      var msg = nFeatures.toLocaleString() + " Local FeatureServer street segments loaded (" + res.requests +
        " requests, " + res.pages + " pages, " + (res.ms / 1000).toFixed(1) + " s) \u2014 local routing enabled.";
      if (res.squaresTotal) msg += " (" + res.squaresReady + " of " + res.squaresTotal + " squares were ready.)";
      // The graph joins streets by coordinates; the node ids only confirm that.
      // A mismatch means streets may be joined or split differently from the data.
      if (rep.nodeCheck && (rep.splits || rep.merges)) {
        msg += " Node check: " + (rep.splits || 0) + " node ids at more than one position, " +
          (rep.merges || 0) + " positions shared by different node ids.";
      } else if (!rep.nodeCheck) {
        msg += " No node ids in this layer, so connectivity was not checked.";
      }
      App.setStatus(msg + " Data \u00a9 OpenStreetMap contributors.");
      return true;
    } catch (e) {
      return fail("Local FeatureServer download failed: " + (e.message || e));
    }
  }

  // Rebuild the live network from one stored record. Must use the same
  // rebuildNetwork() -> updateUI() path as a live download: the epoch bump
  // invalidates epoch-keyed module caches, so a restored network never silently
  // validates geometry a previous load computed. The stored extent is restored
  // too (the walkshed/travelshed coverage checks read it). Returns boolean.
  function loadStoredRecord(rec) {
    if (!rec || !rec.geojson) return false;
    var geojson;
    try {
      geojson = JSON.parse(rec.geojson);
    } catch (e) {
      return false;
    }
    if (!geojson.features || !geojson.features.length) return false;

    _roadGeoJSON = geojson;
    rebuildNetwork();
    _downloadedBboxPolygon = rec.extent || null;
    _tileRelease = rec.source === "walk-tiles" ? (rec.label || "") : "";
    _tileCells = (rec.source === "walk-tiles" && Array.isArray(rec.tileCells)) ? cellLookup(rec.tileCells) : null;
    _networkSource = rec.source || null;
    _loadedBoxes = ((rec.source === "cdot" || rec.source === "featureserver" || rec.source === "overpass") && Array.isArray(rec.boxes)) ? rec.boxes : null;
    _cdotLayers = rec.source === "cdot" ? (rec.label || "") : "";
    _fsKey = rec.source === "featureserver" ? (rec.label || "") : "";
    updateUI(true);

    if (rec.source === "cdot") {
      App.setStatus(_featureCount.toLocaleString() + " CDOT road segments restored from cache (layers " + (rec.label || "") + ").");
      return true;
    }
    if (rec.source === "featureserver") {
      App.setStatus(_featureCount.toLocaleString() + " Local FeatureServer street segments restored from cache (" +
        fsLayerOf(rec.label) + "). Data \u00a9 OpenStreetMap contributors.");
      return true;
    }
    if (rec.source === "walk-tiles") {
      // Tiles do not change within a release, so no age and no re-download nudge.
      App.setStatus(_featureCount.toLocaleString() + " FLM tile segments restored from cache (" + (rec.label || "") + ").");
      return true;
    }
    var age = formatAge(Date.now() - (rec.savedAt || 0));
    var stale = (Date.now() - (rec.savedAt || 0)) > NET_CACHE_FRESH_MS;
    App.setStatus(
      _featureCount.toLocaleString() + " road segments restored from cache — downloaded " +
      age + " ago." + (stale ? " Re-download to refresh." : "") +
      (rec.source === "overpass" ? " Source: OpenStreetMap." : ""));
    return true;
  }

  // Startup restore: the most recently stored network, whatever its area.
  // Returns Promise<boolean>.
  async function restoreCachedNetwork() {
    if (_graph) return false; // something already loaded a network — don't override it
    if (!App.networkStore || !App.networkStore.supported()) return false;
    return loadStoredRecord(await App.networkStore.latest());
  }

  // Area-matched restore: replace the live network with a stored one whose
  // download extent contains `extentPolygon`. Only called when the live network
  // is missing or doesn't cover the extent, so replacing it is the point.
  // Returns Promise<boolean> — false means the caller should download.
  // `pieces` (optional, one box per point): a piecewise OpenStreetMap record is
  // never area-matched by the store, so the newest record is also tried when
  // its boxes hold every piece (the "removed from the map, run again" case).
  async function restoreNetworkCovering(extentPolygon, pieces) {
    if (!extentPolygon || !App.networkStore || !App.networkStore.supported()) return false;
    var rec = null;
    try { rec = await App.networkStore.findCovering(turf.bbox(extentPolygon)); } catch (e) { rec = null; }
    if (!rec && Array.isArray(pieces) && pieces.length && !tileSourceActive() && !cdotSourceActive() && !fsSourceActive()) {
      var last = null;
      try { last = await App.networkStore.latest(); } catch (e) { last = null; }
      if (last && last.source === "overpass" && boxesContain(last.boxes, pieces)) rec = last;
    }
    // The record must come from the source a fresh load would use (and the same
    // release or layers): a comparison between sources is meaningless if they
    // swap silently.
    var want = tileSourceActive() ? "walk-tiles" : fsSourceActive() ? "featureserver" : cdotSourceActive() ? "cdot" : "overpass";
    if (rec && rec.source !== want) return false;
    if (rec && want === "walk-tiles" && rec.label !== App.walkTilesSource.releaseId()) return false;
    if (rec && want === "cdot" && rec.label !== App.cdotSource.layersKey()) return false;
    if (rec && want === "featureserver" && rec.label !== App.featureServerSource.key()) return false;
    return loadStoredRecord(rec);
  }

  // Remove the network from the map and from analysis, keeping the stored copy
  // so it can come back without a download (Layers panel Remove, Add Data ×,
  // toolbar Clear). Excluded streets and connectors are settings, not network
  // data, so they persist and re-apply on the next load.
  function unloadRoadNetwork() {
    _roadGeoJSON = null;
    _graph = null;
    _segmentIndex = null;
    _segGrid = null;
    _nodeTier = null;
    _featureCount = 0;
    _networkEpoch++;
    _downloadedBboxPolygon = null;
    _tileRelease = "";
    _tileCells = null;
    _networkSource = null;
    _loadedBoxes = null;
    _cdotLayers = "";
    _fsKey = "";
    _lastOverlayReport = null; // _connectors/_connectorOpts persist — reapplied on next load
    updateUI();
  }

  // Unload AND delete every stored copy ("Delete downloaded streets", Reset
  // Session) — otherwise the next page load would resurrect it.
  function clearRoadNetwork() {
    if (App.networkStore) App.networkStore.clear();
    unloadRoadNetwork();
  }

  // ---- UI helpers ----

  function clampLat(v) { return Math.max(-90, Math.min(90, v)); }

  // Draw / update / remove the dashed outline of the last downloaded extent.
  function renderDownloadArea() {
    var map = App.map;
    if (!map) return;
    if (!_downloadedBboxPolygon) {
      if (map.getLayer(RDL_LAYER)) map.removeLayer(RDL_LAYER);
      if (map.getSource(RDL_SRC)) map.removeSource(RDL_SRC);
      return;
    }
    var fc = { type: "FeatureCollection", features: [_downloadedBboxPolygon] };
    if (!map.getSource(RDL_SRC)) {
      map.addSource(RDL_SRC, { type: "geojson", data: fc });
      map.addLayer({
        id: RDL_LAYER,
        type: "line",
        source: RDL_SRC,
        paint: {
          "line-color": "#c026d3",
          "line-width": 1.5,
          "line-dasharray": [4, 3],
          "line-opacity": 0.85
        }
      });
    } else {
      map.getSource(RDL_SRC).setData(fc);
    }
  }

  // Single choke point for map-side refresh after any rebuild/clear.
  // `newNetwork` marks a fresh load (download, file, restore) as opposed to a
  // rebuild of the same data; it brings back a Sidewalk coverage overlay the
  // user removed, since that overlay has no other "turn on" control.
  function updateUI(newNetwork) {
    var loaded = !!_graph;

    var exportBtn = document.getElementById("export-road-net");
    if (exportBtn) exportBtn.style.display = loaded ? "" : "none";

    renderDownloadArea();
    if (typeof App.refreshWalkNetworkLayer === "function") App.refreshWalkNetworkLayer();

    if (typeof App.refreshSidewalkCoverageLayer === "function") {
      App.refreshSidewalkCoverageLayer(newNetwork ? { reenable: true } : undefined);
    }
  }

  // ---- Walkshed (network isochrone) ----

  // Budget-limited flood Dijkstra: settles every node within budgetKm of
  // startKey; over-budget relaxations are pruned so the search stays local.
  //   penaltyKm : optional { major, minor } km, added on arrival at a _nodeTier
  //               node BEFORE the budget check. Absent must stay byte-identical
  //               to no-penalty output.
  // Returns Map<nodeKey, distKm>.
  function floodDijkstra(startKey, budgetKm, penaltyKm) {
    return floodFromSeeds([{ key: startKey, dist: 0, origin: 0 }], budgetKm, penaltyKm, null);
  }

  // Dijkstra from several start nodes at once, each at its own starting distance.
  // originOf (a Map, optional) records which seed's origin settled each node.
  function floodFromSeeds(seeds, budgetKm, penaltyKm, originOf) {
    var dist = new Map();
    var heap = new MinHeap();

    for (var s = 0; s < seeds.length; s++) {
      var sd = seeds[s];
      if (!(sd.dist <= budgetKm) || sd.dist >= (dist.has(sd.key) ? dist.get(sd.key) : Infinity)) continue;
      dist.set(sd.key, sd.dist);
      if (originOf) originOf.set(sd.key, sd.origin);
      heap.push({ node: sd.key, dist: sd.dist });
    }

    while (heap.size() > 0) {
      var current = heap.pop();
      if (current.dist > (dist.get(current.node) || Infinity)) continue; // stale

      var neighbors = _graph.get(current.node);
      if (!neighbors) continue;

      for (var i = 0; i < neighbors.length; i++) {
        var nb = neighbors[i];
        if (nb.pedBlocked) continue; // pedestrians can't walk motorways/trunk roads
        var newDist = current.dist + nb.weight;
        if (penaltyKm) {
          var tier = _nodeTier.get(nb.node);
          if (tier) newDist += (tier === "major" ? penaltyKm.major : penaltyKm.minor);
        }
        if (newDist > budgetKm) continue; // beyond walk budget — don't settle
        // The single-origin path keeps its old `|| Infinity` reading (a node settled at exactly 0
        // can be overwritten), so walksheds do not move; the multi-origin path reads 0 as 0.
        var known = originOf ? (dist.has(nb.node) ? dist.get(nb.node) : Infinity) : (dist.get(nb.node) || Infinity);
        if (newDist < known) {
          dist.set(nb.node, newDist);
          if (originOf) originOf.set(nb.node, originOf.get(current.node));
          heap.push({ node: nb.node, dist: newDist });
        }
      }
    }
    return dist;
  }

  // Contour samples [[lng, lat, cost]] from a per-node cost map (Map or plain
  // object, nodeKey -> cost). Every reached node is a sample; segments whose
  // ends are reached get a sample every stepKm, costing
  // min(costA + t, costB + (L - t)) * costPerKm-style walk along the segment.
  // partialEdges true also samples segments with only ONE end reached (the
  // walk partway down the last block). Transit Travelshed passes false: its
  // node times already apply walk caps, and extending past a capped node would
  // break them. Samples above maxCost are dropped. Pure read of the graph.
  function contourSamples(costs, maxCost, stepKm, costPerKm, partialEdges) {
    var out = [];
    if (!_segmentIndex || !costs) return out;
    var get = (typeof costs.get === "function")
      ? function (k) { var v = costs.get(k); return (v == null) ? Infinity : v; }
      : function (k) { var v = costs[k]; return (v == null) ? Infinity : v; };
    var eachNode = (typeof costs.forEach === "function")
      ? function (fn) { costs.forEach(function (v, k) { fn(k, v); }); }
      : function (fn) { Object.keys(costs).forEach(function (k) { fn(k, costs[k]); }); };
    eachNode(function (k, v) {
      if (v <= maxCost) { var c = keyToCoord(k); out.push([c[0], c[1], v]); }
    });
    var step = stepKm > 0 ? stepKm : 0.025;
    var perKm = costPerKm > 0 ? costPerKm : 1;
    for (var i = 0; i < _segmentIndex.length; i++) {
      var seg = _segmentIndex[i];
      if (seg.pedBlocked) continue;
      var cA = get(seg.startKey), cB = get(seg.endKey);
      if (cA === Infinity && cB === Infinity) continue;
      if (!partialEdges && (cA === Infinity || cB === Infinity)) continue;
      var a = seg.startCoord, b = seg.endCoord;
      var kx = 111.32 * Math.cos(a[1] * Math.PI / 180), ky = 110.574;
      var L = Math.sqrt(Math.pow((b[0] - a[0]) * kx, 2) + Math.pow((b[1] - a[1]) * ky, 2));
      var n = Math.ceil(L / step);
      for (var q = 1; q < n; q++) {
        var t = L * q / n;
        var cost = Math.min(cA + t * perKm, cB + (L - t) * perKm);
        if (cost <= maxCost) out.push([a[0] + (b[0] - a[0]) * q / n, a[1] + (b[1] - a[1]) * q / n, cost]);
      }
    }
    return out;
  }

  // Budget-limited flood from an arbitrary walk origin, shared by every walk-
  // isochrone consumer. Temp origin-node injection, flood and cleanup all happen
  // inside this one synchronous call: callers may yield BETWEEN calls, never
  // during — the graph mutation is not async-safe.
  //   lngLat   : [lng, lat] origin
  //   budgetKm : maximum network walking distance in km
  //   opts     : optional { crossingPenaltyKm: {major, minor} } — computeWalkCostMap
  //              deliberately never passes this.
  // Returns null when no network / origin off-network (snap > SNAP_MAX_KM), else
  // { distMap: Map<nodeKey,distKm>, snap, computeMs, snapMs, floodMs } (the
  // snap/flood split diagnoses where time goes on many-flood callers).
  function runWalkFlood(lngLat, budgetKm, opts) {
    if (!_graph || !(budgetKm > 0)) return null;

    var t0 = (typeof performance !== "undefined" && performance.now)
      ? performance.now() : Date.now();

    var snap = snapToNetwork(lngLat, "walk");

    var tSnap = (typeof performance !== "undefined" && performance.now)
      ? performance.now() : Date.now();

    if (!snap) return null; // origin outside walkable network coverage

    // Same inject/cleanup pattern as findLocalRoute.
    var tempEdges = [];

    function injectSnapNode(s) {
      var k = s.key;
      if (_graph.has(k)) return; // already a real node
      _graph.set(k, []);
      var d1 = turf.distance(turf.point(s.coord), turf.point(s.segStartCoord), { units: "kilometers" });
      var d2 = turf.distance(turf.point(s.coord), turf.point(s.segEndCoord), { units: "kilometers" });
      _graph.get(k).push({ node: s.segStartKey, weight: d1, coords: [s.coord, s.segStartCoord] });
      _graph.get(k).push({ node: s.segEndKey, weight: d2, coords: [s.coord, s.segEndCoord] });
      if (_graph.has(s.segStartKey)) {
        _graph.get(s.segStartKey).push({ node: k, weight: d1, coords: [s.segStartCoord, s.coord] });
        tempEdges.push({ mapKey: s.segStartKey, node: k });
      }
      if (_graph.has(s.segEndKey)) {
        _graph.get(s.segEndKey).push({ node: k, weight: d2, coords: [s.segEndCoord, s.coord] });
        tempEdges.push({ mapKey: s.segEndKey, node: k });
      }
      tempEdges.push({ mapKey: k, isNew: true });
    }

    function cleanupTempNodes() {
      for (var i = 0; i < tempEdges.length; i++) {
        var te = tempEdges[i];
        if (te.isNew) {
          _graph.delete(te.mapKey);
        } else {
          var edges = _graph.get(te.mapKey);
          if (edges) {
            for (var j = edges.length - 1; j >= 0; j--) {
              if (edges[j].node === te.node) { edges.splice(j, 1); break; }
            }
          }
        }
      }
    }

    var distMap;
    try {
      injectSnapNode(snap);
      distMap = floodDijkstra(snap.key, budgetKm, opts && opts.crossingPenaltyKm);
    } finally {
      cleanupTempNodes();
    }

    var t1 = (typeof performance !== "undefined" && performance.now)
      ? performance.now() : Date.now();

    return {
      distMap: distMap,
      snap: snap,
      computeMs: Math.round(t1 - t0),
      snapMs: Math.round(tSnap - t0),
      floodMs: Math.round(t1 - tSnap)
    };
  }

  // Compute a network walkshed (walking isochrone) from an arbitrary origin.
  //   lngLat   : [lng, lat] origin
  //   budgetKm : maximum network walking distance in km (= speedKmh * minutes/60)
  //   options  : { shape,         — OPTIONAL boundary-shape settings
  //                                 (App.walkShapeFor(); read from there when absent)
  //               budgetsKm,     — OPTIONAL ascending km values; floods once at
  //                                 the max and returns one nested polygon per
  //                                 entry (`polygons` below).
  //               crossingPenaltyKm } — OPTIONAL { major, minor } km.
  // Zero penalties must stay byte-identical to no penalties.
  // Returns null when no network or origin off-network (snap > SNAP_MAX_KM).
  // Otherwise { polygon, reachableSegments, reachableCount, snap, computeMs,
  // snapMs, floodMs }. Assembly below never touches the graph (runWalkFlood owns that).
  // When options.budgetsKm is present the return additionally carries
  // `polygons: [{budgetKm, polygon, nodeCount}]` (ascending, one entry per
  // budgetsKm value — a degenerate/sparse band still gets an entry with
  // polygon: null, never dropped); polygon/reachableSegments/reachableCount
  // remain the LARGEST budget's values, unchanged in meaning.
  function computeWalkshed(lngLat, budgetKm, options) {
    options = options || {};

    var flood = runWalkFlood(lngLat, budgetKm, options);
    if (!flood) return null;
    var distMap = flood.distMap;
    var snap = flood.snap;

    // Reachable street segments: both endpoints settled within budget.
    var segFeatures = [];
    for (var si = 0; si < _segmentIndex.length; si++) {
      var seg = _segmentIndex[si];
      if (seg.pedBlocked) continue; // don't draw motorways/trunk as reachable walking streets
      if (distMap.has(seg.startKey) && distMap.has(seg.endKey)) {
        segFeatures.push(turf.lineString([seg.startCoord, seg.endCoord]));
      }
    }
    // Origin connector stubs (snap point → its bracketing segment endpoints)
    // so the reachable-segments layer visibly ties back to the origin.
    if (distMap.has(snap.segStartKey)) segFeatures.push(turf.lineString([snap.coord, snap.segStartCoord]));
    if (distMap.has(snap.segEndKey)) segFeatures.push(turf.lineString([snap.coord, snap.segEndCoord]));

    // Boundary: one travel-time surface traced at every budget
    // (WalkShape.contour). The old concave-hull boundary was removed; see
    // docs/archive/walkshed-simplified-shape.md.
    var shape = options.shape || (typeof App.walkShapeFor === "function" ? App.walkShapeFor() : null);
    var tc0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    var cBudgets = (options.budgetsKm && options.budgetsKm.length) ? options.budgetsKm.slice() : [];
    if (cBudgets.indexOf(budgetKm) === -1) cBudgets.push(budgetKm);
    var bandByBudget = {}, gridKmUsed = null, gridKmPlanned = null;
    if (shape && window.WalkShape && window.WalkShape.contour) {
      // 1.25 km = 15 min at the default 3.1 mph walk speed.
      var cGridKm = window.WalkShape.scaledGridKm(shape.gridKm, Math.max.apply(null, cBudgets) / 1.25);
      var cRes = window.WalkShape.contour(
        contourSamples(distMap, budgetKm, cGridKm * window.WalkShape.SAMPLE_STEP_CELLS, 1, true), cBudgets,
        { gridKm: cGridKm, offStreetKm: shape.offStreetKm, costPerKm: 1,
          holeAcres: shape.holeAcres, roundKm: shape.roundKm });
      cBudgets.forEach(function (b, k) { bandByBudget[b] = cRes.bands[k]; });
      gridKmUsed = cRes.gridKmUsed;
      gridKmPlanned = cRes.gridKmPlanned;
    }
    var shapeMs = Math.round(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - tc0);
    var polygon = bandByBudget[budgetKm] || null;

    var result = {
      polygon: polygon,
      reachableSegments: turf.featureCollection(segFeatures),
      reachableCount: distMap.size,
      snap: snap,
      computeMs: flood.computeMs,
      snapMs: flood.snapMs,
      floodMs: flood.floodMs
    };

    result.gridKmUsed = gridKmUsed;
    result.gridKmPlanned = gridKmPlanned;
    result.shapeMs = shapeMs;

    if (options.budgetsKm && options.budgetsKm.length) {
      var polygons = [];
      for (var bi = 0; bi < options.budgetsKm.length; bi++) {
        var b = options.budgetsKm[bi];
        var nodeCount = 0;
        distMap.forEach(function (d) { if (d <= b) nodeCount++; });
        polygons.push({
          budgetKm: b,
          polygon: bandByBudget[b] || null,
          nodeCount: nodeCount
        });
      }
      result.polygons = polygons;
    }

    return result;
  }

  // Same flood as computeWalkshed, but returns the raw per-node cost map instead
  // of a polygon — the primitive the Transit Travelshed engine needs to compute
  // "time to reach this stop from any other cost map" without re-flooding.
  //   Returns null when no network / origin off-network. Otherwise
  //   { distMap: Map<nodeKey,distKm>, snap, accessNodes: [{nodeKey, extraKm} x2],
  //     computeMs, snapMs, floodMs }.
  // accessNodes: the straight-line km from the snap coord to each bracketing
  // segment endpoint — lets a caller compute "time to reach the snap point from
  // any other cost map" as min(map[k1]+e1, map[k2]+e2) x walkMinPerKm, with no
  // turf and no O(nodes) map intersection per stop pair.
  function computeWalkCostMap(lngLat, budgetKm) {
    var flood = runWalkFlood(lngLat, budgetKm);
    if (!flood) return null;
    var snap = flood.snap;
    var accessNodes = [
      { nodeKey: snap.segStartKey, extraKm: turf.distance(turf.point(snap.coord), turf.point(snap.segStartCoord), { units: "kilometers" }) },
      { nodeKey: snap.segEndKey,   extraKm: turf.distance(turf.point(snap.coord), turf.point(snap.segEndCoord),   { units: "kilometers" }) }
    ];
    return {
      distMap: flood.distMap,
      snap: snap,
      accessNodes: accessNodes,
      computeMs: flood.computeMs,
      snapMs: flood.snapMs,
      floodMs: flood.floodMs
    };
  }

  // Walk flood from many origins at once (every stop of a system starts at 0), for street-distance
  // coverage without one flood per stop. Each origin seeds its snapped segment's two ends at their
  // straight-line distance from the snap point, so no temporary graph nodes are needed.
  //   origins : [{ lngLat: [lng, lat], id }]
  // Returns null without a network, otherwise { distMap: Map<nodeKey, km>, originOf: Map<nodeKey,
  // index into origins>, snapped, unsnapped: [id], snapMs, floodMs }. An origin farther than
  // SNAP_MAX_KM from a walkable street is listed in unsnapped and takes no part.
  function computeMultiWalkCostMap(origins, budgetKm, opts) {
    if (!_graph || !(budgetKm > 0)) return null;
    var now = function () { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); };
    var t0 = now(), seeds = [], unsnapped = [], snapped = 0, snaps = [];
    for (var i = 0; i < (origins || []).length; i++) {
      var o = origins[i], snap = o && o.lngLat ? snapToNetwork(o.lngLat, "walk") : null;
      if (!snap) { unsnapped.push(o ? o.id : null); continue; }
      snapped++;
      snaps.push({ coord: snap.coord, a: snap.segStartCoord, b: snap.segEndCoord });
      seeds.push({ key: snap.segStartKey, origin: i,
        dist: turf.distance(turf.point(snap.coord), turf.point(snap.segStartCoord), { units: "kilometers" }) });
      seeds.push({ key: snap.segEndKey, origin: i,
        dist: turf.distance(turf.point(snap.coord), turf.point(snap.segEndCoord), { units: "kilometers" }) });
    }
    var t1 = now(), originOf = new Map();
    var distMap = floodFromSeeds(seeds, budgetKm, opts && opts.crossingPenaltyKm, originOf);
    var t2 = now();
    return { distMap: distMap, originOf: originOf, snapped: snapped, unsnapped: unsnapped, snaps: snaps,
      snapMs: Math.round(t1 - t0), floodMs: Math.round(t2 - t1) };
  }

  function pushSnapSegmentSamples(out, sn, budgetKm, stepKm) {
    var p = sn.coord, kx = 111.32 * Math.cos(p[1] * Math.PI / 180), ky = 110.574;
    out.push([p[0], p[1], 0]);
    [sn.a, sn.b].forEach(function (end) {
      var L = Math.sqrt(Math.pow((end[0] - p[0]) * kx, 2) + Math.pow((end[1] - p[1]) * ky, 2));
      var reach = Math.min(L, budgetKm), n = Math.ceil(reach / (stepKm > 0 ? stepKm : 0.025));
      for (var q = 1; q <= n && L > 0; q++) {
        var t = reach * q / n;
        out.push([p[0] + (end[0] - p[0]) * t / L, p[1] + (end[1] - p[1]) * t / L, t]);
      }
    });
  }

  // Area within budgetKm walking of any origin, traced like computeWalkshed's boundary.
  // Returns null without a network; otherwise { polygon (null when nothing snapped), snapped,
  // unsnapped, snapMs, floodMs, shapeMs, gridKmUsed }.
  function multiWalkPolygon(origins, budgetKm, opts) {
    opts = opts || {};
    var flood = computeMultiWalkCostMap(origins, budgetKm, opts);
    if (!flood) return null;
    var shape = opts.shape || (typeof App.walkShapeFor === "function" ? App.walkShapeFor() : null);
    var tc0 = (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now();
    var polygon = null, gridKmUsed = null;
    if (flood.snapped > 0 && shape && window.WalkShape && window.WalkShape.contour) {
      var gridKm = window.WalkShape.scaledGridKm(shape.gridKm, budgetKm / 1.25);
      var stepKm = gridKm * window.WalkShape.SAMPLE_STEP_CELLS;
      var samples = contourSamples(flood.distMap, budgetKm, stepKm, 1, true);
      // The snap point is not a graph node, so contourSamples prices the origin's own segment only
      // through its two ends (about twice the true cost near the stop, nothing at all on a block longer
      // than twice the budget). Sample that segment outward from the snap point instead.
      flood.snaps.forEach(function (sn) { pushSnapSegmentSamples(samples, sn, budgetKm, stepKm); });
      var res = window.WalkShape.contour(samples, [budgetKm],
        { gridKm: gridKm, offStreetKm: shape.offStreetKm, costPerKm: 1,
          holeAcres: shape.holeAcres, roundKm: shape.roundKm });
      polygon = res.bands[0] || null;
      gridKmUsed = res.gridKmUsed;
    }
    var shapeMs = Math.round(((typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now()) - tc0);
    return { polygon: polygon, snapped: flood.snapped, unsnapped: flood.unsnapped,
      snapMs: flood.snapMs, floodMs: flood.floodMs, shapeMs: shapeMs, gridKmUsed: gridKmUsed };
  }

  // Walk distance (km) from a flood's distMap to each point: through either end of the point's snapped
  // segment. Infinity when the point does not snap or neither end was reached. fromLngLat (the flood's
  // origin) adds the direct walk when both snap to the same segment, which the end nodes alone would
  // price as out to an end and back.
  function walkKmToPoints(distMap, lngLats, fromLngLat) {
    var out = [], from = fromLngLat ? snapToNetwork(fromLngLat, "walk") : null;
    for (var i = 0; i < (lngLats || []).length; i++) {
      var snap = lngLats[i] ? snapToNetwork(lngLats[i], "walk") : null;
      if (!snap || !distMap) { out.push(Infinity); continue; }
      var a = distMap.has(snap.segStartKey) ? distMap.get(snap.segStartKey) : Infinity;
      var b = distMap.has(snap.segEndKey) ? distMap.get(snap.segEndKey) : Infinity;
      var da = turf.distance(turf.point(snap.coord), turf.point(snap.segStartCoord), { units: "kilometers" });
      var db = turf.distance(turf.point(snap.coord), turf.point(snap.segEndCoord), { units: "kilometers" });
      var direct = Infinity;
      if (from && from.segStartKey === snap.segStartKey && from.segEndKey === snap.segEndKey) {
        direct = turf.distance(turf.point(from.coord), turf.point(snap.coord), { units: "kilometers" });
      }
      out.push(Math.min(a + da, b + db, direct));
    }
    return out;
  }

  // Walk flood from many origins that each START at a cost (offsetKm: the time already spent, as walking
  // km) and may walk at most capKm from their own snap point; nothing beyond budgetKm in total. A node keeps
  // only its cheapest label, so a node first reached by an origin near the end of its cap can stop a costlier
  // origin with walk to spare from passing through it; with caps of a quarter mile the effect is a few metres.
  //   origins : [{ lngLat, offsetKm, capKm }]
  // Returns null without a network, otherwise { distMap: Map<nodeKey, km>, snapped, unsnapped: [index] } and,
  // with opts.contour = [budgetKm…], also bands: [polygon|null] (the area within each budget, traced like
  // multiWalkPolygon, each origin's own block sampled outward from its snap point).
  function computeOffsetWalkCostMap(origins, budgetKm, opts) {
    if (!_graph || !(budgetKm > 0)) return null;
    opts = opts || {};
    var dist = new Map(), walked = new Map(), heap = new MinHeap(), snaps = [], unsnapped = [];
    var push = function (key, cost, w, cap) {
      if (cost > budgetKm || w > cap) return;
      if (cost >= (dist.has(key) ? dist.get(key) : Infinity)) return;
      dist.set(key, cost); walked.set(key, w);
      heap.push({ node: key, dist: cost, w: w, cap: cap });
    };
    for (var i = 0; i < (origins || []).length; i++) {
      var o = origins[i];
      if (!o || !o.lngLat || !(o.offsetKm < budgetKm)) continue;  // no time left to walk: not "unsnapped"
      var snap = snapToNetwork(o.lngLat, "walk");
      if (!snap) { unsnapped.push(i); continue; }
      var cap = o.capKm > 0 ? o.capKm : Infinity;
      snaps.push({ coord: snap.coord, a: snap.segStartCoord, b: snap.segEndCoord, offsetKm: o.offsetKm, cap: cap });
      var da = turf.distance(turf.point(snap.coord), turf.point(snap.segStartCoord), { units: "kilometers" });
      var db = turf.distance(turf.point(snap.coord), turf.point(snap.segEndCoord), { units: "kilometers" });
      push(snap.segStartKey, o.offsetKm + da, da, cap);
      push(snap.segEndKey, o.offsetKm + db, db, cap);
    }
    while (heap.size() > 0) {
      var cur = heap.pop();
      if (cur.dist > dist.get(cur.node)) continue;
      var nbs = _graph.get(cur.node);
      if (!nbs) continue;
      for (var j = 0; j < nbs.length; j++) {
        var nb = nbs[j];
        if (nb.pedBlocked) continue;
        push(nb.node, cur.dist + nb.weight, cur.w + nb.weight, cur.cap);
      }
    }
    var res = { distMap: dist, snapped: snaps.length, unsnapped: unsnapped };
    if (opts.contour && opts.contour.length) {
      var shape = opts.shape || (typeof App.walkShapeFor === "function" ? App.walkShapeFor() : null);
      res.bands = opts.contour.map(function () { return null; });
      if (snaps.length && shape && window.WalkShape && window.WalkShape.contour) {
        var maxB = Math.max.apply(null, opts.contour);
        var gridKm = window.WalkShape.scaledGridKm(shape.gridKm, maxB / 1.25);
        var stepKm = gridKm * window.WalkShape.SAMPLE_STEP_CELLS;
        // partialEdges false: a node at the end of an origin's cap must not walk on down the block.
        var samples = contourSamples(dist, maxB, stepKm, 1, false);
        snaps.forEach(function (sn) {
          var room = Math.min(sn.cap, budgetKm - sn.offsetKm);
          var tmp = [];
          pushSnapSegmentSamples(tmp, sn, room, stepKm);
          tmp.forEach(function (p) { samples.push([p[0], p[1], p[2] + sn.offsetKm]); });
        });
        var c = window.WalkShape.contour(samples, opts.contour.slice().sort(function (x, y) { return x - y; }),
          { gridKm: gridKm, offStreetKm: shape.offStreetKm, costPerKm: 1, holeAcres: shape.holeAcres, roundKm: shape.roundKm });
        var sorted = opts.contour.slice().sort(function (x, y) { return x - y; });
        res.bands = opts.contour.map(function (b) { return c.bands[sorted.indexOf(b)] || null; });
        res.gridKmUsed = c.gridKmUsed;
      }
    }
    return res;
  }

  // ---- Walk network segment accessor (js/core/network-connectors.js) ----

  // Plain-array (not turf FeatureCollection) view of every walkable segment in
  // the graph, for the discreet reference layer network-connectors.js renders.
  // kind is "base" (OSM download/import) or "connector" (applyConnectorOverlay()).
  // Cached by _networkEpoch: tens of thousands of segments, read on every layer refresh.
  var _walkSegCache = null;   // { epoch, segments }
  function getWalkNetworkSegments() {
    if (_walkSegCache && _walkSegCache.epoch === _networkEpoch) return _walkSegCache.segments;
    var segments = [];
    if (_segmentIndex) {
      for (var i = 0; i < _segmentIndex.length; i++) {
        var seg = _segmentIndex[i];
        // User-excluded segments stay visible and clickable (to undo); only
        // class-blocked ones (motorway/trunk) are skipped.
        if (seg.pedBlocked && !seg.userExcluded) continue;
        segments.push({
          coords: [seg.startCoord, seg.endCoord],
          kind: seg.kind || "base",
          sidewalk: seg.sidewalk || "",
          footway: seg.footway || "",
          hwy: seg.hwy || "",
          wayId: seg.wayId != null ? seg.wayId : null,
          excluded: !!seg.userExcluded,
          name: seg.name || ""
        });
      }
    }
    _walkSegCache = { epoch: _networkEpoch, segments: segments };
    return segments;
  }

  // ---- Expose on App namespace ----

  App.roadNetworkLoaded = function () { return !!_graph; };
  App.roadNetworkEpoch = function () { return _networkEpoch; };
  App.findLocalRoute = findLocalRoute;
  App.fetchRoadNetwork = fetchRoadNetwork;
  App.loadRoadNetworkFromFile = loadRoadNetworkFromFile;
  App.exportRoadNetwork = exportRoadNetwork;
  // Remove from map/analysis, keep the stored copy (see unloadRoadNetwork()).
  App.unloadRoadNetwork = unloadRoadNetwork;
  // Unload and delete the stored copies too.
  App.clearRoadNetwork = clearRoadNetwork;
  // Restore a stored network covering a Feature<Polygon> extent; Promise<boolean>.
  App.restoreNetworkCovering = restoreNetworkCovering;
  // Rebuild from the IndexedDB copy of the last loaded network (see the Offline
  // persistence section above). Async; returns Promise<boolean>. Called once at
  // startup from app.js, after the session cache has been restored.
  App.restoreCachedNetwork = restoreCachedNetwork;
  App.computeWalkshed = computeWalkshed;
  // Remove only the downloaded-area outline (leaves the road graph intact) — used by the Layers panel.
  App.clearRoadDownloadArea = function () { _downloadedBboxPolygon = null; updateUI(); };
  App.getWalkNetworkSegments = getWalkNetworkSegments;

  // ---- Network Connectors adapter (only caller: network-connectors.js) ----
  // Stores plain connector geometry + opts, runs rebuildNetwork(), and returns
  // the overlay report ({ addEdges, removeSegIds, joins, orphans } or { reason }).
  App.setNetworkConnectors = function (connectors, opts) {
    _connectors = connectors || [];
    _connectorOpts = opts || {};
    rebuildNetwork();
    return _lastOverlayReport;
  };
  // Raw accessor for the last overlay report — lets network-connectors.js stay in
  // sync even when a base-network reload (which also re-runs applyConnectorOverlay
  // via rebuildNetwork()) happens without going through setNetworkConnectors().
  App.getLastConnectorOverlayReport = function () { return _lastOverlayReport; };

  // ---- Manual street exclusion ----
  // The ONLY write path to _excludedWays: stores the Set, mirrors it into
  // App.networkSettings.excludedWayIds (session cache), saves, rebuilds.
  // updateUI() is required too — rebuildNetwork() alone leaves the walk-network
  // map source stale, so an exclusion changed routing but not the map (past bug).
  App.setExcludedWays = function (ids) {
    ids = ids || [];
    _excludedWays = new Set(ids);
    if (App.networkSettings) App.networkSettings.excludedWayIds = ids.slice();
    if (App.cache && typeof App.cache.save === "function") App.cache.save();
    rebuildNetwork();
    updateUI();
  };

  // ---- Transit Travelshed primitives (js/core/travelshed.js + transit-travelshed.js) ----

  App.computeWalkCostMap = computeWalkCostMap;
  App.computeMultiWalkCostMap = computeMultiWalkCostMap;
  App.multiWalkPolygon = multiWalkPolygon;
  App.nodeKeyToCoord     = keyToCoord;
  App.contourSamples     = contourSamples;
  App.walkKmToPoints     = walkKmToPoints;
  App.computeOffsetWalkCostMap = computeOffsetWalkCostMap;
  App.snapWalk           = function (lngLat) { return snapToNetwork(lngLat, "walk"); };
  App.getRoadDownloadExtent = function () { return _downloadedBboxPolygon; }; // Feature<Polygon|MultiPolygon>|null — for a tile or CDOT network, display only; use App.roadNetworkCoversExtent to test coverage
  App.loadRoadNetworkFromTiles = loadNetworkFromTiles;       // (extentPolygon, pieces?) -> Promise<boolean>
  App.roadNetworkTileRelease = function () { return _tileRelease; }; // "" unless the live network came from FLM walk tiles
  App.loadRoadNetworkFromCdot = loadNetworkFromCdot;         // (extentPolygon, pieces?) -> Promise<boolean>
  App.roadNetworkSource = function () { return _networkSource; };
  App.roadNetworkCdotLayers = function () { return _cdotLayers; }; // "" unless the live network came from CDOT
  App.cdotLastError = function () { return _lastCdotError; };
  App.featureServerLastError = function () { return _lastFsError; };
  App.roadNetworkLastTimings = function () { return _lastTimings; };
  // Counts of the last successful Local FeatureServer load (requests, pages,
  // features, ms, splits, merges), or null. A cached restore leaves it as it was.
  App.featureServerLastStats = function () { return _lastFsStats; };
  App.roadNetworkFeatureServerKey = function () { return _fsKey; }; // "" unless the live network came from the Local FeatureServer
  App.ROAD_SNAP_MAX_KM = SNAP_MAX_KM; // read-only use: sizing areas so the snapped start street is always inside
  App.walkTilesLastError = function () { return _lastTileError; };   // user text of the last failed tile load
  // true when the live network came from the active tile release and
  // extentPolygon (or any of the per-point boxes in `pieces`) reaches past that
  // release's prepared area. Requested cells count as covered even where no
  // tile exists, so the ordinary coverage check passes there; this is what
  // lets a panel warn that results may be clipped.
  App.walkTilesExtentBeyondPrepared = function (extentPolygon, pieces) {
    if (!extentPolygon || !_tileRelease || !tileSourceActive()) return false;
    if (App.walkTilesSource.releaseId() !== _tileRelease) return false;
    var cb = App.walkTilesSource.manifest().coverage.bbox;
    var boxes = (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)];
    for (var i = 0; i < boxes.length; i++) {
      var eb = boxes[i];
      if (eb[0] < cb[0] || eb[1] < cb[1] || eb[2] > cb[2] || eb[3] > cb[3]) return true;
    }
    return false;
  };

  // Are the streets this run needs loaded? A tile network answers by cells
  // (its outline can be several separate rectangles, which
  // turf.booleanContains cannot test); a CDOT or piecewise OpenStreetMap
  // network answers by its boxes; any other network by its rectangle.
  App.roadNetworkCoversExtent = function (extentPolygon, pieces) {
    if (!_graph || !extentPolygon) return false;
    if (_loadedBoxes) {
      // Other layers ticked since this load: not the network the run asks for.
      if (_networkSource === "cdot" && cdotSourceActive() && _cdotLayers !== App.cdotSource.layersKey()) return false;
      // Another layer address since this load: not the network the run asks for.
      if (_networkSource === "featureserver" && fsSourceActive() && _fsKey !== App.featureServerSource.key()) return false;
      return boxesContain(_loadedBoxes, (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)]);
    }
    if (_tileCells && typeof WalkTiles !== "undefined") {
      var boxes = (Array.isArray(pieces) && pieces.length) ? pieces : [turf.bbox(extentPolygon)];
      var keys = WalkTiles.cellKeys(WalkTiles.cellsForBboxes(boxes));
      if (!keys.length) return false;
      for (var i = 0; i < keys.length; i++) {
        if (!_tileCells[keys[i]]) return false;
      }
      return true;
    }
    if (!_downloadedBboxPolygon) return false;
    try { return turf.booleanContains(_downloadedBboxPolygon, extentPolygon); } catch (e) { return false; }
  };

  // Pieces only pay off when the points are far apart; otherwise one rectangle
  // is as small and can be reused later by area.
  function usePieces(extentPolygon, pieces) {
    if (!Array.isArray(pieces) || pieces.length < 2) return false;
    var whole = turf.area(turf.bboxPolygon(turf.bbox(extentPolygon)));
    var sum = 0;
    for (var i = 0; i < pieces.length; i++) sum += turf.area(turf.bboxPolygon(pieces[i]));
    return sum < whole / 2;
  }

  // Caller-supplied-extent download (e.g. Transit Travelshed); see fetchNetworkForBounds().
  // A stored network that already covers the extent is restored instead of
  // re-downloading — Overpass is slow and unreliable, and the user may have
  // only removed the network from the map.
  App.fetchRoadNetworkForExtent = async function (extentPolygon, pieces) {
    // An active FLM tile source replaces the download: local files, no Overpass,
    // and no stored-network lookup first (reading tiles is as fast as a restore).
    if (tileSourceActive()) return loadNetworkFromTiles(extentPolygon, pieces);
    // Same for CDOT: a stored CDOT record is never area-matched, and a fresh
    // query is the comparison the user asked for.
    // Same for the Local FeatureServer. It is kept mutually exclusive with CDOT.
    if (fsSourceActive()) return loadNetworkFromFeatureServer(extentPolygon, pieces);
    if (cdotSourceActive()) return loadNetworkFromCdot(extentPolygon, pieces);
    if (await restoreNetworkCovering(extentPolygon)) return true;
    var bb = turf.bbox(extentPolygon); // [w, s, e, n]
    return fetchNetworkForBounds({ s: bb[1], w: bb[0], n: bb[3], e: bb[2] }, turf.bboxPolygon(bb), usePieces(extentPolygon, pieces) ? pieces : null);
  };

})();
