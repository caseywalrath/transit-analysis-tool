// The size of polygons on the globe, circles, and places along a path.
import { distFt, FT_PER_MI, MI_PER_DEG, type LngLat } from './paths.ts'

const RAD = Math.PI / 180
/** Square miles inside one closed ring, whichever way it runs. */
export function ringSqMi(ring: readonly LngLat[]): number {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [[aLng, aLat], [bLng, bLat]] = [ring[i]!, ring[i + 1]!]
    sum += (bLng - aLng) * RAD * (2 + Math.sin(aLat * RAD) + Math.sin(bLat * RAD))
  }
  const radius = MI_PER_DEG / RAD
  return Math.abs((sum * radius * radius) / 2)
}
/** Square miles of areas given as their outer ring, then any holes. */
export const areaSqMi = (parts: readonly LngLat[][][]): number =>
  parts.reduce((total, [outer = [], ...holes]) => total + ringSqMi(outer) - holes.reduce((sum, hole) => sum + ringSqMi(hole), 0), 0)

const SIDES = 64
/** A circle on the globe, as one ring. */
export function circle([lng, lat]: LngLat, miles: number): LngLat[] {
  const far = (miles / MI_PER_DEG) * RAD
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const ring = Array.from({ length: SIDES }, (_, i): LngLat => {
    const bearing = (-i * 2 * Math.PI) / SIDES
    const y = Math.asin(sin * Math.cos(far) + cos * Math.sin(far) * Math.cos(bearing))
    return [lng + Math.atan2(Math.sin(bearing) * Math.sin(far) * cos, Math.cos(far) - sin * Math.sin(y)) / RAD, y / RAD]
  })
  return [...ring, ring[0]!]
}
/** Places along a path, no farther apart than `miles`. */
export function placesAlong(path: readonly LngLat[], miles: number): LngLat[] {
  return path.flatMap((from, i): LngLat[] => {
    const to = path[i + 1]
    if (!to) return [from]
    const steps = Math.ceil(distFt(from, to) / (miles * FT_PER_MI)) || 1
    return Array.from({ length: steps }, (_, k): LngLat => [from[0] + ((to[0] - from[0]) * k) / steps, from[1] + ((to[1] - from[1]) * k) / steps])
  })
}
/** The smallest area without a dent around some places, as one ring that is this far from them. */
/** A place well inside an area: the middle of the widest stretch across its largest part, at the height of that part's middle. */
export function placeInside(parts: readonly (readonly (readonly LngLat[])[])[]): LngLat | null {
  const largest = parts.map((rings) => ({ rings, size: areaSqMi([rings as LngLat[][]]) })).sort((a, b) => b.size - a.size)[0]?.rings
  const outer = largest?.[0]
  if (!outer?.length) return null
  const lats = outer.map(([, lat]) => lat)
  // Off the middle by a hair, so that it does not run along a side.
  const lat = Math.min(...lats) + (Math.max(...lats) - Math.min(...lats)) * 0.5001
  const crossed = largest!.flatMap((ring) => ring.flatMap(([lng, from], i) => {
    const [nextLng, to] = ring[(i + 1) % ring.length]!
    return (from > lat) === (to > lat) ? [] : [lng + ((lat - from) / (to - from)) * (nextLng - lng)]
  })).sort((a, b) => a - b)
  let best: [number, number] | null = null
  for (let i = 0; i + 1 < crossed.length; i += 2) if (!best || crossed[i + 1]! - crossed[i]! > best[1] - best[0]) best = [crossed[i]!, crossed[i + 1]!]
  return best && [(best[0] + best[1]) / 2, lat]
}
export function hullAround(places: readonly LngLat[], miles: number): LngLat[] {
  const outer = hullOf(places)
  return hullOf(outer.flatMap((place) => circle(place, miles).filter((_, i) => i % HULL_EVERY === 0)))
}
/** Every how many points of a circle count, since the ring has many circles. */
const HULL_EVERY = 4
function hullOf(places: readonly LngLat[]): LngLat[] {
  const sorted = [...places].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const isRight = (a: LngLat, b: LngLat, c: LngLat) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]) <= 0
  const half = (all: readonly LngLat[]) => {
    const own: LngLat[] = []
    for (const place of all) { while (own.length > 1 && isRight(own.at(-2)!, own.at(-1)!, place)) own.pop(); own.push(place) }
    return own.slice(0, -1)
  }
  const ring = [...half(sorted), ...half(sorted.toReversed())]
  return ring.length ? [...ring, ring[0]!] : []
}
