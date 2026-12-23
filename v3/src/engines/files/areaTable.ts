// Tables with a row for each census tract or block group, and no places.
import type { Table } from './csv.ts'
import { NUMBER, valueOf } from './fields.ts'
import type { FieldValue } from './shapes.ts'

export interface AreaTable {
  level: 'tract' | 'blockGroup'
  /** By the id of the census area. */
  rows: Map<string, Record<string, FieldValue>>
  /** How many rows had no id, or one seen before. */
  skipped: number
}
const LENGTH = { tract: 11, blockGroup: 12 }
/** The first two digits are a state's. Two are not used, and 72 is Puerto Rico. */
const isState = (geoid: string) => { const state = Number(geoid.slice(0, 2)); return (state > 0 && state < 57 && ![3, 7, 14, 43, 52].includes(state)) || state === 72 }

/** An id as the census writes it. A spreadsheet drops the zero that the first nine states start with. */
function geoidOf(text: string): string {
  const plain = text.trim().replace(/^.*US(?=\d)/, '')
  if (!/^\d{10,12}$/.test(plain)) return ''
  return plain.length === 10 || (plain.length === 11 && !isState(plain)) ? `0${plain}` : plain
}

/** Null when no column has the ids of tracts or block groups. */
export function areaTable({ columns, rows }: Table): AreaTable | null {
  let best: { at: number; ids: string[]; count: number } | null = null
  for (const at of columns.keys()) {
    const ids = rows.map((row) => geoidOf(row[at]!))
    const count = new Set(ids.filter((id) => id && isState(id))).size
    if (count > (best?.count ?? 0)) best = { at, ids, count }
  }
  if (!best || best.count < rows.length * 0.8) return null
  const { at, ids } = best
  const tracts = ids.filter((id) => id.length === LENGTH.tract).length
  const level = tracts * 2 > ids.length ? 'tract' : 'blockGroup'
  const found: AreaTable = { level, rows: new Map(), skipped: 0 }
  for (const [i, id] of ids.entries()) {
    if (id.length !== LENGTH[level] || found.rows.has(id)) { found.skipped++; continue }
    found.rows.set(id, Object.fromEntries(columns.flatMap((column, c) => {
      const text = rows[i]![c]!.trim()
      if (!text) return []
      // Numbers with commas are common in spreadsheets.
      const plain = /^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text) ? text.replaceAll(',', '') : text
      return [[column, c === at ? id : NUMBER.test(plain) ? valueOf(plain) : text] as const]
    })))
  }
  return found
}
