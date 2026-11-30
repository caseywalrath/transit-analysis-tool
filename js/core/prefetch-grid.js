// js/core/prefetch-grid.js
// Pure grid arithmetic for a fixed longitude/latitude grid of square cells
// (window.PrefetchGrid). Finds the squares a box touches, gives each square its
// rectangle and key, and orders and filters the squares that are still to fetch.
// CONSTRAINT: plain-value code only (no geometry library, no DOM, no network calls,
// no app state) so the golden harness can load it into a bare vm sandbox.
// squaresForBox, squaresForBoxes, squareRect and orderByDistance throw only for a bad
// square size; a box, point or set argument that is not usable returns [] or null.

(function () {
  "use strict";

  // Grid units per degree. Grid coordinates are whole numbers so that a box edge meant
  // to sit on a grid line is exactly on it; floating-point division would leave it a
  // hair to one side and add a square that was not asked for.
  var SCALE = 1e7;

  // Approximate kilometres per degree of latitude, and of longitude at the equator
  // (WGS84 arc lengths).
  var KM_PER_DEG_LAT = 110.574;
  var KM_PER_DEG_LON_EQUATOR = 111.320;

  // Below this cosine of latitude the longitude span is undefined near a pole, so the
  // whole longitude range is used instead.
  var POLE_COS = 1e-6;

  function isFiniteNumber(x) {
    return typeof x === "number" && isFinite(x);
  }

  function isPositiveInteger(x) {
    return isFiniteNumber(x) && x > 0 && Math.floor(x) === x;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  // Checked before any grid arithmetic. A size that rounds to less than one grid unit
  // would divide by zero, so it is refused with the same message as a non-positive size.
  function gridSize(sizeDeg) {
    if (!isFiniteNumber(sizeDeg) || sizeDeg <= 0) throw new Error("Invalid square size");
    var s = Math.round(sizeDeg * SCALE);
    if (s < 1) throw new Error("Invalid square size");
    return s;
  }

  // A box is [w, s, e, n]. Zero-width and zero-height boxes are valid, because a point
  // query is a box with equal edges.
  function isBox(box) {
    if (!Array.isArray(box) || box.length !== 4) return false;
    for (var k = 0; k < 4; k++) {
      if (!isFiniteNumber(box[k])) return false;
    }
    return box[0] <= box[2] && box[1] <= box[3] &&
      box[0] >= -180 && box[2] <= 180 && box[1] >= -90 && box[3] <= 90;
  }

  function gridX(lon) {
    return Math.round((lon + 180) * SCALE);
  }

  function gridY(lat) {
    return Math.round((lat + 90) * SCALE);
  }

  // Last cell index touched by the interval [lo, hi] in grid units. An upper edge that
  // sits exactly on a grid line does not claim the cell beyond it, so a box that fills
  // one cell gets one square. A zero-width interval still gets the cell it lies in.
  function lastIndex(lo, hi, s) {
    if (hi > lo && hi % s === 0) return hi / s - 1;
    return Math.floor(hi / s);
  }

  function squareKey(col, row) {
    return String(col) + "_" + String(row);
  }

  // Row-major order (rows ascending, then columns ascending) so callers can walk the
  // result in a fixed sequence.
  function squaresForBox(box, sizeDeg) {
    var s = gridSize(sizeDeg);
    if (!isBox(box)) return [];
    var x0 = gridX(box[0]);
    var y0 = gridY(box[1]);
    var x1 = gridX(box[2]);
    var y1 = gridY(box[3]);
    var colMin = Math.floor(x0 / s);
    var colMax = lastIndex(x0, x1, s);
    var rowMin = Math.floor(y0 / s);
    var rowMax = lastIndex(y0, y1, s);
    var out = [];
    for (var row = rowMin; row <= rowMax; row++) {
      for (var col = colMin; col <= colMax; col++) {
        out.push({ col: col, row: row, key: squareKey(col, row) });
      }
    }
    return out;
  }

  // The size is checked before the list, so a bad size throws even when the list is
  // empty or not an array.
  function squaresForBoxes(boxes, sizeDeg) {
    gridSize(sizeDeg);
    if (!Array.isArray(boxes)) return [];
    var seen = Object.create(null);
    var out = [];
    for (var i = 0; i < boxes.length; i++) {
      var found = squaresForBox(boxes[i], sizeDeg);
      for (var j = 0; j < found.length; j++) {
        if (seen[found[j].key] !== true) {
          seen[found[j].key] = true;
          out.push(found[j]);
        }
      }
    }
    out.sort(function (a, b) {
      return (a.row - b.row) || (a.col - b.col);
    });
    return out;
  }

  // Returns [w, s, e, n]. Edges are computed from integer grid units and divided back
  // to degrees, so a rect round-trips through squaresForBox to the same square.
  function squareRect(col, row, sizeDeg) {
    var s = gridSize(sizeDeg);
    return [
      (col * s) / SCALE - 180,
      (row * s) / SCALE - 90,
      ((col + 1) * s) / SCALE - 180,
      ((row + 1) * s) / SCALE - 90
    ];
  }

  // A box of km around a point, for limiting which squares a search can reach. The
  // longitude span is widened by 1/cos(lat), so near a pole, or where the span would
  // exceed 180 degrees, the whole longitude range is used so the point is still covered.
  function reachBox(lon, lat, km) {
    if (!isFiniteNumber(lon) || !isFiniteNumber(lat) || !isFiniteNumber(km) || km < 0) {
      return null;
    }
    var dLat = km / KM_PER_DEG_LAT;
    var cosLat = Math.cos(lat * Math.PI / 180);
    var dLon = km / (KM_PER_DEG_LON_EQUATOR * cosLat);
    var w = -180;
    var e = 180;
    if (cosLat >= POLE_COS && dLon <= 180) {
      w = lon - dLon;
      e = lon + dLon;
    }
    return [
      clamp(w, -180, 180),
      clamp(lat - dLat, -90, 90),
      clamp(e, -180, 180),
      clamp(lat + dLat, -90, 90)
    ];
  }

  // Distance is measured from each square's centre to the point. Longitude degrees
  // shrink with latitude, so the east-west offset is scaled by cos(lat) to make the
  // ranking match real distance. Ties fall to key order so the result is deterministic.
  // The input array is not changed.
  function orderByDistance(squares, lon, lat, sizeDeg) {
    gridSize(sizeDeg);
    if (!Array.isArray(squares)) return [];
    var cosLat = Math.cos(lat * Math.PI / 180);
    var items = squares.map(function (sq) {
      var r = squareRect(sq.col, sq.row, sizeDeg);
      var dx = ((r[0] + r[2]) / 2 - lon) * cosLat;
      var dy = (r[1] + r[3]) / 2 - lat;
      return { sq: sq, key: sq.key, d2: dx * dx + dy * dy };
    });
    items.sort(function (a, b) {
      if (a.d2 !== b.d2) return a.d2 < b.d2 ? -1 : 1;
      if (a.key !== b.key) return a.key < b.key ? -1 : 1;
      return 0;
    });
    return items.map(function (it) {
      return it.sq;
    });
  }

  // A set entry counts only when its value is exactly true, so a key set to false is
  // still treated as not marked.
  function isMarked(set, key) {
    return set !== null && set !== undefined && set[key] === true;
  }

  // Returns the first max squares, in input order, that are neither ready nor bad. A
  // max that is not a positive integer means no limit.
  function squaresToFetch(squares, readySet, badSet, max) {
    if (!Array.isArray(squares)) return [];
    var limit = isPositiveInteger(max) ? max : Infinity;
    var out = [];
    for (var i = 0; i < squares.length && out.length < limit; i++) {
      var key = squares[i].key;
      if (isMarked(readySet, key) || isMarked(badSet, key)) continue;
      out.push(squares[i]);
    }
    return out;
  }

  // The rectangle of all squares that cover a box: what a load of those
  // squares holds. One rectangle per box, so a coverage test that asks whether
  // a box lies inside ONE loaded rectangle still works when the box spans
  // several squares. null for an invalid box. Throws only for a bad size.
  function coverRect(box, sizeDeg) {
    var squares = squaresForBox(box, sizeDeg);
    if (!squares.length) return null;
    var first = squares[0], last = squares[squares.length - 1];
    var a = squareRect(first.col, first.row, sizeDeg);
    var b = squareRect(last.col, last.row, sizeDeg);
    // Rounded to the grid's own precision: floating point leaves edges like
    // 40.599999999999994, and a box edge exactly on that grid line must still
    // count as inside.
    function r(v) { return Math.round(v * SCALE) / SCALE; }
    return [r(a[0]), r(a[1]), r(b[2]), r(b[3])];
  }

  var PrefetchGrid = {
    SCALE: SCALE,
    squareKey: squareKey,
    squaresForBox: squaresForBox,
    squaresForBoxes: squaresForBoxes,
    squareRect: squareRect,
    reachBox: reachBox,
    orderByDistance: orderByDistance,
    squaresToFetch: squaresToFetch,
    coverRect: coverRect
  };

  // Test-only: the golden harness records return values, not thrown errors, so the
  // message of a refused call is captured here. The guard is a bare name check, which
  // the browser never satisfies, so nothing extra is exposed in the app.
  if (typeof __MAT_TEST__ !== "undefined" && __MAT_TEST__) {
    PrefetchGrid._test = {
      error: function (fnName, argsArray) {
        try {
          PrefetchGrid[fnName].apply(null, argsArray);
          return null;
        } catch (e) {
          return e.message;
        }
      }
    };
  }

  window.PrefetchGrid = PrefetchGrid;

})();
