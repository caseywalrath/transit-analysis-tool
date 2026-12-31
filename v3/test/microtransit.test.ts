// Microtransit: what a zone comes to in a year, how its trips are placed and served, and what the panel, the table, the map and
// the printed page say about one zone or several.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { microtransit, simulatedDay, type MicrotransitQuestion } from '../src/data/microtransit.ts'
import { dailyService, tripsOn, USUAL_ZONE, USUAL_ZONE_DEMAND, zoneFigures, zonesTogether, type ZoneDay } from '../src/engines/microtransit.ts'
import { distMi } from '../src/engines/paths.ts'
import { zonesEstimated } from '../src/microtransit.ts'
import { canRemove, removeItems } from '../src/project/arrange.ts'
import { assume } from '../src/project/assumptions.ts'
import { brokenLinks } from '../src/project/check.ts'
import { sections } from '../src/project/list.ts'
import { dayShown, designOf, isZone, mappedMicrotransit, microtransitZones, setZoned } from '../src/project/microtransit.ts'
import { microtransitFigures } from '../src/ui/results/figures.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { ComminglingResult, Id, LngLat, Microtransit, MicrotransitResult, MicrotransitZone, PointFeature, PolygonFeature, Project, ZoneService } from '../src/project/types.ts'
import { newName } from '../src/resultNames.ts'
import { adjustedFor, askedOf } from '../src/ui/print/said.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { resultProblems } from '../src/ui/warnings.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const tools = { pause: async () => {}, progress: () => {} }

const project = denver()
const area = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
const ring = area.parts[0]![0]!
const [west, south, east, north] = [Math.min(...ring.map(([lng]) => lng)), Math.min(...ring.map(([, lat]) => lat)), Math.max(...ring.map(([lng]) => lng)), Math.max(...ring.map(([, lat]) => lat))]
const middle: LngLat = [(west + east) / 2, (south + north) / 2]
/** A rectangle that covers these shares of the study area's box. */
const box = (id: Id, [x0, y0, x1, y1]: [number, number, number, number]): PolygonFeature => {
  const [w, s, e, n] = [west + (east - west) * x0, south + (north - south) * y0, west + (east - west) * x1, south + (north - south) * y1]
  return { ...area, id, name: `Zone ${id}`, parts: [[[[w, s], [e, s], [e, n], [w, n], [w, s]]]] }
}
const point = (id: Id, at: LngLat): PointFeature => ({ ...(Object.values(project.features).find(({ type }) => type === 'point') as PointFeature), id, name: `Point ${id}`, at, role: null })
const zoned = (...features: (PolygonFeature | PointFeature)[]): Project => ({ ...project, features: { ...project.features, ...Object.fromEntries(features.map((one) => [one.id, one])) }, order: [...project.order, ...features.map(({ id }) => id)] })
const three = zoned(box('A', [0.3, 0.35, 0.45, 0.65]), box('B', [0.45, 0.35, 0.6, 0.65]), box('C', [0.4, 0.35, 0.5, 0.65]), box('far', [40, 40, 40.2, 40.2]), point('hub', [west + (east - west) * 0.4, middle[1]]), point('east', [west + (east - west) * 0.44, middle[1]]), point('away', [west - (east - west) * 3, middle[1]]))

const made = (inputs: Partial<MicrotransitResult['inputs']> = {}): MicrotransitResult => ({ ...ANALYSES.microtransit.start(three, ['A'])!, id: 'micro', name: 'Microtransit', kind: 'microtransit', inputsHash: '', output: null, inputs: { zones: ['A'], hours: { ...USUAL_ZONE.hours }, ...inputs } })
async function answer(own: Project, inputs?: Partial<MicrotransitResult['inputs']>): Promise<MicrotransitResult> {
  const result = made(inputs)
  const found = await microtransit(questionOf(own, result) as never, tools)
  assert.ok('output' in found, JSON.stringify(found))
  return withEstimate(own, { ...result, output: found.output })
}
const withEstimate = (own: Project, result: MicrotransitResult): MicrotransitResult => { const estimate = zonesEstimated(result, own); return { ...result, ...(estimate && { estimate }) } }
const problems = (own: Project, result: MicrotransitResult) => resultProblems(own, result, null).map(({ text }) => text)
test('daily wait weights pickups across fleet modes and excludes inactive zones', () => {
  const day = { hours: 10, vehicles: 2, trips: 20, averageWait: 15 }
  const cases = [{ saturday: { ...day, served: 0.5 } }, { saturday: { ...day, completion: 1, averageWait: 6 } }, { sunday: day }]
  assert.deepEqual(dailyService('saturday', cases), { day: 'saturday', requests: 40, vehicles: 4, served: 30, wait: 9 })
  assert.equal(dailyService('saturday', [{ saturday: { ...day, served: 0 } }]).wait, null)
  assert.equal(dailyService('sunday', cases).served, null)
})

const RATES = { perHour: 90, days: { weekday: 255, saturday: 52, sunday: 58 }, allowance: 1.33 }

test('trips go by who lives and works there, the type of day and the hours', () => {
  assert.deepEqual(USUAL_ZONE_DEMAND.per1000.map((rate) => tripsOn(40_000, rate, 'weekday', USUAL_ZONE.hours.weekday, USUAL_ZONE_DEMAND)), [40, 80, 120])
  const typical = (day: 'weekday' | 'saturday' | 'sunday', from: number, to: number) => tripsOn(40_000, 2, day, { from, to }, USUAL_ZONE_DEMAND)
  assert.deepEqual([typical('saturday', 360, 1200), typical('sunday', 360, 1200)], [48, 40])
  assert.ok(typical('weekday', 540, 1020) < 80 && typical('weekday', 540, 1020) > 40)
  assert.deepEqual([typical('weekday', 300, 1440), typical('weekday', 360, 1620)], [80, 80])
})

test('a year follows from the vehicles in service, and the allowance is for the fleet alone', () => {
  const day: ZoneDay = { hours: 14, trips: 80, vehicles: 2, averageWait: 8 }
  const { revenueHours, cost, perRevenueHour, perTrip, needed, vehicles } = zoneFigures({ weekday: day }, RATES)
  assert.deepEqual([revenueHours, cost, perRevenueHour!.toFixed(2), perTrip, needed, vehicles], [7140, 642_600, '2.86', 31.5, 3, 2])
  // The busiest day sets the fleet, and each type of day has hours of its own.
  const busy = zoneFigures({ weekday: day, saturday: { hours: 10, trips: 100, vehicles: 4, averageWait: 9 } }, RATES)
  assert.deepEqual([busy.vehicles, busy.needed, busy.revenueHours, busy.trips], [2, 6, 7140 + 2080, 80 * 255 + 100 * 52])
  const saturday = zoneFigures({ saturday: day }, RATES)
  assert.deepEqual([saturday.weekdayTrips, saturday.vehicles, saturday.needed], [null, 2, 3])
  const unknown = zoneFigures({ weekday: { ...day, vehicles: null } }, RATES)
  assert.deepEqual([unknown.vehicles, unknown.needed, unknown.cost, unknown.perTrip, unknown.trips], [null, null, null, null, 20_400])
  assert.deepEqual([zonesTogether([busy, unknown]).cost, zonesTogether([busy, unknown]).trips], [null, busy.trips + unknown.trips])
  const none = zoneFigures({ weekday: { hours: 14, trips: 0, vehicles: 0, averageWait: 0 } }, RATES)
  assert.deepEqual([none.cost, none.perRevenueHour, none.perTrip], [0, null, null])
})

test('a zone has the people inside it, the same answer each time, and a wait that shortens with each vehicle', async () => {
  const [one, again] = [await answer(three), await answer(three)]
  assert.deepEqual(one, again)
  const { zones: [zone], counts } = one.output!
  assert.deepEqual([zone!.residents, zone!.jobs], [counts.residents, counts.jobs])
  const people = zone!.residents.value! + zone!.jobs.value!
  assert.ok(people > 1000)
  assert.deepEqual(zone!.cases.map(({ weekday }) => Math.round(weekday!.trips)), [1, 2, 3].map((rate) => Math.round((people / 1000) * rate)))
  assert.deepEqual(zone!.cases.map((days) => Object.keys(days)), [['weekday'], ['weekday'], ['weekday']])
  const waits = zone!.waits
  assert.ok(waits.some(({ vehicles }) => vehicles === zone!.cases[1]!.weekday!.vehicles))
  for (const [i, { averageWait, served }] of waits.entries()) if (i) assert.ok(averageWait <= waits[i - 1]!.averageWait && served >= waits[i - 1]!.served, JSON.stringify(waits))
  assert.ok(one.estimate!.zones[0]!.waitCosts.every((cost, i, all) => !i || cost! > all[i - 1]!))
  // The map holds every trip of the typical case.
  const mapped = mappedMicrotransit(one)
  assert.ok(Math.abs(mapped.reduce((all, { trips }) => all + trips, 0) - zone!.cases[1]!.weekday!.trips) < 0.1)
  assert.ok(mapped.every(({ trips, perSqMi, acres }) => trips > 0 && perSqMi > 0 && acres > 0))
})

test('zones that overlap count shared land once in the total, and say so', async () => {
  const beside = await answer(three, { zones: ['A', 'B'] })
  assert.equal(beside.output!.overlap, undefined)
  assert.deepEqual(problems(three, beside), [])
  const over = await answer(three, { zones: ['A', 'C'] })
  const [a, c] = over.output!.zones as [MicrotransitZone, MicrotransitZone]
  assert.equal(over.output!.overlap, true)
  assert.ok(over.output!.sqMi < a.sqMi + c.sqMi && over.output!.counts.residents.value! < a.residents.value! + c.residents.value!)
  assert.deepEqual(problems(three, over), ['Zones overlap, trips there count in each'])
  assert.equal(over.estimate!.total[1]!.trips, over.estimate!.zones.reduce((all, { cases }) => all + cases[1]!.trips, 0))
})

test('a hub counts in the zone and up to a mile around it, and hours can go past midnight', async () => {
  const [plain, withHub, outside] = [await answer(three), await answer(three, { points: ['hub'] }), await answer(three, { points: ['away'] })]
  assert.notDeepEqual(plain.output!.zones[0]!.waits, withHub.output!.zones[0]!.waits)
  assert.deepEqual(problems(three, withHub), [])
  assert.deepEqual(problems(three, outside), ['Over 1 mile from the zones, left out: Point away'])
  assert.deepEqual(outside.output, plain.output)
  const late = await answer(three, { hours: { weekday: { from: 360, to: 1560 }, saturday: { from: 600, to: 1560 }, sunday: null } })
  const typical = late.output!.zones[0]!.cases[1]!
  assert.deepEqual([typical.weekday!.hours, typical.saturday!.hours, typical.sunday], [20, 16, undefined])
  assert.ok(Math.abs(typical.saturday!.trips - typical.weekday!.trips * 0.6 * 81 / 84) < 0.001)
})

test('a zone without people has no trips, and one without zones or hours asks nothing', async () => {
  const empty = await answer(three, { zones: ['far'] })
  assert.deepEqual([empty.output!.zones[0]!.cases[1]!.weekday, empty.output!.zones[0]!.waits, empty.output!.hexagons], [{ hours: 14, trips: 0, vehicles: 1, averageWait: 0 }, [], []])
  assert.deepEqual([problems(three, empty), empty.estimate], [['No census data here'], undefined])
  const some = await answer(three, { zones: ['A', 'far'] })
  assert.deepEqual([problems(three, some), some.estimate!.zones[1]!.cases[1]!.cost], [['No residents or jobs: Zone far'], 14 * 255 * 90])
  assert.equal(questionOf(three, made({ zones: [] })), null)
  assert.deepEqual(problems(three, made({ zones: [] })), ['No zones chosen'])
  const never = made({ hours: { weekday: null, saturday: null, sunday: null } })
  assert.equal(questionOf(three, never), null)
  assert.deepEqual(problems(three, never), ['No hours of service'])
})

/** Two zones with figures that nobody has to work out, around the answer of a real one. */
const example = async (): Promise<MicrotransitResult> => {
  const { output } = await answer(three, { zones: ['A', 'B'] })
  const day = (trips: number, vehicles: number | null): ZoneDay => ({ hours: 14, trips, vehicles, averageWait: 7.5 })
  const zone = (at: number, trips: number, vehicles: number): MicrotransitZone => ({ ...output!.zones[at]!, sqMi: 10 / (at + 1), cases: [0.5, 1, 1.5].map((share) => ({ weekday: day(trips * share, share > 1 ? vehicles + 1 : vehicles) })), waits: [{ vehicles, averageWait: 7.5, served: 0.99 }] })
  const own: Microtransit = { ...output!, sqMi: 15, zones: [zone(0, 80, 3), zone(1, 40, 2)] }
  return withEstimate(three, { ...made({ zones: ['A', 'B'] }), output: own })
}

test('the table has a row for each zone and a total that is worked out from the sums', async () => {
  const result = await example()
  const [zones, waits, days, hexagons] = resultTables(three, result)
  const at = (row: Record<string, unknown>) => ['weekdayTrips1', 'vehicles1', 'hours1', 'perRevenueHour1', 'cost1', 'perTrip1'].map((id) => row[id])
  assert.deepEqual(zones!.columns.slice(0, 5).map(({ label }) => label), ['Zone', 'Area (sq mi)', 'Residents', 'Jobs', 'Weekday requests, low'])
  assert.deepEqual(zones!.columns.map(({ label }) => label).filter((label) => label.endsWith('typical')).length, 7)
  assert.deepEqual(at(zones!.total!), [120, 5, 17_850, 1.71, 1_606_500, 52.5])
  const [, a, b] = toCSV(zones!.columns, zones!.rows).split(/\r?\n/)
  for (const [line, figures] of [[a!, '80,3,4,10710,963900,1.9,47.25'], [b!, '40,2,3,7140,642600,1.43,63']] as const) assert.ok(line.includes(figures), line)
  assert.deepEqual([waits!.rows.length, days!.rows.length, hexagons!.isShapes], [2, 6, true])
  // One zone needs no total.
  assert.equal(resultTables(three, await answer(three))[0]!.total, undefined)
})

test('requests and fleet time after closing stay distinct in figures and exports', async () => {
  const result = structuredClone(await example())
  const [low, typical, high] = result.output!.zones[0]!.cases
  typical!.weekday!.extraHours = 1.25
  high!.weekday!.vehicles = null
  assert.equal(low!.weekday!.extraHours, undefined)
  const [zones, , days, hex] = resultTables(three, result)
  const extra = days!.columns.find(({ label }) => label === 'After closing (hours)')!
  assert.deepEqual(days!.rows.slice(0, 3).map((row) => extra.value(row)), [0, 1.25, null])
  assert.match(toCSV(days!.columns, days!.rows), /Requests,After closing \(hours\)/)
  assert.ok(toCSV(zones!.columns, zones!.rows).includes('Weekday requests, typical'))
  assert.ok(hex!.columns.some(({ label }) => label === 'Weekday requests, typical'))
  assert.equal(microtransitFigures(result)[0]!.label, 'Weekday requests')
  const shapes = shapesOut({ ...three, results: { micro: result } }, ['micro'])
  assert.ok(JSON.stringify(shapes).includes('weekday_requests_typical'))
  assert.ok(JSON.stringify(shapes).includes('requests_per_sq_mile'))
})

test('a zone without shared rides takes riders one at a time, and says so', async () => {
  const [usual, alone] = [await answer(three), await answer(three, { alone: true })]
  const shared = ({ estimate }: MicrotransitResult) => estimate!.zones[0]!.cases[1]!.shared
  assert.ok(shared(usual)! > 0 && shared(alone) === 0)
  assert.ok(alone.estimate!.total[1]!.vehicles! >= usual.estimate!.total[1]!.vehicles!)
  // An answer from before says nothing about it.
  assert.equal(zoneFigures({ weekday: { hours: 14, trips: 80, vehicles: 2, averageWait: 8 } }, RATES).shared, undefined)
})

test('another rate, days per year or allowance changes the year without asking again', async () => {
  const result = await example()
  const cheaper = zonesEstimated({ ...result, inputs: { ...result.inputs, perHour: 45 } }, three)!
  assert.equal(cheaper.total[1]!.cost, 803_250)
  const own = structuredClone(three)
  assume(own, 'vehicleAllowance', 2)
  assert.deepEqual([zonesEstimated(result, own)!.total[1]!.needed, zonesEstimated(result, own)!.total[1]!.cost], [10, 1_606_500])
  assert.equal(JSON.stringify(questionOf(own, result)), JSON.stringify(questionOf(three, result)))
  assert.deepEqual(adjustedFor(own, result).length, 1)
})

test('zones that the method suits less are named', async () => {
  const result = await example()
  const noJobs = { ...result.output!.counts, jobs: { value: null, problem: 'none' as const } }
  assert.deepEqual(problems(three, { ...result, output: { ...result.output!, counts: noJobs } }), ['No jobs data here', 'Trips count residents only'])
  const [a, b] = result.output!.zones as [MicrotransitZone, MicrotransitZone]
  const output: Microtransit = { ...result.output!, zones: [{ ...a, sqMi: 22 }, { ...b, cases: b.cases.map((days, i) => (i === 2 ? { weekday: { ...days.weekday!, vehicles: null } } : days)) }] }
  const own = withEstimate(three, { ...result, output })
  assert.deepEqual(problems(three, own), ['Over 60 vehicles needed, no estimate: Zone B', 'Over 15 sq mi, fewer trips per hour are likely: Zone A'])
  assert.deepEqual([own.estimate!.total[2]!.cost, own.estimate!.total[2]!.weekdayTrips, own.estimate!.total[1]!.cost], [null, 180, 1_606_500])
  assert.equal(resultTables(three, own)[0]!.total!.cost2, null)
})

test('a printed page says what was asked, and an export has zones and hexagons', async () => {
  const result = { ...await answer(three, { zones: ['A', 'B'], points: ['hub'], waitMin: 20, hours: { weekday: { from: 360, to: 1140 }, saturday: { from: 480, to: 1080 }, sunday: null } }) }
  const said = Object.fromEntries(askedOf(three, result))
  assert.deepEqual([said.Zones, said['Sunday hours'], said['Target wait'], said.Hubs, said['Rate per hour']], ['Zone A, Zone B', 'No service', '20 min', 'Point hub', '$90'])
  assert.deepEqual(designOf(result.inputs), { waitMin: 20, perHour: 90, leastVehicles: 1 })
  assert.deepEqual([newName(three, result, 'x'), newName(three, made(), 'x')], ['2 Zones Microtransit', 'Zone A Microtransit'])
  const own: Project = { ...three, results: { micro: result }, order: ['micro', ...three.order] }
  assert.deepEqual(brokenLinks(own), [])
  const shapes = shapesOut(own, ['micro'])
  assert.ok(JSON.stringify(shapes).includes('Zone A'))
  // The shape and the days are those that the figures are for.
  const later: Project = structuredClone(own)
  ;(later.features.A as PolygonFeature).parts = box('A', [0.8, 0.8, 0.9, 0.9]).parts
  later.study.cost.days.weekday = 200
  assert.deepEqual(shapesOut(later, ['micro']), shapes)
  assert.equal(Object.fromEntries(askedOf(later, result))['Days per year'], '255, 52, 58')
})

test('removing a zone or the hub leaves the rest, and the last zone takes the result with it', () => {
  const own: Project = structuredClone({ ...three, results: { micro: made({ zones: ['A', 'B'], points: ['hub'] }) }, order: ['micro', ...three.order] })
  removeItems(own, ['hub', 'A'])
  const left = own.results.micro as MicrotransitResult
  assert.deepEqual([left.inputs.zones, left.inputs.points], [['B'], undefined])
  assert.deepEqual(brokenLinks(own), [])
  removeItems(own, ['B'])
  assert.equal(own.results.micro, undefined)
  // A locked one has figures for each of its zones.
  const locked: Project = { ...three, results: { micro: { ...made({ zones: ['A', 'B'], points: ['hub'] }), locked: true } }, order: ['micro', ...three.order] }
  assert.deepEqual([canRemove(locked, ['A']), canRemove(locked, ['C', 'hub'])], [false, true])
})

/** The same polygons, some of them microtransit zones. */
const withZones = (own: Project, zones: Record<Id, ZoneService>): Project => {
  const next: Project = structuredClone(own)
  for (const [id, zone] of Object.entries(zones)) (next.features[id] as PolygonFeature).zone = zone
  return next
}
const LATE: ZoneService = { hours: { weekday: null, saturday: { from: 600, to: 1200 }, sunday: null }, waitMin: 30, perHour: 60 }

test('a microtransit zone runs by its own settings, in every result about it', async () => {
  const own = withZones(three, { A: { hours: { ...USUAL_ZONE.hours, saturday: { from: 480, to: 1080 } }, waitMin: 20, points: ['hub'], perHour: 45 } })
  const asked = { ...USUAL_ZONE.hours, saturday: { from: 480, to: 1080 } }
  const [byZone, byResult] = [await answer(own, { zones: ['A'], waitMin: 5 }), await answer(three, { zones: ['A'], hours: asked, waitMin: 20, points: ['hub'], perHour: 45 })]
  assert.deepEqual([byZone.output, byZone.estimate], [byResult.output, byResult.estimate])
  assert.deepEqual(askedOf(own, byZone), askedOf(three, byResult))
  // Commingling asks for the same service.
  const share = (inputs: object) => ({ ...ANALYSES.commingling.start(three, ['A'])!, id: 'share', name: '', kind: 'commingling', inputsHash: '', output: null, inputs: { zones: ['A'], hours: USUAL_ZONE.hours, adaTrips: 10, ...inputs } }) as unknown as ComminglingResult
  for (const options of [{}, { alone: true }, { longDetours: true }] as const) {
    const project = withZones(three, { A: { hours: asked, per1000: 4, ...options } })
    const mixed = questionOf(project, share({}))
    const standalone = questionOf(project, made({ zones: ['A'] }))
    assert.ok(mixed && 'rules' in mixed && standalone && 'rules' in standalone)
    assert.deepEqual(mixed.rules, standalone.rules)
    assert.equal(mixed.rules.shortDetours, !('alone' in options || 'longDetours' in options))
    assert.equal(mixed.rules.seats, 'alone' in options ? 1 : 6)
    assert.deepEqual(mixed.zone.trips.per1000, [2, 4, 6])
  }
  assert.deepEqual(questionOf(own, share({})), questionOf(three, share({ hours: asked, waitMin: 20, points: ['hub'] })))
})

test('zones with other settings are answered together, each by its own', async () => {
  const own = withZones(three, { B: LATE })
  const [both, a] = [await answer(own, { zones: ['A', 'B'] }), await answer(three, { zones: ['A'] })]
  const [first, second] = both.output!.zones as [MicrotransitZone, MicrotransitZone]
  assert.deepEqual([first.cases, first.waits], [a.output!.zones[0]!.cases, a.output!.zones[0]!.waits])
  assert.deepEqual(Object.keys(second.cases[1]!), ['saturday'])
  // The map is of a weekday, when the second zone does not run.
  assert.equal(dayShown(both.output!), 'weekday')
  assert.equal(Math.round(both.output!.hexagons.reduce((all, { trips }) => all + trips, 0)), Math.round(first.cases[1]!.weekday!.trips))
  const [, typical] = both.estimate!.total
  assert.equal(typical!.weekdayTrips, first.cases[1]!.weekday!.trips)
  assert.equal(typical!.daily!.vehicles, first.cases[1]!.weekday!.vehicles)
  const saturday = second.cases[1]!.saturday!
  const scheduled = saturday.vehicles! * 10 * 52
  const finishing = saturday.extraHours! * 52
  assert.equal(saturday.hours, 10)
  assert.ok(finishing > 0)
  const year = both.estimate!.zones[1]!.cases[1]!
  assert.ok(Math.abs(year.revenueHours! - scheduled - finishing) < 1e-8)
  assert.ok(Math.abs(year.cost! - scheduled * 60 - finishing * 60) < 1e-8)
  assert.deepEqual(resultTables(own, both)[1]!.columns.map(({ label }) => label).slice(0, 4), ['Zone', 'Day', 'Vehicles in service', 'Average wait (min)'])
  const said = Object.fromEntries(askedOf(own, both))
  assert.equal(said['Zone B'], 'Weekday hours: No service, Saturday hours: 10 AM–8 PM, Sunday hours: No service, Target wait: 30 min, Shared rides: Short detours, Rate per hour: $60')
  assert.deepEqual(problems(withZones(three, { B: { hours: { weekday: null, saturday: null, sunday: null }, points: ['hub'] }, C: LATE }), { ...both, inputs: { ...both.inputs, zones: ['A', 'B'] } }).slice(0, 1), ['No hours of service: Zone B'])
})

test('making a polygon a zone, and taking that back, keeps the figures of a result about it', () => {
  const own: Project = structuredClone({ ...three, results: { micro: made({ zones: ['A'], waitMin: 30, points: ['hub'] }) }, order: ['micro', ...three.order] })
  const asked = () => JSON.stringify(questionOf(own, own.results.micro!))
  const before = asked()
  setZoned(own, 'A', true)
  assert.deepEqual([(own.features.A as PolygonFeature).zone, asked()], [{ hours: USUAL_ZONE.hours, waitMin: 30, points: ['hub'] }, before])
  assert.deepEqual([sections(own).find(({ id }) => id === 'zones')!.rows.map(({ id }) => id), microtransitZones(own)], [['A'], ['A']])
  assert.deepEqual(ANALYSES.microtransit.start({ ...own, study: { ...own.study, areaId: 'B' } }, [])!.inputs.zones, ['A'])
  ;(own.features.A as PolygonFeature).zone!.waitMin = 10
  const changed = asked()
  assert.notEqual(changed, before)
  setZoned(own, 'A', false)
  assert.deepEqual([asked(), (own.results.micro as MicrotransitResult).inputs.waitMin, isZone(own, 'A')], [changed, 10, false])
  setZoned(own, 'A', true)
  assert.deepEqual(brokenLinks(own), [])
  assert.deepEqual(brokenLinks({ ...own, features: Object.fromEntries(Object.entries(own.features).filter(([id]) => id !== 'hub')) }).filter((text) => text.startsWith('A ')), ['A has a missing hub'])
  removeItems(own, ['hub'])
  assert.deepEqual([(own.features.A as PolygonFeature).zone!.points, brokenLinks(own)], [undefined, []])
})

test('with a given number of vehicles the wait follows, and what is not served costs as much', async () => {
  const [target, given] = [await answer(three), await answer(three, { vehicles: 1 })]
  const [zone, wanted] = [given.output!.zones[0]!, target.output!.zones[0]!]
  assert.deepEqual(zone.cases.map(({ weekday }) => weekday!.vehicles), [1, 1, 1])
  const typical = zone.cases[1]!.weekday!
  const same = wanted.waits.find(({ vehicles }) => vehicles === 1)
  if (same) assert.deepEqual([typical.averageWait, typical.served], [same.averageWait, same.served])
  // More people ask, so no more of them are served.
  assert.ok(zone.cases[2]!.weekday!.served! <= zone.cases[0]!.weekday!.served!)
  assert.equal(wanted.cases[1]!.weekday!.served, undefined)
  const year = given.estimate!.total[1]!
  assert.deepEqual([year.served, year.averageWait], [typical.served, typical.averageWait])
  assert.ok(Math.abs(year.perTrip! - year.cost! / (year.trips * typical.served!)) < 1e-9)
  // As many as the target wait takes give the same service.
  const enough = await answer(three, { vehicles: wanted.cases[1]!.weekday!.vehicles! })
  assert.equal(enough.output!.zones[0]!.cases[1]!.weekday!.averageWait, wanted.cases[1]!.weekday!.averageWait)
  assert.deepEqual(problems(three, enough), [])
  const busy = structuredClone(given)
  busy.output!.zones[0]!.cases[1]!.weekday!.served = 0.8
  assert.deepEqual(problems(three, busy), ['Under 95% of typical trips served: Zone A'])
  const labels = resultTables(three, given)[0]!.columns.map(({ label }) => label)
  assert.ok(labels.includes('Trips served (%), typical') && !resultTables(three, target)[0]!.columns.some(({ label }) => label.startsWith('Trips served')))
})

test('trips of a pattern have an end at a hub, or both at set points, and only people near those count', async () => {
  const day = async (inputs: Partial<MicrotransitResult['inputs']>) => {
    const result = await answer(three, inputs)
    const { zones: [zone] } = result.output!
    const found = await simulatedDay({ ...questionOf(three, result) as MicrotransitQuestion, day: 'weekday', vehicles: [zone!.cases[1]!.weekday!.vehicles] }, tools)
    assert.ok('output' in found)
    return { result, zone: zone!, trips: found.output.trips }
  }
  const near = (a: LngLat, id: Id) => distMi(a, (three.features[id] as PointFeature).at) < 0.01
  const local = await answer(three, { per1000: 4 })
  const [anywhere, hubs, set] = [await day({}), await day({ pattern: 'hubs', points: ['hub'], per1000: 4 }), await day({ pattern: 'points', points: ['hub', 'east'] })]
  // Those are the trips that the vehicles were found for.
  assert.ok(Math.abs(anywhere.trips.length / Math.max(1, Math.round(anywhere.zone.cases[1]!.weekday!.trips)) - 1) <= 0.1)
  assert.equal(local.output!.zones[0]!.cases[1]!.weekday!.trips, hubs.zone.cases[1]!.weekday!.trips)
  assert.ok(anywhere.trips.every(({ at, pickup, dropoff }) => at <= pickup && pickup < dropoff))
  assert.ok(hubs.trips.length && hubs.trips.every(({ from, to }) => near(from, 'hub') !== near(to, 'hub')))
  assert.ok(set.trips.every(({ from, to }) => [from, to].every((at) => near(at, 'hub') || near(at, 'east'))))
  // A typed rate moves the other cases with it.
  const [low, typical, high] = hubs.zone.cases.map(({ weekday }) => weekday!.trips) as [number, number, number]
  assert.deepEqual([low / typical, high / typical, typical / anywhere.zone.cases[1]!.weekday!.trips].map((share) => share.toFixed(3)), ['0.500', '1.500', '2.000'])
  assert.ok(set.zone.near! > 0 && set.zone.near! < set.zone.residents.value! + set.zone.jobs.value!)
  assert.equal(hubs.zone.near, undefined)
  assert.deepEqual([problems(three, hubs.result), problems(three, set.result)], [[], ['Trip rate is for trips anywhere, set your own']])
  // Without them there is no answer to give.
  const lacks = [made({ pattern: 'hubs', per1000: 2 }), made({ pattern: 'points', points: ['hub'], per1000: 2 })]
  assert.deepEqual(lacks.map((result) => questionOf(three, result)), [null, null])
  assert.deepEqual(lacks.flatMap((result) => problems(three, result)), ['No hub chosen', 'Two or more set points needed'])
})
