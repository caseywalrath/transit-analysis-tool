// The rows and columns behind a result.
import { frequencyOf, FREQUENCIES, SHADES } from '../../analyses/shades.ts'
import { SUPPORTED } from '../../engines/demand.ts'
import { EDGES } from '../../engines/frequency.ts'
import { HEXAGON_ACRES, middleOf } from '../../engines/hexagons.ts'
import type { Figure } from '../../engines/people.ts'
import { FIGURES, figureOf, type FigureKind, type Profile } from '../../engines/profile.ts'
import { routeShown, routesMeant, stopShown, titleOf } from '../../feeds.ts'
import { itemOf, nameOf } from '../../project/items.ts'
import { riddenInAll, riddenOn, ridersOf, type Ridden } from '../../project/riders.ts'
import type { AreaProfileResult, CostResult, CoverageResult, DayType, DemandResult, FrequencyResult, LngLat, Project, Reached, ReachResult, Result, RouteCostFigures, RouteKey, RouteScoresResult, StopsResult, TimesResult } from '../../project/types.ts'
import { DAYS } from '../days.ts'
import { timeLabel } from '../schedule/times.ts'
import type { Cell, Column } from '../table/tableModel.ts'

export interface Line { id: string }
export interface ResultTable {
  label: string
  columns: Column<Line>[]
  rows: Line[]
  total?: Record<string, Cell>
  /** Only in a file. */
  more: Column<Line>[]
  /** Each row is a shape on the map, in the same order. */
  isShapes?: boolean
}

const round = (value: number | null | undefined, digits = 0): number | null => (value == null ? null : Number(value.toFixed(digits)))
/** What anything a result names is called, drawn or in a feed. */
export function nameByKey(project: Project, key: string): string {
  const item = itemOf(project, key)
  if (item) return nameOf(item)
  const route = routeShown(project, key)
  return route ? titleOf(route) : stopShown(project, key)?.name ?? ''
}
const nameColumn = (project: Project): Column<Line> => ({ id: 'name', label: 'Name', width: 220, value: ({ id }) => nameByKey(project, id) })
/** The number and name of transit routes, and those of `found` in the order of the list. */
function routeRows(project: Project, routes: CoverageResult['inputs']['routes'], found: Record<RouteKey, unknown>): { columns: Column<Line>[]; rows: Line[] } {
  const shown = new Map(routesMeant(project, routes).filter(({ key }) => key in found).map((route) => [route.key, route]))
  return {
    columns: [
      { id: 'number', label: 'Number', width: 90, value: ({ id }) => shown.get(id)?.number ?? '' },
      { id: 'name', label: 'Name', width: 220, value: ({ id }) => shown.get(id)?.name ?? '' },
    ],
    rows: [...shown.keys()].map((id) => ({ id })),
  }
}

function coverageTable(project: Project, result: CoverageResult): ResultTable {
  const { routes: found, near } = result.output!
  const all = near.at(-1)!
  const { columns, rows } = routeRows(project, result.inputs.routes, found)
  const number = (id: string, label: string, value: (one: (typeof found)[RouteKey]) => number | null, width?: number): Column<Line> => ({ id, label, width, decimals: 0, value: (row) => (found[row.id] ? value(found[row.id]!) : null) })
  return {
    label: 'Transit routes',
    columns: [
      ...columns,
      number('every', 'Every (min)', ({ every }) => round(every)),
      number('residents', 'Residents', ({ residents }) => round(residents.value)),
      number('jobs', 'Jobs', ({ jobs }) => round(jobs.value)),
      number('alone', 'Residents near no other', ({ alone }) => round(alone), 180),
    ],
    rows,
    total: { number: 'All', residents: round(all.residents.value), jobs: round(all.jobs.value) },
    more: [],
  }
}

/** Who is near transit at least as frequent as each class. */
function groupsTable({ output }: CoverageResult): ResultTable {
  const { near, whole, groups } = output!
  const counted = (['residents', 'jobs'] as const).map((id) => ({ id, label: id === 'jobs' ? 'Jobs' : 'Residents', near: near.map((one) => one[id].value), whole: whole?.[id].value ?? null }))
  const { rows, of } = rowsOf([...counted, ...groups.map(({ id, ...one }) => ({ id, label: figureOf(id).label, ...one }))])
  const last = near.length - 1
  return {
    label: 'Groups',
    columns: [
      of('group', 'Group', ({ label }) => label, { width: 160 }),
      ...near.map((_, at) => of(`near${at}`, at < last ? `Every ${EDGES[at]} min or better` : 'Near', (one) => round(one.near[at]), { ...number, width: at < last ? 170 : 110 })),
      ...(whole ? [of('whole', 'All', (one) => round(one.whole), number), of('share', 'Near (%)', (one) => (one.whole ? round(((one.near[last] ?? 0) / one.whole) * 100, 1) : null), { decimals: 1 })] : []),
    ],
    rows, more: [],
  }
}

function frequencyTable(project: Project, { output }: FrequencyResult): ResultTable {
  const { rows, of } = rowsOf(output!.streets)
  return {
    label: 'Streets',
    columns: [
      of('routes', 'Transit routes', ({ routes }) => routes.map((key) => routeShown(project, key)?.number || nameByKey(project, key)).join(', '), { width: 220, isList: true }),
      of('every', 'Every (min)', ({ every }) => every, number),
      of('miles', 'Miles', ({ miles }) => round(miles, 1), { decimals: 1 }),
    ],
    rows, more: [], isShapes: true,
  }
}

function reachTable(project: Project, result: ReachResult): ResultTable {
  const { times, each } = result.output!
  const ids = result.inputs.ids.filter((id) => each[id])
  const count = (figure: Figure) => round(figure.value)
  const parts: { key: string; label: string; of: (one: Reached) => number | null; decimals: number }[] = [
    { key: 'residents', label: 'Residents', of: ({ residents }) => count(residents), decimals: 0 },
    { key: 'jobs', label: 'Jobs', of: ({ jobs }) => count(jobs), decimals: 0 },
    { key: 'sqMi', label: 'Sq mi', of: ({ sqMi }) => round(sqMi, 2), decimals: 2 },
  ]
  const cells = times.flatMap(({ minutes }, at) => parts.map((part) => ({ ...part, at, id: `${part.key}${minutes}`, label: `${part.label}, ${minutes} min` })))
  return {
    label: 'Places',
    columns: [nameColumn(project), ...cells.map(({ id, label, of, at, decimals }): Column<Line> => ({ id, label, decimals, value: (row) => { const one = each[row.id]?.[at]; return one ? of(one) : null } }))],
    rows: ids.map((id) => ({ id })),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(cells.map(({ id, of, at }) => [id, of(times[at]!)])) } }),
    more: [],
  }
}

const UNITS: Partial<Record<FigureKind['unit'], string>> = { percent: ' (%)', dollars: ' ($)', sqMi: ' (sq mi)' }
const digitsOf = ({ unit }: FigureKind) => (unit === 'percent' ? 1 : unit === 'sqMi' ? 2 : 0)
function profileTable(project: Project, result: AreaProfileResult): ResultTable {
  const { total, each } = result.output!
  const ids = result.inputs.ids.filter((id) => each[id])
  const known = FIGURES.filter(({ id }) => total[id] && total[id].value !== null)
  const of = (profile: Profile | undefined, id: string, part: 'value' | 'margin', digits: number) => round(profile?.[id]?.[part], digits)
  return {
    label: 'Places',
    columns: [nameColumn(project), ...known.map((figure): Column<Line> => ({ id: figure.id, label: `${figure.label}${UNITS[figure.unit] ?? ''}`, width: 150, decimals: digitsOf(figure), value: (row) => of(each[row.id], figure.id, 'value', digitsOf(figure)) }))],
    rows: ids.map((id) => ({ id })),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(known.flatMap((figure) => [[figure.id, of(total, figure.id, 'value', digitsOf(figure))], [`${figure.id}±`, of(total, figure.id, 'margin', digitsOf(figure))]])) } }),
    more: known.filter(({ id }) => total[id]!.margin !== undefined).map((figure): Column<Line> => ({ id: `${figure.id}±`, label: `${figure.label} ±`, value: (row) => of(each[row.id], figure.id, 'margin', digitsOf(figure)) })),
  }
}

/** Riders of each transit route on the days with a count, and of all of them. */
export function riddenBy(project: Project, { inputs: { routes }, output }: CostResult): { each: Map<RouteKey, Ridden | null>; all: Ridden | null } {
  const each = new Map(routesMeant(project, routes).flatMap(({ key }) => {
    const figures = output?.routes[key]
    return figures ? [[key, riddenOn(figures, ridersOf(project, key), project.study.cost.days)] as const] : []
  }))
  return { each, all: riddenInAll([...each.values()]) }
}
export const RATIOS: { id: string; label: string; of: (one: Ridden) => number | null; digits: number }[] = [
  { id: 'perHour', label: 'Riders per revenue hour', of: ({ riders, hours }) => (hours ? riders / hours : null), digits: 1 },
  { id: 'perTrip', label: 'Riders per trip', of: ({ riders, trips }) => (trips ? riders / trips : null), digits: 1 },
  { id: 'costPerRider', label: 'Cost per rider', of: ({ riders, cost }) => (riders ? cost / riders : null), digits: 2 },
]
/** How vehicles were counted. Goes with every file. */
export const VEHICLES = { drawn: 'Cycle time ÷ frequency', feed: 'Vehicles out at once' }

const PER_DAY: { id: 'trips' | 'hours' | 'cost'; label: string }[] = [{ id: 'trips', label: 'trips' }, { id: 'hours', label: 'revenue hours' }, { id: 'cost', label: 'cost ($)' }]
function costTable(project: Project, result: CostResult): ResultTable {
  const { routes: found, ...all } = result.output!
  const { columns, rows } = routeRows(project, result.inputs.routes, found)
  const { each, all: ridden } = riddenBy(project, result)
  type Of = (one: RouteCostFigures) => number | null
  const days = DAYS.filter(({ value }) => all.days[value])
  const figures: { id: string; label: string; of: Of; digits: number }[] = [
    { id: 'cost', label: 'Cost per year ($)', of: ({ year }) => year.cost, digits: 0 },
    { id: 'hours', label: 'Revenue hours per year', of: ({ year }) => year.hours, digits: 0 },
    { id: 'trips', label: 'Trips per year', of: ({ year }) => year.trips, digits: 0 },
    { id: 'vehicles', label: 'Vehicles', of: ({ vehicles }) => vehicles, digits: 0 },
    ...days.flatMap(({ value: day, label }) => PER_DAY.map(({ id, label: what }) => ({ id: `${day}${id}`, label: `${label} ${what}`, of: (({ days: { [day]: one } }) => one?.[id] ?? null) as Of, digits: id === 'hours' ? 1 : 0 }))),
  ]
  return {
    label: 'Transit routes',
    columns: [
      ...columns,
      ...figures.map(({ id, label, of, digits }): Column<Line> => ({ id, label, width: 180, decimals: digits, value: (row) => (found[row.id] ? round(of(found[row.id]!), digits) : null) })),
      { id: 'every', label: 'Weekday midday every (min)', width: 190, decimals: 0, value: (row) => round(found[row.id]?.every ?? null) },
      ...(ridden ? RATIOS.map(({ id, label, of, digits }): Column<Line> => ({ id, label: id === 'costPerRider' ? `${label} ($)` : label, width: 150, decimals: digits, value: (row) => { const one = each.get(row.id); return one ? round(of(one), digits) : null } })) : []),
    ],
    rows,
    total: { number: 'All', ...Object.fromEntries(figures.map(({ id, of, digits }) => [id, round(of(all), digits)])), ...(ridden && Object.fromEntries(RATIOS.map(({ id, of, digits }) => [id, round(of(ridden), digits)]))) },
    more: [{ id: 'method', label: 'Vehicles counted by', value: ({ id }) => (project.transitRoutes[id] ? VEHICLES.drawn : VEHICLES.feed) }],
  }
}

function stopsTable(project: Project, result: StopsResult): ResultTable {
  const found = new Map(result.output!.stops.map((stop) => [stop.key, stop]))
  const day: DayType = result.inputs.day ?? project.study.day
  const numbers = new Map(routesMeant(project, result.inputs.routes).map(({ key, number, name }) => [key, number || name]))
  const of = (id: string, label: string, value: (one: NonNullable<ReturnType<(typeof found)['get']>>) => Cell, more: Partial<Column<Line>> = {}): Column<Line> => ({ id, label, ...more, value: (row) => value(found.get(row.id)!) })
  const riders = [...found.keys()].some((key) => ridersOf(project, key)?.[day] !== undefined)
  return {
    label: 'Stops',
    columns: [
      nameColumn(project),
      { id: 'code', label: 'Stop code', width: 90, value: ({ id }) => stopShown(project, id)?.code ?? '' },
      of('routes', 'Transit routes', ({ routes }) => routes.map((key) => numbers.get(key)).filter(Boolean).join(', '), { width: 160, isList: true }),
      of('trips', 'Trips', ({ trips }) => trips, { decimals: 0 }),
      of('every', 'Every (min)', ({ every }) => round(every), { decimals: 0 }),
      ...(riders ? [of('riders', 'Riders', ({ key }) => ridersOf(project, key)?.[day] ?? null, { decimals: 0 })] : []),
      of('next', 'Next stop (ft)', ({ next }) => next, { decimals: 0 }),
      of('into', 'Combine with', ({ into }) => (into ? nameByKey(project, into) : ''), { width: 220 }),
    ],
    rows: [...found.keys()].map((id) => ({ id })),
    more: [], isShapes: true,
  }
}
function waitsTable(project: Project, result: StopsResult): ResultTable {
  const waits = result.output!.waits!
  const of = (id: string, label: string, value: (one: (typeof waits)[number]) => Cell, more: Partial<Column<Line>> = {}): Column<Line> => ({ id, label, ...more, value: (row) => value(waits[Number(row.id)]!) })
  const end = ({ route, way }: (typeof waits)[number]['from']) => [nameByKey(project, route), way].filter(Boolean).join(', ')
  return {
    label: 'Transfers',
    columns: [
      of('from', 'From', ({ from }) => end(from), { width: 240 }),
      of('to', 'To', ({ to }) => end(to), { width: 240 }),
      of('usual', 'Median wait (min)', ({ usual }) => usual, { decimals: 1 }),
      of('shortest', 'Shortest (min)', ({ shortest }) => shortest, { decimals: 1 }),
      of('longest', 'Longest (min)', ({ longest }) => longest, { decimals: 1 }),
      of('changes', 'Arrivals', ({ changes }) => changes, { decimals: 0 }),
    ],
    rows: waits.map((_, i) => ({ id: String(i) })),
    more: [],
  }
}

/** Rows by their place in a list. */
const rowsOf = <One,>(all: readonly One[]) => ({
  rows: all.map((_, i) => ({ id: String(i) })),
  of: (id: string, label: string, value: (one: One, at: number) => Cell, more: Partial<Column<Line>> = {}): Column<Line> => ({ id, label, ...more, value: (row) => value(all[Number(row.id)]!, Number(row.id)) }),
})
/** Where the middle of each hexagon is. */
const middles = (grid: LngLat, hexagons: readonly { id: number }[]): Column<Line>[] =>
  [['latitude', 1], ['longitude', 0]].map(([id, axis]) => ({ id: id as string, label: id === 'latitude' ? 'Latitude' : 'Longitude', value: (row) => round(middleOf(grid, hexagons[Number(row.id)]!.id)[axis as 0 | 1], 5) }))
const number = { decimals: 0 }

function demandTable({ output }: DemandResult): ResultTable {
  const { grid, hexagons } = output!
  const { rows, of } = rowsOf(hexagons)
  const counts = SHADES.filter((shade) => shade.of && shade.id !== 'demand')
  const demand = SHADES.find(({ id }) => id === 'demand')!
  return {
    label: 'Hexagons',
    columns: [
      of('rank', 'Rank', (_, at) => at + 1, { ...number, width: 80 }),
      of('demand', 'Demand per acre', (one) => round(demand.of!(one) / HEXAGON_ACRES, 1), { decimals: 1, width: 140 }),
      of('supported', 'Supported frequency', (one) => FREQUENCIES[frequencyOf(one)]!, { width: 160 }),
      ...counts.map((shade) => of(shade.id, shade.label, (one) => round(shade.of!(one)), { ...number, width: 150 })),
    ],
    rows, more: middles(grid, hexagons), isShapes: true,
    total: { rank: 'All', ...Object.fromEntries(counts.map((shade) => [shade.id, round(hexagons.reduce((sum, one) => sum + shade.of!(one), 0))])) },
  }
}

function scoresTable(project: Project, { output }: RouteScoresResult): ResultTable {
  const { rows, of } = rowsOf(output!.routes)
  const share = (value: number | null) => round(value === null ? null : value * 100)
  const time = (value: number | null) => (value === null ? '' : timeLabel(Math.round(value)))
  return {
    label: 'Transit routes',
    columns: [
      of('rank', 'Rank', ({ score }, at) => (score === null ? null : at + 1), { ...number, width: 80 }),
      of('number', 'Number', ({ key }) => routeShown(project, key)?.number ?? '', { width: 90 }),
      of('name', 'Name', ({ key }) => routeShown(project, key)?.name ?? nameByKey(project, key), { width: 220 }),
      of('score', 'Score', ({ score }) => score, number),
      of('demand', 'Demand per acre', ({ demand }) => round(demand, 1), { decimals: 1, width: 140 }),
      of('every', 'Every (min)', ({ every }) => round(every), number),
      of('supported', 'Supported every (min)', ({ supports }) => SUPPORTED[supports]?.every ?? null, { ...number, width: 160 }),
      of('from', 'First trip', ({ from }) => time(from), { width: 100 }),
      of('to', 'Last trip', ({ to }) => time(to), { width: 100 }),
      of('trips', 'Trips', ({ trips }) => trips, number),
      of('both', 'Both ways (%)', ({ both }) => share(both), number),
      of('direct', 'Directness (%)', ({ direct }) => share(direct), number),
      of('mph', 'Speed (mph)', ({ mph }) => mph, { decimals: 1 }),
      of('residents', 'Residents', ({ residents }) => residents, number),
      of('jobs', 'Jobs', ({ jobs }) => jobs, number),
    ],
    rows, more: [], isShapes: true,
  }
}

function timesTable(project: Project, { inputs, output }: TimesResult): ResultTable {
  const { pairs, grid, hexagons } = output!
  if (inputs.measure !== 'between') {
    const { rows, of } = rowsOf(hexagons)
    const label = inputs.measure === 'jobs' ? `Jobs within ${inputs.minutes} min` : 'Minutes'
    return { label: 'Hexagons', columns: [of('value', label, ({ value }) => value, { ...number, width: 160 }), of('residents', 'Residents', ({ residents }) => residents, number)], rows, more: middles(grid, hexagons), isShapes: true }
  }
  const { rows, of } = rowsOf(pairs)
  const minutes = (id: 'walk' | 'wait' | 'ride', label: string) => of(id, label, (one) => (one.minutes === null ? null : one[id]), { decimals: 1 })
  return {
    label: 'Trips',
    columns: [
      of('from', 'From', ({ from }) => nameByKey(project, from), { width: 220 }),
      of('to', 'To', ({ to }) => nameByKey(project, to), { width: 220 }),
      of('minutes', 'Minutes', ({ minutes: all }) => all, { decimals: 1 }),
      minutes('walk', 'Walk'), minutes('wait', 'Wait'), minutes('ride', 'Ride'),
      of('transfers', 'Transfers', (one) => (one.minutes === null || !one.ride ? null : one.transfers), number),
    ],
    rows, more: [],
  }
}

/** None until there is an answer. */
export function resultTables(project: Project, result: Result): ResultTable[] {
  if (!result.output) return []
  switch (result.kind) {
    case 'coverage': return [coverageTable(project, result), groupsTable(result)]
    case 'frequency': return [frequencyTable(project, result)]
    case 'reach': return [reachTable(project, result)]
    case 'areaProfile': return [profileTable(project, result)]
    case 'demand': return [demandTable(result)]
    case 'routeScores': return [scoresTable(project, result)]
    case 'times': return [timesTable(project, result)]
    case 'cost': return [costTable(project, result)]
    case 'stops': return [stopsTable(project, result), ...(result.output.waits?.length ? [waitsTable(project, result)] : [])]
  }
}
