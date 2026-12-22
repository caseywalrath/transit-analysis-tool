// Reshaping one drawing: moving, adding and removing its points, joining and splitting. Each function returns a new
// feature and leaves the old one alone.
//
// A route feature is made of legs between waypoints. Changing a waypoint leaves the legs beside it straight and lists
// them in `stale`, for data/streetRouting.ts to send along streets again.
import { joinAreas } from '../engines/areas.ts'
import { chainLines } from '../engines/joinLines.ts'
import { distFt, nearestOnSegment, type Cut } from '../engines/paths.ts'
import type { Feature, LineFeature, LngLat, PolygonFeature, RouteFeature } from './types.ts'

export type PathFeature = LineFeature | RouteFeature
export type Shape = PathFeature | PolygonFeature
/** A point that can be moved. `index` counts vertices, or waypoints of a route feature. Part and ring are for polygons. */
export interface Handle { part: number; ring: number; index: number }
export interface Reshaped<T extends Feature = Feature> { feature: T; stale: number[] }

const at = (index: number, part = 0, ring = 0): Handle => ({ part, ring, index })
const same = (a: LngLat | undefined, b: LngLat | undefined) => a !== undefined && b !== undefined && a[0] === b[0] && a[1] === b[1]
const isClosed = (path: readonly LngLat[]) => path.length > 3 && same(path[0], path.at(-1))
export const isPath = (feature: Feature | undefined): feature is PathFeature => feature?.type === 'line' || feature?.type === 'route'
export const isShape = (feature: Feature | undefined): feature is Shape => isPath(feature) || feature?.type === 'polygon'

// ---- Legs of a route feature ----

export interface Leg { path: LngLat[]; straight: boolean }
export const legsOf = ({ path, waypoints, straight = [] }: RouteFeature): Leg[] =>
  waypoints.slice(1).map((end, leg) => ({ path: path.slice(waypoints[leg], end + 1), straight: straight.includes(leg) }))

/** Legs back into one path. Where a leg starts away from the end of the one before, both points are kept. */
export function joinLegs(legs: readonly Leg[]): Pick<RouteFeature, 'path' | 'waypoints' | 'straight'> {
  const path: LngLat[] = []
  const waypoints = [0]
  for (const leg of legs) {
    path.push(...(same(path.at(-1), leg.path[0]) ? leg.path.slice(1) : leg.path))
    waypoints.push(path.length - 1)
  }
  const straight = legs.flatMap((leg, i) => (leg.straight ? [i] : []))
  return { path, waypoints, straight: straight.length ? straight : undefined }
}
const withLegs = (feature: RouteFeature, legs: readonly Leg[]): RouteFeature => {
  const { straight, ...rest } = joinLegs(legs)
  const { straight: _, ...plain } = feature
  return { ...plain, ...rest, ...(straight && { straight }) }
}

/** Puts a street answer into a leg. The points at its ends move onto the street when that is close by. */
export function setLeg(feature: RouteFeature, leg: number, streets: readonly LngLat[]): RouteFeature {
  const legs = legsOf(feature)
  const target = legs[leg]
  if (!target || streets.length < 2) return feature
  const [from, to] = [target.path[0]!, target.path.at(-1)!]
  const start = distFt(from, streets[0]!) < CLOSE_FT ? streets[0]! : from
  const end = distFt(to, streets.at(-1)!) < CLOSE_FT ? streets.at(-1)! : to
  target.path = [start, ...streets.filter((point, i) => !(i === 0 && same(point, start)) && !(i === streets.length - 1 && same(point, end))), end]
  // Neighbors end where this one starts.
  const before = legs[leg - 1]
  const after = legs[leg + 1]
  if (before) before.path = [...before.path.slice(0, -1), start]
  if (after) after.path = [end, ...after.path.slice(1)]
  return withLegs(feature, legs)
}
const CLOSE_FT = 160

/** The two ends of a leg, to ask for streets between them. */
export const endsOf = (feature: RouteFeature, leg: number): [LngLat, LngLat] => [feature.path[feature.waypoints[leg]!]!, feature.path[feature.waypoints[leg + 1]!]!]

// ---- Handles ----

export function handlesOf(feature: Shape): { handle: Handle; at: LngLat }[] {
  switch (feature.type) {
    case 'line': return (isClosed(feature.path) ? feature.path.slice(0, -1) : feature.path).map((point, i) => ({ handle: at(i), at: point }))
    case 'route': return feature.waypoints.map((position, i) => ({ handle: at(i), at: feature.path[position]! }))
    case 'polygon': return feature.parts.flatMap((rings, part) => rings.flatMap((ring, r) => ring.slice(0, -1).map((point, i) => ({ handle: at(i, part, r), at: point }))))
  }
}

const mapRing = (feature: PolygonFeature, { part, ring }: Handle, change: (points: LngLat[]) => LngLat[]): PolygonFeature => ({
  ...feature,
  parts: feature.parts.map((rings, p) => (p !== part ? rings : rings.map((points, r) => {
    if (r !== ring) return points
    const open = change(points.slice(0, -1))
    return [...open, open[0]!]
  }))),
})
const changePath = (feature: LineFeature, change: (points: LngLat[]) => LngLat[]): LineFeature => {
  if (!isClosed(feature.path)) return { ...feature, path: change([...feature.path]) }
  const open = change(feature.path.slice(0, -1))
  return { ...feature, path: [...open, open[0]!] }
}
/** Straightens legs so they join new ends; the ones that follow streets have to be asked for again. */
function straighten(feature: RouteFeature, legs: Leg[], changed: readonly number[]): Reshaped<RouteFeature> {
  return { feature: withLegs(feature, legs), stale: changed.filter((leg) => legs[leg] && !legs[leg].straight) }
}

export function moveHandle(feature: Shape, handle: Handle, to: LngLat): Reshaped<Shape> {
  const put = (points: LngLat[]) => points.with(handle.index, to)
  if (feature.type === 'line') return { feature: changePath(feature, put), stale: [] }
  if (feature.type === 'polygon') return { feature: mapRing(feature, handle, put), stale: [] }
  const legs = legsOf(feature)
  const [before, after] = [legs[handle.index - 1], legs[handle.index]]
  if (before) before.path = [before.path[0]!, to]
  if (after) after.path = [to, after.path.at(-1)!]
  return straighten(feature, legs, [handle.index - 1, handle.index])
}

/** Adds a point in the stretch between vertices `segIndex` and `segIndex + 1` and says which handle it became. */
export function insertHandle(feature: Shape, segment: Omit<Handle, 'index'> & { segIndex: number }, point: LngLat): Reshaped<Shape> & { handle: Handle } {
  const { part, ring, segIndex } = segment
  const add = (points: LngLat[]) => points.toSpliced(segIndex + 1, 0, point)
  if (feature.type === 'line') return { feature: changePath(feature, add), stale: [], handle: at(segIndex + 1) }
  if (feature.type === 'polygon') return { feature: mapRing(feature, at(0, part, ring), add), stale: [], handle: at(segIndex + 1, part, ring) }
  const legs = legsOf(feature)
  const leg = legAt(feature, segIndex)
  const { path, straight } = legs[leg]!
  legs.splice(leg, 1, { path: [path[0]!, point], straight }, { path: [point, path.at(-1)!], straight })
  return { ...straighten(feature, legs, [leg, leg + 1]), handle: at(leg + 1) }
}
const legAt = ({ waypoints }: RouteFeature, segIndex: number) => Math.max(0, waypoints.findLastIndex((position, i) => position <= segIndex && i < waypoints.length - 1))

/** Null when the drawing would have too few points left. */
export function removeHandle(feature: Shape, handle: Handle): Reshaped<Shape> | null {
  const drop = (points: LngLat[]) => points.toSpliced(handle.index, 1)
  if (feature.type === 'line') {
    const closed = isClosed(feature.path)
    if (feature.path.length < 3) return null
    // A closed line of three corners opens instead of folding flat.
    if (closed && feature.path.length === 4) return { feature: { ...feature, path: drop(feature.path.slice(0, -1)) }, stale: [] }
    return { feature: changePath(feature, drop), stale: [] }
  }
  if (feature.type === 'polygon') {
    const ring = feature.parts[handle.part]?.[handle.ring]
    if (!ring) return null
    if (ring.length > 4) return { feature: mapRing(feature, handle, drop), stale: [] }
    // The last corners of a hole remove the hole, and of one area among several, that area.
    const parts = handle.ring > 0
      ? feature.parts.map((rings, part) => (part === handle.part ? rings.toSpliced(handle.ring, 1) : rings))
      : feature.parts.toSpliced(handle.part, 1)
    return parts.length ? { feature: { ...feature, parts }, stale: [] } : null
  }
  const legs = legsOf(feature)
  if (legs.length < 2) return null
  if (handle.index === 0) return { feature: withLegs(feature, legs.slice(1)), stale: [] }
  if (handle.index === legs.length) return { feature: withLegs(feature, legs.slice(0, -1)), stale: [] }
  const [before, after] = [legs[handle.index - 1]!, legs[handle.index]!]
  legs.splice(handle.index - 1, 2, { path: [before.path[0]!, after.path.at(-1)!], straight: before.straight && after.straight })
  return straighten(feature, legs, [handle.index - 1])
}

// ---- Joining and splitting ----

const reversedLegs = (legs: Leg[]): Leg[] => legs.map(({ path, straight }) => ({ path: path.toReversed(), straight })).reverse()

/** Several lines and route features end to end, nearest ends first, keeping the first one's name and look. A gap becomes a leg of its own. */
export function mergePaths(features: readonly PathFeature[]): Reshaped<PathFeature> {
  const [first] = features
  const { order, reversed } = chainLines(features.map(({ path }) => path))
  const pieces = order.map((index, k) => {
    const feature = features[index]!
    const legs: Leg[] = feature.type === 'route' ? legsOf(feature) : [{ path: feature.path, straight: true }]
    return reversed[k] ? reversedLegs(legs) : legs
  })
  const legs: Leg[] = []
  const stale: number[] = []
  for (const piece of pieces) {
    const [end, start] = [legs.at(-1)?.path.at(-1), piece[0]!.path[0]!]
    if (end && distFt(end, start) > TOUCHING_FT) {
      if (first!.type === 'route') stale.push(legs.length)
      legs.push({ path: [end, start], straight: first!.type !== 'route' })
    } else if (end) piece[0]!.path = [end, ...piece[0]!.path.slice(1)]
    legs.push(...piece)
  }
  if (first!.type === 'line') return { feature: { ...first!, path: joinLegs(legs).path }, stale: [] }
  // A line feature inside a route feature keeps its bends, as points of one straight leg each.
  const bends = legs.flatMap((leg) => (leg.straight ? leg.path.slice(1).map((point, i) => ({ path: [leg.path[i]!, point], straight: true })) : [leg]))
  return { feature: withLegs(first as RouteFeature, bends), stale: stale.map((leg) => bends.indexOf(legs[leg]!)) }
}
const TOUCHING_FT = 4

export const mergePolygons = (features: readonly PolygonFeature[]): PolygonFeature => ({ ...features[0]!, parts: joinAreas(features.flatMap(({ parts }) => parts)) })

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
export function splitPath<T extends PathFeature>(feature: T, cut: Cut, newId: string): [T, T] | null {
  const { path } = feature
  // Close to a corner means at the corner.
  const segIndex = cut.t > 0.999 ? cut.segIndex + 1 : cut.segIndex
  const atCorner = cut.t > 0.999 || cut.t < 0.001
  if (atCorner && (segIndex <= 0 || segIndex >= path.length - 1)) return null
  const [a, b] = [path[segIndex]!, path[Math.min(segIndex + 1, path.length - 1)]!]
  const point: LngLat = atCorner ? a : [a[0] + (b[0] - a[0]) * cut.t, a[1] + (b[1] - a[1]) * cut.t]
  const head = atCorner ? path.slice(0, segIndex + 1) : [...path.slice(0, segIndex + 1), point]
  const tail = [point, ...path.slice(segIndex + 1)]
  if (feature.type === 'line') return [{ ...feature, path: head }, { ...feature, id: newId, path: tail }]

  const { waypoints, straight = [] } = feature
  const leg = legAt(feature, atCorner ? Math.max(0, segIndex - 1) : segIndex)
  const isWaypoint = atCorner && waypoints.includes(segIndex)
  const shift = path.length - tail.length
  const firstOfTail = isWaypoint ? leg + 1 : leg
  const piece = (id: string, part: LngLat[], positions: number[], legs: number[]): T => {
    const { straight: _, ...plain } = feature
    return { ...plain, id, path: part, waypoints: positions, ...(legs.length && { straight: legs }) } as T
  }
  return [
    piece(feature.id, head, [...waypoints.slice(0, leg + 1), head.length - 1], straight.filter((n) => n <= leg)),
    piece(newId, tail, [0, ...waypoints.slice(leg + 1).filter((n) => n - shift > 0).map((n) => n - shift)], straight.filter((n) => n >= firstOfTail).map((n) => n - firstOfTail)),
  ]
}
