import assert from 'node:assert/strict'
import { test } from 'node:test'
import { drawingOf } from '../src/data/feeds.ts'
import { byBoarding, waysIn } from '../src/engines/gtfs/copy.ts'
import { feedFigures, linesIn, wayPath } from '../src/engines/gtfs/figures.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import { buildNetwork, stopFigures } from '../src/engines/gtfs/network.ts'
import { waitsAt } from '../src/engines/gtfs/waits.ts'
import { prepare, route } from '../src/engines/raptor.ts'
import { stopRows } from '../src/engines/transitLines.ts'
import { reversed, tripOf } from '../src/engines/trips.ts'

/**
 * Transit route X from A to E, hourly. Drivers change at B, where riders can do nothing. At C they can only get off, at D only get on.
 * Transit route Y passes C and D too, without any restriction.
 */
const HOURS = [6, 7, 8, 9]
const rows = HOURS.flatMap((hour) => [
  ...[['A', 0, '0', '1'], ['B', 10, '1', '1'], ['C', 20, '1', '0'], ['D', 30, '0', '1'], ['E', 40, '1', '']].map(([stop, minute, on, off], i) => [`x${hour}`, `${hour}:${String(minute).padStart(2, '0')}:00`, stop, i + 1, on, off]),
  ...[['C', 25], ['D', 35], ['F', 50]].map(([stop, minute], i) => [`y${hour}`, `${hour}:${minute}:00`, stop, i + 1, '2', '3']),
])
const texts = (times = rows) => ({
  'agency.txt': 'agency_id,agency_name,agency_url,agency_timezone\n1,Test,https://example.org,America/Denver',
  'stops.txt': ['stop_id,stop_name,stop_lat,stop_lon', ...['A', 'B', 'C', 'D', 'E', 'F'].map((id, i) => `${id},${id},${39.7 + (id === 'B' ? 0.01 : 0)},${-105 + i * 0.02}`)].join('\n'),
  'routes.txt': 'route_id,route_short_name,route_type\nX,X,3\nY,Y,3',
  'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20261231',
  'trips.txt': ['route_id,service_id,trip_id,direction_id', ...HOURS.flatMap((hour) => [`X,wk,x${hour},0`, `Y,wk,y${hour},0`])].join('\n'),
  'stop_times.txt': ['trip_id,arrival_time,stop_id,stop_sequence,pickup_type,drop_off_type', ...times.map((row) => row.join())].join('\n'),
})
const feed = feedFromTexts(texts())
const [date, dates] = ['20260105', { weekday: '20260105', saturday: null, sunday: null }]
const networkOf = (routeIds: string[] | null) => buildNetwork({ feeds: [{ key: 'f', feed, date, routeIds }], drawn: [], day: 'weekday' })

test('riders get on and off only where the feed lets them, and the vehicle keeps its times', () => {
  const network = networkOf(['X'])
  assert.deepEqual(network.stops.map(({ name }) => name), ['A', 'C', 'D', 'E'])
  const [a, c, d, e] = [0, 1, 2, 3] as const
  const prepared = prepare(network)
  const reach = (from: number) => [...route(prepared, [{ stop: from, sec: 0 }], [], 7 * 3600).arrival].map((time) => (time < Infinity ? time / 60 - 420 : null))
  // From A not to D, where nobody can get off. At C nobody gets on.
  assert.deepEqual([reach(a), reach(c), reach(d)], [[0, 20, null, 40], [null, 0, null, null], [null, null, 0, 40]])
  const found = tripOf(prepared, [{ stop: a, sec: 0 }, { stop: c, sec: 0 }], [{ stop: e, sec: 0 }], [], 7 * 3600)!
  assert.deepEqual([found.steps[0]!.on, found.ride / 60], [0, 40])
  assert.equal(tripOf(prepared, [{ stop: a, sec: 0 }], [{ stop: d, sec: 0 }], [], 7 * 3600), null)
  // Backward from E at 8:00, riders come from D and A.
  const back = route(prepare(reversed(network, 8 * 3600)), [{ stop: e, sec: 0 }], [], 0).arrival
  assert.deepEqual([...back].map((time) => time < Infinity), [true, false, true, true])
  assert.deepEqual(stopFigures(network).map(({ stop, trips }) => [stop, trips]), [[a, 4], [d, 4]])
})

test('a transfer needs one to get off and another to get on', () => {
  const network = networkOf(null)
  const at = (name: string) => network.stops.findIndex((stop) => stop.name === name)
  const pairs = (name: string) => waitsAt(network, [at(name)]).map(({ from, to }) => `${from.route} ${to.route}`)
  // Values of 2 and 3 are no restriction.
  assert.deepEqual([pairs('C'), pairs('D')], [['f:X f:Y'], ['f:Y f:X']])
})

test('stops for the vehicle alone are no stops of the transit route, and its path still passes them', async () => {
  const ways = waysIn(feed, 'X', dates)
  const way = ways[0]![0]!
  assert.deepEqual(way.stopIds, ['A', 'C', 'D', 'E'])
  assert.equal(wayPath(feed, way).length, 5)
  assert.equal(way.days.weekday[0]!.end - way.days.weekday[0]!.start, 40 * 60)
  const [line, ...others] = linesIn(feed, 'X', ways, 'weekday', [0], true)
  assert.equal(others.length, 0)
  assert.deepEqual([line!.after, [...line!.closed!]], [[0, 20, 30, 40], ['C']])
  const { stops } = stopRows([line!], { parts: [0], closeFt: 0, feet: () => 1000, isStation: () => false })
  assert.deepEqual(stops.map(({ id, trips, every, routes }) => [id, trips, every, routes.length]), [['A', 4, 60, 1], ['C', 0, null, 1], ['D', 4, 60, 1], ['E', 0, 60, 1]])
  const figures = await feedFigures(feed, dates, [0], 0)
  assert.deepEqual(['A', 'B', 'C', 'D', 'E'].map((id) => figures.stops[id]!.weekday), [4, 0, 4, 8, 0])
  assert.deepEqual((await drawingOf(feed, { pause: async () => {} })).stops.map(({ id }) => id).sort(), ['A', 'C', 'D', 'E', 'F'])
})

test('one stop can be restricted on some trips only', () => {
  // C is as any other stop at 6, and no stop at all at 9.
  const some = feedFromTexts(texts(rows.map((row) => (row[2] !== 'C' ? row : row[0] === 'x6' ? [...row.slice(0, 4), '', ''] : row[0] === 'x9' ? [...row.slice(0, 4), '1', '1'] : row))))
  const [ways] = waysIn(some, 'X', dates)
  assert.deepEqual(ways!.map(({ stopIds, days }) => [stopIds.join(''), days.weekday.length]), [['ACDE', 3], ['ADE', 1]])
  assert.deepEqual(byBoarding(some, ways![0]!.days.weekday).map(({ trips, closed }) => [trips.length, [...closed ?? []].join()]), [[1, ''], [2, 'C']])
})
