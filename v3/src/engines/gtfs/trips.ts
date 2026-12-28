// The trips running on a date, and the stop times of a trip.
import { activeServices, addDays, DAY_TYPES, dateRange, dayType } from './calendar.ts'
import type { DayType } from './calendar.ts'
import { formatTime, parseTime } from './csv.ts'
import { NOT_FOR_RIDERS, type DayTrips, type Feed, type Stop, type Trip } from './feed.ts'

/** Limits a query to some transit routes; absent means all. */
export interface RouteOptions {
  routeIds?: string[] | null
}

export const routeFilter = ({ routeIds }: RouteOptions) => (routeIds ? new Set(routeIds) : null)

export const dayEntries = (feed: Feed, date: string): DayTrips => {
  const cached = feed.dayCache.get(date)
  if (cached) return cached
  const active = new Set(activeServices(feed, date))
  const { st } = feed
  const entries: DayTrips['entries'] = []
  const invalid: string[] = []
  for (const t of feed.trips) {
    if (!t.routeOk || t.ti < 0 || !active.has(t.serviceId)) continue
    const a = st.tripStart[t.ti]!
    const b = st.tripStart[t.ti + 1]!
    if (b <= a) continue
    const start = st.dep[a]!
    const end = st.arr[b - 1]!
    if (start < 0 || end < 0) {
      invalid.push(t.id)
      continue
    }
    const { routeId, directionId, blockId, serviceId, shapeId } = t
    const shared = { routeId, directionId, blockId, serviceId, shapeId }
    if (!t.freq) {
      entries.push({ ti: t.ti, off: 0, trip: { tripId: t.id, ...shared, start, end, generated: false, templateId: null, exactTimes: null } })
      continue
    }
    const dur = end - start
    const seen = new Set<string>()
    for (const w of t.freq) {
      for (let k = w.start; k < w.end; k += w.headway) {
        const tripId = `${t.id}@${formatTime(k)}`
        if (seen.has(tripId)) continue
        seen.add(tripId)
        entries.push({ ti: t.ti, off: k - start, trip: { tripId, ...shared, start: k, end: k + dur, generated: true, templateId: t.id, exactTimes: w.exact } })
      }
    }
  }
  entries.sort((p, q) => p.trip.start - q.trip.start || (p.trip.tripId < q.trip.tripId ? -1 : p.trip.tripId > q.trip.tripId ? 1 : 0))
  invalid.sort()
  const day = { date, entries, invalid }
  // Keep only a few dates: busiestDate walks a whole year and each entry list can be large.
  if (feed.dayCache.size >= 6) feed.dayCache.delete(feed.dayCache.keys().next().value!)
  feed.dayCache.set(date, day)
  return day
}

export const filteredEntries = (feed: Feed, date: string, opts: RouteOptions = {}) => {
  const day = dayEntries(feed, date)
  // Asked for one transit route after another, looking through every trip each time would take minutes.
  if (opts.routeIds?.length === 1) return byRoute(day).get(opts.routeIds[0]!) ?? []
  const f = routeFilter(opts)
  return f ? day.entries.filter((e) => f.has(e.trip.routeId)) : day.entries
}
const sorted = new WeakMap<DayTrips, Map<string, DayTrips['entries']>>()
function byRoute(day: DayTrips): Map<string, DayTrips['entries']> {
  let known = sorted.get(day)
  if (known) return known
  sorted.set(day, (known = new Map()))
  for (const entry of day.entries) {
    const own = known.get(entry.trip.routeId)
    if (own) own.push(entry)
    else known.set(entry.trip.routeId, [entry])
  }
  return known
}

export const tripsOnDate = (feed: Feed, date: string, opts: RouteOptions = {}): { date: string; trips: Trip[]; invalid: string[] } => {
  const { invalid } = dayEntries(feed, date)
  const f = routeFilter(opts)
  return {
    date,
    trips: filteredEntries(feed, date, opts).map((e) => e.trip),
    invalid: f ? invalid.filter((id) => f.has(feed.tripsById.get(id)!.routeId)) : [...invalid],
  }
}

/** The date of that day type with the most trips, null when none has any. */
export const busiestDate = (feed: Feed, type: DayType) => {
  const range = dateRange(feed)
  if (!range) return null
  let best: string | null = null
  let bestCount = -1
  const countBySet = new Map<string, number>()
  for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
    if (dayType(feed, d).dayType !== type) continue
    // Trip count depends only on which services run, so identical days share one expansion.
    const key = activeServices(feed, d).join('|')
    let count = countBySet.get(key)
    if (count === undefined) countBySet.set(key, (count = dayEntries(feed, d).entries.length))
    if (count > bestCount) {
      bestCount = count
      best = d
    }
  }
  return bestCount > 0 ? best : null
}

/**
 * Calendar days in the feed's range on which each day type and each route runs. Services are resolved once per date, with no
 * trip expansion, since a feed can cover a year.
 */
export const calendarDayCounts = (feed: Feed, opts: RouteOptions = {}) => {
  const f = routeFilter(opts)
  const range = dateRange(feed)
  const routeServices = new Map<string, Set<string>>()
  for (const t of feed.trips) {
    if (!t.routeOk || t.ti < 0 || (f && !f.has(t.routeId))) continue
    if (feed.st.tripStart[t.ti + 1]! <= feed.st.tripStart[t.ti]!) continue
    let services = routeServices.get(t.routeId)
    if (!services) routeServices.set(t.routeId, (services = new Set()))
    services.add(t.serviceId)
  }
  const routeIds = [...routeServices.keys()].sort()
  const zero = (): Record<DayType, number> => ({ weekday: 0, saturday: 0, sunday: 0 })
  const out = {
    start: null as string | null, end: null as string | null, days: 0, byType: zero(), perYear: zero(),
    routes: {} as Record<string, Record<DayType, number>>,
  }
  for (const id of routeIds) out.routes[id] = zero()
  if (!range) return out
  out.start = range.start
  out.end = range.end
  for (let d = range.start; d <= range.end; d = addDays(d, 1)) {
    out.days++
    const active = new Set(activeServices(feed, d))
    const type = dayType(feed, d).dayType
    let anyRun = false
    for (const id of routeIds) {
      if ([...routeServices.get(id)!].some((s) => active.has(s))) {
        out.routes[id]![type]++
        anyRun = true
      }
    }
    if (anyRun) out.byType[type]++
  }
  for (const type of DAY_TYPES) out.perYear[type] = out.days === 0 ? 0 : Math.round((out.byType[type] * 365) / out.days)
  return out
}

/** Great-circle meters. */
export const haversine = (lat1: number, lon1: number, lat2: number, lon2: number) => {
  const rad = Math.PI / 180
  const dLat = (lat2 - lat1) * rad
  const dLon = (lon2 - lon1) * rad
  const h = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) * Math.sin(dLon / 2)
  return 6371008.8 * 2 * Math.asin(Math.min(1, Math.sqrt(h)))
}

export type LocatedStop = Stop & { lat: number; lon: number }
export const hasCoords = (s: Stop | undefined): s is LocatedStop => !!s && s.lat !== null && s.lon !== null

export const stopAt = (feed: Feed, row: number) => feed.st.stopIds[feed.st.stop[row]!]!

export const tripStopIds = (feed: Feed, ti: number) => {
  const ids: string[] = []
  for (let r = feed.st.tripStart[ti]!; r < feed.st.tripStart[ti + 1]!; r++) ids.push(stopAt(feed, r))
  return ids
}

/** The rows of a trip where riders can get on or off. */
export const riderRows = ({ st }: Feed, ti: number): number[] => {
  const rows: number[] = []
  for (let row = st.tripStart[ti]!; row < st.tripStart[ti + 1]!; row++) if (st.not[row] !== NOT_FOR_RIDERS) rows.push(row)
  return rows
}

// Arrival and departure arrays for the rows of store trip `ti`, optionally with blank intermediate times filled by
// great-circle distance (never shape_dist_traveled) between the neighboring timed stops. Without blanks (the common case)
// these are zero-copy views of the store.
export const timesFor = (feed: Feed, ti: number, interpolate: boolean) => {
  const { st } = feed
  const a = st.tripStart[ti]!
  const b = st.tripStart[ti + 1]!
  const n = b - a
  const arr = st.arr.subarray(a, b)
  const dep = st.dep.subarray(a, b)
  const views = { arr: arr as ArrayLike<number>, dep: dep as ArrayLike<number>, interp: null as boolean[] | null, n, a }
  if (!interpolate || (!arr.some((t) => t < 0) && !dep.some((t) => t < 0))) return views
  const A = Array.from(arr)
  const D = Array.from(dep)
  const interp = new Array<boolean>(n).fill(false)
  let i = 0
  while (i < n) {
    if (D[i]! >= 0 && A[i]! >= 0) {
      i++
      continue
    }
    let j = i
    while (j < n && (A[j]! < 0 || D[j]! < 0)) j++
    // No timed neighbor on one side: leave blank.
    if (i === 0 || j >= n) {
      i = j
      continue
    }
    const points: LocatedStop[] = []
    let ok = true
    for (let k = i - 1; k <= j; k++) {
      const s = feed.stops.get(stopAt(feed, a + k))
      if (!hasCoords(s)) {
        ok = false
        break
      }
      points.push(s)
    }
    const cum = [0]
    let total = 0
    if (ok) {
      for (let k = 1; k < points.length; k++) {
        total += haversine(points[k - 1]!.lat, points[k - 1]!.lon, points[k]!.lat, points[k]!.lon)
        cum.push(total)
      }
    }
    const t0 = D[i - 1]!
    const t1 = A[j]!
    for (let k = i; k < j; k++) {
      const frac = ok && total > 0 ? cum[k - i + 1]! / total : (k - i + 1) / (j - i + 1)
      const t = Math.round(t0 + (t1 - t0) * frac)
      A[k] = t
      D[k] = t
      interp[k] = true
    }
    i = j
  }
  return { arr: A, dep: D, interp, n, a }
}

export interface TripStopTime {
  stopId: string
  seq: number
  arr: number
  dep: number
  /** -1 when the feed does not say. */
  timepoint: number
  interpolated: boolean
}

/** Stop times of a trip, including a generated "template@HH:MM:SS" run; empty for an unknown id. */
export const tripStopTimes = (feed: Feed, tripId: string, { interpolate = false }: { interpolate?: boolean } = {}): TripStopTime[] => {
  const { st } = feed
  const rec = feed.tripsById.get(tripId)
  let off = 0
  let ti: number
  if (rec) {
    ti = rec.ti
  } else {
    const at = tripId.lastIndexOf('@')
    if (at < 0) return []
    const base = feed.tripsById.get(tripId.substring(0, at))
    const when = parseTime(tripId.substring(at + 1))
    if (!base?.freq || when < 0 || base.ti < 0) return []
    ti = base.ti
    off = when - st.dep[st.tripStart[ti]!]!
  }
  if (ti < 0) return []
  const times = timesFor(feed, ti, interpolate)
  return Array.from({ length: times.n }, (_, i) => {
    const r = times.a + i
    const tp = st.tp[r]!
    const arr = times.arr[i]!
    const dep = times.dep[i]!
    return {
      stopId: stopAt(feed, r), seq: st.seq[r]!,
      arr: arr >= 0 ? arr + off : -1, dep: dep >= 0 ? dep + off : -1,
      timepoint: tp === 255 ? -1 : tp, interpolated: !!times.interp?.[i],
    }
  })
}
