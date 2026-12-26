// The timetable of one transit route on a date, a row for each trip and a column for each stop, as riders know it.
import type { Feed } from './feed.ts'
import { stopLabels } from './names.ts'
import { headsignOf } from './patterns.ts'
import { filteredEntries, stopAt } from './trips.ts'

export interface TimetableStop { id: string; name: string; /** The feed marks it as a timepoint of any trip. */ isTimepoint: boolean }
export interface TimetableTrip {
  id: string
  headsign: string
  block: string
  /** Its place in the list of patterns. */
  pattern: number
  /** When it leaves each stop, or arrives at its last, in minutes after midnight. Null where it does not stop or the feed has no time. */
  times: (number | null)[]
}
export interface TimetableWay {
  id: string
  /** Where most of its trips go. Empty when the feed does not say. */
  headsign: string
  stops: TimetableStop[]
  /** Trips with the same stops, those with the most trips first. Their stops are places in the list of stops. */
  patterns: { stops: number[]; trips: number }[]
  /** In the order in which they pass a stop that they share. */
  trips: TimetableTrip[]
}
export interface Timetable {
  ways: TimetableWay[]
  /** Whether the feed marks some stops as timepoints, and not all of them. */
  hasTimepoints: boolean
}

/** Puts the stops of another trip into an order of stops, so that both read from left to right. */
export function mergedStops(order: readonly string[], own: readonly string[]): string[] {
  const [n, m] = [order.length, own.length]
  const same = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1))
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) same[i]![j] = order[i] === own[j] ? same[i + 1]![j + 1]! + 1 : Math.max(same[i + 1]![j]!, same[i]![j + 1]!)
  const out: string[] = []
  let [i, j] = [0, 0]
  while (i < n || j < m) {
    if (i < n && j < m && order[i] === own[j]) { out.push(order[i]!); i++; j++ }
    else if (j < m && (i >= n || same[i]![j + 1]! > same[i + 1]![j]!)) out.push(own[j++]!)
    else out.push(order[i++]!)
  }
  return out
}
/** Where each stop of a trip is in the order. A stop that a loop passes twice is there twice. */
function placesIn(order: readonly string[], own: readonly string[]): number[] {
  let from = 0
  return own.map((stop) => { const at = order.indexOf(stop, from); from = at + 1; return at })
}

const most = (texts: readonly string[]): string => {
  const counts = new Map<string, number>()
  for (const text of texts) counts.set(text, (counts.get(text) ?? 0) + 1)
  return [...counts].sort(([a, m], [b, n]) => n - m || (a < b ? -1 : 1))[0]?.[0] ?? ''
}
/** About how many minutes after the first column each one is passed, by the trips that stop at two neighbors or more. */
function offsetsOf(trips: readonly TimetableTrip[], count: number): number[] {
  const offsets = Array.from({ length: count }, () => 0)
  for (let to = 1; to < count; to++) {
    const found: number[] = []
    for (const { times } of trips) {
      if (times[to] == null) continue
      let from = to - 1
      while (from >= 0 && times[from] == null) from--
      if (from >= 0) found.push(offsets[from]! + times[to]! - times[from]!)
    }
    offsets[to] = found.length ? found.sort((a, b) => a - b)[Math.floor(found.length / 2)]! : offsets[to - 1]!
  }
  return offsets
}

export function timetableOf(feed: Feed, date: string, routeId: string): Timetable {
  const names = stopLabels(feed)
  const { st } = feed
  let [marked, unmarked] = [false, false]
  const byWay = new Map<string, ReturnType<typeof filteredEntries>>()
  for (const entry of filteredEntries(feed, date, { routeIds: [routeId] })) byWay.set(entry.trip.directionId, [...(byWay.get(entry.trip.directionId) ?? []), entry])
  const ways = [...byWay].sort(([a], [b]) => (a < b ? -1 : 1)).map(([id, entries]): TimetableWay => {
    const patterns = new Map<string, { stops: string[]; trips: number }>()
    const own = entries.map(({ ti, off, trip }) => {
      const [start, end] = [st.tripStart[ti]!, st.tripStart[ti + 1]!]
      const rows = Array.from({ length: end - start }, (_, i) => start + i)
      const stops = rows.map((row) => stopAt(feed, row))
      const key = stops.join()
      const pattern = patterns.get(key) ?? { stops, trips: 0 }
      pattern.trips++
      patterns.set(key, pattern)
      const times = rows.map((row, i) => { const time = i === rows.length - 1 ? st.arr[row]! : st.dep[row]!; return time < 0 ? null : (time + off) / 60 })
      return { trip, key, times, points: rows.map((row) => st.tp[row] === 1) }
    })
    const sorted = [...patterns].sort(([, a], [, b]) => b.trips - a.trips || b.stops.length - a.stops.length)
    const order = [...sorted].sort(([, a], [, b]) => b.stops.length - a.stops.length || b.trips - a.trips).reduce((all: string[], [, { stops }]) => mergedStops(all, stops), [])
    const places = new Map(sorted.map(([key, { stops }]) => [key, placesIn(order, stops)]))
    const isPoint = order.map(() => false)
    const trips = own.map(({ trip, key, times, points }): TimetableTrip => {
      const at = places.get(key)!
      const all: (number | null)[] = order.map(() => null)
      at.forEach((place, i) => {
        all[place] = times[i]!
        if (points[i]) { marked = true; isPoint[place] = true } else unmarked = true
      })
      return { id: trip.tripId, headsign: headsignOf(feed, trip), block: trip.blockId, pattern: sorted.findIndex(([one]) => one === key), times: all }
    })
    const offsets = offsetsOf(trips, order.length)
    const startOf = ({ times }: TimetableTrip) => { const first = times.findIndex((time) => time !== null); return first < 0 ? Infinity : times[first]! - offsets[first]! }
    return {
      id, headsign: most(trips.map(({ headsign }) => headsign).filter(Boolean)),
      stops: order.map((stop, i) => ({ id: stop, name: names.get(stop)?.name || stop, isTimepoint: isPoint[i]! })),
      patterns: sorted.map(([key, { trips: count }]) => ({ stops: places.get(key)!, trips: count })),
      trips: trips.map((trip) => ({ trip, start: startOf(trip) })).sort((a, b) => a.start - b.start).map(({ trip }) => trip),
    }
  })
  return { ways, hasTimepoints: marked && unmarked }
}
