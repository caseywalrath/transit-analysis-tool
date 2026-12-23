// How far people get by transit in some minutes: a walk to a stop, rides, and a walk from the last one.
import type { Circle } from './circles.ts'
import { distMi, type LngLat } from './paths.ts'
import { profile, type Prepared, type Transfers } from './raptor.ts'

/** The longest walks, in miles as people walk. */
const TO_STOP = 0.5
const FROM_STOP = 0.25
const BETWEEN = 0.25
/** Streets are longer than the straight line by about this much. */
const DETOUR = 1.3
/** Between two times to leave, in seconds. */
const STEP = 120
/** Smaller areas around a stop say nothing. */
const LEAST = 0.01

export interface Place { at: LngLat | null }
/** Where a rider who gets off can walk to for another ride. */
export function walksBetween(stops: readonly Place[], mph: number): Transfers {
  const reach = BETWEEN / DETOUR
  /** In degrees, wide enough for `reach` at any latitude with transit. */
  const cell = 0.01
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
  /** People leave at any time in this period. Seconds after midnight. */
  from: number
  to: number
}
/** What is within a walk of the stops that rides reach, for each number of minutes. The travel time is the middle one over the period. */
export async function reachedByTransit(at: LngLat, minutes: readonly number[], { prepared, stops, transfers, mph, from, to }: Rides, pause?: () => Promise<void> | void): Promise<Circle[][]> {
  const onFoot = new Map<number, number>()
  stops.forEach((stop, i) => {
    const miles = stop.at ? distMi(at, stop.at) * DETOUR : Infinity
    if (miles <= TO_STOP) onFoot.set(i, (miles * 3600) / mph)
  })
  if (!onFoot.size) return minutes.map(() => [])
  const { typical } = await profile(prepared, [...onFoot].map(([stop, sec]) => ({ stop, sec })), transfers, from, to, STEP, { maxSec: Math.max(...minutes) * 60 }, pause)
  return minutes.map((most) => stops.flatMap((stop, i): Circle[] => {
    const taken = typical[i]!
    // Whoever walked there has walked as far as the streets around the start say.
    if (!stop.at || !(taken < (onFoot.get(i) ?? Infinity))) return []
    const miles = Math.min(FROM_STOP, ((most * 60 - taken) / 3600) * mph) / DETOUR
    return miles > LEAST ? [{ at: stop.at, miles }] : []
  }))
}
