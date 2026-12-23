// How long riders wait when they change from one transit route to another.
import { distMi } from '../paths.ts'
import { median } from './bands.ts'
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

/** Walks between stops are longer than the straight line between them. */
const DETOUR = 1.3
/** Between every two transit routes, each way, at any of these stops. */
export function waitsAt({ stops, trips }: Network, places: readonly number[], { leastSec = 120, mph = 3, mostSec = 7200, through }: WaitOptions = {}): Wait[] {
  const here = new Set(places)
  interface Line { route: string; directionId: string; arrivals: { stop: number; sec: number }[]; departures: Map<number, number[]> }
  const lines = new Map<string, Line>()
  for (const { route, directionId, stops: own, arr, dep } of trips) {
    own.forEach((stop, i) => {
      if (!here.has(stop)) return
      const key = `${route}\u0001${directionId}`
      let line = lines.get(key)
      if (!line) lines.set(key, (line = { route, directionId, arrivals: [], departures: new Map() }))
      if (i > 0) line.arrivals.push({ stop, sec: arr[i]! })
      if (i === own.length - 1) return
      const at = line.departures.get(stop)
      if (at) at.push(dep[i]!)
      else line.departures.set(stop, [dep[i]!])
    })
  }
  for (const { departures } of lines.values()) for (const at of departures.values()) at.sort((a, b) => a - b)
  const walks = new Map<string, number>()
  const change = (a: number, b: number) => {
    const key = `${a} ${b}`
    let sec = walks.get(key)
    if (sec === undefined) {
      const [from, to] = [stops[a]!.at, stops[b]!.at]
      walks.set(key, (sec = Math.max(leastSec, from && to ? (distMi(from, to) * DETOUR * 3600) / mph : Infinity)))
      if (a === b) walks.set(key, (sec = leastSec))
    }
    return sec
  }
  const found: Wait[] = []
  for (const from of lines.values()) for (const to of lines.values()) {
    if (from.route === to.route) continue
    const waits: number[] = []
    for (const { stop, sec } of from.arrivals) {
      let next = Infinity
      for (const [other, times] of to.departures) if (!through || through.has(stop) || through.has(other)) next = Math.min(next, times[firstFrom(times, sec + change(stop, other))] ?? Infinity)
      if (next - sec <= mostSec) waits.push(next - sec)
    }
    if (waits.length) found.push({ from: endOf(from), to: endOf(to), changes: waits.length, usual: median(waits)!, shortest: Math.min(...waits), longest: Math.max(...waits) })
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
