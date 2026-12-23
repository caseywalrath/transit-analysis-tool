// A made-up timetable for central Denver, small enough to count by hand.
import { strToU8, zipSync } from 'fflate'

const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`
/** Every so many minutes from one time up to another, in hours. */
const every = (minutes: number, from: number, to: number) => Array.from({ length: Math.ceil(((to - from) * 60) / minutes) }, (_, i) => from * 60 + i * minutes)

type Stop = [id: string, code: string, name: string, lng: number, lat: number]
const STOPS: Stop[] = [
  ['b1', '101', 'Broadway & 38th', -104.9875, 39.76], ['b2', '102', 'Broadway & 17th', -104.9875, 39.7452], ['b3', '103', 'Broadway & Colfax', -104.9875, 39.7402],
  ['b4', '104', 'Broadway & 6th', -104.9875, 39.7256], ['b5', '105', 'Broadway & Alameda', -104.9875, 39.7111],
  ['c1', '201', 'Colfax & Federal', -105.0251, 39.7402], ['c2', '202', 'Colfax & Broadway', -104.987, 39.7402], ['c3', '203', 'Colfax & Grant', -104.985, 39.7402], ['c4', '204', 'Colfax & York', -104.9598, 39.7402],
  ['r1', '301', 'Union Station', -105.0002, 39.7527], ['r2', '302', 'Broadway Station', -104.9875, 39.7015],
]
/** Minutes from the first stop. */
const AFTER: Record<string, number> = { b1: 0, b2: 6, b3: 8, b4: 14, b5: 20, c1: 0, c2: 12, c3: 13, c4: 20, r1: 0, r2: 10 }
interface Line { id: string; number: string; name: string; type: number; color: string; stops: string[]; minutes: number; days: Record<string, number[]> }
const LINES: Line[] = [
  { id: 'BR', number: '1', name: 'Broadway', type: 3, color: 'C0562F', stops: ['b1', 'b2', 'b3', 'b4', 'b5'], minutes: 20, days: { wk: [...every(15, 6, 9), ...every(30, 9, 18), ...every(60, 18, 22)], sa: every(60, 8, 20) } },
  { id: 'CX', number: '2', name: 'Colfax', type: 3, color: '1F6FB2', stops: ['c1', 'c2', 'c3', 'c4'], minutes: 20, days: { wk: every(20, 6, 22), sa: every(20, 6, 22), su: every(20, 6, 22) } },
  { id: 'RL', number: 'R', name: 'Rail', type: 0, color: '2F855A', stops: ['r1', 'r2'], minutes: 10, days: { wk: every(10, 5, 24) } },
]
/** Trips a day, both ways. */
export const TRIPS = { BR: { weekday: 68, saturday: 24, sunday: 0 }, CX: { weekday: 96, saturday: 96, sunday: 96 }, RL: { weekday: 228, saturday: 0, sunday: 0 } }

const table = (header: string, rows: (string | number)[][]) => [header, ...rows.map((row) => row.join(','))].join('\n')
/** `only` is some of its transit routes. */
export function timetable({ agency = 'City Transit', only }: { agency?: string; only?: string[] } = {}): Record<string, string> {
  const lines = LINES.filter(({ id }) => !only || only.includes(id))
  const trips = lines.flatMap((line) => [0, 1].flatMap((way) => Object.entries(line.days).flatMap(([service, starts]) => starts.map((start, i) => ({
    line, way, service, id: `${line.id}-${way}-${service}-${i}`,
    times: (way ? line.stops.toReversed() : line.stops).map((stop) => ({ stop, at: start + (way ? line.minutes - AFTER[stop]! : AFTER[stop]!) })),
  })))))
  return {
    'agency.txt': table('agency_id,agency_name,agency_url,agency_timezone', [['A', agency, 'https://example.org', 'America/Denver']]),
    'stops.txt': table('stop_id,stop_code,stop_name,stop_lat,stop_lon', STOPS.filter(([id]) => lines.some(({ stops }) => stops.includes(id))).map(([id, code, name, lng, lat]) => [id, code, name, lat, lng])),
    'routes.txt': table('route_id,route_short_name,route_long_name,route_type,route_color', lines.map(({ id, number, name, type, color }) => [id, number, name, type, color])),
    'calendar.txt': table('service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date', [['wk', 1, 1, 1, 1, 1, 0, 0], ['sa', 0, 0, 0, 0, 0, 1, 0], ['su', 0, 0, 0, 0, 0, 0, 1]].map((row) => [...row, '20260101', '20261231'])),
    'trips.txt': table('route_id,service_id,trip_id,direction_id', trips.map(({ line, way, service, id }) => [line.id, service, id, way])),
    'stop_times.txt': table('trip_id,arrival_time,departure_time,stop_id,stop_sequence', trips.flatMap(({ id, times }) => times.map(({ stop, at }, i) => [id, clock(at), clock(at), stop, i + 1]))),
  }
}
export const zipped = (texts: Record<string, string>): Uint8Array<ArrayBuffer> => zipSync(Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, strToU8(text)]))) as Uint8Array<ArrayBuffer>
