// Adapts the recorded timetable cases, which are JSON calls, to the engine's functions.
import assert from 'node:assert/strict'
import { bandsEqual, bandTripCount, headwayBands, meanTripMinutes } from '../src/engines/gtfs/bands.ts'
import { activeServices, DAY_TYPES, dateRange, dayType } from '../src/engines/gtfs/calendar.ts'
import { serviceCopyPlan } from '../src/engines/gtfs/copyPlan.ts'
import { CsvStream, formatTime, parseTime } from '../src/engines/gtfs/csv.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import type { Feed } from '../src/engines/gtfs/feed.ts'
import { feedHealth, feedOverview } from '../src/engines/gtfs/health.ts'
import { dominantPattern, patterns, routeSchedule } from '../src/engines/gtfs/patterns.ts'
import { peakVehicles, routeDaySummary, routeServiceDay, serviceYear, serviceYearFromTrips } from '../src/engines/gtfs/service.ts'
import type { YearOptions } from '../src/engines/gtfs/service.ts'
import { consolidationCandidates, stopSpacingStats } from '../src/engines/gtfs/spacing.ts'
import {
  departuresAtStop, isStationStop, medianHeadway, stopAccessibility, stopDepartures, stopServiceTable, stopSpacing, stopSummary,
  wheelchairByRoute,
} from '../src/engines/gtfs/stops.ts'
import type { StopTableOptions } from '../src/engines/gtfs/stops.ts'
import { busiestDate, calendarDayCounts, tripsOnDate, tripStopTimes } from '../src/engines/gtfs/trips.ts'

const csvChunks = (chunks: string[]) => {
  let headers: string[] = []
  const rows: string[][] = []
  const stream = new CsvStream((h) => { headers = h }, (v) => rows.push([...v]))
  for (const chunk of chunks) stream.write(chunk)
  stream.end()
  return { headers, rows }
}

// 200 pseudo-random departure sets from a fixed generator: every band must reproduce its own trip count.
const bandInvariant = (seed: number) => {
  let x = seed >>> 0
  const next = () => (x = (x * 1664525 + 1013904223) % 4294967296) / 4294967296
  let violations = 0
  let checked = 0
  for (let s = 0; s < 200; s++) {
    const n = Math.floor(next() * 60)
    const grid = next() < 0.5 ? 60 : 1
    const deps = Array.from({ length: n }, () => (next() < 0.1 ? -1 - Math.floor(next() * 1000) : Math.floor((next() * 130000) / grid) * grid))
    for (const band of headwayBands(deps)) {
      checked++
      if (bandTripCount(band.from, band.to, band.frequency) !== band.trips) violations++
    }
  }
  return { violations, checked }
}

const serviceYearInvariant = (feed: Feed, opts: YearOptions) => {
  const dayTrips = Object.fromEntries(DAY_TYPES.map((type) => {
    const date = opts.dates?.[type]
    return [type, date ? tripsOnDate(feed, date).trips : []]
  }))
  const a = JSON.parse(JSON.stringify(serviceYear(feed, opts)))
  const b = serviceYearFromTrips(dayTrips, opts)
  // invalidTrips is a feed-only count; everything else must match.
  for (const type of DAY_TYPES) if (a.days[type]) a.days[type].invalidTrips = 0
  return { equal: JSON.stringify(a) === JSON.stringify(JSON.parse(JSON.stringify(b))), trips: b.total.annual.trips }
}

// stopServiceTable against stopSummary for every stop that has no children and is not a station.
const stopTableInvariant = (feed: Feed, date: string, opts: StopTableOptions = {}) => {
  const rows = new Map(stopServiceTable(feed, date, opts).map((row) => [row.stopId, row]))
  let checked = 0
  const mismatches: string[] = []
  for (const id of [...feed.stops.keys()].sort()) {
    if (feed.stops.get(id)!.children.length > 0 || isStationStop(feed, id)) continue
    checked++
    const sum = stopSummary(feed, date, id, opts)
    const row = rows.get(id)
    const ok = sum.departures === 0
      ? !row
      : !!row && row.trips === sum.departures && row.routes === sum.routes.length && row.firstSec === sum.span!.first &&
        row.lastSec === sum.span!.last && row.peakHeadwaySec === sum.peakHeadwaySec && row.offPeakHeadwaySec === sum.offPeakHeadwaySec
    if (!ok) mismatches.push(id)
  }
  return { checked, mismatches }
}

const queries: Record<string, (feed: Feed, ...args: never[]) => unknown> = {
  problems: (feed) => feed.problems,
  store: ({ st }) => ({
    rowCount: st.rowCount, badRows: st.badRows, duplicateRows: st.duplicateRows, tripIds: st.tripIds, stopIds: st.stopIds,
    seq: Array.from(st.seq), arr: Array.from(st.arr), dep: Array.from(st.dep), tp: Array.from(st.tp), tripStart: Array.from(st.tripStart),
  }),
  activeServices, busiestDate, calendarDayCounts, consolidationCandidates, dateRange, dayType, departuresAtStop, dominantPattern,
  feedHealth, feedOverview, medianHeadway, patterns, peakVehicles, routeDaySummary, routeSchedule, routeServiceDay, serviceCopyPlan,
  serviceYear, stopAccessibility, stopDepartures, stopServiceTable, stopSpacing, stopSpacingStats, stopSummary, tripsOnDate,
  tripStopTimes, wheelchairByRoute,
  _serviceYearInvariant: serviceYearInvariant,
  _stopTableInvariant: stopTableInvariant,
}

const evaluate = (texts: Record<string, string>, name: string, args: never[] = []) => {
  const query = queries[name]
  assert.ok(query, `${name} has no version 3 port`)
  return query(feedFromTexts(texts), ...args)
}

export const functions = {
  'GtfsSchedule.parseTime': parseTime,
  'GtfsSchedule.formatTime': formatTime,
  'GtfsSchedule._csvChunks': csvChunks,
  'GtfsSchedule.evaluate': evaluate,
  'GtfsSchedule.headwayBands': headwayBands,
  'GtfsSchedule._bandInvariant': bandInvariant,
  'GtfsSchedule.bandTripCount': bandTripCount,
  'GtfsSchedule.meanTripMinutes': meanTripMinutes,
  'GtfsSchedule.bandsEqual': bandsEqual,
  'GtfsSchedule.serviceYearFromTrips': serviceYearFromTrips,
}
