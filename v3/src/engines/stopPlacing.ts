// Where stops go along a path: at every cross street, or about every so many feet and at a cross street when one is near.
import { distFt, lengthMi, nearestOnSegment, FT_PER_MI, MI_PER_DEG, type LngLat } from './paths.ts'

export interface Street { name: string; path: LngLat[] }
/** A place on a path. `along` is in feet from its start. */
export interface Place { at: LngLat; along: number }
export interface Crossing extends Place { name: string }

/** A street this close to the path, in feet, touches it. */
const TOUCH = 25
/** Both roadways of a divided street, and where a street changes its name, are one crossing. */
const SAME_STREET = 300
const SAME_PLACE = 90
/** A street with this much of itself on the path is the one being followed, not one that crosses. */
const FOLLOWED = 120

type XY = [x: number, y: number]

/** Named streets that cross a path, in order along it. The streets the path itself follows are left out. */
export function crossings(path: readonly LngLat[], streets: readonly Street[]): Crossing[] {
  if (path.length < 2) return []
  const [lng, lat] = path[0]!
  const feet = MI_PER_DEG * FT_PER_MI
  const k = Math.cos((lat * Math.PI) / 180) * feet
  const flat = ([x, y]: LngLat): XY => [(x - lng) * k, (y - lat) * feet]
  const line = path.map(flat)
  const starts = [0]
  for (let i = 1; i < line.length; i++) starts.push(starts[i - 1]! + Math.hypot(line[i]![0] - line[i - 1]![0], line[i]![1] - line[i - 1]![1]))
  const placeOf = (segment: number, t: number): Place => {
    const [a, b] = [path[segment]!, path[segment + 1]!]
    return { at: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], along: starts[segment]! + (starts[segment + 1]! - starts[segment]!) * t }
  }
  const met: Crossing[] = []
  const followed = new Map<string, [from: number, to: number][]>()
  for (const { name, path: street } of streets) {
    const points = street.map(flat)
    // Where this street touches the path. Side by side with it, that is a stretch.
    const touches: { from: number; to: number; at: Place }[] = []
    for (let j = 1; j < points.length; j++) {
      const [c, d] = [points[j - 1]!, points[j]!]
      for (let i = 0; i < line.length - 1; i++) {
        const a = line[i]!
        const b = line[i + 1]!
        if (isApart(a[0], b[0], c[0], d[0]) || isApart(a[1], b[1], c[1], d[1])) continue
        const cut = meets(a, b, c, d)
        if (cut !== null) {
          const at = placeOf(i, cut)
          touches.push({ from: at.along, to: at.along, at })
          continue
        }
        const [t, u] = [nearest(c, a, b).t, nearest(d, a, b).t].sort((x, y) => x - y) as [number, number]
        const [from, to] = [placeOf(i, t), placeOf(i, u)]
        const close = [t, u].filter((one) => nearest([a[0] + (b[0] - a[0]) * one, a[1] + (b[1] - a[1]) * one], c, d).away <= TOUCH)
        if (close.length === 2) touches.push({ from: from.along, to: to.along, at: from })
        else if (close.length === 1) {
          const at = close[0] === t ? from : to
          touches.push({ from: at.along, to: at.along, at })
        }
      }
    }
    touches.sort((a, b) => a.from - b.from)
    // Touches close together are one meeting. If the path stays with the street, it is being followed.
    for (let i = 0; i < touches.length;) {
      const [first] = [touches[i]!]
      let [reach, beside, end] = [first.to, first.to - first.from, i + 1]
      for (; end < touches.length && touches[end]!.from - reach < SAME_STREET; end++) {
        const { from, to } = touches[end]!
        beside += Math.max(0, to - Math.max(from, reach))
        reach = Math.max(reach, to)
      }
      if (beside > FOLLOWED) followed.set(name, [...(followed.get(name) ?? []), [first.from, reach]])
      else met.push({ ...touches[(i + end - 1) >> 1]!.at, name })
      i = end
    }
  }

  const found: Crossing[] = []
  for (const one of met.sort((a, b) => a.along - b.along)) {
    if (followed.get(one.name)?.some(([from, to]) => one.along > from - SAME_STREET && one.along < to + SAME_STREET)) continue
    if (found.some((other) => one.along - other.along < (other.name === one.name ? SAME_STREET : SAME_PLACE))) continue
    found.push(one)
  }
  return found
}

/** A stop at each end, and between them at every crossing or about every `spacing` feet. Names come from the crossings. */
export function placeStops(path: readonly LngLat[], spacing: number | 'crossings', streets: readonly Crossing[]): (Place & { name: string | null })[] {
  if (path.length < 2) return []
  const total = lengthMi(path) * FT_PER_MI
  const isLoop = distFt(path[0]!, path.at(-1)!) < 1
  const nameAt = (along: number) => nearestTo(streets, along, SAME_STREET / 2)?.name ?? null
  const start = { at: path[0]!, along: 0, name: nameAt(0) }
  const end = { at: path.at(-1)!, along: total, name: nameAt(total) }
  const free = SAME_STREET / 2
  const between = spacing === 'crossings' ? streets.filter(({ along }) => along > free && along < total - free) : evenly(path, total, spacing, streets)
  return [start, ...between, ...(isLoop ? [] : [end])]
}

function evenly(path: readonly LngLat[], total: number, spacing: number, streets: readonly Crossing[]): (Place & { name: string | null })[] {
  const count = Math.max(1, Math.round(total / spacing))
  const step = total / count
  const found: (Place & { name: string | null })[] = []
  for (let i = 1; i < count; i++) {
    const near = nearestTo(streets, step * i, step * 0.4)
    found.push(near ?? { at: pointAlong(path, step * i), along: step * i, name: null })
  }
  return found
}
const nearestTo = (streets: readonly Crossing[], along: number, reach: number) =>
  streets.reduce<Crossing | null>((best, one) => (Math.abs(one.along - along) <= (best ? Math.abs(best.along - along) - 1e-9 : reach) ? one : best), null)

/** The point this many feet from the start. */
export function pointAlong(path: readonly LngLat[], feet: number): LngLat {
  let left = feet
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    const length = distFt(a, b)
    if (left <= length && length > 0) return [a[0] + (b[0] - a[0]) * left / length, a[1] + (b[1] - a[1]) * left / length]
    left -= length
  }
  return path.at(-1)!
}
/** The part of a path between two distances from its start, in feet. */
export function stretch(path: readonly LngLat[], from: number, to: number): LngLat[] {
  const inside: LngLat[] = []
  let walked = 0
  for (let i = 1; i < path.length - 1; i++) {
    walked += distFt(path[i - 1]!, path[i]!)
    if (walked > from + 0.1 && walked < to - 0.1) inside.push(path[i]!)
  }
  return [pointAlong(path, from), ...inside, pointAlong(path, to)]
}
/** Where a point is along a path and how far from it, in feet. */
export function along(path: readonly LngLat[], point: LngLat): { along: number; away: number } {
  let best = { along: 0, away: Infinity }
  let before = 0
  for (let i = 1; i < path.length; i++) {
    const [a, b] = [path[i - 1]!, path[i]!]
    const length = distFt(a, b)
    const { t, distFt: away } = nearestOnSegment(point, a, b)
    if (away < best.away) best = { along: before + length * t, away }
    before += length
  }
  return best
}

/** Whether two stretches of one axis are too far apart for the lines over them to touch. */
const isApart = (a: number, b: number, c: number, d: number) => Math.max(a, b) + TOUCH < Math.min(c, d) || Math.max(c, d) + TOUCH < Math.min(a, b)

function nearest([px, py]: XY, [ax, ay]: XY, [bx, by]: XY): { t: number; away: number } {
  const [dx, dy] = [bx - ax, by - ay]
  const square = dx * dx + dy * dy
  const t = square ? Math.min(1, Math.max(0, ((px - ax) * dx + (py - ay) * dy) / square)) : 0
  return { t, away: Math.hypot(ax + dx * t - px, ay + dy * t - py) }
}
/** How far along a-b it is cut by c-d, or null. */
function meets([ax, ay]: XY, [bx, by]: XY, [cx, cy]: XY, [dx, dy]: XY): number | null {
  const [rx, ry, sx, sy] = [bx - ax, by - ay, dx - cx, dy - cy]
  const cross = rx * sy - ry * sx
  // Nearly parallel lines run together instead of crossing.
  if (Math.abs(cross) < 0.2 * Math.hypot(rx, ry) * Math.hypot(sx, sy)) return null
  const t = ((cx - ax) * sy - (cy - ay) * sx) / cross
  const u = ((cx - ax) * ry - (cy - ay) * rx) / cross
  return t >= 0 && t <= 1 && u >= 0 && u <= 1 ? t : null
}
