// CSV tables with places in latitude and longitude columns or in well-known text.
import type { LngLat } from '../paths.ts'
import { inRange, nameField, NUMBER, partShapes, takeColor, valueOf } from './fields.ts'
import { geometryParts } from './geojson.ts'
import { FileError } from './shapes.ts'
import type { FieldValue, FileShape, FileShapes, Geometry } from './shapes.ts'

/** A CSV file as named columns and rows of text, one cell per column. */
export interface Table {
  columns: string[]
  rows: string[][]
}

/** The columns that place a row. Where there are both kinds, well-known text comes first. */
export type Places = { lat: string; lng: string; wkt?: string } | { wkt: string; lat?: string; lng?: string }

// A leading apostrophe keeps a spreadsheet from running a cell as a formula. writeCsv adds one and readTable takes it off.
const GUARDED = /^'+[=+\-@]/
const FORMULA = /^'*[=+\-@]/

/** The separator used most in the first line, outside quotes. Ties go to the comma. */
function separatorOf(text: string): string {
  const counts = new Map([[',', 0], [';', 0], ['\t', 0]])
  let quoted = false
  for (const char of text.trimStart()) {
    if (char === '"') quoted = !quoted
    else if (!quoted && (char === '\n' || char === '\r')) break
    else if (!quoted && counts.has(char)) counts.set(char, counts.get(char)! + 1)
  }
  return [...counts].reduce((best, next) => (next[1] > best[1] ? next : best))[0]
}

function records(text: string): string[][] {
  const separator = separatorOf(text)
  const out: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  let wasQuoted = false
  const endCell = () => {
    row.push(GUARDED.test(cell) ? cell.slice(1) : cell)
    cell = ''
  }
  const endRow = () => {
    endCell()
    if (row.length > 1 || row[0]!.trim() || wasQuoted) out.push(row)
    row = []
    wasQuoted = false
  }
  for (let i = 0; i < text.length; i++) {
    const char = text[i]!
    if (quoted) {
      if (char !== '"') cell += char
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (char === '"' && cell === '') {
      quoted = wasQuoted = true
    } else if (char === separator) {
      endCell()
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && text[i + 1] === '\n') i++
      endRow()
    } else {
      cell += char
    }
  }
  if (cell || row.length || wasQuoted) endRow()
  return out
}

function uniqueColumns(header: readonly string[]): string[] {
  const taken = new Set<string>()
  return header.map((raw, i) => {
    const base = raw.trim() || `column ${i + 1}`
    let name = base
    for (let n = 2; taken.has(name); n++) name = `${base} ${n}`
    taken.add(name)
    return name
  })
}

/** Reads CSV text separated by commas, semicolons or tabs. The first line names the columns. */
export function readTable(text: string): Table {
  const [header = [], ...rows] = records(text.replace(/^\uFEFF/, ''))
  const columns = uniqueColumns(header)
  return { columns, rows: rows.map((row) => columns.map((_, i) => row[i] ?? '')) }
}

const WKT = /^\s*(MULTI)?(POINT|LINESTRING|POLYGON|GEOMETRYCOLLECTION)\s*(Z|M|ZM)?\s*(\(|EMPTY)/i
const TYPES = ['Point', 'MultiPoint', 'LineString', 'MultiLineString', 'Polygon', 'MultiPolygon', 'GeometryCollection']

/** Well-known text as a GeoJSON geometry, or nothing when it cannot be followed. */
function parseWkt(text: string): unknown {
  if (!WKT.test(text)) return undefined
  const tokens = text.match(/[(),]|[^\s(),]+/g) ?? []
  let at = 0
  let broken = false
  const list = <T>(item: () => T): T[] => {
    if (tokens[at]?.toUpperCase() === 'EMPTY') {
      at++
      return []
    }
    if (tokens[at++] !== '(') {
      broken = true
      return []
    }
    const items = [item()]
    while (tokens[at] === ',') {
      at++
      items.push(item())
    }
    if (tokens[at++] !== ')') broken = true
    return items
  }
  const nested = (): unknown => {
    if (tokens[at] === '(') return list(nested)
    const numbers: number[] = []
    while (at < tokens.length && !'(),'.includes(tokens[at]!)) numbers.push(Number(tokens[at++]))
    return numbers
  }
  const geometry = (): unknown => {
    const word = (tokens[at++] ?? '').toUpperCase()
    const type = TYPES.find((name) => [name, `${name}Z`, `${name}M`, `${name}ZM`].some((form) => form.toUpperCase() === word))
    if (!type) broken = true
    if (/^(Z|M|ZM)$/i.test(tokens[at] ?? '')) at++
    if (type === 'GeometryCollection') return { type, geometries: list(geometry) }
    const coordinates = list(nested)
    if (type === 'Point') return { type, coordinates: coordinates[0] }
    // Both MULTIPOINT (1 2, 3 4) and MULTIPOINT ((1 2), (3 4)) are written.
    if (type === 'MultiPoint') return { type, coordinates: coordinates.map((item) => (Array.isArray(item) && Array.isArray(item[0]) ? item[0] : item)) }
    return { type, coordinates }
  }
  const result = geometry()
  return broken || at !== tokens.length ? undefined : result
}

const WKT_COLUMNS = ['wkt', 'geometry', 'geom', 'the_geom']
const LAT_COLUMNS = ['latitude', 'lat', 'stop_lat', 'y', 'y_coord', 'point_y']
const LNG_COLUMNS = ['longitude', 'long', 'lng', 'lon', 'stop_lon', 'x', 'x_coord', 'point_x']

/** Guesses which columns place the rows. */
export function placeColumns({ columns, rows }: Table): Places | null {
  const lower = columns.map((column) => column.toLowerCase())
  const find = (names: string[], fits: (column: string, index: number) => boolean = () => true) => {
    for (const name of names) {
      const index = lower.indexOf(name)
      if (index >= 0 && fits(name, index)) return columns[index]
    }
    return undefined
  }
  // A bare x or y is often something else, such as feet on a local grid.
  const degrees = (limit: number) => (name: string, index: number) =>
    (name !== 'x' && name !== 'y') || rows.every((row) => !NUMBER.test(row[index]!.trim()) || Math.abs(Number(row[index])) <= limit)
  const wkt = find(WKT_COLUMNS, (_, index) => rows.some((row) => WKT.test(row[index]!)))
  const lat = find(LAT_COLUMNS, degrees(90))
  const lng = find(LNG_COLUMNS, degrees(180))
  if (lat !== undefined && lng !== undefined) return { lat, lng, ...(wkt !== undefined && { wkt }) }
  return wkt === undefined ? null : { wkt }
}

function rowParts(wkt: string, lat: string, lng: string): { geometries: Geometry[]; skipped: number; isElsewhere?: boolean } {
  const parsed = parseWkt(wkt)
  if (parsed !== undefined) {
    try {
      return geometryParts(parsed)
    } catch (error) {
      if (!(error instanceof FileError)) throw error
      return { geometries: [], skipped: 1, isElsewhere: true }
    }
  }
  const at: LngLat = [Number(lng.trim() || NaN), Number(lat.trim() || NaN)]
  return inRange(...at) ? { geometries: [{ type: 'point', at }], skipped: 0 } : { geometries: [], skipped: 1, isElsewhere: at.every(Number.isFinite) }
}

/** Turns each row into shapes, placed by the given columns. The other columns become fields. */
export function shapesFrom({ columns, rows }: Table, places: Places): FileShapes {
  const [wkt, lat, lng] = [places.wkt, places.lat, places.lng].map((name) => (name === undefined ? -1 : columns.indexOf(name)))
  const named = nameField(columns)
  const nameAt = named === undefined ? -1 : columns.indexOf(named)
  const shapes: FileShape[] = []
  let skipped = 0
  let isElsewhere = false
  for (const row of rows) {
    const parts = rowParts(row[wkt!] ?? '', row[lat!] ?? '', row[lng!] ?? '')
    skipped += parts.skipped
    isElsewhere ||= !!parts.isElsewhere
    const fields = Object.fromEntries(
      columns.flatMap((column, i) => (i === wkt || i === lat || i === lng || !row[i]!.trim() ? [] : [[column, valueOf(row[i]!)] as const])),
    )
    const color = takeColor(fields)
    shapes.push(...partShapes(parts.geometries, row[nameAt]?.trim() || undefined, color, fields))
  }
  // One place out of range is a mistake in its row. All of them are another projection.
  if (isElsewhere && !shapes.length) throw new FileError('projection')
  return { shapes, skipped }
}

const ringText = (ring: readonly LngLat[]) => `(${ring.map(([lng, lat]) => `${lng} ${lat}`).join(', ')})`
const areaText = (rings: readonly LngLat[][]) => `(${rings.map(ringText).join(', ')})`

function wktText(geometry: Geometry): string {
  if (geometry.type === 'point') return ''
  if (geometry.type === 'line') return `LINESTRING ${ringText(geometry.path)}`
  const { parts } = geometry
  return parts.length === 1 ? `POLYGON ${areaText(parts[0]!)}` : `MULTIPOLYGON (${parts.map(areaText).join(', ')})`
}

function csvCell(value: FieldValue): string {
  let text = String(value)
  if (FORMULA.test(text) && !NUMBER.test(text)) text = `'${text}`
  return /[",;\t\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** The shapes as CSV text: points by latitude and longitude, everything else as well-known text. */
export function writeCsv(shapes: readonly FileShape[]): string {
  const fixed = ['name', 'color', 'latitude', 'longitude', ...(shapes.some(({ geometry }) => geometry.type !== 'point') ? ['geometry'] : [])]
  const extra = [...new Set(shapes.flatMap(({ fields }) => Object.keys(fields)))].filter((key) => !fixed.includes(key))
  const rows = shapes.map(({ geometry, name, color, fields }) => {
    const [lng, lat] = geometry.type === 'point' ? geometry.at : ['', '']
    const first = [name ?? fields.name ?? '', color ?? fields.color ?? '', lat!, lng!, wktText(geometry)].slice(0, fixed.length)
    return [...first, ...extra.map((key) => fields[key] ?? '')]
  })
  return [[...fixed, ...extra], ...rows].map((row) => `${row.map(csvCell).join(',')}\r\n`).join('')
}
