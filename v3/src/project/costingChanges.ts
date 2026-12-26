// What was changed here of the transit routes that came from the costing tool, and what it does not have. That is what is sent there. Once it
// has taken a copy, the original shows again with the changes in it.
import { hashOf } from '../engines/hash.ts'
import { distFt } from '../engines/paths.ts'
import { adaOf, setAda } from './ada.ts'
import { removeItems, renameRoute } from './arrange.ts'
import { SIDES, type AppliedRoute, type SentName, type SentPattern, type SentRoute, type SentSide } from './costingRecord.ts'
import { canRun } from './gtfsOut.ts'
import { findUsage } from './items.ts'
import { patternOut } from './network.ts'
import { feedKey, isFeed, membershipOf, routeKey, setMembership } from './routes.ts'
import { patternsOf, stopsOf } from './transit.ts'
import type { Copied, Id, LngLat, NetworkName, Pattern, PointFeature, Project, Riders, TransitRoute } from './types.ts'

/** Which records each stop of a side stands for in the costing tool, by `stop_id`. */
export type StopRecords = Record<string, string[]>
export type Changes = Record<NetworkName, Pick<SentSide, 'routes' | 'drawn'> | null>

type Drawings = Pick<Project, 'features'>
const pointOf = ({ features }: Drawings, id: Id): PointFeature | null => { const point = features[id]; return point?.type === 'point' ? point : null }
const text = (at: LngLat) => at.map((value) => value.toFixed(6)).join()
const isSame = (a: LngLat, b: LngLat) => text(a) === text(b)
/** Of the whole drawing, so that moving the stop where a short turn ends is not another line. */
function lineMark({ features }: Drawings, { path: { featureId, reversed } }: Pattern): string {
  const feature = features[featureId]
  const path = feature?.type === 'line' || feature?.type === 'route' ? feature.path.map(text) : []
  return hashOf((reversed ? path.toReversed() : path).join(' '))
}
const restMark = ({ number, name, mode, color, schedule, speedMph, costPerHour, notes, directions }: TransitRoute): string => hashOf(JSON.stringify(
  [number, name, mode, color, schedule, speedMph, costPerHour, notes, directions.map((one) => [one.name, one.patterns.map(({ id, name: called, schedule: own, runMinutes }) => [id, called, own, runMinutes])])],
))

/** How a copy is now, with what it stands for in the costing tool: the shapes of each pattern, and each stop. */
export function copiedOf(project: Drawings, route: TransitRoute, shapes: Record<Id, string[]>, stops: Record<Id, { id: string; records?: string[] | undefined }>): Copied {
  const patterns = patternsOf(route).filter(({ id }) => shapes[id]).map((pattern) => ({ pattern, own: stopsOf(project, pattern) }))
  const used = [...new Set(patterns.flatMap(({ own }) => own))]
  return {
    rest: restMark(route),
    patterns: Object.fromEntries(patterns.map(({ pattern, own }) => [pattern.id, { ids: shapes[pattern.id]!, line: lineMark(project, pattern), stops: own }])),
    stops: Object.fromEntries(used.flatMap((id) => {
      const [stop, point] = [stops[id], pointOf(project, id)]
      return stop && point ? [[id, { id: stop.id, name: point.name, at: [...point.at], ...(stop.records && { records: stop.records }) }]] : []
    })),
  }
}

/** Null when nothing differs. */
function sentRoute(project: Drawings, route: TransitRoute, copied: Copied, id: string, records: StopRecords): SentRoute | null {
  const patterns = route.directions.flatMap(({ id: way, patterns: all }) => all.flatMap((pattern): SentPattern[] => {
    const was = copied.patterns[pattern.id]
    if (!was) return []
    const { path, stops } = patternOut(project, route, way, pattern, [])
    const recordsOf = (point: Id) => { const known = copied.stops[point]; return known ? known.records ?? records[known.id] ?? [] : [] }
    return [{
      ids: was.ids, line: lineMark(project, pattern) === was.line ? null : [...path],
      stops: stops.map(({ id: at, mi }) => {
        const [point, before] = [pointOf(project, at)!, copied.stops[at]]
        return {
          id: at, records: recordsOf(at), name: point.name, code: point.stopCode ?? '', at: point.at, mi,
          isNew: !was.stops.includes(at), isMoved: !!before && !isSame(before.at, point.at), isRenamed: !!before && before.name !== point.name,
        }
      }),
      gone: was.stops.filter((point) => !stops.some((stop) => stop.id === point)).map((point) => ({ name: copied.stops[point]?.name ?? '', records: recordsOf(point) })),
    }]
  }))
  const differs = patterns.some(({ line, stops, gone }) => line || gone.length || stops.some(({ isNew, isMoved, isRenamed }) => isNew || isMoved || isRenamed))
  if (!differs) return null
  // Records are left out: they can become known later, and change nothing here.
  const mark = hashOf(JSON.stringify(patterns.map(({ ids, line, stops, gone }) => [ids, line, stops.map(({ records: _, ...stop }) => stop), gone.map(({ name }) => name)])))
  return { id, from: route.id, mark, number: route.number, name: route.name, patterns }
}
/** Of a transit route that the costing tool does not have. */
export function drawnMark(project: Drawings, route: TransitRoute): string {
  const stops = [...new Set(patternsOf(route).flatMap(({ stopIds }) => stopIds))].flatMap((id) => { const point = pointOf(project, id); return point ? [[id, point.name, point.stopCode, point.at]] : [] })
  return hashOf(JSON.stringify([restMark(route), patternsOf(route).map((pattern) => [lineMark(project, pattern), pattern.path.from, pattern.path.to, stopsOf(project, pattern)]), stops]))
}

/** What the costing tool does not have yet, for each side of the pair. Those in `applied` are there, and have yet to come back. */
export function changesIn(project: Project, records: Partial<Record<NetworkName, StopRecords | undefined>> = {}, applied: readonly AppliedRoute[] = []): Changes {
  const { costing: pair, transitRoutes, order } = project
  const isDone = ({ from, mark }: SentName) => applied.some((one) => one.from === from && one.mark === mark)
  const drawnRoutes = order.flatMap((id) => transitRoutes[id] ?? [])
  const sideOf = (name: NetworkName) => {
    const side = pair?.[name]
    if (!side) return null
    const routes: SentRoute[] = []
    const drawn: SentName[] = []
    for (const route of drawnRoutes) {
      const original = route.replaces?.length ? feedKey(route.replaces[0]!) : null
      if (original && SIDES.some((one) => pair[one]?.layerId === original.layerId)) {
        const sent = original.layerId === side.layerId && route.copied ? sentRoute(project, route, route.copied, original.id, records[name] ?? {}) : null
        if (sent && !isDone(sent)) routes.push(sent)
      } else if (isIn(project, route, name) && canRun(project, route)) {
        const one: SentName = { id: route.id, from: route.id, mark: drawnMark(project, route), number: route.number, name: route.name }
        if (!isDone(one)) drawn.push(one)
      }
    }
    return { routes, drawn }
  }
  return { existing: sideOf('existing'), proposed: sideOf('proposed') }
}
/** A transit route that is in both networks goes to both sides, unless those are the same scenario there. */
function isIn(project: Project, { id }: TransitRoute, name: NetworkName): boolean {
  const network = membershipOf(project, id)
  if (network !== 'both') return network === name
  const { existing, proposed } = project.costing!
  return name === 'proposed' ? !!proposed || !existing : !proposed || proposed.scenario.id !== existing?.scenario.id
}
export const isAnyIn = (changes: Changes): boolean => SIDES.some((name) => changes[name] && (changes[name].routes.length > 0 || changes[name].drawn.length > 0))
/** Whether copies were changed, apart from what the costing tool never had. */
export const isAnyChanged = (changes: Changes): boolean => SIDES.some((name) => !!changes[name]?.routes.length)

/** A stop this close to one of the feed is the same one. */
const SAME_FT = 50
/**
 * After an update, which has the feeds with what the costing tool took. The original shows again in place of its copy, with the counts, class,
 * ADA paratransit and network that this app keeps. One whose schedule was changed here stays, and goes by how it is now. `stops` are those of each feed.
 */
export function takeApplied(draft: Project, applied: readonly AppliedRoute[], records: Partial<Record<NetworkName, StopRecords | undefined>>, stops: Record<Id, readonly { id: string; at: LngLat }[]>): void {
  const { costing: pair } = draft
  if (!pair) return
  const changes = changesIn(draft, records)
  const [done, came] = [new Set<Id>(), new Set<Id>()]
  for (const { route: routeId, from, mark, stops: made } of applied) {
    const own = draft.transitRoutes[from]
    const name = SIDES.find((one) => pair[one]?.layerId && pair[one].routes.some(({ id, gaps }) => id === routeId && !gaps.length))
    if (!own || !name) continue
    const layer = draft.layers[pair[name]!.layerId!]
    if (!isFeed(layer)) continue
    const key = routeKey(layer.id, routeId)
    const isAsSent = own.copied ? !!changes[name]?.routes.some((one) => one.from === from && one.mark === mark) : drawnMark(draft, own) === mark
    if (!isAsSent || (own.copied && own.copied.rest !== restMark(own))) {
      if (!own.copied) own.replaces = [key]
      else if (isAsSent) {
        const idOf = (record: string | undefined) => Object.entries(records[name] ?? {}).find(([, all]) => record !== undefined && all.includes(record))
        const added = Object.entries(made).flatMap(([point, record]) => { const found = idOf(record); return found ? [[point, { id: found[0], records: found[1] }] as const] : [] })
        own.copied = copiedOf(draft, own, Object.fromEntries(Object.entries(own.copied.patterns).map(([id, { ids }]) => [id, [...ids]])), { ...own.copied.stops, ...Object.fromEntries(added) })
      }
      continue
    }
    const riders = (layer.source.riders ??= { routes: {}, stops: {} })
    if (own.riders) riders.routes[routeId] = own.riders
    for (const id of new Set(patternsOf(own).flatMap(({ stopIds }) => stopIds))) {
      const point = pointOf(draft, id)
      if (point?.riders) countAt(riders.stops, stops[layer.id] ?? [], point.at, point.riders)
    }
    if (!Object.keys(riders.routes).length && !Object.keys(riders.stops).length) delete layer.source.riders
    if (own.standard) (layer.source.standards ??= {})[routeId] = own.standard
    setAda(draft, key, own.mode, adaOf(draft, own.id, own.mode))
    // Where the pair has both sides, each layer is one of the networks.
    if (!own.copied && !(pair.existing && pair.proposed)) setMembership(draft, key, own.network ?? 'proposed')
    renameRoute(draft, from, key)
    done.add(from)
    for (const id of Object.keys(own.copied?.stops ?? {})) came.add(id)
  }
  if (!done.size) return
  removeItems(draft, [...done])
  // A stop that was taken off a copy is no use without it.
  const used = findUsage(draft.transitRoutes)
  removeItems(draft, [...came].filter((id) => draft.features[id] && !used.has(id)))
}
function countAt(counts: Record<string, Riders>, stops: readonly { id: string; at: LngLat }[], at: LngLat, riders: Riders): void {
  const near = stops.map((stop) => ({ id: stop.id, away: distFt(stop.at, at) })).filter(({ away }) => away < SAME_FT).sort((a, b) => a.away - b.away)[0]
  if (near) counts[near.id] = { ...riders }
}
