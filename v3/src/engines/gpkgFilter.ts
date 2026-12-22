// Filter rules for GeoPackage layers: checks a saved filter, tests one attribute row against it,
// builds the matching map style expression, and lists the values for the picker. Text matching
// follows the map's to-string, so the map and the attribute table show the same rows.
// Recorded values: test/golden/gpkg-filter.json.

export type OpId = 'eq' | 'ne' | 'in' | 'contains' | 'gt' | 'gte' | 'lt' | 'lte' | 'blank' | 'notblank'

export interface FilterOp {
  id: OpId
  label: string
  needsValue: boolean
  numeric: boolean
}

export interface FilterCondition {
  field: string
  op: OpId
  value: string
}

export interface Filter {
  conditions: FilterCondition[]
}

interface RawCondition {
  field?: unknown
  op?: unknown
  value?: unknown
}

// Operator table in the order the filter controls list them. Only the two blank tests take no
// value, and only the four comparisons compare numbers.
export const OPS: readonly FilterOp[] = [
  { id: 'eq', label: 'is', needsValue: true, numeric: false },
  { id: 'ne', label: 'is not', needsValue: true, numeric: false },
  { id: 'in', label: 'is one of', needsValue: true, numeric: false },
  { id: 'contains', label: 'contains', needsValue: true, numeric: false },
  { id: 'gt', label: 'is greater than', needsValue: true, numeric: true },
  { id: 'gte', label: 'is at least', needsValue: true, numeric: true },
  { id: 'lt', label: 'is less than', needsValue: true, numeric: true },
  { id: 'lte', label: 'is at most', needsValue: true, numeric: true },
  { id: 'blank', label: 'is blank', needsValue: false, numeric: false },
  { id: 'notblank', label: 'is not blank', needsValue: false, numeric: false },
]

// The field name for "any column". Only valid with "contains": it is the attribute table's search
// applied across every column.
const ANY_FIELD = '*'

function opById(id: unknown): FilterOp | undefined {
  return OPS.find((op) => op.id === id)
}

/** Text form of a cell. Numbers print unrounded, so 600 matches "is 600" as the text "600" does. */
export function textOf(value: unknown): string {
  if (value === null || value === undefined) return ''
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  if (typeof value === 'string') return value
  return JSON.stringify(value)
}

// Own properties only: a column named "constructor" must read as missing, as it does in the map's
// ["get", ...].
function cell(props: Record<string, unknown> | null | undefined, field: string): unknown {
  return props && Object.hasOwn(props, field) ? props[field] : undefined
}

// Items of an "is one of" value: split on commas, trimmed, empties dropped.
function splitItems(text: string): string[] {
  return text.split(',').map((item) => item.trim()).filter((item) => item !== '')
}

function normalizeCondition(input: unknown): FilterCondition | null {
  if (!input || typeof input !== 'object') return null
  const { field, op: opName, value: rawValue } = input as RawCondition
  if (typeof field !== 'string' || field.trim() === '') return null
  const op = opById(opName)
  if (!op) return null
  if (field === ANY_FIELD && op.id !== 'contains') return null

  let value = rawValue === null || rawValue === undefined ? '' : String(rawValue).trim()
  if (op.needsValue && value === '') return null
  if (op.numeric && !Number.isFinite(Number(value))) return null
  if (op.id === 'in') {
    const items = [...new Set(splitItems(value))]
    if (items.length === 0) return null
    value = items.join(', ')
  }
  if (!op.needsValue) value = ''
  // The field keeps its original spacing: column names may contain spaces.
  return { field, op: op.id, value }
}

/**
 * The filter with only its valid conditions, or null when none survive. Invalid conditions are
 * dropped rather than rejected, so one bad row in a saved filter does not switch off the others.
 * Never throws, so a damaged saved filter reads as no filter.
 */
export function normalize(f: unknown): Filter | null {
  if (!f || typeof f !== 'object') return null
  const list = (f as { conditions?: unknown }).conditions
  if (!Array.isArray(list)) return null
  const conditions = list.map(normalizeCondition).filter((c): c is FilterCondition => c !== null)
  return conditions.length > 0 ? { conditions } : null
}

function conditionMatches(props: Record<string, unknown> | null | undefined, c: FilterCondition, columns: readonly string[]): boolean {
  if (c.field === ANY_FIELD) {
    const needle = c.value.toLowerCase()
    return columns.some((column) => textOf(cell(props, column)).toLowerCase().includes(needle))
  }
  const raw = cell(props, c.field)
  const text = textOf(raw)
  switch (c.op) {
    case 'eq':
      return text === c.value
    case 'ne':
      return text !== c.value
    case 'in':
      return splitItems(c.value).includes(text)
    case 'contains':
      return text.toLowerCase().includes(c.value.toLowerCase())
    case 'gt':
    case 'gte':
    case 'lt':
    case 'lte': {
      // Text that only looks like a number does not match, because the map expression applies the same rule.
      if (typeof raw !== 'number' || !Number.isFinite(raw)) return false
      const n = Number(c.value)
      if (c.op === 'gt') return raw > n
      if (c.op === 'gte') return raw >= n
      if (c.op === 'lt') return raw < n
      return raw <= n
    }
    case 'blank':
      return text === ''
    case 'notblank':
      return text !== ''
  }
}

/** Whether one attribute row passes the filter. An inactive filter passes every row. */
export function matches(props: Record<string, unknown> | null | undefined, f: unknown, columns: readonly string[] = []): boolean {
  const filter = normalize(f)
  if (!filter) return true
  return filter.conditions.every((c) => conditionMatches(props, c, columns))
}

// Each call builds new arrays, so editing one returned expression cannot change another that
// happens to be the same object.
function textExpr(field: string): unknown[] {
  return ['to-string', ['get', field]]
}

function anyColumnExpr(needle: string, columns: readonly string[]): unknown[] {
  return ['any', ...columns.map((column) => ['in', needle, ['downcase', ['to-string', ['get', column]]]])]
}

// The typeof guard keeps numeric text out: to-number would turn it into a number, which the
// row matcher does not do.
function numericExpr(mapOp: string, field: string, n: number): unknown[] {
  return ['case', ['==', ['typeof', ['get', field]], 'number'], [mapOp, ['to-number', ['get', field]], n], false]
}

function conditionExpression(c: FilterCondition, columns: readonly string[]): unknown {
  if (c.field === ANY_FIELD) return columns.length === 0 ? false : anyColumnExpr(c.value.toLowerCase(), columns)
  switch (c.op) {
    case 'eq':
      return ['==', textExpr(c.field), c.value]
    case 'ne':
      return ['!=', textExpr(c.field), c.value]
    case 'in':
      return ['in', textExpr(c.field), ['literal', splitItems(c.value)]]
    case 'contains':
      return ['in', c.value.toLowerCase(), ['downcase', textExpr(c.field)]]
    case 'gt':
      return numericExpr('>', c.field, Number(c.value))
    case 'gte':
      return numericExpr('>=', c.field, Number(c.value))
    case 'lt':
      return numericExpr('<', c.field, Number(c.value))
    case 'lte':
      return numericExpr('<=', c.field, Number(c.value))
    case 'blank':
      return ['==', textExpr(c.field), '']
    case 'notblank':
      return ['!=', textExpr(c.field), '']
  }
}

/** The map filter expression for a filter, or null when it is inactive. Always ["all", ...], so callers can append. */
export function toExpression(f: unknown, columns: readonly string[] = []): unknown[] | null {
  const filter = normalize(f)
  if (!filter) return null
  return ['all', ...filter.conditions.map((c) => conditionExpression(c, columns))]
}

/** A short summary for badges and titles, e.g. "polygon_id is denver-25ft". */
export function describe(f: unknown): string | null {
  const filter = normalize(f)
  if (!filter) return null
  return filter.conditions
    .map((c) => {
      const op = opById(c.op)
      const text = `${c.field === ANY_FIELD ? 'any column' : c.field} ${op?.label}`
      return op?.needsValue ? `${text} ${c.value}` : text
    })
    .join(' and ')
}

/** Sorted unique non-empty text values of one column, for the value picker. limit defaults to 200 when it is not a positive number. */
export function distinctValues(rows: readonly (Record<string, unknown> | null)[], field: string, limit?: number): { values: string[]; more: boolean } {
  const max = limit && limit > 0 ? limit : 200
  const seen = new Set<string>()
  for (const row of rows) {
    const text = textOf(cell(row, field))
    if (text !== '') seen.add(text)
  }
  const unique = [...seen].sort()
  return { values: unique.slice(0, max), more: unique.length > max }
}
