// The quickest way between two places by transit, taken apart into walking, waiting and riding. It goes by the same rules as
// raptor.ts, which is quicker because it does not remember how each stop was reached.
import { NO_ALIGHTING, NO_BOARDING } from './gtfs/feed.ts'
import { limitFirstWaits, lookAhead, type Access, type Prepared, type RideOptions, type RoutedTrip, type Transfers } from './raptor.ts'

/** All in seconds. `rides` is how many vehicles. */
export interface Legs { total: number; walk: number; wait: number; ride: number; rides: number }
interface Step { time: number; /** From when on someone can board there. */ ready: number; /** What it took until here. */ walk: number; wait: number; ride: number; /** The ride that got here, unless it was a walk from the start. */ by?: Boarded }
/** `on` and `off` are positions in the stops of the trip. */
interface Boarded { trip: RoutedTrip; on: number; off: number; from: Step }
/** One vehicle, in seconds, with the walk and the wait before it. */
export interface Leg { trip: RoutedTrip; on: number; off: number; walk: number; wait: number; ride: number }

export interface Trip extends Legs { steps: Leg[]; last: number }
/** Leaving at `depart`. `egress` is the walk from stops to where the trip ends. Null when nobody gets there in time. */
export function legsOf(...asked: Parameters<typeof quickest>): Legs | null {
  const found = quickest(...asked)
  return found && found.legs
}
/** The same trip, with each vehicle, and with the shortest walk to the first one. `last` is the walk after the last one. */
export function tripOf(...asked: Parameters<typeof quickest>): Trip | null {
  const found = quickest(...asked)
  if (!found) return null
  const steps: Leg[] = []
  let left = found.legs.walk
  for (let by = found.at.by; by; by = by.from.by) {
    const { trip, on, off, from } = by
    // What was walked since getting off is what the vehicle before it did not have yet.
    steps.unshift({ trip, on, off, walk: from.walk - (from.by?.from.walk ?? 0), wait: trip.dep[on]! - from.time, ride: trip.arr[off]! - trip.dep[on]! })
    left -= steps[0]!.walk
  }
  // The first vehicle often passes stops with a shorter walk later on. Nobody would walk to an earlier one for the same ride.
  const [first, [, access, , , depart]] = [steps[0]!, asked]
  const nearby = new Map(access.map(({ stop, sec }) => [stop, sec]))
  for (let on = first.on + 1; on < first.off; on++) {
    const sec = nearby.get(first.trip.stops[on]!)
    if (sec === undefined || sec >= first.walk || (first.trip.not?.[on] ?? 0) & NO_BOARDING || depart + sec > first.trip.dep[on]!) continue
    Object.assign(first, { on, walk: sec, wait: first.trip.dep[on]! - depart - sec, ride: first.trip.arr[first.off]! - first.trip.dep[on]! })
  }
  const sum = (of: 'walk' | 'wait' | 'ride') => steps.reduce((all, step) => all + step[of], 0)
  return { total: found.legs.total, walk: sum('walk') + left, wait: sum('wait'), ride: sum('ride'), rides: steps.length, steps, last: left }
}
/**
 * The trip of each departure, every `step` seconds from `from` until before `to`, as `profile` counts them: with a limit for the first
 * wait, what is over it is left out, and `leaves` is that much later.
 */
export async function tripsOver(prepared: Prepared, access: readonly Access[], egress: readonly Access[], transfers: Transfers, from: number, to: number, step: number, options: RideOptions, pause: () => Promise<void> | void = () => {}): Promise<({ leaves: number; trip: Trip } | null)[]> {
  const departures = Math.max(1, Math.ceil((to - from) / step))
  const most = options.maxFirstWaitSec
  const found: (Trip | null)[] = []
  for (let i = 0; i < departures + Math.ceil(lookAhead(options) / step); i++) {
    await pause()
    found.push(tripOf(prepared, access, egress, transfers, from + i * step, options))
  }
  if (most === undefined) return found.map((trip, i) => trip && { leaves: from + i * step, trip })
  const times = Float64Array.from(found, (trip, i) => (trip ? from + i * step + trip.total : Infinity))
  const of = new Int32Array(found.length)
  limitFirstWaits(times, found.map((trip) => trip?.steps[0]!.wait ?? 0), from, step, most, options.maxSec, of)
  return Array.from(times.subarray(0, departures), (total) => total).map((total, i) => {
    if (total === Infinity) return null
    const own = found[of[i]!]!
    const [first, ...others] = own.steps as [Leg, ...Leg[]]
    const wait = Math.max(0, total - (own.total - first.wait))
    return { leaves: from + of[i]! * step + first.wait - wait, trip: { ...own, total, wait: own.wait - first.wait + wait, steps: [{ ...first, wait }, ...others] } }
  })
}
function quickest({ count, trips }: Prepared, access: readonly Access[], egress: readonly Access[], transfers: Transfers, depart: number, { maxRounds = 3, maxSec = 7200, minTransferSec = 0 }: RideOptions = {}): { legs: Legs; at: Step } | null {
  const limit = depart + maxSec
  const [best, ready] = [new Float64Array(count).fill(Infinity), new Float64Array(count).fill(Infinity)]
  let found: { legs: Legs; at: Step } | null = null
  const ends = new Map(egress.map(({ stop, sec }) => [stop, sec]))
  let now = new Map<number, Step>()
  const offer = (into: Map<number, Step>, stop: number, step: Step, rides: number) => {
    if (!(step.time <= limit)) return
    if (step.ready < ready[stop]!) {
      ready[stop] = step.ready
      into.set(stop, step)
    }
    if (step.time >= best[stop]!) return
    best[stop] = step.time
    const sec = ends.get(stop)
    const total = sec === undefined ? Infinity : step.time + sec - depart
    if (rides && total <= maxSec && total < (found?.legs.total ?? Infinity)) found = { legs: { total, walk: step.walk + sec!, wait: step.wait, ride: step.ride, rides }, at: step }
  }
  for (const { stop, sec } of access) offer(now, stop, { time: depart + sec, ready: depart + sec, walk: sec, wait: 0, ride: 0 }, 0)
  for (let round = 1; round <= maxRounds && now.size; round++) {
    const before = now
    now = new Map()
    const ridden = new Map<number, Step>()
    for (const trip of trips) {
      const { stops, arr, dep, not } = trip
      if (dep[0]! > limit) break
      let on = 0
      while (on < stops.length && (!((before.get(stops[on]!)?.ready ?? Infinity) <= dep[on]!) || (not && not[on]! & NO_BOARDING))) on++
      const from = before.get(stops[on] ?? -1)
      if (!from) continue
      for (let i = on + 1; i < stops.length; i++) {
        const [stop, time] = [stops[i]!, arr[i]!]
        if (!(time <= limit) || (not && not[i]! & NO_ALIGHTING)) continue
        const step = { time, ready: time + minTransferSec, walk: from.walk, wait: from.wait + dep[on]! - from.time, ride: from.ride + time - dep[on]!, by: { trip, on, off: i, from } }
        if (time < (ridden.get(stop)?.time ?? Infinity)) ridden.set(stop, step)
        offer(now, stop, step, round)
      }
    }
    for (const [stop, step] of ridden) for (const { to, sec } of transfers[stop] ?? []) offer(now, to, { ...step, time: step.time + sec, ready: step.time + Math.max(sec, minTransferSec), walk: step.walk + sec }, round)
  }
  return found
}

/** The same timetable run backward, to find how long it takes to one place from everywhere. Times count down from `end`. */
export const reversed = ({ stops, trips }: { stops: readonly unknown[]; trips: readonly RoutedTrip[] }, end: number) => ({
  stops,
  trips: trips.map((trip): RoutedTrip => {
    const { stops: own, arr, dep, not } = trip
    const back = (times: ArrayLike<number>) => Array.from(times, (time) => end - time).reverse()
    // Where riders cannot get off, they cannot get on the other way around.
    const other = not && Array.from(not, (one) => (one & NO_BOARDING ? NO_ALIGHTING : 0) | (one & NO_ALIGHTING ? NO_BOARDING : 0)).reverse()
    return { ...trip, stops: own.toReversed(), arr: back(dep), dep: back(arr), ...(other && { not: other }) }
  }),
})
