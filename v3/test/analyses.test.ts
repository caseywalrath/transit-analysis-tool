// The analyses on the Denver reference project, against what the current app answers for it. fixtures/denver/record.mjs recorded that.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { adaArea } from '../src/data/adaArea.ts'
import { commingling } from '../src/data/commingling.ts'
import { commuteFlows } from '../src/data/commuteFlows.ts'
import { microtransit } from '../src/data/microtransit.ts'
import { paratransit } from '../src/data/paratransit.ts'
import type { Answer } from '../src/data/answering.ts'
import { areaProfile, coverage, reach } from '../src/data/answers.ts'
import { cost } from '../src/data/costs.ts'
import { demand } from '../src/data/demand.ts'
import { equity } from '../src/data/equity.ts'
import { frequency } from '../src/data/frequency.ts'
import { ridership } from '../src/data/ridership.ts'
import { routeReach } from '../src/data/routeReach.ts'
import { stops } from '../src/data/stops.ts'
import { times } from '../src/data/times.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { lengthMi } from '../src/engines/paths.ts'
import type { Counts } from '../src/engines/people.ts'
import { boardingsAt, setRiders } from '../src/project/riders.ts'
import { drawingsOf } from '../src/project/transit.ts'
import type { AnalysisKind, AreaProfile, Coverage, CoverageResult, Id, NearRule, Project, Result, ResultOf } from '../src/project/types.ts'

type Counted = Record<'residents' | 'jobs', number> & { households: number }
const expected = JSON.parse(readFileSync(new URL('fixtures/denver/expected.json', import.meta.url), 'utf8')) as {
  area: Counted
  coverage: Record<string, { all: Counted; frequent: Counted; routes: Record<string, Counted> }>
  buffers: Record<string, Counted & { squareMeters: number }>
}
Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
const down = new Set<string>()
mock.method(globalThis, 'fetch', async (address: string) => {
  if ([...down].some((part) => address.includes(part))) return new Response('', { status: 403 })
  return address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))
})

const JOB = { adaArea, paratransit, microtransit, commingling, flows: commuteFlows, areaProfile, coverage, reach, equity, demand, ridership, routeReach, times, frequency, cost, stops }
const tools = { pause: async () => {}, progress: () => {} }
/** A result as the app adds it, with these inputs instead of its own. */
function made<K extends AnalysisKind>(project: Project, kind: K, inputs: Partial<ResultOf<K>['inputs']> = {}, selected: Id[] = []): ResultOf<K> {
  const start = ANALYSES[kind].start(project, selected)!
  return { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
}
const askedOf = async (project: Project, result: Result) => (await (JOB[result.kind] as (question: unknown, use: typeof tools) => Promise<Answer<never>>)(questionOf(project, result), tools))
async function answer<K extends AnalysisKind>(project: Project, kind: K, inputs?: Partial<ResultOf<K>['inputs']>, selected?: Id[]): Promise<NonNullable<ResultOf<K>['output']>> {
  const found = await askedOf(project, made(project, kind, inputs, selected))
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
const close = (figure: { value: number | null } | undefined, wanted: number, off = 1e-6) => assert.ok(figure && Math.abs(figure.value! - wanted) <= wanted * off, `${figure?.value}, expected ${wanted}`)
const same = ({ residents, jobs }: Counts, wanted: Counted) => { close(residents, wanted.residents); assert.equal(jobs.value, wanted.jobs) }

const project = denver()
const routes = Object.values(project.transitRoutes)
const idOf = (number: string) => routes.find((route) => route.number === number)!.id
const named = (name: string) => Object.values(project.features).find((feature) => feature.name === name)!.id
const straight = (miles: number): NearRule => ({ along: 'straight', miles })
const FREQUENT = ['15', '0', '40']

// First, before any jobs are held.
test('without the jobs file the rest is still answered', async () => {
  down.add('years.json')
  const withoutJobs = await answer(project, 'coverage')
  assert.deepEqual([withoutJobs.near.at(-1)!.jobs, typeof withoutJobs.near[0]!.residents.value], [{ value: null, problem: 'failed' }, 'number'])
  const profile = await answer(project, 'areaProfile')
  assert.deepEqual([profile.counts.jobs, typeof profile.total.residents!.value, profile.areas[0]!.values.jobDensity], [{ value: null, problem: 'failed' }, 'number', null])
  down.clear()
})

for (const miles of [0.5, 0.25]) {
  test(`coverage of ${miles} miles is what the current app gives`, async () => {
    const wanted = expected.coverage[`${miles} mi, 64 sides`]!
    const found = await answer(project, 'coverage', { near: { bus: straight(miles) }, time: undefined })
    same(found.whole!, expected.area)
    same(found.near.at(-1)!, wanted.all)
    // A transit route by itself is as frequent as there. Two that share stops now add up, which here changes nothing at 15 minutes.
    same(found.near[1]!, wanted.frequent)
    for (const [number, counted] of Object.entries(wanted.routes)) same(found.routes[idOf(number)] as Counts, counted)
    assert.deepEqual(routes.filter(({ id }) => found.routes[id]!.every! <= 15).map(({ number }) => number).sort(), [...FREQUENT].sort())
    // It draws 32 sides around a stop there, where this draws 64: a hundredth of a percent of the residents, or a few thousandths near fewer.
    const now = expected.coverage[`${miles} mi, 32 sides`]!
    close(found.near.at(-1)!.residents, now.all.residents, 0.01)
    close(found.near[1]!.residents, now.frequent.residents, 0.01)
    // What is drawn is inside the study area, and nothing twice.
    const area = project.features[project.study.areaId!]
    assert.ok(area?.type === 'polygon' && found.parts.reduce((sum, parts) => sum + areaSqMi(parts), 0) < areaSqMi(area.parts))
  })
}

test('the study area starts out as what percentages are of, and a coverage result can have its own', async () => {
  assert.equal(project.study.areaId, named('East Denver study area'))
  const without = structuredClone(project)
  without.study.areaId = null
  assert.equal((await answer(without, 'coverage')).whole, null)
  const own = await answer(without, 'coverage', {}, [named('East Denver study area')])
  assert.equal(own.whole!.jobs.value, expected.area.jobs)
  assert.deepEqual(own, await answer(project, 'coverage'))
})

test('residents near one transit route only are those lost without it', async () => {
  const near = { bus: straight(0.5) }
  const all = await answer(project, 'coverage', { near })
  const id = idOf('24')
  const others = await answer(project, 'coverage', { near, routes: routes.map((route) => route.id).filter((one) => one !== id) })
  close({ value: all.routes[id]!.alone }, all.near.at(-1)!.residents.value! - others.near.at(-1)!.residents.value!)
})

test('a transit route that does not run that day covers nothing, and one without times is in the last class', async () => {
  const changed = structuredClone(project)
  const [saturday, untimed] = [changed.transitRoutes[idOf('15')]!, changed.transitRoutes[idOf('0')]!]
  saturday.schedule = { ...saturday.schedule, weekday: [] }
  untimed.schedule = { weekday: [], saturday: [], sunday: [] }
  if (!saturday.schedule.saturday.length) saturday.schedule.saturday = [{ from: 360, to: 1200, everyMin: 10 }]
  const found = await answer(changed, 'coverage')
  assert.deepEqual([found.routes[saturday.id]!.every, found.routes[saturday.id]!.residents.value], [null, 0])
  assert.equal(found.routes[untimed.id]!.every, null)
  assert.ok(found.routes[untimed.id]!.residents.value! > 1000)
  const only = await answer(changed, 'coverage', { routes: [untimed.id] })
  assert.deepEqual([only.near.slice(0, 4).map(({ residents }) => residents.value), only.near[4]!.residents.value! > 1000], [[0, 0, 0, 0], true])
})

test('coverage of 100 stops takes less than two seconds once everything is downloaded', async () => {
  await answer(project, 'coverage')
  const since = performance.now()
  await answer(project, 'coverage')
  assert.ok(performance.now() - since < 2000)
})

test('a line gives the residents, households, jobs and area that the current app gives', async () => {
  const wanted = expected.buffers['Speer–Leetsdale concept']!
  const { total, each, counts } = await answer(project, 'areaProfile', {}, [named('Speer–Leetsdale concept')])
  close(total.residents, wanted.residents)
  // Households are shared out by 2020 homes here, and by residents in version 2, which gives 41,239.
  close(total.households, 41_418, 1e-4)
  close(counts.residents, wanted.residents)
  assert.equal(total.jobs!.value, wanted.jobs)
  close(total.sqMi, wanted.squareMeters / 1609.344 ** 2, 0.01)
  assert.deepEqual(Object.values(each), [total])
})

test('several things are profiled each by itself, and together with each spot once', async () => {
  const ids = [idOf('15'), idOf('24')]
  const near = straight(0.5)
  const both = await answer(project, 'areaProfile', { ids, near })
  const [first, second] = ids.map((id) => both.each[id]!.residents!.value!)
  assert.ok(both.total.residents!.value! > Math.max(first!, second!) && both.total.residents!.value! < first! + second!)
  assert.deepEqual((await answer(project, 'areaProfile', { ids: [ids[1]!], near })).total, both.each[ids[1]!])
})

test('the map of a profile can be of hexagons or polygons, with the same totals', async () => {
  const id = named('East Denver study area')
  const usual = await answer(project, 'areaProfile', {}, [id])
  const sqMi = areaSqMi((project.features[id] as { parts: [number, number][][][] }).parts)
  const hexagons = await answer(project, 'areaProfile', { geography: { kind: 'hex', acres: 160 } }, [id])
  assert.deepEqual(without(hexagons), without(usual))
  assert.ok(hexagons.areas.length > sqMi * 3 && hexagons.areas.every(({ geoid }) => geoid.length < 11))
  // Only at the edge is a hexagon cut, and it still says what all of it has.
  assert.ok(hexagons.areas.filter(({ parts }) => areaSqMi(parts) > 0.249).length > 10)
  const averageOf = (areas: typeof usual.areas, name: string) => { const all = areas.map(({ parts, values }) => ({ sqMi: areaSqMi(parts), value: values[name] ?? 0 })); return all.reduce((sum, one) => sum + one.sqMi * one.value, 0) / all.reduce((sum, one) => sum + one.sqMi, 0) }
  for (const name of ['residentDensity', 'jobDensity', 'householdDensity']) assert.ok(Math.abs(averageOf(hexagons.areas, name) / averageOf(usual.areas, name) - 1) < 0.08, `${name} ${averageOf(hexagons.areas, name)} ${averageOf(usual.areas, name)}`)
  assert.ok(hexagons.areas.some(({ values }) => values.poverty! > 5))
  const polygons = await answer(project, 'areaProfile', { geography: { kind: 'custom', ids: [id] } }, [id])
  assert.deepEqual(polygons.areas.map(({ name }) => name), ['East Denver study area'])
  close({ value: polygons.areas[0]!.values.residentDensity! }, usual.total.residentDensity!.value!, 0.02)
  close({ value: polygons.areas[0]!.values.poverty! }, usual.total.poverty!.value!, 0.02)
  // Without a polygon there is nothing to answer yet.
  assert.equal(questionOf(project, made(project, 'areaProfile', { geography: { kind: 'custom', ids: [] } }, [id])), null)
})
const without = ({ areas: _, ...rest }: AreaProfile) => rest

test('an area half inside keeps its poverty rate and density', async () => {
  // Half of one block group: from its western edge to the middle.
  const { areas } = await answer(project, 'areaProfile', {}, [named('East Denver study area')])
  const area = areas.filter(({ values }) => values.poverty! > 5 && values.residentDensity! > 5000)[20]!
  const lngs = area.parts.flat(2).map(([lng]) => lng)
  const lats = area.parts.flat(2).map(([, lat]) => lat)
  const [west, east, south, north] = [Math.min(...lngs), Math.max(...lngs), Math.min(...lats), Math.max(...lats)]
  const middle = (west + east) / 2
  const cut = structuredClone(project)
  cut.features.half = { type: 'polygon', id: 'half', name: 'Half', parts: [[[[west, south], [middle, south], [middle, north], [west, north], [west, south]]]] }
  cut.study.census.partial = 'land'
  const half = (await answer(cut, 'areaProfile', {}, ['half'])).areas.find(({ geoid }) => geoid === area.geoid)!
  assert.ok(areaSqMi(half.parts) < areaSqMi(area.parts) * 0.8)
  assert.deepEqual([half.values.poverty, half.values.residentDensity], [area.values.poverty, area.values.residentDensity])
  // The current app's way: its figures times the share that is inside.
  assert.notEqual(half.values.poverty, area.values.poverty! * (areaSqMi(half.parts) / areaSqMi(area.parts)))
})

test('a demand map has everyone, and those that transit does not reach', async () => {
  const all = await answer(project, 'demand')
  const sum = (some: typeof all, of: 'residents' | 'jobs' | 'homes' | 'noVehicle') => some.hexagons.reduce((total, hexagon) => total + hexagon[of], 0)
  close(all.counts.residents, sum(all, 'residents'), 1e-4)
  close(all.counts.jobs, sum(all, 'jobs'), 1e-4)
  // Hexagons at the edge count who is inside, so the map has as many people as the study area.
  assert.ok(Math.abs(sum(all, 'residents') / expected.area.residents - 1) < 0.001, `${sum(all, 'residents')} ${expected.area.residents}`)
  assert.ok(Math.abs(sum(all, 'jobs') / expected.area.jobs - 1) < 0.001, `${sum(all, 'jobs')} ${expected.area.jobs}`)
  assert.ok(sum(all, 'homes') * 0.05 < sum(all, 'noVehicle') && sum(all, 'noVehicle') < sum(all, 'homes') * 0.2)
  const demandIn = all.hexagons.map(({ riders, jobs }) => riders + 2 * jobs)
  assert.deepEqual(demandIn, demandIn.toSorted((a, b) => b - a))
  // People without a vehicle ride most here, and those with several least.
  const [none, one, more] = all.ratios[0]!
  assert.ok(none > 3 && one < none && more < one && more > 0.2)
  const without = await answer(project, 'demand', { without: { routes: 'all' } })
  const near = (await answer(project, 'coverage')).near.at(-1)!
  // What is gone lives near a stop in the study area.
  const gone = sum(all, 'residents') - sum(without, 'residents')
  assert.ok(Math.abs(gone / near.residents.value! - 1) < 0.005, `${gone} ${near.residents.value}`)
  const frequent = await answer(project, 'demand', { without: { routes: 'all', frequentMin: 15 } })
  assert.ok(sum(frequent, 'residents') > sum(without, 'residents') && sum(frequent, 'residents') < sum(all, 'residents'))
})

test('a study area has the same people in every analysis', async () => {
  const id = named('East Denver study area')
  const [{ total }, found, { whole, groups }] = [await answer(project, 'areaProfile', {}, [id]), await answer(project, 'demand'), await answer(project, 'coverage')]
  const sum = (of: 'residents' | 'homes' | 'noVehicle' | 'poverty' | 'over64' | 'young') => found.hexagons.reduce((all, hexagon) => all + hexagon[of], 0)
  // Each hexagon is rounded.
  for (const [figure, mapped] of [['residents', 'residents'], ['households', 'homes'], ['noVehicleCount', 'noVehicle'], ['povertyCount', 'poverty'], ['over64Count', 'over64'], ['youngCount', 'young']] as const) close(total[figure], sum(mapped), 1e-3)
  close(whole!.residents, total.residents!.value!)
  for (const group of ['poverty', 'noVehicle', 'over64', 'minority', 'under18']) close({ value: groups.find((one) => one.id === group)!.whole }, total[`${group}Count`]!.value!, 1e-6)
})

test('areas that overlap are each whole, and their total has what they share once', async () => {
  const { limits: _, ...copy } = { limits: 0, ...structuredClone(project) }
  const box = (west: number, east: number) => [[[[west, 39.70], [east, 39.70], [east, 39.74], [west, 39.74], [west, 39.70]]]] as never
  for (const [id, west, east] of [['west', -104.97, -104.94], ['east', -104.955, -104.925], ['union', -104.97, -104.925]] as const) copy.features[id] = { type: 'polygon', id, name: id, parts: box(west, east) }
  const on = async (ids: string[]) => (await answer(copy, 'demand', { areaId: 'union', geography: { kind: 'custom', ids } }))
  const [both, west, east, union] = [await on(['west', 'east']), await on(['west']), await on(['east']), await on(['union'])]
  const residents = (output: typeof both) => output.hexagons.map((one) => one.residents).toSorted((a, b) => a - b)
  const apart = [...residents(west), ...residents(east)].toSorted((a, b) => a - b)
  residents(both).forEach((one, i) => assert.ok(Math.abs(one - apart[i]!) < 1e-6 * one + 1e-6))
  assert.ok(apart[0]! + apart[1]! > union.counts.residents.value! * 1.1)
  close(both.counts.residents, union.counts.residents.value!, 0.001)
})

test('places that are separate areas each have what is around them alone, and their total has shared land once', async () => {
  const copy = structuredClone(project)
  for (const [id, lng] of [['first', -104.96], ['next', -104.945]] as const) copy.features[id] = { type: 'point', id, name: id, at: [lng, 39.72], role: null } as never
  const within = { along: 'straight', miles: 0.75 } as const
  const on = (around: string[], separate?: true) => answer(copy, 'demand', { around, within, ...(separate && { separate }) })
  const [apart, whole, first, next] = [await on(['first', 'next'], true), await on(['first', 'next']), await on(['first']), await on(['next'])]
  assert.deepEqual(Object.values(apart.areas!).map(({ name }) => name), ['first', 'next'])
  const residents = Object.keys(apart.areas!).map((id) => apart.hexagons.find((one) => one.id === Number(id))!.residents)
  ;[first, next].forEach(({ counts }, i) => assert.ok(Math.abs(residents[i]! / counts.residents.value! - 1) < 0.001, `${residents[i]} ${counts.residents.value}`))
  assert.ok(residents[0]! + residents[1]! > whole.counts.residents.value! * 1.1)
  close(apart.counts.residents, whole.counts.residents.value!, 0.001)
})

test('travel times count the people of the study area', async () => {
  const { hexagons } = await answer(project, 'times')
  const total = hexagons.reduce((sum, { residents }) => sum + residents, 0)
  assert.ok(Math.abs(total / expected.area.residents - 1) < 0.001, `${total} ${expected.area.residents}`)
})

test('what a transit route connects is the same whatever it runs', async () => {
  const before = await answer(project, 'routeReach')
  assert.deepEqual(before.routes.map(({ key }) => key).sort(), routes.map(({ id }) => id).sort())
  const [one, of] = [(output: typeof before, id: Id) => output.routes.find(({ key }) => key === id)!, idOf('24')]
  const same = expected.coverage['0.5 mi, 64 sides']!
  const near = await answer(project, 'routeReach', { routes: [of] })
  assert.deepEqual(near.routes[0], one(before, of))
  assert.ok(Math.abs((await answer(withNear(0.5), 'routeReach', { routes: [of] })).routes[0]!.residents - same.routes['24']!.residents) < same.routes['24']!.residents * 0.15)
  const changed = structuredClone(project)
  const schedule = changed.transitRoutes[of]!.schedule
  schedule.weekday = schedule.weekday.map((band) => ({ ...band, everyMin: band.everyMin / 2 }))
  const more = one(await answer(changed, 'routeReach'), of)
  const still = (route: typeof more) => ({ ...route, every: 0, trips: 0, to: 0, segments: route.segments!.all.map((part) => ({ ...part, every: 0, hours: 0 })) })
  assert.deepEqual(still(more), still(one(before, of)))
  assert.ok(more.trips > one(before, of).trips * 1.8 && more.every! < one(before, of).every!)
  schedule.weekday = []
  const none = one(await answer(changed, 'routeReach'), of)
  assert.deepEqual([none.reached, none.supports, none.trips, none.every], [one(before, of).reached, one(before, of).supports, 0, null])
  const [short, long] = [await answer(project, 'routeReach', { minutes: 20 }), await answer(project, 'routeReach', { minutes: 90 })]
  assert.ok(one(short, of).reached!.jobs < one(before, of).reached!.jobs && one(before, of).reached!.jobs < one(long, of).reached!.jobs)
  // Given long enough it is about everyone who lives and works near it.
  assert.ok(Math.abs(one(long, of).reached!.jobs - one(long, of).jobs) < one(long, of).jobs * 0.01)
})
test('the stretches of a route add up to the route, and one stretch as long as the route is the route', async () => {
  const [whole, own] = [await answer(project, 'routeReach'), await answer(project, 'routeReach', { segments: { leastMi: 1 } })]
  const costs = await answer(project, 'cost')
  assert.deepEqual(own.routes.map(({ key }) => key).sort(), whole.routes.map(({ key }) => key).sort())
  // Hiding the segments changes nothing about them, so that they are there at once.
  assert.deepEqual(whole, own)
  assert.deepEqual((await answer(project, 'routeReach', { segments: { leastMi: 1, hidden: true } })), own)
  for (const { key, segments, ...same } of own.routes) {
    const { all, off = { residents: 0, jobs: 0 } } = segments!
    assert.ok(all.length > 0)
    for (const people of ['residents', 'jobs'] as const) assert.ok(Math.abs(all.reduce((sum, one) => sum + one[people], off[people]) - same[people]) <= all.length, `${people} of ${key}`)
    assert.ok(Math.abs(all.reduce((sum, { hours }) => sum + hours!, 0) - costs.routes[key]!.year.hours) <= all.length, `hours of ${key}`)
    all.forEach(({ from, to }, i) => { assert.ok(all.length === 1 || to - from >= 0.99); if (i) assert.equal(from, all[i - 1]!.to) })
    // Drawn without short turns, so that every stretch has the frequency of the route.
    assert.deepEqual([...new Set(all.map(({ every }) => every))], [same.every])
  }
  // Each stop with a place on the path is on one of them.
  for (const { key, segments } of own.routes) {
    const stops = segments!.all.flatMap((one) => one.stops!)
    assert.ok(stops.length > 1 && new Set(stops).size === stops.length, key)
  }
  const [busy] = own.routes
  const { all: parts } = busy!.segments!
  const counted = structuredClone(project)
  parts[0]!.stops!.slice(0, 2).forEach((id, i) => setRiders(counted, id, 'weekday', 10 + i))
  assert.deepEqual([boardingsAt(counted, parts[0]!.stops!, 'weekday'), boardingsAt(counted, parts[0]!.stops!, 'sunday')], [{ boardings: 21, counted: 2 }, null])
  const long = await answer(project, 'routeReach', { segments: { leastMi: 100 } })
  for (const { segments, supports } of long.routes) assert.deepEqual(segments!.all.map((one) => one.supports), [supports])
  assert.ok(own.routes.some(({ segments }) => segments!.all.length > 1))
  const [line] = (await answer(project, 'routeReach', { segments: { leastMi: 1 } }, [named('Speer–Leetsdale concept')])).routes
  assert.deepEqual([line!.segments!.all[0]!.start, line!.segments!.all[0]!.every, line!.segments!.all[0]!.hours], ['', null, null])
})
test('a route and its segments stand at the same place in the network whichever routes are asked about', async () => {
  assert.equal((await answer(project, 'routeReach')).routes.some(({ ranks }) => ranks), false)
  // Ten transit routes, two of each, and one that is in neither network.
  const more = structuredClone(project)
  for (const { id } of routes) { more.transitRoutes[`${id}-2`] = { ...structuredClone(more.transitRoutes[id]!), id: `${id}-2` }; more.order.push(`${id}-2`) }
  const all = await answer(more, 'routeReach')
  assert.equal(all.routes.length, 10)
  for (const { ranks, segments, density } of all.routes) {
    assert.equal(ranks!.density, Math.max(1, 10 * all.routes.filter((other) => other.density! < density!).length))
    for (const part of segments!.all) assert.ok(part.ranks!.density >= 1 && part.ranks!.density <= 99)
  }
  const of = idOf('24')
  const { counts, routes: [own] } = await answer(more, 'routeReach', { routes: [of] })
  assert.deepEqual(own, all.routes.find(({ key }) => key === of))
  assert.ok(counts.residents.value! < all.counts.residents.value!)
  const line = named('Speer–Leetsdale concept')
  assert.ok((await answer(more, 'routeReach', { routes: [], lines: [line] })).routes[0]!.ranks!.density >= 1)
})
const withNear = (miles: number) => { const changed = structuredClone(project); changed.study.near.bus = straight(miles); return changed }

test('a line connects as much as a transit route along it before it has stops', async () => {
  const start = ANALYSES.routeReach.start(project, [named('Speer–Leetsdale concept')])!
  assert.deepEqual([start.inputs.routes, start.inputs.lines], [[], [named('Speer–Leetsdale concept')]])
  const own = await answer(project, 'routeReach', {}, [named('Speer–Leetsdale concept')])
  assert.deepEqual([own.routes.length, own.routes[0]!.trips, own.routes[0]!.every, own.routes[0]!.reached!.jobs > 0], [1, 0, null, true])
  const copied = structuredClone(project)
  const path = copied.features[drawingsOf(copied.transitRoutes[idOf('40')]!)[0]!]!
  copied.features.copy = { ...structuredClone(path), id: 'copy', name: 'Copy' }
  copied.order.push('copy')
  for (const { patterns } of copied.transitRoutes[idOf('40')]!.directions) for (const pattern of patterns) pattern.stopIds = []
  const both = await answer(copied, 'routeReach', { routes: [idOf('40')], lines: ['copy'] })
  const [first, second] = [both.routes.find(({ key }) => key === 'copy')!, both.routes.find(({ key }) => key !== 'copy')!]
  const place = ({ reached, residents, jobs, supports }: typeof first) => ({ reached, residents, jobs, supports })
  assert.deepEqual(place(first), place(second))
})

test('travel times are to a place, between places, and to jobs', async () => {
  const hub = named('Cherry Creek hub')
  const to = await answer(project, 'times', {}, [hub])
  const jobs = await answer(project, 'times')
  assert.equal(to.hexagons.length, jobs.hexagons.length)
  // The hexagon it is in is the closest.
  const quickest = to.hexagons.reduce((least, hexagon) => (hexagon.value !== null && hexagon.value < least.value! ? hexagon : least), { id: 0, value: 999, residents: 0 })
  assert.ok(quickest.value! < 12)
  const longer = await answer(project, 'times', { minutes: 60 })
  assert.ok(longer.hexagons.every(({ id, value }, i) => id === jobs.hexagons[i]!.id && value! >= jobs.hexagons[i]!.value!))
  const between = await answer(project, 'times', {}, [hub, named('Evans Station'), named('Colfax & Colorado hub')])
  assert.equal(between.pairs.length, 6)
  for (const { minutes, walk, wait, ride } of between.pairs) assert.ok(minutes === null || Math.abs(minutes - walk - wait - ride) < 0.21)
  assert.equal(ANALYSES.times.start({ ...project, transitRoutes: {} }, [hub]), null)
})

test('changing anything a result uses changes its question, and nothing else does', () => {
  const result = made(project, 'coverage') as CoverageResult
  const before = JSON.stringify(questionOf(project, result))
  const with_ = (change: (draft: Project, own: CoverageResult) => void) => {
    const [draft, own] = [structuredClone(project), structuredClone(result)]
    change(draft, own)
    return JSON.stringify(questionOf(draft, own))
  }
  const stop = Object.values(project.features).find((feature) => feature.type === 'point' && feature.role === 'stop')!.id
  const changes: Record<string, (draft: Project, own: CoverageResult) => void> = {
    time: (_, { inputs }) => { inputs.time = 'AM peak' },
    'start of midday': ({ study }) => { study.dayParts[2]!.from = 600 },
    routes: (_, { inputs }) => { inputs.routes = [idOf('15')] },
    day: (_, { inputs }) => { inputs.day = 'sunday' },
    'study day': ({ study }) => { study.day = 'sunday' },
    area: (_, { inputs }) => { delete inputs.areaId },
    distance: ({ study }) => { study.near.bus = straight(0.3) },
    'own distance': (_, { inputs }) => { inputs.near = { bus: straight(0.3) } },
    'census year': ({ study }) => { study.census.year = 2023 },
    'partly inside': ({ study }) => { study.census.partial = 'whole' },
    stop: ({ features }) => { (features[stop] as { at: number[] }).at[0]! += 0.001 },
    schedule: ({ transitRoutes }) => { transitRoutes[idOf('24')]!.schedule.weekday = [{ from: 300, to: 1200, everyMin: 10 }] },
  }
  // Without any times on a Sunday, a transit route covers nothing.
  for (const [name, change] of Object.entries(changes)) assert.notEqual(with_(change), before, name)
  assert.equal(with_(({ features, study }) => {
    study.areaId = null // The result keeps the original area even if another area becomes active.
    features[stop]!.name = 'Other'
    features[stop]!.look = { color: '#000000' }
    study.near.point = straight(2)
    study.cost.perHour = 1
    // It follows no streets.
    study.walking.speedMph = 4
    study.walking.closedStreets = [1]
  }), before)
})

test('what could not be downloaded is said, and nothing is made up', async () => {
  const changed = structuredClone(project)
  changed.study.census.year = 2022
  down.add('acs')
  assert.deepEqual(await askedOf(changed, made(changed, 'coverage')), { problem: 'failed' })
  down.clear()
  down.add('overture').add('overpass')
  const walked = made(project, 'coverage', { near: { bus: { along: 'streets', miles: 0.25 } } })
  assert.deepEqual(await askedOf(project, walked), { problem: 'streets' })
  assert.deepEqual(await askedOf(project, made(project, 'reach')), { problem: 'streets' })
  down.clear()
  const wide = structuredClone(project)
  wide.features.wide = { type: 'polygon', id: 'wide', name: 'Wide', parts: [[[[-108, 37], [-102, 37], [-102, 41], [-108, 41], [-108, 37]]]] }
  assert.deepEqual(await askedOf(wide, made(wide, 'areaProfile', { ids: ['wide'] })), { problem: 'tooLarge' })
})

test('an analysis starts with what is selected, and only with what it can be about', () => {
  const [point, line, area] = [Object.values(project.features).find((feature) => feature.type === 'point' && !feature.role)!.id, named('Speer–Leetsdale concept'), project.study.areaId!]
  const profile = (selected: Id[]) => ANALYSES.areaProfile.start(project, selected)!.inputs.ids
  assert.deepEqual(profile([line]), [line])
  assert.deepEqual(profile([]), [area])
  assert.equal(ANALYSES.coverage.start(project, [line])!.inputs.routes, 'all')
  assert.deepEqual(ANALYSES.coverage.start(project, [idOf('15')])!.inputs.routes, [idOf('15')])
  assert.deepEqual(ANALYSES.reach.start(project, [point])!.inputs, { ids: [point], minutes: [5, 10, 15] })
  assert.equal(ANALYSES.reach.start(project, [])!.inputs.ids.length, 3)
  const empty = { ...project, features: {}, transitRoutes: {}, order: [], study: { ...project.study, areaId: null } }
  // The setup of a Travelshed offers to add a point.
  assert.deepEqual(ANALYSES.reach.start(empty, [])!.inputs.ids, [])
  for (const kind of ['areaProfile', 'coverage', 'demand', 'routeReach', 'times'] as const) assert.equal(ANALYSES[kind].start(empty, []), null)
  // The frequency of a transit route starts with midday everywhere.
  assert.deepEqual([ANALYSES.coverage, ANALYSES.frequency, ANALYSES.routeReach].map(({ start }) => (start(project, [])!.inputs as { time?: string }).time), ['Midday', 'Midday', 'Midday'])
  assert.deepEqual(ANALYSES.frequency.start(project, [line])!.inputs.lines, [line])
})

test('a map of a profile has five classes, and says when an area has no figure', async () => {
  const result = made(project, 'areaProfile')
  result.output = await answer(project, 'areaProfile')
  const { unit, classes, shapes } = shownResult({ ...result, shade: 'income' })
  assert.equal(unit, 'Median household income')
  assert.equal(new Set(classes.map(({ color }) => color)).size, 5)
  assert.ok(classes.every((_, at) => shapes.some((shape) => shape.at === at)))
  assert.ok(shapes.some(({ at }) => at === null))
  assert.match(classes.map(({ label }) => label).join(), /^Up to \$[\d,]+,\$[\d,]+–\$[\d,]+,.*,Over \$[\d,]+$/)
  const quantiles = shownResult({ ...result, shade: 'income', look: { method: 'quantile' } })
  const sizes = quantiles.classes.map((_, at) => quantiles.shapes.filter((shape) => shape.at === at).length)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) < 10, sizes.join())
  // A count is shown by how many there are per square mile.
  assert.equal(shownResult(result).unit, 'Residents per sq mi')
})

test('coverage is drawn in five classes, the more frequent the darker', () => {
  const output = { parts: [[], [[[[0, 0], [1, 0], [1, 1], [0, 0]]]], [], [], []], near: [], groups: [], whole: null, routes: {} } as unknown as Coverage
  const { classes, shapes } = shownResult({ ...made(project, 'coverage'), output })
  assert.deepEqual(classes.map(({ label }) => label), ['Every 10 min or better', 'Every 15 min', 'Every 30 min', 'Every 60 min', 'Less often'])
  const light = (color: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(color.slice(at, at + 2), 16), 0)
  assert.ok(classes.every(({ color }, i) => !i || light(color) > light(classes[i - 1]!.color)))
  assert.deepEqual(shapes.filter(({ parts }) => parts.length).map(({ at }) => at), [1])
})

test('the groups of people near transit are at most everyone in the area, and more in each class', async () => {
  const { groups, near, whole } = await answer(project, 'coverage')
  assert.deepEqual(groups.map(({ id }) => id), ['minority', 'poverty', 'noVehicle', 'over64', 'under18'])
  for (const { id, near: own, whole: all } of groups) {
    assert.equal(own.length, near.length)
    assert.ok(own.every((value, i) => value >= (own[i - 1] ?? 0)) && own.at(-1)! <= all! && all! < whole!.residents.value!, id)
  }
  // Without an area there is nothing they are out of.
  const wide = structuredClone(project)
  wide.study.areaId = null
  assert.ok((await answer(wide, 'coverage')).groups.every(({ whole: all }) => all === null))
})

test('a street has the frequency of what runs on it at that time', async () => {
  const at = async (inputs: Partial<ResultOf<'frequency'>['inputs']> = {}) => (await answer(project, 'frequency', inputs)).streets
  const [midday, evening] = [await at(), await at({ time: 'Evening' })]
  const alone = (streets: typeof midday, number: string) => streets.find(({ routes: own }) => own.join() === idOf(number))!
  assert.deepEqual([alone(midday, '0').every, alone(midday, '15').every], [12, 10])
  assert.ok(alone(evening, '0').every! > 12)
  // Every mile of a transit route is in there once.
  const [only] = await at({ routes: [idOf('15')] })
  const path = drawingsOf(project.transitRoutes[idOf('15')]!).map((id) => project.features[id]!)[0]!
  assert.ok(path.type !== 'point' && 'path' in path && Math.abs(only!.miles - lengthMi(path.path)) < 0.1, String(only!.miles))
  assert.deepEqual((await at({ routes: [idOf('24')], day: 'sunday', time: 'Early' })).length, 0)
})

test('the streets of service levels have all revenue hours of the day', async () => {
  const found = await answer(project, 'frequency')
  const costs = await answer(project, 'cost', {})
  const hours = found.streets.reduce((sum, { trips }) => sum + trips!.hours, found.idle!.hours)
  assert.ok(Math.abs(hours - costs.days.weekday!.hours) < 0.2, `${hours} ${costs.days.weekday!.hours}`)
  assert.deepEqual(new Set(found.routes!.map(({ id }) => id)), new Set(Object.keys(costs.routes).filter((id) => costs.routes[id]!.days.weekday)))
  const area = await answer(project, 'frequency', { areaId: project.study.areaId! })
  assert.ok(area.streets.length > 0 && area.streets.reduce((sum, { miles }) => sum + miles, 0) <= found.streets.reduce((sum, { miles }) => sum + miles, 0))
  // Corridors are nothing until one is chosen.
  assert.equal(questionOf(project, made(project, 'frequency', { lines: [] })), null)
})

test('as many people are near transit by any measure, each once and in the best class', async () => {
  const often = await answer(project, 'coverage')
  const people = ({ residents, jobs }: Counts) => [Math.round(residents.value!), jobs.value]
  for (const [metric, count] of [['standard', 2], ['first', 5], ['last', 5], ['span', 5], ['active', 5], ['trips', 5], ['days', 7]] as const) {
    const found = await answer(project, 'coverage', { metric, ...(metric === 'standard' && { target: 15 }) })
    assert.deepEqual([found.metric, found.near.length, found.parts.length], [metric, count, count])
    assert.ok(found.near.every(({ residents, jobs }, i, all) => residents.value! >= (all[i - 1]?.residents.value ?? 0) && jobs.value! >= (all[i - 1]?.jobs.value ?? 0)), metric)
    assert.deepEqual(people(found.near.at(-1)!), people(often.near.at(-1)!), metric)
    // A target of 15 minutes has those of the first two classes of the frequency.
    if (metric === 'standard') assert.deepEqual(people(found.near[0]!), people(often.near[1]!))
    // The map and the panel have the classes in the order of the streets, and the best of them stands out the most.
    const shown = shownResult({ ...made(project, 'coverage', { metric }), output: found })
    const streets = shownResult({ ...made(project, 'frequency', { metric }), output: { ...await answer(project, 'frequency', { metric }) } })
    assert.deepEqual(shown.classes.map(({ label }) => label), streets.classes.map(({ label }) => label), metric)
  }
})

test('a transit route is as frequent in the tables of every analysis: the average of both directions at midday', async () => {
  const time = 'Midday'
  const [people, streets, reached, costs] = [await answer(project, 'coverage', { time }), await answer(project, 'frequency', { time }), await answer(project, 'routeReach', { time }), await answer(project, 'cost', {})]
  const all = Object.keys(people.routes)
  assert.ok(all.length > 3 && all.some((id) => people.routes[id]!.every))
  for (const id of all) {
    const every = people.routes[id]!.every
    assert.equal(streets.routes!.find((one) => one.id === id)?.every ?? null, every, id)
    assert.equal(reached.routes.find(({ key }) => key === id)!.every, every, id)
    assert.equal(costs.routes[id]!.every, every, id)
  }
})

test('what is underserved supports transit that does not come, and nothing is with enough of it', async () => {
  const under = await answer(project, 'demand', { without: { routes: 'all', under: true, time: 'Midday' } })
  const all = await answer(project, 'demand')
  const total = (of: typeof all) => of.hexagons.reduce((sum, { residents }) => sum + residents, 0)
  assert.ok(under.hexagons.length > 0 && total(under) < total(all))
  assert.ok(under.hexagons.every(({ supports }) => supports !== undefined && supports < 3))
  // More of it leaves fewer, and none at all leaves everywhere that supports any.
  const changed = structuredClone(project)
  for (const route of Object.values(changed.transitRoutes)) route.schedule.weekday = [{ from: 300, to: 1440, everyMin: 10 }]
  assert.ok(total(await answer(changed, 'demand', { without: { routes: 'all', under: true, time: 'Midday' } })) < total(under))
  for (const route of Object.values(changed.transitRoutes)) route.schedule.weekday = []
  const none = await answer(changed, 'demand', { without: { routes: 'all', under: true, time: 'Midday' } })
  assert.ok(total(none) > total(under) && total(none) < total(all))
})

test('the stops of one transit route count the transfers to every other one', async () => {
  const all = await answer(project, 'stops', { routes: 'all' })
  const id = idOf('15')
  const one = await answer(project, 'stops', { routes: [id] })
  assert.ok(one.stops.length > 0 && one.stops.length < all.stops.length)
  assert.ok(one.stops.every(({ routes: own }) => own.length === 1 && own[0] === id))
  const transfersOf = (key: string) => all.stops.find((stop) => stop.key === key)!.transfers
  assert.ok(one.stops.some(({ transfers }) => transfers! > 0))
  assert.deepEqual(one.stops.map(({ transfers }) => transfers), one.stops.map(({ key }) => transfersOf(key)))
})
