// How long riders wait when they change from one transit route to another.
import { USUAL_RIDING } from '../byTransit.ts'
import { DETOUR, distMi, FT_PER_MI } from '../paths.ts'
import { median } from './bands.ts'
import { NO_ALIGHTING, NO_BOARDING } from './feed.ts'
import type { Network } from './network.ts'

export interface Wait {
  from: { route: string; directionId: string }
  to: { route: string; directionId: string }
  /** Arrivals with a departure to change to. */
  changes: number
  /** Seconds from the arrival to the next departure that can still be made. */
  usual: number
  shortest: number
  longest: number
}
export interface WaitOptions {
  /** The least time a change takes, in seconds. */
  leastSec?: number
  mph?: number
  /** After this long there is no connection. */
  mostSec?: number
  /** Every change starts or ends at one of these. */
  through?: ReadonlySet<number>
}

/** One transit route in one direction, at the stops of a place. */
export interface Passing { route: string; directionId: string; arrivals: { stop: number; sec: number }[]; /** In order, by stop. */ departures: Map<number, number[]> }
/** Between every two transit routes, each way, at any of these stops. */
export function waitsAt({ stops, trips }: Network, places: readonly number[], { leastSec = USUAL_RIDING.transferMin * 60, mph = 3, mostSec = 7200, through }: WaitOptions = {}): Wait[] {
  const here = new Set(places)
  const lines = new Map<string, Passing>()
  for (const { route, directionId, stops: own, arr, dep, not } of trips) {
    own.forEach((stop, i) => {
      if (!here.has(stop)) return
      const key = `${route}\u0001${directionId}`
      let line = lines.get(key)
      if (!line) lines.set(key, (line = { route, directionId, arrivals: [], departures: new Map() }))
      const closed = not?.[i] ?? 0
      if (i > 0 && !(closed & NO_ALIGHTING)) line.arrivals.push({ stop, sec: arr[i]! })
      if (i === own.length - 1 || closed & NO_BOARDING) return
      const at = line.departures.get(stop)
      if (at) at.push(dep[i]!)
      else line.departures.set(stop, [dep[i]!])
    })
  }
  for (const { departures } of lines.values()) for (const at of departures.values()) at.sort((a, b) => a - b)
  return waitsBetween(stops, [...lines.values()], { leastSec, mph, mostSec, ...(through && { through }) }).map(({ from, to, changes, usual, shortest, longest }) => ({ from, to, changes, usual, shortest, longest }))
}

export interface WaitFound extends Wait {
  /** Between the closest stop to get off and one to get on, in feet. */
  feet: number
  /** Of the arrivals that have a departure, and of all of them. In seconds. */
  first: number
  last: number
  lastArrival: number
  /** Between departures, and the least that the change takes, in seconds. */
  gap: number
  least: number
}
/** The same for transit routes whose times at the stops are known. */
export function waitsBetween(stops: Network['stops'], lines: readonly Passing[], { leastSec, mph, mostSec, through }: Required<Pick<WaitOptions, 'leastSec' | 'mph' | 'mostSec'>> & Pick<WaitOptions, 'through'>): WaitFound[] {
  const walks = new Map<string, { sec: number; feet: number }>()
  const change = (a: number, b: number) => {
    const key = `${a} ${b}`
    let walk = walks.get(key)
    if (walk === undefined) {
      const [from, to] = [stops[a]!.at, stops[b]!.at]
      const miles = a === b ? 0 : from && to ? distMi(from, to) : Infinity
      walks.set(key, (walk = { sec: Math.max(leastSec, (miles * DETOUR * 3600) / mph), feet: miles * FT_PER_MI }))
    }
    return walk
  }
  const found: WaitFound[] = []
  for (const from of lines) for (const to of lines) {
    if (from.route === to.route) continue
    const waits: number[] = []
    let [first, last, lastArrival, feet, least] = [Infinity, -Infinity, -Infinity, Infinity, Infinity]
    for (const { stop, sec } of from.arrivals) {
      let next = Infinity
      for (const [other, times] of to.departures) {
        if (through && !through.has(stop) && !through.has(other)) continue
        const walk = change(stop, other)
        next = Math.min(next, times[firstFrom(times, sec + walk.sec)] ?? Infinity)
        if (walk.feet < feet) [feet, least] = [walk.feet, walk.sec]
      }
      lastArrival = Math.max(lastArrival, sec)
      if (next - sec > mostSec) continue
      waits.push(next - sec)
      first = Math.min(first, sec)
      last = Math.max(last, sec)
    }
    if (!waits.length) continue
    const own = [...to.departures.values()].reduce((a, b) => (b.length > a.length ? b : a), [])
    const gap = median(own.slice(1).map((sec, i) => sec - own[i]!).sort((a, b) => a - b)) ?? mostSec
    found.push({ from: endOf(from), to: endOf(to), changes: waits.length, usual: median(waits)!, shortest: Math.min(...waits), longest: Math.max(...waits), feet, first, last, lastArrival, gap, least })
  }
  return found
}
const endOf = ({ route, directionId }: { route: string; directionId: string }) => ({ route, directionId })
/** Position of the first time that is not before `sec`. */
function firstFrom(times: readonly number[], sec: number): number {
  let [low, high] = [0, times.length]
  while (low < high) {
    const middle = (low + high) >> 1
    if (times[middle]! < sec) low = middle + 1
    else high = middle
  }
  return low
}
