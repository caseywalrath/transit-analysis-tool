#!/usr/bin/env python3
"""Build a small pedestrian GeoPackage fixture shaped like a FeatureServer export.

Usage: python3 -I test/fixtures/make-featureserver-fixture.py <out.gpkg>

The output path is taken from the command line and is deleted first if it exists.
Parent folders are created. The file is 18 edges on a 3 x 3 node grid, with a few
deliberate oddities a service export can carry (big-endian blobs, a MultiLineString in
a LINESTRING column, a header with no envelope, NULL sidewalk fields, and one edge far
from the grid so the table extent is not just the grid).
"""

import os
import sqlite3
import struct
import sys

SRS_ID = 4326
LAST_CHANGE = '2026-01-01T00:00:00Z'


def node_xy(i, j):
    return (-105.000 + 0.001 * i, 40.000 + 0.001 * j)


def node_id(i, j):
    return 'n' + str(i) + str(j)


def wkb_point(x, y, le=True):
    bo = '<' if le else '>'
    return struct.pack(bo + 'BIdd', 1 if le else 0, 1, x, y)


def wkb_linestring(coords, le=True):
    bo = '<' if le else '>'
    out = struct.pack(bo + 'BII', 1 if le else 0, 2, len(coords))
    for x, y in coords:
        out += struct.pack(bo + 'dd', x, y)
    return out


def wkb_multilinestring(lines, le=True):
    bo = '<' if le else '>'
    out = struct.pack(bo + 'BII', 1 if le else 0, 5, len(lines))
    for line in lines:
        out += wkb_linestring(line, le)
    return out


def bbox(coords):
    xs = [x for x, _ in coords]
    ys = [y for _, y in coords]
    return (min(xs), min(ys), max(xs), max(ys))


def gpkg_blob(wkb, box, le=True, envelope=True):
    # Flags: bit 0 is byte order (1 = little endian), bits 1-3 the envelope type
    # (1 = minx, maxx, miny, maxy doubles, 0 = no envelope). The header's srs_id and
    # envelope use the same byte order as the flags say, which is what the big-endian
    # edge checks.
    minx, miny, maxx, maxy = box
    bo = '<' if le else '>'
    flags = (1 if le else 0) | ((1 if envelope else 0) << 1)
    header = b'GP' + bytes([0, flags]) + struct.pack(bo + 'i', SRS_ID)
    if envelope:
        header += struct.pack(bo + '4d', minx, maxx, miny, maxy)
    return header + wkb


def edge_specs():
    """(from, to, parts, multi, little_endian, envelope) for fid 1..18, in insertion order."""
    specs = []
    for j in range(3):
        for i in range(2):
            specs.append((node_id(i, j), node_id(i + 1, j),
                          [[node_xy(i, j), node_xy(i + 1, j)]], False, True, True))
    for i in range(3):
        for j in range(2):
            specs.append((node_id(i, j), node_id(i, j + 1),
                          [[node_xy(i, j), node_xy(i, j + 1)]], False, True, True))
    # A MultiLineString in a LINESTRING column, as some services publish split ways.
    specs.append(('m1', 'm2',
                  [[(-105.0005, 40.0005), (-105.0005, 40.0015)],
                   [(-104.9995, 40.0005), (-104.9985, 40.0005)]], True, True, True))
    # Big-endian header and WKB: the reader must not assume little endian.
    specs.append(('n02', 'b1', [[(-105.0, 40.002), (-104.999, 40.0025)]], False, False, True))
    # Header with no envelope: the reader must compute the extent from the geometry.
    specs.append(('c1', 'n12', [[(-104.9995, 40.0015), (-104.999, 40.002)]], False, True, False))
    specs.append(('d1', 'n22', [[(-104.9985, 40.0015), (-104.998, 40.002)]], False, True, True))
    # Far from the grid, so the table extent covers more than the grid.
    specs.append(('f1', 'f2', [[(-108.5, 39.06), (-108.499, 39.061)]], False, True, True))
    specs.append(('g1', 'g2', [[(-104.997, 40.0), (-104.995, 40.002)]], False, True, True))
    return specs


# Attribute values that differ from the defaults, keyed by fid.
EDGE_OVERRIDES = {
    1: {'name': 'Main St'},
    7: {'highway': 'trunk'},
    13: {'highway': 'footway', 'footway': 'sidewalk', 'sidewalk': None},
    14: {'highway': 'path', 'foot': 'designated'},
    15: {'highway': 'service'},
    16: {'highway': 'footway', 'sidewalk': None, 'footway': None},
    18: {'highway': 'track'},
}


def extent(boxes):
    return (min(b[0] for b in boxes), min(b[1] for b in boxes),
            max(b[2] for b in boxes), max(b[3] for b in boxes))


def build(out_path):
    if os.path.exists(out_path):
        os.remove(out_path)
    os.makedirs(os.path.dirname(os.path.abspath(out_path)), exist_ok=True)

    conn = sqlite3.connect(out_path)
    try:
        conn.execute('PRAGMA application_id = 0x47504B47')
        conn.execute('PRAGMA user_version = 10300')

        conn.execute('CREATE TABLE gpkg_spatial_ref_sys (srs_name TEXT, srs_id INTEGER PRIMARY KEY, '
                     'organization TEXT, organization_coordsys_id INTEGER, definition TEXT, description TEXT)')
        conn.execute('CREATE TABLE gpkg_contents (table_name TEXT PRIMARY KEY, data_type TEXT, '
                     'identifier TEXT, description TEXT, last_change TEXT, min_x REAL, min_y REAL, '
                     'max_x REAL, max_y REAL, srs_id INTEGER)')
        conn.execute('CREATE TABLE gpkg_geometry_columns (table_name TEXT, column_name TEXT, '
                     'geometry_type_name TEXT, srs_id INTEGER, z INTEGER, m INTEGER)')
        conn.execute('CREATE TABLE gpkg_extensions (table_name TEXT, column_name TEXT, '
                     'extension_name TEXT NOT NULL, definition TEXT NOT NULL, scope TEXT NOT NULL, '
                     'CONSTRAINT ge_tce UNIQUE (table_name, column_name, extension_name))')
        conn.executemany('INSERT INTO gpkg_spatial_ref_sys VALUES (?, ?, ?, ?, ?, ?)', [
            ('WGS 84', 4326, 'EPSG', 4326, 'GEOGCS["WGS 84"]', ''),
            ('Undefined geographic SRS', -1, 'NONE', -1, 'undefined', ''),
            ('Undefined cartesian SRS', 0, 'NONE', 0, 'undefined', ''),
        ])

        # Nodes: inserted row by row (j outer, i inner) so fid 1..9 follow the grid order.
        nodes = [(node_id(i, j), node_xy(i, j)) for j in range(3) for i in range(3)]
        conn.execute('CREATE TABLE pedestrian_nodes (fid INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, '
                     'geom POINT, node_id TEXT)')
        conn.execute('CREATE VIRTUAL TABLE rtree_pedestrian_nodes_geom USING rtree(id, minx, maxx, miny, maxy)')
        node_boxes = []
        for fid, (nid, (x, y)) in enumerate(nodes, start=1):
            box = (x, y, x, y)
            node_boxes.append(box)
            conn.execute('INSERT INTO pedestrian_nodes (fid, geom, node_id) VALUES (?, ?, ?)',
                         (fid, gpkg_blob(wkb_point(x, y), box), nid))
            conn.execute('INSERT INTO rtree_pedestrian_nodes_geom VALUES (?, ?, ?, ?, ?)',
                         (fid, x, x, y, y))

        # Edges: fid is the insertion order; way_id and segment_id are derived from it.
        conn.execute('CREATE TABLE pedestrian_edges (fid INTEGER PRIMARY KEY AUTOINCREMENT NOT NULL, '
                     'geom LINESTRING, segment_id TEXT, way_id TEXT, from_node_id TEXT, to_node_id TEXT, '
                     'direction TEXT, length_ft REAL, highway TEXT, name TEXT, sidewalk TEXT, '
                     'footway TEXT, foot TEXT)')
        conn.execute('CREATE VIRTUAL TABLE rtree_pedestrian_edges_geom USING rtree(id, minx, maxx, miny, maxy)')
        specs = edge_specs()
        edge_boxes = []
        for fid, (frm, to, parts, multi, le, envelope) in enumerate(specs, start=1):
            way_id = str(100000000 + fid)
            row = {
                'fid': fid,
                'segment_id': 'way/' + way_id + '/segment/0',
                'way_id': way_id,
                'from_node_id': frm,
                'to_node_id': to,
                'direction': 'both',
                'length_ft': 300.0,
                'highway': 'residential',
                'name': None,
                'sidewalk': 'both',
                'footway': None,
                'foot': None,
            }
            row.update(EDGE_OVERRIDES.get(fid, {}))
            coords = [pt for part in parts for pt in part]
            box = bbox(coords)
            edge_boxes.append(box)
            wkb = wkb_multilinestring(parts, le) if multi else wkb_linestring(parts[0], le)
            row['geom'] = gpkg_blob(wkb, box, le=le, envelope=envelope)
            conn.execute('INSERT INTO pedestrian_edges (fid, geom, segment_id, way_id, from_node_id, '
                         'to_node_id, direction, length_ft, highway, name, sidewalk, footway, foot) '
                         'VALUES (:fid, :geom, :segment_id, :way_id, :from_node_id, :to_node_id, '
                         ':direction, :length_ft, :highway, :name, :sidewalk, :footway, :foot)', row)
            conn.execute('INSERT INTO rtree_pedestrian_edges_geom VALUES (?, ?, ?, ?, ?)',
                         (fid, box[0], box[2], box[1], box[3]))

        conn.execute('INSERT INTO gpkg_extensions VALUES (?, ?, ?, ?, ?)',
                     ('pedestrian_edges', 'geom', 'gpkg_rtree_index',
                      'http://www.geopackage.org/spec120/#extension_rtree', 'write-only'))
        conn.execute('INSERT INTO gpkg_extensions VALUES (?, ?, ?, ?, ?)',
                     ('pedestrian_nodes', 'geom', 'gpkg_rtree_index',
                      'http://www.geopackage.org/spec120/#extension_rtree', 'write-only'))

        for table, geom_type, boxes in (('pedestrian_edges', 'LINESTRING', edge_boxes),
                                        ('pedestrian_nodes', 'POINT', node_boxes)):
            conn.execute('INSERT INTO gpkg_geometry_columns VALUES (?, ?, ?, ?, ?, ?)',
                         (table, 'geom', geom_type, SRS_ID, 0, 0))
            mx0, my0, mx1, my1 = extent(boxes)
            conn.execute('INSERT INTO gpkg_contents VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
                         (table, 'features', table, '', LAST_CHANGE, mx0, my0, mx1, my1, SRS_ID))

        conn.commit()
    finally:
        conn.close()
    return len(specs), len(nodes)


def main(argv):
    if len(argv) != 2:
        sys.stderr.write('usage: make-featureserver-fixture.py <out.gpkg>\n')
        return 2
    out_path = argv[1]
    n_edges, n_nodes = build(out_path)
    print('wrote %s: %d edges, %d nodes' % (out_path, n_edges, n_nodes))
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv))
