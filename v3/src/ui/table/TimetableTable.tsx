// The trips of one transit route of a feed: a row for each, and a column for each timepoint or stop.
import { useEffect, useMemo, useState } from 'react'
import type { Timetable, TimetableTrip } from '../../engines/gtfs/timetable.ts'
import { titleOf, type OpenedFeed } from '../../feeds.ts'
import type { FeedLayer } from '../../project/routes.ts'
import type { DayType } from '../../project/types.ts'
import { store } from '../../session.ts'
import { isCanceled } from '../../worker/client.ts'
import { run } from '../../worker/run.ts'
import { Progress } from '../controls/Progress.tsx'
import { SelectField } from '../controls/SelectField.tsx'
import { DAYS } from '../days.ts'
import { FeedFailed } from '../FeedFailed.tsx'
import { DataTable, type DataTableProps } from './DataTable.tsx'
import { timetableColumns, type StopsShown } from './timetableColumns.ts'

interface TimetableTableProps {
  layer: FeedLayer
  opened: OpenedFeed
  /** The transit route selected on the map or in the list. */
  chosen: string | undefined
  isFiltering: boolean
  order: NonNullable<DataTableProps<TimetableTrip>['order']>
  onRoute: (id: string) => void
  /** What an exported file is called. */
  onName: (name: string) => void
}
const ALL = 'all'
const NO_TRIPS = 'No trips that day'

export function TimetableTable({ layer, opened, chosen, isFiltering, order, onRoute, onName }: TimetableTableProps) {
  const { fileId, dates } = layer.source
  const [routeId, setRouteId] = useState(chosen ?? opened.routes[0]?.id ?? '')
  useEffect(() => { if (chosen) setRouteId(chosen) }, [chosen])
  const [day, setDay] = useState<DayType>(store.get().study.day)
  const [way, setWay] = useState('')
  const [pattern, setPattern] = useState<number | null>(null)
  const [stops, setStops] = useState<StopsShown>('timepoints')
  const [lines, setLines] = useState<string[]>([])
  const [answer, setAnswer] = useState<{ asked: string; found: Timetable | null; hasFailed?: boolean } | null>(null)
  const date = dates[day]
  const asked = `${fileId} ${date} ${routeId}`
  useEffect(() => {
    setPattern(null)
    setLines([])
    if (!date || !routeId) return setAnswer({ asked, found: { ways: [], hasTimepoints: false } })
    const stop = new AbortController()
    run('feedTimetable', { fileId, date, routeId }, { signal: stop.signal, slot: 'feedTimetable' })
      .then((found) => setAnswer({ asked, found }))
      .catch((error: unknown) => { if (!isCanceled(error)) { console.error(error); setAnswer({ asked, found: null, hasFailed: true }) } })
    return () => stop.abort()
  }, [asked])
  const found = answer?.asked === asked ? answer.found : null
  const own = found?.ways.find(({ id }) => id === way) ?? found?.ways[0]
  const { columns, rows } = useMemo(() => (found ? timetableColumns(found, own?.id ?? '', pattern, stops) : { columns: [], rows: [] }), [found, own, pattern, stops])
  const route = opened.routes.find(({ id }) => id === routeId)
  const nameOfWay = (at: number) => { const { headsign, stops: some } = found!.ways[at]!; return headsign || `To ${some.at(-1)?.name ?? ''}` }
  const name = [route && titleOf(route), own && nameOfWay(found!.ways.indexOf(own)), DAYS.find(({ value }) => value === day)?.label].filter(Boolean).join(', ')
  useEffect(() => { onName(name) }, [name])
  return (
    <div className="trip-table">
      <div className="trip-table-bar">
        <SelectField hideLabel label="Transit route" options={opened.routes.map((one) => ({ value: one.id, label: titleOf(one) }))} value={routeId} onChange={(id) => { setRouteId(id); onRoute(id) }} />
        <SelectField hideLabel label="Day" options={DAYS} value={day} onChange={setDay} />
        {found && found.ways.length > 1 && <SelectField hideLabel label="Direction" options={found.ways.map(({ id }, i) => ({ value: id, label: nameOfWay(i) }))} value={own!.id} onChange={(id) => { setWay(id); setPattern(null); setLines([]) }} />}
        {own && own.patterns.length > 1 && <SelectField hideLabel label="Pattern" options={[{ value: ALL, label: 'All patterns' }, ...own.patterns.map(({ stops: some, trips }, i) => ({ value: String(i), label: `${own.stops[some[0]!]!.name} to ${own.stops[some.at(-1)!]!.name}, ${trips} ${trips === 1 ? 'trip' : 'trips'}` }))]} value={pattern === null ? ALL : String(pattern)} onChange={(value) => { setPattern(value === ALL ? null : Number(value)); setLines([]) }} />}
        {found?.hasTimepoints && <SelectField hideLabel label="Stops" options={[{ value: 'timepoints', label: 'Timepoints' }, { value: 'all', label: 'All stops' }]} value={stops} onChange={setStops} />}
      </div>
      <div className="trip-table-rows">
        {answer?.asked !== asked ? <div className="c-section"><Progress label="Loading" share={null} /></div>
          : !found ? <FeedFailed layer={layer} />
            : !rows.length ? <p className="trip-table-none">{NO_TRIPS}</p>
              : <DataTable<TimetableTrip> key={`${asked} ${own!.id} ${pattern} ${stops}`} label={name} isFiltering={isFiltering} columns={columns} rows={rows} order={order} rowId={({ id }) => id} selected={lines} onSelect={setLines} />}
      </div>
    </div>
  )
}
