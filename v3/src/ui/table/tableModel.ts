import type { ReactNode } from 'react'
import { timeLabel } from '../../format.ts'
import { readNumber, showNumber } from '../controls/number.ts'

/** What one cell holds. */
export type Cell = string | number | null

/** One column of a data table. */
export interface Column<R> {
  id: string
  label: string
  /** What sorting, copying and exporting use. */
  value: (row: R) => Cell
  /** What is drawn, when it differs from the value. */
  show?: (row: R) => ReactNode
  /** The estimate that a number is, which is colored by how reliable it is. Without a row, that of the total. */
  estimate?: (row: R | null) => { value: number | null; margin?: number | undefined } | undefined
  /** Several values with commas between them. */
  isList?: boolean
  /** Numbers only. */
  decimals?: number
  /** Minutes after midnight, shown and written as a time. */
  isTime?: boolean
  /** Starting width in px. */
  width?: number
  edit?: { kind: 'text' } | { kind: 'number'; min?: number; max?: number; optional?: boolean } | { kind: 'choice'; options: { value: string; label: string }[] }
  /** Required with `edit`; one call per committed change. */
  onEdit?: (rows: R[], value: Cell) => void
  canEdit?: (row: R) => boolean
}

/** One cell to be written by a paste. */
export interface CellChange<R> {
  row: R
  column: Column<R>
  value: Cell
}

export type SortDirection = 'up' | 'down'

export const canEditCell = <R>(column: Column<R>, row: R): boolean => column.edit !== undefined && (column.canEdit?.(row) ?? true)

/** The words drawn for a value: a choice by its label, a number with separators. */
export function cellText<R>({ edit, decimals, isTime }: Column<R>, value: Cell): string {
  if (value === null) return ''
  if (isTime && typeof value === 'number') return `${timeLabel(Math.round(value))}${value >= 1440 ? ' +1' : ''}`
  if (edit?.kind === 'choice') return edit.options.find((option) => option.value === value)?.label ?? String(value)
  return typeof value === 'number' ? showNumber(value, decimals) : value
}

const collator = new Intl.Collator('en-US', { numeric: true })

const compare = (a: Cell, b: Cell) => (typeof a === 'number' && typeof b === 'number' ? a - b : collator.compare(String(a), String(b)))

/** A sorted copy. Blanks come last in both directions, and ties keep their order. */
export function sortRows<R>(rows: readonly R[], column: Column<R>, direction: SortDirection): R[] {
  const sign = direction === 'up' ? 1 : -1
  return rows
    .map((row) => ({ row, value: column.value(row) }))
    .sort(({ value: a }, { value: b }) => (a === null || b === null ? Number(a === null) - Number(b === null) : sign * compare(a, b)))
    .map(({ row }) => row)
}

const COMPARED: Record<string, (value: number, than: number) => boolean> = { '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b, '=': (a, b) => a === b }
/** Whether a row matches what is typed for a column. Whole numbers and members of a list count before parts of them: 20 is not 200, unless there is no 20. */
function filterFor<R>(rows: readonly R[], column: Column<R>, text: string): (row: R) => boolean {
  const [, sign, than] = /^(<=|>=|<|>|=)\s*(-?[\d,]*\.?\d+)$/.exec(text) ?? []
  if (sign) return (row) => { const value = column.value(row); return typeof value === 'number' && COMPARED[sign]!(value, Number(than!.replaceAll(',', ''))) }
  const words = (row: R): string[] => {
    const value = column.value(row)
    const shown = cellText(column, value).toLowerCase()
    return column.isList ? shown.split(', ') : typeof value === 'number' ? [shown, String(value)] : [shown]
  }
  const isPart = !column.isList && !rows.some((row) => typeof column.value(row) === 'number')
  if (isPart) return (row) => words(row)[0]!.includes(text)
  const wanted = (column.isList ? text.split(',') : [text]).map((one) => one.trim()).filter(Boolean)
  const known = new Set(wanted.filter((one) => rows.some((row) => words(row).includes(one))))
  return (row) => { const own = words(row); return wanted.some((one) => (known.has(one) ? own.includes(one) : own.some((word) => word.startsWith(one)))) }
}
/** The rows that match everything typed, by column id. */
export function filterRows<R>(rows: R[], columns: readonly Column<R>[], typed: Readonly<Record<string, string>>): R[] {
  const tests = columns.flatMap((column) => { const text = typed[column.id]?.trim().toLowerCase(); return text ? [filterFor(rows, column, text)] : [] })
  return tests.length ? rows.filter((row) => tests.every((test) => test(row))) : rows
}

/** A choice and a time go out as they read. */
const written = <R>(column: Column<R>, row: R): Cell => { const value = column.value(row); return column.edit?.kind === 'choice' || column.isTime ? cellText(column, value) : value }
const matrix = <R>(columns: readonly Column<R>[], rows: readonly R[], header: boolean): Cell[][] => {
  const body = rows.map((row) => columns.map((column) => written(column, row)))
  return header ? [columns.map((column) => column.label), ...body] : body
}

const quote = (text: string) => `"${text.replaceAll('"', '""')}"`

/** Tab-separated text as spreadsheets write it, with values at full precision. */
export function toTSV<R>(columns: readonly Column<R>[], rows: readonly R[], header = true): string {
  const field = (value: Cell) => {
    const text = String(value ?? '')
    return /[\t\r\n]|^"/.test(text) ? quote(text) : text
  }
  return matrix(columns, rows, header)
    .map((line) => line.map(field).join('\t'))
    .join('\n')
}

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }
const escape = (value: Cell) => String(value ?? '').replace(/[&<>"]/g, (mark) => ENTITIES[mark]!).replace(/\r\n|\r|\n/g, '<br>')

/** The same cells as an HTML table, for programs that paste formatted tables. */
export function toHTML<R>(columns: readonly Column<R>[], rows: readonly R[], header = true): string {
  const lines = matrix(columns, rows, header).map((line, index) => {
    const tag = header && index === 0 ? 'th' : 'td'
    return `<tr>${line.map((value) => `<${tag}>${escape(value)}</${tag}>`).join('')}</tr>`
  })
  return `<table>${lines.join('')}</table>`
}

/** A file of comma-separated values (RFC 4180). `total` is its last line, by column id. */
export function toCSV<R>(columns: readonly Column<R>[], rows: readonly R[], total?: Partial<Record<string, Cell>>): string {
  const field = (value: Cell) => {
    // A spreadsheet would run text that starts like a formula. Real numbers are left alone, so negatives stay numbers.
    const text = typeof value === 'string' && /^[=+\-@]/.test(value) ? `'${value}` : String(value ?? '')
    return /[",\r\n]/.test(text) ? quote(text) : text
  }
  return [...matrix(columns, rows, true), ...(total ? [columns.map(({ id }) => total[id] ?? null)] : [])]
    .map((line) => `${line.map(field).join(',')}\r\n`)
    .join('')
}

// A quoted cell (with doubled quotes inside) that ends where a cell ends, or else plain text up to the next break.
const FIELD = /("(?:[^"]|"")*"(?=\t|\r|\n|$)|[^\t\r\n]*)(\t|\r\n|\r|\n|$)/y

/** Lines of cells from tab-separated text. The line break that ends the text adds no line. */
export function parseTSV(text: string): string[][] {
  const lines: string[][] = []
  let line: string[] = []
  FIELD.lastIndex = 0
  while (FIELD.lastIndex < text.length) {
    const [, raw, end] = FIELD.exec(text)!
    line.push(raw!.length > 1 && raw!.startsWith('"') && raw!.endsWith('"') ? raw!.slice(1, -1).replaceAll('""', '"') : raw!)
    if (end === '\t') {
      if (FIELD.lastIndex === text.length) line.push('')
      else continue
    }
    lines.push(line)
    line = []
  }
  return lines
}

/** The value typed or pasted text stands for in a column, or undefined when the column refuses it. */
export function readCell<R>({ edit }: Column<R>, text: string): Cell | undefined {
  if (!edit) return undefined
  if (edit.kind === 'text') return text
  if (edit.kind === 'number') return readNumber(text, { min: edit.min, max: edit.max, optional: edit.optional })
  const wanted = text.trim().toLowerCase()
  return (edit.options.find((option) => option.value === text) ?? edit.options.find((option) => option.label.toLowerCase() === wanted))?.value
}

interface Paste<R> {
  lines: string[][]
  columns: readonly Column<R>[]
  /** In the order shown. */
  rows: readonly R[]
  rowId: (row: R) => string
  /** The active cell, as positions in `rows` and `columns`. */
  at: { row: number; column: number }
  selected: readonly string[]
}

/** What a paste writes: from the active cell right and down, or one value into every selected row. */
export function pasteChanges<R>({ lines, columns, rows, rowId, at, selected }: Paste<R>): CellChange<R>[] {
  const [first, ...rest] = lines
  if (!first) return []
  const isHeader = (from: number) => first.every((text, index) => columns[from + index]?.label === text)
  const body = rest.length && (isHeader(0) || isHeader(at.column)) ? rest : lines

  const chosen = new Set(selected)
  const fill = body.length === 1 && body[0]!.length === 1 && chosen.size > 1
  const targets = fill ? rows.filter((row) => chosen.has(rowId(row))) : rows.slice(at.row, at.row + body.length)

  return targets.flatMap((row, index) =>
    (fill ? body[0]! : body[index]!).flatMap((text, offset) => {
      const column = columns[at.column + offset]
      if (!column || !canEditCell(column, row)) return []
      const value = readCell(column, text)
      return value === undefined || value === column.value(row) ? [] : [{ row, column, value }]
    }),
  )
}

/** The rows to put in the page: those in view and a few each side. `end` is not included. */
export function visibleRange(scrollTop: number, viewHeight: number, rowHeight: number, count: number, overscan = 5): { start: number; end: number } {
  const end = Math.min(count, Math.ceil((scrollTop + viewHeight) / rowHeight) + overscan)
  const start = Math.max(0, Math.min(end, Math.floor(scrollTop / rowHeight) - overscan))
  return { start, end }
}
