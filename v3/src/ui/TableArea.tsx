import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, PointerEvent } from 'react'
import { bandsOn, bestEvery } from '../engines/schedule.ts'
import { rename } from '../project/arrange.ts'
import { typeOf, usedBy } from '../project/items.ts'
import { costOf, milesOf, patternsOf, setMode, setSpeed, speedOf } from '../project/transit.ts'
import type { Feature, Id, Mode, Project, TransitRoute } from '../project/types.ts'
import { store } from '../session.ts'
import { readValue, writeValue } from '../storage.ts'
import { select, view } from '../view.ts'
import { leaveDrawing } from './actions.ts'
import { Tabs } from './controls/Tabs.tsx'
import { MODES } from './details/modes.ts'
import { useProject, useView } from './hooks.ts'
import { resultTable, type Line } from './results/resultTable.ts'
import { DataTable, type Cell, type Column } from './table/DataTable.tsx'
import { LayerTable } from './table/LayerTable.tsx'
import { shownTable } from './table/shownTable.ts'
import { toCSV } from './table/tableModel.ts'

export type TableKind = 'transitRoutes' | 'stops' | 'features'
type Tab = TableKind | 'layer' | 'result'
type Thing = Feature | TransitRoute

const LABELS: Record<TableKind, string> = { transitRoutes: 'Transit routes', stops: 'Stops', features: 'Features' }
const MIN = 120
const round = (value: number, digits: number) => Number(value.toFixed(digits))

export const tableKind = (project: Project, id: Id): TableKind | null => {
  if (project.transitRoutes[id]) return 'transitRoutes'
  const feature = project.features[id]
  return feature ? (feature.type === 'point' && feature.role === 'stop' ? 'stops' : 'features') : null
}

/** Each tab's rows, in the order of the list. */
export function tableRows(project: Project): Record<TableKind, Thing[]> {
  const rows: Record<TableKind, Thing[]> = { transitRoutes: [], stops: [], features: [] }
  for (const id of project.order) {
    const kind = tableKind(project, id)
    if (kind) rows[kind].push((project.transitRoutes[id] ?? project.features[id])!)
  }
  return rows
}

type Write = (draft: Project, id: Id, value: Cell) => void
type TableColumn = Column<Thing> & { write?: Write }

const writeName: Write = (draft, id, value) => rename(draft, id, String(value ?? ''))

function columnsFor(project: Project, kind: TableKind): TableColumn[] {
  const route = (thing: Thing) => thing as TransitRoute
  const editable = (column: Omit<Column<Thing>, 'onEdit'> & { write: Write }): TableColumn => ({
    ...column,
    onEdit: (rows, value) => store.edit('Edit', (draft) => { for (const { id } of rows) column.write(draft, id, value) }),
  })
  const name = editable({ id: 'name', label: 'Name', value: (thing) => thing.name, width: 220, edit: { kind: 'text' }, write: writeName })
  if (kind === 'transitRoutes') {
    const costs = new Map(Object.values(project.transitRoutes).map((one) => [one, costOf(project, one)]))
    const number = (id: string, label: string, value: (one: TransitRoute) => number | null): TableColumn => ({ id, label, value: (thing) => value(route(thing)) })
    return [
      editable({
        id: 'number', label: 'Number', value: (thing) => route(thing).number, width: 90, edit: { kind: 'text' },
        write: (draft, id, value) => {
          const found = draft.transitRoutes[id]
          if (found) found.number = String(value ?? '')
        },
      }),
      name,
      editable({
        id: 'mode', label: 'Mode', value: (thing) => route(thing).mode, width: 140, edit: { kind: 'choice', options: MODES },
        write: (draft, id, value) => {
          if (draft.transitRoutes[id]) setMode(draft, id, value as Mode)
        },
      }),
      number('length', 'Length (mi)', (one) => round(milesOf(project, patternsOf(one)[0]!), 2)),
      editable({
        id: 'speed', label: 'Speed (mph)', value: (thing) => round(speedOf(project, route(thing)), 1), edit: { kind: 'number', min: 1, max: 150 },
        write: (draft, id, value) => { if (Number(value) > 0) setSpeed(draft, id, Number(value)) },
      }),
      number('every', 'Weekday every (min)', (one) => bestEvery(bandsOn(one.schedule, 'weekday'))),
      number('trips', 'Weekday trips', (one) => costs.get(one)!.perDay.weekday.trips),
      number('vehicles', 'Vehicles', (one) => costs.get(one)!.vehicles),
      number('hours', 'Revenue hours per year', (one) => Math.round(costs.get(one)!.perYear.revenueHours)),
      editable({
        id: 'rate', label: 'Rate per hour ($)', value: (thing) => route(thing).costPerHour ?? project.study.cost.perHour, edit: { kind: 'number', min: 0 },
        write: (draft, id, value) => {
          const found = draft.transitRoutes[id]
          if (!found) return
          if (value === null || value === draft.study.cost.perHour) delete found.costPerHour
          else found.costPerHour = Number(value)
        },
      }),
      number('cost', 'Cost per year ($)', (one) => Math.round(costs.get(one)!.perYear.cost)),
    ]
  }
  if (kind === 'stops') {
    const used = usedBy(project)
    return [
      name,
      editable({
        id: 'stopCode', label: 'Stop code', value: (thing) => ('stopCode' in thing ? thing.stopCode ?? '' : ''), edit: { kind: 'text' },
        write: (draft, id, value) => {
          const point = draft.features[id]
          if (point?.type !== 'point') return
          if (value) point.stopCode = String(value)
          else delete point.stopCode
        },
      }),
      { id: 'routes', label: 'Transit routes', width: 160, value: (thing) => (used.get(thing.id) ?? []).map((id) => project.transitRoutes[id]!.number).filter(Boolean).join(', ') },
    ]
  }
  return [
    name,
    { id: 'type', label: 'Type', value: (thing) => typeOf(thing as Feature) },
    { id: 'group', label: 'Group', width: 180, value: (thing) => (thing.groupId ? project.groups[thing.groupId]?.name ?? '' : '') },
  ]
}

interface TableAreaProps {
  height: number
  max: number
  onResize: (height: number) => void
}

/** The height the table opens at, kept between visits. */
export const savedHeight = () => Number(readValue('tableHeight')) || 260
export const clampHeight = (height: number, stage: number) => Math.round(Math.max(MIN, Math.min(height, stage * 0.7)))

export function TableArea({ height, max, onResize }: TableAreaProps) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const rows = useMemo(() => tableRows(project), [project])
  const shapes = useView((current) => current.shapes)
  const kinds = (Object.keys(LABELS) as TableKind[]).filter((kind) => rows[kind].length)
  const layerIn = (ids: readonly Id[]) => ids.find((id) => project.layers[id])
  const resultIn = (ids: readonly Id[]) => ids.find((id) => project.results[id])
  const tabOf = (ids: readonly Id[]): Tab | null => (layerIn(ids) ? 'layer' : resultIn(ids) ? 'result' : ids[0] ? tableKind(project, ids[0]) : null)
  const [tab, setTab] = useState<Tab | null>(() => tabOf(selected))
  const [layerId, setLayerId] = useState(() => layerIn(selected))
  const [resultId, setResultId] = useState(() => resultIn(selected))
  const [lines, setLines] = useState<string[]>([])
  const own = useRef(selected)
  // One layer at a time: the last one selected, or the highest when there is nothing else to show.
  const layer = project.layers[layerId ?? ''] ?? (kinds.length ? undefined : project.layers[layerIn(project.order) ?? ''])
  const result = project.results[resultId ?? '']
  const found = useMemo(() => (result ? resultTable(project, result) : null), [project, result])
  const shown = tab === 'layer' ? (layer ? tab : kinds[0]) : tab === 'result' ? (found ? tab : kinds[0]) : tab && rows[tab].length ? tab : kinds[0] ?? (layer && 'layer')

  useEffect(() => {
    if (selected === own.current) return
    own.current = selected
    const [layerNow, resultNow, kind] = [layerIn(selected), resultIn(selected), tabOf(selected)]
    if (layerNow) setLayerId(layerNow)
    if (resultNow && resultNow !== resultId) {
      setResultId(resultNow)
      setLines([])
    }
    if (kind) setTab(kind)
  }, [selected])

  const columns = useMemo(() => (shown && shown !== 'layer' && shown !== 'result' ? columnsFor(project, shown) : []), [project, shown])
  const label = shown === 'layer' ? layer!.name : shown === 'result' ? result!.name : shown ? LABELS[shown] : ''
  const order = useRef<{ columns: Column<never>[]; rows: never[] }>(null)
  useEffect(() => {
    const { more = [], total } = (shown === 'result' && found) || {}
    shownTable.current = () => ({ name: label, csv: order.current ? toCSV([...order.current.columns, ...(more as Column<unknown>[] as Column<never>[])], order.current.rows, total) : '' })
    return () => { shownTable.current = null }
  }, [label, shown, found])

  const choose = (ids: string[], picked: readonly number[] = []) => {
    leaveDrawing()
    select(ids, picked)
    own.current = view.get().selected
  }
  const resize = (next: number) => {
    writeValue('tableHeight', String(next))
    onResize(next)
  }
  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    event.preventDefault()
    const handle = event.currentTarget
    const start = { y: event.clientY, height }
    handle.setPointerCapture(event.pointerId)
    handle.onpointermove = (moved) => resize(start.height + start.y - moved.clientY)
    handle.onlostpointercapture = () => { handle.onpointermove = null }
  }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? 20 : event.key === 'ArrowDown' ? -20 : 0
    if (!step) return
    event.preventDefault()
    resize(height + step)
  }

  if (!shown) return null
  return (
    <section className="table-area" aria-label="Table">
      <div
        role="separator"
        aria-orientation="horizontal"
        aria-label="Table height"
        aria-valuenow={height}
        aria-valuemin={MIN}
        aria-valuemax={max}
        tabIndex={0}
        className="table-resize"
        onPointerDown={onPointerDown}
        onKeyDown={onKeyDown}
      />
      <Tabs<Tab> label="Table" tabs={[...kinds.map((kind) => ({ value: kind, label: LABELS[kind] })), ...(layer ? [{ value: 'layer' as const, label: layer.name }] : []), ...(found ? [{ value: 'result' as const, label: result!.name }] : [])]} value={shown} onChange={setTab} />
      <div className="table-holder">
        {shown === 'layer' ? (
          <LayerTable
            key={layer!.id}
            layer={layer!}
            shapes={selected.length === 1 && selected[0] === layer!.id ? shapes : []}
            order={order}
            onSelect={(picked) => choose([layer!.id], picked)}
            onRowMenu={(at, picked) => {
              if (!picked.every((shape) => view.get().shapes.includes(shape))) choose([layer!.id], picked)
              view.set({ menu: at })
            }}
          />
        ) : shown === 'result' ? (
          <DataTable<Line> key={result!.id} label={label} columns={found!.columns} rows={found!.rows} total={found!.total} order={order as never} rowId={({ id }) => id} selected={lines} onSelect={setLines} />
        ) : <DataTable
          key={shown}
          label={label}
          columns={columns}
          rows={rows[shown]}
          order={order as never}
          rowId={(thing) => thing.id}
          selected={selected}
          onSelect={choose}
          onPaste={(changes) => store.edit('Paste', (draft) => {
            for (const { row, column, value } of changes) (column as TableColumn).write?.(draft, row.id, value)
          })}
          onRowMenu={(at, ids) => {
            if (!ids.every((id) => view.get().selected.includes(id))) choose(ids)
            view.set({ menu: at })
          }}
        />}
      </div>
    </section>
  )
}
