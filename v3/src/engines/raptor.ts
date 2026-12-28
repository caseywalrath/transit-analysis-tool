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
  /** The most that the wait for the first ride counts, since riders who know the timetable leave home later. Without it, all of the wait counts. `route` leaves it to `profile`. */
  maxFirstWaitSec?: number
  /** Told the earliest arrivals after each number of rides, up to the most. They change with the next one. */
  each?: (rides: number, arrival: Float64Array, rounds: Int8Array, spare: Float64Array) => void
}
/** Riders time their walk to a departure within an hour. Service that is further away is not what the period has, and all of its wait counts. */
export const TIMED_SEC = 3600
/** How far past a period its riders look for their first ride. */
export const lookAhead = ({ maxFirstWaitSec }: RideOptions): number => (maxFirstWaitSec === undefined ? 0 : TIMED_SEC)
export interface Prepared { count: number; trips: readonly RoutedTrip[] }

export const prepare = ({ stops, trips }: RoutedNetwork): Prepared =>
  ({ count: stops.length, trips: [...trips].sort((a, b) => a.dep[0]! - b.dep[0]! || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0)) })

/** The earliest arrival at each stop when leaving at `depart`, and after how many rides. -1 where nobody gets to. `spare` is how much later they could have left for the same first ride. */
export function route({ count, trips }: Prepared, access: readonly Access[], transfers: Transfers, depart: number, { maxRounds = 3, maxSec = 7200, minTransferSec = 0, each }: RideOptions = {}): { arrival: Float64Array; rounds: Int8Array; spare: Float64Array } {
  const limit = depart + maxSec
  const arrival = new Float64Array(count).fill(Infinity)
  const rounds = new Int8Array(count).fill(-1)
  // From when on someone can board there. After a ride that is later than the arrival, by what is left of the least time.
  const ready = new Float64Array(count).fill(Infinity)
  let label = new Float64Array(count).fill(Infinity)
  const spare = new Float64Array(count)
  let held = new Float64Array(count)
  let isImproved = false
  const offer = (stop: number, time: number, round: number, board: number, later: number) => {
    if (!(time <= limit)) return
    if (time < arrival[stop]!) {
      arrival[stop] = time
      rounds[stop] = round
      spare[stop] = later
    }
    if (board >= ready[stop]!) return
    ready[stop] = board
    label[stop] = board
    held[stop] = later
    isImproved = true
  }
  for (const { stop, sec } of access) offer(stop, depart + sec, 0, depart + sec, 0)

  // Each round boards only from what the one before it improved.
  for (let round = 1; round <= maxRounds; round++) {
    if (!isImproved) {
      if (!each) break
      each(round, arrival, rounds, spare)
      continue
    }
    const [before, heldBefore] = [label, held]
    label = new Float64Array(count).fill(Infinity)
    held = new Float64Array(count)
    isImproved = false
    const ridden = new Float64Array(count).fill(Infinity)
    const riddenSpare = new Float64Array(count)
    const reached: number[] = []
    for (const { stops, arr, dep, not } of trips) {
      if (dep[0]! > limit) break
      let on = 0
      while (on < stops.length && (before[stops[on]!]! > dep[on]! || (not && not[on]! & NO_BOARDING))) on++
      if (on >= stops.length - 1) continue
      // The first vehicle often passes a stop with a shorter walk later on, as in tripOf.
      let walk = before[stops[on]!]! - depart
      let later = round === 1 ? dep[on]! - depart - walk : heldBefore[stops[on]!]!
      for (let i = on + 1; i < stops.length; i++) {
        const [stop, time] = [stops[i]!, arr[i]!]
        if (time <= limit && !(not && not[i]! & NO_ALIGHTING)) {
          if (time < ridden[stop]!) {
            if (ridden[stop] === Infinity) reached.push(stop)
            ridden[stop] = time
            riddenSpare[stop] = later
          }
          offer(stop, time, round, time + minTransferSec, later)
        }
        if (round > 1 || !(before[stop]! - depart < walk) || before[stop]! > dep[i]! || (not && not[i]! & NO_BOARDING)) continue
        walk = before[stop]! - depart
        later = dep[i]! - depart - walk
      }
    }
    // From every ride, even one that was no quicker: whoever walked there already cannot walk on, but whoever rode can.
    for (const stop of reached) for (const { to, sec } of transfers[stop] ?? []) offer(to, ridden[stop]! + sec, round, ridden[stop]! + Math.max(sec, minTransferSec), riddenSpare[stop]!)
    each?.(round, arrival, rounds, spare)
  }
  return { arrival, rounds, spare }
}

/** In a list of arrivals: whoever is there sooner on foot, so that no ride counts. */
export const ON_FOOT = -1
/**
 * Turns the arrivals of someone who leaves every `step` seconds from `from` into how long each trip takes, where the first wait counts for
 * `most` seconds at most. The first wait is the time until the last moment to leave for the same arrival, which a later departure
 * of the list tells. `spare` is as `route` has it. `of` is told which departure each trip is.
 */
export function limitFirstWaits(arrival: Float64Array, spare: ArrayLike<number>, from: number, step: number, most: number, maxSec = 7200, of?: Int32Array): void {
  let [there, last] = [Infinity, -1]
  for (let i = arrival.length - 1; i >= 0; i--) {
    const own = arrival[i]!
    if (own === ON_FOOT) { there = Infinity; arrival[i] = Infinity; continue }
    // Without one in time, the next departure may still have one that is, once less of the wait counts.
    if (own < Infinity && !(Math.abs(own - there) < 0.001)) [there, last] = [own, i]
    if (there === Infinity) continue
    const wait = (last - i) * step + spare[last]!
    const time = there - from - i * step - (wait <= TIMED_SEC ? Math.max(0, wait - most) : 0)
    arrival[i] = time <= maxSec ? time : Infinity
    if (of) of[i] = last
  }
}

export interface Typical { departures: number; best: Float64Array; typical: Float64Array; worst: Float64Array }
/**
 * How long it takes to each stop, in seconds, leaving every `step` seconds from `from` until before `to`: at best, in the middle
 * (the shorter of two), and one time in ten. The options can limit the first wait.
 */
export async function profile(prepared: Prepared, access: readonly Access[], transfers: Transfers, from: number, to: number, step = 120, options: RideOptions = {}, pause: () => Promise<void> | void = () => {}): Promise<Typical> {
  if (!(step > 0)) throw new Error('The step must be positive')
  const departures = Math.max(1, Math.ceil((to - from) / step))
  const { maxFirstWaitSec: most, maxSec } = options
  const asked = departures + Math.ceil(lookAhead(options) / step)
  const list = () => Array.from({ length: prepared.count }, () => new Float64Array(asked))
  const [found, spares] = [list(), most === undefined ? null : list()]
  for (let i = 0; i < asked; i++) {
    await pause()
    const depart = from + i * step
    const { arrival, spare } = route(prepared, access, transfers, depart, options)
    for (let stop = 0; stop < prepared.count; stop++) {
      found[stop]![i] = spares ? arrival[stop]! : arrival[stop]! - depart
      if (spares) spares[stop]![i] = spare[stop]!
    }
  }
  if (spares) found.forEach((own, stop) => limitFirstWaits(own, spares[stop]!, from, step, most!, maxSec))
  const times = found.map((own) => own.subarray(0, departures))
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
 * reached sooner on foot has Infinity, since nobody rides there. With a limit for the first wait, `times` goes on for `lookAhead` after
 * the `departures` that count.
 */
export async function profileByRides(times: readonly Leaving[], access: readonly Access[], transfers: Transfers, options: RideOptions, pause: () => Promise<void> | void = () => {}, departures = times.length): Promise<Float64Array[]> {
  const [asked, count, most] = [times.length, times[0]!.prepared.count, options.maxFirstWaitSec]
  const lists = () => Array.from({ length: options.maxRounds ?? 3 }, () => new Float64Array(count * asked).fill(Infinity))
  const [all, spares] = [lists(), most === undefined ? null : lists()]
  for (const [i, { depart, prepared }] of times.entries()) {
    await pause()
    route(prepared, access, transfers, depart, { ...options, each: (rides, arrival, rounds, spare) => {
      const [own, later] = [all[rides - 1]!, spares?.[rides - 1]]
      for (let stop = 0; stop < count; stop++) {
        const at = stop * asked + i
        if (rounds[stop]! > 0) own[at] = later ? arrival[stop]! : arrival[stop]! - depart
        else if (later && rounds[stop] === 0) own[at] = ON_FOOT
        if (later) later[at] = spare[stop]!
      }
    } })
  }
  const middle = (departures - 1) >> 1
  const step = asked > 1 ? times[1]!.depart - times[0]!.depart : 0
  return all.map((own, rides) => {
    const found = new Float64Array(count).fill(Infinity)
    for (let stop = 0; stop < count; stop++) {
      // Most stops are never reached in time, and need no sorting.
      const [start, end] = [stop * asked, (stop + 1) * asked]
      let some = 0
      for (let i = start; i < end; i++) if (own[i]! < Infinity) some++
      if (!some || (!spares && some <= middle)) continue
      if (spares) limitFirstWaits(own.subarray(start, end), spares[rides]!.subarray(start, end), times[0]!.depart, step, most!, options.maxSec)
      found[stop] = own.subarray(start, start + departures).sort()[middle]!
    }
    return found
  })
}
