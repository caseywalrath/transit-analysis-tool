// Joining and cutting areas. A fast library does the work. Where its rounding defeats it, a slower
// one with exact numbers does.
import * as exact from 'polyclip-ts'
import fast from 'polygon-clipping'
import type { LngLat } from './paths.ts'

/** Each area is its outer ring, then any holes. */
type Parts = LngLat[][][]
const cut = (how: 'union' | 'intersection' | 'difference', first: Parts, others: readonly Parts[]): Parts => {
  try {
    return fast[how](first, ...others)
  } catch {
    return exact[how](first, ...others) as Parts
  }
}

/** Joins areas that touch or overlap. Separate ones stay separate. */
export const joinAreas = (parts: readonly LngLat[][][]): Parts => (parts.length < 2 ? [...parts] : cut('union', [parts[0]!], parts.slice(1).map((one) => [one])))
/** What all of some areas share. */
export const sharedBy = (first: Parts, ...others: Parts[]): Parts => ([first, ...others].some((parts) => !parts.length) ? [] : cut('intersection', first, others))
/** An area less another. */
export const without = (parts: Parts, other: Parts): Parts => (!parts.length || !other.length ? parts : cut('difference', parts, [other]))

/** The same area with places to the nearest yard, for keeping. */
export function rounded(parts: readonly LngLat[][][]): Parts {
  const round = (value: number) => Math.round(value * 1e5) / 1e5
  const ringOf = (ring: readonly LngLat[]) => ring.map(([lng, lat]): LngLat => [round(lng), round(lat)]).filter((at, i, all) => !i || String(at) !== String(all[i - 1]))
  return parts.map((rings) => rings.map(ringOf).filter((ring) => ring.length > 3)).filter((rings) => rings.length)
}
