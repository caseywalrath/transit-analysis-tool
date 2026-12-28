// How often trips come by at one time of day, the classes of a frequency, and the trips of several transit routes taken together.
import { oftenAt } from './often.ts'
import { bearing, bearingGap, type LngLat } from './paths.ts'
import type { TransitLine } from './transitLines.ts'
import { startsOf } from './gtfs/drawn.ts'

/** One class for each, in minutes, and another for anything less often. Every map, table and chart has the same. */
export const EDGES = [10, 15, 30, 60] as const
export const classOf = (every: number): number => EDGES.filter((edge) => every > edge).length

/** A part of the day, in minutes. */
export interface Hours { from: number; to: number }
/** A timetable whose riders wait at most this much longer than if its trips were evenly apart is meant to be even. */
const UNEVEN = 1.2
/**
 * Minutes between trips over some hours, to the minute: the usual time between them, or twice the average wait where they come in
 * bunches or stop early. Null without any. `times` may be in any order, and several at the same minute are one chance to ride.
 */
export function everyIn(times: readonly number[], { from, to }: Hours): number | null {
  const own = [...new Set(times.map(Math.round))].filter((time) => time >= from && time < to).sort((a, b) => a - b)
  if (!own.length) return null
  const [length, first, last] = [to - from, own[0]!, own.at(-1)!]
  const gaps = own.map((time, i) => (i ? time - own[i - 1]! : length - (last - first)))
  const twiceWait = gaps.reduce((sum, gap) => sum + gap ** 2, 0) / length
  const even = Math.max(own.length > 1 ? (last - first) / (own.length - 1) : 0, length / (own.length + 1))
  return Math.max(1, Math.round(twiceWait <= UNEVEN * even ? even : twiceWait))
}

/** Trips that leave a stop within this many degrees of each other go the same way. */
export const SAME_WAY = 45
/** From when each part of the day starts. */
export const partsAsHours = (parts: readonly number[]): Hours[] => parts.map((from, i) => ({ from, to: parts[i + 1] ?? 1440 })).filter(({ from, to }) => to > from)
interface Group { route: string; lines: TransitLine[]; heading: number | null }
/**
 * Minutes between trips at each stop, those of all transit routes that go the same way from there taken together. Without `hours`, in
 * the best part of the day. The lines need the minutes to each stop.
 */
export function togetherAt(lines: readonly TransitLine[], { parts, hours, at }: { parts: readonly number[]; hours: Hours | null; at: (stop: string) => LngLat | undefined }): Map<string, number> {
  const windows = hours ? [hours] : partsAsHours(parts)
  const serving = new Map<string, Map<string, Group>>()
  for (const line of lines) {
    if (!startsIn(line).length) continue
    const places = line.stops.map(at)
    line.stops.forEach((stop, i) => {
      if (line.stops.indexOf(stop) !== i) return
      const groups = serving.get(stop) ?? new Map<string, Group>()
      serving.set(stop, groups)
      const key = `${line.route} ${line.way}`
      const group = groups.get(key) ?? { route: line.route, lines: [], heading: null }
      groups.set(key, group)
      if (!line.closed?.has(stop)) group.lines.push(line)
      const here = places[i]
      if (here) for (let next = i + 1; group.heading === null && next < places.length; next++) if (places[next]) group.heading = bearing(here, places[next]!)
    })
  }
  const known = new Map<string, number>()
  const over = (stop: string, some: readonly Group[]): number => {
    const all = some.flatMap((group) => group.lines)
    const offsets = all.map((line) => Math.round(afterOf(line, stop)))
    const key = all.map((line, i) => `${idOf(line)}+${offsets[i]}`).join()
    let found = known.get(key)
    if (found === undefined) {
      const times = all.flatMap((line, i) => startsIn(line).map((time) => time + offsets[i]!))
      known.set(key, (found = Math.min(...windows.map((window) => everyIn(times, window) ?? Infinity))))
    }
    return found
  }
  // One that runs at all is known to, however few its trips.
  const own = hours ? null : new Map([...serving].map(([stop, groups]) => [stop, Math.min(...[...groups.values()].map((group) => oftenAt(group.lines, parts).get(stop) ?? Infinity))]))
  const best = new Map<string, number>()
  for (const [stop, groups] of serving) {
    const all = [...groups.values()]
    let least = own?.get(stop) ?? Infinity
    for (const group of all) {
      if (hours) least = Math.min(least, group.lines.length ? over(stop, [group]) : Infinity)
      if (group.heading === null || !group.lines.length) continue
      const alike = oneEach([group, ...all.filter(({ route, heading }) => route !== group.route && heading !== null && bearingGap(heading, group.heading!) <= SAME_WAY)])
      if (alike.length > 1) least = Math.min(least, over(stop, alike))
    }
    if (!hours || least < Infinity) best.set(stop, least)
  }
  return best
}
/** Of the directions of one transit route, that with the most trips: where both leave a stop the same way, it is often the same vehicle. */
function oneEach(groups: readonly Group[]): Group[] {
  const trips = ({ lines }: Group) => lines.reduce((sum, line) => sum + startsIn(line).length, 0)
  const best = new Map<string, Group>()
  for (const group of groups) if (!best.has(group.route) || trips(group) > trips(best.get(group.route)!)) best.set(group.route, group)
  return [...best.values()]
}
/** Minutes between the trips of one transit route: the average of its directions, each with every trip that way. Without `hours`, in the best part of the day. Null without any. Every table has this one. */
export function everyBothWays(ways: Iterable<readonly number[]>, { parts, hours }: { parts: readonly number[]; hours: Hours | null }): number | null {
  const all = [...ways]
  const often = (hours ? [hours] : partsAsHours(parts)).flatMap((window) => { const each = all.flatMap((times) => everyIn(times, window) ?? []); return each.length ? [each.reduce((sum, one) => sum + one, 0) / each.length] : [] })
  return often.length ? Math.round(Math.min(...often)) : null
}
/** The same for lines that are all of one transit route. */
export function everyOfRoute(lines: readonly TransitLine[], when: { parts: readonly number[]; hours: Hours | null }): number | null {
  const ways = new Map<string, number[]>()
  for (const line of lines) ways.set(line.way, [...(ways.get(line.way) ?? []), ...startsIn(line)])
  return everyBothWays(ways.values(), when)
}
const afterOf = ({ stops, after }: TransitLine, stop: string) => after?.[stops.indexOf(stop)] ?? 0
const starts = new WeakMap<TransitLine, readonly number[]>()
function startsIn(line: TransitLine): readonly number[] {
  let found = starts.get(line)
  if (!found) starts.set(line, (found = line.starts ?? startsOf(line.bands)))
  return found
}
const ids = new WeakMap<TransitLine, number>()
let count = 0
const idOf = (line: TransitLine): number => {
  let found = ids.get(line)
  if (found === undefined) ids.set(line, (found = count++))
  return found
}
