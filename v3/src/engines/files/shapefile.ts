// ESRI Shapefile: the .shp shapes and the .dbf table beside them.
import type { LngLat } from '../paths.ts'
import { closeRing, gather, inRange, nameField, partShapes, signedArea, takeColor } from './fields.ts'
import { FileError } from './shapes.ts'
import type { FieldValue, FileShape, FileShapes, Geometry } from './shapes.ts'

interface ShapefileOptions {
  /** What the .cpg file says the table is written in. */
  encoding?: string
  /** Converts from the file's projection. */
  toLngLat?: (place: [number, number]) => LngLat
}

const FILE_CODE = 9994
const HEADER = 100
const WGS84_PRJ =
  'GEOGCS["GCS_WGS_1984",DATUM["D_WGS_1984",SPHEROID["WGS_1984",6378137.0,298.257223563]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]'
// The Z and M kinds of each type add ten or twenty, with x and y laid out the same.
const [NULL, POINT, LINE, POLYGON, MULTIPOINT] = [0, 1, 3, 5, 8]
const KINDS = new Map([NULL, POINT, LINE, POLYGON, MULTIPOINT].flatMap((kind) => (kind ? [kind, kind + 10, kind + 20] : [kind]).map((type) => [type, kind])))

const viewOf = (bytes: Uint8Array) => new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)

function textReader(encoding?: string): (bytes: Uint8Array) => string {
  if (encoding) {
    try {
      const decoder = new TextDecoder(encoding.trim())
      return (bytes) => decoder.decode(bytes)
    } catch {
      // A code page name TextDecoder does not know: decide from the bytes.
    }
  }
  const utf8 = new TextDecoder('utf-8', { fatal: true })
  const latin = new TextDecoder('windows-1252')
  return (bytes) => {
    try {
      return utf8.decode(bytes)
    } catch {
      return latin.decode(bytes)
    }
  }
}

interface DbfColumn {
  name: string
  type: string
  length: number
}
interface DbfRow {
  deleted: boolean
  fields: Record<string, FieldValue>
}

function dbfValue({ type }: DbfColumn, bytes: Uint8Array, decode: (bytes: Uint8Array) => string): FieldValue | undefined {
  if (type === 'I') return bytes.length === 4 ? viewOf(bytes).getInt32(0, true) : undefined
  const text = decode(bytes).replace(/[\0 ]+$/, '')
  const plain = text.trim()
  if (!plain) return undefined
  if (type === 'C') return text
  if (type === 'N' || type === 'F') {
    // A long whole number is an identifier that a number would round.
    if (/^-?\d{16,}$/.test(plain)) return plain
    return Number.isFinite(Number(plain)) ? Number(plain) : undefined
  }
  if (type === 'L') return /^[ty]$/i.test(plain) ? true : /^[fn]$/i.test(plain) ? false : undefined
  if (type === 'D' && /^\d{8}$/.test(plain) && plain !== '00000000') return `${plain.slice(0, 4)}-${plain.slice(4, 6)}-${plain.slice(6)}`
  return undefined
}

function readDbf(bytes: Uint8Array, encoding?: string): { columns: string[]; rows: DbfRow[] } {
  if (bytes.length < 32) throw new FileError('unreadable')
  const view = viewOf(bytes)
  const [count, headerSize, recordSize] = [view.getUint32(4, true), view.getUint16(8, true), view.getUint16(10, true)]
  const decode = textReader(encoding)
  const columns: DbfColumn[] = []
  for (let at = 32; at + 32 <= headerSize && bytes[at] !== 0x0d; at += 32) {
    const name = bytes.subarray(at, at + 11)
    const end = name.indexOf(0)
    columns.push({ name: decode(end < 0 ? name : name.subarray(0, end)), type: String.fromCharCode(bytes[at + 11]!), length: bytes[at + 16]! })
  }
  const rows: DbfRow[] = []
  for (let i = 0, at = headerSize; i < count && at + recordSize <= bytes.length; i++, at += recordSize) {
    let offset = at + 1
    const entries = columns.flatMap((column) => {
      const value = dbfValue(column, bytes.subarray(offset, (offset += column.length)), decode)
      return value === undefined ? [] : [[column.name, value] as const]
    })
    rows.push({ deleted: bytes[at] === 0x2a, fields: Object.fromEntries(entries) })
  }
  return { columns: columns.map(({ name }) => name), rows }
}

function inside([x, y]: LngLat, ring: readonly LngLat[]): boolean {
  let odd = false
  for (let i = 1; i < ring.length; i++) {
    const [ax, ay] = ring[i - 1]!
    const [bx, by] = ring[i]!
    if (ay > y !== by > y && x < ax + ((y - ay) / (by - ay)) * (bx - ax)) odd = !odd
  }
  return odd
}

/** Groups rings into areas: clockwise rings are outlines, the others holes in the smallest outline around them. */
function areasOf(rings: readonly LngLat[][]): LngLat[][][] {
  const measured = rings.map((ring) => ({ ring, area: signedArea(ring) }))
  const outers = measured.filter(({ area }) => area < 0).map(({ ring, area }) => ({ rings: [ring], size: -area }))
  const bySize = outers.toSorted((a, b) => a.size - b.size)
  const loose: LngLat[][][] = []
  for (const { ring, area } of measured) {
    if (area < 0) continue
    // Most places, not all: a hole may touch its outline.
    const home = bySize.find(({ rings: [outline] }) => ring.filter((place) => inside(place, outline!)).length * 2 > ring.length)
    if (home) home.rings.push(ring)
    else loose.push([ring])
  }
  return [...outers.map(({ rings: area }) => area), ...loose]
}

function recordParts(record: DataView, kind: number | undefined, place: (x: number, y: number) => LngLat): { geometries: Geometry[]; skipped: number } {
  const at = (offset: number) => place(record.getFloat64(offset, true), record.getFloat64(offset + 8, true))
  const run = (from: number, to: number, start: number) => Array.from({ length: Math.max(0, to - from) }, (_, i) => at(start + (from + i) * 16))
  let geometries: Geometry[] = []
  let skipped = 0
  if (kind === POINT) geometries = [{ type: 'point', at: at(4) }]
  else if (kind === MULTIPOINT) geometries = run(0, record.getInt32(36, true), 40).map((point) => ({ type: 'point', at: point }))
  else if (kind === LINE || kind === POLYGON) {
    const [parts, total] = [record.getInt32(36, true), record.getInt32(40, true)]
    const starts = Array.from({ length: parts }, (_, i) => record.getInt32(44 + i * 4, true))
    const paths = starts.map((from, i) => run(from, starts[i + 1] ?? total, 44 + parts * 4))
    const usable = kind === LINE ? paths.filter((path) => path.length >= 2) : paths.map(closeRing).filter((ring) => ring.length >= 4)
    skipped = paths.length - usable.length
    if (kind === LINE) geometries = usable.map((path) => ({ type: 'line', path }))
    else if (usable.length) geometries = [{ type: 'polygon', parts: areasOf(usable) }]
  }
  // Null shapes, unknown types and empty records.
  return { geometries, skipped: skipped || (geometries.length ? 0 : 1) }
}

/** The records of a .shp file, each with its position in the table. */
function* recordsOf(shp: Uint8Array): Generator<{ record: DataView; index: number }> {
  const view = viewOf(shp)
  for (let offset = HEADER, index = 0; offset + 8 <= shp.length; index++) {
    const length = view.getInt32(offset + 4) * 2
    offset += 8
    if (length < 4 || offset + length > shp.length) throw new FileError('unreadable')
    yield { record: new DataView(shp.buffer, shp.byteOffset + offset, length), index }
    offset += length
  }
}

/** Reads shapes from a .shp file, with their fields from the .dbf file when there is one. */
export function shapesFromShapefile(shp: Uint8Array, dbf?: Uint8Array, { encoding, toLngLat }: ShapefileOptions = {}): FileShapes {
  if (shp.length < HEADER || viewOf(shp).getInt32(0) !== FILE_CODE) throw new FileError('unreadable')
  const table = dbf ? readDbf(dbf, encoding) : { columns: [], rows: [] }
  const column = nameField(table.columns)
  const place = (x: number, y: number): LngLat => {
    const at = toLngLat ? toLngLat([x, y]) : ([x, y] satisfies LngLat)
    if (!inRange(at[0], at[1])) throw new FileError('projection')
    return [at[0], at[1]]
  }
  return gather(recordsOf(shp), ({ record, index }) => {
    const row = table.rows[index]
    if (row?.deleted) return { shapes: [], skipped: 0 }
    let parts
    try {
      parts = recordParts(record, KINDS.get(record.getInt32(0, true)), place)
    } catch (error) {
      // Reading past the end of a record means its counts are wrong.
      throw error instanceof RangeError ? new FileError('unreadable') : error
    }
    const fields = { ...row?.fields }
    const color = takeColor(fields)
    const name = column === undefined ? undefined : fields[column]
    return { shapes: partShapes(parts.geometries, name === undefined ? undefined : String(name).trim(), color, fields), skipped: parts.skipped }
  })
}

/** The paths one shape is written as, with polygon outlines clockwise and holes counterclockwise. */
function pathsOf(geometry: Geometry): LngLat[][] {
  if (geometry.type === 'point') return [[geometry.at]]
  if (geometry.type === 'line') return [geometry.path]
  return geometry.parts.flatMap((rings) => rings.map((ring, i) => (signedArea(ring) < 0 === (i === 0) ? ring : ring.toReversed())))
}

function boxOf(places: readonly LngLat[]): number[] {
  const box = [Infinity, Infinity, -Infinity, -Infinity]
  for (const [x, y] of places) {
    box[0] = Math.min(box[0]!, x)
    box[1] = Math.min(box[1]!, y)
    box[2] = Math.max(box[2]!, x)
    box[3] = Math.max(box[3]!, y)
  }
  return box
}

const putDoubles = (view: DataView, offset: number, values: readonly number[]) => values.forEach((value, i) => view.setFloat64(offset + i * 8, value, true))

function recordBytes(type: number, paths: readonly LngLat[][]): Uint8Array {
  const places = paths.flat()
  const start = 44 + paths.length * 4
  const bytes = new Uint8Array(type === POINT ? 20 : start + places.length * 16)
  const view = viewOf(bytes)
  view.setInt32(0, type, true)
  if (type === POINT) putDoubles(view, 4, places[0]!)
  else {
    putDoubles(view, 4, boxOf(places))
    view.setInt32(36, paths.length, true)
    view.setInt32(40, places.length, true)
    let first = 0
    paths.forEach((path, i) => {
      view.setInt32(44 + i * 4, first, true)
      first += path.length
    })
    places.forEach((place, i) => putDoubles(view, start + i * 16, place))
  }
  return bytes
}

function shpAndShx(type: number, shapes: readonly FileShape[]): [Uint8Array, Uint8Array] {
  const paths = shapes.map(({ geometry }) => pathsOf(geometry))
  const records = paths.map((one) => recordBytes(type, one))
  const box = boxOf(paths.flat(2))
  const file = (size: number) => {
    const bytes = new Uint8Array(size)
    const view = viewOf(bytes)
    view.setInt32(0, FILE_CODE)
    view.setInt32(24, size / 2)
    view.setInt32(28, 1000, true)
    view.setInt32(32, type, true)
    putDoubles(view, 36, box)
    return bytes
  }
  const shp = file(records.reduce((sum, record) => sum + 8 + record.length, HEADER))
  const shx = file(HEADER + records.length * 8)
  const [shpView, shxView] = [viewOf(shp), viewOf(shx)]
  let offset = HEADER
  records.forEach((record, i) => {
    // Offsets and lengths are counted in two-byte words.
    shxView.setInt32(HEADER + i * 8, offset / 2)
    shxView.setInt32(HEADER + i * 8 + 4, record.length / 2)
    shpView.setInt32(offset, i + 1)
    shpView.setInt32(offset + 4, record.length / 2)
    shp.set(record, offset + 8)
    offset += 8 + record.length
  })
  return [shp, shx]
}

const utf8 = new TextEncoder()

/** At most 254 bytes of UTF-8, cut between characters. */
function textBytes(text: string): Uint8Array {
  const bytes = utf8.encode(text)
  let end = Math.min(bytes.length, 254)
  // A byte of the form 10xxxxxx continues the character before it.
  while (end < bytes.length && (bytes[end]! & 0xc0) === 0x80) end--
  return bytes.subarray(0, end)
}

/** A name of at most ten letters, digits and underscores that no other column has, ignoring case. */
function columnName(key: string, taken: Set<string>): string {
  const base = key.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^A-Za-z0-9_]/g, '_').slice(0, 10) || 'field'
  let name = base
  for (let n = 1; taken.has(name.toLowerCase()); n++) name = `${base.slice(0, 9 - String(n).length)}_${n}`
  taken.add(name.toLowerCase())
  return name
}

const decimalsOf = (value: number): number => {
  let decimals = 0
  while (decimals < 15 && Number(value.toFixed(decimals)) !== value) decimals++
  return decimals
}

interface WrittenColumn {
  name: string
  type: 'C' | 'N'
  decimals: number
  width: number
  cells: Uint8Array[]
}

function writtenColumn(name: string, values: readonly (FieldValue | undefined)[]): WrittenColumn {
  const present = values.filter((value) => value !== undefined)
  // Beyond 1e21 toFixed gives exponent form, which an N column cannot hold.
  const numeric = present.length > 0 && present.every((value) => typeof value === 'number' && Math.abs(value) < 1e21)
  const decimals = numeric ? present.reduce<number>((most, value) => Math.max(most, decimalsOf(value as number)), 0) : 0
  const cells = values.map((value) => textBytes(value === undefined ? '' : numeric ? (value as number).toFixed(decimals) : String(value)))
  return { name, type: numeric ? 'N' : 'C', decimals, width: cells.reduce((most, cell) => Math.max(most, cell.length), 1), cells }
}

function dbfBytes(shapes: readonly FileShape[]): Uint8Array {
  const keys = [...new Set(shapes.flatMap(({ fields }) => Object.keys(fields)))].filter((key) => key !== 'name' && key !== 'color')
  const taken = new Set(['name', 'color'])
  const columns = [
    writtenColumn('name', shapes.map(({ name, fields }) => name ?? fields.name)),
    writtenColumn('color', shapes.map(({ color, fields }) => color ?? fields.color)),
    ...keys.map((key) => writtenColumn(columnName(key, taken), shapes.map(({ fields }) => fields[key]))),
  ]
  const headerSize = 32 + columns.length * 32 + 1
  const recordSize = columns.reduce((sum, { width }) => sum + width, 1)
  const bytes = new Uint8Array(headerSize + shapes.length * recordSize + 1)
  const view = viewOf(bytes)
  const today = new Date()
  bytes.set([3, today.getFullYear() - 1900, today.getMonth() + 1, today.getDate()])
  view.setUint32(4, shapes.length, true)
  view.setUint16(8, headerSize, true)
  view.setUint16(10, recordSize, true)
  columns.forEach(({ name, type, width, decimals }, i) => {
    const at = 32 + i * 32
    bytes.set(utf8.encode(name), at)
    bytes[at + 11] = type.charCodeAt(0)
    bytes[at + 16] = width
    bytes[at + 17] = decimals
  })
  bytes[headerSize - 1] = 0x0d
  // Spaces are both the "not deleted" mark and the padding; numbers sit at the right of their column.
  bytes.fill(0x20, headerSize, bytes.length - 1)
  shapes.forEach((_, row) => {
    let offset = headerSize + row * recordSize + 1
    for (const { type, width, cells } of columns) {
      const cell = cells[row]!
      bytes.set(cell, type === 'N' ? offset + width - cell.length : offset)
      offset += width
    }
  })
  bytes[bytes.length - 1] = 0x1a
  return bytes
}

/** The files of one shapefile for each kind of shape present, keyed by file name. */
export function writeShapefiles(shapes: readonly FileShape[], title: string): Map<string, Uint8Array> {
  const safe = title.replace(/[^\p{L}\p{M}\p{N} _.-]/gu, '-')
  const kinds = [
    { suffix: 'points', geometry: 'point', type: POINT },
    { suffix: 'lines', geometry: 'line', type: LINE },
    { suffix: 'polygons', geometry: 'polygon', type: POLYGON },
  ]
    .map((kind) => ({ ...kind, shapes: shapes.filter((shape) => shape.geometry.type === kind.geometry) }))
    .filter((kind) => kind.shapes.length)
  const files = new Map<string, Uint8Array>()
  for (const { suffix, type, shapes: group } of kinds) {
    const base = kinds.length > 1 ? `${safe}-${suffix}` : safe
    const [shp, shx] = shpAndShx(type, group)
    files.set(`${base}.shp`, shp)
    files.set(`${base}.shx`, shx)
    files.set(`${base}.dbf`, dbfBytes(group))
    files.set(`${base}.prj`, utf8.encode(WGS84_PRJ))
    files.set(`${base}.cpg`, utf8.encode('UTF-8'))
  }
  return files
}
