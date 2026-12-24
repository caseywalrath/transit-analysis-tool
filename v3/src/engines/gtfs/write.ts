// Drawn transit routes as the text files of a GTFS feed. Every trip is written out: some programs that read feeds do not know
// frequencies.
import type { LngLat } from '../paths.ts'
import { DAY_TYPES, type DayType } from '../schedule.ts'
import { formatTime } from './csv.ts'
import { drawnTrips, type DrawnPattern } from './drawn.ts'

export interface Agency { name: string; url: string; timezone: string }
export interface RouteOut {
  number: string
  name: string
  /** route_type. */
  type: number
  color: string
  patterns: (DrawnPattern & { path: readonly LngLat[] })[]
}
export interface StopOut { id: string; name: string; code: string; at: LngLat }
export interface FeedOut {
  agency: Agency
  /** YYYYMMDD. */
  start: string
  end: string
  routes: readonly RouteOut[]
  stops: readonly StopOut[]
}

const SERVICES: Record<DayType, { id: string; days: string }> = {
  weekday: { id: 'WK', days: '1,1,1,1,1,0,0' },
  saturday: { id: 'SA', days: '0,0,0,0,0,1,0' },
  sunday: { id: 'SU', days: '0,0,0,0,0,0,1' },
}
const quoted = (value: string | number) => (/[",\r\n]/.test(String(value)) ? `"${String(value).replaceAll('"', '""')}"` : String(value))
const table = (header: string, rows: readonly (readonly (string | number)[])[]) => [header, ...rows.map((row) => row.map(quoted).join(','))].join('\n') + '\n'

/** An id that reads like the thing it is for, and is not taken. */
function idFor(text: string, taken: Set<string>): string {
  const base = text.trim().replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '') || '1'
  let id = base
  for (let n = 2; taken.has(id); n++) id = `${base}-${n}`
  taken.add(id)
  return id
}
/** Black or white, whichever can be read on the color. */
const textOn = (hex: string) => {
  const [r, g, b] = [0, 2, 4].map((at) => parseInt(hex.slice(at, at + 2), 16)) as [number, number, number]
  return 0.299 * r + 0.587 * g + 0.114 * b < 140 ? 'FFFFFF' : '000000'
}

/** The `route_id` that each transit route gets, in their order. */
export function routeIdsOf(routes: readonly Pick<RouteOut, 'number' | 'name'>[]): string[] {
  const taken = new Set<string>()
  return routes.map(({ number, name }) => idFor(number || name, taken))
}

/** Null when no trip has two stops to run between. Stops that no trip uses are left out, as are transit routes without trips. */
export function gtfsFiles({ agency, start, end, routes, stops }: FeedOut): Record<string, string> | null {
  const [routeIds, stopIds] = [routeIdsOf(routes), new Map<string, string>()]
  const places = new Map(stops.map((stop) => [stop.id, stop]))
  const takenStops = new Set<string>()
  const idOf = (id: string) => {
    let written = stopIds.get(id)
    if (!written) stopIds.set(id, (written = idFor(places.get(id)!.code || id, takenStops)))
    return written
  }
  const out = { routes: [] as (string | number)[][], trips: [] as string[][], times: [] as (string | number)[][], shapes: [] as (string | number)[][] }
  const used = new Set<DayType>()

  for (const [at, { number, name, type, color, patterns }] of routes.entries()) {
    const placed = patterns.map((pattern) => ({ ...pattern, stops: pattern.stops.filter(({ id }) => places.has(id)) }))
    const days = DAY_TYPES.map((day) => ({ day, trips: placed.map((pattern) => drawnTrips('', [pattern], day)) }))
    if (!days.some(({ trips }) => trips.flat().length)) continue
    const routeId = routeIds[at]!
    const [, hex = ''] = /^#?([0-9A-F]{6})$/.exec(color.toUpperCase()) ?? []
    out.routes.push([routeId, 'A1', number, name || (number ? '' : routeId), type, hex, hex && textOn(hex)])
    const shapeIds = placed.map(({ path }, i) => {
      const points = path.filter(([x, y], k) => !k || x !== path[k - 1]![0] || y !== path[k - 1]![1])
      if (points.length < 2 || !days.some(({ trips }) => trips[i]!.length)) return ''
      const id = `${routeId}-${i + 1}`
      points.forEach(([lng, lat], k) => out.shapes.push([id, lat.toFixed(6), lng.toFixed(6), k + 1]))
      return id
    })
    for (const { day, trips } of days) trips.forEach((own, i) => own.forEach((trip, n) => {
      used.add(day)
      const id = `${routeId}-${i + 1}-${SERVICES[day].id}-${n + 1}`
      out.trips.push([routeId, SERVICES[day].id, id, places.get(trip.stops.at(-1)!)!.name, trip.directionId, shapeIds[i]!])
      trip.stops.forEach((stop, k) => out.times.push([id, formatTime(trip.arr[k]!), formatTime(trip.dep[k]!), idOf(stop), k + 1, k && k < trip.stops.length - 1 ? 0 : 1]))
    }))
  }
  if (!out.trips.length) return null

  const codes = [...stopIds].some(([id]) => places.get(id)!.code)
  const written = [...stopIds].map(([id, stopId], i) => {
    const { name, code, at: [lng, lat] } = places.get(id)!
    return [stopId, ...(codes ? [code] : []), name || `Stop ${i + 1}`, lat.toFixed(6), lng.toFixed(6)]
  })
  return {
    'agency.txt': table('agency_id,agency_name,agency_url,agency_timezone', [['A1', agency.name, agency.url, agency.timezone]]),
    'stops.txt': table(`stop_id,${codes ? 'stop_code,' : ''}stop_name,stop_lat,stop_lon`, written),
    'routes.txt': table('route_id,agency_id,route_short_name,route_long_name,route_type,route_color,route_text_color', out.routes),
    'trips.txt': table('route_id,service_id,trip_id,trip_headsign,direction_id,shape_id', out.trips),
    'stop_times.txt': table('trip_id,arrival_time,departure_time,stop_id,stop_sequence,timepoint', out.times),
    'calendar.txt': table('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date',
      DAY_TYPES.filter((day) => used.has(day)).map((day) => [SERVICES[day].id, ...SERVICES[day].days.split(','), start, end])),
    ...(out.shapes.length && { 'shapes.txt': table('shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', out.shapes) }),
    'feed_info.txt': table('feed_publisher_name,feed_publisher_url,feed_lang,feed_start_date,feed_end_date', [[agency.name, agency.url, 'en', start, end]]),
  }
}
