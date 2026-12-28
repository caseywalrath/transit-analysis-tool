// Where riders change between transit routes: stops close together taken as one place, how long each change takes there, and where two
// transit routes cross without one.
import { USUAL_RIDING } from './byTransit.ts'
import { bearing, bearingGap, distFt, FT_PER_MI, type LngLat } from './paths.ts'
import { NO_ALIGHTING, NO_BOARDING } from './gtfs/feed.ts'
import type { Network } from './gtfs/network.ts'
import { waitsBetween, type Passing } from './gtfs/waits.ts'

export interface Served { at: LngLat; routes: readonly string[] }
/** Feet of latitude in a degree, a little fewer than anywhere on Earth. */
const FT_PER_LAT = 362_000
/** Which things are close, without looking at every pair. `wide` is the most degrees of longitude that `feet` come to. */
function squaresOf(all: readonly { at: LngLat }[], feet: number) {
  const tall = feet / FT_PER_LAT
  const wide = tall / Math.max(0.05, Math.min(...all.map(({ at }) => Math.cos((at[1] * Math.PI) / 180)), 1))
  const squares = new Map<string, number[]>()
  const of = ([lng, lat]: LngLat) => [Math.floor(lng / wide), Math.floor(lat / tall)] as const
  all.forEach(({ at }, i) => { const key = of(at).join(); const own = squares.get(key); if (own) own.push(i); else squares.set(key, [i]) })
  return (at: LngLat): number[] => {
    const [x, y] = of(at)
    const found: number[] = []
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of squares.get(`${x + dx},${y + dy}`) ?? []) if (distFt(at, all[i]!.at) <= feet) found.push(i)
    return found
  }
}

/**
 * Stops within some feet of each other are one place, where together they have at least two transit routes. The next stop of one transit
 * route alone does not join it, however close. Each place has its stops by their position, in order.
 */
export function placesOf(stops: readonly Served[], withinFt: number): number[][] {
  if (!stops.length) return []
  const near = squaresOf(stops, withinFt)
  const up = stops.map((_, i) => i)
  const top = (i: number): number => { while (up[i] !== i) i = up[i] = up[up[i]!]!; return i }
  stops.forEach(({ at, routes }, i) => {
    for (const j of near(at)) if (j > i && new Set([...routes, ...stops[j]!.routes]).size > 1) up[top(j)] = top(i)
  })
  const found = new Map<number, number[]>()
  stops.forEach((_, i) => { const own = found.get(top(i)); if (own) own.push(i); else found.set(top(i), [i]) })
  return [...found.values()].filter((own) => new Set(own.flatMap((i) => stops[i]!.routes)).size > 1)
}

export interface Change {
  from: { route: string; directionId: string }
  to: { route: string; directionId: string }
  /** Arrivals with a departure to change to. */
  changes: number
  /** Seconds. */
  usual: number
  shortest: number
  longest: number
  /** Between the closest two stops of the change. */
  feet: number
  /** The first and the last arrival with a departure to change to, and the last arrival of all, in seconds. */
  first: number
  last: number
  lastArrival: number
  /** Half the time between departures, where the clock times of one of them are made up. */
  isEstimate?: true
}
export interface ChangeOptions { leastSec?: number; mph?: number; mostSec?: number; /** Whether the clock times of a transit route are made up. */ isMadeUp?: (route: string) => boolean }
/** Every change between two transit routes, each way, at each place. `placeOf` has the place of each stop of the network, or -1. */
export function changesAt({ stops, trips }: Network, placeOf: ArrayLike<number>, count: number, { leastSec = USUAL_RIDING.transferMin * 60, mph = 3, mostSec = 7200, isMadeUp = () => false }: ChangeOptions = {}): Change[][] {
  const lines: Map<string, Passing>[] = Array.from({ length: count }, () => new Map())
  for (const { route, directionId, stops: own, arr, dep, not } of trips) {
    own.forEach((stop, i) => {
      const at = placeOf[stop]!
      if (at < 0) return
      const key = `${route}\u0001${directionId}`
      let line = lines[at]!.get(key)
      if (!line) lines[at]!.set(key, (line = { route, directionId, arrivals: [], departures: new Map() }))
      const closed = not?.[i] ?? 0
      if (i > 0 && !(closed & NO_ALIGHTING)) line.arrivals.push({ stop, sec: arr[i]! })
      if (i === own.length - 1 || closed & NO_BOARDING) return
      const times = line.departures.get(stop)
      if (times) times.push(dep[i]!)
      else line.departures.set(stop, [dep[i]!])
    })
  }
  const options = { leastSec, mph, mostSec }
  return lines.map((here) => {
    for (const { departures } of here.values()) for (const times of departures.values()) times.sort((a, b) => a - b)
    return waitsBetween(stops, [...here.values()], options).map((one): Change => {
      const { from, to, gap, least, ...rest } = one
      if (!isMadeUp(from.route) && !isMadeUp(to.route)) return { from, to, ...rest }
      const usual = Math.max(least, gap / 2)
      return { from, to, ...rest, usual, shortest: least, longest: Math.max(least, gap), isEstimate: true }
    })
  })
}
/** The wait in the middle, where a change counts as often as it is possible. Null without any. */
export function usualOf(changes: readonly Pick<Change, 'usual' | 'changes'>[]): number | null {
  const all = changes.toSorted((a, b) => a.usual - b.usual)
  const half = all.reduce((sum, one) => sum + one.changes, 0) / 2
  let before = 0
  return all.find((one) => (before += one.changes) >= half)?.usual ?? null
}

/** The main path of a transit route each way, and its stops. */
export interface Crossing { at: LngLat; a: number; b: number; /** From here to where the two do connect. Null where they never do. */ feet: number | null }
export interface CrossedRoute { paths: readonly (readonly LngLat[])[]; stops: readonly LngLat[] }
/** Two streets that meet at less than this are one that runs beside the other. */
const TURNED = 30
/** Riders who can change within half a mile of a crossing are not missing it. */
const NEARBY_FT = FT_PER_MI / 2
/** Two transit routes that cross several times within a quarter mile cross once. */
const SAME_FT = FT_PER_MI / 4
/**
 * Where the paths of two transit routes cross and no stop of the one is within `changeFt` of a stop of the other anywhere nearby. How far
 * riders would have to go to change is with each.
 */
export function crossingsWithout(routes: readonly CrossedRoute[], changeFt: number): Crossing[] {
  interface Side { route: number; a: LngLat; b: LngLat; heading: number }
  const CELL = 0.004
  const cells = new Map<string, Side[]>()
  routes.forEach(({ paths }, route) => {
    for (const path of paths) for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!]
      if (a[0] === b[0] && a[1] === b[1]) continue
      const side = { route, a, b, heading: bearing(a, b) ?? 0 }
      const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])].map((x) => Math.floor(x / CELL)) as [number, number]
      const [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])].map((y) => Math.floor(y / CELL)) as [number, number]
      for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const key = `${x},${y}`; const own = cells.get(key); if (own) own.push(side); else cells.set(key, [side]) }
    }
  })
  const met = new Map<string, LngLat[]>()
  for (const own of cells.values()) for (let i = 0; i < own.length; i++) for (let j = i + 1; j < own.length; j++) {
    const [s, t] = [own[i]!, own[j]!]
    if (s.route === t.route) continue
    const gap = bearingGap(s.heading, t.heading)
    if (Math.min(gap, 180 - gap) < TURNED) continue
    const at = meeting(s.a, s.b, t.a, t.b)
    if (!at) continue
    const key = s.route < t.route ? `${s.route} ${t.route}` : `${t.route} ${s.route}`
    const known = met.get(key)
    if (!known) met.set(key, [at])
    else if (!known.some((one) => distFt(one, at) < SAME_FT)) known.push(at)
  }
  if (!met.size) return []
  // The stops of each transit route that are close enough to one of each other route to change there.
  const all = routes.flatMap(({ stops }, route) => stops.map((at) => ({ at, route })))
  const near = all.length ? squaresOf(all, changeFt) : () => []
  const spots = new Map<string, LngLat[]>()
  for (const { at, route } of all) for (const i of near(at)) {
    const other = all[i]!.route
    if (other <= route || !met.has(`${route} ${other}`)) continue
    const key = `${route} ${other}`
    const own = spots.get(key)
    if (own) own.push(at)
    else spots.set(key, [at])
  }
  return [...met].flatMap(([key, places]) => {
    const [a, b] = key.split(' ').map(Number) as [number, number]
    return places.flatMap((at): Crossing[] => {
      const feet = (spots.get(key) ?? []).reduce((least, spot) => Math.min(least, distFt(at, spot)), Infinity)
      return feet <= NEARBY_FT ? [] : [{ at, a, b, feet: Number.isFinite(feet) ? feet : null }]
    })
  })
}
/** Where two straight stretches cross. */
function meeting([ax, ay]: LngLat, [bx, by]: LngLat, [cx, cy]: LngLat, [dx, dy]: LngLat): LngLat | null {
  const [rx, ry, sx, sy] = [bx - ax, by - ay, dx - cx, dy - cy]
  const cross = rx * sy - ry * sx
  if (!cross) return null
  const u = ((cx - ax) * sy - (cy - ay) * sx) / cross
  const v = ((cx - ax) * ry - (cy - ay) * rx) / cross
  return u < 0 || u > 1 || v < 0 || v > 1 ? null : [ax + u * rx, ay + u * ry]
}
