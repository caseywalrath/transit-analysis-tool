// What happens at a stop: departures, headways, neighbors, accessibility.
import { dayPartList, isOffPeakPart, isPeakPart, median, partHeadways, pooledHeadway } from './bands.ts'
import type { DayPart } from './bands.ts'
import type { Feed } from './feed.ts'
import { headsignOf, patterns } from './patterns.ts'
import { dayEntries, filteredEntries, hasCoords, haversine, stopAt, timesFor } from './trips.ts'
import type { RouteOptions } from './trips.ts'

export interface StopSummaryOptions extends RouteOptions {
  dayParts?: DayPart[] | null
}

export interface StopTableOptions extends StopSummaryOptions {
  stopIds?: string[] | null
}

/** A station stands for its child stops too. */
const withChildren = (feed: Feed, stopId: string) => [stopId, ...(feed.stops.get(stopId)?.children ?? [])]

// Marks the store stop indexes of a stop and its children; null when no stop time uses any of them.
const stopMask = (feed: Feed, stopId: string) => {
  const mask = new Uint8Array(feed.st.stopIds.length)
  let any = false
  for (const id of withChildren(feed, stopId)) {
    const ix = feed.stopIndex.get(id)
    if (ix !== undefined) {
      mask[ix] = 1
      any = true
    }
  }
  return any ? mask : null
}

/** Ascending departure times; a trip's last stop is not a departure. */
export const departuresAtStop = (feed: Feed, date: string, stopId: string) => {
  const mask = stopMask(feed, stopId)
  if (!mask) return []
  const { st } = feed
  const out: number[] = []
  for (const e of dayEntries(feed, date).entries) {
    const a = st.tripStart[e.ti]!
    const b = st.tripStart[e.ti + 1]!
    let times: ReturnType<typeof timesFor> | null = null
    for (let r = a; r < b - 1; r++) {
      if (!mask[st.stop[r]!]) continue
      times ??= timesFor(feed, e.ti, true)
      const d = times.dep[r - a]!
      if (d >= 0) out.push(d + e.off)
    }
  }
  return out.sort((p, q) => p - q)
}

export const medianHeadway = (feed: Feed, date: string, stopId: string, fromSec: number, toSec: number) => {
  const deps = departuresAtStop(feed, date, stopId).filter((t) => t >= fromSec && t < toSec)
  return median(deps.slice(1).map((t, i) => t - deps[i]!))
}

export interface StopDeparture {
  tripId: string
  routeId: string
  directionId: string
  headsign: string
  stopId: string
  arr: number
  dep: number
  last: boolean
}

/**
 * Every stop-time row at the stop on each trip running that date, the last row included. Rows are ordered by the time a rider
 * uses: a trip's last row by arrival, any other by departure. Rows without that time sort last.
 */
export const stopDepartures = (feed: Feed, date: string, stopId: string, opts: RouteOptions = {}): StopDeparture[] => {
  const mask = stopMask(feed, stopId)
  if (!mask) return []
  const { st } = feed
  const out: StopDeparture[] = []
  for (const e of filteredEntries(feed, date, opts)) {
    const a = st.tripStart[e.ti]!
    const b = st.tripStart[e.ti + 1]!
    let times: ReturnType<typeof timesFor> | null = null
    for (let r = a; r < b; r++) {
      if (!mask[st.stop[r]!]) continue
      times ??= timesFor(feed, e.ti, true)
      const arr = times.arr[r - a]!
      const dep = times.dep[r - a]!
      out.push({
        tripId: e.trip.tripId, routeId: e.trip.routeId, directionId: e.trip.directionId,
        headsign: headsignOf(feed, e.trip), stopId: stopAt(feed, r),
        arr: arr >= 0 ? arr + e.off : -1, dep: dep >= 0 ? dep + e.off : -1,
        last: r === b - 1,
      })
    }
  }
  return out.sort((p, q) => {
    const kp = p.last ? p.arr : p.dep
    const kq = q.last ? q.arr : q.dep
    if (kp < 0 !== kq < 0) return kp < 0 ? 1 : -1
    if (kp !== kq) return kp - kq
    return p.tripId < q.tripId ? -1 : p.tripId > q.tripId ? 1 : 0
  })
}

/**
 * Departures counted per route and per day part. Headways use the combined departure list across routes: the frequency a
 * rider waiting there sees.
 */
export const stopSummary = (feed: Feed, date: string, stopId: string, opts: StopSummaryOptions = {}) => {
  const parts = dayPartList(opts.dayParts)
  const deps: number[] = []
  const perRoute = new Map<string, number>()
  for (const row of stopDepartures(feed, date, stopId, opts)) {
    if (row.last || row.dep < 0) continue
    deps.push(row.dep)
    perRoute.set(row.routeId, (perRoute.get(row.routeId) ?? 0) + 1)
  }
  deps.sort((p, q) => p - q)
  const heads = partHeadways(deps, parts)
  const routes = [...perRoute]
    .map(([routeId, departures]) => ({ routeId, departures }))
    .sort((p, q) => q.departures - p.departures || (p.routeId < q.routeId ? -1 : p.routeId > q.routeId ? 1 : 0))
  return {
    departures: deps.length,
    routes,
    span: deps.length > 0 ? { first: deps[0]!, last: deps.at(-1)! } : null,
    parts: parts.map(({ id, text }, i) => ({ id, start: text, departures: heads[i]!.count, headwaySec: heads[i]!.headwaySec })),
    peakHeadwaySec: pooledHeadway(heads, parts, isPeakPart),
    offPeakHeadwaySec: pooledHeadway(heads, parts, isOffPeakPart),
  }
}

/** Great-circle meters between two stops; null when either lacks coordinates. */
export const stopDistance = (feed: Feed, idA: string, idB: string) => {
  const a = feed.stops.get(idA)
  const b = feed.stops.get(idB)
  return hasCoords(a) && hasCoords(b) ? haversine(a.lat, a.lon, b.lat, b.lon) : null
}

/**
 * The stop's neighbors on each route and direction serving it, taken from the most-used pattern so they follow the order a
 * rider sees. A stop served twice by one pattern takes its first position.
 */
export const stopSpacing = (feed: Feed, date: string, stopId: string, opts: RouteOptions = {}) => {
  const mine = new Set(withChildren(feed, stopId))
  const pairs = new Map<string, { routeId: string; directionId: string }>()
  for (const { routeId, directionId } of stopDepartures(feed, date, stopId, opts)) {
    pairs.set(JSON.stringify([routeId, directionId]), { routeId, directionId })
  }
  const sorted = [...pairs.values()].sort((p, q) => {
    if (p.routeId !== q.routeId) return p.routeId < q.routeId ? -1 : 1
    return p.directionId < q.directionId ? -1 : p.directionId > q.directionId ? 1 : 0
  })
  const cache = new Map<string, ReturnType<typeof patterns>>()
  const meters = (a: string, b: string | null) => {
    const m = b === null ? null : stopDistance(feed, a, b)
    return m === null ? null : Math.round(m)
  }
  return sorted.flatMap(({ routeId, directionId }) => {
    let list = cache.get(routeId)
    if (!list) cache.set(routeId, (list = patterns(feed, date, routeId)))
    const stops = list.find((p) => p.directionId === directionId && p.stops.some((id) => mine.has(id)))?.stops
    if (!stops) return []
    const pos = stops.findIndex((id) => mine.has(id))
    const prev = stops[pos - 1] ?? null
    const next = stops[pos + 1] ?? null
    return [{ routeId, directionId, prevStopId: prev, prevMeters: meters(stops[pos]!, prev), nextStopId: next, nextMeters: meters(stops[pos]!, next) }]
  })
}

/**
 * Departure times (blanks interpolated) and distinct routes of the day's trips, by store stop index. One pass over the store,
 * no per-stop scans, so a 7,500-stop feed stays fast.
 */
export const dayStopDepartures = (feed: Feed, date: string, opts: RouteOptions) => {
  const { st } = feed
  const deps: (number[] | undefined)[] = new Array(st.stopIds.length)
  const routes: (string[] | undefined)[] = new Array(st.stopIds.length)
  const cache = new Map<number, ReturnType<typeof timesFor>>()
  for (const e of filteredEntries(feed, date, opts)) {
    const a = st.tripStart[e.ti]!
    const b = st.tripStart[e.ti + 1]!
    const rid = e.trip.routeId
    if (b - a < 2) continue
    let times = cache.get(e.ti)
    if (!times) cache.set(e.ti, (times = timesFor(feed, e.ti, true)))
    for (let r = a; r < b - 1; r++) {
      const d = times.dep[r - a]!
      if (d < 0) continue
      const k = st.stop[r]!
      ;(deps[k] ??= []).push(d + e.off)
      const list = (routes[k] ??= [])
      if (list.at(-1) !== rid && !list.includes(rid)) list.push(rid)
    }
  }
  return { deps, routes }
}

/** One row per stop with a departure that day. A station's own id has no rows; its platforms carry them. */
export const stopServiceTable = (feed: Feed, date: string, opts: StopTableOptions = {}) => {
  const only = opts.stopIds ? new Set(opts.stopIds) : null
  const parts = dayPartList(opts.dayParts)
  const day = dayStopDepartures(feed, date, opts)
  return feed.st.stopIds
    .flatMap((stopId, k) => {
      const deps = day.deps[k]
      if (!deps || (only && !only.has(stopId))) return []
      deps.sort((p, q) => p - q)
      const heads = partHeadways(deps, parts)
      const s = feed.stops.get(stopId)
      return [{
        stopId, lat: s?.lat ?? null, lon: s?.lon ?? null,
        trips: deps.length, routes: day.routes[k]!.length,
        firstSec: deps[0]!, lastSec: deps.at(-1)!,
        peakHeadwaySec: pooledHeadway(heads, parts, isPeakPart),
        offPeakHeadwaySec: pooledHeadway(heads, parts, isOffPeakPart),
      }]
    })
    .sort((p, q) => (p.stopId < q.stopId ? -1 : p.stopId > q.stopId ? 1 : 0))
}

/** A station, platform or entrance (any location_type but 0), or a stop inside a station. */
export const isStationStop = (feed: Feed, id: string) => {
  const s = feed.stops.get(id)
  if (!s) return false
  if (s.locationType !== '' && s.locationType !== '0') return true
  return s.parent !== '' && feed.stops.get(s.parent)?.locationType === '1'
}

/** Wheelchair boarding per stop: 1 yes, 2 no, 0 unknown. A stop without a value takes its station's. */
export const stopAccessibility = (feed: Feed) => {
  const out: Record<string, { value: number; inherited: boolean }> = {}
  for (const id of [...feed.stops.keys()].sort()) {
    const s = feed.stops.get(id)!
    let value = s.wheelchair === '1' ? 1 : s.wheelchair === '2' ? 2 : 0
    let inherited = false
    const parent = value === 0 && s.parent !== '' ? feed.stops.get(s.parent)?.wheelchair : undefined
    if (parent === '1' || parent === '2') {
      value = Number(parent)
      inherited = true
    }
    out[id] = { value, inherited }
  }
  return out
}

const wheelchairCounts = () => ({
  stops: 0, stopsAccessible: 0, stopsNotAccessible: 0, stopsUnknown: 0,
  trips: 0, tripsAccessible: 0, tripsNotAccessible: 0, tripsUnknown: 0,
})

/** Wheelchair data completeness per route: its distinct stops by boarding value and its trips by wheelchair_accessible. */
export const wheelchairByRoute = (feed: Feed, date: string, opts: RouteOptions = {}) => {
  const { st } = feed
  const access = stopAccessibility(feed)
  const byRoute = new Map<string, { row: ReturnType<typeof wheelchairCounts>; seen: Set<number>; tis: Set<number> }>()
  const total = wheelchairCounts()
  const allStops = new Set<number>()
  const stopClass = (ix: number) => {
    const value = access[st.stopIds[ix]!]?.value
    return value === 1 ? 'stopsAccessible' : value === 2 ? 'stopsNotAccessible' : 'stopsUnknown'
  }
  for (const e of filteredEntries(feed, date, opts)) {
    let rec = byRoute.get(e.trip.routeId)
    if (!rec) byRoute.set(e.trip.routeId, (rec = { row: wheelchairCounts(), seen: new Set(), tis: new Set() }))
    // A generated frequency run reads its template trip.
    const w = feed.tripsById.get(e.trip.generated ? e.trip.templateId! : e.trip.tripId)?.wheelchair
    const tripClass = w === '1' ? 'tripsAccessible' : w === '2' ? 'tripsNotAccessible' : 'tripsUnknown'
    rec.row.trips++
    rec.row[tripClass]++
    total.trips++
    total[tripClass]++
    if (rec.tis.has(e.ti)) continue
    rec.tis.add(e.ti)
    for (let r = st.tripStart[e.ti]!; r < st.tripStart[e.ti + 1]!; r++) {
      const ix = st.stop[r]!
      if (!rec.seen.has(ix)) {
        rec.seen.add(ix)
        rec.row.stops++
        rec.row[stopClass(ix)]++
      }
      if (!allStops.has(ix)) {
        allStops.add(ix)
        total.stops++
        total[stopClass(ix)]++
      }
    }
  }
  return { routes: [...byRoute.keys()].sort().map((routeId) => ({ routeId, ...byRoute.get(routeId)!.row })), total }
}
