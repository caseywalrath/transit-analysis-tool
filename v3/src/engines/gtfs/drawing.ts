// How a feed's transit routes look on a map.
import { lengthMi, simplify, type LngLat } from '../paths.ts'
import type { Feed } from './feed.ts'
import { naturalCompare } from './names.ts'
import { hasCoords, tripStopIds } from './trips.ts'

export const shapePath = (feed: Feed, id: string): LngLat[] => {
  const flat = feed.shapes.get(id)
  return flat ? Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i]!, flat[2 * i + 1]!]) : []
}
/** Through the stops, for a trip without a shape. */
export const stopPath = (feed: Feed, stopIds: readonly string[]): LngLat[] =>
  stopIds.flatMap((id): LngLat[] => {
    const stop = feed.stops.get(id)
    return hasCoords(stop) ? [[stop.lon, stop.lat]] : []
  })

interface Used { id: string; trips: number; miles: number }
/** The one with the most trips first, then the longest. */
export const byUse = (a: Used, b: Used): number => b.trips - a.trips || b.miles - a.miles || naturalCompare(a.id, b.id)

/** About 10 feet: far less than the width of a line. */
const DETAIL_FT = 10
const GRID = 1e4
/** Every path of each transit route, the most used first. A stretch that an earlier path of the same route covers is left out. */
export async function routePaths(feed: Feed, pause: () => Promise<void> | void = () => {}, only?: ReadonlySet<string>): Promise<Map<string, LngLat[][]>> {
  const shapes = new Map<string, Map<string, Used & { path: () => LngLat[] }>>()
  for (const { routeId, shapeId, ti, routeOk } of feed.trips) {
    if (!routeOk || (only && !only.has(routeId))) continue
    let own = shapes.get(routeId)
    if (!own) shapes.set(routeId, (own = new Map()))
    const hasShape = feed.shapes.has(shapeId)
    if (!hasShape && ti < 0) continue
    const stops = hasShape ? [] : tripStopIds(feed, ti)
    const id = hasShape ? shapeId : `\u0001${stops.join()}`
    const used = own.get(id)
    if (used) used.trips++
    else own.set(id, { id, trips: 1, miles: 0, path: () => (hasShape ? shapePath(feed, shapeId) : stopPath(feed, stops)) })
  }
  const out = new Map<string, LngLat[][]>()
  for (const [routeId, own] of shapes) {
    const paths = [...own.values()].map((one) => ({ ...one, points: simplify(one.path(), DETAIL_FT) })).filter(({ points }) => points.length > 1)
    for (const one of paths) one.miles = lengthMi(one.points)
    out.set(routeId, uncovered(paths.sort(byUse).map(({ points }) => points)))
    await pause()
  }
  return out
}

// Where a path has been, as squares about 35 feet wide.
const square = (x: number, y: number) => `${Math.round(x * GRID)} ${Math.round(y * GRID)}`
function uncovered(paths: LngLat[][]): LngLat[][] {
  const seen = new Set<string>()
  const near = (x: number, y: number) => {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) if (seen.has(square(x + dx / GRID, y + dy / GRID))) return true
    return false
  }
  return paths.flatMap((path) => {
    const kept: LngLat[][] = []
    const visited: string[] = []
    let open: LngLat[] | null = null
    for (let i = 1; i < path.length; i++) {
      const [a, b] = [path[i - 1]!, path[i]!]
      const steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[0] - a[0]), Math.abs(b[1] - a[1])) * GRID))
      let isNew = false
      for (let k = 0; k <= steps; k++) {
        const [x, y] = [a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]
        if (!isNew && !near(x, y)) isNew = true
        visited.push(square(x, y))
      }
      if (!isNew) open = null
      else if (open) open.push(b)
      else kept.push((open = [a, b]))
    }
    for (const key of visited) seen.add(key)
    return kept
  })
}
