// Trips made from a drawn transit route's schedule: one for each departure of each period, with stops timed by how far along
// the path they are. From there on they are treated like a feed's.
import type { Band, DayType } from '../schedule.ts'
import { tripsIn } from '../schedule.ts'

/** One way. */
export interface DrawnPattern {
  id: string
  directionId: string
  bands: Record<DayType, readonly Band[]>
  runMinutes: number
  miles: number
  /** Miles from where trips start. */
  stops: readonly { id: string; mi: number }[]
}
export interface DrawnTrip { id: string; directionId: string; stops: string[]; arr: number[]; dep: number[] }

/** When trips leave, in minutes after midnight. */
export const startsOf = (bands: readonly Band[]): number[] =>
  bands.flatMap((band) => Array.from({ length: tripsIn(band) }, (_, i) => band.from + i * band.everyMin)).sort((a, b) => a - b)

/** Seconds after midnight at each distance along a path. A path without a length has its stops spread evenly. */
export const timesAlong = (start: number, runMinutes: number, distances: readonly number[], miles: number): number[] =>
  distances.map((mi, i) => {
    const share = miles > 0 ? Math.min(1, Math.max(0, mi / miles)) : distances.length > 1 ? i / (distances.length - 1) : 0
    return Math.round((start + runMinutes * share) * 60)
  })

/** None for a pattern without a run time or with fewer than two stops. */
export function patternTrips(key: string, { id, directionId, bands, runMinutes, miles, stops }: DrawnPattern, day: DayType): DrawnTrip[] {
  if (!(runMinutes > 0) || stops.length < 2) return []
  const ordered = [...stops].sort((a, b) => a.mi - b.mi)
  return startsOf(bands[day]).map((start) => {
    const times = timesAlong(start, runMinutes, ordered.map(({ mi }) => mi), miles)
    return { id: `${key}|${id}|${directionId}|${start}`, directionId, stops: ordered.map((stop) => stop.id), arr: times, dep: times }
  })
}
export const inOrder = <T extends { id: string; dep: ArrayLike<number> }>(trips: T[]): T[] =>
  trips.sort((a, b) => a.dep[0]! - b.dep[0]! || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
export const drawnTrips = (key: string, patterns: readonly DrawnPattern[], day: DayType): DrawnTrip[] =>
  inOrder(patterns.flatMap((pattern) => patternTrips(key, pattern, day)))
