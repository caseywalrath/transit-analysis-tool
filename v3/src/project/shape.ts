// Reshaping one drawing: moving, adding and removing its points, joining and splitting. Each function returns a new
// feature and leaves the old one alone.
//
// A line is saved as a route feature when any of it follows streets or bends, and as a line feature when none does. Nobody
// using the app sees the difference. A route feature is made of legs between waypoints. Changing a waypoint leaves the legs
// beside it straight and pending, which src/streets.ts notices. The sides of a polygon are legs too, straight or bent.
import { arc, bendTo, cutBend, figure, joinBends, QUARTER, smoothBend, type Figure } from '../engines/arcs.ts'
import { joinAreas } from '../engines/clip.ts'
import { chainLines } from '../engines/joinLines.ts'
import { distFt, nearestOnSegment, type Cut } from '../engines/paths.ts'
import type { Feature, Id, LineFeature, LngLat, PolygonFeature, Project, RouteFeature } from './types.ts'

export type PathFeature = LineFeature | RouteFeature
export type Shape = PathFeature | PolygonFeature
/** A point that can be moved. `index` counts the ends of legs, not the points of a curve or a street. Part and ring are for polygons. */
export interface Handle { part: number; ring: number; index: number }

const at = (index: number, part = 0, ring = 0): Handle => ({ part, ring, index })
const same = (a: LngLat | undefined, b: LngLat | undefined) => a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1]
const isClosed = (path: readonly LngLat[]) => path.length > 3 && same(path[0], path.at(-1))
export const isPath = (feature: Feature | undefined): feature is PathFeature => feature?.type === 'line' || feature?.type === 'route'
export const isShape = (feature: Feature | undefined): feature is Shape => isPath(feature) || feature?.type === 'polygon'

/** The one drawing whose points can be moved: the selected one, or of a selected transit route the one asked for, else its main one. */
export function editable(project: Project, selected: readonly Id[], drawingId: Id | null = null): Shape | null {
  const [id] = selected
  if (selected.length !== 1 || !id) return null
  const paths = project.transitRoutes[id]?.directions.flatMap(({ patterns }) => patterns.map(({ path }) => path.featureId))
  const feature = project.features[!paths ? id : drawingId && paths.includes(drawingId) ? drawingId : paths[0]!]
  return isShape(feature) ? feature : null
}

// ---- Legs ----

export type Legs = Pick<RouteFeature, 'path' | 'waypoints' | 'straight' | 'pending' | 'bends'>
/** Along streets unless it says otherwise. One with a bend is a curve. */
export interface Leg { path: LngLat[]; kind?: 'straight' | 'pending' | 'bent'; bend?: number }
export const legsOf = ({ path, waypoints, straight = [], pending = [], bends = [] }: Legs): Leg[] => {
  const bent = new Map(bends.map(({ leg, bend }) => [leg, bend]))
  return waypoints.slice(1).map((end, leg) => {
    const own = path.slice(waypoints[leg], end + 1)
    return bent.has(leg) ? { path: own, kind: 'bent', bend: bent.get(leg)! } : { path: own, kind: straight.includes(leg) ? 'straight' : pending.includes(leg) ? 'pending' : undefined }
  })
}
const straightLeg = (from: LngLat, to: LngLat): Leg => ({ path: [from, to], kind: 'straight' })
const bentLeg = (from: LngLat, to: LngLat, bend: number): Leg => (Math.abs(bend) < 1e-6 ? straightLeg(from, to) : { path: arc(from, to, bend), kind: 'bent', bend })
const follows = ({ kind }: Leg) => kind === undefined || kind === 'pending'
/** A leg between new ends. One that follows streets has to be asked for again. */
const between = (leg: Leg, from: LngLat, to: LngLat): Leg => (leg.kind === 'bent' ? bentLeg(from, to, leg.bend!) : { path: [from, to], kind: leg.kind ?? 'pending' })
/** A leg whose ends moved so little that the rest of it stays. */
const nudged = (leg: Leg, from: LngLat, to: LngLat): Leg => (leg.kind === 'bent' ? bentLeg(from, to, leg.bend!) : { ...leg, path: [from, ...leg.path.slice(1, -1), to] })

/** Legs back into one path. Where a leg starts away from the end of the one before, both points are kept. */
export function joinLegs(legs: readonly Leg[]): Legs {
  const path: LngLat[] = []
  const waypoints = [0]
  for (const leg of legs) {
    path.push(...(same(path.at(-1), leg.path[0]) ? leg.path.slice(1) : leg.path))
    waypoints.push(path.length - 1)
  }
  const of = (kind: Leg['kind']) => legs.flatMap((leg, i) => (leg.kind === kind ? [i] : []))
  const bends = legs.flatMap(({ bend }, leg) => (bend === undefined ? [] : [{ leg, bend }]))
  return { path, waypoints, ...listed('straight', of('straight')), ...listed('pending', of('pending')), ...(bends.length && { bends }) }
}
const listed = (key: 'straight' | 'pending', legs: number[]) => (legs.length ? { [key]: legs } : {})
function withLegs<T extends Legs>(feature: T, legs: Legs): T {
  const { straight: _, pending: __, bends: ___, ...plain } = feature
  return { ...plain, ...legs } as T
}
/** The last leg ends where the first one starts. */
const isLoop = ({ path, waypoints }: Legs) => waypoints.length > 2 && isClosed(path)

/** What a line made of these legs is saved as. */
export function savedAs(legs: readonly Leg[]): Pick<LineFeature, 'type' | 'path'> | (Legs & Pick<RouteFeature, 'type'>) {
  const joined = joinLegs(legs)
  return legs.some(({ kind }) => kind !== 'straight') ? { type: 'route', ...joined } : { type: 'line', path: joined.path }
}
/** The same for a line there is, whose legs may now all be straight or no longer. */
function redrawn(feature: PathFeature, legs: readonly Leg[]): PathFeature {
  const { walkLink, waypoints: _, straight: __, pending: ___, bends: ____, ...plain } = feature as Omit<LineFeature, 'type'> & Omit<RouteFeature, 'type'>
  const saved = savedAs(legs)
  return { ...plain, ...(walkLink && saved.type === 'line' && { walkLink }), ...saved } as PathFeature
}
/** Every point of a line feature counts as clicked. */
const anyLegsOf = (feature: PathFeature): Leg[] =>
  feature.type === 'route' ? legsOf(feature) : feature.path.slice(1).map((end, i) => straightLeg(feature.path[i]!, end))

/** The legs of a line, or of one ring of a polygon. */
function legsAt(feature: Shape, { part, ring }: Pick<Handle, 'part' | 'ring'>): Leg[] {
  if (feature.type !== 'polygon') return anyLegsOf(feature)
  const points = feature.parts[part]?.[ring] ?? []
  const bent = new Map(feature.bends?.filter((one) => one.part === part && one.ring === ring).map((one) => [one.from, one]))
  const legs: Leg[] = []
  for (let i = 0; i < points.length - 1;) {
    const curve = bent.get(i)
    const end = curve?.to ?? i + 1
    legs.push(curve ? { path: points.slice(i, end + 1), kind: 'bent', bend: curve.bend } : straightLeg(points[i]!, points[end]!))
    i = end
  }
  return legs
}
function withLegsAt(feature: Shape, { part, ring }: Pick<Handle, 'part' | 'ring'>, legs: readonly Leg[]): Shape {
  if (feature.type !== 'polygon') return redrawn(feature, legs)
  const { bends = [], ...plain } = feature
  const { path, waypoints, bends: own = [] } = joinLegs(legs)
  return withBends({ ...plain, parts: feature.parts.map((rings, p) => (p === part ? rings.map((points, r) => (r === ring ? path : points)) : rings)) }, [
    ...bends.filter((one) => one.part !== part || one.ring !== ring),
    ...own.map(({ leg, bend }) => ({ part, ring, from: waypoints[leg]!, to: waypoints[leg + 1]!, bend })),
  ])
}
const withBends = ({ bends: _, ...feature }: PolygonFeature, bends: NonNullable<PolygonFeature['bends']>): PolygonFeature => ({ ...feature, ...(bends.length && { bends }) })
const isAround = (feature: Shape, legs: readonly Leg[]) => feature.type === 'polygon' || (legs.length > 1 && isClosed(feature.path))
/** The leg that holds the stretch between vertices `segIndex` and `segIndex + 1`, and how many vertices come before it. */
function legHolding(legs: readonly Leg[], segIndex: number): { leg: number; start: number } {
  let start = 0
  for (const [leg, { path }] of legs.entries()) {
    if (segIndex < start + path.length - 1 || leg === legs.length - 1) return { leg, start }
    start += path.length - 1
  }
  return { leg: 0, start: 0 }
}

/** The leg of a line that is nearest to a place, and whether it follows streets. */
export function legNear(feature: PathFeature, place: LngLat): { leg: number; follows: boolean } {
  const { segIndex } = nearestOn(feature.path, place)
  if (feature.type === 'line') return { leg: segIndex, follows: false }
  const legs = legsOf(feature)
  const { leg } = legHolding(legs, segIndex)
  return { leg, follows: follows(legs[leg]!) }
}
/** Sends one leg along streets, or straight. */
export function setFollows(feature: PathFeature, leg: number, isAlong: boolean): PathFeature {
  const legs = anyLegsOf(feature)
  const { path } = legs[leg]!
  return redrawn(feature, legs.with(leg, { path: [path[0]!, path.at(-1)!], kind: isAlong ? 'pending' : 'straight' }))
}

/** The two ends of a leg, to ask for streets between them. */
export const endsOf = (feature: Legs, leg: number): [LngLat, LngLat] => [feature.path[feature.waypoints[leg]!]!, feature.path[feature.waypoints[leg + 1]!]!]

/** An answer moves the points at its ends onto the street when that is this close. */
const CLOSE_FT = 160
/**
 * Puts the streets between two places into the pending leg between exactly those, or leaves it straight when there are none.
 * Null when no leg is waiting for this: its ends may have moved since.
 */
export function fillLeg<T extends Legs>(feature: T, ends: [LngLat, LngLat], streets: readonly LngLat[] | null): T | null {
  const leg = feature.pending?.find((one) => String(endsOf(feature, one)) === String(ends))
  if (leg === undefined) return null
  const legs = legsOf(feature)
  const target = legs[leg]!
  delete target.kind
  if (streets && streets.length > 1) {
    const [first, last] = [target.path[0]!, target.path.at(-1)!]
    const start = distFt(first, streets[0]!) < CLOSE_FT ? streets[0]! : first
    const end = distFt(last, streets.at(-1)!) < CLOSE_FT ? streets.at(-1)! : last
    target.path = [start, ...streets.filter((point, i) => !(i === 0 && same(point, start)) && !(i === streets.length - 1 && same(point, end))), end]
    // Neighbors end where this one starts.
    const around = isLoop(feature)
    const [before, after] = [legs[leg - 1] ?? (around && legs.at(-1)), legs[leg + 1] ?? (around && legs[0])]
    if (before) Object.assign(before, nudged(before, before.path[0]!, start))
    if (after) Object.assign(after, nudged(after, end, after.path.at(-1)!))
  }
  return withLegs(feature, joinLegs(legs))
}

// ---- Handles ----

export interface Placed { handle: Handle; at: LngLat }
const ringsOf = (feature: Shape) => (feature.type === 'polygon' ? feature.parts.flatMap((rings, part) => rings.map((_, ring) => ({ part, ring }))) : [{ part: 0, ring: 0 }])
export function handlesOf(feature: Shape): Placed[] {
  if (feature.type === 'line') return (isClosed(feature.path) ? feature.path.slice(0, -1) : feature.path).map((point, i) => ({ handle: at(i), at: point }))
  return ringsOf(feature).flatMap(({ part, ring }) => {
    const legs = legsAt(feature, { part, ring })
    const starts = legs.map(({ path }) => path[0]!)
    return (isAround(feature, legs) ? starts : [...starts, legs.at(-1)!.path.at(-1)!]).map((point, i) => ({ handle: at(i, part, ring), at: point }))
  })
}
/** The middle of a leg, where it can be given a point or bent. `path` is the whole leg. */
export interface Middle { part: number; ring: number; leg: number; cut: Cut; at: LngLat; path: readonly LngLat[]; bend: number }
export const middlesOf = (feature: Shape): Middle[] => ringsOf(feature).flatMap(({ part, ring }) => legsAt(feature, { part, ring }).flatMap(({ path, kind, bend = 0 }, leg) => {
  if (kind === 'pending') return []
  const cut = middleOf(path)
  const [a, b] = [path[cut.segIndex]!, path[cut.segIndex + 1]!]
  return [{ part, ring, leg, cut, at: [a[0] + (b[0] - a[0]) * cut.t, a[1] + (b[1] - a[1]) * cut.t] as LngLat, path, bend }]
}))
function middleOf(path: readonly LngLat[]): Cut {
  let left = path.slice(1).reduce((sum, point, i) => sum + distFt(path[i]!, point), 0) / 2
  for (let i = 0; i < path.length - 1; i++) {
    const length = distFt(path[i]!, path[i + 1]!)
    if (left <= length) return { segIndex: i, t: length ? left / length : 0 }
    left -= length
  }
  return { segIndex: 0, t: 0 }
}

export function moveHandle(feature: Shape, handle: Handle, to: LngLat): Shape {
  const legs = legsAt(feature, handle)
  const { index } = handle
  const last = index > 0 ? index - 1 : isAround(feature, legs) ? legs.length - 1 : -1
  const [before, after] = [legs[last], legs[index]]
  if (before) legs[last] = between(before, before.path[0]!, to)
  if (after) legs[index] = between(after, to, after.path.at(-1)!)
  return withLegsAt(feature, handle, legs)
}

export type Stretch = Omit<Handle, 'index'> & { segIndex: number }
/** Adds a point in the stretch between vertices `segIndex` and `segIndex + 1` and says which handle it became. */
export function insertHandle(feature: Shape, stretch: Stretch, point: LngLat): { feature: Shape; handle: Handle } {
  const legs = legsAt(feature, stretch)
  const { leg } = legHolding(legs, stretch.segIndex)
  const { path, kind } = legs[leg]!
  const plain: Leg = { path, kind: kind === 'bent' ? 'straight' : kind }
  return { feature: withLegsAt(feature, stretch, legs.toSpliced(leg, 1, between(plain, path[0]!, point), between(plain, point, path.at(-1)!))), handle: at(leg + 1, stretch.part, stretch.ring) }
}
/** Adds a point in the middle of a leg, which keeps its form. */
export function cutMiddle(feature: Shape, { part, ring, leg, cut }: Middle): { feature: Shape; handle: Handle } {
  const legs = legsAt(feature, { part, ring })
  return { feature: withLegsAt(feature, { part, ring }, legs.toSpliced(leg, 1, ...cutLeg(legs[leg]!, cut))), handle: at(leg + 1, part, ring) }
}
/** Adds a point on a side of a polygon, where it is closest to a place. The shape stays as it is. */
export function addPointAt(feature: Shape, place: LngLat): { feature: Shape; handle: Handle } {
  const { part, ring, leg } = sideNear(feature, place)
  const legs = legsAt(feature, { part, ring })
  return { feature: withLegsAt(feature, { part, ring }, legs.toSpliced(leg, 1, ...cutLeg(legs[leg]!, nearestOn(legs[leg]!.path, place)))), handle: at(leg + 1, part, ring) }
}
/** All of a polygon, moved so that one place in it comes to another. It stays as wide and as high in miles. */
export function movedBy(feature: PolygonFeature, from: LngLat, to: LngLat): PolygonFeature {
  const narrower = Math.cos((from[1] * Math.PI) / 180) / Math.cos((to[1] * Math.PI) / 180)
  return { ...feature, parts: feature.parts.map((rings) => rings.map((ring) => ring.map(([lng, lat]) => [to[0] + (lng - from[0]) * narrower, lat + to[1] - from[1]]))) }
}
function cutLeg({ path, kind, bend }: Leg, cut: Cut): [Leg, Leg] {
  // At a corner there is a point already.
  const { segIndex, t } = cut.t > 0.999 ? { segIndex: cut.segIndex + 1, t: 0 } : cut
  const [first, last] = [path[0]!, path.at(-1)!]
  const [a, b] = [path[segIndex]!, path[segIndex + 1]!]
  const point: LngLat = t ? [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] : a
  if (bend !== undefined) {
    const [head, tail] = cutBend(bend, (segIndex + t) / (path.length - 1))
    return [bentLeg(first, point, head), bentLeg(point, last, tail)]
  }
  return [{ path: [...path.slice(0, segIndex + (t ? 1 : 0)), point], kind }, { path: [point, ...path.slice(segIndex + 1)], kind }]
}

/** Null when the drawing would have too few points left. */
export function removeHandle(feature: Shape, handle: Handle): Shape | null {
  const legs = legsAt(feature, handle)
  const { index, part, ring } = handle
  if (!legs.length) return null
  const around = isAround(feature, legs)
  if (feature.type === 'polygon' && legs.length < 4) {
    // The last corners of a hole remove the hole, and of one area among several, that area.
    const isHole = ring > 0
    const parts = isHole ? feature.parts.map((rings, p) => (p === part ? rings.toSpliced(ring, 1) : rings)) : feature.parts.toSpliced(part, 1)
    const kept = (feature.bends ?? []).flatMap((one) => {
      if (one.part !== part) return [{ ...one, part: !isHole && one.part > part ? one.part - 1 : one.part }]
      return !isHole || one.ring === ring ? [] : [{ ...one, ring: one.ring > ring ? one.ring - 1 : one.ring }]
    })
    return parts.length ? withBends({ ...feature, parts }, kept) : null
  }
  if (legs.length < (around ? 3 : 2)) return null
  // A loop of three points opens instead of folding flat.
  if (around && legs.length === 3) return withLegsAt(feature, handle, [legs[(index + 1) % 3]!])
  if (!around && index === 0) return withLegsAt(feature, handle, legs.slice(1))
  if (!around && index === legs.length) return withLegsAt(feature, handle, legs.slice(0, -1))
  const [before, after] = [legs.at(index - 1)!, legs[index]!]
  const [from, to] = [before.path[0]!, after.path.at(-1)!]
  const joined = follows(before) || follows(after) ? { path: [from, to], kind: 'pending' as const } : bentLeg(from, to, joinBends(before.bend ?? 0, after.bend ?? 0))
  return withLegsAt(feature, handle, index ? legs.toSpliced(index - 1, 2, joined) : [...legs.slice(1, -1), joined])
}

/** A regular shape as a polygon, pulled from one place to another. */
export function figureOf(kind: Figure, from: LngLat, to: LngLat, bearing: number): Pick<PolygonFeature, 'parts' | 'bends'> {
  const corners = figure(kind, from, to, bearing)
  const { path, waypoints, bends = [] } = joinLegs(corners.map((corner, i) => {
    const next = corners[(i + 1) % corners.length]!
    return kind === 'circle' ? bentLeg(corner, next, QUARTER) : straightLeg(corner, next)
  }))
  return { parts: [[path]], ...(bends.length && { bends: bends.map(({ leg, bend }) => ({ part: 0, ring: 0, from: waypoints[leg]!, to: waypoints[leg + 1]!, bend })) }) }
}

// ---- Bends ----

/** Of a side bent without pulling it. */
export const USUAL_BEND = 0.3

export type Side = Pick<Middle, 'part' | 'ring' | 'leg'>
/** Curves one leg, or straightens it when there is no bend. */
export function setBend(feature: Shape, { part, ring, leg }: Side, bend: number): Shape {
  const legs = legsAt(feature, { part, ring })
  const { path } = legs[leg]!
  return withLegsAt(feature, { part, ring }, legs.with(leg, bentLeg(path[0]!, path.at(-1)!, bend)))
}
/** The bend that brings the middle of a leg to a place, and those near it worth keeping to: straight, or on from a neighbor without a corner. */
export function bendsFor(feature: Shape, { part, ring, leg }: Side, to: LngLat): { bend: number; neat: number[] } {
  const legs = legsAt(feature, { part, ring })
  const around = isAround(feature, legs)
  const { path } = legs[leg]!
  const [a, b] = [path[0]!, path.at(-1)!]
  const [before, after] = [legs[leg - 1] ?? (around ? legs.at(-1) : undefined), legs[leg + 1] ?? (around ? legs[0] : undefined)]
  const smooth = [before && smoothBend(before.path.at(-2)!, a, b), after && smoothBend(after.path[1]!, b, a)]
  return { bend: bendTo(a, b, to), neat: [0, ...smooth.flatMap((one, i) => (one ? [i ? -one : one] : []))] }
}
/** The leg nearest to a place, how far that is in feet, and its bend. */
export function sideNear(feature: Shape, place: LngLat): Side & { away: number; bend: number } {
  let best: Side & { away: number; bend: number } = { part: 0, ring: 0, leg: 0, away: Infinity, bend: 0 }
  for (const { part, ring } of ringsOf(feature)) {
    const path = feature.type === 'polygon' ? feature.parts[part]![ring]! : feature.path
    const cut = nearestOn(path, place)
    const away = nearestOnSegment(place, path[cut.segIndex]!, path[cut.segIndex + 1]!).distFt
    if (away >= best.away) continue
    const legs = legsAt(feature, { part, ring })
    const { leg } = legHolding(legs, cut.segIndex)
    best = { part, ring, leg, away, bend: legs[leg]!.bend ?? 0 }
  }
  return best
}

/** A new leg next to these, or in their place, goes along streets if either of them does. */
const kindFrom = (before: Leg, after: Leg) => (follows(before) || follows(after) ? 'pending' : 'straight')

// ---- Joining and splitting ----

const reversedLegs = (legs: Leg[]): Leg[] => legs.map(({ path, kind, bend }) => ({ path: path.toReversed(), kind, ...(bend !== undefined && { bend: -bend }) })).reverse()

/** The same drawing, starting from its other end. */
export const reversedPath = <T extends PathFeature>(feature: T): T =>
  (feature.type === 'line' ? { ...feature, path: feature.path.toReversed() } : withLegs(feature, joinLegs(reversedLegs(legsOf(feature))))) as T

/** Several lines end to end, nearest ends first, keeping the first one's name and look. A gap becomes a leg of its own, along streets if either side is. */
export function mergePaths(features: readonly PathFeature[]): PathFeature {
  const first = features[0]!
  const { order, reversed } = chainLines(features.map(({ path }) => path))
  const legs: Leg[] = []
  order.forEach((index, k) => {
    const own = anyLegsOf(features[index]!)
    const piece = reversed[k] ? reversedLegs(own) : own
    const [last, next] = [legs.at(-1), piece[0]!]
    const [end, start] = [last?.path.at(-1), next.path[0]!]
    if (last && end && distFt(end, start) > TOUCHING_FT) legs.push({ path: [end, start], kind: kindFrom(last, next) })
    else if (end) Object.assign(next, nudged(next, end, next.path.at(-1)!))
    legs.push(...piece)
  })
  return redrawn(first, legs)
}
const TOUCHING_FT = 4

export const mergePolygons = (features: readonly PolygonFeature[]): PolygonFeature => withBends({ ...features[0]!, parts: joinAreas(features.flatMap(({ parts }) => parts)) }, [])

/** The nearest place on a path. */
export function nearestOn(path: readonly LngLat[], point: LngLat): Cut {
  let best: Cut & { distFt: number } = { segIndex: 0, t: 0, distFt: Infinity }
  for (let i = 0; i < path.length - 1; i++) {
    const { t, distFt: away } = nearestOnSegment(point, path[i]!, path[i + 1]!)
    if (away < best.distFt) best = { segIndex: i, t, distFt: away }
  }
  return { segIndex: best.segIndex, t: best.t }
}

/** Two drawings from one, or null at its very ends. The first keeps the id. */
export function splitPath(feature: PathFeature, cut: Cut, newId: string): [PathFeature, PathFeature] | null {
  const { path } = feature
  // Close to a corner means at the corner.
  const segIndex = cut.t > 0.999 ? cut.segIndex + 1 : cut.segIndex
  const t = cut.t > 0.999 || cut.t < 0.001 ? 0 : cut.t
  if (!t && (segIndex <= 0 || segIndex >= path.length - 1)) return null
  const legs = anyLegsOf(feature)
  const { leg, start } = legHolding(legs, segIndex)
  const [head, tail] = !t && start === segIndex ? [legs.slice(0, leg), legs.slice(leg)] : [cutLeg(legs[leg]!, { segIndex: segIndex - start, t })].flatMap(([a, b]) => [[...legs.slice(0, leg), a], [b, ...legs.slice(leg + 1)]])
  return [redrawn(feature, head!), redrawn({ ...feature, id: newId }, tail!)]
}
