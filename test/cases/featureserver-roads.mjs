// Golden cases for the FeatureServer road engine (window.FeatureServerRoads,
// js/core/featureserver-roads.js). No deps: the engine touches no geometry library,
// DOM or app state, so it loads in the vm sandbox. Inputs are small hand-written
// shapes that follow the ArcGIS REST layer-metadata, query and feature formats.

const BASE = "http://127.0.0.1:8085/arcgis/rest/services/test/FeatureServer/0";
const BOX = [-105.001, 39.999, -104.994, 40.003];
const PRESET = "flm-pedestrian";
const OUT = ["fid", "highway", "name", "sidewalk", "footway", "way_id", "from_node_id", "to_node_id"];

const field = (name, type) => ({ name, type });
const str = (name) => field(name, "esriFieldTypeString");
const ALL_FIELDS = [
  field("fid", "esriFieldTypeOID"),
  str("highway"), str("name"), str("sidewalk"), str("footway"),
  str("way_id"), str("from_node_id"), str("to_node_id"),
];
const META = {
  geometryType: "esriGeometryPolyline",
  objectIdField: "fid",
  maxRecordCount: 2000,
  fields: ALL_FIELDS,
};

// Distinct positions; the node tests compare their 6-decimal keys.
const P1 = [-105.001, 39.7];
const P2 = [-105.002, 39.71];
const P3 = [-105.003, 39.72];
const M1 = [-105.0015, 39.705];
const M2 = [-105.0025, 39.715];

const line = (coords) => ({ type: "LineString", coordinates: coords });
const feat = (geometry, properties) => ({ type: "Feature", geometry, properties });
const pageOf = (features) => ({ type: "FeatureCollection", features });

// A three-feature loop a-b-c-a: every node sits at one position, so no split or merge.
const LOOP = [
  feat(line([P1, P2]), { fid: 1, highway: "residential", name: "Main St", sidewalk: "both", footway: "", way_id: "100000001", from_node_id: "a", to_node_id: "b" }),
  feat(line([P2, P3]), { fid: 2, highway: "footway", name: null, sidewalk: null, footway: "sidewalk", way_id: null, from_node_id: "b", to_node_id: "c" }),
  feat(line([P3, P1]), { fid: 3, highway: "secondary", name: "Oak", sidewalk: "no", footway: "", way_id: "abc", from_node_id: "c", to_node_id: "a" }),
];

export default {
  scripts: ["js/core/featureserver-roads.js"],
  cases: [
    // ---- parseLayerUrl -----------------------------------------------------
    { id: "parse-url-ok", call: "FeatureServerRoads.parseLayerUrl", args: [BASE] },
    { id: "parse-url-trailing-slash", call: "FeatureServerRoads.parseLayerUrl", args: [BASE + "/"] },
    { id: "parse-url-https", call: "FeatureServerRoads.parseLayerUrl", args: ["https://maps.example.com/arcgis/rest/services/Roads/FeatureServer/12"] },
    { id: "parse-url-query-string", call: "FeatureServerRoads.parseLayerUrl", args: [BASE + "?f=json"] },
    { id: "parse-url-service-root", call: "FeatureServerRoads.parseLayerUrl", args: ["http://127.0.0.1:8085/arcgis/rest/services/test/FeatureServer"] },
    { id: "parse-url-ftp", call: "FeatureServerRoads.parseLayerUrl", args: ["ftp://127.0.0.1/arcgis/rest/services/test/FeatureServer/0"] },
    { id: "parse-url-not-string", call: "FeatureServerRoads.parseLayerUrl", args: [123] },

    // ---- checkMetadata -----------------------------------------------------
    { id: "meta-ok", call: "FeatureServerRoads.checkMetadata", args: [META, PRESET] },
    { id: "meta-not-object", call: "FeatureServerRoads.checkMetadata", args: [null, PRESET] },
    {
      id: "meta-error-body",
      call: "FeatureServerRoads.checkMetadata",
      args: [{ error: { code: 400, message: "Unable to complete operation.", details: ["Invalid layer"] } }, PRESET],
    },
    { id: "meta-unknown-preset", call: "FeatureServerRoads.checkMetadata", args: [META, "no-such-preset"] },
    { id: "meta-point-layer", call: "FeatureServerRoads.checkMetadata", args: [{ ...META, geometryType: "esriGeometryPoint" }, PRESET] },
    {
      id: "meta-no-fields",
      call: "FeatureServerRoads.checkMetadata",
      args: [{ geometryType: "esriGeometryPolyline", objectIdField: "fid", maxRecordCount: 2000 }, PRESET],
    },
    {
      id: "meta-oid-by-type",
      call: "FeatureServerRoads.checkMetadata",
      args: [{ geometryType: "esriGeometryPolyline", maxRecordCount: 2000, fields: ALL_FIELDS }, PRESET],
    },
    {
      id: "meta-no-oid",
      call: "FeatureServerRoads.checkMetadata",
      args: [{
        geometryType: "esriGeometryPolyline",
        maxRecordCount: 2000,
        fields: [field("fid", "esriFieldTypeInteger"), ...ALL_FIELDS.slice(1)],
      }, PRESET],
    },
    {
      id: "meta-missing-highway",
      call: "FeatureServerRoads.checkMetadata",
      args: [{ ...META, fields: ALL_FIELDS.filter((f) => f.name !== "highway") }, PRESET],
    },
    {
      id: "meta-only-highway",
      call: "FeatureServerRoads.checkMetadata",
      args: [{
        geometryType: "esriGeometryPolyline",
        objectIdField: "fid",
        maxRecordCount: 2000,
        fields: [field("fid", "esriFieldTypeOID"), str("highway")],
      }, PRESET],
    },
    { id: "meta-bad-maxrecord", call: "FeatureServerRoads.checkMetadata", args: [{ ...META, maxRecordCount: "x" }, PRESET] },

    // ---- pageUrl -----------------------------------------------------------
    { id: "page-url-offset-0", call: "FeatureServerRoads.pageUrl", args: [BASE, BOX, 0, "fid", OUT, 2000] },
    { id: "page-url-offset-4000", call: "FeatureServerRoads.pageUrl", args: [BASE, BOX, 4000, "fid", OUT, 2000] },
    { id: "page-url-err-bbox", call: "FeatureServerRoads._test.pageUrlError", args: [BASE, [1, 2, 3], 0, "fid", OUT, 2000] },
    { id: "page-url-err-base", call: "FeatureServerRoads._test.pageUrlError", args: ["", BOX, 0, "fid", OUT, 2000] },
    { id: "page-url-err-pagesize", call: "FeatureServerRoads._test.pageUrlError", args: [BASE, BOX, 0, "fid", OUT, 0] },
    { id: "page-url-no-error", call: "FeatureServerRoads._test.pageUrlError", args: [BASE, BOX, 0, "fid", OUT, 2000] },

    // ---- hasMore -----------------------------------------------------------
    { id: "has-more-top", call: "FeatureServerRoads.hasMore", args: [{ type: "FeatureCollection", features: [], exceededTransferLimit: true }] },
    { id: "has-more-props", call: "FeatureServerRoads.hasMore", args: [{ type: "FeatureCollection", features: [], properties: { exceededTransferLimit: true } }] },
    { id: "has-more-none", call: "FeatureServerRoads.hasMore", args: [{ type: "FeatureCollection", features: [] }] },

    // ---- validatePage ------------------------------------------------------
    {
      id: "validate-ok",
      call: "FeatureServerRoads.validatePage",
      args: [pageOf([feat(line([P1, P2]), { fid: 1 }), feat(line([P2, P3]), { fid: 2 })]), "fid"],
    },
    {
      id: "validate-no-oid",
      call: "FeatureServerRoads.validatePage",
      args: [pageOf([feat(line([P1, P2]), { fid: 1 }), feat(line([P2, P3]), { highway: "x" })]), "fid"],
    },
    {
      id: "validate-point-geometry",
      call: "FeatureServerRoads.validatePage",
      args: [pageOf([feat({ type: "Point", coordinates: P1 }, { fid: 1 })]), "fid"],
    },
    {
      id: "validate-range",
      call: "FeatureServerRoads.validatePage",
      args: [pageOf([feat(line([P1, [200, 39.7]]), { fid: 1 })]), "fid"],
    },

    // ---- toRoadGeoJSON -----------------------------------------------------
    { id: "to-geojson-basic", call: "FeatureServerRoads.toRoadGeoJSON", args: [LOOP, PRESET, "fid"] },
    {
      id: "to-geojson-duplicate",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[LOOP[0], feat(line([P1, P2]), { ...LOOP[0].properties, highway: "primary" })], PRESET, "fid"],
    },
    {
      id: "to-geojson-skips",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        null,
        { type: "Feature", geometry: null, properties: { fid: 1 } },
        { type: "Feature", geometry: line([P1, P2]) },
        feat(line([P1, P2]), { fid: "7", highway: "residential" }),
        feat(line([P1, P2]), { fid: 9, highway: "residential", way_id: "9" }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-split",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat(line([P1, P2]), { fid: 1, highway: "primary", from_node_id: "a", to_node_id: "b" }),
        feat(line([P2, P3]), { fid: 2, highway: "primary", from_node_id: "b", to_node_id: "a" }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-merge",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat(line([P1, P2]), { fid: 1, highway: "primary", from_node_id: "a", to_node_id: "b" }),
        feat(line([P1, P3]), { fid: 2, highway: "primary", from_node_id: "z", to_node_id: "c" }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-multiline-endpoints",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat({ type: "MultiLineString", coordinates: [[P1, M1], [M2, P2]] }, { fid: 1, highway: "primary", from_node_id: "p", to_node_id: "q" }),
        feat(line([P2, P1]), { fid: 2, highway: "primary", from_node_id: "q", to_node_id: "p" }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-no-node-fields",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat(line([P1, P2]), { fid: 1, highway: "residential", way_id: "5" }),
        feat(line([P2, P3]), { fid: 2, highway: "primary", way_id: "6" }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-numeric-wayid",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat(line([P1, P2]), { fid: 1, highway: "residential", way_id: 123 }),
        feat(line([P2, P3]), { fid: 2, highway: "residential", way_id: 1.5 }),
      ], PRESET, "fid"],
    },
    {
      id: "to-geojson-null-fields",
      call: "FeatureServerRoads.toRoadGeoJSON",
      args: [[
        feat(line([P1, P2]), { fid: 1, highway: null, name: null, sidewalk: null, footway: null, way_id: "7" }),
      ], PRESET, "fid"],
    },
    { id: "to-geojson-unknown-preset", call: "FeatureServerRoads.toRoadGeoJSON", args: [LOOP, "no-such-preset", "fid"] },
    { id: "to-geojson-not-array", call: "FeatureServerRoads.toRoadGeoJSON", args: ["x", PRESET, "fid"] },
  ],
};
