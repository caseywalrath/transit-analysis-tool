// Transit routes: making them from drawings, their directions, patterns, stops and schedules, and what they cost.
// Functions that take a draft are for inside edit().
import { costRoute, type RouteCost } from '../engines/cost.ts'
import { distFt, lengthMi, type LngLat } from '../engines/paths.ts'
import { bandsOn } from '../engines/schedule.ts'
import { along, stretch } from '../engines/stopPlacing.ts'
import { addFeature, nextName } from './add.ts'
import { keepOnly, listFirst, removeItems } from './arrange.ts'
import { ROUTE_COLORS } from './colors.ts'
import { newId } from './create.ts'
import { findUsage, itemOf } from './items.ts'
import { isPath, reversedPath, type PathFeature } from './shape.ts'
import type { Direction, Id, Mode, Pattern, Project, Schedule, TransitRoute } from './types.ts'

/** Which part of a transit route is being looked at or changed: one direction or both, and which of its patterns. */
export interface Scope { direction: 0 | 1 | null; pattern: number }
export const WHOLE: Scope = { direction: null, pattern: 0 }

/** Average speeds with stops, in miles per hour. */
export const SPEEDS: Record<Mode, number> = { bus: 14, brt: 18, lightRail: 20, streetcar: 10, subway: 22, commuterRail: 35, ferry: 15, gondola: 12 }
const newSchedule = (): Schedule => ({ weekday: [{ from: 360, to: 1320, everyMin: 30 }], saturday: 'none', sunday: 'none' })
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

// ---- Reading ----

/** Ends this close together make a loop. */
const LOOP_FT = 300
/** A stop this far from a path is not on it. */
const OFF_FT = 150
const isClosed = (path: readonly LngLat[]) => path.length > 2 && distFt(path[0]!, path.at(-1)!) < LOOP_FT

const pathOf = (project: Pick<Project, 'features'>, id: Id): readonly LngLat[] => {
  const feature = project.features[id]
  return isPath(feature) ? feature.path : []
}
/** The drawing a pattern follows, in the direction trips run. */
const wholePath = (project: Pick<Project, 'features'>, { path: { featureId, reversed } }: Pattern) => {
  const path = pathOf(project, featureId)
  return reversed ? path.toReversed() : path
}
const placeOf = (project: Pick<Project, 'features'>, path: readonly LngLat[], id: Id | undefined) => {
  const stop = id === undefined ? undefined : project.features[id]
  return stop?.type === 'point' ? along(path, stop.at) : null
}
const rangeOf = (project: Pick<Project, 'features'>, path: readonly LngLat[], { from, to }: Pattern['path']): [number, number] | null => {
  const start = placeOf(project, path, from)?.along ?? 0
  const end = placeOf(project, path, to)?.along ?? Infinity
  // A range that runs backward after its path was changed is no range.
  return (from || to) && end > start ? [start, end] : null
}
/** What a trip covers, from its first stop to its last. */
export function tripPath(project: Pick<Project, 'features'>, pattern: Pattern): readonly LngLat[] {
  const path = wholePath(project, pattern)
  const range = rangeOf(project, path, pattern.path)
  return range && path.length > 1 ? stretch(path, range[0], Math.min(range[1], lengthMi(path) * 5280)) : path
}
/** A pattern's stops in the order trips reach them. */
export function stopsOf(project: Pick<Project, 'features'>, pattern: Pattern): Id[] {
  const path = wholePath(project, pattern)
  const [from, to] = rangeOf(project, path, pattern.path) ?? [0, Infinity]
  return pattern.stopIds
    .flatMap((id) => {
      const place = placeOf(project, path, id)
      return place && place.along >= from - 1 && place.along <= to + 1 ? [{ id, at: place.along }] : []
    })
    .sort((a, b) => a.at - b.at)
    .map(({ id }) => id)
}
export const patternsOf = (route: TransitRoute): Pattern[] => route.directions.flatMap(({ patterns }) => patterns)
export const patternsIn = (route: TransitRoute, { direction, pattern }: Scope): Pattern[] =>
  route.directions.filter(({ id }) => direction === null || id === direction).flatMap(({ patterns }) => patterns[pattern] ?? [])
export const scheduleOf = (route: TransitRoute, pattern: Pattern): Schedule => pattern.schedule ?? route.schedule
export const isLoop = (project: Pick<Project, 'features'>, route: TransitRoute): boolean =>
  route.directions.length === 1 && isClosed(pathOf(project, route.directions[0]!.patterns[0]!.path.featureId))
export const runMinutesOf = (project: Pick<Project, 'features'>, route: TransitRoute, pattern: Pattern): number =>
  pattern.runMinutes ?? (route.speedMph > 0 ? lengthMi(tripPath(project, pattern)) / route.speedMph * 60 : 0)

/** "Eastbound", from where the path starts and ends, unless it was renamed. */
export function directionName(project: Pick<Project, 'features'>, { name, patterns }: Direction): string {
  if (name) return name
  const path = wholePath(project, patterns[0]!)
  if (path.length < 2) return ''
  if (isClosed(path)) return turnOf(path) > 0 ? 'Counterclockwise' : 'Clockwise'
  const [[x, y], [endX, endY]] = [path[0]!, path.at(-1)!]
  const east = (endX - x) * Math.cos((y * Math.PI) / 180)
  const north = endY - y
  if (Math.abs(east) > Math.abs(north)) return east > 0 ? 'Eastbound' : 'Westbound'
  return north > 0 ? 'Northbound' : 'Southbound'
}
const turnOf = (path: readonly LngLat[]) => path.reduce((sum, [x, y], i) => {
  const [nextX, nextY] = path[(i + 1) % path.length]!
  return sum + x * nextY - nextX * y
}, 0)

export function costOf(project: Pick<Project, 'features' | 'study'>, route: TransitRoute): RouteCost {
  const { cost } = project.study
  return costRoute({
    loop: isLoop(project, route),
    directions: route.directions.map(({ patterns }) => patterns.map((pattern) => {
      const schedule = scheduleOf(route, pattern)
      return {
        miles: lengthMi(tripPath(project, pattern)), runMinutes: runMinutesOf(project, route, pattern),
        bands: { weekday: bandsOn(schedule, 'weekday'), saturday: bandsOn(schedule, 'saturday'), sunday: bandsOn(schedule, 'sunday') },
      }
    })),
  }, { ...cost, perHour: route.costPerHour ?? cost.perHour })
}

// ---- Making and unmaking ----

const nextColor = ({ transitRoutes }: Project) => {
  const uses = (color: string) => Object.values(transitRoutes).filter((route) => route.color === color).length
  return ROUTE_COLORS.reduce((best, { value }) => (uses(value) < uses(best) ? value : best), ROUTE_COLORS[0].value as string)
}
const newPattern = (featureId: Id, reversed: boolean, more: Partial<Pattern> = {}): Pattern => ({ id: newId(), path: { featureId, reversed }, stopIds: [], ...more })

/** Makes a transit route that follows a drawing: both ways, or once around if it is a loop. "15 Colfax" gives a number and a name. */
export function makeTransitRoute(draft: Project, featureId: Id): Id | null {
  const feature = draft.features[featureId]
  if (!isPath(feature)) return null
  const id = newId()
  const [, number = '', name = feature.name] = /^(\d+[A-Za-z]{0,2})\s+(\S.*)$/.exec(feature.name) ?? []
  const { color, ...look } = feature.look ?? {}
  draft.transitRoutes[id] = {
    id, number, name, mode: 'bus', color: color ?? nextColor(draft), schedule: newSchedule(), speedMph: SPEEDS.bus,
    directions: [{ id: 0, patterns: [newPattern(featureId, false)] }, ...(isClosed(feature.path) ? [] : [{ id: 1 as const, patterns: [newPattern(featureId, true)] }])],
    ...(feature.groupId && { groupId: feature.groupId }), ...(feature.notes && { notes: feature.notes }),
    ...(Object.keys(look).length && { look: copy({ width: look.width, opacity: look.opacity, dash: look.dash }) }),
  }
  // Takes the drawing's place in the list. The drawing's own look and notes are the transit route's now.
  draft.order.splice(draft.order.indexOf(featureId), 0, id)
  delete feature.look
  delete feature.groupId
  delete feature.notes
  for (const stop of Object.values(draft.features)) if (stop.type === 'point' && stop.role === 'stop') linkStop(draft, stop.id)
  return id
}

/** Leaves the drawings and stops and drops the transit route. Returns the drawings. */
export function unmakeTransitRoute(draft: Project, routeId: Id): Id[] {
  const route = draft.transitRoutes[routeId]
  if (!route) return []
  delete draft.transitRoutes[routeId]
  const used = findUsage(draft.transitRoutes)
  const freed = [...new Set(patternsOf(route).map(({ path }) => path.featureId))].filter((id) => !used.has(id))
  for (const id of freed) {
    const feature = draft.features[id]!
    feature.name = [route.number, route.name].filter(Boolean).join(' ')
    feature.look = { ...route.look, color: route.color }
    if (route.groupId) feature.groupId = route.groupId
  }
  draft.order = draft.order.filter((id) => !freed.includes(id)).flatMap((id) => (id === routeId ? freed : [id]))
  for (const network of Object.values(draft.networks)) if (network.transitRouteIds !== 'all') network.transitRouteIds = network.transitRouteIds.filter((id) => id !== routeId)
  return freed
}

/** Both ends of the way back lie this near the ends of the way out. */
const BACK_FT = 2640
/** Adds a drawing to a transit route: as its way back if it returns to where the route starts, otherwise as another pattern both ways. */
export function addPath(draft: Project, featureId: Id, routeId: Id): void {
  const [route, feature] = [draft.transitRoutes[routeId], draft.features[featureId]]
  if (!route || !isPath(feature)) return
  const [out, back] = route.directions
  const main = wholePath(draft, out!.patterns[0]!)
  const { path } = feature
  const gap = (a: LngLat | undefined, b: LngLat | undefined) => (a && b ? distFt(a, b) : Infinity)
  const same = Math.max(gap(path[0], main[0]), gap(path.at(-1), main.at(-1)))
  const opposite = Math.max(gap(path[0], main.at(-1)), gap(path.at(-1), main[0]))
  const isShared = back?.patterns.length === 1 && back.patterns[0]!.path.featureId === out!.patterns[0]!.path.featureId
  if (Math.min(same, opposite) < BACK_FT && (!back || isShared)) route.directions = [out!, { ...back, id: 1, patterns: [newPattern(featureId, same < opposite)] }]
  else {
    const reversed = gap(path.at(-1), main[0]) + gap(path[0], main.at(-1)) < gap(path[0], main[0]) + gap(path.at(-1), main.at(-1))
    route.directions.forEach((direction, i) => direction.patterns.push(newPattern(featureId, i ? !reversed : reversed, { schedule: copy(route.schedule) })))
  }
  delete feature.look
  delete feature.groupId
  for (const stop of Object.values(draft.features)) if (stop.type === 'point' && stop.role === 'stop') linkStop(draft, stop.id)
}

/** Deletes drawings and stops that this change left without a transit route. */
function tidy(draft: Project, before: ReadonlyMap<Id, unknown>): void {
  const after = findUsage(draft.transitRoutes)
  removeItems(draft, [...before.keys()].filter((id) => !after.has(id)))
}

// ---- Directions and patterns ----

export function setBothWays(draft: Project, routeId: Id, bothWays: boolean): void {
  const route = draft.transitRoutes[routeId]
  if (!route || bothWays === (route.directions.length === 2)) return
  const before = findUsage(draft.transitRoutes)
  const [out] = route.directions
  route.directions = bothWays ? [out!, { id: 1, patterns: out!.patterns.map(mirrored) }] : [out!]
  tidy(draft, before)
}
const mirrored = (pattern: Pattern): Pattern => {
  const { path: { featureId, reversed, from, to }, ...rest } = copy(pattern)
  return { ...rest, id: newId(), path: { featureId, reversed: !reversed, ...(to && { from: to }), ...(from && { to: from }) } }
}
/** Whether the way back follows a drawing of its own. */
export const hasOwnReturn = ({ directions: [out, back] }: TransitRoute): boolean =>
  back !== undefined && !back.patterns.some(({ path }) => out!.patterns.some((other) => other.path.featureId === path.featureId))
/** Gives the way back its own copy of the path, to be changed by itself, or puts both directions on one path again. */
export function setOwnReturn(draft: Project, routeId: Id, own: boolean): void {
  const route = draft.transitRoutes[routeId]
  const [out, back] = route?.directions ?? []
  if (!route || !out || !back || own === hasOwnReturn(route)) return
  const before = findUsage(draft.transitRoutes)
  if (own) {
    const copies = new Map<Id, Id>()
    for (const { path } of back.patterns) {
      const source = draft.features[path.featureId]
      if (!isPath(source)) continue
      if (!copies.has(source.id)) copies.set(source.id, addFeature(draft, copy({ ...(path.reversed ? reversedPath(source as PathFeature) : source), id: undefined })))
      path.featureId = copies.get(source.id)!
      path.reversed = false
    }
  } else back.patterns = out.patterns.map(mirrored)
  tidy(draft, before)
}

/** Adds a pattern to every direction, on the main path and with a schedule of its own. Returns its position. */
export function addPattern(draft: Project, routeId: Id): number {
  const route = draft.transitRoutes[routeId]!
  for (const { patterns } of route.directions) {
    const [{ path, stopIds }] = patterns as [Pattern]
    patterns.push(newPattern(path.featureId, path.reversed, { stopIds: [...stopIds], schedule: copy(route.schedule) }))
  }
  return route.directions[0]!.patterns.length - 1
}
export function removePattern(draft: Project, routeId: Id, index: number): void {
  const route = draft.transitRoutes[routeId]
  if (!route || route.directions.some(({ patterns }) => patterns.length < 2)) return
  const before = findUsage(draft.transitRoutes)
  for (const { patterns } of route.directions) patterns.splice(index, 1)
  tidy(draft, before)
}
/** Where trips start or end, as stops of the first direction. The way back starts where the way out ends. */
export function setRange(draft: Project, routeId: Id, scope: Scope, end: 'from' | 'to', stopId: Id | null): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  for (const { id, patterns } of route.directions) {
    const path = patterns[scope.pattern]?.path
    if (!path || (scope.direction !== null && scope.direction !== id)) continue
    const key = scope.direction === null && id === 1 ? (end === 'from' ? 'to' : 'from') : end
    if (stopId && patterns[scope.pattern]!.stopIds.includes(stopId)) path[key] = stopId
    else delete path[key]
  }
}
/** Sets the schedule of what is in scope. When that is everything, no pattern keeps one of its own. */
export function setSchedule(draft: Project, routeId: Id, scope: Scope, schedule: Schedule): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const [all, chosen] = [patternsOf(route), patternsIn(route, scope)]
  if (chosen.length === all.length) {
    route.schedule = schedule
    for (const pattern of all) delete pattern.schedule
    return
  }
  for (const pattern of chosen) pattern.schedule = copy(schedule)
}
export function setMode(draft: Project, routeId: Id, mode: Mode): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  // A speed nobody changed goes with the mode.
  if (route.speedMph === SPEEDS[route.mode]) route.speedMph = SPEEDS[mode]
  route.mode = mode
}

// ---- Stops ----

/** A point put right on a path joins it as a stop; one dragged away from it leaves. */
export function linkStop(draft: Project, stopId: Id): void {
  const stop = draft.features[stopId]
  if (stop?.type !== 'point') return
  for (const pattern of patternsOf({ directions: Object.values(draft.transitRoutes).flatMap(({ directions }) => directions) } as TransitRoute)) {
    const { away } = along(wholePath(draft, pattern), stop.at)
    const isLinked = pattern.stopIds.includes(stopId)
    if (isLinked && away > OFF_FT) keepOnly(pattern.path, pattern.stopIds, (id) => id !== stopId)
    if (!isLinked && away < ON_FT && stop.role !== 'site') {
      pattern.stopIds.push(stopId)
      stop.role = 'stop'
    }
  }
}
const ON_FT = 6
/** Stops of a transit route that its paths no longer pass. */
export function strayStops(project: Pick<Project, 'features'>, route: TransitRoute): Id[] {
  const near = new Set<Id>()
  const all = new Set<Id>()
  for (const pattern of patternsOf(route)) {
    const path = wholePath(project, pattern)
    for (const id of pattern.stopIds) {
      all.add(id)
      if ((placeOf(project, path, id)?.away ?? 0) <= OFF_FT) near.add(id)
    }
  }
  return [...all].filter((id) => !near.has(id))
}

const REUSE_FT = 100
/** Replaces a transit route's stops with new ones along each of its drawings. A stop that is there already, also another route's, is used again. */
export function setStops(draft: Project, routeId: Id, places: ReadonlyMap<Id, readonly { at: LngLat; name: string | null }[]>): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const before = findUsage(draft.transitRoutes)
  const stops = Object.values(draft.features).flatMap((feature) => (feature.type === 'point' && feature.role === 'stop' ? [{ id: feature.id, at: feature.at }] : []))
  const idAt = (at: LngLat, name: string | null): Id => {
    const near = stops.map((stop) => ({ id: stop.id, away: distFt(stop.at, at) })).filter(({ away }) => away < REUSE_FT).sort((a, b) => a.away - b.away)[0]
    if (near) return near.id
    const id = newId()
    draft.features[id] = { type: 'point', id, name: name ?? nextName(draft, 'Stop'), at, role: 'stop' }
    listFirst(draft, id)
    stops.push({ id, at })
    return id
  }
  for (const [featureId, along] of places) {
    const ids = [...new Set(along.map(({ at, name }) => idAt(at, name)))]
    for (const pattern of patternsOf(route)) {
      if (pattern.path.featureId !== featureId) continue
      // A short turn keeps its ends, at the nearest of the new stops.
      const nearest = (id: Id | undefined) => {
        const old = id === undefined ? undefined : draft.features[id]
        if (old?.type !== 'point' || !ids.length) return undefined
        return ids.reduce((best, one) => (distFt(at(one), old.at) < distFt(at(best), old.at) ? one : best))
      }
      const at = (id: Id) => (itemOf(draft, id) as { at: LngLat }).at
      const [from, to] = [nearest(pattern.path.from), nearest(pattern.path.to)]
      pattern.stopIds = [...ids]
      const { reversed } = pattern.path
      pattern.path = { featureId, reversed, ...(from && from !== to && { from }), ...(to && from !== to && { to }) }
    }
  }
  tidy(draft, before)
}
