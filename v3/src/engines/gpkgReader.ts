// GeoPackage geometry blobs and attribute rows, read without a database. Plain values only: the
// caller gives bytes and rows, and gets GeoJSON-shaped geometry and display-ready properties back.
// Recorded values: test/golden/gpkg-reader.json.

export type Position = [number, number]

export type Geometry =
  | { type: 'Point'; coordinates: Position }
  | { type: 'LineString'; coordinates: Position[] }
  | { type: 'Polygon'; coordinates: Position[][] }
  | { type: 'MultiPoint'; coordinates: Position[] }
  | { type: 'MultiLineString'; coordinates: Position[][] }
  | { type: 'MultiPolygon'; coordinates: Position[][][] }

/** Why a geometry was left out: a collection, or a type or encoding this reader does not decode. */
export type Skipped = 'collection' | 'unsupported' | null

export interface ParsedBlob {
  geometry: Geometry | null
  empty: boolean
  skipped: Skipped
}

export interface WkbGeometry {
  geometry: Geometry | null
  bytesRead: number
  skipped: Skipped
}

export interface Column {
  name: string
  type?: string
  pk: number
  isGeom: boolean
}

export type CellValue = string | number | boolean | Uint8Array | null | undefined

/** Display values for one row, keyed by column name. */
export type Properties = Record<string, string | number | boolean>

export interface SrsRow {
  srs_id?: number
  organization?: string
  organization_coordsys_id?: number | null
  srs_name?: string
  definition?: string
}

export interface Envelope {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

export type Projection =
  | { kind: 'none'; label: string }
  | { kind: 'proj4'; def: string; label: string }
  | { kind: 'wkt'; def: string; label: string }
  | { kind: 'unsupported'; label: string; error: string }

export interface ColorField {
  field: string
  min: number
  max: number
  count: number
}

// Envelope size in bytes, by the 3-bit envelope type in the flags byte. Types 5 to 7 are reserved
// and rejected: the blob length after the header would be unknowable.
const ENVELOPE_BYTES = [0, 32, 48, 48, 64]

// Thrown for a WKB type this reader does not know (CircularString, CurvePolygon, ...). Their byte
// lengths are unknown, so the walk cannot continue past them. The shared instance lets
// parseGeometryBlob tell this apart from a malformed blob, which must still throw.
const UNSUPPORTED_WKB = new Error('Unsupported WKB geometry type')

// Only travel-time and cost names qualify, so an id or length column never recolors a layer.
const COLOR_FIELD = /(second|minute|^sec|_sec|time|cost)/i

function readPosition(view: DataView, p: number, le: boolean): Position {
  return [view.getFloat64(p, le), view.getFloat64(p + 8, le)]
}

// Z and M values are stepped over, so the bytes after each position still line up.
function readCoords(view: DataView, start: number, le: boolean, dims: number, count: number): { coords: Position[]; next: number } {
  const coords: Position[] = []
  let p = start
  for (let i = 0; i < count; i++) {
    coords.push(readPosition(view, p, le))
    p += dims * 8
  }
  return { coords, next: p }
}

// A uint32 count followed by that many positions: a LineString or a polygon ring.
function readRun(view: DataView, p: number, le: boolean, dims: number) {
  return readCoords(view, p + 4, le, dims, view.getUint32(p, le))
}

interface WkbRead {
  geometry: Geometry | null
  skipped: Skipped
  bytesRead: number
  base: number
}

// Reads one complete WKB geometry at offset. Each nested geometry has its own byte order and type.
// geometry is null when there is nothing to draw: a collection, a zero-length LineString or
// Polygon, an empty Point, or a Multi* with no member left. base is kept so a parent Multi* can
// check a member whose geometry came out null.
function readWkb(view: DataView, offset: number): WkbRead {
  const byteOrder = view.getUint8(offset)
  if (byteOrder !== 0 && byteOrder !== 1) throw new Error('Bad WKB byte order')
  const le = byteOrder === 1
  const type = view.getUint32(offset + 1, le)

  // EWKB flags (PostGIS-style) can appear on files written by other tools. The SRID, when present,
  // sits between the type and the coordinates.
  const hasSrid = (type & 0x20000000) !== 0
  const code = type & 0x1fffffff
  const base = code % 1000
  const iso = Math.floor(code / 1000)
  const hasZ = (type & 0x80000000) !== 0 || iso === 1 || iso === 3
  const hasM = (type & 0x40000000) !== 0 || iso === 2 || iso === 3
  const dims = 2 + (hasZ ? 1 : 0) + (hasM ? 1 : 0)
  let p = offset + 5 + (hasSrid ? 4 : 0)

  let geometry: Geometry | null = null
  let skipped: Skipped = null

  switch (base) {
    case 1: {
      const c = readPosition(view, p, le)
      p += dims * 8
      // An empty Point is stored as NaN. One NaN is enough: a point missing either coordinate has
      // no position to draw.
      if (!(Number.isNaN(c[0]) || Number.isNaN(c[1]))) geometry = { type: 'Point', coordinates: c }
      break
    }
    case 2: {
      const run = readRun(view, p, le, dims)
      p = run.next
      if (run.coords.length > 0) geometry = { type: 'LineString', coordinates: run.coords }
      break
    }
    case 3: {
      const count = view.getUint32(p, le)
      p += 4
      const rings: Position[][] = []
      for (let i = 0; i < count; i++) {
        const ring = readRun(view, p, le, dims)
        p = ring.next
        rings.push(ring.coords)
      }
      if (rings.length > 0) geometry = { type: 'Polygon', coordinates: rings }
      break
    }
    case 4:
    case 5:
    case 6: {
      // Each Multi* takes one member type. A member of another type makes the whole geometry
      // unsupported, but every member is still walked so the byte count stays right for an
      // enclosing collection.
      const wantBase = base - 3
      const count = view.getUint32(p, le)
      p += 4
      let mismatch = false
      const parts: unknown[] = []
      for (let i = 0; i < count; i++) {
        const member = readWkb(view, p)
        p += member.bytesRead
        if (member.base !== wantBase) mismatch = true
        // An empty member is dropped, not kept as a null coordinate.
        else if (member.geometry) parts.push(member.geometry.coordinates)
      }
      if (mismatch) skipped = 'unsupported'
      else if (parts.length > 0) geometry = multiGeometry(base, parts)
      break
    }
    case 7: {
      // Not drawable, but the members must still be walked: the byte count returned to the caller
      // depends on them, and a member after a nested collection would be read from the wrong offset.
      const count = view.getUint32(p, le)
      p += 4
      for (let i = 0; i < count; i++) p += readWkb(view, p).bytesRead
      skipped = 'collection'
      break
    }
    default:
      throw UNSUPPORTED_WKB
  }

  return { geometry, skipped, bytesRead: p - offset, base }
}

function multiGeometry(base: number, parts: unknown[]): Geometry {
  if (base === 4) return { type: 'MultiPoint', coordinates: parts as Position[] }
  if (base === 5) return { type: 'MultiLineString', coordinates: parts as Position[][] }
  return { type: 'MultiPolygon', coordinates: parts as Position[][][] }
}

/** Reads one raw WKB geometry (no GeoPackage header) at offset. Throws on an unknown type, since its length is unknown. */
export function wkbToGeoJSON(view: DataView, offset: number): WkbGeometry {
  const { geometry, bytesRead, skipped } = readWkb(view, offset)
  return { geometry, bytesRead, skipped }
}

/** Reads one GeoPackage geometry blob: a header, then WKB. Throws when the bytes are not a geometry. */
export function parseGeometryBlob(bytes: Uint8Array): ParsedBlob {
  if (bytes.length < 8) throw new Error('Not a GeoPackage geometry')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (view.getUint8(0) !== 0x47 || view.getUint8(1) !== 0x50) throw new Error('Not a GeoPackage geometry')

  const flags = view.getUint8(3)
  const envelopeType = (flags >> 1) & 7
  if (envelopeType > 4) throw new Error('Bad envelope type')

  // Checked before the envelope is skipped, so an empty blob is reported as empty without reading
  // its (absent) WKB.
  if (flags & 16) return { geometry: null, empty: true, skipped: null }

  // Bit 5 marks an extended encoding this reader does not decode. Reading it as plain WKB would
  // give wrong coordinates.
  if (flags & 0x20) return { geometry: null, empty: false, skipped: 'unsupported' }

  // The header's srs_id and envelope values are not used: the WKB carries its own byte order.
  try {
    const r = readWkb(view, 8 + (ENVELOPE_BYTES[envelopeType] as number))
    return { geometry: r.geometry, empty: r.geometry === null && r.skipped === null, skipped: r.skipped }
  } catch (error) {
    if (error === UNSUPPORTED_WKB) return { geometry: null, empty: false, skipped: 'unsupported' }
    throw error
  }
}

/**
 * Attribute values for one row. Key and geometry columns are left out, NULL is omitted, and
 * BOOLEAN 0/1 becomes false/true. BLOB values are dropped because a popup cannot show them.
 */
export function rowToProperties(columns: readonly Column[], values: readonly CellValue[]): Properties {
  const props: Properties = {}
  for (const [i, col] of columns.entries()) {
    if (col.pk || col.isGeom) continue
    const value = values[i]
    if (value === null || value === undefined) continue
    // Declared types are upper-cased first because SQLite stores them as written.
    const type = (col.type ?? '').toUpperCase()
    // A declared type may carry a length, as in BLOB(1024), so the prefix is what counts.
    if (type.startsWith('BLOB') || value instanceof Uint8Array) continue
    props[col.name] = type === 'BOOLEAN' && (value === 0 || value === 1) ? value === 1 : value
  }
  return props
}

// A missing envelope is not evidence of longitude/latitude.
function envelopeIsLonLat(env: Envelope | null): boolean {
  if (!env) return false
  const { minX, minY, maxX, maxY } = env
  if (![minX, minY, maxX, maxY].every((v) => Number.isFinite(v))) return false
  return minX >= -180 && maxX <= 180 && minY >= -90 && maxY <= 90
}

/**
 * Decides how a layer's coordinates become longitude and latitude, without calling a projection
 * library. Common codes get a proj string here, so no lookup is needed. Anything else falls back
 * to the WKT stored in the file, and anything unusable is refused: projected metres drawn as
 * degrees would land far off the map with no warning.
 */
export function resolveProjection(srsRow: SrsRow | null, envelope: Envelope | null): Projection {
  const row = srsRow ?? {}
  const srsId = Number(row.srs_id)
  const org = (row.organization ?? '').toUpperCase()
  const code = Number(row.organization_coordsys_id)
  const orgLabel = `${row.organization || '?'}:${row.organization_coordsys_id ?? '?'}`
  const isEpsg = org === 'EPSG'

  // OGC CRS84 has no integer code, so it is recognized by name or WKT.
  const isCrs84 = org === 'OGC' && /CRS ?84/i.test(`${row.srs_name ?? ''} ${row.definition ?? ''}`)
  if (srsId === 4326 || (isEpsg && code === 4326) || isCrs84) return { kind: 'none', label: 'WGS 84 (EPSG:4326)' }
  // NAD83 and WGS 84 differ by about a metre, which this map cannot show.
  if (isEpsg && code === 4269) return { kind: 'none', label: 'NAD83 (EPSG:4269)' }
  if (isEpsg && (code === 3857 || code === 900913)) return { kind: 'proj4', def: 'EPSG:3857', label: 'Web Mercator (EPSG:3857)' }
  if (isEpsg && code >= 26901 && code <= 26923) {
    const zone = code - 26900
    return { kind: 'proj4', def: `+proj=utm +zone=${zone} +datum=NAD83 +units=m +no_defs`, label: `NAD83 / UTM zone ${zone}N (EPSG:${code})` }
  }
  if (isEpsg && code >= 32601 && code <= 32660) {
    const zone = code - 32600
    return { kind: 'proj4', def: `+proj=utm +zone=${zone} +datum=WGS84 +units=m +no_defs`, label: `WGS 84 / UTM zone ${zone}N (EPSG:${code})` }
  }
  if (isEpsg && code >= 32701 && code <= 32760) {
    const zone = code - 32700
    return { kind: 'proj4', def: `+proj=utm +zone=${zone} +south +datum=WGS84 +units=m +no_defs`, label: `WGS 84 / UTM zone ${zone}S (EPSG:${code})` }
  }

  const def = row.definition
  if (typeof def === 'string' && def.trim() && def.trim().toLowerCase() !== 'undefined') {
    return { kind: 'wkt', def, label: `${orgLabel} (from file)` }
  }
  // Checked after the WKT: some writers keep srs_id -1 or 0 but still store a real definition,
  // which is better evidence than the envelope.
  if (srsId === -1 || srsId === 0) {
    if (envelopeIsLonLat(envelope)) return { kind: 'none', label: 'Undefined (treated as longitude/latitude)' }
    return { kind: 'unsupported', label: 'Undefined projection', error: 'Undefined projection and coordinates are not longitude/latitude' }
  }
  return { kind: 'unsupported', label: orgLabel, error: `Unknown projection (${orgLabel})` }
}

/** Applies fn to every position and returns a new geometry. The transform is a parameter, so tests need no projection library. */
export function transformGeometry(geometry: Geometry | null, fn: (position: Position) => Position): Geometry | null {
  if (!geometry) return null
  return { type: geometry.type, coordinates: mapPositions(geometry.coordinates, fn) } as Geometry
}

// A position is a pair of numbers; anything else is a list of lists, at any depth.
function mapPositions(value: unknown, fn: (position: Position) => Position): unknown {
  const list = value as unknown[]
  return typeof list[0] === 'number' ? fn(value as Position) : list.map((item) => mapPositions(item, fn))
}

/** The number in a cell, or null. Numeric text counts: some writers store times as TEXT. */
export function numericValue(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null
  if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) return Number(value)
  return null
}

/** The first travel-time or cost column with a numeric value, with its range; null when there is none. */
export function pickColorField(columns: readonly string[], rows: readonly (Record<string, unknown> | null)[]): ColorField | null {
  for (const field of columns.filter((name) => COLOR_FIELD.test(name))) {
    let min = Infinity
    let max = -Infinity
    let count = 0
    for (const row of rows) {
      const value = numericValue(row?.[field])
      if (value === null) continue
      min = Math.min(min, value)
      max = Math.max(max, value)
      count++
    }
    if (count > 0) return { field, min, max, count }
  }
  return null
}

/** Display text for a cell in the attribute table and popups. Non-integers keep three decimals. */
export function formatValue(value: CellValue): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'number') return Number.isInteger(value) ? String(value) : String(Math.round(value * 1000) / 1000)
  if (value instanceof Uint8Array) return `(binary, ${value.length} bytes)`
  return String(value)
}
