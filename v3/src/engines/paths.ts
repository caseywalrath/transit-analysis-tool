// Measuring along and near a line. Flat-earth math, which is close enough at city scale.
export type LngLat = [lng: number, lat: number]
/** A place on a line: the fraction `t` of the way along segment `segIndex`. */
export interface Cut {
  segIndex: number
  t: number
}

export const FT_PER_MI = 5280
/** Streets are longer than the straight line by about this much. */
export const DETOUR = 1.3
/** One degree of latitude, on a sphere of the Earth's mean radius (6,371.0088 km). Turf uses the same. */
export const MI_PER_DEG = (Math.PI / 180) * 3958.7613

export const distMi = (a: LngLat, b: LngLat): number => {
  const lat = (((a[1] + b[1]) / 2) * Math.PI) / 180
  const dx = (b[0] - a[0]) * Math.cos(lat) * MI_PER_DEG
  const dy = (b[1] - a[1]) * MI_PER_DEG
  return Math.sqrt(dx * dx + dy * dy)
}

export const distFt = (a: LngLat, b: LngLat): number => distMi(a, b) * FT_PER_MI

/** Which way one place is from another, in degrees from north. Null for the same place. */
export function bearing([lngA, latA]: LngLat, [lngB, latB]: LngLat): number | null {
  const [x, y] = [(lngB - lngA) * Math.cos(((latA + latB) / 2) * (Math.PI / 180)), latB - latA]
  return x || y ? (Math.atan2(x, y) * 180) / Math.PI : null
}
/** Degrees between two of them, up to 180. */
export const bearingGap = (a: number, b: number): number => Math.abs(((a - b + 540) % 360) - 180)

export function lengthMi(coords: readonly LngLat[]): number {
  let total = 0
  for (let i = 1; i < coords.length; i++) total += distMi(coords[i - 1]!, coords[i]!)
  return total
}

/** Miles from the start of the line to a cut. */
export const alongMi = (coords: readonly LngLat[], { segIndex, t }: Cut): number =>
  lengthMi(coords.slice(0, segIndex + 1)) + distMi(coords[segIndex]!, coords[segIndex + 1]!) * t

/** Nearest point to `p` on segment a-b, in a projection centered on `p`. */
export function nearestOnSegment(p: LngLat, a: LngLat, b: LngLat): { t: number; distFt: number } {
  const k = Math.cos((p[1] * Math.PI) / 180)
  const ax = (a[0] - p[0]) * k
  const ay = a[1] - p[1]
  const dx = (b[0] - p[0]) * k - ax
  const dy = b[1] - p[1] - ay
  const len2 = dx * dx + dy * dy
  const t = Math.max(0, Math.min(1, len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0))
  const x = ax + dx * t
  const y = ay + dy * t
  return { t, distFt: Math.sqrt(x * x + y * y) * MI_PER_DEG * FT_PER_MI }
}

/** The southwest and northeast corners around some places, or null without any. */
export function boundsOf(places: Iterable<LngLat>): [LngLat, LngLat] | null {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  for (const [lng, lat] of places) {
    west = Math.min(west, lng); east = Math.max(east, lng)
    south = Math.min(south, lat); north = Math.max(north, lat)
  }
  return west <= east ? [[west, south], [east, north]] : null
}

/** Leaves out points that lie within `feet` of the line without them (Douglas-Peucker). */
export function simplify(path: readonly LngLat[], feet: number): LngLat[] {
  if (path.length < 3) return [...path]
  const keep = new Uint8Array(path.length)
  keep[0] = keep[path.length - 1] = 1
  const spans: [number, number][] = [[0, path.length - 1]]
  while (spans.length) {
    const [from, to] = spans.pop()!
    let [farthest, away] = [0, feet]
    for (let i = from + 1; i < to; i++) {
      const { distFt } = nearestOnSegment(path[i]!, path[from]!, path[to]!)
      if (distFt > away) [farthest, away] = [i, distFt]
    }
    if (!farthest) continue
    keep[farthest] = 1
    spans.push([from, farthest], [farthest, to])
  }
  return path.filter((_, i) => keep[i])
}
