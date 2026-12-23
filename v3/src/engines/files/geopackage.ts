// The layers of a GeoPackage: a database with a table for each.
import { parseGeometryBlob, resolveProjection, rowToProperties, transformGeometry, type Column, type Envelope, type Position, type Projection, type SrsRow } from '../gpkgReader.ts'
import type { Table } from './csv.ts'
import { shapesFromGeoJson } from './geojson.ts'
import { FileError, type FileProblem, type FileShapes } from './shapes.ts'
import { openSqlite, SqliteError, type SqlTable, type SqlValue } from './sqlite.ts'

export type PackedLayer = { name: string } & (FileShapes | { table: Table } | { problem: FileProblem })
/** Converts places to longitude and latitude. Throws a FileError when it cannot. */
export type Converter = (projection: Extract<Projection, { def: string }>) => (place: Position) => Position

const same = (place: Position): Position => place
const number = (value: SqlValue | undefined): number | null => (typeof value === 'number' ? value : null)

function recordsOf(tables: Map<string, SqlTable>, name: string): Record<string, SqlValue>[] {
  const table = tables.get(name)
  if (!table) return []
  const names = table.columns.map((column) => column.name.toLowerCase())
  return [...table.rows()].map((values) => Object.fromEntries(names.map((key, i) => [key, values[i]!])))
}

/** Everything in it that can be read, in the order of the file. Pictures and unknown kinds of table are left out. */
export function layersOf(bytes: Uint8Array, convert: Converter): PackedLayer[] {
  try {
    const tables = openSqlite(bytes)
    const places = recordsOf(tables, 'gpkg_geometry_columns')
    const systems = recordsOf(tables, 'gpkg_spatial_ref_sys')
    return recordsOf(tables, 'gpkg_contents').flatMap((row): PackedLayer[] => {
      const key = String(row.table_name).toLowerCase()
      const table = tables.get(key)
      if (!table || !['features', 'attributes'].includes(String(row.data_type))) return []
      const name = typeof row.identifier === 'string' && row.identifier.trim() ? row.identifier.trim() : table.name
      const geometry = row.data_type === 'features' ? places.find((one) => String(one.table_name).toLowerCase() === key) : undefined
      try {
        if (!geometry) return [{ name, table: plainTable(table) }]
        const srs = (systems.find((one) => one.srs_id === geometry.srs_id) ?? null) as SrsRow | null
        const [minX, minY, maxX, maxY] = [number(row.min_x), number(row.min_y), number(row.max_x), number(row.max_y)]
        const envelope: Envelope | null = minX === null || minY === null || maxX === null || maxY === null ? null : { minX, minY, maxX, maxY }
        const projection = resolveProjection(srs, envelope)
        if (projection.kind === 'unsupported') return [{ name, problem: 'projection' }]
        return [{ name, ...shapesIn(table, String(geometry.column_name), projection.kind === 'none' ? same : convert(projection)) }]
      } catch (error) {
        // One that cannot be read does not keep the others out.
        if (!(error instanceof FileError || error instanceof SqliteError || error instanceof RangeError)) throw error
        return [{ name, problem: error instanceof FileError ? error.problem : 'unreadable' }]
      }
    })
  } catch (error) {
    if (error instanceof SqliteError || error instanceof RangeError) throw new FileError('unreadable')
    throw error
  }
}

function shapesIn(table: SqlTable, geometryColumn: string, toLngLat: (place: Position) => Position): FileShapes {
  const isOneKey = table.columns.filter(({ isKey }) => isKey).length === 1
  const at = table.columns.findIndex(({ name }) => name.toLowerCase() === geometryColumn.toLowerCase())
  const columns = table.columns.map(({ name, type, isKey }, i): Column => ({ name, type, pk: isOneKey && isKey && type.toUpperCase() === 'INTEGER' ? 1 : 0, isGeom: i === at }))
  const features: unknown[] = []
  let skipped = 0
  for (const values of table.rows()) {
    const blob = values[at]
    let geometry = null
    try {
      geometry = blob instanceof Uint8Array ? transformGeometry(parseGeometryBlob(blob).geometry, toLngLat) : null
    } catch { /* Counted below. */ }
    if (geometry) features.push({ type: 'Feature', geometry, properties: rowToProperties(columns, values) })
    else skipped++
  }
  if (!features.length) throw new FileError('empty')
  const { shapes, skipped: unusable } = shapesFromGeoJson({ type: 'FeatureCollection', features })
  return { shapes, skipped: skipped + unusable }
}

/** As a CSV would have it. */
const plainTable = (table: SqlTable): Table => ({ columns: table.columns.map(({ name }) => name), rows: [...table.rows()].map((values) => values.map((value) => (value === null || value instanceof Uint8Array ? '' : String(value)))) })
