import { ChevronDown, ChevronUp, Filter, Table2 } from 'lucide-react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent, PointerEvent } from 'react'
import { openedFeed } from '../feeds.ts'
import { everyOf } from '../project/network.ts'
import { hoursOf } from '../project/timeline.ts'
import { adaOf, setAda } from '../project/ada.ts'
import { feedsIn, isFeed, isShapes, setMembership } from '../project/routes.ts'
import { rename } from '../project/arrange.ts'
import { typeOf, usedBy } from '../project/items.ts'
import { isZone } from '../project/microtransit.ts'
import { layerLook } from '../project/looks.ts'
import { costOf, milesOf, patternsOf, setMode, setSpeed, speedOf } from '../project/transit.ts'
import type { AdaStatus, DayType, Feature, Id, Membership, Mode, Project, TransitRoute } from '../project/types.ts'
import { shortName } from '../resultNames.ts'
import { store } from '../session.ts'
import { readValue, writeValue } from '../storage.ts'
import { timeline } from '../timeline.ts'
import { select, view, type View } from '../view.ts'
import { leaveDrawing } from './actions.ts'
import { IconButton } from './controls/IconButton.tsx'
import { Progress } from './controls/Progress.tsx'
import { Segmented } from './controls/Segmented.tsx'
import { SelectField } from './controls/SelectField.tsx'
import { Tabs } from './controls/Tabs.tsx'
import { costColumn } from './costWords.ts'
import { DAYS } from './days.ts'
import { MODES } from './details/modes.ts'
import { ADA_OPTIONS } from './details/ada.ts'
import { NETWORK_OPTIONS } from './details/networks.ts'
import { FeedFailed, FeedMissing } from './FeedFailed.tsx'
import { figureName } from './FigureName.tsx'
import { useAllFeeds, useFeeds, useFigures, useProject, useStore, useView } from './hooks.ts'
import { resultTables, type Line } from './results/resultTable.ts'
import { DataTable, type CellChange, type Column } from './table/DataTable.tsx'
import { anyRouteColumns, anyRoutes, type AnyRoute } from './table/allRoutes.ts'
import { classColumns, feedRoutesTable, feedStopsTable, withRiders, type FeedRow, type Writable, type Write } from './table/feedTable.ts'
import { HoursChart, hoursCSV, type HoursRow } from './table/HoursChart.tsx'
import { LayerTable } from './table/LayerTable.tsx'
import { TimetableTable } from './table/TimetableTable.tsx'
import { shownTable } from './table/shownTable.ts'
import { toCSV } from './table/tableModel.ts'

export type TableKind = 'transitRoutes' | 'stops' | 'features'
type Tab = TableKind | 'all' | 'layer' | 'result'
type Thing = Feature | TransitRoute

type Part = View['feedPart']
const setPart = (feedPart: Part) => view.set({ feedPart })
const PARTS: { value: Part; label: string }[] = [{ value: 'routes', label: 'Transit routes' }, { value: 'timetable', label: 'Timetable' }, { value: 'hours', label: 'Hours' }, { value: 'stops', label: 'Stops' }]
const LABELS: Record<TableKind, string> = { transitRoutes: 'Transit routes', stops: 'Stops', features: 'Features' }
const MIN = 120
/** The height of its bar, which is all that shows when it is closed. */
export const BAR = 36
/** In pixels, what is still a click and what opens a closed table. */
const [SLACK, TO_OPEN] = [4, 24]
/** Whether the pointer is on something in the bar that does its own thing. */
const isControl = ({ target }: { target: EventTarget }) => !!(target as Element).closest('button,select,input,.table-tools')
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

type TableColumn = Writable<Thing>

const writeAda: Write = (draft, id, value) => {
  const found = draft.transitRoutes[id]
  if (found) setAda(draft, id, found.mode, value as AdaStatus)
}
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
    const number = (id: string, label: string, value: (one: TransitRoute) => number | null, width?: number, decimals?: number): TableColumn => ({ id, label, ...(width && { width }), ...(decimals !== undefined && { decimals }), value: (thing) => value(route(thing)) })
    return withRiders<Thing>(project, Object.values(project.transitRoutes), [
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
      editable({
        id: 'network', label: 'Network', value: (thing) => route(thing).network ?? 'proposed', width: 170, edit: { kind: 'choice', options: NETWORK_OPTIONS },
        write: (draft, id, value) => setMembership(draft, id, value as Membership),
      }),
      {
        ...editable({
          id: 'ada', label: 'ADA paratransit', value: (thing) => adaOf(project, thing.id, route(thing).mode), width: 140, edit: { kind: 'choice', options: ADA_OPTIONS }, write: writeAda,
        }),
        onEdit: (rows, value) => store.edit('Set ADA paratransit', (draft) => { for (const { id } of rows) writeAda(draft, id, value) }),
      },
    ], [
      number('length', 'Length (mi)', (one) => round(milesOf(project, patternsOf(one)[0]!), 2), undefined, 2),
      editable({
        id: 'speed', label: 'Speed (mph)', value: (thing) => round(speedOf(project, route(thing)), 1), decimals: 1, edit: { kind: 'number', min: 1, max: 150 },
        write: (draft, id, value) => { if (Number(value) > 0) setSpeed(draft, id, Number(value)) },
      }),
      number('every', 'Weekday every (min)', (one) => { const every = everyOf(project, one, 'weekday'); return every === null ? null : round(every, 0) }, 150),
      number('trips', 'Weekday trips', (one) => costs.get(one)!.perDay.weekday.trips),
      number('vehicles', 'Vehicles', (one) => costs.get(one)!.vehicles),
      number('hours', 'Revenue hours per year', (one) => Math.round(costs.get(one)!.perYear.revenueHours), 180),
      editable({
        id: 'rate', label: 'Rate per hour ($)', value: (thing) => route(thing).costPerHour ?? project.study.cost.perHour, edit: { kind: 'number', min: 0 },
        write: (draft, id, value) => {
          const found = draft.transitRoutes[id]
          if (!found) return
          if (value === null || value === draft.study.cost.perHour) delete found.costPerHour
          else found.costPerHour = Number(value)
        },
      }),
      number('cost', costColumn(project), (one) => Math.round(costs.get(one)!.perYear.cost)),
      ...classColumns<Thing>(project, (id) => { const one = project.transitRoutes[id]!; return { bands: hoursOf(project, one, 'weekday'), hours: costs.get(one)!.perDay.weekday.revenueHours, mode: one.mode } }),
    ])
  }
  if (kind === 'stops') {
    const used = usedBy(project)
    return withRiders<Thing>(project, Object.values(project.features), [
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
      { id: 'routes', label: 'Transit routes', width: 160, isList: true, value: (thing) => (used.get(thing.id) ?? []).map((id) => project.transitRoutes[id]!.number).filter(Boolean).join(', ') },
    ], [])
  }
  return [
    name,
    { id: 'type', label: 'Type', value: (thing) => (isZone(store.get(), thing.id) ? 'Microtransit zone' : typeOf(thing as Feature)) },
    { id: 'group', label: 'Group', width: 180, value: (thing) => (thing.groupId ? project.groups[thing.groupId]?.name ?? '' : '') },
  ]
}

interface TableAreaProps {
  isOpen: boolean
  height: number
  max: number
  onResize: (height: number) => void
}

/** The height the table opens at, kept between visits. */
export const savedHeight = () => Number(readValue('tableHeight')) || 260
export const clampHeight = (height: number, stage: number) => Math.round(Math.max(MIN, Math.min(height, stage * 0.7)))

export function TableArea({ isOpen, height, max, onResize }: TableAreaProps) {
  const project = useProject((current) => current)
  const selected = useView((current) => current.selected)
  const rows = useMemo(() => tableRows(project), [project])
  const shapes = useView((current) => current.shapes)
  const kinds = (Object.keys(LABELS) as TableKind[]).filter((kind) => rows[kind].length)
  // Only where there are transit routes in more than one place.
  const hasAll = feedsIn(project).length + (rows.transitRoutes.length ? 1 : 0) > 1
  const layerIn = (ids: readonly Id[]) => ids.find((id) => project.layers[id])
  const resultIn = (ids: readonly Id[]) => ids.find((id) => project.results[id])
  const tabOf = (ids: readonly Id[]): Tab | null => (layerIn(ids) ? 'layer' : resultIn(ids) ? 'result' : ids[0] ? tableKind(project, ids[0]) : null)
  const [tab, setTab] = useState<Tab | null>(() => tabOf(selected))
  const [layerId, setLayerId] = useState(() => layerIn(selected))
  const [resultId, setResultId] = useState(() => resultIn(selected))
  const [lines, setLines] = useState<string[]>([])
  /** The transit routes chosen in the table of all, which can be of several feeds. */
  const [picked, setPicked] = useState<{ ids: readonly string[]; selected: readonly Id[]; shapes: readonly number[] } | null>(null)
  const own = useRef(selected)
  // One layer at a time: the last one selected, else a feed, else the highest when there is nothing else to show.
  const layer = project.layers[layerId ?? ''] ?? feedsIn(project)[0] ?? (kinds.length ? undefined : project.layers[layerIn(project.order) ?? ''])
  const result = project.results[resultId ?? '']
  const feed = isFeed(layer) ? layer : null
  const feeds = useAllFeeds()
  const [figures = null] = useFigures(feed && isOpen ? [feed] : [])
  const { failed } = useFeeds()
  const hasFailed = !!feed && failed[feed.source.fileId]
  const opened = feed ? openedFeed(feed) : null
  const { id: timed, days } = useStore(timeline)
  const times = timed && timed === resultId ? days : null
  const tables = useMemo(() => (result && isOpen ? resultTables(project, result, times) : []), [project, result, times, isOpen, feeds.filter((one) => openedFeed(one)).length])
  const part = useView((current) => current.feedPart)
  const which = useView((current) => current.resultPart)
  const requestedColumn = useView((current) => current.tableColumn)
  const [day, setDay] = useState<DayType>(project.study.day)
  const [isFiltering, setIsFiltering] = useState(false)
  const [timetableName, setTimetableName] = useState('')
  const found = tables[which] ?? tables[0] ?? null
  const hasTable = isOpen ? !!found : !!result?.output
  const shown = tab === 'layer' ? (layer ? tab : kinds[0]) : tab === 'result' ? (hasTable ? tab : kinds[0]) : tab === 'all' && hasAll ? tab : tab && tab !== 'all' && rows[tab].length ? tab : kinds[0] ?? (layer && 'layer')

  // The previous feed can still be on screen for one render after an import.
  const goTo = shown === tabOf(selected) && (shown !== 'layer' || layer?.id === layerIn(selected)) ? requestedColumn : null
  useEffect(() => {
    if (selected === own.current && !requestedColumn) return
    own.current = selected
    const [layerNow, resultNow, kind] = [layerIn(selected), resultIn(selected), tabOf(selected)]
    if (layerNow) setLayerId(layerNow)
    if (resultNow && resultNow !== resultId) {
      setResultId(resultNow)
      setLines([])
    }
    // The table of all has what was chosen too.
    if (kind) setTab((now) => (!requestedColumn && now === 'all' && (kind === 'transitRoutes' || (kind === 'layer' && isFeed(project.layers[layerNow!]))) ? now : kind))
  }, [selected, requestedColumn])
  // A stop chosen on the map is in the table of stops.
  const firstStop = feed && opened && selected[0] === feed.id && shapes.length ? shapes[0]! >= opened.routes.length : null
  useEffect(() => { if (firstStop !== null && firstStop !== (part === 'stops')) setPart(firstStop ? 'stops' : 'routes') }, [shapes, firstStop])

  const columns = useMemo(() => (isOpen && shown && shown !== 'layer' && shown !== 'result' && shown !== 'all' ? columnsFor(project, shown) : []), [project, shown, isOpen])
  const feedTable = useMemo(() => (isOpen && shown === 'layer' && feed && opened && part !== 'hours' && part !== 'timetable' ? (part === 'stops' ? feedStopsTable : feedRoutesTable)(project, feed, opened, figures) : null), [project, shown, feed, opened, figures, part, isOpen])
  const openCount = feeds.filter((one) => openedFeed(one)).length
  const everyRoute = useMemo(() => (isOpen && shown === 'all' ? anyRoutes(project) : []), [project, shown, isOpen, openCount])
  const everyColumn = useMemo(() => anyRouteColumns(project, everyRoute), [everyRoute])
  const label = shown === 'all' ? 'All routes' : shown === 'layer' ? layer!.name : shown === 'result' ? [result!.name, tables.length > 1 && found?.label].filter(Boolean).join(', ') : shown ? LABELS[shown] : ''
  const isHours = isOpen && part === 'hours' && (shown === 'transitRoutes' || (shown === 'layer' && !!feed))
  const hours = useMemo((): HoursRow[] => (!isHours ? []
    : shown === 'transitRoutes' ? rows.transitRoutes.map((one) => ({ id: one.id, route: one as TransitRoute, bands: hoursOf(project, one as TransitRoute, day) }))
      : (opened?.routes ?? []).map(({ id, number, name, color }) => ({ id, route: { number, name, color: color ?? layerLook(feed!).color }, bands: figures?.routes[id]?.bands[day] ?? [] }))), [isHours, shown, rows, project, day, opened, figures, feed])
  const order = useRef<{ columns: Column<never>[]; rows: never[] }>(null)
  useEffect(() => {
    if (!isOpen) return
    const { more = [], total } = (shown === 'result' && found) || {}
    shownTable.current = () => isHours ? { name: `${label}, hours`, csv: hoursCSV(hours) } : ({ name: shown === 'layer' && feed && part === 'timetable' ? timetableName || label : label, csv: order.current ? toCSV([...order.current.columns, ...(more as Column<unknown>[] as Column<never>[])], order.current.rows, total) : '' })
    return () => { shownTable.current = null }
  }, [label, shown, found, isHours, hours, isOpen, feed, part, timetableName])

  const choose = (ids: string[], picked: readonly number[] = []) => {
    leaveDrawing()
    select(ids, picked)
    own.current = view.get().selected
  }
  const resize = (next: number) => {
    writeValue('tableHeight', String(next))
    onResize(next)
  }
  const wasDragged = useRef(false)
  const toggle = () => view.set({ tableOpen: !isOpen })
  /** From its edge, its handle or the empty part of its bar. A closed one opens once it is dragged up. */
  const onPointerDown = (event: PointerEvent<HTMLElement>) => {
    if (event.button || isControl(event)) return
    event.preventDefault()
    const held = event.currentTarget
    const start = { y: event.clientY, height: isOpen ? height : BAR }
    wasDragged.current = false
    held.setPointerCapture(event.pointerId)
    held.onpointermove = (moved) => {
      const up = start.y - moved.clientY
      if (!wasDragged.current && Math.abs(up) < SLACK) return
      wasDragged.current = true
      if (!view.get().tableOpen) {
        if (up < TO_OPEN) return
        view.set({ tableOpen: true })
      }
      resize(start.height + up)
    }
    held.onlostpointercapture = () => { held.onpointermove = null }
  }
  /** The click that ends a drag is not one. */
  const onBarClick = (event: MouseEvent<HTMLElement>) => { if (!isControl(event) && !wasDragged.current) toggle() }
  const onKeyDown = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowUp' ? 20 : event.key === 'ArrowDown' ? -20 : 0
    if (!step) return
    event.preventDefault()
    resize(height + step)
  }

  const paste = <R extends { id: string }>(changes: CellChange<R>[]) => store.edit('Paste', (draft) => {
    for (const { row, column, value } of changes) (column as Writable<R>).write?.(draft, row.id, value)
  })
  const body = () => {
    if (isHours) {
      const at = (id: string) => opened!.routeAt.get(id)!
      const chosen = shown === 'transitRoutes' ? selected : selected[0] === feed!.id ? shapes.flatMap((shape) => opened?.routes[shape]?.id ?? []) : []
      return <HoursChart label={label} rows={hours} selected={chosen} onSelect={(ids) => (shown === 'transitRoutes' ? choose(ids) : choose([feed!.id], ids.map(at)))} />
    }
    if (shown === 'layer' && feed) {
      if (opened === null) return <FeedMissing id={feed.id} />
      if (hasFailed) return <FeedFailed layer={feed} />
      if (opened && part === 'timetable') {
        const chosen = selected[0] === feed.id ? shapes.flatMap((shape) => opened.routes[shape]?.id ?? []) : []
        return <TimetableTable key={feed.id} layer={feed} opened={opened} chosen={chosen[0]} isFiltering={isFiltering} order={order as never} onRoute={(id) => choose([feed.id], [opened.routeAt.get(id)!])} onName={setTimetableName} />
      }
      if (!opened || !feedTable) return <div className="c-section"><Progress label="Loading" share={null} /></div>
      const base = part === 'stops' ? opened.routes.length : 0
      const placesOf = (ids: readonly string[]) => ids.flatMap((id) => (part === 'stops' ? opened.stopAt : opened.routeAt).get(id) ?? [])
      return (
        <DataTable<FeedRow>
          key={`${feed.id} ${part}`} label={label} isFiltering={isFiltering} goTo={goTo} onWent={() => view.set({ tableColumn: null })} columns={feedTable.columns} rows={feedTable.rows} order={order as never} rowId={({ id }) => id}
          selected={selected.length === 1 && selected[0] === feed.id ? shapes.flatMap((shape) => feedTable.rows[shape - base]?.id ?? []) : []}
          onSelect={(ids) => choose([feed.id], placesOf(ids))}
          onPaste={paste}
          onRowMenu={(at, ids) => {
            const picked = placesOf(ids)
            if (!picked.every((shape) => view.get().shapes.includes(shape))) choose([feed.id], picked)
            view.set({ menu: at })
          }}
        />
      )
    }
    if (shown === 'layer' && isShapes(layer)) {
      return (
        <LayerTable
          key={layer.id} layer={layer} isFiltering={isFiltering} shapes={selected.length === 1 && selected[0] === layer.id ? shapes : []} order={order}
          onSelect={(picked) => choose([layer.id], picked)}
          onRowMenu={(at, picked) => {
            if (!picked.every((shape) => view.get().shapes.includes(shape))) choose([layer.id], picked)
            view.set({ menu: at })
          }}
        />
      )
    }
    if (shown === 'all') {
      if (openCount < feeds.length && !feeds.some(({ source }) => failed[source.fileId])) return <div className="c-section"><Progress label="Loading" share={null} /></div>
      const chosen = picked?.selected === selected && picked.shapes === shapes ? picked.ids : everyRoute.filter(({ id, at }) => (at ? selected.length === 1 && selected[0] === at.layerId && shapes.includes(at.shape) : selected.includes(id))).map(({ id }) => id)
      const pick = (ids: readonly string[]) => {
        // The map can have drawings chosen, or parts of one feed, so it has those that go with the last one.
        const last = everyRoute.find(({ id }) => id === ids.at(-1))
        const some = everyRoute.filter(({ id, at }) => ids.includes(id) && at?.layerId === last?.at?.layerId)
        if (last?.at) choose([last.at.layerId], some.map(({ at }) => at!.shape))
        else choose(some.map(({ id }) => id))
        setPicked({ ids, selected: view.get().selected, shapes: view.get().shapes })
      }
      return (
        <DataTable<AnyRoute>
          label={label} isFiltering={isFiltering} columns={everyColumn} rows={everyRoute} order={order as never} rowId={({ id }) => id} selected={chosen}
          onSelect={pick}
          onPaste={paste}
          onRowMenu={(at, ids) => {
            if (!ids.every((id) => chosen.includes(id))) pick(ids)
            if (view.get().selected.length) view.set({ menu: at })
          }}
        />
      )
    }
    if (shown === 'result') {
      const { columns: own, rows: all, total, isShapes: isOnMap, arrowOf } = found!
      const chosen = !isOnMap ? lines : selected.length === 1 && selected[0] === result!.id ? shapes.flatMap((shape) => all[shape]?.id ?? []) : []
      return <DataTable<Line> onPoint={arrowOf && ((row) => { const shape = row ? arrowOf(all.indexOf(row)) : undefined; view.set({ pointed: shape === undefined ? null : { id: result!.id, shape } }) })} heading={figureName} key={`${result!.id} ${found!.label}`} label={label} isFiltering={isFiltering} columns={own} rows={all} total={total} order={order as never} rowId={({ id }) => id} selected={chosen} onSelect={(ids) => { if (!isOnMap) return setLines(ids); const at = new Map(all.map(({ id }, i) => [id, i])); choose([result!.id], ids.map((id) => at.get(id)!)) }} />
    }
    return (
      <DataTable
        key={shown} label={label} isFiltering={isFiltering} goTo={goTo} onWent={() => view.set({ tableColumn: null })} columns={columns} rows={rows[shown as TableKind]} order={order as never} rowId={(thing) => thing.id} selected={selected}
        onSelect={choose}
        onPaste={paste}
        onRowMenu={(at, ids) => {
          if (!ids.every((id) => view.get().selected.includes(id))) choose(ids)
          view.set({ menu: at })
        }}
      />
    )
  }

  if (!shown) return null
  const Chevron = isOpen ? ChevronDown : ChevronUp
  return (
    <section className="table-area" aria-label="Table">
      {isOpen && <div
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
      />}
      {/* The button named Table does the same from the keyboard. */}
      <div className="table-handle" aria-hidden onPointerDown={onPointerDown} onClick={onBarClick}><Chevron size={12} strokeWidth={2} /></div>
      <div className="table-bar" onPointerDown={onPointerDown} onClick={onBarClick}>
        <button type="button" className="table-toggle" aria-expanded={isOpen} onClick={toggle}>
          <Table2 size={16} strokeWidth={1.75} aria-hidden />
          Table
          <Chevron size={14} strokeWidth={2} aria-hidden />
        </button>
        <Tabs<Tab> label="Table" tabs={[...kinds.map((kind) => ({ value: kind, label: LABELS[kind] })), ...(hasAll ? [{ value: 'all' as const, label: 'All routes' }] : []), ...(layer ? [{ value: 'layer' as const, label: layer.name }] : []), ...(hasTable ? [{ value: 'result' as const, label: shortName(project, result!) }] : [])]} value={isOpen ? shown : null} onChange={(next) => { setTab(next); view.set({ tableOpen: true }) }} />
        {isOpen && <div className="table-tools">
          {isHours && <SelectField label="Day" hideLabel options={DAYS} value={day} onChange={setDay} />}
          {shown === 'transitRoutes' && <Segmented<'table' | 'hours'> label="Show as" options={[{ value: 'table', label: 'Table' }, { value: 'hours', label: 'Hours' }]} value={isHours ? 'hours' : 'table'} onChange={(value) => setPart(value === 'hours' ? 'hours' : 'routes')} />}
          {shown === 'layer' && feed && <Segmented<Part> label="Show" options={PARTS} value={part} onChange={setPart} />}
          {shown === 'result' && tables.length > 1 && <Segmented label="Show" options={tables.map((one, i) => ({ value: String(i), label: one.label }))} value={String(tables.indexOf(found!))} onChange={(value) => { view.set({ resultPart: Number(value) }); setLines([]) }} />}
          {!isHours && <IconButton icon={Filter} label="Filter" pressed={isFiltering} onClick={() => setIsFiltering(!isFiltering)} />}
        </div>}
      </div>
      {isOpen && <div className="table-holder">{body()}</div>}
    </section>
  )
}
