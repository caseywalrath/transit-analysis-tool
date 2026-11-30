"""GeoPackage helpers shared by the FeatureServer program and its probes.

Everything here only reads. The file is opened with mode=ro&immutable=1 so
SQLite never creates -wal/-shm files beside it and never takes locks.
"""

import pathlib
import sqlite3
import struct

# GeoPackage envelope sizes in bytes, indexed by the envelope-type flag bits.
_ENVELOPE_BYTES = {0: 0, 1: 32, 2: 48, 3: 48, 4: 64}

_EWKB_Z = 0x80000000
_EWKB_M = 0x40000000
_EWKB_SRID = 0x20000000


def open_readonly(path):
    """Open a GeoPackage read-only. Call once per thread (sqlite3 connections
    are not shared across threads here). as_uri() percent-encodes spaces."""
    uri = pathlib.Path(path).resolve().as_uri() + "?mode=ro&immutable=1"
    return sqlite3.connect(uri, uri=True, check_same_thread=False)


def quote_ident(name):
    return '"' + str(name).replace('"', '""') + '"'


def is_geopackage(conn):
    try:
        row = conn.execute(
            "SELECT 1 FROM sqlite_master WHERE type='table' AND name='gpkg_contents'"
        ).fetchone()
    except sqlite3.DatabaseError:
        return False
    return row is not None


def table_columns(conn, table):
    """[{name, type, pk}] in column order. pk is True for the single-column
    INTEGER PRIMARY KEY (the GeoPackage feature id)."""
    rows = conn.execute("PRAGMA table_info(%s)" % quote_ident(table)).fetchall()
    pk_count = sum(1 for r in rows if r[5])
    cols = []
    for _cid, name, ctype, _notnull, _dflt, pk in rows:
        ctype = (ctype or "").upper()
        cols.append({
            "name": name,
            "type": ctype,
            "pk": bool(pk) and pk_count == 1 and ctype in ("INTEGER", "INT"),
        })
    return cols


def _layer_rank(geometry_type_name):
    g = (geometry_type_name or "").upper()
    if "LINE" in g:
        return 0
    if "POINT" in g:
        return 1
    return 2


def list_feature_layers(conn):
    """Feature layers ordered line layers, then point layers, then others.
    No row counts: the extent comes from gpkg_contents."""
    rows = conn.execute(
        "SELECT c.table_name, c.min_x, c.min_y, c.max_x, c.max_y, c.srs_id, "
        "g.column_name, g.geometry_type_name "
        "FROM gpkg_contents c JOIN gpkg_geometry_columns g "
        "ON g.table_name = c.table_name "
        "WHERE c.data_type = 'features' ORDER BY c.table_name"
    ).fetchall()
    layers = []
    for table, minx, miny, maxx, maxy, srs, gcol, gtype in rows:
        layers.append({
            "table": table,
            "geom_col": gcol,
            "geom_type_name": (gtype or "").upper(),
            "srs_id": srs,
            "extent": [minx, miny, maxx, maxy],
            "columns": table_columns(conn, table),
        })
    layers.sort(key=lambda l: _layer_rank(l["geom_type_name"]))
    return layers


def rtree_name(layer):
    return "rtree_%s_%s" % (layer["table"], layer["geom_col"])


def rtree_exists(conn, layer):
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE name = ?", (rtree_name(layer),)
    ).fetchone()
    return row is not None


def _read_wkb(buf, pos):
    """Parse one WKB geometry at pos. Returns (geometry, new_pos). Z and M
    ordinates are read and dropped."""
    bo = buf[pos]
    if bo == 1:
        endian = "<"
    elif bo == 0:
        endian = ">"
    else:
        raise ValueError("bad WKB byte order %d" % bo)
    (raw,) = struct.unpack_from(endian + "I", buf, pos + 1)
    pos += 5
    has_z = bool(raw & _EWKB_Z)
    has_m = bool(raw & _EWKB_M)
    if raw & _EWKB_SRID:
        pos += 4
    code = raw & 0x1FFFFFFF
    iso = code // 1000
    base = code % 1000
    if iso == 1:
        has_z = True
    elif iso == 2:
        has_m = True
    elif iso == 3:
        has_z = has_m = True
    elif iso != 0:
        raise ValueError("unsupported geometry type %d" % code)
    ndim = 2 + (1 if has_z else 0) + (1 if has_m else 0)
    step = ndim * 8
    fmt_pt = endian + "dd"

    def read_points(count, p):
        pts = []
        for _ in range(count):
            x, y = struct.unpack_from(fmt_pt, buf, p)
            pts.append([x, y])
            p += step
        return pts, p

    if base == 1:
        x, y = struct.unpack_from(fmt_pt, buf, pos)
        return {"type": "Point", "coordinates": [x, y]}, pos + step
    if base == 2:
        (n,) = struct.unpack_from(endian + "I", buf, pos)
        pts, pos = read_points(n, pos + 4)
        return {"type": "LineString", "coordinates": pts}, pos
    if base == 5:
        (n,) = struct.unpack_from(endian + "I", buf, pos)
        pos += 4
        lines = []
        for _ in range(n):
            part, pos = _read_wkb(buf, pos)
            if part["type"] != "LineString":
                raise ValueError("unsupported geometry type %d" % code)
            lines.append(part["coordinates"])
        return {"type": "MultiLineString", "coordinates": lines}, pos
    raise ValueError("unsupported geometry type %d" % code)


def parse_geometry(blob):
    """GeoPackage geometry blob -> GeoJSON-shaped dict, or None when the
    blob is NULL or flagged empty. Raises ValueError on anything unreadable."""
    if blob is None:
        return None
    blob = bytes(blob)
    if len(blob) < 8 or blob[0:2] != b"GP":
        raise ValueError("not a GeoPackage geometry blob")
    flags = blob[3]
    env_type = (flags >> 1) & 0x07
    if env_type not in _ENVELOPE_BYTES:
        raise ValueError("bad envelope type %d" % env_type)
    if flags & 0x10:
        return None
    start = 8 + _ENVELOPE_BYTES[env_type]
    if len(blob) <= start:
        raise ValueError("truncated geometry blob")
    try:
        geom, _end = _read_wkb(blob, start)
    except struct.error as exc:
        raise ValueError("truncated WKB: %s" % exc)
    return geom
