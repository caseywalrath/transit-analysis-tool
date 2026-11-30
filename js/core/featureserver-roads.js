// js/core/featureserver-roads.js
// Pure engine for an ArcGIS FeatureServer line layer as a street source
// (window.FeatureServerRoads). Parses the layer address, checks the layer metadata,
// builds the query URL for one page, checks one parsed page, and maps the service's
// fields onto the properties the road-network builder reads.
// CONSTRAINT: plain-value code only (no geometry library, no DOM, no network
// calls, no app state) so the golden harness can load it into a bare vm sandbox.
// pageUrl is the only function that throws (its caller decides what to report);
// everything else returns { ok: false, error }, null, an empty collection or a count.

(function () {
  "use strict";

  // Added to the object id when the service gives no usable way id, so a feature
  // without one still gets an id that cannot collide with a real OpenStreetMap way.
  var WAYID_BASE = 30000000000;

  var DEFAULT_PRESET = "flm-pedestrian";

  // Used when the service does not state a usable maxRecordCount. A smaller page size
  // only means more requests, so this is the safe side of an unknown limit.
  var FALLBACK_MAX_RECORD_COUNT = 1000;

  // Keys are the roles the road builder reads; values are the service's field names.
  // required lists roles the layer must have; any other role may be absent and is
  // reported in missingOptional instead of refusing the layer.
  var PRESETS = {
    "flm-pedestrian": {
      required: ["highway"],
      fields: {
        highway: "highway",
        name: "name",
        sidewalk: "sidewalk",
        footway: "footway",
        wayId: "way_id",
        fromNode: "from_node_id",
        toNode: "to_node_id"
      }
    }
  };

  var LAYER_ADDRESS_ERROR = "Enter a layer address ending in /FeatureServer/<number>";

  // Scheme and host, then an optional path, then /FeatureServer/<digits>, with at most
  // one trailing slash. The query string and fragment are rejected separately, because
  // the base is joined with "/query" and a pasted "?f=json" would break that URL.
  var LAYER_ADDRESS = /^https?:\/\/[^\/]+(\/.*)?\/FeatureServer\/([0-9]+)\/?$/;

  function hasOwn(o, key) {
    return Object.prototype.hasOwnProperty.call(o, key);
  }

  function isObject(x) {
    return x !== null && typeof x === "object" && !Array.isArray(x);
  }

  function isFiniteNumber(x) {
    return typeof x === "number" && isFinite(x);
  }

  function isPositiveInteger(x) {
    return isFiniteNumber(x) && x > 0 && Math.floor(x) === x;
  }

  // A missing attribute becomes "" so it never shows up as the word "undefined"
  // in a class or a name.
  function text(v) {
    return v === null || v === undefined ? "" : String(v);
  }

  function isBbox(bbox) {
    if (!Array.isArray(bbox) || bbox.length !== 4) return false;
    for (var k = 0; k < 4; k++) {
      if (!isFiniteNumber(bbox[k])) return false;
    }
    return true;
  }

  // Accepts only a plain http(s) address that ends in /FeatureServer/<layer>. The
  // trailing slash is dropped so the base can always take "/query" directly.
  function parseLayerUrl(url) {
    if (typeof url !== "string") return { ok: false, error: LAYER_ADDRESS_ERROR };
    var s = url.trim();
    var m = LAYER_ADDRESS.exec(s);
    if (!m || s.indexOf("?") !== -1 || s.indexOf("#") !== -1) {
      return { ok: false, error: LAYER_ADDRESS_ERROR };
    }
    var base = s.charAt(s.length - 1) === "/" ? s.slice(0, -1) : s;
    return { ok: true, base: base, layerId: Number(m[2]) };
  }

  function hasFieldNamed(fields, name) {
    for (var i = 0; i < fields.length; i++) {
      if (isObject(fields[i]) && fields[i].name === name) return true;
    }
    return false;
  }

  // The layer's own objectIdField wins when it names a real field. Otherwise the
  // service's OID-typed field is used, since some layers report the id only by type.
  // Returns "" when neither exists.
  function findObjectIdField(meta, fields) {
    if (typeof meta.objectIdField === "string" && meta.objectIdField !== "" &&
        hasFieldNamed(fields, meta.objectIdField)) {
      return meta.objectIdField;
    }
    for (var i = 0; i < fields.length; i++) {
      var f = fields[i];
      if (isObject(f) && f.type === "esriFieldTypeOID" && typeof f.name === "string" && f.name !== "") {
        return f.name;
      }
    }
    return "";
  }

  // Checks run in this order and the first failure is returned. A server error body
  // comes first because it carries no field list, so no later check could pass.
  function checkMetadata(meta, presetName) {
    if (!isObject(meta)) return { ok: false, error: "layer metadata is not a JSON object" };

    if (isObject(meta.error)) {
      var code = meta.error.code;
      var details = meta.error.details;
      return {
        ok: false,
        error: "server error " +
          (code !== null && code !== undefined ? code + " " : "") +
          (meta.error.message || "") +
          (Array.isArray(details) && details.length > 0 ? " (" + details.join("; ") + ")" : "")
      };
    }

    if (!hasOwn(PRESETS, presetName)) {
      return { ok: false, error: "unknown field preset " + presetName };
    }
    var preset = PRESETS[presetName];

    if (meta.geometryType !== "esriGeometryPolyline") {
      return { ok: false, error: "layer is not a line layer (geometryType " + text(meta.geometryType) + ")" };
    }

    if (!Array.isArray(meta.fields)) {
      return { ok: false, error: "layer metadata has no field list" };
    }
    var fields = meta.fields;

    var objectIdField = findObjectIdField(meta, fields);
    if (objectIdField === "") {
      return { ok: false, error: "layer has no object ID field" };
    }

    var required = preset.required;
    for (var r = 0; r < required.length; r++) {
      var needed = preset.fields[required[r]];
      if (!hasFieldNamed(fields, needed)) {
        return { ok: false, error: "service lacks field \"" + needed + "\"" };
      }
    }

    var mrc = meta.maxRecordCount;
    var outFields = [objectIdField];
    var missingOptional = [];
    var roles = Object.keys(preset.fields);
    for (var k = 0; k < roles.length; k++) {
      var role = roles[k];
      var name = preset.fields[role];
      if (hasFieldNamed(fields, name)) {
        outFields.push(name);
      } else if (required.indexOf(role) === -1) {
        missingOptional.push(name);
      }
    }

    return {
      ok: true,
      objectIdField: objectIdField,
      maxRecordCount: isPositiveInteger(mrc) ? mrc : FALLBACK_MAX_RECORD_COUNT,
      outFields: outFields,
      missingOptional: missingOptional
    };
  }

  // Parameter order is the order the CDOT engine uses; the golden test compares the
  // whole string, so a reordering is a visible change.
  function pageUrl(base, bbox, offset, objectIdField, outFields, pageSize) {
    if (!isBbox(bbox)) throw new Error("Invalid bbox");
    if (typeof base !== "string" || base === "") throw new Error("Invalid layer address");
    if (!isPositiveInteger(pageSize)) throw new Error("Invalid page size");
    var off = offset === undefined || offset === null ? 0 : offset;
    var geometry = bbox.map(function (v) { return v.toFixed(6); }).join(",");
    var params = [
      ["where", "1=1"],
      ["geometry", geometry],
      ["geometryType", "esriGeometryEnvelope"],
      ["inSR", "4326"],
      ["spatialRel", "esriSpatialRelIntersects"],
      ["outFields", outFields.join(",")],
      ["outSR", "4326"],
      ["returnGeometry", "true"],
      ["returnZ", "false"],
      ["returnM", "false"],
      ["orderByFields", objectIdField],
      ["resultOffset", String(off)],
      ["resultRecordCount", String(pageSize)],
      ["f", "geojson"]
    ];
    var query = params.map(function (pair) {
      return pair[0] + "=" + encodeURIComponent(pair[1]);
    }).join("&");
    return base + "/query?" + query;
  }

  // The server sets the flag at the top level and, in some responses, under
  // properties too. Either one means another page follows.
  function hasMore(page) {
    if (!isObject(page)) return false;
    if (page.exceededTransferLimit === true) return true;
    return isObject(page.properties) && page.properties.exceededTransferLimit === true;
  }

  // Returns "" when every position is valid, otherwise "malformed" or "range".
  // nesting 0 is a LineString (positions directly), 1 a MultiLineString (lines of positions).
  function coordinateProblem(coords, nesting) {
    if (!Array.isArray(coords)) return "malformed";
    var i;
    if (nesting > 0) {
      for (i = 0; i < coords.length; i++) {
        var inner = coordinateProblem(coords[i], nesting - 1);
        if (inner !== "") return inner;
      }
      return "";
    }
    for (i = 0; i < coords.length; i++) {
      var p = coords[i];
      if (!Array.isArray(p) || !isFiniteNumber(p[0]) || !isFiniteNumber(p[1])) return "malformed";
      if (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90) return "range";
    }
    return "";
  }

  // Checks run in the same order as the CDOT engine, page-wide: the whole page's
  // geometry types are checked before any coordinate, and coordinates before the
  // object id. A failing page is never loaded, so the first error is the one the user sees.
  function validatePage(page, objectIdField) {
    if (!isObject(page) || page.type !== "FeatureCollection") {
      return { ok: false, error: "not a FeatureCollection" };
    }
    if (!Array.isArray(page.features)) {
      return { ok: false, error: "features is not an array" };
    }
    var i;
    for (i = 0; i < page.features.length; i++) {
      var geom = isObject(page.features[i]) ? page.features[i].geometry : null;
      var gt = isObject(geom) ? geom.type : undefined;
      if (gt !== "LineString" && gt !== "MultiLineString") {
        return { ok: false, error: "feature " + i + " has geometry type " + text(gt) };
      }
    }
    for (i = 0; i < page.features.length; i++) {
      var g = page.features[i].geometry;
      var problem = coordinateProblem(g.coordinates, g.type === "MultiLineString" ? 1 : 0);
      if (problem === "range") {
        return { ok: false, error: "feature " + i + " has a coordinate outside longitude/latitude range" };
      }
      if (problem === "malformed") {
        return { ok: false, error: "feature " + i + " has malformed coordinates" };
      }
    }
    for (i = 0; i < page.features.length; i++) {
      var props = page.features[i].properties;
      if (!isObject(props) || !isFiniteNumber(props[objectIdField])) {
        return { ok: false, error: "feature " + i + " has no " + objectIdField };
      }
    }
    return { ok: true };
  }

  // A way id from the service: a digit string or a whole number in range becomes the
  // id; anything else falls back to WAYID_BASE plus the object id.
  function wayIdOf(v, oid) {
    if (typeof v === "string" && /^[0-9]{1,15}$/.test(v)) return Number(v);
    if (isFiniteNumber(v) && Math.floor(v) === v && v >= 0 && v <= 999999999999999) return v;
    return WAYID_BASE + oid;
  }

  // Position key for the node check. Rounded to 6 decimals (about 0.1 m) so two ends
  // of one junction that differ only in floating-point noise still match.
  function positionKey(p) {
    if (!Array.isArray(p) || p.length !== 2 || !isFiniteNumber(p[0]) || !isFiniteNumber(p[1])) {
      return null;
    }
    return p[0].toFixed(6) + "," + p[1].toFixed(6);
  }

  // First and last position of a line, or null when the geometry is not a line.
  function lineEnds(geom) {
    var c = geom.coordinates;
    if (!Array.isArray(c) || c.length === 0) return null;
    if (geom.type === "LineString") return { first: c[0], last: c[c.length - 1] };
    if (geom.type === "MultiLineString") {
      var lastPart = c[c.length - 1];
      return {
        first: Array.isArray(c[0]) ? c[0][0] : undefined,
        last: Array.isArray(lastPart) && lastPart.length > 0 ? lastPart[lastPart.length - 1] : undefined
      };
    }
    return null;
  }

  // Counts the distinct partners of each id, so one pass finds both a node at two
  // positions and two nodes at one position.
  function addPair(table, id, partner) {
    var entry = table[id];
    if (entry === undefined) {
      entry = { n: 0, seen: Object.create(null) };
      table[id] = entry;
    }
    if (entry.seen[partner] !== true) {
      entry.seen[partner] = true;
      entry.n++;
    }
  }

  function countShared(table) {
    var n = 0;
    for (var k in table) {
      if (table[k].n > 1) n++;
    }
    return n;
  }

  // Input: the features of one layer with every page already concatenated. A feature
  // that is not an object, has no geometry or properties object, or has no numeric
  // object id is counted as skipped. A feature whose object id was already output is
  // kept once and counted as a duplicate.
  // The node check is a diagnostic, not a repair. A node id at two positions (splits)
  // or two node ids at one position (merges) means the from/to fields disagree with
  // the geometry, so a graph built from them could join the wrong places.
  function toRoadGeoJSON(features, presetName, objectIdField) {
    var out = [];
    var report = { features: 0, duplicates: 0, skipped: 0, nodeCheck: false, splits: 0, merges: 0 };
    if (!hasOwn(PRESETS, presetName) || !Array.isArray(features)) {
      return { geojson: { type: "FeatureCollection", features: out }, report: report };
    }
    var fields = PRESETS[presetName].fields;
    var seen = Object.create(null);
    var keysByNode = Object.create(null);
    var nodesByKey = Object.create(null);

    for (var i = 0; i < features.length; i++) {
      var f = features[i];
      if (!isObject(f) || !isObject(f.geometry) || !isObject(f.properties) ||
          !isFiniteNumber(f.properties[objectIdField])) {
        report.skipped++;
        continue;
      }
      var p = f.properties;
      var oid = p[objectIdField];
      var idKey = String(oid);
      if (seen[idKey] === true) {
        report.duplicates++;
        continue;
      }
      seen[idKey] = true;

      var fromId = text(p[fields.fromNode]);
      var toId = text(p[fields.toNode]);
      out.push({
        type: "Feature",
        geometry: f.geometry,
        properties: {
          highway: text(p[fields.highway]),
          // Why foot is always "yes": every line in a prepared pedestrian network
          // already passed its pedestrian eligibility rules, the same assumption the
          // FLM tile reader makes. Without it the road builder would block a trunk or
          // motorway segment the source accepted.
          foot: "yes",
          name: text(p[fields.name]),
          sidewalk: text(p[fields.sidewalk]),
          footway: text(p[fields.footway]),
          wayId: wayIdOf(p[fields.wayId], oid),
          fsId: oid
        }
      });
      report.features++;
      if (fromId !== "") report.nodeCheck = true;

      var ends = lineEnds(f.geometry);
      if (ends) {
        var firstKey = positionKey(ends.first);
        var lastKey = positionKey(ends.last);
        if (fromId !== "" && firstKey !== null) {
          addPair(keysByNode, fromId, firstKey);
          addPair(nodesByKey, firstKey, fromId);
        }
        if (toId !== "" && lastKey !== null) {
          addPair(keysByNode, toId, lastKey);
          addPair(nodesByKey, lastKey, toId);
        }
      }
    }

    report.splits = countShared(keysByNode);
    report.merges = countShared(nodesByKey);
    return { geojson: { type: "FeatureCollection", features: out }, report: report };
  }

  var FeatureServerRoads = {
    PRESETS: PRESETS,
    DEFAULT_PRESET: DEFAULT_PRESET,
    parseLayerUrl: parseLayerUrl,
    checkMetadata: checkMetadata,
    pageUrl: pageUrl,
    hasMore: hasMore,
    validatePage: validatePage,
    toRoadGeoJSON: toRoadGeoJSON,
    WAYID_BASE: WAYID_BASE
  };

  // Test-only: the golden harness records return values, not thrown errors, so the
  // pageUrl error text is captured here. The guard is a bare name check, which the
  // browser never satisfies, so nothing extra is exposed in the app.
  if (typeof __MAT_TEST__ !== "undefined" && __MAT_TEST__) {
    FeatureServerRoads._test = {
      pageUrlError: function (base, bbox, offset, objectIdField, outFields, pageSize) {
        try {
          pageUrl(base, bbox, offset, objectIdField, outFields, pageSize);
          return null;
        } catch (e) {
          return e.message;
        }
      }
    };
  }

  window.FeatureServerRoads = FeatureServerRoads;

})();
