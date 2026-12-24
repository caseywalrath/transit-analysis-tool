// What this app and the costing tool (caseywalrath/transit-costing-tool) share, and what can be told from it. Both are published at one
// address, so they share this browser's storage. They meet in one small database (src/costingLink.ts), and neither reads the other's own.
//
// The costing tool keeps the same shapes in `src/application/link/linkRecord.ts` and `linkRows.ts` (its Decision 0100). Change both at once,
// with a new version. `test/fixtures/costing-link/pair.json` is the same file in both repositories, and a test on each side goes by it.
import type { LngLat } from '../engines/paths.ts'
import type { DayType, NetworkName } from './types.ts'

export const LINK_VERSION = 1
export interface Named { id: string; name: string }

/** Cost from the blocks of both sides, or from their trips with a share for layover. */
export type LinkBasis = 'blocks' | 'estimate'
export interface LinkSide {
  scenario: Named
  tripProfile: Named
  /** Null when cost comes from the estimate alone. */
  blockingScenario: Named | null
}

/** One pair, by link id. The costing tool writes `costing` and both sides. This app writes `analysis` and `taken`, and a side as null when its layer is deleted. */
export interface CostingLink {
  version: typeof LINK_VERSION
  /** The project here. Null until there is one. */
  analysis: Named | null
  /** The project there. */
  costing: Named
  existing: LinkSide | null
  proposed: LinkSide | null
  taken: TakenLink | null
  /** What the costing tool has taken of what was sent from here. This app clears it once it has seen to that. */
  applied?: AppliedRoute[]
}
export interface AppliedRoute {
  /** In the costing tool. */
  route: string
  /** Here, and what it was like when it was sent. */
  from: string
  mark: string
  /** The record there that each stop which was new has become, by its id here. */
  stops: Record<string, string>
  /** Of a copy: the fingerprint of the original's line and stops with the changes in it. */
  line?: string
}
/** Which of `applied` the costing tool still has. Undoing it there takes it away again, and then the copy here is all there is of it. */
export const stillApplied = (applied: readonly AppliedRoute[], published: PublishedLink | null): AppliedRoute[] => {
  const routes = SIDES.flatMap((name) => published?.[name]?.routes ?? [])
  return applied.filter(({ route, line }) => routes.some(({ id, marks }) => id === route && (line === undefined || line === marks.line)))
}
/** What this app has, by the id of the transit route in the costing tool. */
export interface TakenLink {
  basis: LinkBasis
  /** Someone chose it, so it does not follow what is there. */
  chosen: boolean
  existing: Record<string, TakenRoute> | null
  proposed: Record<string, TakenRoute> | null
}
export interface TakenRoute { number: string; name: string; line: string; trips: string; cost: string | null; every: number | null }

/** What the costing tool says about a pair, by link id. */
export interface PublishedLink {
  version: typeof LINK_VERSION
  /** Null without a rate. */
  cost: LinkCost | null
  existing: PublishedSide | null
  proposed: PublishedSide | null
}
export interface LinkCost {
  /** Whose money every cost is in. */
  year: number
  /** Of a revenue hour. */
  perHour: number
  /** For estimates here. Null where the costing tool has none. */
  layoverPercent: number | null
  deadheadPercent: number | null
  days: Record<DayType, number>
}
/** Why a transit route is not in the feed. */
export type RouteGap = 'locations' | 'direction' | 'times'
/** Why a side has no figures. */
export type FigureGap = 'rate' | 'layover' | 'blocks' | 'invalid'
export interface PublishedSide {
  /** It is gone there. The rest is as it last was. */
  removed: boolean
  /** A GTFS file, zipped. Null when none of its transit routes could be written. */
  feed: ArrayBuffer | null
  routes: PublishedRoute[]
  /** Which records there each `stop_id` stands for. */
  stops: Record<string, string[]>
  /** Of all of it, since transit routes can share blocks. */
  figures: Record<LinkBasis, LinkFigures | null>
  gaps: Record<LinkBasis, FigureGap | null>
}
export interface PublishedRoute {
  /** Its `route_id` too. */
  id: string
  number: string
  name: string
  /** A `shape_id` is a pattern's id. */
  patterns: Named[]
  gaps: RouteGap[]
  /** Where one differs from what was taken, something waits. */
  marks: { line: string; trips: string; cost: Record<LinkBasis, string | null> }
  /** Minutes between trips at midday on weekdays. */
  every: number | null
  figures: Record<LinkBasis, LinkFigures | null>
}
export interface LinkFigures {
  days: Record<DayType, LinkDayFigures | null>
  /** Holidays and days of any other kind are only in here. */
  year: { trips: number; hours: number; miles: number | null; cost: number }
}
/** `vehicles` come from blocks. An estimate has none. */
export interface LinkDayFigures { trips: number; hours: number; cost: number; vehicles: number | null }

/** What was changed or drawn here and sent, by link id. The costing tool deletes a side once someone there has gone through it. */
export interface LinkChanges {
  version: typeof LINK_VERSION
  /** Of this time that something was sent. */
  id: string
  existing: SentSide | null
  proposed: SentSide | null
}
export interface SentSide {
  /** Copies of transit routes of the costing tool. */
  routes: SentRoute[]
  /** Those that it does not have. Each `id` is a `route_id` in `feed`, a zipped GTFS file. */
  drawn: SentName[]
  feed: ArrayBuffer | null
}
export interface SentName {
  id: string
  /** Its id here, and a fingerprint of what is sent. */
  from: string
  mark: string
  number: string
  name: string
}
export interface SentRoute extends SentName { patterns: SentPattern[] }
export interface SentPattern {
  /** Those there with this line and these stops. */
  ids: string[]
  /** Null when it is the same as there. */
  line: LngLat[] | null
  /** In the order of the trips. */
  stops: SentStop[]
  gone: { name: string; records: string[] }[]
}
export interface SentStop {
  /** Of the point here. */
  id: string
  /** What it stands for there: what `stops` of the published side has for its `stop_id`. Empty for a new one. */
  records: string[]
  name: string
  code: string
  at: LngLat
  /** Miles along the line. */
  mi: number
  /** The pattern there does not have it. */
  isNew: boolean
  isMoved: boolean
  isRenamed: boolean
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null
const isNamed = (value: unknown): value is Named => isRecord(value) && typeof value.id === 'string' && typeof value.name === 'string'
const isSide = (value: unknown): boolean => value === null || (isRecord(value) && isNamed(value.scenario) && isNamed(value.tripProfile) && (value.blockingScenario === null || isNamed(value.blockingScenario)))
/** Null for anything that is not a record of this version, which is as good as absent. */
export function costingLinkOf(record: unknown): CostingLink | null {
  if (!isRecord(record) || record.version !== LINK_VERSION || !isNamed(record.costing) || !isSide(record.existing) || !isSide(record.proposed)) return null
  if ((record.analysis !== null && !isNamed(record.analysis)) || (record.taken !== null && !isRecord(record.taken))) return null
  if (record.applied !== undefined && !Array.isArray(record.applied)) return null
  return record as unknown as CostingLink
}
export function publishedLinkOf(record: unknown): PublishedLink | null {
  if (!isRecord(record) || record.version !== LINK_VERSION) return null
  const holds = (side: unknown) => side === null || (isRecord(side) && Array.isArray(side.routes) && isRecord(side.figures))
  return holds(record.existing) && holds(record.proposed) ? record as unknown as PublishedLink : null
}
export function linkChangesOf(record: unknown): LinkChanges | null {
  if (!isRecord(record) || record.version !== LINK_VERSION || typeof record.id !== 'string') return null
  const holds = (side: unknown) => side === null || (isRecord(side) && Array.isArray(side.routes) && Array.isArray(side.drawn))
  return holds(record.existing) && holds(record.proposed) ? record as unknown as LinkChanges : null
}

export const SIDES = ['existing', 'proposed'] as const satisfies NetworkName[]
type Costed = Pick<PublishedSide, 'figures'> | null
/** The basis of both sides: blocks where both have them, unless someone chose the estimate. */
export function basisOf(sides: Record<NetworkName, Costed>, chosen: LinkBasis | null): LinkBasis {
  const there = SIDES.flatMap((name) => sides[name] ?? [])
  return there.length && there.every(({ figures }) => figures.blocks) ? chosen ?? 'blocks' : 'estimate'
}

/** `none`: there is nothing to have. `notThere`: the costing tool does not have it. */
export type LinkCell = 'same' | 'new' | 'changed' | 'removed' | 'none' | 'notThere' | RouteGap | { from: number; to: number }
/** What differs between a copy and the transit route in the costing tool. */
export type ChangeKind = 'line' | 'moved' | 'renamed' | 'added' | 'gone'
export interface LinkRow {
  routeId: string
  number: string
  name: string
  /** Its line, stops, number and name. */
  line: LinkCell
  trips: LinkCell
  cost: LinkCell
  /** What was changed here, and the drawn transit route that has it. */
  changes: ChangeKind[]
  from?: string
}
export type SideProblem = 'removed' | 'locations' | Exclude<FigureGap, 'blocks'>
export interface LinkSideRows {
  name: NetworkName
  side: LinkSide
  /** Said once, and not at every transit route. */
  problems: SideProblem[]
  rows: LinkRow[]
}
/** What this app has beside what the costing tool has. */
export function linkRows(link: Pick<CostingLink, NetworkName | 'taken'>, published: PublishedLink): LinkSideRows[] {
  // What is published can still have a side that is gone from the link.
  const basis = basisOf({ existing: link.existing && published.existing, proposed: link.proposed && published.proposed }, link.taken?.chosen ? link.taken.basis : null)
  return SIDES.flatMap((name) => {
    const [side, own] = [link[name], published[name]]
    return side && own ? [{ name, side, problems: problemsOf(own, basis), rows: own.removed ? [] : rowsOf(own, link.taken?.[name] ?? null, link.taken?.basis, basis) }] : []
  })
}
/** What of each kind there is in what was changed here. */
export function kindsOf({ patterns }: Pick<SentRoute, 'patterns'>): ChangeKind[] {
  const has = (is: (stop: SentStop) => boolean) => patterns.some(({ stops }) => stops.some(is))
  const found: Record<ChangeKind, boolean> = {
    line: patterns.some(({ line }) => line), moved: has(({ isMoved }) => isMoved), renamed: has(({ isRenamed }) => isRenamed), added: has(({ isNew }) => isNew), gone: patterns.some(({ gone }) => gone.length),
  }
  return (Object.keys(found) as ChangeKind[]).filter((kind) => found[kind])
}
/** The rows with what was changed here in them, and those that the costing tool does not have after them. */
export function withChanges(sides: LinkSideRows[], changes: Record<NetworkName, Pick<SentSide, 'routes' | 'drawn'> | null>): LinkSideRows[] {
  return sides.map((side) => {
    const own = changes[side.name]
    if (!own) return side
    const rows = side.rows.map((row) => { const route = own.routes.find(({ id }) => id === row.routeId); return route ? { ...row, changes: kindsOf(route), from: route.from } : row })
    return { ...side, rows: [...rows, ...own.drawn.map(({ id, from, number, name }): LinkRow => ({ routeId: id, from, number, name, line: 'notThere', trips: 'none', cost: 'none', changes: [] }))] }
  })
}
const cellsOf = ({ line, trips, cost }: LinkRow): LinkCell[] => [line, trips, cost]
const isWaiting = (cell: LinkCell) => typeof cell === 'object' || cell === 'new' || cell === 'changed' || cell === 'removed'
/** Whether an update would bring something. The trips of a transit route that cannot be drawn do not come. */
export const waits = ({ line, trips, cost }: LinkRow): boolean => isWaiting(line) || isWaiting(cost) || (line === 'same' && isWaiting(trips))
/** Nothing waits, and nothing is missing. */
export const isSettled = (row: LinkRow): boolean => !row.changes.length && cellsOf(row).every((cell) => cell === 'same' || cell === 'none')
/** The first side with trips outside a block, which keeps cost from coming from blocks. */
export const notFullyBlocked = (link: Pick<CostingLink, NetworkName>, published: PublishedLink): NetworkName | null =>
  SIDES.find((name) => link[name] && published[name] && !published[name].removed && published[name].gaps.blocks === 'blocks') ?? null

const lacksEveryPlace = ({ routes }: PublishedSide) => routes.length > 1 && routes.every(({ gaps }) => gaps.includes('locations'))
function problemsOf(own: PublishedSide, basis: LinkBasis): SideProblem[] {
  if (own.removed) return ['removed']
  const gap = own.gaps[basis]
  return [...(lacksEveryPlace(own) ? ['locations' as const] : []), ...(gap && gap !== 'blocks' ? [gap] : [])]
}
function rowsOf(own: PublishedSide, taken: Record<string, TakenRoute> | null, takenBasis: LinkBasis | undefined, basis: LinkBasis): LinkRow[] {
  const noPlaces = lacksEveryPlace(own)
  const rows = own.routes.map((route): LinkRow => {
    const { id, number, name, gaps: [gap], marks } = route
    const before = taken?.[id]
    const cost = marks.cost[basis]
    return {
      routeId: id, number, name,
      line: gap ? (gap === 'locations' && noPlaces ? 'none' : gap) : !before ? 'new' : before.line === marks.line ? 'same' : 'changed',
      trips: tripsCell(route, before),
      cost: cost === null ? 'none' : !before ? 'new' : takenBasis === basis && before.cost === cost ? 'same' : 'changed',
      changes: [],
    }
  })
  const there = new Set(own.routes.map(({ id }) => id))
  return [...rows, ...Object.entries(taken ?? {}).flatMap(([routeId, { number, name }]): LinkRow[] => (there.has(routeId) ? [] : [{ routeId, number, name, line: 'removed', trips: 'none', cost: 'none', changes: [] }]))]
}
function tripsCell({ every, marks }: PublishedRoute, before: TakenRoute | undefined): LinkCell {
  if (!before) return 'new'
  if (before.trips === marks.trips) return 'same'
  return before.every !== null && every !== null && before.every !== every ? { from: before.every, to: every } : 'changed'
}
