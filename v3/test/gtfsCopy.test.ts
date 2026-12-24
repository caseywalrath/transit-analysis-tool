import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { test } from 'node:test'
import { bandsOf, copyPlan, hoursOf, type Dates } from '../src/engines/gtfs/copy.ts'
import { routePaths } from '../src/engines/gtfs/drawing.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import { busiestDate, tripsOnDate } from '../src/engines/gtfs/trips.ts'
import { simplify, type LngLat } from '../src/engines/paths.ts'
import { bandsOn, DAY_END, DAY_START, DAY_TYPES, tripsOn } from '../src/engines/schedule.ts'

const PARTS = [0, 360, 540, 900, 1080, 1260]
const every = (from: number, to: number, step: number) => Array.from({ length: Math.ceil((to - from) / step) }, (_, i) => (from + i * step) * 60)

test('regular departures become one period', () => {
  assert.deepEqual(bandsOf(every(300, 1320, 15), PARTS), [{ from: 300, to: 1310, everyMin: 15 }])
  assert.deepEqual(bandsOf([], PARTS), [])
})
test('each part of the day has its own frequency', () => {
  const bands = bandsOf([...every(360, 540, 10), ...every(540, 900, 30), ...every(900, 1080, 10)], PARTS)
  assert.deepEqual(bands, [{ from: 360, to: 540, everyMin: 10 }, { from: 540, to: 900, everyMin: 30 }, { from: 900, to: 1075, everyMin: 10 }])
})
test('trips that run evenly keep their frequency, whatever the parts of the day are', () => {
  // From 4:52 to 9:00 there are five trips an hour apart, which would be one every 50 minutes to fill the time.
  const times = [...every(292, 540, 60), ...every(550, 900, 20)]
  assert.deepEqual(bandsOf(times, PARTS).map(({ everyMin }) => everyMin), [60, 20])
  assert.equal(tripsOn(bandsOf(times, PARTS)), times.length)
  // Every seven and a half minutes, in whole minutes.
  assert.deepEqual(bandsOf([360, 368, 375, 383, 390, 398].map((minutes) => minutes * 60), PARTS), [{ from: 360, to: 400, everyMin: 7.5 }])
  // One trip is well off.
  assert.notEqual(bandsOf([540, 555, 570, 592, 600].map((minutes) => minutes * 60), PARTS)[0]!.everyMin, 15.5)
})
test('a single trip in a part of the day belongs to the period it keeps time with', () => {
  assert.deepEqual(bandsOf(every(480, 1200, 60), PARTS), [{ from: 480, to: 1145, everyMin: 60 }])
  assert.deepEqual(bandsOf([...every(540, 900, 30), 1000 * 60], PARTS).map(({ from, to }) => [from, to]), [[540, 875], [1000, 1005]])
  assert.deepEqual(bandsOf([...every(540, 900, 30), 910 * 60], PARTS).map(({ from, to }) => [from, to]), [[540, 915]])
})
test('a long break is not slow service', () => {
  const at = (...hours: number[]) => hours.map((hour) => hour * 3600)
  assert.deepEqual(bandsOf(at(6, 6.5, 7, 7.5, 8, 8.5, 9.1, 15.2, 15.7, 16.2, 16.7), PARTS).map(({ from, to }) => [from, to]), [[360, 550], [910, 1005]])
  assert.deepEqual(bandsOf(at(8.5, 9.5, 10.5, 15.5), PARTS), [{ from: 510, to: 635, everyMin: 60 }, { from: 930, to: 935, everyMin: 5 }])
  assert.equal(bandsOf(every(480, 1200, 120), PARTS).length, 1, 'every two hours is not a break')
})
test('hours are shown with the usual time between trips', () => {
  const short = every(260, 366, 15)
  assert.deepEqual(hoursOf([...every(340, 1410, 15), ...short], PARTS), [{ from: 260, to: 1410, everyMin: 15 }])
  assert.deepEqual(hoursOf([...every(600, 840, 30), ...every(605, 840, 30)], PARTS), [{ from: 600, to: 820, everyMin: 14 }], 'pairs')
})
test('trips after midnight stay at the end of the day, and those far apart stay apart', () => {
  assert.deepEqual(bandsOf([1500 * 60], PARTS), [{ from: 1500, to: 1505, everyMin: 5 }])
  assert.deepEqual(bandsOf([30 * 60], PARTS), [{ from: 1470, to: 1475, everyMin: 5 }], 'half past midnight is late, not early')
  assert.equal(tripsOn(bandsOf([200, 1600].map((minutes) => minutes * 60), [0])), 2)
})
test('periods make as many trips as there are departures, whatever those are', () => {
  let x = 7
  const next = () => (x = (x * 48271) % 2147483647) / 2147483647
  for (let round = 0; round < 3000; round++) {
    const departures = Array.from({ length: Math.floor(next() * (round % 3 ? 12 : 120)) }, () => Math.floor(next() * 1700) * 60 + (round % 2 ? 0 : Math.floor(next() * 60)))
    const parts = round % 5 ? PARTS : [Math.floor(next() * 1400), Math.floor(next() * 1400)]
    const bands = bandsOf(departures, parts)
    assert.equal(tripsOn(bands), departures.length, JSON.stringify({ departures, parts, bands }))
    bands.forEach(({ from, to, everyMin }, i) => assert.ok(from >= (bands[i - 1]?.to ?? DAY_START) && to > from && to <= DAY_END && everyMin > 0 && everyMin <= 240, JSON.stringify({ parts, bands })))
  }
})

const dir = new URL('../../test/fixtures/gtfs/mini/', import.meta.url)
const mini = feedFromTexts(Object.fromEntries(readdirSync(dir).filter((name) => name.endsWith('.txt')).map((name) => [name, readFileSync(new URL(name, dir), 'utf8')])))
const dates = Object.fromEntries(DAY_TYPES.map((day) => [day, busiestDate(mini, day)])) as Dates
for (const id of mini.routes.keys()) {
  test(`a copy of ${id} has the timetable's trips`, () => {
    const { directions, drawings, stops } = copyPlan(mini, id, dates, PARTS)
    const patterns = directions.flat()
    for (const day of DAY_TYPES) {
      const trips = dates[day] ? tripsOnDate(mini, dates[day], { routeIds: [id] }).trips.length : 0
      assert.equal(patterns.reduce((sum, { schedule }) => sum + tripsOn(bandsOn(schedule, day)), 0), trips, day)
    }
    const known = new Set(stops.map((stop) => stop.id))
    for (const { drawing, stopIds, runMinutes } of patterns) assert.ok(drawings[drawing]!.length > 1 && runMinutes > 0 && stopIds.every((stop) => known.has(stop)))
  })
}

// Two ways without direction_id, a short turn on its own shape, and a Sunday like the Saturday.
const stop = (id: string, lng: number) => `${id},Stop ${id},39.7,${lng}`
const trip = (id: string, service: string, shape: string, start: number, stops: string[]) => ({ row: `r,${service},${id},${shape}`, times: stops.map((one, i) => `${id},${clock(start + 5 * i)},${clock(start + 5 * i)},${one},${i}`) })
const clock = (minutes: number) => `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00`
const trips = [
  ...[360, 390, 420, 450].map((start, i) => trip(`out${i}`, 'wk', 'long', start, ['a', 'b', 'c', 'd'])), ...[365, 395].map((start, i) => trip(`back${i}`, 'wk', 'back', start, ['d', 'c', 'b', 'a'])),
  trip('short', 'wk', 'part', 405, ['b', 'c', 'd']), trip('sat', 'sa', 'long', 600, ['a', 'b', 'c', 'd']), trip('sun', 'su', 'long', 600, ['a', 'b', 'c', 'd']),
]
const small = feedFromTexts({
  'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nr,7,Main,3',
  'stops.txt': ['stop_id,stop_name,stop_lat,stop_lon', stop('a', -105), stop('b', -104.99), stop('c', -104.98), stop('d', -104.97)].join('\n'),
  'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20260131\nsa,0,0,0,0,0,1,0,20260101,20260131\nsu,0,0,0,0,0,0,1,20260101,20260131',
  'trips.txt': ['route_id,service_id,trip_id,shape_id', ...trips.map(({ row }) => row)].join('\n'),
  'stop_times.txt': ['trip_id,arrival_time,departure_time,stop_id,stop_sequence', ...trips.flatMap(({ times }) => times)].join('\n'),
  'shapes.txt': ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence',
    ...[-105, -104.985, -104.97].map((lng, i) => `long,39.7,${lng},${i + 1}`), ...[-104.97, -104.985, -105].map((lng, i) => `back,39.7,${lng},${i + 1}`), ...[-104.99, -104.97].map((lng, i) => `part,39.7,${lng},${i + 1}`)].join('\n'),
})
test('ways are told apart by where they end, and a short turn is part of the longer path', () => {
  const { directions: [out, back], drawings } = copyPlan(small, 'r', { weekday: '20260105', saturday: '20260103', sunday: '20260104' }, PARTS)
  assert.deepEqual(out!.map(({ stopIds, from, to }) => [stopIds.join(''), from, to]), [['abcd', undefined, undefined], ['bcd', 'b', undefined]])
  assert.deepEqual(back!.map(({ stopIds }) => stopIds.join('')), ['dcba'])
  assert.equal(drawings.length, 2)
  assert.equal(out![0]!.schedule.sunday, 'saturday')
  assert.equal(out![1]!.schedule.saturday, 'none')
  assert.equal(out![0]!.runMinutes, 15)
})

test('a short turn with the shape of the longer trips ends where it ends', () => {
  const one = (id: string, stops: string[], start: number) => ({ row: `r,wk,${id},S`, times: stops.map((name, i) => `${id},${clock(start + i * 5)},${clock(start + i * 5)},${name},${i + 1}`) })
  const same = [one('x', ['a', 'b', 'c', 'd'], 360), one('y', ['a', 'b', 'c', 'd'], 420), one('z', ['a', 'b', 'c'], 390)]
  const feed = feedFromTexts({
    'routes.txt': 'route_id,route_short_name,route_long_name,route_type\nr,7,Main,3',
    'stops.txt': ['stop_id,stop_name,stop_lat,stop_lon', stop('a', -105), stop('b', -104.99), stop('c', -104.98), stop('d', -104.97)].join('\n'),
    'calendar.txt': 'service_id,monday,tuesday,wednesday,thursday,friday,saturday,sunday,start_date,end_date\nwk,1,1,1,1,1,0,0,20260101,20260131',
    'trips.txt': ['route_id,service_id,trip_id,shape_id', ...same.map(({ row }) => row)].join('\n'),
    'stop_times.txt': ['trip_id,arrival_time,departure_time,stop_id,stop_sequence', ...same.flatMap(({ times }) => times)].join('\n'),
    'shapes.txt': ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', ...[-105, -104.985, -104.97].map((lng, i) => `S,39.7,${lng},${i + 1}`)].join('\n'),
  })
  const plan = copyPlan(feed, 'r', { weekday: '20260105', saturday: null, sunday: null }, PARTS)
  assert.deepEqual(plan.directions.flat().map(({ stopIds, from, to, runMinutes }) => [stopIds.join(''), from, to, runMinutes]).sort(), [['abc', undefined, 'c', 10], ['abcd', undefined, undefined, 15]])
  assert.equal(plan.drawings.length, 1)
})

test('a transit route is drawn once where its paths overlap', async () => {
  const paths = (await routePaths(small)).get('r')!
  assert.equal(paths.length, 1)
})
test('a simpler path stays within its distance', () => {
  const path = Array.from({ length: 200 }, (_, i): LngLat => [-105 + i * 1e-4, 39.7 + (i === 100 ? 0.001 : (i % 2) * 1e-6)])
  const simple = simplify(path, 10)
  assert.ok(simple.length >= 4 && simple.length < 10)
  assert.deepEqual([simple[0], simple.at(-1)], [path[0], path.at(-1)])
  assert.ok(simple.includes(path[100]!))
})
