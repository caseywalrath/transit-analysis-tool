// A route's directions and the patterns its trips follow.
import { dayPartList, isOffPeakPart, isPeakPart, partHeadways, pooledHeadway } from './bands.ts'
import type { DayPart } from './bands.ts'
import { field } from './csv.ts'
import type { Feed, Trip } from './feed.ts'
import { filteredEntries, tripStopIds } from './trips.ts'
import type { RouteOptions } from './trips.ts'

/** One direction's ordered stop list and how many of the day's trips follow it. */
export interface Pattern {
  directionId: string
  stops: string[]
  trips: number
}

const patternKey = (directionId: string, stops: string[]) => `${directionId}|${stops.join(',')}`

export const patterns = (feed: Feed, date: string, routeId: string): Pattern[] => {
  const byKey = new Map<string, Pattern>()
  for (const { ti, trip } of filteredEntries(feed, date, { routeIds: [routeId] })) {
    const stops = tripStopIds(feed, ti)
    const key = patternKey(trip.directionId, stops)
    let pattern = byKey.get(key)
    if (!pattern) byKey.set(key, (pattern = { directionId: trip.directionId, stops, trips: 0 }))
    pattern.trips++
  }
  return [...byKey.values()].sort((p, q) => {
    if (p.trips !== q.trips) return q.trips - p.trips
    if (p.stops.length !== q.stops.length) return q.stops.length - p.stops.length
    if (p.directionId !== q.directionId) return p.directionId < q.directionId ? -1 : 1
    const ps = p.stops.join(',')
    const qs = q.stops.join(',')
    return ps < qs ? -1 : ps > qs ? 1 : 0
  })
}

/** The most-used pattern, of one direction when given. */
export const dominantPattern = (feed: Feed, date: string, routeId: string, directionId?: string | null) =>
  patterns(feed, date, routeId).find((p) => directionId === null || directionId === undefined || p.directionId === String(directionId)) ?? null

/**
 * Each route that runs on the date with its most-used pattern per direction, routes and directions sorted as strings. The
 * same pick as dominantPattern, without rebuilding the pattern list per direction.
 */
export const dominantPatternsByRoute = (feed: Feed, date: string, opts: RouteOptions) => {
  const routeIds = [...new Set(filteredEntries(feed, date, opts).map((e) => e.trip.routeId))].sort()
  return routeIds.map((routeId) => {
    const best = new Map<string, string[]>()
    for (const p of patterns(feed, date, routeId)) if (!best.has(p.directionId)) best.set(p.directionId, p.stops)
    return { routeId, patterns: [...best.keys()].sort().map((directionId) => ({ directionId, stops: best.get(directionId)! })) }
  })
}

// Built once per feed. The first row of a repeated trip_id wins, the rule buildFeed applies to trips, so a headsign always
// comes from the trip that actually runs.
const headsigns = (feed: Feed) => {
  if (feed.headsigns) return feed.headsigns
  const map = new Map<string, string>()
  for (const row of feed.tables['trips.txt']?.rows ?? []) {
    const id = field(row, 'trip_id')
    if (id !== '' && !map.has(id)) map.set(id, field(row, 'trip_headsign'))
  }
  return (feed.headsigns = map)
}

/** A generated frequency run has no trips.txt row of its own, so it reads its template's headsign. */
export const headsignOf = (feed: Feed, trip: Trip) => headsigns(feed).get(trip.generated ? trip.templateId! : trip.tripId) ?? ''

// Ties go to the smaller text; "" when there is none.
const topHeadsign = (tally: Map<string, number>) => {
  let best = ''
  let bestN = 0
  for (const [text, n] of tally) {
    if (n > bestN || (n === bestN && text < best)) {
      best = text
      bestN = n
    }
  }
  return best
}

/** One route's trips on the date by direction. Headways come from start times in each day part. */
export const routeSchedule = (feed: Feed, date: string, routeId: string, opts: { dayParts?: DayPart[] | null } = {}) => {
  const parts = dayPartList(opts.dayParts)
  const entries = filteredEntries(feed, date, { routeIds: [routeId] })
  const byDir = new Map<string, { runningSec: number; starts: number[] }>()
  const tallies = new Map<string, Map<string, number>>()
  for (const { ti, trip } of entries) {
    const key = patternKey(trip.directionId, tripStopIds(feed, ti))
    let tally = tallies.get(key)
    if (!tally) tallies.set(key, (tally = new Map()))
    const text = headsignOf(feed, trip)
    if (text !== '') tally.set(text, (tally.get(text) ?? 0) + 1)
    let dir = byDir.get(trip.directionId)
    if (!dir) byDir.set(trip.directionId, (dir = { runningSec: 0, starts: [] }))
    dir.runningSec += trip.end - trip.start
    dir.starts.push(trip.start)
  }
  const all = patterns(feed, date, routeId)
  const directions = [...byDir.keys()].sort().map((directionId) => {
    const { runningSec, starts } = byDir.get(directionId)!
    starts.sort((p, q) => p - q)
    const heads = partHeadways(starts, parts)
    return {
      directionId,
      trips: starts.length,
      runningSec,
      span: starts.length > 0 ? { first: starts[0]!, last: starts.at(-1)! } : null,
      parts: parts.map(({ id, text }, j) => ({ id, start: text, trips: heads[j]!.count, headwaySec: heads[j]!.headwaySec })),
      peakHeadwaySec: pooledHeadway(heads, parts, isPeakPart),
      offPeakHeadwaySec: pooledHeadway(heads, parts, isOffPeakPart),
      patterns: all
        .filter((p) => p.directionId === directionId)
        .map((p) => ({ stops: p.stops, trips: p.trips, headsign: topHeadsign(tallies.get(patternKey(p.directionId, p.stops))!) })),
    }
  })
  return { trips: entries.length, directions }
}
