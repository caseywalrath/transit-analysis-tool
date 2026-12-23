// The state of a feed as a whole: what it covers, and read-only checks for bad data.
import { addDays, DAY_TYPES, dateRange, isRealDate, utcDay } from './calendar.ts'
import type { DayType } from './calendar.ts'
import { field } from './csv.ts'
import type { Feed } from './feed.ts'
import { hasCoords, haversine, stopAt, tripsOnDate } from './trips.ts'

/** Agencies, the calendar window and days left in it, route and stop counts, and the trips of each sample date. */
export const feedOverview = (feed: Feed, { today, dates = {} }: { today?: string | null; dates?: Partial<Record<DayType, string | null>> } = {}) => {
  const agencies = (feed.tables['agency.txt']?.rows ?? []).map((row) => ({
    id: field(row, 'agency_id'), name: field(row, 'agency_name'), url: field(row, 'agency_url'), timezone: field(row, 'agency_timezone'),
  }))
  const range = dateRange(feed)
  let stops = 0
  let stations = 0
  for (const { locationType } of feed.stops.values()) {
    if (locationType === '' || locationType === '0') stops++
    else if (locationType === '1') stations++
  }
  return {
    agencies,
    range: range ? { ...range } : null,
    daysLeft: range && isRealDate(today) ? utcDay(range.end) - utcDay(today) : null,
    routes: feed.routes.size,
    stops,
    stations,
    trips: feed.trips.length,
    dayTypes: DAY_TYPES.flatMap((type) => {
      const date = dates[type]
      return typeof date === 'string' ? [{ type, date, trips: tripsOnDate(feed, date).trips.length }] : []
    }),
  }
}

export type Shapes = Record<string, [number, number][]>

export interface HealthOptions {
  today?: string | null
  /** [lon, lat] points by shape_id. */
  shapes?: Shapes | null
  maxExamples?: number
}

export type HealthCheckId = 'expiry' | 'shapes' | 'wheelchair' | 'speed' | 'shapeDistance' | 'times' | 'agency'

export interface HealthCheck {
  id: HealthCheckId
  /** "unknown" means the check could not run. */
  status: 'ok' | 'warning' | 'error' | 'unknown'
  count: number
  checked: number
  examples: Record<string, string | number>[]
}

const newCheck = (id: HealthCheckId, checked = 0): HealthCheck => ({ id, status: 'ok', count: 0, checked, examples: [] })

// Counts a finding and keeps the first few as examples.
const flag = (check: HealthCheck, max: number, example: () => HealthCheck['examples'][number]) => {
  check.count++
  if (check.examples.length < max) check.examples.push(example())
}

const settle = (check: HealthCheck, found: 'warning' | 'error' = 'warning') => {
  check.status = check.count > 0 ? found : 'ok'
  return check
}

const expiry = (feed: Feed, today: string | null | undefined, max: number): HealthCheck => {
  const unknown: HealthCheck = { ...newCheck('expiry'), status: 'unknown' }
  if (!isRealDate(today)) return unknown
  let end = (feed.tables['feed_info.txt']?.rows ?? []).map((row) => field(row, 'feed_end_date')).find(isRealDate)
  let source = 'feed_info'
  if (end === undefined) {
    const last = dateRange(feed)?.end
    if (isRealDate(last)) {
      end = last
      source = 'calendar'
    }
  }
  if (end === undefined) return unknown
  const daysLeft = utcDay(end) - utcDay(today)
  const state = end < today ? 'expired' : end < addDays(today, 7) ? '7days' : end < addDays(today, 30) ? '30days' : 'ok'
  return {
    id: 'expiry',
    status: state === 'expired' ? 'error' : state === 'ok' ? 'ok' : 'warning',
    count: state === 'ok' ? 0 : 1,
    checked: 1,
    examples: max >= 1 ? [{ endDate: end, source, daysLeft, state }] : [],
  }
}

// A blank shape_id never counts as having a shape, even if the shapes carry a "" key.
const hasShape = (shapes: Shapes, id: string) => id !== '' && Object.hasOwn(shapes, id)

const tripsWithoutShape = (feed: Feed, shapes: Shapes, max: number) => {
  const check = newCheck('shapes', feed.trips.length)
  for (const t of feed.trips) {
    if (!hasShape(shapes, t.shapeId)) flag(check, max, () => ({ tripId: t.id, routeId: t.routeId, shapeId: t.shapeId }))
  }
  return settle(check)
}

const wheelchair = (feed: Feed, max: number) => {
  const check = newCheck('wheelchair')
  for (const s of feed.stops.values()) {
    if (s.locationType !== '' && s.locationType !== '0') continue
    check.checked++
    let value: string | undefined = s.wheelchair
    if (value !== '1' && value !== '2' && s.parent !== '') value = feed.stops.get(s.parent)?.wheelchair ?? value
    if (value !== '1' && value !== '2') flag(check, max, () => ({ stopId: s.id }))
  }
  return settle(check)
}

// Highest plausible speed (km/h) between two stops for a GTFS route_type, from the MobilityData
// StopTimeTravelSpeedValidator table. A missing or unrecognized type gets the validator's 200 km/h default.
const maxKphForRouteType = (routeType: string) => {
  const t = parseInt(routeType, 10)
  if (t === 0) return 100
  if (t === 1 || t === 3 || t === 11 || t === 12) return 150
  if (t === 2) return 500
  if (t === 4) return 80
  if (t === 5) return 30
  if (t === 6 || t === 7) return 50
  return 200
}

// Frequency trips are checked once, on their template times.
const speed = (feed: Feed, max: number) => {
  const check = newCheck('speed')
  const { st } = feed
  for (const trip of feed.trips) {
    if (trip.ti < 0) continue
    const route = feed.routes.get(trip.routeId)
    const maxKph = maxKphForRouteType(route ? field(route, 'route_type') : '')
    const end = st.tripStart[trip.ti + 1]!
    for (let r = st.tripStart[trip.ti]!; r + 1 < end; r++) {
      const dep = st.dep[r]!
      const arr = st.arr[r + 1]!
      if (dep < 0 || arr < 0) continue
      const a = feed.stops.get(stopAt(feed, r))
      const b = feed.stops.get(stopAt(feed, r + 1))
      if (!hasCoords(a) || !hasCoords(b)) continue
      check.checked++
      // Times given to the whole minute may be rounded, so the true gap can be up to a minute longer than it looks. A gap of
      // zero or less is the same rounding at work, so it is taken as one minute.
      let sec = arr - dep
      if (sec <= 0) sec = 60
      else if (arr % 60 === 0 && dep % 60 === 0) sec += 60
      const kph = ((haversine(a.lat, a.lon, b.lat, b.lon) / 1000) * 3600) / sec
      if (kph <= maxKph) continue
      flag(check, max, () => ({ tripId: trip.id, routeId: trip.routeId, fromStopId: a.id, toStopId: b.id, kph: Math.round(kph * 10) / 10, maxKph }))
    }
  }
  return settle(check)
}

// Meters from point p to segment a-b, each [lon, lat], on a plane centered on p: accurate at the scale of a stop and its
// shape. A zero-length segment is measured as a point.
const metersToSegment = (p: [number, number], a: [number, number], b: [number, number]) => {
  const R = 6371008.8
  const k = Math.PI / 180
  const kx = Math.cos(p[1] * k) * R * k
  const ky = R * k
  const ax = (a[0] - p[0]) * kx
  const ay = (a[1] - p[1]) * ky
  const dx = (b[0] - a[0]) * kx
  const dy = (b[1] - a[1]) * ky
  const len2 = dx * dx + dy * dy
  let t = len2 > 0 ? -(ax * dx + ay * dy) / len2 : 0
  if (t < 0) t = 0
  else if (t > 1) t = 1
  const x = ax + t * dx
  const y = ay + t * dy
  return Math.sqrt(x * x + y * y)
}

// Bad points are dropped, so bad shape data reads as "no points" rather than throwing.
const shapePoints = (shapes: Shapes, id: string): [number, number][] => {
  const raw: unknown = shapes[id]
  return Array.isArray(raw) ? raw.filter((p) => p && Number.isFinite(p[0]) && Number.isFinite(p[1])) : []
}

const shapeDistance = (feed: Feed, shapes: Shapes, max: number): HealthCheck => {
  const check = newCheck('shapeDistance')
  if (Object.keys(shapes).length === 0) return { ...check, status: 'unknown' }
  const { st } = feed
  const seen = new Set<string>()
  const pointsById = new Map<string, [number, number][]>()
  for (const { ti, shapeId } of feed.trips) {
    if (ti < 0 || !hasShape(shapes, shapeId)) continue
    let points = pointsById.get(shapeId)
    if (!points) pointsById.set(shapeId, (points = shapePoints(shapes, shapeId)))
    if (points.length === 0) continue
    for (let r = st.tripStart[ti]!; r < st.tripStart[ti + 1]!; r++) {
      const stopId = stopAt(feed, r)
      const key = `${shapeId}\u0001${stopId}`
      if (seen.has(key)) continue
      const stop = feed.stops.get(stopId)
      if (!hasCoords(stop)) continue
      seen.add(key)
      check.checked++
      const p: [number, number] = [stop.lon, stop.lat]
      let d = metersToSegment(p, points[0]!, points[0]!)
      for (let j = 0; j + 1 < points.length; j++) {
        const dj = metersToSegment(p, points[j]!, points[j + 1]!)
        if (dj < d) d = dj
      }
      if (d > 100) flag(check, max, () => ({ stopId, shapeId, meters: Math.round(d) }))
    }
  }
  return settle(check)
}

const backwardTimes = (feed: Feed, max: number) => {
  const check = newCheck('times')
  const { st } = feed
  for (const trip of feed.trips) {
    if (trip.ti < 0) continue
    check.checked++
    let prevDep = -1
    for (let r = st.tripStart[trip.ti]!; r < st.tripStart[trip.ti + 1]!; r++) {
      const arr = st.arr[r]!
      if (arr >= 0 && prevDep >= 0 && arr < prevDep) flag(check, max, () => ({ tripId: trip.id, stopSequence: st.seq[r]!, stopId: stopAt(feed, r) }))
      if (st.dep[r]! >= 0) prevDep = st.dep[r]!
    }
  }
  return settle(check, 'error')
}

// A missing agency_id is an error only when there are several agencies to tell apart.
const routesWithoutAgency = (feed: Feed, max: number) => {
  const check = newCheck('agency')
  for (const [routeId, row] of feed.routes) {
    check.checked++
    if (field(row, 'agency_id') === '') flag(check, max, () => ({ routeId }))
  }
  return settle(check, (feed.tables['agency.txt']?.rows.length ?? 0) > 1 ? 'error' : 'warning')
}

export type FeedProblem = 'unknownRoute' | 'unknownStop' | 'unreadable' | 'backward' | 'tooFast' | 'noPath'
/** What makes figures or the map wrong, with how many trips or stop times it concerns. */
export function feedProblems(feed: Feed): { problem: FeedProblem; count: number }[] {
  const { problems, st, trips, shapes } = feed
  const all: { problem: FeedProblem; count: number }[] = [
    { problem: 'unknownRoute', count: problems.tripsUnknownRoute },
    { problem: 'unknownStop', count: problems.stopTimesUnknownStop },
    { problem: 'unreadable', count: st.badRows + st.badTimes },
    { problem: 'backward', count: backwardTimes(feed, 0).count },
    { problem: 'tooFast', count: speed(feed, 0).count },
    { problem: 'noPath', count: trips.filter(({ shapeId }) => !shapes.has(shapeId)).length },
  ]
  return all.filter(({ count }) => count)
}

/** Seven checks in a fixed order. A bad item is skipped, never thrown on. */
export const feedHealth = (feed: Feed, { today, shapes, maxExamples }: HealthOptions = {}) => {
  const max = Number.isFinite(maxExamples) && maxExamples! >= 0 ? Math.floor(maxExamples!) : 5
  const shapeSet = shapes ?? {}
  return {
    checks: [
      expiry(feed, today, max),
      tripsWithoutShape(feed, shapeSet, max),
      wheelchair(feed, max),
      speed(feed, max),
      shapeDistance(feed, shapeSet, max),
      backwardTimes(feed, max),
      routesWithoutAgency(feed, max),
    ],
  }
}
