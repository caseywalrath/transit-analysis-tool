// The quickest way between two places by transit, taken apart into walking, waiting and riding. It goes by the same rules as
// raptor.ts, which is quicker because it does not remember how each stop was reached.
import type { Access, Prepared, RideOptions, Transfers } from './raptor.ts'

/** All in seconds. `rides` is how many vehicles. */
export interface Legs { total: number; walk: number; wait: number; ride: number; rides: number }
interface Step { time: number; /** From when on someone can board there. */ ready: number; /** What it took until here. */ walk: number; wait: number; ride: number }

/** Leaving at `depart`. `egress` is the walk from stops to where the trip ends. Null when nobody gets there in time. */
export function legsOf({ count, trips }: Prepared, access: readonly Access[], egress: readonly Access[], transfers: Transfers, depart: number, { maxRounds = 3, maxSec = 7200, minTransferSec = 0 }: RideOptions = {}): Legs | null {
  const limit = depart + maxSec
  const [best, ready] = [new Float64Array(count).fill(Infinity), new Float64Array(count).fill(Infinity)]
  let found: Legs | null = null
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
    if (rides && total <= maxSec && total < (found?.total ?? Infinity)) found = { total, walk: step.walk + sec!, wait: step.wait, ride: step.ride, rides }
  }
  for (const { stop, sec } of access) offer(now, stop, { time: depart + sec, ready: depart + sec, walk: sec, wait: 0, ride: 0 }, 0)
  for (let round = 1; round <= maxRounds && now.size; round++) {
    const before = now
    now = new Map()
    const ridden = new Map<number, Step>()
    for (const { stops, arr, dep } of trips) {
      if (dep[0]! > limit) break
      let on = 0
      while (on < stops.length && !((before.get(stops[on]!)?.ready ?? Infinity) <= dep[on]!)) on++
      const from = before.get(stops[on] ?? -1)
      if (!from) continue
      for (let i = on + 1; i < stops.length; i++) {
        const [stop, time] = [stops[i]!, arr[i]!]
        if (!(time <= limit)) continue
        const step = { time, ready: time + minTransferSec, walk: from.walk, wait: from.wait + dep[on]! - from.time, ride: from.ride + time - dep[on]! }
        if (time < (ridden.get(stop)?.time ?? Infinity)) ridden.set(stop, step)
        offer(now, stop, step, round)
      }
    }
    for (const [stop, step] of ridden) for (const { to, sec } of transfers[stop] ?? []) offer(now, to, { ...step, time: step.time + sec, ready: step.time + Math.max(sec, minTransferSec), walk: step.walk + sec }, round)
  }
  return found
}

/** The same timetable run backward, to find how long it takes to one place from everywhere. Times count down from `end`. */
export const reversed = ({ stops, trips }: { stops: readonly unknown[]; trips: readonly { id: string; stops: readonly number[]; arr: ArrayLike<number>; dep: ArrayLike<number> }[] }, end: number) => ({
  stops,
  trips: trips.map(({ id, stops: own, arr, dep }) => {
    const back = (times: ArrayLike<number>) => Array.from(times, (time) => end - time).reverse()
    return { id, stops: own.toReversed(), arr: back(dep), dep: back(arr) }
  }),
})
