// Bends, right angles and regular shapes, worked out on a flat plane that is true around where they are drawn.
//
// A bend is how far the middle of an arc lies from the straight line between its ends, as a share of half that line, and
// positive to the left. 1 is half a circle. It stays the same when the ends move, so the curve keeps its form.
import type { LngLat } from './paths.ts'

type XY = [number, number]
/** Of a plane with north up, in degrees of latitude. */
const plane = (origin: LngLat) => {
  const across = Math.cos((origin[1] * Math.PI) / 180)
  return {
    in: ([lng, lat]: LngLat): XY => [(lng - origin[0]) * across, lat - origin[1]],
    out: ([x, y]: XY): LngLat => [origin[0] + x / across, origin[1] + y],
  }
}
const middleOf = (a: LngLat, b: LngLat): LngLat => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]

/** No bend is more than half a circle. */
const MOST = 1
/** Each piece of a drawn curve turns by at most this. */
const PIECE = (6 * Math.PI) / 180

/** The curve from `a` to `b`. Its middle is always one of its points. */
export function arc(a: LngLat, b: LngLat, bend: number): LngLat[] {
  const { in: flat, out } = plane(middleOf(a, b))
  const [[ax, ay], [bx, by]] = [flat(a), flat(b)]
  const half = Math.hypot(bx - ax, by - ay) / 2
  const depth = Math.min(MOST, Math.abs(bend))
  if (!half || depth < 1e-6) return [a, b]
  const [ux, uy] = [(bx - ax) / 2 / half, (by - ay) / 2 / half]
  const turn = 4 * Math.atan(depth)
  const radius = (half * (1 + depth * depth)) / (2 * depth)
  const pieces = 2 * Math.max(2, Math.ceil(turn / PIECE / 2))
  const path = [a]
  for (let i = 1; i < pieces; i++) {
    const angle = turn * (i / pieces - 0.5)
    const along = radius * Math.sin(angle)
    const aside = (depth * half - radius + radius * Math.cos(angle)) * Math.sign(bend)
    path.push(out([ux * along - uy * aside, uy * along + ux * aside]))
  }
  return [...path, b]
}
/** The bend that puts the middle of the curve as far to the side as `to` is. */
export function bendTo(a: LngLat, b: LngLat, to: LngLat): number {
  const { in: flat } = plane(middleOf(a, b))
  const [[ax, ay], [bx, by], [x, y]] = [flat(a), flat(b), flat(to)]
  const half = Math.hypot(bx - ax, by - ay) / 2
  if (!half) return 0
  const aside = ((bx - ax) * y - (by - ay) * x) / 2 / half
  return Math.max(-MOST, Math.min(MOST, aside / half))
}
/** The bends of the two parts of a curve that is cut at a share of its length. */
export const cutBend = (bend: number, share: number): [number, number] => [Math.tan(Math.atan(bend) * share), Math.tan(Math.atan(bend) * (1 - share))]
/** One curve in the place of two that follow each other. */
export const joinBends = (first: number, second: number): number => Math.max(-MOST, Math.min(MOST, Math.tan(Math.max(-1.5, Math.min(1.5, Math.atan(first) + Math.atan(second))))))
/** The bend that leaves `a` in the direction from `before` to `a`, without a corner. Null when that would turn back. */
export function smoothBend(before: LngLat, a: LngLat, b: LngLat): number | null {
  const { in: flat } = plane(a)
  const [[px, py], [bx, by]] = [flat(before), flat(b)]
  const angle = Math.atan2(-px * by + py * bx, -px * bx - py * by)
  return Math.abs(angle) < Math.PI / 2 ? -Math.tan(angle / 2) : null
}

/** The direction of a line, in radians from east. */
export function directionOf(from: LngLat, to: LngLat): number {
  const [x, y] = plane(from).in(to)
  return Math.atan2(y, x)
}
/** The place nearest to `to` that lies straight ahead of `from`, behind it, or square to either side. */
export function square(from: LngLat, to: LngLat, direction: number): LngLat {
  const { in: flat, out } = plane(from)
  const [x, y] = flat(to)
  const [cos, sin] = [Math.cos(direction), Math.sin(direction)]
  const [ahead, aside] = [x * cos + y * sin, y * cos - x * sin]
  return Math.abs(ahead) >= Math.abs(aside) ? out([cos * ahead, sin * ahead]) : out([-sin * aside, cos * aside])
}
/** Where a line from `from` through `to` is square to the side that starts at `start`, seen from there. Null when it never is. */
export function squareWith(from: LngLat, to: LngLat, start: LngLat, side: number): LngLat | null {
  const { in: flat, out } = plane(from)
  const [[x, y], [sx, sy]] = [flat(to), flat(start)]
  const [cos, sin] = [Math.cos(side), Math.sin(side)]
  const across = x * cos + y * sin
  if (Math.abs(across) < 0.01 * Math.hypot(x, y)) return null
  const share = (sx * cos + sy * sin) / across
  return share > 0 ? out([x * share, y * share]) : null
}

export type Figure = 'rectangle' | 'square' | 'hexagon' | 'circle'
/** The bend of a quarter of a circle. */
export const QUARTER = Math.SQRT2 - 1
/**
 * The corners of a shape pulled from one place to another: from corner to corner for a rectangle and a square, else from the
 * middle outward. `bearing` is what is up, in degrees from north. The corners of a circle are joined by quarters of it.
 */
export function figure(kind: Figure, from: LngLat, to: LngLat, bearing = 0): LngLat[] {
  const { in: flat, out } = plane(from)
  const turn = (-bearing * Math.PI) / 180
  const [cos, sin] = [Math.cos(turn), Math.sin(turn)]
  const [x, y] = flat(to)
  let [across, up] = [x * cos + y * sin, y * cos - x * sin]
  const at = (u: number, v: number): LngLat => out([u * cos - v * sin, u * sin + v * cos])
  if (kind === 'rectangle' || kind === 'square') {
    if (kind === 'square') {
      const side = Math.max(Math.abs(across), Math.abs(up))
      ;[across, up] = [side * (across < 0 ? -1 : 1), side * (up < 0 ? -1 : 1)]
    }
    return [from, at(across, 0), at(across, up), at(0, up)]
  }
  const radius = Math.hypot(x, y)
  const count = kind === 'hexagon' ? 6 : 4
  // Clockwise, so that the quarters of a circle bend to the left.
  return Array.from({ length: count }, (_, i) => at(radius * Math.cos((-i * 2 * Math.PI) / count), radius * Math.sin((-i * 2 * Math.PI) / count)))
}
