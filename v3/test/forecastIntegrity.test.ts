// Regression cases for ridership, zone service and the two import paths that can change a baseline.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { sharingEstimated } from '../src/commingling.ts'
import { commingling, type ComminglingQuestion } from '../src/data/commingling.ts'
import { CannotAnswer } from '../src/data/answering.ts'
import { microtransit, serviceOf, type MicrotransitQuestion } from '../src/data/microtransit.ts'
import { ridership } from '../src/data/ridership.ts'
import { servedBy, USUAL_RIDE, USUAL_RULES, type DispatchRules, type Request } from '../src/engines/dispatch.ts'
import { changeIn, columnsFor } from '../src/engines/forecast.ts'
import { USUAL_ZONE, zoneFigures, zonesTogether } from '../src/engines/microtransit.ts'
import { readCounts } from '../src/engines/riderCounts.ts'
import { zonesEstimated } from '../src/microtransit.ts'
import { forecastOf } from '../src/project/addShapes.ts'
import { setRiders } from '../src/project/riders.ts'
import { setMembership } from '../src/project/routes.ts'
import type { ComminglingResult, LngLat, MicrotransitResult, PolygonFeature, RidershipResult } from '../src/project/types.ts'
import { ridersFor, ridersInAll } from '../src/ridership.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => String(address).endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(String(address))))))
const tools = { pause: async () => {}, progress: () => {} }

test('moving a branch out of a split cannot give it the original route’s past', async () => {
  const baseline = async (branch: string, reverse: boolean, { pairs, only, isGone, own }: { pairs?: Record<string, string>; only?: true; isGone?: true; own?: number } = {}) => {
    const p = denver()
    const routes = Object.values(p.transitRoutes)
    const id = (number: string) => routes.find((route) => route.number === number)!.id
    for (const r of routes) {
      setMembership(p, r.id, r.number === '0' ? (isGone ? 'proposed' : 'existing') : 'both')
      setRiders(p, r.id, 'weekday', r.number === '0' ? 9000 : 1000)
    }
    const copies = [['main', '0'], ['branch', branch]] as [string, string][]
    for (const [name, n] of reverse ? copies.reverse() : copies) {
      p.transitRoutes[name] = { ...structuredClone(p.transitRoutes[id(n)]!), id: name, name, number: name, replaces: [id('0')] }
      delete p.transitRoutes[name]!.riders
      p.order.push(name)
      setMembership(p, name, 'proposed')
    }
    if (own) setRiders(p, 'branch', 'weekday', own)
    if (pairs) p.study.pairs = Object.fromEntries(Object.entries(pairs).map(([key, number]) => [key, id(number)]))
    const result: RidershipResult = { ...ANALYSES.ridership.start(p, [])!, id: 'r', name: 'Ridership', kind: 'ridership', inputsHash: '', output: null, inputs: { routes: only ? ['main', 'branch'] : 'all' } }
    const answer = await ridership(questionOf(p, result) as Parameters<typeof ridership>[0], tools)
    assert.ok('output' in answer)
    const rows = ridersFor(p, { ...result, output: answer.output })
    const totals = ridersInAll(p, rows)!
    if (only) return [totals.before]
    assert.ok(!rows.some(({ existing }) => existing === 'branch' || existing === 'main'))
    assert.equal(totals.before, 13_000)
    if (!isGone) assert.equal(totals.trips.before, 626)
    return [totals.cost.before, totals.hours.before].map((n) => n.toFixed(4))
  }
  const base = await baseline('0', false)
  assert.deepEqual(await baseline('15', false), base)
  assert.deepEqual(await baseline('15', true), base)
  // Said by hand for one branch, which leaves the other alone. A count of its own does not add to the original's either.
  for (const branch of ['0', '15']) assert.deepEqual(await baseline(branch, false, { pairs: { main: '0' } }), base)
  assert.deepEqual(await baseline('0', false, { pairs: { branch: '0' } }), base)
  assert.deepEqual(await baseline('0', false, { pairs: { main: '0' }, own: 4000 }), base)
  assert.deepEqual(await baseline('15', false, { only: true }), [9000])
  await baseline('15', false, { isGone: true })
})

const hours = USUAL_ZONE.hours
test('a fixed fleet and a target fleet give the same answers alone and in either order', async () => {
  const p = denver()
  const area = Object.values(p.features).find((one): one is PolygonFeature => one.type === 'polygon')!
  const ring = area.parts[0]![0]!
  const xs = ring.map(([x]) => x), ys = ring.map(([, y]) => y)
  const at = (values: number[], part: number) => Math.min(...values) + part * (Math.max(...values) - Math.min(...values))
  for (const [id, left] of [['A', 0.3], ['B', 0.45]] as const) {
    const [a, b, c, d] = [at(xs, left), at(xs, left + 0.15), at(ys, 0.35), at(ys, 0.65)]
    p.features[id] = { ...area, id, name: id, parts: [[[[a, c], [b, c], [b, d], [a, d], [a, c]]]], zone: { hours, ...(id === 'A' && { vehicles: 1 }) } }
    p.order.push(id)
  }
  const run = async (zones: string[]) => {
    const result: MicrotransitResult = { ...ANALYSES.microtransit.start(p, zones)!, id: 'm', name: 'Zone', kind: 'microtransit', inputsHash: '', output: null, inputs: { zones, hours } }
    const answer = await microtransit(questionOf(p, result) as MicrotransitQuestion, tools)
    assert.ok('output' in answer)
    const estimate = zonesEstimated({ ...result, output: answer.output }, p)!
    const days = answer.output.zones.map(({ cases, waits }, i) => {
      const day = cases[1]!.weekday!
      const selected = waits.findIndex((w) => w.vehicles === day.vehicles)
      assert.equal(day.served ?? day.completion, waits[selected]!.served)
      assert.equal(estimate.zones[i]!.waitCosts[selected], estimate.zones[i]!.cases[1]!.cost)
      return day
    })
    return { days, total: estimate.total[1]! }
  }
  const [one, two, ab, ba] = [await run(['A']), await run(['B']), await run(['A', 'B']), await run(['B', 'A'])]
  assert.equal(one.total.vehicles, 1)
  assert.ok(two.total.vehicles! > 1)
  assert.deepEqual(ab.days, [...one.days, ...two.days])
  assert.deepEqual(ba.days, [...two.days, ...one.days])
  assert.deepEqual(ab.total, ba.total)
  assert.equal(ab.total.completed, one.total.completed! + two.total.completed!)
  assert.equal(ab.total.cost, one.total.cost! + two.total.cost!)
})

const rates = { perHour: 90, days: { weekday: 1, saturday: 1, sunday: 0 }, allowance: 1.33 }
test('productivity, unit cost, sharing and waits use completed rides', () => {
  const day = { hours: 10, vehicles: 1, trips: 100, averageWait: 10, served: 0.5, shared: 0.6 }
  const fixed = zoneFigures({ weekday: day }, rates)
  const target = (completion: number) => zoneFigures({ weekday: { hours: 10, vehicles: 2, trips: 100, averageWait: 3, completion, shared: 0 } }, rates)
  const total = zonesTogether([fixed, target(1)])
  assert.deepEqual([total.trips, total.completed, total.perRevenueHour, total.perTrip], [200, 150, 5, 18])
  assert.ok(Math.abs(total.shared! - 0.2) < 1e-9)
  assert.equal(zonesTogether([fixed, target(0.95)]).perTrip, 2700 / 145)
  const none = { ...day, served: 0, averageWait: 0 }
  const empty = zoneFigures({ weekday: none }, rates)
  assert.deepEqual([empty.perTrip, empty.averageWait, empty.shared, empty.cost], [null, undefined, undefined, 900])
  assert.equal(zoneFigures({ weekday: day, saturday: none }, rates).averageWait, 10)
})

const rules: DispatchRules = { ...USUAL_RULES, mph: 60, detour: 1, starts: [[0, 0]], longestWait: 15, averageWait: 10, close: 1200 }
const request = (x: number, at = 1199): Request => ({ ...USUAL_RIDE, at, from: [x, 0], to: [x + 10, 0] })
test('a day with no pickups has no weight in wait and still counts for fleet time', () => {
  const service = servedBy(1, [[request(0)], [request(10)], [request(100)]], rules)
  assert.equal(service.averageWait, 5)
  assert.equal(service.served, 2 / 3)
  assert.ok(Math.abs(service.extraHours! - (11 + 21) / 3 / 60) < 1e-10)
  assert.equal(servedBy(1, [[request(0, 1188)]], rules).extraHours, undefined)
  const both = servedBy(2, [[request(0), request(0)]], { ...rules, seats: 1, longestWait: 1 })
  assert.equal(both.extraHours, 22 / 60)
  // Two riders boarding and alighting one minute apart on a single vehicle finish at 20:13.
  // Both requests must arrive before the vehicle commits to the first drop-off.
  const pooled = servedBy(1, [[request(1, 1198), request(1, 1198)]], rules)
  assert.equal(pooled.shared, 1)
  assert.equal(pooled.extraHours, 13 / 60)
  const overnight = servedBy(1, [[request(0, 1499)]], { ...rules, close: 1500 })
  assert.equal(overnight.extraHours, 11 / 60)
  const daily = zoneFigures({ weekday: { trips: 2, vehicles: 2, hours: 10, averageWait: 0, extraHours: both.extraHours } }, rates)
  assert.equal(daily.cost, (20 + 22 / 60) * 90)
})

test('the same zone finishes the same rides alone or on the separate side of commingling', async () => {
  const p = denver()
  p.study.paratransit = { trips: 120_000, perRevenueHour: 1.9, perHour: 115 }
  const area = Object.values(p.features).find((one): one is PolygonFeature => one.type === 'polygon')!
  const [w, s, e, n] = [-104.99, 39.725, -104.95, 39.755]
  p.features.A = { ...area, id: 'A', parts: [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]] }
  p.order.push('A')
  const common = { id: 'c', name: 'Comparison', inputsHash: '', output: null, inputs: { zones: ['A'], hours } }
  const zone: MicrotransitResult = { ...ANALYSES.microtransit.start(p, ['A'])!, ...common, kind: 'microtransit' }
  const comparison: ComminglingResult = { ...ANALYSES.commingling.start(p, ['A'])!, ...common, kind: 'commingling' }
  const alone = await microtransit(questionOf(p, zone) as MicrotransitQuestion, tools)
  const both = await commingling(questionOf(p, comparison) as ComminglingQuestion, tools)
  assert.ok('output' in alone && 'output' in both)
  const day = alone.output.zones[0]!.cases[1]!.weekday!
  const apart = both.output.days.weekday!.apart
  assert.ok(day.extraHours! > 0)
  assert.deepEqual([apart.vehicles, apart.averageWait, apart.extraHours], [day.vehicles, day.averageWait, day.extraHours])
  const estimate = sharingEstimated({ ...comparison, output: both.output }, p)!
  const scheduled = day.vehicles! * 14 * 255
  const late = day.extraHours! * 255
  assert.ok(Math.abs(estimate.apart.zoneHours - scheduled - late) < 1e-8)
  assert.ok(Math.abs(estimate.apart.zoneCost - (scheduled + late) * 90) < 1e-8)
  const shared = both.output.days.weekday!.shared
  assert.equal(estimate.cases[1]!.zoneHours, (shared.vehicles! * 14 + (shared.extraHours ?? 0)) * 255)
})

test('set points require distinct usable endpoints, even on the last draw', () => {
  const a: LngLat = [-105, 39.7], b: LngLat = [-104.999, 39.7]
  const block = (at: LngLat) => ({ geoid: String(at), at, area: 'a', pop: 10, homes: 5, households: 5, residents: 10, riders: 10, jobs: 0 })
  const service = (places: LngLat[]) => serviceOf(places.map(block), { pattern: 'points', places: [a, b] }, 0.15, { ...rules, ...USUAL_RIDE, leastVehicles: 1 })
  assert.throws(() => service([a]).drawn(20, hours.weekday), (e) => e instanceof CannotAnswer && e.problem === 'noTripPair')
  const days = service([a, b]).drawn(20, hours.weekday)
  assert.equal(days.length, 10)
  for (const [index, requests] of days.entries()) {
    assert.equal(requests.length, 20, `Day ${index + 1} request count`)
    assert.ok(requests.every(({ from, to }) => from[0] !== to[0]), `Day ${index + 1} endpoints`)
  }
})

test('period totals and identical rows stop the count import while distinct directions remain valid', () => {
  const read = (name: string, rows = [['15', '200']]) => readCounts({ columns: ['Route', name], rows })
  for (const name of ['Annual Boardings', 'Monthly Ridership', 'Weekly Riders', 'Quarterly Boardings']) assert.deepEqual(read(name), { problem: 'countPeriod' })
  assert.deepEqual(read('Weekday', [['15', '200'], ['15', '200 ']]), { problem: 'duplicateCounts', rows: ['15'] })
  assert.equal(read('Weekday', [['15', 'Infinity']]), null)
  assert.deepEqual(read('FY2025 Boardings'), { problem: 'countPeriod' })
  assert.deepEqual(readCounts({ columns: ['Route', 'Period', 'Riders'], rows: [['15', 'Annual', '75000']] }), { problem: 'countPeriod' })
  assert.deepEqual(readCounts({ columns: ['Route', 'Annual Boardings', 'Weekday'], rows: [['15', '75000', '200']] }), [{ route: ['15'], stop: [], riders: { weekday: 200 } }])
  assert.ok(Array.isArray(read('Average Weekday Boardings FY 2025')))
  for (const name of ['FY2025 Weekday Boardings', 'Weekday Ridership FY25', 'Boardings (Mon-Fri FY24)', 'FY25 Average Riders', 'Fiscal Year 2025 Weekday Boardings', 'Week Day Riders', 'WEEK_DAY_RIDERS']) assert.deepEqual(read(name), [{ route: ['15'], stop: [], riders: { weekday: 200 } }], name)
  for (const name of ['Fiscal Year 2025 Riders', 'Annual Weekday Boardings', 'FY25 Annual Average Riders', 'Riders per Week']) assert.ok(!Array.isArray(read(name)), name)
  assert.deepEqual(readCounts({ columns: ['Route', 'FY', 'Riders'], rows: [['15', '2024', '200'], ['15', '2025', '210']] }), { problem: 'countPeriod' })
  const atStops = (riders: string) => readCounts({ columns: ['Route', 'Stop Name', 'Weekday Boardings'], rows: [['15', 'Main', riders], ['15', 'Main', riders], ['15', 'Oak', '9']] })
  const zeros = atStops('0')
  assert.ok(Array.isArray(zeros) && zeros.length === 3)
  assert.deepEqual(atStops('12'), { problem: 'duplicateCounts', rows: ['15 Main'] })
  const byDirection = readCounts({ columns: ['Route', 'Weekday', 'Direction'], rows: [['15', '200', 'N'], ['15', '200', 'S']] })
  assert.ok(Array.isArray(byDirection) && byDirection.length === 2)
})

test('layer import uses a comparable base or explicit growth', () => {
  const mapping = (fields: Record<string, number>) => forecastOf([{ geometry: { type: 'polygon', parts: [] }, fields }])
  assert.equal(mapping({ POP_2090: 12000 }), null)
  assert.equal(mapping({ POP_2080: 11000, POP_2090: 12000 }), null)
  const fields = { POP_2020: 10000, POP_2090: 12000 }
  assert.equal(changeIn(fields, columnsFor(mapping(fields)!, 2090)!).residents, 2000)
  assert.equal(mapping({ POPCHG2090: 2000 })!.changes, true)
})
