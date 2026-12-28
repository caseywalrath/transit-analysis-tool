// How far people get by transit in some minutes: a walk to a stop, rides, and a walk from the last one.
import type { Circle } from './circles.ts'
import { DETOUR, distMi, type LngLat } from './paths.ts'
import { profile, TIMED_SEC, type Prepared, type RideOptions, type Transfers } from './raptor.ts'

/** The longest walks, in miles as people walk, and the most changes from one ride to the next. `transferMin` is the least time of one, in minutes, and `firstWaitMin` the most of the first wait that counts, up to `NO_LIMIT`. */
export interface Riding { toStop: number; fromStop: number; between: number; transfers: number; transferMin: number; firstWaitMin: number }
/** Longer waits count in full anyway. */
export const NO_LIMIT = TIMED_SEC / 60
/** As in the current app, which had the least time of a transfer only in its waits at stops, and no limit for the first wait. docs/analyses.md says why 10 minutes. */
export const USUAL_RIDING: Riding = { toStop: 0.5, fromStop: 0.25, between: 0.25, transfers: 2, transferMin: 2, firstWaitMin: 10 }
/** As the router takes them. */
export const ridesOf = ({ transfers, transferMin, firstWaitMin }: Riding): Pick<RideOptions, 'maxRounds' | 'minTransferSec' | 'maxFirstWaitSec'> =>
  ({ maxRounds: transfers + 1, minTransferSec: transferMin * 60, ...(firstWaitMin < NO_LIMIT && { maxFirstWaitSec: firstWaitMin * 60 }) })
/** Between two times to leave, in seconds. */
const STEP = 120
/** Smaller areas around a stop say nothing. */
const LEAST = 0.01

export interface Place { at: LngLat | null }
/** Degrees that are at least this many miles at any latitude with transit. */
export const cellFor = (miles: number): number => Math.max(0.01, miles / 30)
/** Where a rider who gets off can walk to for another ride. */
export function walksBetween(stops: readonly Place[], mph: number, most: number): Transfers {
  const reach = most / DETOUR
  const cell = cellFor(reach)
  const cells = new Map<string, number[]>()
  const cellOf = ([lng, lat]: LngLat): [number, number] => [Math.floor(lng / cell), Math.floor(lat / cell)]
  stops.forEach(({ at }, i) => {
    if (!at) return
    const key = cellOf(at).join()
    const own = cells.get(key)
    if (own) own.push(i)
    else cells.set(key, [i])
  })
  return stops.map(({ at }, i) => {
    if (!at) return undefined
    const [x, y] = cellOf(at)
    const found: { to: number; sec: number }[] = []
    for (const dx of [-1, 0, 1]) for (const dy of [-1, 0, 1]) for (const to of cells.get(`${x + dx},${y + dy}`) ?? []) {
      const miles = to === i ? Infinity : distMi(at, stops[to]!.at!)
      if (miles <= reach) found.push({ to, sec: (miles * DETOUR * 3600) / mph })
    }
    return found
  })
}

export interface Rides {
  prepared: Prepared
  stops: readonly Place[]
  transfers: Transfers
  mph: number
  riding: Riding
  /** People leave at any time in this period. Seconds after midnight. */
  from: number
  to: number
}
/** What is within a walk of the stops that rides reach, for each number of minutes. The travel time is the middle one over the period. */
export async function reachedByTransit(at: LngLat, minutes: readonly number[], { prepared, stops, transfers, mph, riding, from, to }: Rides, pause?: () => Promise<void> | void): Promise<Circle[][]> {
  const onFoot = new Map<number, number>()
  stops.forEach((stop, i) => {
    const miles = stop.at ? distMi(at, stop.at) * DETOUR : Infinity
    if (miles <= riding.toStop) onFoot.set(i, (miles * 3600) / mph)
  })
  if (!onFoot.size) return minutes.map(() => [])
  const { typical } = await profile(prepared, [...onFoot].map(([stop, sec]) => ({ stop, sec })), transfers, from, to, STEP, { maxSec: Math.max(...minutes) * 60, ...ridesOf(riding) }, pause)
  return minutes.map((most) => stops.flatMap((stop, i): Circle[] => {
    const taken = typical[i]!
    // Whoever walked there has walked as far as the streets around the start say.
    if (!stop.at || !(taken < (onFoot.get(i) ?? Infinity))) return []
    const miles = Math.min(riding.fromStop, ((most * 60 - taken) / 3600) * mph) / DETOUR
    return miles > LEAST ? [{ at: stop.at, miles }] : []
  }))
}
