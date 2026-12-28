// The quickest way through a timetable: the earliest arrival at every stop, one ride at a time (RAPTOR). A walk happens only
// at the start and once after each ride, so a trip is a walk, a ride, a walk, a ride and so on.
// Times are seconds after midnight. Stops that cannot be reached have Infinity.

import { NO_ALIGHTING, NO_BOARDING } from './gtfs/feed.ts'

/** `not` is what riders cannot do at each stop. */
export interface RoutedTrip { id: string; stops: readonly number[]; arr: ArrayLike<number>; dep: ArrayLike<number>; not?: ArrayLike<number> }
export interface RoutedNetwork { stops: readonly unknown[]; trips: readonly RoutedTrip[] }
/** The first walk, to a stop. */
export interface Access { stop: number; sec: number }
/** By stop: where a rider who gets off there can walk to. */
export type Transfers = readonly (readonly { to: number; sec: number }[] | undefined)[]
export interface RideOptions {
  /** Rides at most. */
  maxRounds?: number
  maxSec?: number
  /** The least time between getting off and the next departure. A walk between two stops counts toward it. */
  minTransferSec?: number
  /** Told the earliest arrivals after each number of rides, up to the most. They change with the next one. */
  each?: (rides: number, arrival: Float64Array, rounds: Int8Array) => void
}
export interface Prepared { count: number; trips: readonly RoutedTrip[] }

export const prepare = ({ stops, trips }: RoutedNetwork): Prepared =>
  ({ count: stops.length, trips: [...trips].sort((a, b) => a.dep[0]! - b.dep[0]! || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) })

/** The earliest arrival at each stop when leaving at `depart`, and after how many rides. -1 where nobody gets to. */
export function route({ count, trips }: Prepared, access: readonly Access[], transfers: Transfers, depart: number, { maxRounds = 3, maxSec = 7200, minTransferSec = 0, each }: RideOptions = {}): { arrival: Float64Array; rounds: Int8Array } {
  const limit = depart + maxSec
  const arrival = new Float64Array(count).fill(Infinity)
  const rounds = new Int8Array(count).fill(-1)
  // From when on someone can board there. After a ride that is later than the arrival, by what is left of the least time.
  const ready = new Float64Array(count).fill(Infinity)
  let label = new Float64Array(count).fill(Infinity)
  let isImproved = false
  const offer = (stop: number, time: number, round: number, board = time) => {
    if (!(time <= limit)) return
    if (time < arrival[stop]!) {
      arrival[stop] = time
      rounds[stop] = round
    }
    if (board >= ready[stop]!) return
    ready[stop] = board
    label[stop] = board
    isImproved = true
  }
  for (const { stop, sec } of access) offer(stop, depart + sec, 0)

  // Each round boards only from what the one before it improved.
  for (let round = 1; round <= maxRounds; round++) {
    if (!isImproved) {
      if (!each) break
      each(round, arrival, rounds)
      continue
    }
    const before = label
    label = new Float64Array(count).fill(Infinity)
    isImproved = false
    const ridden = new Float64Array(count).fill(Infinity)
    const reached: number[] = []
    for (const { stops, arr, dep, not } of trips) {
      if (dep[0]! > limit) break
      let on = 0
      while (on < stops.length && (before[stops[on]!]! > dep[on]! || (not && not[on]! & NO_BOARDING))) on++
      for (let i = on + 1; i < stops.length; i++) {
        const [stop, time] = [stops[i]!, arr[i]!]
        if (!(time <= limit) || (not && not[i]! & NO_ALIGHTING)) continue
        if (time < ridden[stop]!) {
          if (ridden[stop] === Infinity) reached.push(stop)
          ridden[stop] = time
        }
        offer(stop, time, round, time + minTransferSec)
      }
    }
    // From every ride, even one that was no quicker: whoever walked there already cannot walk on, but whoever rode can.
    for (const stop of reached) for (const { to, sec } of transfers[stop] ?? []) offer(to, ridden[stop]! + sec, round, ridden[stop]! + Math.max(sec, minTransferSec))
    each?.(round, arrival, rounds)
  }
  return { arrival, rounds }
}

export interface Typical { departures: number; best: Float64Array; typical: Float64Array; worst: Float64Array }
/**
 * How long it takes to each stop, in seconds, leaving every `step` seconds from `from` until before `to`: at best, in the middle
 * (the shorter of two), and one time in ten.
 */
export async function profile(prepared: Prepared, access: readonly Access[], transfers: Transfers, from: number, to: number, step = 120, options: RideOptions = {}, pause: () => Promise<void> | void = () => {}): Promise<Typical> {
  if (!(step > 0)) throw new Error('The step must be positive')
  const departures = Math.max(1, Math.ceil((to - from) / step))
  const times = Array.from({ length: prepared.count }, () => new Float64Array(departures))
  for (let i = 0; i < departures; i++) {
    await pause()
    const depart = from + i * step
    const { arrival } = route(prepared, access, transfers, depart, options)
    for (let stop = 0; stop < prepared.count; stop++) times[stop]![i] = arrival[stop]! - depart
  }
  for (const all of times) all.sort()
  const pick = (at: number) => Float64Array.from(times, (all) => all[at]!)
  return { departures, best: pick(0), typical: pick((departures - 1) >> 1), worst: pick(Math.ceil(0.9 * departures) - 1) }
}

/** Leaving every `step` seconds from `from` until before `to`, each time with only the trips that can still be caught within `maxSec`. */
export interface Leaving { depart: number; prepared: Prepared }
export const leavings = ({ count, trips }: Prepared, from: number, to: number, step: number, maxSec: number): Leaving[] => {
  if (!(step > 0)) throw new Error('The step must be positive')
  return Array.from({ length: Math.max(1, Math.ceil((to - from) / step)) }, (_, i) => {
    const depart = from + i * step
    return { depart, prepared: { count, trips: trips.filter(({ arr, dep }) => arr[arr.length - 1]! >= depart && dep[0]! <= depart + maxSec) } }
  })
}
/**
 * The middle one of the times to each stop with up to one ride, two rides and so on, in seconds and as `profile` has it. A stop that is
 * reached sooner on foot has Infinity, since nobody rides there.
 */
export async function profileByRides(times: readonly Leaving[], access: readonly Access[], transfers: Transfers, options: RideOptions, pause: () => Promise<void> | void = () => {}): Promise<Float64Array[]> {
  const [departures, count] = [times.length, times[0]!.prepared.count]
  const all = Array.from({ length: options.maxRounds ?? 3 }, () => new Float64Array(count * departures).fill(Infinity))
  for (const [i, { depart, prepared }] of times.entries()) {
    await pause()
    route(prepared, access, transfers, depart, { ...options, each: (rides, arrival, rounds) => {
      const own = all[rides - 1]!
      for (let stop = 0; stop < count; stop++) if (rounds[stop]! > 0) own[stop * departures + i] = arrival[stop]! - depart
    } })
  }
  const middle = (departures - 1) >> 1
  return all.map((own) => {
    const found = new Float64Array(count).fill(Infinity)
    for (let stop = 0; stop < count; stop++) {
      // Most stops are never reached in time, and need no sorting.
      let some = 0
      for (let i = stop * departures; i < (stop + 1) * departures; i++) if (own[i]! < Infinity) some++
      if (some > middle) found[stop] = own.subarray(stop * departures, (stop + 1) * departures).sort()[middle]!
    }
    return found
  })
}
