// Joining and cutting areas. A fast library does the work. Where its rounding defeats it, it tries again with places to the
// nearest inches and then feet, which hardly ever fails. The last resort has exact numbers and is a hundred times slower.
import * as exact from 'polyclip-ts'
import fast from 'polygon-clipping'
import { ringSqMi } from './areas.ts'
import { boundsOf, FT_PER_MI, MI_PER_DEG, type LngLat } from './paths.ts'

/** Each area is its outer ring, then any holes. */
type Parts = LngLat[][][]
const cut = (how: 'union' | 'intersection' | 'difference', first: Parts, others: readonly Parts[]): Parts => {
  for (const places of [null, 1e6, 1e5]) {
    const [one, ...rest] = places ? [first, ...others].map((parts) => to(places, parts)) : [first, ...others]
    try {
      return fast[how](one!, ...rest)
    } catch { /* Tries the next. */ }
  }
  return exact[how](first, ...others) as Parts
}

/** Joins areas that touch or overlap. Separate ones stay separate. */
export function joinAreas(parts: readonly LngLat[][][]): Parts {
  if (parts.length < 2) return [...parts]
  if (parts.length <= AT_ONCE) return cut('union', [parts[0]!], parts.slice(1).map((one) => [one]))
  // Many that overlap cross each other so often that joining all of them at once fills the memory. So those on each side of the
  // middle are joined first, and only their outlines meet.
  const boxes = parts.map(([outer]) => boundsOf(outer ?? []))
  const middle = (axis: 0 | 1) => boxes.map((box) => (box ? (box[0][axis] + box[1][axis]) / 2 : 0))
  const [across, up] = [middle(0), middle(1)]
  const range = (values: readonly number[]) => values.reduce((most, one) => Math.max(most, one), -Infinity) - values.reduce((least, one) => Math.min(least, one), Infinity)
  const at = range(across) > range(up) ? across : up
  const sorted = parts.map((_, i) => i).sort((a, b) => at[a]! - at[b]!).map((i) => parts[i]!)
  const half = sorted.length >> 1
  const [one, other] = [joinAreas(sorted.slice(0, half)), joinAreas(sorted.slice(half))]
  return cut('union', one, [other])
}
/** More than this many are joined in halves. */
const AT_ONCE = 16
/** What all of some areas share. */
export const sharedBy = (first: Parts, ...others: Parts[]): Parts => ([first, ...others].some((parts) => !parts.length) ? [] : cut('intersection', first, others))
/** An area less another. */
export const without = (parts: Parts, other: Parts): Parts => (!parts.length || !other.length ? parts : cut('difference', parts, [other]))

/** What of an area lies in a box, far quicker than `sharedBy`. What it cuts apart stays joined along the edge of the box, without any width. */
export function inBox(parts: Parts, [[west, south], [east, north]]: readonly [LngLat, LngLat]): Parts {
  const sides: [axis: 0 | 1, at: number, way: 1 | -1][] = [[0, west, 1], [0, east, -1], [1, south, 1], [1, north, -1]]
  const cutRing = (whole: LngLat[]): LngLat[] => sides.reduce((ring, [axis, at, way]) => {
    const isIn = (one: LngLat) => (one[axis] - at) * way >= 0
    if (ring.every(isIn)) return ring
    const kept = ring.slice(1).flatMap((b, i): LngLat[] => {
      const a = ring[i]!
      if (isIn(a) === isIn(b)) return isIn(b) ? [b] : []
      const share = (at - a[axis]) / (b[axis] - a[axis])
      const met: LngLat = axis ? [a[0] + share * (b[0] - a[0]), at] : [at, a[1] + share * (b[1] - a[1])]
      return isIn(b) ? [met, b] : [met]
    })
    return kept.length ? [kept.at(-1)!, ...kept] : []
  }, whole)
  return parts.flatMap((rings) => { const own = rings.map(cutRing); return own[0]!.length > 3 ? [own.filter((ring) => ring.length > 3)] : [] })
}

/** The same area with places to the nearest yard, for keeping. */
export const rounded = (parts: readonly LngLat[][][]): Parts => to(1e5, parts)
/** With places to the nearest few inches, which joins quicker and more surely than with all their digits. */
export const fine = (parts: readonly LngLat[][][]): Parts => to(1e6, parts)
/** Joins what `beyond` has left of several areas. Its places are so fine that edges which should meet cross again and again, which the fast library takes long to give up on. */
export const joinLeft = (parts: readonly LngLat[][][]): Parts => joinAreas(fine(parts))
function to(places: number, parts: readonly LngLat[][][]): Parts {
  const round = (value: number) => Math.round(value * places) / places
  const ringOf = (ring: readonly LngLat[]) => ring.map(([lng, lat]): LngLat => [round(lng), round(lat)]).filter((at, i, all) => !i || String(at) !== String(all[i - 1]))
  return parts.map((rings) => rings.map(ringOf).filter((ring) => ring.length > 3)).filter((rings) => rings.length)
}

/** What an area has beyond another, for drawing beside it. Where their edges nearly meet, what is left between them
    is thinner than the map can draw, and it would draw a stripe across the area instead. So such points are left out. */
export function beyond(parts: Parts, other: Parts): Parts {
  // The places where edges cross are kept finer than the rest, or the edges would cross again.
  const left = to(1e7, without(rounded(parts), rounded(other)))
  return left.map((rings) => rings.map(blunted).filter((ring) => ring.length > 3)).filter((rings) => rings[0] && ringSqMi(rings[0]) > SPECK)
}
/** Of about 30 by 30 feet, in square miles. */
const SPECK = 3e-5
/** Feet. */
const THIN = 30
function blunted(ring: readonly LngLat[]): LngLat[] {
  const left = ring.slice(0, -1)
  for (let i = 0, kept = 0; left.length > 2 && kept < left.length; ) {
    const [before, at, after] = [left.at(i - 1)!, left[i]!, left[(i + 1) % left.length]!]
    if (isThin(before, at, after)) {
      left.splice(i, 1)
      // Without it, the points on both sides may be thin too.
      i = Math.max(0, i - 1) % left.length
      kept = 0
    } else {
      i = (i + 1) % left.length
      kept++
    }
  }
  return left.length > 2 ? [...left, left[0]!] : []
}
/** Whether an area comes to a sharp point here. */
function isThin(before: LngLat, at: LngLat, after: LngLat): boolean {
  const east = Math.cos((at[1] * Math.PI) / 180)
  const [ax, ay, bx, by] = [(before[0] - at[0]) * east, before[1] - at[1], (after[0] - at[0]) * east, after[1] - at[1]]
  const across = Math.abs(ax * by - ay * bx)
  return ax * bx + ay * by > 0 && across < SHARP * Math.hypot(ax, ay) * Math.hypot(bx, by) && (across / Math.max(Math.hypot(ax, ay), Math.hypot(bx, by))) * FEET < THIN
}
const FEET = MI_PER_DEG * FT_PER_MI
/** The sine of 8 degrees. */
const SHARP = 0.139
