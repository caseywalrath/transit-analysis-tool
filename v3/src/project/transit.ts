// Transit routes: making them from drawings, their directions, patterns, stops and schedules, and what they cost.
// Functions that take a draft are for inside edit().
import { current, isDraft } from 'immer'
import { costRoute, type CostRoute, type RouteCost } from '../engines/cost.ts'
import { distFt, lengthMi, type LngLat } from '../engines/paths.ts'
import { bandsOn } from '../engines/schedule.ts'
import { along, stretch } from '../engines/stopPlacing.ts'
import { addFeature } from './add.ts'
import { dropEmptyGroups, keepOnly, removeItems, replaceInResults } from './arrange.ts'
import { ROUTE_COLORS } from './colors.ts'
import { newId } from './create.ts'
import { duplicateItems } from './duplicate.ts'
import { findUsage, itemOf } from './items.ts'
import { isPath, reversedPath, type PathFeature } from './shape.ts'
import type { Direction, Id, Mode, Pattern, PointFeature, Project, Schedule, TransitRoute } from './types.ts'

/** Which part of a transit route is being looked at or changed: one direction or both, and which of its patterns. */
export interface Scope { direction: 0 | 1 | null; pattern: number }
export const WHOLE: Scope = { direction: null, pattern: 0 }
/** One way, both ways along one drawing, or each way along its own. */
export type Ways = 'one' | 'both' | 'separate'

/** Average speeds with stops, in miles per hour. */
export const SPEEDS: Record<Mode, number> = { bus: 14, brt: 18, lightRail: 20, streetcar: 10, subway: 22, commuterRail: 35, ferry: 15, gondola: 12 }
const newSchedule = (): Schedule => ({ weekday: [{ from: 360, to: 1320, everyMin: 30 }], saturday: 'none', sunday: 'none' })
const copy = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T
/** Reading thousands of points through a draft is slow. */
const plain = <T>(value: T): T => (isDraft(value) ? current(value as never) : value)

// ---- Reading ----

/** Ends this close together make a loop. */
const LOOP_FT = 300
/** A stop this far from a path is not on it. */
const OFF_FT = 150
export const isClosed = (path: readonly LngLat[]) => path.length > 2 && distFt(path[0]!, path.at(-1)!) < LOOP_FT

const pathOf = (project: Pick<Project, 'features'>, id: Id): readonly LngLat[] => {
  const feature = project.features[id]
  return isPath(feature) ? plain(feature.path) : []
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
/** The drawings a transit route follows, each once. */
export const drawingsOf = (route: TransitRoute): Id[] => [...new Set(patternsOf(route).map(({ path }) => path.featureId))]
/** The same scope, or the nearest there still is after a direction or pattern went away. */
export const scopeIn = (route: TransitRoute, { direction, pattern }: Scope): Scope =>
  ({ direction: route.directions.length > 1 ? direction : null, pattern: Math.min(pattern, choicesIn(route, route.directions.length > 1 ? direction : null).length - 1) })
/** The patterns to choose from: those of a direction, or of the one with the most. */
export const choicesIn = ({ directions }: TransitRoute, direction: Scope['direction']): Pattern[] =>
  (direction === null ? directions.reduce((most, one) => (one.patterns.length > most.patterns.length ? one : most)) : directions[direction]!).patterns
/** The drawing nearest to a place. */
export const drawingAt = (project: Pick<Project, 'features'>, route: TransitRoute, at: LngLat): Id =>
  drawingsOf(route).map((id) => ({ id, away: along(pathOf(project, id), at).away })).reduce((best, one) => (one.away < best.away ? one : best)).id
export const milesOf = (project: Pick<Project, 'features'>, pattern: Pattern): number => lengthMi(tripPath(project, pattern))
/** What the main pattern averages, with stops. */
export function speedOf(project: Pick<Project, 'features'>, route: TransitRoute): number {
  const [main] = patternsOf(route)
  return main!.runMinutes ? milesOf(project, main!) / main!.runMinutes * 60 : route.speedMph
}
export const patternName = (project: Pick<Project, 'features'>, pattern: Pattern, index: number): string => {
  if (pattern.name) return pattern.name
  const stops = stopsOf(project, pattern)
  return stops.length > 1 ? `${project.features[stops[0]!]!.name} to ${project.features[stops.at(-1)!]!.name}` : `Pattern ${index + 1}`
}
export const runMinutesOf = (project: Pick<Project, 'features'>, route: TransitRoute, pattern: Pattern): number =>
  pattern.runMinutes ?? (route.speedMph > 0 ? milesOf(project, pattern) / route.speedMph * 60 : 0)

/** "Eastbound", from where the path starts and ends, unless it was renamed. */
export const directionName = (project: Pick<Project, 'features'>, { name, patterns }: Direction): string => name || wayOf(wholePath(project, patterns[0]!))
/** Which way a path goes, in a word. */
export function wayOf(path: readonly LngLat[]): string {
  if (path.length < 2) return ''
  if (isClosed(path)) return turnOf(path) > 0 ? 'Counterclockwise' : 'Clockwise'
  const [[x, y], [endX, endY]] = [path[0]!, path.at(-1)!]
  const east = (endX - x) * Math.cos((y * Math.PI) / 180)
  const north = endY - y
  if (Math.abs(east) > Math.abs(north)) return east > 0 ? 'Eastbound' : 'Westbound'
  return north > 0 ? 'Northbound' : 'Southbound'
}
/** Above zero when a closed path runs counterclockwise. */
export const turnOf = (path: readonly LngLat[]) => path.reduce((sum, [x, y], i) => {
  const [nextX, nextY] = path[(i + 1) % path.length]!
  return sum + x * nextY - nextX * y
}, 0)

/** What its cost is worked out from. */
export const costRouteOf = (project: Pick<Project, 'features'>, route: TransitRoute): CostRoute => ({
  directions: route.directions.map(({ patterns }) => patterns.map((pattern) => {
    const schedule = scheduleOf(route, pattern)
    return {
      loop: route.directions.length === 1 && isClosed(tripPath(project, pattern)), miles: milesOf(project, pattern), runMinutes: runMinutesOf(project, route, pattern),
      bands: { weekday: bandsOn(schedule, 'weekday'), saturday: bandsOn(schedule, 'saturday'), sunday: bandsOn(schedule, 'sunday') },
    }
  })),
})
export const costOf = (project: Pick<Project, 'features' | 'study'>, route: TransitRoute): RouteCost =>
  costRoute(costRouteOf(project, route), { ...project.study.cost, perHour: route.costPerHour ?? project.study.cost.perHour })

// ---- Making and unmaking ----

const nextColor = ({ transitRoutes }: Project) => {
  const uses = (color: string) => Object.values(transitRoutes).filter((route) => route.color === color).length
  return ROUTE_COLORS.reduce((best, { value }) => (uses(value) < uses(best) ? value : best), ROUTE_COLORS[0].value as string)
}
const newPattern = (featureId: Id, reversed: boolean, more: Partial<Pattern> = {}): Pattern => ({ id: newId(), path: { featureId, reversed }, stopIds: [], ...more })

/** "15 Colfax" is number 15, and "16th Street" has none. */
export function numberAndName(title: string): { number: string; name: string } {
  const [, number = '', name = title] = /^(\d+(?!(?:st|nd|rd|th)\b)[A-Za-z]{0,2})\s+(\S.*)$/i.exec(title) ?? []
  return { number, name }
}

/** Makes a transit route that follows a drawing: both ways, or once around if it is a loop. */
export function makeTransitRoute(draft: Project, featureId: Id): Id | null {
  const feature = draft.features[featureId]
  if (!isPath(feature)) return null
  const id = newId()
  const { color, ...look } = feature.look ?? {}
  draft.transitRoutes[id] = {
    id, ...numberAndName(feature.name), mode: 'bus', color: color ?? nextColor(draft), schedule: newSchedule(), speedMph: SPEEDS.bus,
    directions: [{ id: 0, patterns: [newPattern(featureId, false)] }, ...(isClosed(feature.path) ? [] : [{ id: 1 as const, patterns: [newPattern(featureId, true)] }])],
    ...(feature.groupId && { groupId: feature.groupId }), ...(feature.notes && { notes: feature.notes }), ...(feature.hidden && { hidden: true }),
    ...(Object.keys(look).length && { look: copy({ width: look.width, opacity: look.opacity, dash: look.dash }) }),
  }
  // Takes the drawing's place in the list. The drawing's own look and notes are the transit route's now.
  draft.order.splice(draft.order.indexOf(featureId), 0, id)
  delete feature.look
  delete feature.groupId
  delete feature.notes
  delete feature.hidden
  joinStops(draft, stopIdsIn(draft), [draft.transitRoutes[id]!])
  return id
}

/** Leaves the drawings and stops and drops the transit route. Returns the drawings. */
export function unmakeTransitRoute(draft: Project, routeId: Id): Id[] {
  const route = draft.transitRoutes[routeId]
  if (!route) return []
  delete draft.transitRoutes[routeId]
  const used = findUsage(draft.transitRoutes)
  const freed = drawingsOf(route).filter((id) => !used.has(id))
  for (const id of freed) {
    const feature = draft.features[id]!
    feature.name = [route.number, route.name].filter(Boolean).join(' ')
    feature.look = { ...route.look, color: route.color }
    if (route.groupId) feature.groupId = route.groupId
    if (route.notes) feature.notes = route.notes
    if (route.hidden) feature.hidden = true
  }
  draft.order = draft.order.filter((id) => !freed.includes(id)).flatMap((id) => (id === routeId ? freed : [id]))
  for (const network of Object.values(draft.networks)) if (network.transitRouteIds !== 'all') network.transitRouteIds = network.transitRouteIds.filter((id) => id !== routeId)
  replaceInResults(draft, [routeId], drawingsOf(route))
  dropEmptyGroups(draft)
  return freed
}

/** Two transit routes from one that follows a single drawing, cut into these pieces. A stop at the cut stays on both. */
export function splitTransitRoute(draft: Project, routeId: Id, pieces: readonly [PathFeature, PathFeature]): Id | null {
  const route = draft.transitRoutes[routeId]
  if (!route || drawingsOf(route).length !== 1) return null
  const whole = pathOf(draft, pieces[0].id)
  const [all, first] = [lengthMi(whole), lengthMi(pieces[0].path)]
  const cut = first * 5280
  const [secondId] = duplicateItems(draft, [routeId], [0, 0])
  const second = draft.transitRoutes[secondId!]!
  const { id, name } = draft.features[drawingsOf(second)[0]!]!
  draft.features[pieces[0].id] = pieces[0]
  draft.features[id] = { ...pieces[1], id, name }
  // Riders were counted on the whole, and nobody knows on which part.
  delete route.riders
  for (const [one, share] of [[route, first / all], [second, 1 - first / all]] as const) {
    for (const pattern of patternsOf(one)) {
      keepOnly(pattern.path, pattern.stopIds, (stop) => {
        const place = placeOf(draft, whole, stop)
        return !!place && (one === route ? place.along <= cut + ON_FT : place.along >= cut - ON_FT)
      })
      if (pattern.runMinutes) pattern.runMinutes = Math.max(1, Math.round(pattern.runMinutes * share))
    }
  }
  draft.order = draft.order.filter((one) => one !== second.id)
  draft.order.splice(draft.order.indexOf(routeId) + 1, 0, second.id)
  return second.id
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
    route.directions.forEach((direction, i) => direction.patterns.push(newPattern(featureId, i ? !reversed : reversed)))
  }
  delete feature.look
  delete feature.groupId
  dropEmptyGroups(draft)
  joinStops(draft, stopIdsIn(draft), [route])
}

/** Deletes drawings and stops that this change left without a transit route. */
function tidy(draft: Project, before: ReadonlyMap<Id, unknown>): void {
  const after = findUsage(draft.transitRoutes)
  removeItems(draft, [...before.keys()].filter((id) => !after.has(id)))
}

// ---- Directions and patterns ----

export const waysOf = ({ directions: [out, back] }: TransitRoute): Ways =>
  !back ? 'one' : back.patterns.some(({ path }) => out!.patterns.some((other) => other.path.featureId === path.featureId)) ? 'both' : 'separate'
/** The way back keeps its name and schedules. Going to one drawing, or to one way, deletes what only the way back used. */
export function setWays(draft: Project, routeId: Id, ways: Ways): void {
  const route = draft.transitRoutes[routeId]
  if (!route || ways === waysOf(route)) return
  const before = findUsage(draft.transitRoutes)
  const [out, back] = route.directions
  /** The way back along the same drawings as the way out. */
  const shared = (): Pattern[] => out!.patterns.map((pattern, i) => {
    const own = back?.patterns[i]
    return { ...mirrored(pattern), ...(own && { id: own.id, schedule: own.schedule }) }
  })
  const copies = new Map<string, Id>()
  /** The way back gets a copy of each drawing, to be changed by itself. */
  const separated = (pattern: Pattern): Pattern => {
    const { featureId, reversed } = pattern.path
    const source = draft.features[featureId]
    if (!isPath(source)) return pattern
    const key = `${featureId} ${reversed}`
    if (!copies.has(key)) {
      const { look: _, groupId: __, ...drawing } = plain(source)
      copies.set(key, addFeature(draft, copy(reversed ? reversedPath(drawing) : drawing)))
    }
    return { ...pattern, path: { ...pattern.path, featureId: copies.get(key)!, reversed: false } }
  }
  const patterns = ways === 'one' ? [] : ways === 'both' ? shared() : (back?.patterns ?? shared()).map(separated)
  route.directions = patterns.length ? [out!, { ...back, id: 1, patterns: copy(patterns) }] : [out!]
  tidy(draft, before)
}

const mirrored = (pattern: Pattern): Pattern => {
  const { path: { featureId, reversed, from, to }, ...rest } = copy(pattern)
  return { ...rest, id: newId(), path: { featureId, reversed: !reversed, ...(to && { from: to }), ...(from && { to: from }) } }
}

/** Adds a pattern to one direction, or a pair to both, on the main path and with a schedule of its own. Returns its position. */
export function addPattern(draft: Project, routeId: Id, direction: Scope['direction'] = null): number {
  const route = draft.transitRoutes[routeId]!
  const index = choicesIn(route, direction).length
  for (const { id, patterns } of route.directions) {
    // One with fewer patterns than the other has no pair for this one.
    if (patterns.length !== index || (direction !== null && id !== direction)) continue
    const [{ path, stopIds }] = patterns as [Pattern]
    patterns.push(newPattern(path.featureId, path.reversed, { stopIds: [...stopIds] }))
  }
  return index
}
export function removePattern(draft: Project, routeId: Id, { direction, pattern }: Scope): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const before = findUsage(draft.transitRoutes)
  for (const { id, patterns } of route.directions) if (patterns.length > 1 && (direction === null || id === direction)) patterns.splice(pattern, 1)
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
    if (!stopId) delete path[key]
    else path[key] = nearestStop(draft, patterns[scope.pattern]!.stopIds, stopId) ?? path[key]
    if (!path[key]) delete path[key]
  }
}
/** A way back along other streets has stops of its own. */
function nearestStop({ features }: Project, among: readonly Id[], id: Id): Id | undefined {
  if (among.includes(id)) return id
  const away = (one: Id) => {
    const [a, b] = [features[one], features[id]]
    return a?.type === 'point' && b?.type === 'point' ? distFt(a.at, b.at) : Infinity
  }
  return among.reduce<Id | undefined>((best, one) => (best === undefined || away(one) < away(best) ? one : best), undefined)
}
/** Changes some days of the schedule of what is in scope. The transit route's own schedule is the main pattern's; others keep one only where it differs. */
export function setSchedule(draft: Project, routeId: Id, scope: Scope, change: Partial<Schedule>): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const chosen = patternsIn(route, scope)
  const next = patternsOf(route).map((pattern) => ({ pattern, schedule: copy({ ...scheduleOf(route, pattern), ...(chosen.includes(pattern) && change) }) }))
  route.schedule = next[0]!.schedule
  for (const { pattern, schedule } of next) {
    if (JSON.stringify(schedule) === JSON.stringify(next[0]!.schedule)) delete pattern.schedule
    else pattern.schedule = schedule
  }
}
/** Run times then follow from the speed again. */
export function setSpeed(draft: Project, routeId: Id, mph: number): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  route.speedMph = mph
  for (const pattern of patternsOf(route)) delete pattern.runMinutes
}
/** Null goes back to the time that follows from the speed. */
export function setRunMinutes(draft: Project, routeId: Id, scope: Scope, minutes: number | null): void {
  const route = draft.transitRoutes[routeId]
  if (route) for (const pattern of patternsIn(route, scope)) {
    if (minutes) pattern.runMinutes = minutes
    else delete pattern.runMinutes
  }
}
export function setMode(draft: Project, routeId: Id, mode: Mode): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  // A speed nobody changed goes with the mode.
  if (route.speedMph === SPEEDS[route.mode]) route.speedMph = SPEEDS[mode]
  route.mode = mode
}

// ---- Stops ----

const stopIdsIn = ({ features }: Project): Id[] => Object.values(features).flatMap((feature) => (feature.type === 'point' && feature.role === 'stop' ? [feature.id] : []))
/** Stops right on a path join it. Not where the path is still waiting for its streets. */
export function joinStops(draft: Project, ids: readonly Id[], routes: readonly TransitRoute[] = Object.values(draft.transitRoutes)): void {
  const points = pointsIn(draft, ids).filter(({ feature }) => feature.role === 'stop')
  if (points.length) for (const { path: { featureId }, stopIds } of routes.flatMap(patternsOf)) {
    const drawing = draft.features[featureId]
    if (drawing?.type === 'route' && drawing.pending) continue
    const path = pathOf(draft, featureId)
    for (const { id, at } of points) if (!stopIds.includes(id) && along(path, at).away < ON_FT) stopIds.push(id)
  }
}
/** After these points have moved: joins the stops now on a path, and takes the ones now away from theirs off it. */
export function linkStops(draft: Project, ids: readonly Id[]): void {
  const points = pointsIn(draft, ids)
  for (const { path, stopIds } of Object.values(draft.transitRoutes).flatMap(patternsOf)) {
    const mine = points.filter(({ id }) => stopIds.includes(id))
    if (!mine.length) continue
    const line = pathOf(draft, path.featureId)
    const gone = mine.filter(({ at }) => along(line, at).away > OFF_FT).map(({ id }) => id)
    if (gone.length) keepOnly(path, stopIds, (id) => !gone.includes(id))
  }
  joinStops(draft, ids)
}
const pointsIn = (draft: Project, ids: readonly Id[]) => ids.flatMap((id) => {
  const feature = draft.features[id]
  return feature?.type === 'point' ? [{ id, at: plain(feature.at), feature }] : []
})
/** After streets have been found for a drawing: stops along them join the transit routes that follow it. */
export const followedStreets = (draft: Project, drawingId: Id): void =>
  joinStops(draft, stopIdsIn(draft), Object.values(draft.transitRoutes).filter((route) => drawingsOf(route).includes(drawingId)))
export function unlinkStops(draft: Project, ids: readonly Id[], routes: readonly TransitRoute[] = Object.values(draft.transitRoutes)): void {
  for (const pattern of routes.flatMap(patternsOf)) if (pattern.stopIds.some((id) => ids.includes(id))) keepOnly(pattern.path, pattern.stopIds, (id) => !ids.includes(id))
}
/** A point that is no longer a stop leaves its transit routes. */
export function setRole(draft: Project, id: Id, role: PointFeature['role']): void {
  const point = draft.features[id]
  if (point?.type !== 'point') return
  point.role = role
  if (role === 'stop') joinStops(draft, [id])
  else unlinkStops(draft, [id])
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
    const id = addFeature(draft, { type: 'point', at, role: 'stop', ...(name && { name }) })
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
