// The rows and columns behind a result.
import { segmentsShown, type segmentsIn } from '../../project/reached.ts'
import { densityOf, peoplePerAcre, RATED, ratingOf, SHADES } from '../../analyses/shades.ts'
import { RATINGS } from '../../engines/demand.ts'
import { SPACINGS, spacingOf } from '../../analyses/stopShades.ts'
import { DAY_TYPES } from '../../engines/schedule.ts'
import { middleOf } from '../../engines/hexagons.ts'
import { CHANGES_OF_TRIP, togetherIn as commutesIn } from '../../engines/connected.ts'
import { FEWEST, jobsText, partOf, roundJobs, shareOf, twoDigits } from '../../engines/flows.ts'
import type { Figure } from '../../engines/people.ts'
import { FIGURES, figureOf, type FigureKind, type Profile } from '../../engines/profile.ts'
import { percentChange, statusOf, type RouteGroup, type RoutePair, type Status } from '../../engines/routePairs.ts'
import { accessRatio, judged } from '../../engines/serviceEquity.ts'
import { pairsGrouped, routeShown, routesMeant, setPair, stopShown, titleOf, type PairMeant } from '../../feeds.ts'
import { togetherIn, zoneOf } from '../../project/geography.ts'
import { asAnswered } from '../../project/asAnswered.ts'
import { CHANGED, demandPairs, equityPairs, isCompared, nearLabels, timesPairs } from '../../project/changes.ts'
import { HOW_OFTEN, levelsOf } from '../../project/serviceLevels.ts'
import { changeOf, GROUP_NAMES, limitText, majorText, policyOf, runsTogether } from '../../project/equity.ts'
import { itemOf, nameOf } from '../../project/items.ts'
import { ENDS } from './flowWords.ts'
import { hasAreas } from '../../project/journeys.ts'
import { arrowTo, CHANGE_NAMES, isConnections, isRidden, linesOf, mappedFlows, payOf, sideOf, tripKinds } from '../../project/flows.ts'
import { dayShown, mappedMicrotransit, serviceFor, sharingOf } from '../../project/microtransit.ts'
import { changeIn, figureShown, isWorked, periodsOf, periodsShown, totalIn } from '../../project/overTime.ts'
import { adaSides } from '../../project/ada.ts'
import { mappedParatransit, whoIn, whoLabel } from '../../project/paratransit.ts'
import { changeShown, NO_TRANSFER } from '../../project/transfers.ts'
import { hasOwnAreas, placesOf } from '../../project/travelshed.ts'
import { boardingsAt, riddenInAll, riddenOn, ridersOf, type Ridden } from '../../project/riders.ts'
import type { AdaArea, AdaAreaResult, AdaRoute, AreaProfileResult, ComminglingResult, CommuteFlows, Connections, CorridorWay, CostResult, CoverageResult, DayType, DemandResult, EquityGroup, EquityResult, FlowsResult, FrequencyResult, Id, LngLat, MicrotransitResult, NetworkCost, OverTime, ParatransitResult, Project, Reached, ReachResult, Result, RidershipResult, RouteCostFigures, RouteKey, RouteReachResult, RouteService, RoutesChosen, ServiceFigures, StopKey, ServiceMeasure, RouteCrossing, StopsResult, TimesResult, TransferPlace, TransfersFound, WaitEnd, TravelSpread, TravelTime } from '../../project/types.ts'
import { hasTwoNetworks } from '../../project/routes.ts'
import { comparedRunTime, countOf, ridersFor, ridersInAll, roughly, SCENARIOS, type RiderEstimate } from '../../ridership.ts'
import { store } from '../../session.ts'
import { costColumn } from '../costWords.ts'
import type { AdaMoment } from '../../data/adaArea.ts'
import type { TimesByDay } from '../../timeline.ts'
import { DAY_NAMES, DAYS } from '../days.ts'
import { ADA_OPTIONS } from '../details/ada.ts'
import { timeLabel } from '../schedule/times.ts'
import type { Cell, Column } from '../table/tableModel.ts'
import { CASES, ZONE_ROWS } from './microtransitRows.ts'
import { SHARING_ROWS } from './comminglingRows.ts'
import { AREA_ROWS, casesNamed, changeRows, PARATRANSIT_ROWS, perResident } from './paratransitRows.ts'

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
  /** The arrow on the map of each row, which stands out while the pointer is on the row. */
  arrowOf?: (row: number) => number | undefined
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
function routeRows(project: Project, routes: RoutesChosen, found: Record<RouteKey, unknown>): { columns: Column<Line>[]; rows: Line[] } {
  const shown = new Map(routesMeant(project, routes).filter(({ key }) => key in found).map((route) => [route.key, route]))
  return {
    columns: [
      { id: 'number', label: 'Number', width: 90, value: ({ id }) => shown.get(id)?.number ?? '' },
      { id: 'name', label: 'Name', width: 220, value: ({ id }) => shown.get(id)?.name ?? '' },
    ],
    rows: [...shown.keys()].map((id) => ({ id })),
  }
}

// ---- Two networks ----

const STATUSES: Record<Status, string> = { new: 'New', discontinued: 'Discontinued', changed: 'Changed', same: 'Same' }
/** One figure of both, and what changed. */
const beforeAfter = (id: string, label: string, value: (row: Line, side: 'before' | 'after') => number | null, digits = 0, width?: number, [was, is] = ['existing', 'proposed']): Column<Line>[] => {
  const column = (part: string, get: (row: Line) => number | null): Column<Line> => ({ id: `${id}${part}`, label: `${label}, ${part}`, width, decimals: digits, value: (row) => round(get(row), digits) })
  return [
    column(was, (row) => value(row, 'before')), column(is, (row) => value(row, 'after')),
    column('change', (row) => { const [before, after] = [value(row, 'before'), value(row, 'after')]; return before === null || after === null ? null : after - before }),
  ]
}
const totalOf = (id: string, before: number | null, after: number | null, digits = 0): Record<string, Cell> =>
  ({ [`${id}existing`]: round(before, digits), [`${id}proposed`]: round(after, digits), [`${id}change`]: before === null || after === null ? null : round(after - before, digits) })
export interface PairLine extends Line, PairMeant {}
interface PairRows<Found> { rows: PairLine[]; columns: Column<Line>[]; of: (row: Line, side: 'before' | 'after') => Found | null }
/**
 * The transit routes of both networks, each with the one it is a change of, which can be chosen. `alike` are the figures that say whether it
 * changed. With `together`, those that stand in for each other as a group have a row for the group as well, above their own.
 */
export function pairRows<Found>(project: Project, routes: RoutesChosen, before: Record<RouteKey, Found>, after: Record<RouteKey, Found>, alike: (one: Found) => (number | null)[], together?: (all: Found[]) => Found | null): PairRows<Found> {
  const rows = pairsGrouped(project, routes.routes).flatMap((pair): PairLine[] => ((!pair.group || together) && ((pair.existing && before[pair.existing]) || (pair.proposed && after[pair.proposed])) ? [{ ...pair, id: `${pair.group ? 'group|' : ''}${pair.existing ?? ''}|${pair.proposed ?? ''}` }] : []))
  const at = new Map(rows.map((row) => [row.id, row]))
  const pairOf = ({ id }: Line) => at.get(id)!
  const of = (row: Line, side: 'before' | 'after') => { 
    const { existing, proposed, group } = pairOf(row)
    const found = side === 'before' ? before : after
    if (group) return together!(group[side === 'before' ? 'existing' : 'proposed'].flatMap((key) => found[key] ?? []))
    const key = side === 'before' ? existing : proposed
    return (key && found[key]) || null
  }
  const status = (row: Line) => {
    const [was, is] = [of(row, 'before'), of(row, 'after')]
    return statusOf(pairOf(row), was && is ? alike(was).map((value, i) => [value, alike(is)[i]!] as const) : [])
  }
  return { rows, of, columns: pairColumns(project, pairOf, status) }
}
type Pair = Pick<RoutePair, 'existing' | 'proposed'> & { group?: RouteGroup | undefined }
/** "15 + 16", or by name without numbers. */
export const numbersOf = (project: Project, keys: readonly RouteKey[]): string => keys.flatMap((key) => { const route = routeShown(project, key); return route ? [route.number || route.name] : [] }).join(' + ')
export const groupName = ({ existing, proposed }: RouteGroup): string => `${proposed.length} in place of ${existing.length}`
/** What each is called, what became of it, and what it is a change of. */
function pairColumns(project: Project, pairOf: (row: Line) => Pair, status: (row: Line) => Status): Column<Line>[] {
  const shown = (row: Line) => { const { existing, proposed } = pairOf(row); return routeShown(project, proposed ?? existing!) }
  const olds = routesMeant(project, { routes: 'all', network: 'existing' }).map((route) => ({ value: route.key, label: titleOf(route) }))
  const isOld = new Set(olds.map(({ value }) => value))
  return [
    { id: 'number', label: 'Number', width: 90, value: (row) => { const { group } = pairOf(row); return group ? numbersOf(project, group.proposed) : shown(row)?.number ?? '' } },
    { id: 'name', label: 'Name', width: 220, value: (row) => { const { group } = pairOf(row); return group ? groupName(group) : shown(row)?.name ?? '' } },
    { id: 'status', label: 'Status', width: 110, value: (row) => STATUSES[status(row)] },
    {
      id: 'was', label: 'Change of', width: 220, value: (row) => { const { existing, proposed, group } = pairOf(row); return group ? numbersOf(project, group.existing) : proposed ? (existing && isOld.has(existing) ? existing : '') : null },
      edit: { kind: 'choice', options: [{ value: '', label: 'None' }, ...olds] }, canEdit: (row) => pairOf(row).proposed !== null && !pairOf(row).group,
      onEdit: (some, value) => store.edit('Set change of', (draft) => { for (const row of some) setPair(draft, pairOf(row).proposed!, value ? String(value) : null) }),
    },
  ]
}

/** How often a transit route runs at that time says nothing of the first trip or the days. */
const isOften = ({ metric = 'frequency' }: ServiceMeasure) => metric === 'frequency' || metric === 'standard'
function coverageChange(project: Project, { inputs, output }: CoverageResult): ResultTable {
  const { before, near, routes: after } = output!
  const { rows, columns, of } = pairRows(project, inputs, before!.routes, after, ({ every, residents }) => [every, residents.value])
  const [was, is] = [before!.near.at(-1)!, near.at(-1)!]
  return {
    label: 'Transit routes', rows,
    columns: [
      ...columns,
      ...(isOften(output!) ? beforeAfter('every', 'Every (min)', (row, side) => of(row, side)?.every ?? null, 0, 150) : []),
      ...beforeAfter('residents', 'Residents', (row, side) => of(row, side)?.residents.value ?? null, 0, 150),
      ...beforeAfter('jobs', 'Jobs', (row, side) => of(row, side)?.jobs.value ?? null),
      ...beforeAfter('alone', 'Residents near no other', (row, side) => of(row, side)?.alone ?? null, 0, 220),
    ],
    total: { number: 'All', ...totalOf('residents', was.residents.value, is.residents.value), ...totalOf('jobs', was.jobs.value, is.jobs.value) },
    more: [],
  }
}
/** Who is near transit at least as good as each class, in both. */
function groupsChange(result: CoverageResult): ResultTable {
  const { output } = result
  const before = output!.before!
  const counted = (['residents', 'jobs'] as const).map((id) => ({ label: id === 'jobs' ? 'Jobs' : 'Residents', before: before.near.map((one) => one[id].value), after: output!.near.map((one) => one[id].value) }))
  const all = [...counted, ...output!.groups.map(({ id, near }, i) => ({ label: figureOf(id).label, before: before.groups[i]?.near ?? [], after: near }))]
  const last = output!.near.length - 1
  const { upTo } = levelsOf(result)
  return {
    label: 'Equity populations', rows: all.map((_, i) => ({ id: String(i) })),
    columns: [
      { id: 'group', label: 'Group', width: 160, value: ({ id }) => all[Number(id)]!.label },
      ...output!.near.flatMap((_, at) => beforeAfter(`near${at}`, at < last ? upTo[at]! : 'Near', ({ id }, side) => all[Number(id)]![side][at] ?? null, 0, at < last ? 230 : 130)),
    ],
    more: [],
  }
}

/** Each transit route, with when it is in service and what the area would lose without it. */
function adaTable(project: Project, label: string, { routes }: AdaArea): ResultTable {
  const { columns, rows } = routeRows(project, { routes: Object.keys(routes) }, routes)
  const text = (id: string, name: string, value: (one: AdaRoute) => Cell, width: number): Column<Line> => ({ id, label: name, width, value: (row) => value(routes[row.id]!) })
  const size = (id: string, name: string, value: (one: AdaRoute) => number | null | undefined, decimals: number, width: number): Column<Line> => ({ id, label: name, width, decimals, value: (row) => round(value(routes[row.id]!), decimals) })
  const time = (minutes: number | undefined) => (minutes === undefined ? null : timeLabel(minutes))
  return {
    label, rows, more: [],
    columns: [
      ...columns,
      text('ada', 'ADA paratransit', ({ ada }) => ADA_OPTIONS.find(({ value }) => value === ada)!.label, 140),
      text('peakOnly', 'Peak only', ({ peakOnly }) => (peakOnly ? 'Yes' : ''), 90),
      ...DAY_TYPES.flatMap((day) => [
        text(`${day}First`, `${DAY_NAMES[day]} first`, ({ runs }) => time(runs?.[day][0]?.from), 130),
        text(`${day}Last`, `${DAY_NAMES[day]} last`, ({ runs }) => time(runs?.[day].at(-1)?.to), 130),
      ]),
      size('sqMi', 'Area (sq mi)', (one) => one.sqMi, 1, 110),
      size('alone', 'Only this transit route (sq mi)', ({ alone }) => alone?.sqMi, 2, 210),
      size('aloneResidents', 'Only this transit route (residents)', ({ alone }) => alone?.residents, 0, 230),
    ],
  }
}

/** What is gained, kept and lost between two areas. */
function changeTable(result: AdaAreaResult): ResultTable {
  const rows = changeRows(result)
  return {
    label: 'Change in area', more: [], rows: rows.map((_, i) => ({ id: String(i) })),
    columns: [{ id: 'figure', label: 'Figure', width: 200, value: ({ id }) => rows[Number(id)]!.label }, ...CHANGED.adaArea.map((label, i): Column<Line> => ({ id: label.toLowerCase(), label, width: 120, value: ({ id }) => { const { values, digits } = rows[Number(id)]!; return round(values[i], digits) } }))],
  }
}
/** Every stretch of the days worked out so far, with what is in service in it. */
function byTimeTable(days: TimesByDay, result: AdaAreaResult): ResultTable {
  const { sqMi: extent, before } = result.output!
  const isAll = result.inputs.basis === 'all'
  const names = adaSides(result).map((name) => name.toLowerCase()) as [string, string]
  const steps = DAY_TYPES.flatMap((day) => days[day]?.steps.map((step) => ({ day, ...step })) ?? [])
  const of = (id: string, label: string, value: (one: (typeof steps)[number]) => Cell, more: Partial<Column<Line>> = {}): Column<Line> => ({ id, label, value: (row) => value(steps[Number(row.id)]!), ...more })
  const both = (id: string, label: string, value: (one: AdaMoment) => number | null, digits = 0, width = 170) => (before
    ? beforeAfter(id, label, (row, side) => value(steps[Number(row.id)]![side === 'after' ? 'now' : 'before']!), digits, width, names)
    : [of(id, label, ({ now }) => round(value(now), digits), { decimals: digits, width: 120 })])
  return {
    label: 'By time', rows: steps.map((_, i) => ({ id: String(i) })), more: [],
    columns: [
      of('day', 'Day', ({ day }) => DAY_NAMES[day], { width: 100 }), of('from', 'From', ({ from }) => timeLabel(from), { width: 90 }), of('to', 'To', ({ to }) => timeLabel(to), { width: 90 }),
      ...both('routes', 'Transit routes', ({ routes }) => routes),
      ...both('sqMi', 'Area (sq mi)', ({ sqMi }) => sqMi, 1),
      ...(before ? CHANGED.adaArea.map((label, i) => of(`change${i}`, `${label} (sq mi)`, ({ changedSqMi }) => round(changedSqMi?.[i], 1), { decimals: 1, width: 120 })) : [of('share', isAll ? 'Share of all service hours (%)' : 'Share of peak extent (%)', ({ now }) => (extent ? round((100 * now.sqMi) / extent, 1) : null), { decimals: 1, width: 180 })]),
      ...both('residents', 'Residents', ({ residents }) => residents),
    ],
  }
}

function coverageTable(project: Project, result: CoverageResult): ResultTable {
  const { routes: found, near } = result.output!
  const all = near.at(-1)!
  const { columns, rows } = routeRows(project, result.inputs, found)
  const number = (id: string, label: string, value: (one: (typeof found)[RouteKey]) => number | null, width?: number): Column<Line> => ({ id, label, width, decimals: 0, value: (row) => (found[row.id] ? value(found[row.id]!) : null) })
  return {
    label: 'Transit routes',
    columns: [
      ...columns,
      ...(isOften(result.output!) ? [number('every', 'Every (min)', ({ every }) => round(every))] : []),
      number('residents', 'Residents', ({ residents }) => round(residents.value)),
      number('jobs', 'Jobs', ({ jobs }) => round(jobs.value)),
      number('alone', 'Residents near no other', ({ alone }) => round(alone), 180),
    ],
    rows,
    total: { number: 'All', residents: round(all.residents.value), jobs: round(all.jobs.value) },
    more: [],
  }
}

/** Who is near transit at least as good as each class. */
function groupsTable(result: CoverageResult): ResultTable {
  const { output } = result
  const { upTo } = levelsOf(result)
  const { near, whole, groups } = output!
  const counted = (['residents', 'jobs'] as const).map((id) => ({ id, label: id === 'jobs' ? 'Jobs' : 'Residents', near: near.map((one) => one[id].value), whole: whole?.[id].value ?? null }))
  const { rows, of } = rowsOf([...counted, ...groups.map(({ id, ...one }) => ({ id, label: figureOf(id).label, ...one }))])
  const last = near.length - 1
  return {
    label: 'Equity populations',
    columns: [
      of('group', 'Group', ({ label }) => label, { width: 160 }),
      ...near.map((_, at) => of(`near${at}`, at < last ? upTo[at]! : 'Near', (one) => round(one.near[at]), { ...number, width: at < last ? 170 : 110 })),
      ...(whole ? [of('whole', 'All', (one) => round(one.whole), number), of('share', 'Near (%)', (one) => (one.whole ? round(((one.near[last] ?? 0) / one.whole) * 100, 1) : null), { decimals: 1 })] : []),
    ],
    rows, more: [],
  }
}

function frequencyTable(project: Project, result: FrequencyResult): ResultTable {
  const { heading, changes, change, text } = levelsOf(result)
  const format = ['first', 'last', 'days', 'standard'].includes(result.output?.metric ?? '') ? { width: 180 } : number
  const { rows, of } = rowsOf(result.output!.streets)
  const isChange = isCompared(result)
  return {
    label: 'Streets',
    columns: [
      ...(result.output!.streets.some(({ names }) => names) ? [of('street', 'Street', ({ names = [] }) => names.join(', '), { width: 240, isList: true })] : []),
      of('routes', 'Transit routes', ({ routes }) => routes.map((key) => routeShown(project, key)?.number || nameByKey(project, key)).join(', '), { width: 220, isList: true }),
      ...(isChange ? [of('change', 'Change', (street) => changes[change(street)]!, { width: 110 }), of('before', `${heading}, existing`, (street) => text(street, true), { ...format, width: 160 })] : []),
      of('every', `${heading}${isChange ? ', proposed' : ''}`, (street) => text(street), { ...format, ...(isChange && { width: 160 }) }),
      of('miles', 'Miles', ({ miles }) => round(miles, 1), { decimals: 1 }),
    ],
    rows, more: [], isShapes: true,
  }
}

/** Each transit route by itself, on the day asked about. */
function serviceByRoute(project: Project, result: FrequencyResult): ResultTable[] {
  const { routes, oldRoutes } = result.output!
  if (!routes) return []
  const [now, was] = [new Map(routes.map((one) => [one.id, one])), new Map(oldRoutes?.map((one) => [one.id, one]))]
  const both = Object.fromEntries([...was.keys(), ...now.keys()].map((id) => [id, true]))
  const { columns, rows } = routeRows(project, result.inputs, both)
  type Own = (one: RouteService) => number | null
  const figure = (id: string, label: string, value: Own, digits = 0, width = 110): Column<Line>[] => (oldRoutes
    ? beforeAfter(id, label, (row, side) => { const one = (side === 'before' ? was : now).get(row.id); return one ? value(one) : null }, digits, 190)
    : [{ id, label, width, decimals: digits, value: (row) => round(now.get(row.id) && value(now.get(row.id)!), digits) }])
  const time = (id: string, label: string, value: Own): Column<Line>[] => (oldRoutes ? [[was, 'existing'], [now, 'proposed']] as const : [[now, '']] as const)
    .map(([from, side]) => ({ id: `${id}${side}`, label: side ? `${label}, ${side}` : label, width: side ? 150 : 100, isTime: true, value: (row) => { const one = from.get(row.id); return one ? value(one) : null } }))
  const sum = (from: ReadonlyMap<RouteKey, RouteService>, of: Own) => [...from.values()].reduce((all, one) => all + (of(one) ?? 0), 0)
  const [trips, hours, miles]: [Own, Own, Own] = [(one) => one.trips, (one) => one.hours, (one) => one.miles]
  return [{
    label: 'Transit routes', rows, more: [],
    columns: [
      ...columns,
      ...figure('every', 'Every (min)', ({ every }) => every), ...time('first', 'First trip', ({ first }) => first), ...time('last', 'Last trip', ({ last }) => last), ...time('end', 'Last trip ends', ({ last, end }) => end ?? last),
      ...figure('span', 'Span (h)', ({ first, last, end = last }) => (end - first) / 60, 1),
      ...figure('trips', 'Trips', trips), ...figure('hours', 'Revenue hours', hours, 1, 130), ...figure('miles', 'Revenue miles', miles, 0, 130),
    ],
    ...(rows.length > 1 && { total: { number: 'All', ...(oldRoutes
      ? Object.assign({}, ...([['trips', trips, 0], ['hours', hours, 1], ['miles', miles, 0]] as const).map(([id, of, digits]) => totalOf(id, sum(was, of), sum(now, of), digits)))
      : { trips: sum(now, trips), hours: round(sum(now, hours), 1), miles: round(sum(now, miles)) }) } }),
  }]
}
/** What runs each way along the lines that were asked about. */
function corridorTable(project: Project, result: FrequencyResult): ResultTable[] {
  const found = result.output!.corridors?.flatMap(({ ways, ...line }) => ways.map((way) => ({ ...line, ...way }))) ?? []
  if (!found.length) return []
  const { rows, of } = rowsOf(found)
  const isChange = found.some(({ before }) => before !== undefined)
  type Own = (way: CorridorWay) => number | null
  const figure = (id: string, label: string, value: Own, settings: Partial<Column<Line>> = {}) => (isChange ? [['before', 'existing'], ['now', 'proposed']] as const : [['now', '']] as const)
    .map(([side, name]) => of(`${id}${side}`, name ? `${label}, ${name}` : label, (one) => { const way = one[side]; return way ? value(way) : null }, { width: name ? 160 : 110, ...settings }))
  return [{
    label: 'Corridors', rows, more: [],
    columns: [
      of('name', 'Corridor', ({ id }) => nameByKey(project, id), { width: 180 }), of('way', 'Direction', ({ name }) => name, { width: 120 }),
      of('routes', 'Transit routes', ({ routes }) => routes.map(({ id }) => routeShown(project, id)?.number || nameByKey(project, id)).join(', '), { width: 220, isList: true }),
      ...figure('every', 'Every (min)', ({ every }) => every, { decimals: 0 }), ...figure('best', 'Best (min)', ({ best }) => best, { decimals: 0 }), ...figure('worst', 'Worst (min)', ({ worst }) => worst, { decimals: 0 }),
      ...figure('first', 'First trip', ({ first }) => first, { isTime: true }), ...figure('last', 'Last trip', ({ last }) => last, { isTime: true }),
      ...figure('span', 'Span (h)', spanOf, { decimals: 1 }), ...figure('trips', 'Trips', ({ trips }) => trips, { decimals: 0 }),
      ...(found.some(({ now, before }) => (now ?? before)?.meets !== undefined) ? figure('meets', 'Meets target (%)', ({ meets }) => (meets === undefined ? null : round(meets * 100)), { decimals: 0, width: 150 }) : []),
      of('miles', 'Miles', ({ miles }) => round(miles, 1), { decimals: 1 }),
    ],
  }]
}
/** Hours from the first trip that comes by to the last. */
export const spanOf = ({ first, last }: CorridorWay): number | null => (first === null || last === null ? null : round((last - first) / 60, 1))
/** Miles of street in each class of frequency, hour by hour. */
function byHourTable({ output }: FrequencyResult): ResultTable[] {
  const hours = output!.byHour?.flatMap((miles, hour) => (miles.some((one) => one > 0) ? [{ hour, miles }] : [])) ?? []
  if (!hours.length) return []
  const { rows, of } = rowsOf(hours)
  return [{
    label: 'By hour', rows, more: [],
    columns: [
      of('from', 'From', ({ hour }) => hour * 60, { width: 100, isTime: true }),
      ...HOW_OFTEN.map((label, at) => of(`miles${at}`, `${label} (mi)`, ({ miles }) => miles[at]!, { decimals: 1, width: 190 })),
      of('all', 'Miles', ({ miles }) => round(miles.reduce((sum, one) => sum + one, 0), 1), { decimals: 1 }),
    ],
  }]
}

function reachTable(project: Project, result: ReachResult): ResultTable {
  const { times, each, before } = result.output!
  const ids = placesOf(result)
  const count = (figure: Figure) => round(figure.value)
  const parts: { key: string; label: string; of: (one: Reached) => number | null; decimals: number }[] = [
    { key: 'residents', label: 'Residents', of: ({ residents }) => count(residents), decimals: 0 },
    { key: 'jobs', label: 'Jobs', of: ({ jobs }) => count(jobs), decimals: 0 },
    { key: 'sqMi', label: 'Sq mi', of: ({ sqMi }) => round(sqMi, 2), decimals: 2 },
  ]
  if (before) {
    return {
      label: 'Places', rows: ids.map((id) => ({ id })), more: [],
      columns: [nameColumn(project), ...times.flatMap(({ minutes }, at) => parts.flatMap((part) => beforeAfter(`${part.key}${minutes}`, `${part.label}, ${minutes} min`, ({ id }, side) => { const one = (side === 'before' ? before : result.output!).each[id]?.[at]; return one ? part.of(one) : null }, part.decimals, 210)))],
      ...(ids.length > 1 && { total: { name: 'All', ...Object.assign({}, ...times.flatMap((time, at) => parts.map((part) => totalOf(`${part.key}${time.minutes}`, part.of(before.times[at]!), part.of(time), part.decimals)))) } }),
    }
  }
  const cells = times.flatMap(({ minutes }, at) => parts.map((part) => ({ ...part, at, id: `${part.key}${minutes}`, label: `${part.label}, ${minutes} min` })))
  return {
    label: 'Places',
    columns: [nameColumn(project), ...cells.map(({ id, label, of, at, decimals }): Column<Line> => ({ id, label, decimals, value: (row) => { const one = each[row.id]?.[at]; return one ? of(one) : null } }))],
    rows: ids.map((id) => ({ id })), ...(hasOwnAreas(result) && { isShapes: true }),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(cells.map(({ id, of, at }) => [id, of(times[at]!)])) } }),
    more: [],
  }
}

const UNITS: Partial<Record<FigureKind['unit'], string>> = { percent: ' (%)', dollars: ' ($)', sqMi: ' (sq mi)' }
const digitsOf = ({ unit }: FigureKind) => (unit === 'percent' ? 1 : unit === 'sqMi' ? 2 : 0)
function profileTable(project: Project, result: AreaProfileResult): ResultTable {
  const { total, each } = result.output!
  const ids = result.inputs.ids.filter((id) => each[id])
  const known = FIGURES.filter(({ id }) => total[id] && total[id].value !== null).flatMap(figure =>
    total[figure.id + 'Count']?.value != null ? [{ ...figure, id: figure.id + 'Count', label: figure.label + ' (number)', unit: 'count' as const }, figure] : [figure])
  const of = (profile: Profile | undefined, id: string, part: 'value' | 'margin', digits: number) => round(profile?.[id]?.[part], digits)
  return {
    label: 'Places',
    columns: [nameColumn(project), ...known.map((figure): Column<Line> => ({ id: figure.id, label: `${figure.label}${UNITS[figure.unit] ?? ''}`, width: 150, decimals: digitsOf(figure), value: (row) => of(each[row.id], figure.id, 'value', digitsOf(figure)), estimate: (row) => (row ? each[row.id] : total)?.[figure.id] }))],
    rows: ids.map((id) => ({ id })),
    ...(ids.length > 1 && { total: { name: 'All', ...Object.fromEntries(known.flatMap((figure) => [[figure.id, of(total, figure.id, 'value', digitsOf(figure))], [`${figure.id}±`, of(total, figure.id, 'margin', digitsOf(figure))]])) } }),
    more: known.filter(({ id }) => total[id]!.margin !== undefined).map((figure): Column<Line> => ({ id: `${figure.id}±`, label: `${figure.label} ±`, value: (row) => of(each[row.id], figure.id, 'margin', digitsOf(figure)) })),
  }
}

/** Every figure in each survey, with its margin of error, and what it changed: between the two periods of the timeline, or else the first and the last. */
function periodsTable(result: AreaProfileResult, over: OverTime): ResultTable {
  const shown = periodsShown(result, over, isWorked(figureShown(result.shade)) ? 'residents' : figureShown(result.shade))
  const all = periodsOf(over, 'residents')
  const [from, to] = shown?.isChange ? [shown.all[shown.from]!, shown.all[shown.to]!] : [all[0]!, all.at(-1)!]
  const known = FIGURES.filter(({ id }) => !isWorked(id) && periodsOf(over, id).length).flatMap((figure) =>
    over.totals.some((total) => total[`${figure.id}Count`]) ? [{ ...figure, id: `${figure.id}Count`, label: `${figure.label} (number)`, unit: 'count' as const }, figure] : [figure])
  const { rows, of } = rowsOf(known)
  // Each row has a unit of its own.
  const written = (id: string, label: string, value: (figure: FigureKind) => number | null | undefined, width = 100): Column<Line> => {
    const own = of(id, label, (figure) => round(value(figure), digitsOf(figure)), { ...number, width })
    return { ...own, show: (row) => { const [found, figure] = [own.value(row), known[Number(row.id)]!]; return typeof found === 'number' ? found.toLocaleString('en-US', { minimumFractionDigits: digitsOf(figure), maximumFractionDigits: digitsOf(figure) }) : '' } }
  }
  const change = ({ id }: FigureKind) => changeIn(over, id, from, to)
  return {
    label: 'By period', rows, more: [],
    columns: [
      of('figure', 'Figure', ({ label, unit }) => `${label}${UNITS[unit] ?? ''}`, { width: 230 }),
      ...all.flatMap((period) => [written(`p${period.to}`, period.label, ({ id }) => totalIn(over, id, period).value), written(`m${period.to}`, `${period.label} ±`, ({ id }) => totalIn(over, id, period).margin)]),
      written('change', `Change, ${from.label} to ${to.label}`, (figure) => change(figure)?.change, 210),
      of('percent', 'Change (%)', ({ id, unit }) => { const [was, is] = [from, to].map((period) => totalIn(over, id, period).value); return unit === 'percent' || was == null || is == null ? null : round(percentChange(was, is), 1) }, { decimals: 1, width: 110 }),
      of('clear', 'Over margin of error', (figure) => { const found = change(figure); return found ? (found.isClear ? 'Yes' : 'No') : null }, { width: 160 }),
    ],
  }
}
function jobYearsTable({ jobs }: OverTime): ResultTable[] {
  if (!('years' in jobs)) return []
  const { rows, of } = rowsOf(jobs.years.map((year, i) => ({ year, total: jobs.totals[i]! })))
  const figure = (id: string, label: string, digits = 0) => of(id, label, ({ total }) => round(total[id]?.value, digits), { decimals: digits, width: 190 })
  return [{ label: 'Jobs by year', rows, more: [], columns: [of('year', 'Year', ({ year }) => String(year), { width: 80 }), figure('jobs', 'Jobs'), figure('jobDensity', 'Jobs per sq mi'), figure('dailyCount', 'Retail, health, education (number)'), figure('daily', 'Retail, health, education (%)', 1)] }]
}

/** Riders of each transit route on the days with a count, and of all of them. */
export function riddenBy(project: Project, { inputs, output }: CostResult): { each: Map<RouteKey, Ridden | null>; all: Ridden | null } {
  const each = new Map(routesMeant(project, inputs).flatMap(({ key }) => {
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

const sumOf = (all: readonly ServiceFigures[]): ServiceFigures => all.reduce((sum, { trips, hours, cost }) => ({ trips: sum.trips + trips, hours: sum.hours + hours, cost: sum.cost + cost }), { trips: 0, hours: 0, cost: 0 })
/** Several transit routes added up. How often they run together is not known. */
function costsTogether(all: RouteCost[]): RouteCost | null {
  if (!all.length) return null
  const days = Object.fromEntries(DAY_TYPES.map((day) => {
    const own = all.flatMap((one) => one.days[day] ?? [])
    return [day, own.length ? { ...sumOf(own), vehicles: own.reduce((sum, { vehicles }) => sum + vehicles, 0) } : null]
  })) as RouteCost['days']
  return { days, year: sumOf(all.map(({ year }) => year)), vehicles: all.reduce((sum, { vehicles }) => sum + vehicles, 0), every: null }
}
type RouteCost = NetworkCost['routes'][RouteKey]
/** One row for each transit route of either network. */
function costChange(project: Project, { inputs, output }: CostResult): ResultTable {
  const { routes: after, before, ...all } = output!
  const { rows, columns, of } = pairRows(project, inputs, before!.routes, after, ({ year }) => [year.hours, year.trips], costsTogether)
  type Of = (one: RouteCostFigures) => number | null
  const percents = (id: string, get: Of): Column<Line> => ({ id: `${id}percent`, label: `${id === 'cost' ? 'Cost' : 'Revenue hours'}, change (%)`, width: 180, decimals: 1, value: (row) => { const [was, is] = [of(row, 'before'), of(row, 'after')]; return round(percentChange(was && get(was), is && get(is)), 1) } })
  const [cost, hours]: Of[] = [({ year }) => year.cost, ({ year }) => year.hours]
  const figures: { id: string; label: string; of: Of; digits: number; width: number }[] = [
    { id: 'cost', label: costColumn(project), of: cost!, digits: 0, width: 190 }, { id: 'hours', label: 'Revenue hours per year', of: hours!, digits: 0, width: 230 },
    { id: 'trips', label: 'Trips per year', of: ({ year }) => year.trips, digits: 0, width: 180 }, { id: 'vehicles', label: 'Vehicles', of: ({ vehicles }) => vehicles, digits: 0, width: 150 },
  ]
  const days = DAYS.filter(({ value }) => all.days[value] ?? before!.days[value])
    .flatMap(({ value: day, label }) => PER_DAY.map(({ id, label: what }) => ({ id: `${day}${id}`, label: `${label} ${what}`, of: (({ days: { [day]: one } }) => one?.[id] ?? null) as Of, digits: id === 'hours' ? 1 : 0 })))
  const columnsOf = ({ id, label, of: get, digits, width }: { id: string; label: string; of: Of; digits: number; width?: number }) => beforeAfter(id, label, (row, side) => { const one = of(row, side); return one && get(one) }, digits, width)
  const totals = (get: Of, id: string, digits: number) => totalOf(id, get(before!), get(all as RouteCostFigures), digits)
  return {
    label: 'Transit routes', rows,
    columns: [
      ...columns,
      ...figures.flatMap((figure) => [...columnsOf(figure), ...(figure.id === 'cost' || figure.id === 'hours' ? [percents(figure.id, figure.of)] : [])]),
      ...beforeAfter('every', 'Weekday midday every (min)', (row, side) => { const every = of(row, side)?.every; return every && Number.isFinite(every) ? every : null }, 0, 250),
    ],
    total: { number: 'All', ...Object.assign({}, ...figures.map((one) => totals(one.of, one.id, one.digits))), costpercent: round(percentChange(cost!(before!), cost!(all as RouteCostFigures)), 1), hourspercent: round(percentChange(hours!(before!), hours!(all as RouteCostFigures)), 1) },
    more: days.flatMap(columnsOf),
  }
}
const PER_DAY: { id: 'trips' | 'hours' | 'cost'; label: string }[] = [{ id: 'trips', label: 'trips' }, { id: 'hours', label: 'revenue hours' }, { id: 'cost', label: 'cost ($)' }]
function costTable(project: Project, result: CostResult): ResultTable {
  const { routes: found, ...all } = result.output!
  const { columns, rows } = routeRows(project, result.inputs, found)
  const { each, all: ridden } = riddenBy(project, result)
  type Of = (one: RouteCostFigures) => number | null
  const days = DAYS.filter(({ value }) => all.days[value])
  const figures: { id: string; label: string; of: Of; digits: number }[] = [
    { id: 'cost', label: costColumn(project), of: ({ year }) => year.cost, digits: 0 },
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

/** One row for each figure, since every column is a case. */
function paratransitTable(project: Project, { output, estimate }: ParatransitResult): ResultTable {
  const { base, scenario, isSame, keepsRiders, servedSqMi } = output!
  const cases = casesNamed(estimate?.cases ?? [])
  // An area is the same in every case.
  const beside = cases.length ? cases.map(({ name }) => name) : isSame ? [] : ['Scenario']
  const area = ({ label, of, digits }: (typeof AREA_ROWS)[number]) => ({ label, values: [of(base), ...beside.map(() => of(scenario))].map((value) => round(value, digits)) })
  const rows: { label: string; values: Cell[] }[] = [
    ...(estimate ? PARATRANSIT_ROWS.map(({ column, of, digits }) => ({ label: column, values: [estimate.base, ...cases.map(({ one }) => one)].map((one) => round(of(one), digits)) })) : []),
    ...AREA_ROWS.slice(0, 1).map(area),
    ...(keepsRiders ? [{ label: 'Square miles with current riders', values: [round(base.sqMi, 1), ...beside.map(() => round(servedSqMi, 1))] }] : []),
    ...AREA_ROWS.slice(1).map(area),
    { label: 'Trips per resident per year', values: [round(perResident(output!, estimate?.base.trips ?? null), 2)] },
  ]
  const at = (row: Line) => rows[Number(row.id)]!
  return {
    label: 'Figures', more: [], rows: rows.flatMap(({ values }, i) => (values.some((value) => value !== null) ? [{ id: String(i) }] : [])),
    columns: [{ id: 'figure', label: 'Figure', width: 230, value: (row) => at(row).label }, ...['Existing', ...beside].map((label, i): Column<Line> => ({ id: label.toLowerCase(), label, width: 130, value: (row) => at(row).values[i] ?? null }))],
  }
}
/** Its map, by hexagon. */
function paratransitMap(result: ParatransitResult): ResultTable {
  const found = mappedParatransit(result)
  const { rows, of } = rowsOf(found)
  return {
    label: 'Hexagons', rows, more: middles(result.output!.grid, found), isShapes: true,
    columns: [
      of('rank', 'Rank', (_, at) => at + 1, { ...number, width: 80 }),
      of('count', whoLabel(result), ({ count }) => round(count), { ...number, width: 160 }),
      ...(result.shows === 'cost' && result.estimate ? [of('trips', 'Paratransit trips per year', ({ trips }) => round(trips), { ...number, width: 190 })] : []),
      of('perSqMi', `${result.shows === 'cost' && result.estimate ? 'Trips' : whoIn(result) === 'jobs' ? 'Jobs' : 'People'} per sq mi`, ({ perSqMi }) => round(perSqMi), { ...number, width: 150 }), of('acres', 'Acres', ({ acres }) => round(acres, 1), { decimals: 1, width: 100 }),
    ],
  }
}

/** Only with a given number of vehicles, or in answers that have it. */
const IF_KNOWN = new Set(['averageWait', 'servedCount', 'unserved', 'served', 'shared'])
/** The zones, what other numbers of vehicles would do, each type of day, and the map. */
function microtransitTables(project: Project, result: MicrotransitResult): ResultTable[] {
  const { estimate } = result
  const { zones, sqMi, counts, grid } = result.output!
  const name = (id: Id) => nameByKey(project, id)
  const each = zones.map((zone, i) => ({ ...zone, figures: estimate?.zones[i]?.cases ?? [], costs: estimate?.zones[i]?.waitCosts ?? [] }))
  const own = rowsOf(each)
  const columns = CASES.flatMap((title, i) => ZONE_ROWS.filter(({ id, of }) => !IF_KNOWN.has(id) || estimate?.zones.some(({ cases }) => cases.some((one) => of(one) !== null))).map((row) => ({ ...row, i, id: `${row.id}${i}`, label: `${row.id === 'weekdayTrips' ? DAY_NAMES[dayShown(result.output!)] + ' requests' : row.column}, ${title.toLowerCase()}` })))
  const waits = each.flatMap(({ id, waits: some, costs }) => some.map((one, i) => ({ zone: id, day: DAY_NAMES[dayShown({ zones: zones.filter((zone) => zone.id === id) })], ...one, cost: costs[i] })))
  const waitDays = [...new Set(waits.map(({ day }) => day))]
  const days = each.flatMap(({ id, cases }) => cases.flatMap((one, i) => DAY_TYPES.flatMap((type) => (one[type] ? [{ zone: id, title: CASES[i]!, type, ...one[type] }] : []))))
  const found = mappedMicrotransit(result)
  const [byWait, byDay, byHexagon] = [rowsOf(waits), rowsOf(days), rowsOf(found)]
  const minutes = (value: number) => round(value, 1)
  return [
    {
      label: 'Zones', rows: own.rows, more: [],
      columns: [
        own.of('zone', 'Zone', ({ id }) => name(id), { width: 200 }), own.of('sqMi', 'Area (sq mi)', (one) => round(one.sqMi, 1), { decimals: 1, width: 110 }),
        own.of('residents', 'Residents', ({ residents }) => round(residents.value), number), own.of('jobs', 'Jobs', ({ jobs }) => round(jobs.value), number),
        ...columns.map(({ id, label, i, of, digits }) => own.of(id, label, ({ figures }) => (figures[i] ? round(of(figures[i]), digits) : null), { decimals: digits, width: 190 })),
        own.of('sharing', 'Shared rides', ({ id }) => sharingOf(serviceFor(project, id, result.inputs)), { width: 150 }),
      ],
      ...(zones.length > 1 && { total: { zone: 'Total', sqMi: round(sqMi, 1), residents: round(counts.residents.value), jobs: round(counts.jobs.value), ...Object.fromEntries(columns.map(({ id, i, of, digits }) => [id, estimate ? round(of(estimate.total[i]!), digits) : null])) } }),
    },
    ...(waits.length ? [{
      label: 'Wait by vehicles', rows: byWait.rows, more: [],
      columns: [
        byWait.of('zone', 'Zone', ({ zone }) => name(zone), { width: 200 }), ...(waitDays.length > 1 ? [byWait.of('day', 'Day', ({ day }) => day, { width: 100 })] : []), byWait.of('vehicles', 'Vehicles in service', ({ vehicles }) => vehicles, { ...number, width: 150 }),
        byWait.of('wait', waitDays.length > 1 ? 'Average wait (min)' : `${waitDays[0]} average wait (min)`, ({ averageWait, served }) => served ? minutes(averageWait) : null, { decimals: 1, width: 200 }), byWait.of('served', 'Trips served (%)', ({ served }) => round(100 * served, 1), { decimals: 1, width: 130 }),
        byWait.of('cost', 'Cost per year ($)', ({ cost }) => round(cost), { ...number, width: 140 }),
      ],
    }] : []),
    {
      label: 'Days', rows: byDay.rows, more: [],
      columns: [
        byDay.of('zone', 'Zone', ({ zone }) => name(zone), { width: 200 }), byDay.of('case', 'Case', ({ title }) => title, { width: 90 }), byDay.of('day', 'Day', ({ type }) => DAY_NAMES[type], { width: 100 }),
        byDay.of('hours', 'Hours of service', ({ hours }) => round(hours, 2), { width: 130 }), byDay.of('trips', 'Requests', ({ trips }) => round(trips), number),
        byDay.of('extraHours', 'After closing (hours)', ({ vehicles, extraHours }) => vehicles === null ? null : round(extraHours ?? 0, 2), { decimals: 2, width: 170 }),
        byDay.of('vehicles', 'Vehicles in service', ({ vehicles }) => vehicles, { ...number, width: 150 }), byDay.of('wait', 'Average wait (min)', ({ vehicles, trips, served, completion, averageWait }) => (vehicles && trips && (served ?? completion ?? 1) ? minutes(averageWait) : null), { decimals: 1, width: 150 }),
      ],
    },
    {
      label: 'Hexagons', rows: byHexagon.rows, more: middles(grid, found), isShapes: true,
      columns: [
        byHexagon.of('rank', 'Rank', (_, at) => at + 1, { ...number, width: 80 }), byHexagon.of('trips', `${DAY_NAMES[dayShown(result.output!)]} requests, typical`, ({ trips }) => round(trips, 1), { decimals: 1, width: 170 }),
        byHexagon.of('perSqMi', 'Requests per sq mi', ({ perSqMi }) => round(perSqMi, 1), { decimals: 1, width: 165 }), byHexagon.of('acres', 'Acres', ({ acres }) => round(acres, 1), { decimals: 1, width: 100 }),
      ],
    },
  ]
}

/** The zone apart and with ADA trips for each share of the hours that is saved, then each type of day. */
function comminglingTables(project: Project, { output, estimate, inputs }: ComminglingResult): ResultTable[] {
  const days = DAY_TYPES.flatMap((day) => { const own = output!.days[day]; return own ? [{ day, ...own }] : [] })
  const [byDay, sides] = [rowsOf(days), estimate ? [{ title: 'Separate', saved: null, change: null, ...estimate.apart }, ...estimate.cases.map((one) => ({ title: 'Commingled', ...one }))] : []]
  const bySide = rowsOf(sides)
  return [
    ...(estimate ? [{
      label: 'Costs', rows: bySide.rows, more: [],
      columns: [
        bySide.of('title', 'Operation', ({ title }) => title, { width: 110 }), bySide.of('saved', 'Paratransit hours saved (%)', ({ saved }) => (saved === null ? null : round(100 * saved, 1)), { width: 190 }),
        ...SHARING_ROWS.map(({ id, column }) => bySide.of(id, column, (one) => round(one[id]), { ...number, width: 190 })),
        bySide.of('change', 'Change in cost per year ($)', ({ change }) => round(change), { ...number, width: 180 }),
      ],
    }] : []),
    {
      label: 'Days', rows: byDay.rows, more: [],
      columns: [
        byDay.of('day', 'Day', ({ day }) => DAY_NAMES[day], { width: 100 }), byDay.of('hours', 'Hours of service', ({ hours }) => round(hours, 2), { width: 130 }),
        byDay.of('trips', 'Zone trips', ({ trips }) => round(trips), number), byDay.of('sharing', 'Shared rides', () => sharingOf(serviceFor(project, inputs.zones[0]!, inputs)), { width: 150 }), byDay.of('ada', 'ADA trips', ({ adaTrips }) => round(adaTrips, 1), { decimals: 1, width: 100 }),
        byDay.of('apart', 'Vehicles, separate', ({ apart }) => apart.vehicles, { ...number, width: 140 }), byDay.of('shared', 'Vehicles, commingled', ({ shared }) => shared.vehicles, { ...number, width: 160 }),
        byDay.of('waitApart', 'Average wait, separate (min)', ({ apart }) => round(apart.averageWait, 1), { decimals: 1, width: 200 }), byDay.of('waitShared', 'Average wait, commingled (min)', ({ shared }) => round(shared.averageWait, 1), { decimals: 1, width: 210 }),
        byDay.of('ride', 'Average ADA ride (min)', ({ shared }) => round(shared.averageRide ?? null, 1), { decimals: 1, width: 170 }), byDay.of('longest', 'Longest ADA ride (min)', ({ shared }) => round(shared.longestRide ?? null, 1), { decimals: 1, width: 170 }),
      ],
    },
  ]
}

function ridersTable(project: Project, result: RidershipResult): ResultTable {
  const found = ridersFor(project, result)
  const { rows, of } = rowsOf(found)
  const at = (row: Line) => found[Number(row.id)]!
  const named = pairColumns(project, at, (row) => at(row).status)
  const all = ridersInAll(project, found)
  const each = (cost: number | null | undefined, riders: number | null | undefined) => (cost && riders ? round(cost / riders, 2) : null)
  const runs = found.map((one) => comparedRunTime(project, one))
  // Use the estimate before it is rounded to significant digits for the rider columns.
  const added = (cost: number, riders: number) => cost > 0 && riders > 0 ? round(cost / riders, 2) : null
  const hasBase = found.some(({ was, before, after }) => was && before !== null && after !== null)
  const isBoth = hasTwoNetworks(project)
  return {
    label: 'Transit routes', rows, more: [],
    columns: [
      ...(isBoth ? named : named.slice(0, 2)),
      of('before', 'Riders, existing', ({ before, existing }) => (existing ? before : null), { ...number, width: 140 }),
      ...SCENARIOS.map(([id, name]) => of(id, `${name} riders`, ({ after, peers }) => after && roughly(after[id], !!peers), { ...number, width: 140 })),
      of('change', 'Typical change (%)', ({ before, after }) => round(percentChange(before, after?.middle ?? null)), { ...number, width: 160 }),
      ...beforeAfter('trips', 'Trips', (row, side) => (side === 'before' ? at(row).was : at(row).is)?.trips ?? null, 0, 140),
      ...(runs.some(Boolean) ? beforeAfter('run', 'One-way run time (min)', (row, side) => runs[Number(row.id)]?.[side] ?? null, 0, 225) : []),
      of('costbefore', 'Cost per rider ($), existing', ({ was, before }) => each(was?.cost, before), { decimals: 2, width: 200 }),
      of('costafter', 'Cost per rider ($), typical', ({ is, after }) => each(is?.cost, after?.middle), { decimals: 2, width: 190 }),
      of('costadded', 'Cost per added rider ($), typical', ({ was, is, before, after }) =>
        was && is && before !== null && after ? added(is.cost - was.cost, after.middle - before) : null, { decimals: 2, width: 235 }),
      ...(found.some(({ peers }) => peers) ? [of('covered', 'Already near transit (%)', ({ peers, is }) => (peers && is?.covered !== undefined ? round(is.covered * 100) : null), { ...number, width: 180 })] : []),
    ],
    ...(all && found.length > 1 && { total: {
      number: 'All', before: all.before, ...Object.fromEntries(SCENARIOS.map(([id]) => [id, roughly(all.after[id], all.isFromPeers)])),
      change: round(percentChange(all.before, all.after.middle)), ...totalOf('trips', all.trips.before, all.trips.after),
      costbefore: each(all.cost.before, all.before), costafter: each(all.cost.after, all.after.middle),
      costadded: hasBase ? added(all.cost.after - all.cost.before, all.after.middle - all.before) : null,
    } }),
  }
}
/** What new transit routes are compared with. Any can be left out, and the next most similar takes its place. */
function peersTable(project: Project, result: RidershipResult): ResultTable[] {
  const { without = [] } = result.inputs
  const { routes } = result.output!
  const found = ridersFor(project, result).filter(({ peers }) => peers)
  if (!found.length) return []
  const titleFor = ({ proposed }: RiderEstimate) => { const route = routeShown(project, proposed!); return route ? titleOf(route) : '' }
  const all = found.flatMap((one) => [
    ...one.peers!.map((peer) => ({ one, key: peer.key, riders: peer.riders, isUsed: true })),
    ...without.flatMap((key) => { const riders = countOf(project, key); return routes[key] && riders !== undefined ? [{ one, key, riders, isUsed: false }] : [] }),
  ])
  const { rows, of } = rowsOf(all)
  return [{
    label: 'Similar transit routes', rows, more: [],
    columns: [
      ...(found.length > 1 ? [of('for', 'New transit route', ({ one }) => titleFor(one), { width: 220 })] : []),
      of('number', 'Number', ({ key }) => routeShown(project, key)?.number ?? '', { width: 90 }),
      of('name', 'Name', ({ key }) => routeShown(project, key)?.name ?? '', { width: 220 }),
      {
        ...of('used', 'Compared', ({ isUsed }) => (isUsed ? 'yes' : 'no'), { width: 110 }), edit: { kind: 'choice', options: [{ value: 'yes', label: 'Yes' }, { value: 'no', label: 'No' }] },
        onEdit: (some, value) => leavePeers(result.id, some.map(({ id }) => all[Number(id)]!.key), value === 'no'),
      },
      of('perHour', 'Riders per revenue hour', ({ key, riders }) => (routes[key]!.hours ? round(riders / routes[key]!.hours, 1) : null), { decimals: 1, width: 180 }),
      of('riders', 'Weekday riders', ({ riders }) => riders, { ...number, width: 130 }),
      of('trips', 'Weekday trips', ({ key }) => routes[key]!.trips, { ...number, width: 120 }),
      of('demand', 'Transit demand per acre', ({ key }) => round(routes[key]!.nearby?.perAcre, 1), { decimals: 1, width: 180 }),
    ],
  }]
}
/** Leaves some out of what new transit routes are compared with, or takes them back. */
export const leavePeers = (id: Id, keys: readonly RouteKey[], isOut: boolean): void => store.edit(isOut ? 'Leave out transit route' : 'Compare transit route', (draft) => {
  const { inputs } = draft.results[id] as RidershipResult
  const left = [...(inputs.without ?? []).filter((key) => !keys.includes(key)), ...(isOut ? new Set(keys) : [])]
  if (left.length) inputs.without = left
  else delete inputs.without
})

function stopsTable(project: Project, result: StopsResult): ResultTable {
  const found = new Map(result.output!.stops.map((stop) => [stop.key, stop]))
  const day: DayType = result.inputs.day ?? project.study.day
  const numbers = new Map(routesMeant(project, result.inputs).map(({ key, number, name }) => [key, number || name]))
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
      of('spacing', 'Spacing', ({ next }) => SPACINGS[spacingOf(next, result.inputs) ?? -1] ?? '', { width: 100 }),
      ...(result.output!.stops.some(({ transfers }) => transfers !== undefined) ? [of('transfers', 'Transfer routes nearby', ({ transfers }) => transfers ?? null, { decimals: 0, width: 170 })] : []),
      of('into', 'Combine with', ({ into }) => (into ? nameByKey(project, into) : ''), { width: 220 }),
    ],
    rows: [...found.keys()].map((id) => ({ id })),
    more: [], isShapes: true,
  }
}
/** The places first and then the crossings, like the marks on the map, and each connection. */
function transferTables(project: Project, found: TransfersFound): ResultTable[] {
  const { places, crossings } = found
  const numbers = (keys: readonly string[]) => [...new Set(keys)].map((key) => { const route = routeShown(project, key); return route && (route.number || route.name) }).filter(Boolean).join(', ')
  const spots = rowsOf<TransferPlace | RouteCrossing>([...places, ...crossings])
  const place = (value: (one: TransferPlace) => Cell) => (one: TransferPlace | RouteCrossing) => ('pairs' in one ? null : value(one))
  const changes = rowsOf(found.changes.map((one) => changeShown(found, one)))
  const end = ({ route, way }: WaitEnd) => [nameByKey(project, route), way].filter(Boolean).join(', ')
  return [{
    label: 'Transfer places', rows: spots.rows, more: [], isShapes: true,
    columns: [
      spots.of('name', 'Name', (one) => ('pairs' in one ? NO_TRANSFER : nameByKey(project, one.key)), { width: 220 }),
      spots.of('kind', 'Kind', (one) => ('pairs' in one ? 'Crossing' : 'Transfer place'), { width: 120 }),
      spots.of('routes', 'Transit routes', (one) => numbers('pairs' in one ? one.pairs.flatMap(([a, b]) => [a, b]) : one.routes), { width: 160, isList: true }),
      spots.of('stops', 'Stops', place(({ stops }) => stops.length), number),
      spots.of('trips', 'Trips', ({ trips }) => trips, number),
      spots.of('wait', 'Median wait (min)', place(({ wait }) => wait), { decimals: 1, width: 130 }),
      spots.of('count', 'Connections', place(({ count }) => count), number),
      spots.of('feet', 'Nearest transfer (ft)', (one) => ('pairs' in one ? one.pairs[0]![2] : null), { ...number, width: 150 }),
    ],
  }, ...(changes.rows.length ? [{
    label: 'Connections', rows: changes.rows, more: [],
    columns: [
      changes.of('place', 'Transfer place', ({ place: at }) => nameByKey(project, places[at]!.key), { width: 220 }),
      changes.of('from', 'From', ({ from }) => end(from), { width: 220 }),
      changes.of('to', 'To', ({ to }) => end(to), { width: 220 }),
      changes.of('usual', 'Median wait (min)', ({ usual }) => usual, { decimals: 1, width: 130 }),
      changes.of('shortest', 'Shortest (min)', ({ shortest }) => shortest, { decimals: 1 }),
      changes.of('longest', 'Longest (min)', ({ longest }) => longest, { decimals: 1 }),
      changes.of('walk', 'Walk (ft)', ({ feet }) => feet, number),
      changes.of('changes', 'Arrivals', ({ changes: count }) => count, number),
      changes.of('first', 'First', ({ first }) => first, { isTime: true, width: 100 }),
      changes.of('last', 'Last', ({ last }) => last, { isTime: true, width: 100 }),
      changes.of('lastArrival', 'Last arrival', ({ lastArrival }) => lastArrival, { isTime: true, width: 100 }),
      ...(found.changes.some((one) => one[11]) ? [changes.of('estimate', 'Estimate', ({ isEstimate }) => (isEstimate ? 'Yes' : ''))] : []),
    ],
  }] : [])]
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
const middles = (grid: LngLat, hexagons: readonly { id: number }[], acres?: number): Column<Line>[] =>
  [['latitude', 1], ['longitude', 0]].map(([id, axis]) => ({ id: id as string, label: id === 'latitude' ? 'Latitude' : 'Longitude', value: (row) => round(middleOf(grid, hexagons[Number(row.id)]!.id, acres)[axis as 0 | 1], 5) }))
const number = { decimals: 0 }

type MapOutput = NonNullable<DemandResult['output'] | TimesResult['output'] | EquityResult['output']>
function areaColumns(output: MapOutput, rows: readonly { id: number }[]): Column<Line>[] {
  if (!output.areas && !(output.before && 'areas' in output.before && output.before.areas)) return []
  const area = (row: Line) => zoneOf(output, rows[Number(row.id)]!.id)!
  return [
    { id: 'area', label: 'Area', value: (row) => area(row).name, width: 150 },
    { id: 'acres', label: 'Acres', value: (row) => round(area(row).acres, 2), width: 90 },
  ]
}

function demandChange({ inputs, output }: DemandResult): ResultTable {
  const pairs = demandPairs(output!)
  const { rows, of } = rowsOf(pairs)
  const labels = nearLabels(!!inputs.without?.under)
  const counts = SHADES.filter((shade) => shade.of && shade.id !== 'demand')
  return {
    label: output!.areas ? 'Areas' : 'Hexagons',
    columns: [...areaColumns(output!, pairs),
      of('change', 'Change', ({ at }) => labels[at]!, { width: 180 }),
      ...counts.flatMap((shade) => beforeAfter(shade.id, shade.label, ({ id }, side) => shade.of!(pairs[Number(id)]![side]), 0, 180)),
    ],
    rows, more: output!.areas ? [] : middles(output!.grid, pairs, output!.cellAcres), isShapes: true,
    total: { change: 'All', ...Object.assign({}, ...counts.map((shade) => totalOf(shade.id, ...(['before', 'after'] as const).map((side) => togetherIn(pairs.map((one) => ({ id: one.id, ...one[side] })), (side === 'before' ? output!.before : output)?.overlaps, shade.of!)) as [number, number]))) },
  }
}
function demandTable({ output }: DemandResult): ResultTable {
  const { grid, hexagons } = output!
  const { rows, of } = rowsOf(hexagons)
  const counts = SHADES.filter((shade) => shade.of && shade.id !== 'demand')
  const demand = SHADES.find(({ id }) => id === 'demand')!
  return {
    label: output!.areas ? 'Areas' : 'Hexagons',
    columns: [...areaColumns(output!, hexagons),
      of('rank', 'Rank', (_, at) => at + 1, { ...number, width: 80 }),
      of('demand', 'Transit demand per acre', (one) => round(densityOf(one, demand.of!), 1), { decimals: 1, width: 180 }),
      of('supported', RATED, (one) => RATINGS[ratingOf(one)]!, { width: 140 }),
      of('density', 'Density per acre', (one) => round(peoplePerAcre(one), 1), { decimals: 1, width: 140 }),
      ...counts.map((shade) => of(shade.id, shade.label, (one) => round(shade.of!(one)), { ...number, width: 150 })),
    ],
    rows, more: output!.areas ? [] : middles(grid, hexagons, output!.cellAcres), isShapes: true,
    total: { rank: 'All', ...Object.fromEntries(counts.map((shade) => [shade.id, round(togetherIn(hexagons, output!.overlaps, shade.of!))])) },
  }
}

/** Each stretch of each route, with its share of the hours. */
function segmentsTable(project: Project, day: DayType, segments: NonNullable<ReturnType<typeof segmentsIn>>): ResultTable {
  const { rows, of } = rowsOf(segments)
  const ridden = ({ stops = [] }: { stops?: StopKey[] }) => boardingsAt(project, stops, day)?.boardings ?? null
  return {
    label: 'Segments',
    columns: [
      of('number', 'Number', ({ route }) => routeShown(project, route)?.number ?? '', { width: 90 }),
      of('name', 'Name', ({ route }) => routeShown(project, route)?.name ?? nameByKey(project, route), { width: 200 }),
      of('start', 'From', ({ start, from }) => start || `${from.toFixed(1)} mi`, { width: 200 }),
      of('end', 'To', ({ end, to }) => end || `${to.toFixed(1)} mi`, { width: 200 }),
      of('every', 'Scheduled every (min)', ({ every }) => every, { ...number, width: 160 }),
      of('supported', RATED, ({ supports }) => (supports === null ? '' : RATINGS[supports]!), { width: 140 }),
      of('density', 'Density per acre', ({ density }) => density ?? null, { decimals: 1, width: 140 }),
      ...(segments.some(({ ranks }) => ranks) ? [of('percentile', 'Density percentile', ({ ranks }) => ranks?.density ?? null, { ...number, width: 150 })] : []),
      of('miles', 'Miles', ({ from, to }) => round(to - from, 2), { decimals: 2 }),
      of('residents', 'Residents nearby', ({ residents }) => residents, { ...number, width: 140 }),
      of('jobs', 'Jobs nearby', ({ jobs }) => jobs, number),
      ...(segments.some((one) => ridden(one) !== null) ? [of('boardings', 'Stop boardings', ridden, { ...number, width: 130 })] : []),
      of('hours', 'Revenue hours per year', ({ hours }) => hours, { ...number, width: 170 }),
    ],
    rows, more: [], isShapes: true,
  }
}
function routeReachTable(project: Project, result: RouteReachResult): ResultTable {
  const { inputs: { minutes, day = project.study.day }, output } = result
  const segments = segmentsShown(result)
  if (segments) return segmentsTable(project, day, segments)
  const { rows, of } = rowsOf(output!.routes)
  const share = (value: number | null) => round(value === null ? null : value * 100)
  const time = (value: number | null) => (value === null ? '' : timeLabel(Math.round(value)))
  return {
    label: 'Transit routes',
    columns: [
      of('rank', 'Rank', ({ reached }, at) => (reached ? at + 1 : null), { ...number, width: 80 }),
      of('number', 'Number', ({ key }) => routeShown(project, key)?.number ?? '', { width: 90 }),
      of('name', 'Name', ({ key }) => routeShown(project, key)?.name ?? nameByKey(project, key), { width: 220 }),
      of('every', 'Scheduled every (min)', ({ every }) => round(every), { ...number, width: 160 }),
      of('supported', RATED, ({ supports }) => RATINGS[supports]!, { width: 140 }),
      of('density', 'Density per acre', ({ density }) => density ?? null, { decimals: 1, width: 140 }),
      ...(output!.routes.some(({ ranks }) => ranks) ? [of('percentile', 'Density percentile', ({ ranks }) => ranks?.density ?? null, { ...number, width: 150 })] : []),
      of('miles', 'Miles', ({ segments: own }) => own?.all.at(-1)?.to ?? null, { decimals: 1 }),
      of('residents', `Residents reached in ${minutes} min`, ({ reached }) => reached?.residents ?? null, { ...number, width: 200 }),
      of('jobs', `Jobs reached in ${minutes} min`, ({ reached }) => reached?.jobs ?? null, { ...number, width: 170 }),
      of('from', 'First trip', ({ from }) => time(from), { width: 100 }),
      of('to', 'Last trip', ({ to }) => time(to), { width: 100 }),
      of('trips', 'Trips', ({ trips }) => trips, number),
      of('both', 'Both ways (%)', ({ both }) => share(both), number),
      of('direct', 'Directness (%)', ({ direct }) => share(direct), number),
      of('mph', 'Speed (mph)', ({ mph }) => mph, { decimals: 1 }),
      of('residentsNear', 'Residents nearby', ({ residents }) => residents, { ...number, width: 140 }),
      of('jobsNear', 'Jobs nearby', ({ jobs }) => jobs, number),
    ],
    rows, more: [], isShapes: true,
  }
}

/** A trip between two points is one, so that it is the shortest and the longest as well. */
const spreadIn = (one: TravelTime | undefined, id: keyof TravelSpread): number | null => (!one ? null : id === 'share' ? 100 * (one.spread?.share ?? (one.minutes === null ? 0 : 1)) : one.minutes === null ? null : one.spread ? one.spread[id] : one.minutes)
function timesTable(project: Project, { inputs, output }: TimesResult): ResultTable {
  const { pairs, grid, hexagons, before } = output!
  const isAreas = hasAreas(output!)
  if (before && inputs.measure !== 'between') {
    const found = timesPairs(output!, inputs.measure)
    const { rows, of } = rowsOf(found)
    return {
      label: output!.areas ? 'Areas' : 'Hexagons', rows, more: output!.areas ? [] : middles(grid, found, output!.cellAcres), isShapes: true,
      columns: [...areaColumns(output!, found), ...beforeAfter('value', inputs.measure === 'jobs' ? `Jobs within ${inputs.minutes} min` : 'Minutes', ({ id }, side) => found[Number(id)]![side], 0, 210), of('residents', 'Residents', ({ residents }) => residents, number)],
    }
  }
  if (before) {
    const { rows, of } = rowsOf(pairs)
    const part = (id: 'minutes' | 'walk' | 'wait' | 'ride', label: string) => beforeAfter(id, label, (row, side) => { const one = (side === 'before' ? before.pairs : pairs)[Number(row.id)]; return !one || one.minutes === null ? null : one[id] }, 1, 150)
    const spread = (id: keyof TravelSpread, label: string) => beforeAfter(id, label, (row, side) => spreadIn((side === 'before' ? before.pairs : pairs)[Number(row.id)], id), 1, 150)
    return {
      label: 'Trips', rows, more: [], isShapes: true,
      columns: [
        of('from', 'From', ({ from }) => nameByKey(project, from), { width: 220 }), of('to', 'To', ({ to }) => nameByKey(project, to), { width: 220 }),
        ...part('minutes', isAreas ? 'Median minutes' : 'Minutes'),
        ...(isAreas ? [...spread('shortest', 'Shortest'), ...spread('most', '9 in 10 within'), ...spread('longest', 'Longest'), ...spread('share', 'With a trip (%)')] : [...part('walk', 'Walk'), ...part('wait', 'Wait'), ...part('ride', 'Ride')]),
      ],
    }
  }
  if (inputs.measure !== 'between') {
    const { rows, of } = rowsOf(hexagons)
    const label = inputs.measure === 'jobs' ? `Jobs within ${inputs.minutes} min` : 'Minutes'
    return { label: output!.areas ? 'Areas' : 'Hexagons', columns: [...areaColumns(output!, hexagons), of('value', label, ({ value }) => value, { ...number, width: 160 }), of('residents', 'Residents', ({ residents }) => residents, number)], rows, more: output!.areas ? [] : middles(grid, hexagons, output!.cellAcres), isShapes: true }
  }
  const { rows, of } = rowsOf(pairs)
  const minutes = (id: 'walk' | 'wait' | 'ride', label: string) => of(id, label, (one) => (one.minutes === null || one.spread ? null : one[id]), { decimals: 1 })
  return {
    label: 'Trips', isShapes: true,
    columns: [
      of('from', 'From', ({ from }) => nameByKey(project, from), { width: 220 }),
      of('to', 'To', ({ to }) => nameByKey(project, to), { width: 220 }),
      of('minutes', isAreas ? 'Median minutes' : 'Minutes', ({ minutes: all }) => all, { decimals: 1 }),
      ...(isAreas ? [['shortest', 'Shortest'], ['most', '9 in 10 within'], ['longest', 'Longest'], ['share', 'With a trip (%)']] as const : []).map(([id, label]) => of(id, label, (one) => spreadIn(one, id), { decimals: 1, width: 130 })),
      ...(isAreas && pairs.every(({ spread }) => spread) ? [] : [minutes('walk', 'Walk'), minutes('wait', 'Wait'), minutes('ride', 'Ride'),
      of('transfers', 'Transfers', (one) => (one.minutes === null || !one.ride ? null : one.transfers), number)]),
    ],
    rows, more: [],
  }
}

/** What each transit route runs, and with two networks whether its change is a major one. */
function runsTable(project: Project, { inputs, output }: EquityResult): ResultTable {
  const { routes: after, before } = output!
  const figures: { id: 'miles' | 'hours' | 'trips' | 'span'; label: string; digits: number }[] = [
    { id: 'miles', label: 'Route miles', digits: 1 }, { id: 'hours', label: 'Revenue hours per year', digits: 0 }, { id: 'span', label: 'Weekday span (hours)', digits: 1 }, { id: 'trips', label: 'Trips per year', digits: 0 },
  ]
  if (!before) {
    const { columns, rows } = routeRows(project, inputs, after)
    return { label: 'Transit routes', rows, more: [], columns: [...columns, ...figures.map(({ id, label, digits }): Column<Line> => ({ id, label, width: 180, decimals: digits, value: (row) => round(after[row.id]?.[id], digits) }))] }
  }
  const { major } = policyOf(project.study)
  const { rows, columns, of } = pairRows(project, inputs, before.routes, after, ({ miles, hours, trips, span }) => [miles, hours, trips, span], runsTogether)
  const changed = (row: Line) => changeOf(of(row, 'before'), of(row, 'after'), major)
  return {
    label: 'Transit routes', rows, more: [],
    columns: [
      ...columns, { id: 'major', label: 'Major change', width: 180, isList: true, value: (row) => majorText(changed(row)) },
      ...figures.flatMap(({ id, label, digits }): Column<Line>[] => [
        ...beforeAfter(id, label, (row, side) => of(row, side)?.[id] ?? null, digits, 230),
        ...(id === 'trips' ? [] : [{ id: `${id}percent`, label: `${label.replace(' per year', '')}, change (%)`, width: 210, decimals: 1, value: (row: Line) => { const { status, changes } = changed(row); return status === 'changed' || status === 'same' ? round(changes[id], 1) : null } }]),
      ]),
    ],
  }
}
/** Both measures for each group, whichever the policy goes by. */
function bearersTable(project: Project, { output }: EquityResult): ResultTable {
  const { everyone, groups, before } = output!
  const { limit } = policyOf(project.study)
  const { rows, of } = rowsOf((Object.keys(groups) as EquityGroup[]).map((id) => ({ id, own: judged(everyone, groups[id]), residents: groups[id].residents })))
  const share = { decimals: 1, width: 190 }
  return {
    label: 'Groups', rows, more: [],
    columns: [
      of('group', 'Group', ({ id }) => GROUP_NAMES[id], { width: 180 }), of('residents', 'Residents', ({ residents }) => round(residents), number), of('share', 'Share of residents (%)', ({ own }) => round(own.share.residents, 1), share),
      ...(before ? [
        of('trips', 'Share of trips, existing (%)', ({ own }) => round(own.share.before, 1), share), of('lost', 'Share of trips lost (%)', ({ own }) => round(own.share.lost, 1), share), of('gained', 'Share of trips gained (%)', ({ own }) => round(own.share.gained, 1), share),
        of('before', 'Weekly trips nearby, existing', ({ own }) => round(own.each.group.before), { ...number, width: 220 }), of('after', 'Weekly trips nearby, proposed', ({ own }) => round(own.each.group.after), { ...number, width: 220 }),
        of('change', 'Change (%)', ({ own }) => round(own.each.group.change, 1), { decimals: 1 }), of('others', 'Change for others (%)', ({ own }) => round(own.each.others.change, 1), { decimals: 1, width: 170 }),
        of('ratio', 'Ratio', ({ own }) => round(own.ratio, 2), { decimals: 2 }), of('limit', 'Limit', () => limitText(limit), { width: 120 }), of('result', 'Result', ({ own }) => VERDICTS[own.isOver[limit.kind](limit.value) ? 'over' : 'within'], { width: 120 }),
      ] : [
        of('after', 'Weekly trips nearby', ({ own }) => round(own.each.group.after), { ...number, width: 190 }), of('others', 'Weekly trips nearby, others', ({ own }) => round(own.each.others.after), { ...number, width: 250 }),
        of('ratio', 'Ratio', ({ id }) => round(accessRatio(everyone, groups[id]), 2), { decimals: 2 }),
      ]),
    ],
  }
}
export const VERDICTS = { over: 'Over limit', within: 'Within limit' }
function bearersMap({ output }: EquityResult): ResultTable {
  const found = equityPairs(output!)
  const { rows, of } = rowsOf(found)
  return {
    label: output!.areas ? 'Areas' : 'Hexagons', rows, more: output!.areas ? [] : middles(output!.grid, found, output!.cellAcres), isShapes: true,
    columns: [
      ...areaColumns(output!, found),
      ...(output!.before ? beforeAfter('trips', 'Weekly trips', ({ id }, side) => found[Number(id)]![side], 0, 170) : [of('trips', 'Weekly trips', ({ after }) => round(after), number)]),
      of('residents', 'Residents', ({ residents }) => round(residents), number),
      ...(['minority', 'lowIncome'] as const).map((group) => of(group, `${GROUP_NAMES[group]} (%)`, (one) => round(one[group] * 100, 1), { decimals: 1, width: 190 })),
    ],
  }
}

const jobs = (value: number): Cell => roundJobs(value) ?? jobsText(value)
const change = (value: number): Cell => (value < 0.5 ? 0 : jobs(value))
/** Every pair of places, with what trip its commutes have. `output` can be that of the lines over a map of areas. */
function connectionsTable(result: FlowsResult, output: Connections): ResultTable {
  const pay = payOf(result)
  const { [pay]: all, changed } = output.total
  const { pairs, city, first } = linesOf(result)!
  const { rows, of } = rowsOf(pairs)
  const [kinds, total] = [tripKinds(output), commutesIn(all)]
  const label = `Within ${output.minutes} min (%)`
  const [name, percent] = [{ width: 200 }, { ...number, width: 150 }]
  const columns = [of('home', 'Home', ({ from }) => from.name, name), of('work', 'Work', ({ to }) => to.name, name), of('jobs', 'Workers', (pair) => jobs(pair.all), number), of('share', 'Share of workers there (%)', ({ share }) => (share ? Number(share.slice(0, -1)) : null), { ...number, width: 190 })]
  const base = { label: first ? 'Transit trips' : 'Connections', rows, more: [], arrowOf: (row: number) => first + row, ...(!first && { isShapes: true }) }
  // The total is of all places.
  const sum = (own: Record<string, Cell>) => (city ? {} : { total: { home: 'Total', jobs: jobs(total.all), ...own } })
  if (output.isPlain) return { ...base, columns, ...sum({}) }
  if (output.before) {
    const was = commutesIn(output.before.total[pay])
    return {
      ...base,
      columns: [
        ...columns, of('before', `${label}, existing`, (pair) => partOf(pair.before!.connected, pair.all), { ...number, width: 190 }), of('after', `${label}, proposed`, (pair) => partOf(pair.connected, pair.all), { ...number, width: 190 }),
        ...CHANGES_OF_TRIP.map((id, i) => of(id, CHANGE_NAMES[id], (pair) => change(pair.changed[i]!), percent)),
      ],
      ...sum({ before: partOf(was.connected, was.all), after: partOf(total.connected, total.all), ...Object.fromEntries(CHANGES_OF_TRIP.map((id, i) => [id, change(changed![pay][i]!)])) }),
    }
  }
  return {
    ...base,
    columns: [
      ...columns, of('gap', 'Workers without a trip', (pair) => jobs(pair.gap), percent), of('connected', label, (pair) => partOf(pair.connected, pair.all), percent),
      ...kinds.map((kind) => of(kind.id, `${kind.label} (%)`, (pair) => partOf(pair.jobs[kind.at]!, pair.all), { ...number, width: 80 + 7 * kind.label.length })),
    ],
    ...sum({ gap: jobs(total.gap), connected: partOf(total.connected, total.all), ...Object.fromEntries(kinds.map(({ id, at }) => [id, partOf(all[at]!, total.all)])) }),
  }
}
/** Every place at the other end, and the tracts of the map. */
function flowTables(result: FlowsResult, output: CommuteFlows): ResultTable[] {
  const side = sideOf(result)
  const { places, ...total } = output[side]
  const found = mappedFlows(result)
  const [byPlace, byTract] = [rowsOf(places), rowsOf(found)]
  return [
    {
      label: 'Places', arrowOf: (row) => arrowTo(result, places[row]!.id), rows: byPlace.rows, more: [byPlace.of('id', 'Census ID', ({ id }) => id)],
      columns: [
        byPlace.of('place', ENDS[side], ({ name }) => name, { width: 240 }), byPlace.of('jobs', 'Workers', ({ all }) => jobs(all), number), byPlace.of('share', 'Share (%)', ({ all }) => shareOf(all, total.all), { width: 110 }),
        ...(side === 'home' ? [byPlace.of('own', 'Share of its workers (%)', ({ all, workers }) => (workers ? shareOf(all, workers.all) : null), { ...number, width: 180 })] : []),
        byPlace.of('low', 'Workers to $1,250 a month', ({ low }) => jobs(low), { ...number, width: 180 }), byPlace.of('lowShare', 'Share of those (%)', ({ low }) => shareOf(low, total.low), { width: 150 }),
      ],
      total: { place: 'Total', jobs: jobs(total.all), low: jobs(total.low) },
    },
    ...(found.length ? [{
      label: 'Tracts', rows: byTract.rows, more: [], isShapes: true,
      columns: [
        byTract.of('tract', 'Census tract', ({ geoid }) => geoid, { width: 130 }), byTract.of('jobs', 'Workers', ({ all }) => jobs(all), number), byTract.of('low', 'Workers to $1,250 a month', ({ low }) => jobs(low), { ...number, width: 180 }),
        byTract.of('perSqMi', 'Workers per sq mi', ({ perSqMi, ...own }) => (own[payOf(result)] < FEWEST ? null : twoDigits(perSqMi)), { width: 130 }),
      ],
    }] : []),
    ...(output.links && isRidden(result.inputs.lines) ? [connectionsTable(result, output.links)] : []),
  ]
}

/** None until there is an answer. `times` are those of the timeline, while it shows. */
export function resultTables(project: Project, inProject: Result, times: TimesByDay | null = null): ResultTable[] {
  const result = asAnswered(inProject)
  if (!result.output) return []
  switch (result.kind) {
    case 'adaArea': return [
      ...(isCompared(result) ? [changeTable(result), ...adaSides(result).map((name, i) => adaTable(project, name, i ? result.output! : result.output!.before!)).reverse()] : [adaTable(project, 'Transit routes', result.output)]),
      ...(times ? [byTimeTable(times, result)] : []),
    ]
    case 'paratransit': return [paratransitTable(project, result), paratransitMap(result)]
    case 'microtransit': return microtransitTables(project, result)
    case 'commingling': return comminglingTables(project, result)
    case 'coverage': return isCompared(result) ? [coverageChange(project, result), groupsChange(result)] : [coverageTable(project, result), groupsTable(result)]
    case 'equity': return [runsTable(project, result), bearersTable(project, result), bearersMap(result)]
    case 'frequency': return [...corridorTable(project, result), frequencyTable(project, result), ...serviceByRoute(project, result), ...byHourTable(result)]
    case 'reach': return [reachTable(project, result)]
    case 'areaProfile': return result.output.over ? [periodsTable(result, result.output.over), ...jobYearsTable(result.output.over), profileTable(project, result)] : [profileTable(project, result)]
    case 'flows': return !result.output.years.length ? [] : isConnections(result.output) ? [connectionsTable(result, result.output)] : flowTables(result, result.output)
    case 'demand': return [isCompared(result) ? demandChange(result) : demandTable(result)]
    case 'routeReach': return [routeReachTable(project, result)]
    case 'times': return [timesTable(project, result)]
    case 'cost': return [isCompared(result) ? costChange(project, result) : costTable(project, result)]
    case 'ridership': return [ridersTable(project, result), ...peersTable(project, result)]
    case 'stops': return result.output.transfers ? transferTables(project, result.output.transfers) : [stopsTable(project, result), ...(result.output.waits?.length ? [waitsTable(project, result)] : [])]
  }
}
