"""Read-only, local-only ArcGIS-FeatureServer-style HTTP interface for a GeoPackage.

Binds 127.0.0.1 only. Never writes to the file or its folder.
"""

import argparse
import json
import math
import pathlib
import re
import sqlite3
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs, unquote, urlsplit

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import gpkg_common  # noqa: E402

HOST = "127.0.0.1"
R_EARTH = 6378137.0

CORS = (
    ("Access-Control-Allow-Origin", "*"),
    ("Access-Control-Allow-Private-Network", "true"),
)


class QueryError(Exception):
    def __init__(self, code, detail):
        Exception.__init__(self, detail)
        self.code = code
        self.detail = detail


def error_body(code, detail):
    return {"error": {"code": code, "message": "Unable to complete operation.", "details": [detail]}}


# ---------- field and geometry-type mapping ----------

def esri_field_type(col):
    if col["pk"]:
        return "esriFieldTypeOID"
    t = col["type"]
    if "INT64" in t or "BIGINT" in t:
        return "esriFieldTypeBigInteger"
    if "INT" in t or t == "BOOLEAN":
        return "esriFieldTypeInteger"
    if "REAL" in t or "DOUBLE" in t or "FLOAT" in t:
        return "esriFieldTypeDouble"
    return "esriFieldTypeString"


def esri_geometry_type(name):
    if "POINT" in name:
        return "esriGeometryPoint"
    if "POLYGON" in name:
        return "esriGeometryPolygon"
    return "esriGeometryPolyline"


# ---------- geometry maths ----------

def _clip_hits(x0, y0, x1, y1, xmin, ymin, xmax, ymax):
    """Liang-Barsky: does the segment touch the closed rectangle?"""
    dx = x1 - x0
    dy = y1 - y0
    t0, t1 = 0.0, 1.0
    for p, q in ((-dx, x0 - xmin), (dx, xmax - x0), (-dy, y0 - ymin), (dy, ymax - y0)):
        if p == 0:
            if q < 0:
                return False
        else:
            t = q / p
            if p < 0:
                if t > t1:
                    return False
                if t > t0:
                    t0 = t
            else:
                if t < t0:
                    return False
                if t < t1:
                    t1 = t
    return True


def _line_hits(coords, box):
    xmin, ymin, xmax, ymax = box
    for x, y in coords:
        if xmin <= x <= xmax and ymin <= y <= ymax:
            return True
    for i in range(len(coords) - 1):
        a = coords[i]
        b = coords[i + 1]
        if _clip_hits(a[0], a[1], b[0], b[1], xmin, ymin, xmax, ymax):
            return True
    return False


def geometry_intersects(geom, box):
    if geom is None:
        return False
    t = geom["type"]
    if t == "Point":
        x, y = geom["coordinates"]
        return box[0] <= x <= box[2] and box[1] <= y <= box[3]
    if t == "LineString":
        return _line_hits(geom["coordinates"], box)
    if t == "MultiLineString":
        return any(_line_hits(part, box) for part in geom["coordinates"])
    return False


def make_mercator_rounder(resolution):
    def snap_pt(p):
        lon, lat = p[0], max(-85.0511287798, min(85.0511287798, p[1]))
        x = R_EARTH * math.radians(lon)
        y = R_EARTH * math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))
        x = round(x / resolution) * resolution
        y = round(y / resolution) * resolution
        return [math.degrees(x / R_EARTH),
                math.degrees(2 * math.atan(math.exp(y / R_EARTH)) - math.pi / 2)]

    def apply(geom):
        if geom is None:
            return None
        t = geom["type"]
        c = geom["coordinates"]
        if t == "Point":
            return {"type": t, "coordinates": snap_pt(c)}
        if t == "LineString":
            return {"type": t, "coordinates": [snap_pt(p) for p in c]}
        return {"type": t, "coordinates": [[snap_pt(p) for p in part] for part in c]}
    return apply


# ---------- parameter parsing ----------

def _int_param(params, name, default, minimum):
    raw = params.get(name)
    if raw is None or raw.strip() == "":
        return default
    if not re.fullmatch(r"-?\d+", raw.strip()):
        raise QueryError(400, "'%s' parameter is invalid" % name)
    v = int(raw.strip())
    if v < minimum:
        raise QueryError(400, "'%s' parameter is invalid" % name)
    return v


def _check_sr(params, name):
    raw = params.get(name)
    if raw is None or raw.strip() == "":
        return
    raw = raw.strip()
    if raw == "4326":
        return
    try:
        obj = json.loads(raw)
        if isinstance(obj, dict) and (obj.get("wkid") == 4326 or obj.get("latestWkid") == 4326):
            return
    except ValueError:
        pass
    raise QueryError(400, "'%s' parameter is invalid" % name)


def parse_envelope(params):
    raw = params.get("geometry")
    if raw is None or raw.strip() == "":
        return None
    gt = params.get("geometryType")
    if gt not in (None, "", "esriGeometryEnvelope"):
        raise QueryError(400, "'geometryType' parameter is invalid")
    raw = raw.strip()
    try:
        if raw.startswith("{"):
            obj = json.loads(raw)
            sr = obj.get("spatialReference")
            if isinstance(sr, dict) and sr.get("wkid", sr.get("latestWkid", 4326)) != 4326:
                raise QueryError(400, "'geometry' parameter is invalid")
            vals = [float(obj[k]) for k in ("xmin", "ymin", "xmax", "ymax")]
        else:
            parts = raw.split(",")
            if len(parts) != 4:
                raise ValueError("count")
            vals = [float(p) for p in parts]
    except QueryError:
        raise
    except (ValueError, KeyError, TypeError, AttributeError):
        raise QueryError(400, "'geometry' parameter is invalid")
    if not all(math.isfinite(v) for v in vals):
        raise QueryError(400, "'geometry' parameter is invalid")
    if vals[0] > vals[2] or vals[1] > vals[3]:
        raise QueryError(400, "'geometry' parameter is invalid")
    return tuple(vals)


# ---------- the service ----------

class Service(object):
    def __init__(self, args, layers, path):
        self.args = args
        self.layers = layers
        self.path = path
        self.name = args.service_name
        self.prefix = "/arcgis/rest/services/%s/FeatureServer" % self.name
        self.query_count = 0
        self.lock = threading.Lock()
        self.local = threading.local()
        self.rounder = make_mercator_rounder(args.mercator_resolution) if args.mercator_roundtrip else None
        for layer in layers:
            cols = layer["columns"]
            pk = [c for c in cols if c["pk"]]
            layer["oid"] = pk[0]["name"]
            layer["fields"] = [c for c in cols if c["name"] != layer["geom_col"]]

    def conn(self):
        c = getattr(self.local, "conn", None)
        if c is None:
            c = gpkg_common.open_readonly(self.path)
            self.local.conn = c
        return c

    def next_query_number(self):
        with self.lock:
            self.query_count += 1
            return self.query_count

    def layer_meta(self, i):
        layer = self.layers[i]
        ex = layer["extent"]
        if any(v is None for v in ex):
            ex = [-180.0, -90.0, 180.0, 90.0]
        return {
            "currentVersion": 11.1,
            "id": i,
            "name": layer["table"],
            "type": "Feature Layer",
            "geometryType": esri_geometry_type(layer["geom_type_name"]),
            "objectIdField": layer["oid"],
            "fields": [{"name": c["name"], "type": esri_field_type(c), "alias": c["name"]}
                       for c in layer["fields"]],
            "maxRecordCount": self.args.max_record_count,
            "extent": {"xmin": ex[0], "ymin": ex[1], "xmax": ex[2], "ymax": ex[3],
                       "spatialReference": {"wkid": 4326, "latestWkid": 4326}},
            "supportsPagination": True,
            "advancedQueryCapabilities": {"supportsPagination": True, "supportsOrderBy": True},
            "supportedQueryFormats": "JSON, geoJSON",
            "capabilities": "Query",
        }

    def root_meta(self):
        return {
            "currentVersion": 11.1,
            "serviceDescription": "Read-only local view of %s" % pathlib.Path(self.path).name,
            "maxRecordCount": self.args.max_record_count,
            "capabilities": "Query",
            "supportedQueryFormats": "JSON, geoJSON",
            "spatialReference": {"wkid": 4326, "latestWkid": 4326},
            "layers": [{"id": i, "name": l["table"],
                        "geometryType": esri_geometry_type(l["geom_type_name"])}
                       for i, l in enumerate(self.layers)],
            "tables": [],
        }

    def run_query(self, layer, params, info):
        args = self.args
        oid = layer["oid"]
        f = (params.get("f") or "geojson").strip()
        if f != "geojson":
            raise QueryError(400, "Only f=geojson is supported for query")
        where = re.sub(r"\s+", "", params.get("where") or "")
        if where not in ("", "1=1"):
            raise QueryError(400, "'where' parameter is invalid")
        box = parse_envelope(params)
        rel = params.get("spatialRel")
        if rel not in (None, "", "esriSpatialRelIntersects"):
            raise QueryError(400, "'spatialRel' parameter is invalid")
        _check_sr(params, "inSR")
        _check_sr(params, "outSR")

        names = [c["name"] for c in layer["fields"]]
        raw_fields = (params.get("outFields") or "*").strip()
        if raw_fields in ("", "*"):
            out_fields = list(names)
        else:
            out_fields = []
            for n in (p.strip() for p in raw_fields.split(",")):
                if n == "*":
                    out_fields = list(names)
                    break
                if n not in names:
                    raise QueryError(400, "Invalid field: %s" % n)
                out_fields.append(n)
            if oid not in out_fields:
                out_fields.insert(0, oid)

        order = (params.get("orderByFields") or "").strip()
        if order:
            m = re.fullmatch(r"(.+?)(?:\s+ASC)?", order, re.IGNORECASE)
            if not m or m.group(1).strip() != oid:
                raise QueryError(400, "'orderByFields' parameter is invalid")

        offset = _int_param(params, "resultOffset", 0, 0)
        count = _int_param(params, "resultRecordCount", args.max_record_count, 1)
        page = min(count, args.max_record_count)
        if args.short_pages:
            page = min(page, args.short_pages)
        return_geom = (params.get("returnGeometry") or "true").strip().lower() != "false"
        info["offset"] = offset

        sel_cols = [oid, layer["geom_col"]] + [n for n in out_fields if n != oid]
        sel = ", ".join("t." + gpkg_common.quote_ident(c) for c in sel_cols)
        tq = gpkg_common.quote_ident(layer["table"])
        pk = "t." + gpkg_common.quote_ident(oid)
        if box is None:
            sql = "SELECT %s FROM %s t ORDER BY %s" % (sel, tq, pk)
            bind = ()
        else:
            # CROSS JOIN pins the R-tree as the outer loop. With a plain JOIN and
            # ORDER BY the primary key, SQLite may walk the whole table in key
            # order to skip the sort and probe the R-tree per row: minutes on a
            # file with millions of lines instead of milliseconds.
            sql = ("SELECT %s FROM %s r CROSS JOIN %s t ON %s = r.id "
                   "WHERE r.maxx >= ? AND r.minx <= ? AND r.maxy >= ? AND r.miny <= ? "
                   "ORDER BY r.id" % (sel, gpkg_common.quote_ident(gpkg_common.rtree_name(layer)), tq, pk))
            bind = (box[0], box[2], box[1], box[3])

        features = []
        matched = 0
        more = False
        cur = self.conn().execute(sql, bind)
        for row in cur:
            fid = row[0]
            try:
                geom = gpkg_common.parse_geometry(row[1])
            except ValueError:
                raise QueryError(500, "Bad geometry in row %s" % fid)
            if box is not None and not geometry_intersects(geom, box):
                continue
            matched += 1
            if matched <= offset:
                continue
            if len(features) >= page:
                more = True
                break
            if self.rounder is not None:
                geom = self.rounder(geom)
            props = {}
            for n, v in zip([n for n in sel_cols[2:]], row[2:]):
                props[n] = v.hex() if isinstance(v, (bytes, bytearray)) else v
            props = dict([(oid, fid)] + [(k, props[k]) for k in out_fields if k != oid])
            features.append({"type": "Feature", "id": fid,
                             "geometry": geom if return_geom else None,
                             "properties": props})
        cur.close()
        body = {"type": "FeatureCollection", "features": features}
        if more:
            body["exceededTransferLimit"] = True
            body["properties"] = {"exceededTransferLimit": True}
        info["count"] = len(features)
        info["exceeded"] = more
        return body

    def route(self, parsed, params, info):
        """Returns (kind, body). kind is 'json' or 'query'."""
        path = parsed.path
        if len(path) > 1 and path.endswith("/"):
            path = path[:-1]
        if path != self.prefix and not path.startswith(self.prefix + "/"):
            return error_body(400, "Invalid URL")
        rest = [p for p in path[len(self.prefix):].split("/") if p != ""]
        if len(rest) > 2 or (len(rest) == 2 and rest[1] != "query"):
            return error_body(400, "Invalid URL")
        if rest and not re.fullmatch(r"\d+", rest[0]):
            return error_body(400, "Invalid URL")
        try:
            if rest:
                idx = int(rest[0])
                if idx >= len(self.layers):
                    return error_body(400, "Invalid layer")
            if len(rest) == 2:
                return self.query_entry(self.layers[idx], params, info)
            f = (params.get("f") or "json").strip()
            if f not in ("json", "pjson"):
                return error_body(400, "Invalid f parameter")
            info["pretty"] = f == "pjson"
            return self.layer_meta(idx) if rest else self.root_meta()
        except QueryError as exc:
            return error_body(exc.code, exc.detail)

    def query_entry(self, layer, params, info):
        n = self.next_query_number()
        args = self.args
        info["is_query"] = True
        if args.delay_ms:
            time.sleep(args.delay_ms / 1000.0)
        if args.fail_on_request and n == args.fail_on_request:
            info["fail"] = args.fail_mode
            return None
        return self.run_query(layer, params, info)


class Handler(BaseHTTPRequestHandler):
    server_version = "GpkgFeatureServer/1.0"
    protocol_version = "HTTP/1.1"

    def log_message(self, *a):
        pass

    def _send(self, status, payload, extra=()):
        self.send_response(status)
        for k, v in CORS:
            self.send_header(k, v)
        for k, v in extra:
            self.send_header(k, v)
        if payload is not None:
            self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload or b"")))
        self.end_headers()
        if payload:
            self.wfile.write(payload)

    def do_GET(self):
        svc = self.server.service
        t0 = time.time()
        parsed = urlsplit(self.path)
        params = dict((k, v[-1]) for k, v in parse_qs(parsed.query, keep_blank_values=True).items())
        info = {"offset": "-", "count": "-", "exceeded": "-"}
        body = svc.route(parsed, params, info)
        try:
            fail = info.get("fail")
            if fail == "timeout":
                time.sleep(svc.args.timeout_sleep)
                self.close_connection = True
                return
            if fail == "http500":
                self._send(500, b'{"error":"forced failure"}')
            elif fail == "malformed":
                self._send(200, b'{"type":"Feature')
            elif fail == "error":
                self._send(200, json.dumps(error_body(500, "Forced failure")).encode("utf-8"))
            else:
                if info.get("pretty"):
                    data = json.dumps(body, indent=2)
                else:
                    data = json.dumps(body, separators=(",", ":"))
                self._send(200, data.encode("utf-8"))
        except (BrokenPipeError, ConnectionResetError):
            self.close_connection = True
        finally:
            if not svc.args.quiet:
                ms = int((time.time() - t0) * 1000)
                sys.stderr.write("%s %s offset=%s features=%s exceeded=%s %dms\n" % (
                    time.strftime("%H:%M:%S"), unquote(parsed.path), info["offset"],
                    info["count"], info["exceeded"], ms))
                sys.stderr.flush()

    def do_OPTIONS(self):
        self._send(204, None, (
            ("Access-Control-Allow-Methods", "GET, OPTIONS"),
            ("Access-Control-Allow-Headers", "*"),
            ("Access-Control-Max-Age", "600"),
        ))

    def _not_allowed(self):
        self._send(405, b'{"error":"Method not allowed"}', (("Allow", "GET, OPTIONS"),))

    do_POST = do_PUT = do_DELETE = do_PATCH = do_HEAD = _not_allowed


class QuietServer(ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, request, client_address):
        # Browsers abort requests routinely; a traceback per abort is noise.
        pass


def fail(msg):
    sys.stderr.write("Error: %s\n" % msg)
    sys.exit(2)


def build_parser():
    p = argparse.ArgumentParser(
        description="Serve a GeoPackage read-only through an ArcGIS FeatureServer-style interface on 127.0.0.1.")
    p.add_argument("path", help="Path to the .gpkg file")
    p.add_argument("--port", type=int, default=8085, help="Port to listen on (default 8085)")
    p.add_argument("--service-name", default=None,
                   help="Name used in the URL (default: file name without .gpkg, other characters replaced by _)")
    p.add_argument("--max-record-count", type=int, default=2000,
                   help="Advertised and enforced page size (default 2000)")
    p.add_argument("--short-pages", type=int, default=None, metavar="N",
                   help="Return at most N features per page while metadata still advertises the maximum")
    p.add_argument("--mercator-roundtrip", action="store_true",
                   help="Convert coordinates through Web Mercator and back")
    p.add_argument("--mercator-resolution", type=float, default=0.0001,
                   help="Grid size in metres for the round trip (default 0.0001)")
    p.add_argument("--fail-on-request", type=int, default=None, metavar="K",
                   help="Make the K-th query request fail (1-based)")
    p.add_argument("--fail-mode", choices=("error", "http500", "malformed", "timeout"), default="error",
                   help="How the failing request fails (default error)")
    p.add_argument("--timeout-sleep", type=float, default=90.0,
                   help="Seconds to sleep in timeout mode before closing the connection (default 90)")
    p.add_argument("--delay-ms", type=int, default=0, help="Delay before each query response, in ms")
    p.add_argument("--quiet", action="store_true", help="Turn off the request log")
    return p


def main(argv=None):
    args = build_parser().parse_args(argv)
    if args.max_record_count < 1:
        fail("--max-record-count must be at least 1")
    if args.short_pages is not None and args.short_pages < 1:
        fail("--short-pages must be at least 1")
    if args.mercator_resolution <= 0:
        fail("--mercator-resolution must be positive")
    path = pathlib.Path(args.path)
    if not path.is_file():
        fail("file not found: %s" % path)
    if args.service_name is None:
        args.service_name = re.sub(r"[^A-Za-z0-9_]", "_", path.name[:-5] if path.name.lower().endswith(".gpkg") else path.name)
    elif not re.fullmatch(r"[A-Za-z0-9_]+", args.service_name):
        fail("--service-name may only contain letters, digits and _")

    try:
        conn = gpkg_common.open_readonly(path)
        if not gpkg_common.is_geopackage(conn):
            fail("not a GeoPackage (no gpkg_contents table): %s" % path)
        layers = gpkg_common.list_feature_layers(conn)
        if not layers:
            fail("the GeoPackage has no feature layers")
        for layer in layers:
            if layer["srs_id"] != 4326:
                fail("layer %s uses srs_id %s; only 4326 is supported" % (layer["table"], layer["srs_id"]))
            if not gpkg_common.rtree_exists(conn, layer):
                fail("spatial index table %s is missing" % gpkg_common.rtree_name(layer))
            if not any(c["pk"] for c in layer["columns"]):
                fail("layer %s has no INTEGER PRIMARY KEY column" % layer["table"])
            try:
                conn.execute("SELECT 1 FROM %s LIMIT 1" % gpkg_common.quote_ident(gpkg_common.rtree_name(layer)))
            except sqlite3.OperationalError as exc:
                fail("this SQLite build cannot read R-tree indexes (%s)" % exc)
        conn.close()
    except sqlite3.DatabaseError as exc:
        fail("not a readable GeoPackage (%s)" % exc)

    service = Service(args, layers, str(path))
    try:
        httpd = QuietServer((HOST, args.port), Handler)
    except OSError as exc:
        fail("cannot listen on %s:%d (%s)" % (HOST, args.port, exc))
    httpd.service = service
    base = "http://%s:%d%s" % (HOST, httpd.server_address[1], service.prefix)
    print("Service: " + base)
    for i, layer in enumerate(layers):
        print("Layer %d (%s): %s/%d" % (i, layer["table"], base, i))
    print("Press Ctrl+C to stop.")
    sys.stdout.flush()
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        httpd.server_close()
    return 0


if __name__ == "__main__":
    sys.exit(main())
