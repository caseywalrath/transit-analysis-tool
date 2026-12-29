// The rows and columns for what is in a transit feed, and for riders anywhere.
import type { OpenedFeed } from '../../feeds.ts'
import type { FeedFigures } from '../../engines/gtfs/figures.ts'
import type { Weekday } from '../../engines/standards.ts'
import { adaOf, setAda } from '../../project/ada.ts'
import { linkedCosts } from '../../project/costing.ts'
import { membershipOf, replacedIn, routeKey, setMembership, stopKey, type FeedLayer } from '../../project/routes.ts'
import { ridersOf, setRiders } from '../../project/riders.ts'
import type { AdaStatus, Membership, Mode, Project } from '../../project/types.ts'
import { store } from '../../session.ts'
import { judge, setStandard } from '../../project/standards.ts'
import { DAYS } from '../days.ts'
import { MODES } from '../details/modes.ts'
import { ADA_OPTIONS } from '../details/ada.ts'
import { FEED_NETWORK_OPTIONS } from '../details/networks.ts'
import type { Cell, Column } from './tableModel.ts'

export type Write = (draft: Project, id: string, value: Cell) => void
export type Writable<R> = Column<R> & { write?: Write }

/** With average boardings by type of day, which can be typed or pasted: at the end, or next to the names once there are any. */
export function withRiders<R extends { id: string }>(project: Project, rows: readonly { id: string }[], names: Writable<R>[], others: Writable<R>[], keyOf?: (id: string) => string): Writable<R>[] {
  const riders = ridersColumns<R>(project, keyOf)
  return rows.some(({ id }) => ridersOf(project, keyOf ? keyOf(id) : id)) ? [...names, ...riders, ...others] : [...names, ...others, ...riders]
}
const ridersColumns = <R extends { id: string }>(project: Project, keyOf: (id: string) => string = (id) => id): Writable<R>[] => DAYS.map(({ value: day, label }) => {
  const write: Write = (draft, id, value) => setRiders(draft, keyOf(id), day, value === null || value === '' ? null : Number(value))
  return {
    id: `${day}Riders`, label: `${label} boardings/day`, decimals: 0, value: ({ id }) => ridersOf(project, keyOf(id))?.[day] ?? null,
    edit: { kind: 'number', min: 0, optional: true }, write,
    onEdit: (rows, value) => store.edit('Set riders', (draft) => { for (const { id } of rows) write(draft, id, value) }),
  }
})

/** The class of each transit route and what it falls short of, once the project has standards. */
export function classColumns<R extends { id: string }>(project: Project, weekdayOf: (id: string) => (Omit<Weekday, 'riders'> & { mode: Mode }) | null, keyOf: (id: string) => string = (id) => id): Writable<R>[] {
  const { standards = [] } = project.study
  if (!standards.length) return []
  const judged = ({ id }: R) => { const [weekday, riders] = [weekdayOf(id), ridersOf(project, keyOf(id))?.weekday]; return weekday && judge(project, keyOf(id), { ...weekday, ...(riders !== undefined && { riders }) }, weekday.mode) }
  const write: Write = (draft, id, value) => setStandard(draft, keyOf(id), value === null || value === '' ? null : String(value))
  return [
    {
      id: 'class', label: 'Class', width: 120, value: (row) => judged(row)?.standard.id ?? null, edit: { kind: 'choice', options: standards.map(({ id, name }) => ({ value: id, label: name })) }, write,
      onEdit: (rows, value) => store.edit('Set class', (draft) => { for (const { id } of rows) write(draft, id, value) }),
    },
    { id: 'below', label: 'Below standard', width: 170, isList: true, value: (row) => judged(row)?.missed.join(', ') ?? null },
  ]
}

export interface FeedRow { id: string; key: string; at: number }
interface FeedTable { columns: Writable<FeedRow>[]; rows: FeedRow[] }
const round = (value: number | undefined | null, digits = 0) => (value == null ? null : Number(value.toFixed(digits)))

export function feedRoutesTable(project: Project, layer: FeedLayer, feed: OpenedFeed, figures: FeedFigures | null): FeedTable {
  const of = (id: string) => figures?.routes[id]
  const linked = linkedCosts(project, [layer.id]).linked?.[layer.id]
  const replaced = new Set(replacedIn(project, layer.id))
  const setNetwork: Write = (draft, id, value) => { if (!replaced.has(id)) setMembership(draft, routeKey(layer.id, id), value === 'none' ? null : value as Membership) }
  const writeAda: Write = (draft, id, value) => { const at = feed.routeAt.get(id); if (at !== undefined) setAda(draft, routeKey(layer.id, id), feed.routes[at]!.mode, value as AdaStatus) }
  const rows = feed.routes.map(({ id }, at) => ({ id, key: routeKey(layer.id, id), at }))
  return {
    rows,
    columns: withRiders<FeedRow>(project, rows, [
      { id: 'number', label: 'Number', width: 90, value: ({ at }) => feed.routes[at]!.number },
      { id: 'name', label: 'Name', width: 220, value: ({ at }) => feed.routes[at]!.name },
      { id: 'mode', label: 'Mode', width: 110, value: ({ at }) => MODES.find(({ value }) => value === feed.routes[at]!.mode)!.label },
      {
        id: 'network', label: 'Network', width: 170, value: ({ key }) => membershipOf(project, key) ?? 'none', edit: { kind: 'choice', options: FEED_NETWORK_OPTIONS }, write: setNetwork,
        // One that is replaced is where its copies are not.
        canEdit: ({ id }) => !replaced.has(id), onEdit: (some, value) => store.edit('Set network', (draft) => { for (const { id } of some) setNetwork(draft, id, value) }),
      },
      {
        id: 'ada', label: 'ADA paratransit', width: 140, value: ({ key, at }) => adaOf(project, key, feed.routes[at]!.mode), edit: { kind: 'choice', options: ADA_OPTIONS }, write: writeAda,
        // One whose copies are in every network counts nowhere.
        canEdit: ({ key }) => membershipOf(project, key) !== null, onEdit: (some, value) => store.edit('Set ADA paratransit', (draft) => { for (const { id } of some) writeAda(draft, id, value) }),
      },
    ], [
      ...DAYS.map(({ value: day, label }): Column<FeedRow> => ({ id: `${day}Trips`, label: `${label} trips`, decimals: 0, value: ({ id }) => of(id)?.trips[day] ?? null })),
      { id: 'every', label: 'Weekday every (min)', width: 150, decimals: 0, value: ({ id }) => round(of(id)?.every.weekday) },
      { id: 'run', label: 'Run time (min)', decimals: 0, value: ({ id }) => round(of(id)?.runMinutes) },
      { id: 'length', label: 'Length (mi)', decimals: 2, value: ({ id }) => round(of(id)?.miles, 2) },
      ...classColumns<FeedRow>(project, (id) => { const one = of(id); return one ? { bands: one.bands.weekday, hours: linked?.routes[id]?.days.weekday?.hours ?? figures!.hours[id] ?? 0, mode: feed.routes[feed.routeAt.get(id)!]!.mode } : null }, (id) => routeKey(layer.id, id)),
    ], (id) => routeKey(layer.id, id)),
  }
}
export function feedStopsTable(project: Project, layer: FeedLayer, feed: OpenedFeed, figures: FeedFigures | null): FeedTable {
  const names = feed.routes.map(({ number, name }) => number || name)
  const rows = feed.stops.map(({ id }, at) => ({ id, key: stopKey(layer.id, id), at }))
  return {
    rows,
    columns: withRiders<FeedRow>(project, rows, [
      { id: 'name', label: 'Name', width: 260, value: ({ at }) => feed.stops[at]!.name },
      { id: 'code', label: 'Stop code', width: 90, value: ({ at }) => feed.stops[at]!.code },
      { id: 'routes', label: 'Transit routes', width: 160, isList: true, value: ({ at }) => feed.stops[at]!.routes.map((route) => names[route]).join(', ') },
    ], [
      ...DAYS.map(({ value: day, label }): Column<FeedRow> => ({ id: `${day}Trips`, label: `${label} trips`, decimals: 0, value: ({ id }) => figures?.stops[id]?.[day] ?? null })),
    ], (id) => stopKey(layer.id, id)),
  }
}
