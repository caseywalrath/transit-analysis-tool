// Arrows between places: each starts and ends partly inside the borders, wherever those are in its direction, so that the arrows of a
// place that is large or has an odd shape do not all meet in its middle.
import { arc } from './arcs.ts'
import { distMi, MI_PER_DEG, type LngLat } from './paths.ts'

/** A place knows how far its edge is, in miles, in this many directions from its middle: clockwise from north. */
export const DIRECTIONS = 24
const STEP = 360 / DIRECTIONS
/** How far the ends lie from the middle of a place, as a share of the way to its edge. */
const INSIDE = 0.6
/** The way there and the way back leave to the right of each other, as people drive. In degrees. */
const ASIDE = 9
const BEND = -0.16
/** The ends give way when less than this share of the way would be left between them. */
const LEAST = 0.45

const across = (at: LngLat) => MI_PER_DEG * Math.cos((at[1] * Math.PI) / 180)
const flat = (at: LngLat) => { const wide = across(at); return ([lng, lat]: LngLat): [x: number, y: number] => [(lng - at[0]) * wide, (lat - at[1]) * MI_PER_DEG] }
/** Clockwise from north, from 0 to 360. */
const turnOf = (x: number, y: number) => ((Math.atan2(x, y) * 180) / Math.PI + 360) % 360
const tenth = (miles: number) => Number(miles.toFixed(1))

/** Where the farthest side of a shape is in each direction. 0 where there is none. */
export function edgeOfParts(at: LngLat, parts: readonly LngLat[][][]): number[] {
  const to = flat(at)
  const sides = parts.flatMap(([outer]) => { const ring = (outer ?? []).map(to); return ring.slice(1).map((end, i) => [ring[i]!, end] as const) })
  return Array.from({ length: DIRECTIONS }, (_, i) => {
    const angle = (i * STEP * Math.PI) / 180
    const [dx, dy] = [Math.sin(angle), Math.cos(angle)]
    let far = 0
    for (const [[ax, ay], [bx, by]] of sides) {
      const [sx, sy] = [bx - ax, by - ay]
      const turn = dx * sy - dy * sx
      if (Math.abs(turn) < 1e-12) continue
      const along = (ax * sy - ay * sx) / turn
      const share = (ax * dy - ay * dx) / turn
      if (along > far && share >= 0 && share <= 1) far = along
    }
    return tenth(far)
  })
}
/** The same for a place that is only known by the spots in it. */
export function edgeOfSpots(at: LngLat, spots: Iterable<LngLat>): number[] {
  const to = flat(at)
  const far = Array<number>(DIRECTIONS).fill(0)
  for (const spot of spots) {
    const [x, y] = to(spot)
    const i = Math.round(turnOf(x, y) / STEP) % DIRECTIONS
    far[i] = Math.max(far[i]!, Math.hypot(x, y))
  }
  // A direction without any spot has its neighbors on both sides.
  return far.map((miles, i) => tenth(miles || (far[(i + 1) % DIRECTIONS]! + far[(i + DIRECTIONS - 1) % DIRECTIONS]!) / 2))
}

export interface Ended { at: LngLat; edge?: readonly number[] | undefined }
/** From one place to another, from inside the edge of the first to inside that of the second. */
export function arrowBetween(from: Ended, to: Ended): LngLat[] {
  const [x, y] = flat(from.at)(to.at)
  const away = turnOf(x, y)
  const spotOf = ({ at, edge }: Ended, turn: number, part: number): LngLat => {
    const own = (turn + 360) % 360
    const miles = part * INSIDE * (edge?.[Math.round(own / STEP) % DIRECTIONS] ?? 0)
    const angle = (own * Math.PI) / 180
    return [at[0] + (miles * Math.sin(angle)) / across(at), at[1] + (miles * Math.cos(angle)) / MI_PER_DEG]
  }
  const whole = Math.hypot(x, y)
  let ends: [LngLat, LngLat] = [from.at, to.at]
  for (const part of [1, 0.8, 0.6, 0.4, 0.2]) {
    const tried: [LngLat, LngLat] = [spotOf(from, away + ASIDE, part), spotOf(to, away + 180 - ASIDE, part)]
    const [ahead, aside] = flat(tried[0])(tried[1])
    // Long enough, and still in the same direction.
    if (distMi(...tried) >= LEAST * whole && ahead * x + aside * y > 0) { ends = tried; break }
  }
  return arc(...ends, BEND)
}
