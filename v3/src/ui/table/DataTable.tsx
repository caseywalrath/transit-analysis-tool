import { ArrowDown, ArrowUp } from 'lucide-react'
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, FocusEvent, KeyboardEvent, MouseEvent, PointerEvent, ReactNode } from 'react'
import { doubtOf } from '../Num.tsx'
import { canEditCell, cellText, filterRows, parseTSV, pasteChanges, readCell, sortRows, toHTML, toTSV, visibleRange } from './tableModel.ts'
import type { Cell, CellChange, Column, SortDirection } from './tableModel.ts'

export type { Cell, CellChange, Column }

export interface DataTableProps<R> {
  /** For screen readers. */
  label: string
  /** The first column names the row and stays in place when scrolled sideways. */
  columns: Column<R>[]
  rows: R[]
  rowId: (row: R) => string
  selected: readonly string[]
  onSelect: (ids: string[]) => void
  /** One call per paste, so it is one undo step. */
  onPaste?: (changes: CellChange<R>[]) => void
  onRowMenu?: (at: { x: number; y: number }, ids: string[]) => void
  /** The row that the pointer is on, or null once it leaves. */
  onPoint?: ((row: R | null) => void) | undefined
  /** A column to begin at, until it has. */
  goTo?: string | null
  onWent?: () => void
  /** A pinned last row, by column id. */
  total?: Partial<Record<string, Cell>>
  /** Shows a field under each column's name. */
  isFiltering?: boolean
  /** Filled with what is shown, in its sorted order, for exporting. */
  order?: { current: { columns: Column<R>[]; rows: R[] } | null }
  /** Draws a column's name, usually only its words. */
  heading?: (label: string) => ReactNode
}

// The same heights as in table.css.
const ROW = 28
const HEADER = 30
const FILTERS = 32
const WIDTH = 120
const MIN_WIDTH = 40

interface Edit<R> {
  rowId: string
  columnId: string
  draft: string
  changed: boolean
  invalid: boolean
  /** The rows as they were shown when editing began, so none jumps while its value changes. */
  order: R[]
}

const doubted = <R,>({ estimate }: Column<R>, row: R | null) => { const found = estimate?.(row); return found ? doubtOf(found) : {} }

/** A grid with sorting, editing in place, copy and paste. It fills its parent, whose height must be bounded. */
export function DataTable<R>({ label, columns, rows, rowId, selected, onSelect, onPaste, onRowMenu, onPoint, total, goTo = null, onWent, isFiltering = false, order, heading }: DataTableProps<R>) {
  const id = useId()
  const grid = useRef<HTMLDivElement>(null)
  const [sort, setSort] = useState<{ columnId: string; direction: SortDirection } | null>(null)
  const [widths, setWidths] = useState<Record<string, number>>({})
  const [view, setView] = useState({ top: 0, height: 0 })
  // A null rowId is the header row.
  const [active, setActive] = useState<{ rowId: string | null; columnId: string } | null>(null)
  const [edit, setEditState] = useState<Edit<R> | null>(null)
  // The ref is current at once: a blur can follow a key press before the next render.
  const editRef = useRef(edit)
  const setEdit = (next: Edit<R> | null) => {
    editRef.current = next
    setEditState(next)
  }
  const reveal = useRef(false)
  const anchor = useRef<string | null>(null)
  const beforeClick = useRef<readonly string[]>([])
  const resize = useRef<{ columnId: string; x: number; width: number } | null>(null)

  const [typed, setTyped] = useState<Record<string, string>>({})
  const sorted = useMemo(() => {
    const kept = isFiltering ? filterRows(rows, columns, typed) : rows
    const column = sort && columns.find((each) => each.id === sort.columnId)
    return column ? sortRows(kept, column, sort.direction) : kept
  }, [rows, columns, sort, typed, isFiltering])
  const held = edit?.order
  const shown = useMemo(() => {
    if (!held) return sorted
    const left = new Map(rows.map((row) => [rowId(row), row]))
    const kept = held.flatMap((row) => {
      const key = rowId(row)
      const now = left.get(key)
      left.delete(key)
      return now === undefined ? [] : [now]
    })
    return [...kept, ...left.values()]
  }, [sorted, held])
  if (order) order.current = { columns, rows: shown }
  const chosen = useMemo(() => new Set(selected), [selected])
  const numeric = useMemo(
    () =>
      columns.map((column) => {
        if (column.decimals !== undefined || column.edit?.kind === 'number') return true
        const sample = rows.find((row) => column.value(row) !== null)
        return sample !== undefined && typeof column.value(sample) === 'number'
      }),
    [columns, rows],
  )

  const indexOfRow = (key: string | null) => (key === null ? -1 : shown.findIndex((row) => rowId(row) === key))
  const columnIndex = Math.max(0, columns.findIndex((column) => column.id === active?.columnId))
  // -1 is the header. An active row that has gone falls back to the first.
  const rowIndex = active?.rowId === null || !shown.length ? -1 : Math.max(0, indexOfRow(active?.rowId ?? null))
  const editIndex = edit ? indexOfRow(edit.rowId) : -1
  const editLost = edit !== null && (editIndex < 0 || !columns.some((column) => column.id === edit.columnId))

  const widthOf = (column: Column<R>) => widths[column.id] ?? column.width ?? WIDTH
  const totalWidth = columns.reduce((sum, column) => sum + widthOf(column), 0)
  const footer = total ? ROW : 0
  const header = HEADER + (isFiltering ? FILTERS : 0)
  const headRows = isFiltering ? 2 : 1
  const wasFiltering = useRef(isFiltering)
  useEffect(() => {
    if (isFiltering && !wasFiltering.current) grid.current!.querySelector<HTMLInputElement>('.c-table-filters input')?.focus()
    wasFiltering.current = isFiltering
  }, [isFiltering])

  // Handlers that outlive a render (blur, clipboard) read the newest props from here.
  const latest = useRef({ columns, shown, rowId, selected, onPaste, rowIndex, columnIndex })
  latest.current = { columns, shown, rowId, selected, onPaste, rowIndex, columnIndex }

  useLayoutEffect(() => {
    const element = grid.current!
    const measure = () => setView({ top: element.scrollTop, height: element.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(element)
    return () => observer.disconnect()
  }, [])

  useLayoutEffect(() => {
    if (!editLost) return
    setEdit(null)
    if (document.activeElement === document.body) grid.current!.focus({ preventScroll: true })
  }, [editLost])

  const showRow = (index: number) => {
    const element = grid.current!
    const top = index * ROW
    const room = element.clientHeight - header - footer
    if (top < element.scrollTop) element.scrollTop = top
    else if (top + ROW > element.scrollTop + room) element.scrollTop = top + ROW - room
  }
  // One chosen on the map comes into view. One chosen here already is.
  const single = selected.length === 1 ? selected[0]! : null
  useLayoutEffect(() => {
    const index = single === null ? -1 : indexOfRow(single)
    if (index >= 0) showRow(index)
  }, [single])
  useLayoutEffect(() => {
    if (!reveal.current) return
    reveal.current = false
    const element = grid.current!
    if (rowIndex >= 0) showRow(rowIndex)
    if (columnIndex > 0) {
      const first = widthOf(columns[0]!)
      const left = columns.slice(0, columnIndex).reduce((sum, column) => sum + widthOf(column), 0)
      const right = left + widthOf(columns[columnIndex]!)
      if (right > element.scrollLeft + element.clientWidth) element.scrollLeft = right - element.clientWidth
      if (left - first < element.scrollLeft) element.scrollLeft = left - first
    }
  })
  useLayoutEffect(() => {
    if (goTo === null || !shown.length || !columns.some((column) => column.id === goTo)) return
    setActive({ rowId: rowId(shown[Math.max(0, rowIndex)]!), columnId: goTo })
    reveal.current = true
    grid.current!.focus({ preventScroll: true })
    onWent?.()
  }, [goTo])

  useEffect(() => {
    // Heard on the document: with no text selected, not every browser sends these to the focused element.
    const copy = (event: ClipboardEvent) => {
      if (document.activeElement !== grid.current) return
      const { columns, shown, rowId, selected, rowIndex, columnIndex } = latest.current
      const picked = new Set(selected)
      const whole = shown.filter((row) => picked.has(rowId(row)))
      const cell = shown[rowIndex]
      if (!whole.length && cell === undefined) return
      const [cols, lines, header] = whole.length ? [columns, whole, true] : [[columns[columnIndex]!], [cell!], false]
      event.preventDefault()
      event.clipboardData!.setData('text/plain', toTSV(cols, lines, header))
      event.clipboardData!.setData('text/html', toHTML(cols, lines, header))
    }
    const paste = (event: ClipboardEvent) => {
      if (document.activeElement !== grid.current) return
      const { columns, shown, rowId, selected, onPaste, rowIndex, columnIndex } = latest.current
      if (!onPaste || rowIndex < 0) return
      event.preventDefault()
      const lines = parseTSV(event.clipboardData!.getData('text/plain'))
      const changes = pasteChanges({ lines, columns, rows: shown, rowId, at: { row: rowIndex, column: columnIndex }, selected })
      if (changes.length) onPaste(changes)
    }
    document.addEventListener('copy', copy)
    document.addEventListener('paste', paste)
    return () => {
      document.removeEventListener('copy', copy)
      document.removeEventListener('paste', paste)
    }
  }, [])

  const moveTo = (row: number, column: number) => {
    if (!columns.length) return
    const at = Math.max(-1, Math.min(row, shown.length - 1))
    reveal.current = true
    setActive({ rowId: at < 0 ? null : rowId(shown[at]!), columnId: columns[Math.max(0, Math.min(column, columns.length - 1))]!.id })
  }

  const toggleRow = (key: string) => {
    anchor.current = key
    onSelect(chosen.has(key) ? selected.filter((each) => each !== key) : [...selected, key])
  }

  const extendTo = (key: string) => {
    const from = indexOfRow(anchor.current)
    if (from < 0) {
      anchor.current = key
      return onSelect([key])
    }
    const to = indexOfRow(key)
    onSelect(shown.slice(Math.min(from, to), Math.max(from, to) + 1).map(rowId))
  }

  const cycleSort = (columnId: string) => {
    if (sort?.columnId !== columnId) setSort({ columnId, direction: 'up' })
    else setSort(sort.direction === 'up' ? { columnId, direction: 'down' } : null)
  }

  const startEdit = (row: R, column: Column<R>, typed?: string) => {
    if (!canEditCell(column, row)) return
    const value = column.value(row)
    let draft = typed ?? String(value ?? '')
    if (column.edit!.kind === 'choice') {
      const match = typed && column.edit!.options.find((option) => option.label.toLowerCase().startsWith(typed.toLowerCase()))
      draft = match ? match.value : String(value ?? '')
    }
    reveal.current = true
    setActive({ rowId: rowId(row), columnId: column.id })
    setEdit({ rowId: rowId(row), columnId: column.id, draft, changed: draft !== String(value ?? ''), invalid: false, order: shown })
  }

  /** Ends the edit and writes it. False when the text is refused, which leaves the editor open. */
  const commit = (): boolean => {
    const editing = editRef.current
    if (!editing) return true
    const { columns, shown, rowId, selected } = latest.current
    const row = shown.find((each) => rowId(each) === editing.rowId)
    const column = columns.find((each) => each.id === editing.columnId)
    if (row !== undefined && column && editing.changed) {
      const value = readCell(column, editing.draft)
      if (value === undefined) {
        setEdit({ ...editing, invalid: true })
        return false
      }
      const picked = new Set(selected)
      const targets = picked.has(editing.rowId) && picked.size > 1 ? shown.filter((each) => picked.has(rowId(each)) && canEditCell(column, each)) : [row]
      if (targets.some((each) => column.value(each) !== value)) column.onEdit!(targets, value)
    }
    setEdit(null)
    return true
  }

  const onEditorKey = (event: KeyboardEvent) => {
    // Nothing typed in a cell is for the grid or the page.
    event.stopPropagation()
    if (event.nativeEvent.isComposing) return
    const { key, shiftKey } = event
    if (key !== 'Enter' && key !== 'Tab' && key !== 'Escape') return
    event.preventDefault()
    if (key === 'Escape') setEdit(null)
    else if (!commit()) return
    else if (key === 'Enter') moveTo(rowIndex + 1, columnIndex)
    else moveTo(rowIndex, columnIndex + (shiftKey ? -1 : 1))
    grid.current!.focus({ preventScroll: true })
  }

  const onEditorBlur = (event: FocusEvent) => {
    // The window losing focus leaves the editor focused, and the edit goes on when it returns.
    if (document.activeElement === event.target) return
    if (!commit()) setEdit(null)
  }

  const onKeyDown = (event: KeyboardEvent) => {
    const { key, shiftKey, altKey } = event
    const command = event.ctrlKey || event.metaKey
    const row = shown[rowIndex]
    const column = columns[columnIndex]
    if (!column || altKey) return
    const page = Math.max(1, Math.floor((grid.current!.clientHeight - header - footer) / ROW))
    if (key === 'ArrowUp') moveTo(rowIndex - 1, columnIndex)
    else if (key === 'ArrowDown') moveTo(rowIndex + 1, columnIndex)
    else if (key === 'ArrowLeft') moveTo(rowIndex, columnIndex - 1)
    else if (key === 'ArrowRight') moveTo(rowIndex, columnIndex + 1)
    else if (key === 'PageUp') moveTo(Math.max(0, rowIndex - page), columnIndex)
    else if (key === 'PageDown') moveTo(rowIndex + page, columnIndex)
    else if (key === 'Home') moveTo(command ? 0 : rowIndex, 0)
    else if (key === 'End') moveTo(command ? shown.length - 1 : rowIndex, columns.length - 1)
    else if (row === undefined) {
      if (key !== 'Enter' && key !== ' ') return
      cycleSort(column.id)
    } else if (key === 'ContextMenu' || (key === 'F10' && shiftKey)) {
      if (!onRowMenu) return
      const { left, bottom } = document.getElementById(`${id}-${rowIndex}-${columnIndex}`)!.getBoundingClientRect()
      openMenu(rowId(row), { x: left, y: bottom })
    } else if (command) return
    else if (key === ' ') toggleRow(rowId(row))
    else if (key === 'Enter' || key === 'F2') startEdit(row, column)
    else if (key.length === 1 && canEditCell(column, row)) startEdit(row, column, key)
    else return
    event.preventDefault()
  }

  const openMenu = (key: string, at: { x: number; y: number }) => {
    const ids = chosen.has(key) ? [...selected] : [key]
    if (!chosen.has(key)) {
      anchor.current = key
      onSelect(ids)
    }
    onRowMenu!(at, ids)
  }

  const onCellPress = (event: MouseEvent, key: string | null, column: Column<R>) => {
    // A press inside the open editor places the caret there.
    if (edit && edit.rowId === key && edit.columnId === column.id) return
    // Keeps Shift clicks from selecting text, and moves focus here so an open editor commits.
    event.preventDefault()
    grid.current!.focus({ preventScroll: true })
    setActive({ rowId: key, columnId: column.id })
  }

  const onCellClick = (event: MouseEvent, key: string) => {
    if (event.detail > 1 || editRef.current?.rowId === key) return
    beforeClick.current = selected
    if (event.shiftKey) extendTo(key)
    else if (event.ctrlKey || event.metaKey) toggleRow(key)
    else {
      anchor.current = key
      onSelect([key])
    }
  }

  const onCellDoubleClick = (event: MouseEvent, row: R, column: Column<R>) => {
    if (event.shiftKey || event.ctrlKey || event.metaKey || !canEditCell(column, row)) return
    if (editRef.current?.rowId === rowId(row) && editRef.current.columnId === column.id) return
    // The first click of the pair selected this row alone; a group it belonged to is what the edit is for.
    const before = beforeClick.current
    if (before.length > 1 && before.includes(rowId(row))) onSelect([...before])
    startEdit(row, column)
  }

  const onResizeStart = (event: PointerEvent, column: Column<R>) => {
    if (event.button !== 0) return
    event.preventDefault()
    event.stopPropagation()
    event.currentTarget.setPointerCapture(event.pointerId)
    resize.current = { columnId: column.id, x: event.clientX, width: widthOf(column) }
  }

  const onResizeMove = ({ clientX }: PointerEvent) => {
    if (!resize.current) return
    const { columnId, x, width } = resize.current
    setWidths((all) => ({ ...all, [columnId]: Math.max(MIN_WIDTH, width + clientX - x) }))
  }

  const fit = (columnId: string, index: number) => {
    const cells = [...grid.current!.querySelectorAll<HTMLElement>(`[aria-colindex="${index + 1}"]:not(.c-table-filters *)`)]
    const widest = cells.map((cell) => {
      const { paddingInlineStart, paddingInlineEnd, columnGap } = getComputedStyle(cell)
      const parts = [...cell.querySelectorAll<HTMLElement>(':scope > :not(.c-table-resize)')]
      const content = parts.reduce((sum, part) => sum + Math.max(part.scrollWidth, part.getBoundingClientRect().width), 0)
      return content + parseFloat(paddingInlineStart) + parseFloat(paddingInlineEnd) + (parts.length - 1) * (parseFloat(columnGap) || 0)
    })
    setWidths((all) => ({ ...all, [columnId]: Math.max(MIN_WIDTH, Math.ceil(Math.max(...widest))) }))
  }

  const range = visibleRange(view.top, view.height, ROW, shown.length)
  // The active and edited rows stay in the page when scrolled away, so the editor and the focus target survive.
  const drawn = new Set(Array.from({ length: range.end - range.start }, (_, index) => range.start + index))
  for (const index of [rowIndex, editIndex]) if (index >= 0) drawn.add(index)

  const cellClass = (index: number) => (numeric[index] ? 'c-table-cell c-table-number' : 'c-table-cell')

  const editor = (column: Column<R>, editing: Edit<R>) => {
    const props = {
      className: 'c-table-editor',
      'aria-label': column.label,
      'aria-invalid': editing.invalid || undefined,
      autoFocus: true,
      value: editing.draft,
      onChange: ({ target }: { target: { value: string } }) => setEdit({ ...editing, draft: target.value, changed: true, invalid: false }),
      onKeyDown: onEditorKey,
      onBlur: onEditorBlur,
    }
    if (column.edit!.kind !== 'choice') return <input {...props} type="text" inputMode={column.edit!.kind === 'number' ? 'decimal' : undefined} />
    return (
      <select {...props}>
        {!column.edit!.options.some((option) => option.value === editing.draft) && <option value={editing.draft} disabled />}
        {column.edit!.options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    )
  }

  return (
    <div
      ref={grid}
      role="grid"
      aria-label={label}
      aria-rowcount={shown.length + headRows + (total ? 1 : 0)}
      aria-colcount={columns.length}
      aria-multiselectable
      aria-activedescendant={columns.length ? `${id}-${rowIndex}-${columnIndex}` : undefined}
      tabIndex={0}
      className="c-table"
      style={{ '--columns': columns.map((column) => `${widthOf(column)}px`).join(' '), '--width': `${totalWidth}px` } as CSSProperties}
      onKeyDown={onKeyDown}
      onScroll={(event) => setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })}
    >
      <div role="rowgroup" className="c-table-head">
        <div role="row" aria-rowindex={1} className="c-table-row">
          {columns.map((column, index) => {
            const direction = sort?.columnId === column.id ? sort.direction : null
            const Arrow = direction === 'up' ? ArrowUp : ArrowDown
            return (
              <div
                key={column.id}
                id={`${id}--1-${index}`}
                role="columnheader"
                aria-colindex={index + 1}
                aria-sort={direction === null ? 'none' : direction === 'up' ? 'ascending' : 'descending'}
                className={cellClass(index)}
                data-active={(rowIndex === -1 && columnIndex === index) || undefined}
                onMouseDown={(event) => onCellPress(event, null, column)}
                onClick={() => cycleSort(column.id)}
              >
                <span className="c-table-text">{heading ? heading(column.label) : column.label}</span>
                {direction && <Arrow size={12} strokeWidth={2} aria-hidden />}
                <span
                  className="c-table-resize"
                  aria-hidden
                  onMouseDown={(event) => event.stopPropagation()}
                  onClick={(event) => event.stopPropagation()}
                  onDoubleClick={() => fit(column.id, index)}
                  onPointerDown={(event) => onResizeStart(event, column)}
                  onPointerMove={onResizeMove}
                  onLostPointerCapture={() => (resize.current = null)}
                />
              </div>
            )
          })}
        </div>
        {isFiltering && (
          // What is typed here is not for the grid.
          <div role="row" aria-rowindex={2} className="c-table-row c-table-filters" onKeyDown={(event) => { if (event.key !== 'Escape' || !(event.target as HTMLInputElement).value) event.stopPropagation() }}>
            {columns.map((column, index) => (
              <div key={column.id} role="gridcell" aria-colindex={index + 1} className="c-table-cell">
                <input
                  type="search" className="c-table-editor" aria-label={`Filter ${column.label}`} value={typed[column.id] ?? ''}
                  onChange={({ target }) => { setTyped({ ...typed, [column.id]: target.value }); grid.current!.scrollTop = 0 }}
                  onKeyDown={(event) => {
                    if (event.key !== 'Escape' || !typed[column.id]) return
                    event.stopPropagation()
                    event.preventDefault()
                    setTyped({ ...typed, [column.id]: '' })
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      {shown.length > 0 && (
        <div role="rowgroup" className="c-table-body" style={{ height: shown.length * ROW }}>
          {[...drawn]
            .sort((a, b) => a - b)
            .map((at) => {
              const row = shown[at]!
              const key = rowId(row)
              return (
                <div key={key} role="row" aria-rowindex={at + headRows + 1} aria-selected={chosen.has(key)} className="c-table-row" style={{ top: at * ROW }} onPointerEnter={onPoint && (() => onPoint(row))} onPointerLeave={onPoint && (() => onPoint(null))}>
                  {columns.map((column, index) => {
                    const editing = edit?.rowId === key && edit.columnId === column.id ? edit : null
                    const editable = canEditCell(column, row)
                    return (
                      <div
                        key={column.id}
                        id={`${id}-${at}-${index}`}
                        role="gridcell"
                        aria-colindex={index + 1}
                        aria-readonly={!editable}
                        className={cellClass(index)}
                        data-active={(rowIndex === at && columnIndex === index) || undefined}
                        data-editable={editable || undefined}
                        onMouseDown={(event) => onCellPress(event, key, column)}
                        onClick={(event) => onCellClick(event, key)}
                        onDoubleClick={(event) => onCellDoubleClick(event, row, column)}
                        onContextMenu={(event) => {
                          if (!onRowMenu || editing) return
                          event.preventDefault()
                          openMenu(key, { x: event.clientX, y: event.clientY })
                        }}
                      >
                        {editing ? editor(column, editing) : <span className="c-table-text" {...doubted(column, row)}>{column.show ? column.show(row) : cellText(column, column.value(row))}</span>}
                      </div>
                    )
                  })}
                </div>
              )
            })}
        </div>
      )}
      {total && (
        <div role="rowgroup" className="c-table-total">
          <div role="row" aria-rowindex={shown.length + headRows + 1} className="c-table-row">
            {columns.map((column, index) => (
              <div key={column.id} role="gridcell" aria-colindex={index + 1} aria-readonly className={cellClass(index)}>
                <span className="c-table-text" {...doubted(column, null)}>{cellText(column, total[column.id] ?? null)}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
