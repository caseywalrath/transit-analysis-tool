// Transit feeds as layers, in the analyses, and as what is drawn: against a small timetable counted by hand.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { gunzipSync } from 'node:zlib'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { timetable, TRIPS, zipped } from './fixtures/timetable.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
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
import { copyRoute, feedFigures, readFeed, type FeedDrawing } from '../src/data/feeds.ts'
import { stops } from '../src/data/stops.ts'
import { times } from '../src/data/times.ts'
import { tripTo } from '../src/data/tripTo.ts'
import { writeFile } from '../src/data/writeFile.ts'
import { parseTime } from '../src/engines/gtfs/csv.ts'
import { feedFromTexts } from '../src/engines/gtfs/feed.ts'
import { routeFigures } from '../src/engines/gtfs/figures.ts'
import { distFt } from '../src/engines/paths.ts'
import { bandsOn, DAY_TYPES, tripsOn } from '../src/engines/schedule.ts'
import { setAda } from '../src/project/ada.ts'
import { addFeed } from '../src/project/addShapes.ts'
import { hasOwnAreas, nextReaching, reachingTo } from '../src/project/travelshed.ts'
import { resultProblems } from '../src/ui/warnings.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { brokenLinks } from '../src/project/check.ts'
import { addCopy } from '../src/project/copyRoute.ts'
import { assume, type AssumptionId } from '../src/project/assumptions.ts'
import { newProject } from '../src/project/create.ts'
import { wholeMinutes } from '../src/engines/timeline.ts'
import { canRun, feedOut } from '../src/project/gtfsOut.ts'
import { hoursOf } from '../src/project/timeline.ts'
import { modeOfType } from '../src/project/modes.ts'
import { everyOf, partsOf } from '../src/project/network.ts'
import { setRiders } from '../src/project/riders.ts'
import { isFeed, routeKey, stopKey, type FeedLayer } from '../src/project/routes.ts'
import type { AnalysisKind, Id, LngLat, Project, ReachResult, ResultOf } from '../src/project/types.ts'
import { openDatabase } from '../src/storage.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
const streets = gunzipSync(readFileSync(new URL('fixtures/near/streets.json.gz', import.meta.url)))
mock.method(globalThis, 'fetch', async (address: string | URL) => {
  const url = new URL(String(address))
  if (url.hostname.includes('overture')) return new Response('', { status: 403 })
  if (url.hostname.includes('overpass')) return new Response(streets)
  return url.pathname.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(url)))
})

const tools = { pause: async () => {}, progress: () => {} }
const files = openDatabase('files', ['files'])
/** Adds a feed as the app does. */
async function withFeed(draft: Project, zip: Uint8Array<ArrayBuffer>, id: Id): Promise<{ layer: FeedLayer; feed: FeedDrawing }> {
  await files.write([{ store: 'files', key: id, value: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) }])
  const feed = (await readFeed({ fileId: id }, tools))!
  const layer = draft.layers[addFeed(draft, { id, name: 'feed', kind: 'gtfs', bytes: zip.length }, feed.agency!.name, feed.busiest)]
  assert.ok(isFeed(layer))
  return { layer, feed }
}
const JOB = { adaArea, paratransit, microtransit, commingling, flows: commuteFlows, equity, areaProfile, coverage, reach, demand, ridership, routeReach, times, frequency, cost, stops }
async function ask<K extends AnalysisKind>(project: Project, kind: K, inputs: Partial<ResultOf<K>['inputs']> = {}, selected: string[] = []): Promise<Answer<NonNullable<ResultOf<K>['output']>>> {
  const start = ANALYSES[kind].start(project, selected)!
  const result = { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
  return (JOB[kind] as (question: unknown, use: typeof tools) => Promise<Answer<NonNullable<ResultOf<K>['output']>>>)(questionOf(project, result), tools)
}
/** One of the few places here, before it is worked out. */
const reachFrom = (ids: string[], inputs: Partial<ReachResult['inputs']>): ReachResult => ({ id: 'reach', name: '', kind: 'reach', inputsHash: '', output: null, inputs: { ids, minutes: [5, 10], ...inputs } })
async function answer<K extends AnalysisKind>(...given: Parameters<typeof ask<K>>): Promise<NonNullable<ResultOf<K>['output']>> {
  const found = await ask<K>(...given)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}

/** How someone gets to a spot from a result of a Travelshed. */
const tripFrom = async (project: Project, inputs: Partial<ReachResult['inputs']>, ids: string[], spot: LngLat) => {
  const found = await tripTo({ question: questionOf(project, reachFrom(ids, inputs)) as Parameters<typeof tripTo>[0]['question'], spot }, tools)
  assert.ok('output' in found)
  return found.output.trip
}

const city = newProject()
const { layer, feed } = await withFeed(city, zipped(timetable()), 'city')
const key = (id: string) => routeKey(layer.id, id)
const at = (id: string) => stopKey(layer.id, id)
const copyOf = async (draft: Project, id: string) => {
  const own = draft.layers[layer.id] as FeedLayer
  const { fileId, dates } = own.source
  return addCopy(draft, own, feed.routes.find((route) => route.id === id)!, (await copyRoute({ fileId, routeId: id, dates, parts: partsOf(draft.study) }, tools))!)
}

test('a feed says whose it is, when it applies, and what runs', async () => {
  assert.deepEqual([feed.agency!.name, feed.range, feed.problems], ['City Transit', { start: '20260101', end: '20261231' }, [{ problem: 'noPath', count: 608 }]])
  assert.deepEqual(feed.busiest, { weekday: '20260101', saturday: '20260103', sunday: '20260104' })
  assert.deepEqual(feed.routes.map(({ number, mode, color, paths }) => [number, mode, color, paths.length]), [['1', 'bus', '#c0562f', 1], ['2', 'bus', '#1f6fb2', 1], ['R', 'lightRail', '#2f855a', 1]])
  assert.deepEqual(feed.stops.find(({ id }) => id === 'b3'), { id: 'b3', name: 'Broadway & Colfax', code: '103', at: [-104.9875, 39.7402], routes: [0] })
  const { routes, stops: served } = (await feedFigures({ fileId: 'city', dates: feed.busiest, parts: partsOf(city.study), layoverShare: 13 }, tools))!
  for (const [id, trips] of Object.entries(TRIPS)) assert.deepEqual(routes[id]!.trips, trips)
  assert.deepEqual([routes.BR!.every, routes.BR!.runMinutes, routes.RL!.span.weekday], [{ weekday: 15, saturday: 60, sunday: null }, 20, [300, 1430]])
  assert.deepEqual([served.b3, served.b1], [{ weekday: 68, saturday: 24, sunday: 0 }, { weekday: 34, saturday: 12, sunday: 0 }])
})

test('the hours of a transit route are those of the direction with the most trips on each day', () => {
  const texts = timetable({ only: ['BR'] })
  // On Saturdays only the way back runs, and on weekdays it runs more.
  const gone = (line: string) => /BR-0-sa-/.test(line) || /BR-0-wk-(\d+)/.test(line) && Number(/BR-0-wk-(\d+)/.exec(line)![1]) > 2
  const less = Object.fromEntries(Object.entries(texts).map(([name, text]) => [name, text.split('\n').filter((line) => !gone(line)).join('\n')]))
  const figures = routeFigures(feedFromTexts(less), 'BR', { weekday: '20260105', saturday: '20260103', sunday: '20260104' }, [0, 360, 540, 900, 1080, 1260])!
  assert.deepEqual([figures.trips, tripsOn(figures.bands.weekday), tripsOn(figures.bands.saturday), figures.bands.sunday], [{ weekday: 37, saturday: 12, sunday: 0 }, 34, 12, []])
})

test('a spot in a Travelshed has the walk, the wait and each ride of a typical trip there', async () => {
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const project = structuredClone(city)
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.985, 39.7412], role: null }
  // York on Colfax: 7 minutes from Grant, every 20.
  const spot: LngLat = [-104.9598, 39.7411]
  const trip = (await tripFrom(project, { transit }, ['start'], spot))!
  assert.deepEqual(trip.steps.map(({ route, from, to, ride, path }) => [route, from, to, ride, path.length]), [[key('CX'), 'Colfax & Grant', 'Colfax & York', 7, 2]])
  const [{ walk, wait }] = trip.steps as [(typeof trip.steps)[number]]
  assert.ok(Math.abs(walk + wait + 7 + trip.last - trip.minutes) < 0.21 && walk > 0.5 && trip.last > 0.5)
  assert.equal(trip.from, 'start')
  assert.ok(trip.range[0] <= trip.minutes && trip.minutes <= trip.range[1] && trip.range[1] - trip.range[0] > 5 && trip.range[1] - trip.range[0] <= 20, String(trip.range))
  // Around the corner it is a walk, unless only transit counts, and nobody gets to where no transit goes.
  assert.deepEqual((await tripFrom(project, { transit }, ['start'], [-104.9845, 39.7412]))!.steps, [])
  assert.equal(await tripFrom(project, { transit: { ...transit, only: true } }, ['start'], [-104.6, 39.9]), null)
})

test('a trip to a location is told in the order in which it is ridden', async () => {
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const project = structuredClone(city)
  // From York on Colfax to a corner of Broadway: two rides.
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9872, 39.7111], role: null }
  const spot: LngLat = [-104.9598, 39.7411]
  const [there, back] = [(await tripFrom(project, { transit }, ['start'], spot))!, (await tripFrom(project, { transit, to: true }, ['start'], spot))!]
  assert.deepEqual([there.steps.length, there.steps[0]!.route, back.steps.length, back.steps[0]!.route, back.steps[1]!.route], [2, key('BR'), 2, key('CX'), key('BR')])
  assert.equal(back.steps[0]!.from, there.steps[1]!.to)
  assert.equal(back.steps[1]!.to, there.steps[0]!.from)
  // The first one waits for nobody, and someone who has to be there at a time comes before it.
  assert.equal(back.steps[0]!.wait, 0)
  const sum = back.steps.reduce((all, { walk, wait, ride }) => all + walk + wait + ride, back.last + (back.early ?? 0))
  assert.ok(Math.abs(sum - back.minutes) < 0.5, `${sum} ${back.minutes}`)
  assert.ok(back.leaves! + back.minutes >= 420 - 1 && back.leaves! + back.minutes <= 480, `${back.leaves}`)
  // Backward the walks are the same ones.
  assert.ok(Math.abs(back.steps[0]!.walk - there.last) < 0.11 && Math.abs(back.last - there.steps[0]!.walk) < 0.11)
})

test('a copy has the timetable\'s trips, times and stops, and stands in for the original', async () => {
  const project = structuredClone(city)
  const all = await answer(project, 'cost')
  const { routes } = (await feedFigures({ fileId: 'city', dates: feed.busiest, parts: partsOf(project.study), layoverShare: 13 }, tools))!
  for (const id of ['BR', 'CX', 'RL']) {
    const route = project.transitRoutes[await copyOf(project, id)]!
    for (const day of DAY_TYPES) assert.equal(route.directions.flatMap(({ patterns }) => patterns).reduce((sum, { schedule = route.schedule }) => sum + tripsOn(bandsOn(schedule, day)), 0), TRIPS[id as 'BR'][day], `${id} ${day}`)
    assert.deepEqual(route.replaces, [key(id)])
    for (const day of DAY_TYPES) assert.deepEqual([everyOf(project, route, day), wholeMinutes(hoursOf(project, route, day))], [routes[id]!.every[day], routes[id]!.bands[day]])
  }
  assert.deepEqual(brokenLinks(project), [])
  const copied = await answer(project, 'cost')
  assert.deepEqual(Object.keys(copied.routes).sort(), Object.keys(project.transitRoutes).sort())
  assert.deepEqual([copied.year.trips, copied.year.hours], [all.year.trips, all.year.hours])
  assert.deepEqual((await answer(project, 'coverage')).near, (await answer(city, 'coverage')).near)
  // Its stops are the same ones when another transit route there is copied too.
  assert.equal(Object.values(project.features).filter((feature) => feature.type === 'point').length, feed.stops.length)
})

test('service and cost of a feed is what its trips take', async () => {
  const { days, year, vehicles, routes } = await answer(city, 'cost')
  // Broadway: 68 trips of 20 minutes, 13% of the hours layover, at $200 an hour.
  const broadway = routes[key('BR')]!
  assert.ok(Math.abs(broadway.days.weekday!.hours - 68 * 20 / 0.87 / 60) < 0.01)
  assert.ok(Math.abs(broadway.days.weekday!.cost - broadway.days.weekday!.hours * 200) < 0.1)
  assert.equal(broadway.days.sunday, null)
  assert.deepEqual([days.weekday!.trips, days.saturday!.trips, days.sunday!.trips], [392, 120, 96])
  assert.equal(year.trips, 392 * 255 + 120 * 52 + 96 * 58)
  assert.ok(vehicles >= broadway.vehicles && vehicles <= Object.values(routes).reduce((sum, one) => sum + one.vehicles, 0))
})

test('two feeds are open at once, and add up', async () => {
  const project = structuredClone(city)
  const { layer: other } = await withFeed(project, zipped(timetable({ agency: 'Rail District', only: ['RL'] })), 'rail')
  assert.equal(other.name, 'Rail District')
  const both = await answer(project, 'cost')
  assert.equal(both.days.weekday!.trips, 392 + 228)
  assert.equal(both.routes[routeKey(other.id, 'RL')]!.days.weekday!.trips, both.routes[key('RL')]!.days.weekday!.trips)
  const one = await answer(project, 'cost', { routes: [routeKey(other.id, 'RL'), key('BR')] })
  assert.equal(one.days.weekday!.trips, 228 + 68)
})

test('a feed whose file is gone is a problem, not an answer', async () => {
  const project = structuredClone(city)
  ;(project.layers[layer.id] as FeedLayer).source.fileId = 'gone'
  for (const kind of ['cost', 'coverage', 'stops'] as const) assert.deepEqual(await ask(project, kind), { problem: 'feed' })
})

test('stops have their trips, frequency and neighbors, and the one with fewer trips could go', async () => {
  const { stops: found, spacing, waits } = await answer(city, 'stops')
  const of = (id: string) => found.find((stop) => stop.key === at(id))!
  assert.equal(found.length, feed.stops.length)
  assert.deepEqual([of('b3').trips, of('b3').every, of('b3').routes], [68, 15, [key('BR')]])
  assert.equal(of('b3').next, Math.round(distFt([-104.9875, 39.7452], [-104.9875, 39.7402])))
  assert.deepEqual(found.filter(({ into }) => into).map(({ key: one, into }) => [one, into]), [[at('c3'), at('c2')]])
  assert.ok(spacing! > 1000 && waits === null)
  const saturday = await answer(city, 'stops', { day: 'saturday' })
  assert.deepEqual([saturday.stops.length, saturday.stops.find((stop) => stop.key === at('b3'))!.every], [9, 60])
})

test('transfers at chosen stops wait for the next trip that can be made', async () => {
  const { waits } = await answer(city, 'stops', { stops: [at('b3'), at('c2')] })
  assert.equal(waits!.length, 8)
  const one = waits!.find(({ from, to }) => from.route === key('BR') && from.way === 'Southbound' && to.route === key('CX') && to.way === 'Eastbound')!
  // Broadway is there at 6:08, 6:23, 6:38, 6:53, …; Colfax leaves at 6:12, 6:32, 6:52, 7:12, …; a change takes two minutes.
  assert.deepEqual([one.shortest, one.usual > 3 && one.usual < 20, one.longest <= 21, one.changes], [4, true, true, 34])
})

test('one stop is enough for its transfers, with the stops close to it', async () => {
  // Broadway & Colfax is less than 660 feet from Colfax & Broadway.
  const { waits, stops: found } = await answer(city, 'stops', { stops: [at('b3')] })
  assert.deepEqual([found.length, waits!.length], [1, 8])
  assert.ok(waits!.every(({ from, to }) => [from.route, to.route].includes(key('BR'))))
})

test('the whole line of a transit route takes in more than its stops, drawn or in a feed', async () => {
  const project = structuredClone(city)
  const id = await copyOf(project, 'BR')
  for (const own of [id, key('BR')]) {
    const [stopsOnly, line] = [await answer(project, 'areaProfile', {}, [own]), await answer(project, 'areaProfile', { whole: true }, [own])]
    assert.ok(line.counts.residents.value! > stopsOnly.counts.residents.value!, own)
  }
})

test('riding reaches farther than walking, and only as far as the trips go', async () => {
  const project = structuredClone(city)
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9868, 39.7402], role: null }
  project.order.push('start')
  const foot = await answer(project, 'reach', { minutes: [30, 45, 60] }, ['start'])
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const ride = await answer(project, 'reach', { minutes: [30, 45, 60], transit }, ['start'])
  assert.deepEqual(ride.times.map(({ minutes }) => minutes), [30, 45, 60])
  for (const i of [0, 1, 2]) assert.ok(ride.times[i]!.sqMi > foot.times[i]!.sqMi && ride.times[i]!.residents.value! >= foot.times[i]!.residents.value!)
  const on = async (day: 'weekday' | 'sunday') => (await answer(project, 'reach', { minutes: [30], transit: { ...transit, routes: [key('BR')], day } }, ['start'])).times[0]!.sqMi
  assert.ok(Math.abs(await on('sunday') - foot.times[0]!.sqMi) < 0.001, 'Broadway has no trips on Sunday')
  assert.ok(await on('weekday') > foot.times[0]!.sqMi)
})

test('the area within a time and the minutes agree, from a location and to it', async () => {
  const project = structuredClone(city)
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9872, 39.7111], role: null }
  project.order.push('start')
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const residents: number[] = []
  for (const isTo of [false, true]) {
    const { times: [area] } = await answer(project, 'reach', { minutes: [40], transit, ...(isTo && { to: true as const }) }, ['start'])
    const { hexagons } = await answer(project, 'times', { measure: isTo ? 'to' : 'from', transit }, ['start'])
    const within = hexagons.reduce((sum, { value, residents: some }) => sum + (value !== null && value <= 40 ? some : 0), 0)
    assert.ok(area!.residents.value! > 1000 && Math.abs(within / area!.residents.value! - 1) < 0.35, `${within} ${area!.residents.value}`)
    residents.push(area!.residents.value!)
  }
  // Both directions of these routes run as often and as fast.
  assert.ok(Math.abs(residents[0]! / residents[1]! - 1) < 0.1, String(residents))
  // Without a ride there is no direction.
  const foot = (to: boolean) => answer(project, 'reach', { minutes: [10], ...(to && { to: true as const }) }, ['start'])
  assert.deepEqual((await foot(true)).times[0]!.sqMi, (await foot(false)).times[0]!.sqMi)
})

test('by transit alone, only what rides reach counts, and a place without rides says so', async () => {
  const project = structuredClone(city)
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9868, 39.7402], role: null }
  project.features.away = { type: 'point', id: 'away', name: 'Away', at: [-105.2, 39.6], role: null }
  project.order.push('start', 'away')
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const minutes = [30, 45, 60]
  const [foot, both, only] = [await answer(project, 'reach', { minutes }, ['start']), await answer(project, 'reach', { minutes, transit }, ['start']), await answer(project, 'reach', { minutes, transit: { ...transit, only: true } }, ['start'])]
  for (const i of [0, 1, 2]) {
    assert.ok(only.times[i]!.sqMi > 0 && only.times[i]!.sqMi < both.times[i]!.sqMi)
    // Each spot is reached on foot, by a ride, or both ways.
    assert.ok(both.times[i]!.sqMi <= foot.times[i]!.sqMi + only.times[i]!.sqMi + 0.001)
  }
  assert.deepEqual([only.idle, only.streetsFrom], [undefined, null])
  const away = await answer(project, 'reach', { minutes, transit: { ...transit, only: true } }, ['away'])
  assert.deepEqual([away.idle, away.times.map(({ sqMi, residents }) => [sqMi, residents.value])], [['away'], [[0, 0], [0, 0], [0, 0]]])
})

test('several places keep an area each, which are apart like those of all of them', async () => {
  const project = structuredClone(city)
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9868, 39.7402], role: null }
  project.features.other = { type: 'point', id: 'other', name: 'Other', at: [-104.975, 39.7395], role: null }
  project.order.push('start', 'other')
  const result: ReachResult = { ...reachFrom(['start', 'other'], {}), output: await answer(project, 'reach', { minutes: [5, 10] }, ['start', 'other']) }
  assert.ok(hasOwnAreas(result))
  const { each } = result.output!
  for (const id of ['start', 'other']) assert.ok(Math.abs(areaSqMi([...each[id]![0]!.parts!, ...each[id]![1]!.parts!]) - each[id]![1]!.sqMi) < 0.005, id)
  const placeAt = (id: string) => { const point = project.features[id]; return point?.type === 'point' ? point.at : null }
  assert.deepEqual([reachingTo(result, [-104.9748, 39.7396], placeAt), reachingTo(result, [-104.9867, 39.7403], placeAt), reachingTo(result, [-105.2, 39.6], placeAt)], [[1], [0], []])
  // One place has the area of all of them.
  assert.ok(!hasOwnAreas({ ...result, inputs: { ...result.inputs, ids: ['start'] }, output: await answer(project, 'reach', { minutes: [5, 10] }, ['start']) }))
  assert.deepEqual([nextReaching([2, 0], []), nextReaching([2, 0], [2]), nextReaching([2, 0], [0]), nextReaching([], [1])], [2, 0, 0, null])
})

test('without transit routes there is no travelshed by transit, and none on foot in its place', () => {
  const project = { ...structuredClone(city), layers: {}, transitRoutes: {} }
  project.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.9868, 39.7402], role: null }
  const inputs = { minutes: [30], transit: { routes: 'all' as const, from: 420, to: 480 } }
  const result = reachFrom(['start'], inputs)
  assert.equal(questionOf(project, result), null)
  assert.deepEqual(resultProblems(project, result, null), [{ text: 'No transit routes to ride', fixes: ['addFeed', 'drawRoute'] }])
})

test('shorter walks reach less by transit, longer ones more', async () => {
  const reached = async (id?: AssumptionId, value = 0) => {
    const own = structuredClone(city)
    // A sixth of a mile from one stop only, where one transit route runs.
    own.features.start = { type: 'point', id: 'start', name: 'Start', at: [-104.985, 39.76], role: null }
    own.order.push('start')
    if (id) assume(own, id, value)
    return (await answer(own, 'reach', { minutes: [60], transit: { routes: 'all', day: 'weekday', from: 420, to: 480 } }, ['start'])).times[0]!.sqMi
  }
  const [usual, near, close, far] = [await reached(), await reached('walkToStop', 0.05), await reached('walkFromStop', 0.1), await reached('walkFromStop', 0.5)]
  assert.ok(near < usual && close < usual && usual < far, String([near, close, usual, far]))
})

test('trips between places wait for the next one, ride, and walk when that is quicker', async () => {
  const project = structuredClone(city)
  const places = { north: [-104.9875, 39.76], south: [-104.9875, 39.7111], close: [-104.9875, 39.7125] } as const
  for (const [id, place] of Object.entries(places)) { project.features[id] = { type: 'point', id, name: id, at: [...place], role: null }; project.order.push(id) }
  const { pairs } = await answer(project, 'times', {}, Object.keys(places))
  const pair = (from: string, to: string) => pairs.find((one) => one.from === from && one.to === to)!
  // Every 15 minutes from the hour, 20 minutes on the way. Leaving on every even minute of an hour, the middle wait is 7.
  assert.deepEqual(pair('north', 'south'), { from: 'north', to: 'south', minutes: 27, walk: 0, wait: 7, ride: 20, transfers: 0 })
  assert.deepEqual([pair('south', 'close').ride, pair('south', 'close').wait], [0, 0])
  const sunday = await answer(project, 'times', { transit: { routes: [key('BR')], day: 'sunday', from: 420, to: 480 } }, Object.keys(places))
  assert.ok(sunday.pairs.every(({ ride }) => ride === 0))
  // Arriving at any time of the hour, it takes as long from there.
  const to = await answer(project, 'times', { transit: { routes: [key('BR')], day: 'weekday', from: 420, to: 480 } }, ['south'])
  const quick = to.hexagons.filter(({ value }) => value !== null && value < 40)
  assert.ok(quick.length > 3)
})

test('trips between areas go from everyone in one to everything in the other', async () => {
  const project = structuredClone(city)
  const box = (west: number, south: number): [number, number][][][] => [[[[west, south], [west + 0.02, south], [west + 0.02, south + 0.012], [west, south + 0.012], [west, south]]]]
  const [north, south] = [box(-104.997, 39.752), box(-104.997, 39.708)]
  Object.assign(project.features, { north: { type: 'polygon', id: 'north', name: 'North', parts: north }, south: { type: 'polygon', id: 'south', name: 'South', parts: south }, stop: { type: 'point', id: 'stop', name: 'Stop', at: [-104.9875, 39.7111], role: null }, away: { type: 'polygon', id: 'away', name: 'Away', parts: box(-104.2, 39.1) } })
  project.order.push('north', 'south', 'stop', 'away')
  const transit = { routes: 'all' as const, day: 'weekday' as const, from: 420, to: 480 }
  const output = await answer(project, 'times', { measure: 'between', ids: ['north'], ends: ['south', 'stop', 'north'], transit })
  assert.deepEqual(output.pairs.map(({ from, to }) => [from, to]), [['north', 'south'], ['north', 'stop']])
  for (const { minutes, spread } of output.pairs) {
    assert.ok(spread!.shortest <= minutes! && minutes! <= spread!.most && spread!.most <= spread!.longest && spread!.share > 0 && spread!.share <= 1, JSON.stringify([minutes, spread]))
    // The ride alone takes 20 minutes from one end to the other.
    assert.ok(spread!.shortest > 10 && minutes! < 90)
  }
  assert.ok(output.spots!.north!.edge && !output.spots!.stop!.edge && output.counts!.residents.value! > 0)
  // An area has no single place to go from in the other views, and trips to itself are no trips.
  assert.equal(questionOf(project, { id: 'x', name: '', kind: 'times', inputsHash: '', output: null, inputs: { measure: 'to', ids: ['north'], minutes: 45, transit } }), null)
  assert.equal(questionOf(project, { id: 'x', name: '', kind: 'times', inputsHash: '', output: null, inputs: { measure: 'between', ids: ['north'], ends: ['north'], minutes: 45, transit } }), null)
  const nobody = await answer(project, 'times', { measure: 'between', ids: ['away'], ends: ['stop'], transit })
  assert.deepEqual([nobody.empty, nobody.pairs[0]!.minutes, nobody.pairs[0]!.spread!.share], [['away'], null, 0])
})

test('drawn transit routes exported as a feed load back with the same trips, and give the same answers', async () => {
  const project = denver()
  const routes = Object.values(project.transitRoutes)
  const details = { name: 'Study', url: 'https://example.org', timezone: 'America/Denver', start: '2027-01-01', end: '2027-12-31' }
  const zip = new Uint8Array(await (await writeFile({ format: 'gtfs', feed: feedOut(project, routes, details) })).arrayBuffer())
  const loaded = structuredClone(project)
  loaded.transitRoutes = {}
  loaded.order = loaded.order.filter((id) => loaded.features[id])
  const { layer: exported, feed: back } = await withFeed(loaded, zip, 'exported')
  assert.deepEqual([back.agency, back.range, back.problems], [{ name: 'Study', url: 'https://example.org', timezone: 'America/Denver' }, { start: '20270101', end: '20271231' }, []])
  assert.deepEqual(back.routes.map(({ number, name, color }) => [number, name, color]).sort(), routes.map(({ number, name, color }) => [number, name, color]).sort())
  const idIn = (number: string) => routeKey(exported.id, back.routes.find((route) => route.number === number)!.id)
  const [drawn, read] = [await answer(project, 'cost'), await answer(loaded, 'cost')]
  for (const { id, number } of routes) for (const day of DAY_TYPES) assert.equal(read.routes[idIn(number)]!.days[day]?.trips, drawn.routes[id]!.days[day]?.trips, `${number} ${day}`)
  assert.ok(Math.abs(read.year.hours - drawn.year.hours) < drawn.year.hours * 0.001)
  const [before, after] = [await answer(project, 'coverage'), await answer(loaded, 'coverage')]
  assert.ok(Math.abs(before.near.at(-1)!.residents.value! - after.near.at(-1)!.residents.value!) < before.near.at(-1)!.residents.value! * 1e-4)
  for (const { id, number } of routes) assert.equal(after.routes[idIn(number)]!.every, before.routes[id]!.every, number)
  const [reached, readReached] = [await answer(project, 'routeReach'), await answer(loaded, 'routeReach')]
  for (const { id, number } of routes) {
    const [was, is] = [reached.routes.find((one) => one.key === id)!, readReached.routes.find((one) => one.key === idIn(number))!]
    assert.ok(Math.abs(was.reached!.jobs - is.reached!.jobs) < was.reached!.jobs * 0.02, `${number} ${was.reached!.jobs} ${is.reached!.jobs}`)
    assert.deepEqual([is.supports, is.residents, is.jobs, is.trips, is.both], [was.supports, was.residents, was.jobs, was.trips, was.both], number)
  }
  for (const [i, { residents }] of before.near.entries()) assert.ok(Math.abs(residents.value! - after.near[i]!.residents.value!) <= residents.value! * 1e-4, String(i))
  const [streets, readStreets] = [await answer(project, 'frequency'), await answer(loaded, 'frequency')]
  for (const { id, number } of routes) {
    const [was, is] = [streets.routes!.find((one) => one.id === id), readStreets.routes!.find((one) => one.id === idIn(number))]
    assert.ok(was!.end! > was!.last && Math.abs(was!.end! - is!.end!) <= 1, `${number} ${was!.end} ${is!.end}`)
  }
  for (const { routes: own, every, miles } of streets.streets) if (miles > 1) { const names = own.map((id) => idIn(routes.find((one) => one.id === id)!.number)).sort().join(); const other = readStreets.streets.find((one) => [...one.routes].sort().join() === names && one.every === every); assert.ok(other && Math.abs(other.miles - miles) < 0.3, `${names} ${every} ${miles}`) }
})

test('a transit route without two stops or without trips is not in an export', () => {
  const project = denver()
  const [first, second] = Object.values(project.transitRoutes)
  assert.ok(canRun(project, first!))
  for (const { patterns } of first!.directions) for (const pattern of patterns) pattern.stopIds = pattern.stopIds.slice(0, 1)
  second!.schedule = { weekday: [], saturday: [], sunday: [] }
  for (const { patterns } of second!.directions) for (const pattern of patterns) delete pattern.schedule
  assert.deepEqual([canRun(project, first!), canRun(project, second!)], [false, false])
})

test('riders of a feed are kept with its layer, and a copy takes them along', async () => {
  const project = structuredClone(city)
  setRiders(project, key('BR'), 'weekday', 9000)
  setRiders(project, at('b3'), 'weekday', 700)
  setRiders(project, at('b3'), 'sunday', 5)
  setRiders(project, at('b3'), 'sunday', null)
  assert.deepEqual((project.layers[layer.id] as FeedLayer).source.riders, { routes: { BR: { weekday: 9000 } }, stops: { b3: { weekday: 700 } } })
  const id = await copyOf(project, 'BR')
  assert.deepEqual(project.transitRoutes[id]!.riders, { weekday: 9000 })
  assert.deepEqual(Object.values(project.features).flatMap((feature) => (feature.type === 'point' && feature.riders ? [[feature.name, feature.riders]] : [])), [['Broadway & Colfax', { weekday: 700 }]])
  for (const one of [key('BR'), at('b3')]) setRiders(project, one, 'weekday', null)
  assert.equal((project.layers[layer.id] as FeedLayer).source.riders, undefined)
})

test('route types of every kind have a mode', () => {
  assert.deepEqual(['0', '1', '2', '3', '4', '5', '6', '7', '11', '12', '100', '401', '700', '900', '1000', '1300', '', 'x'].map(modeOfType),
    ['lightRail', 'subway', 'commuterRail', 'bus', 'ferry', 'streetcar', 'gondola', 'gondola', 'bus', 'subway', 'commuterRail', 'subway', 'bus', 'streetcar', 'ferry', 'gondola', 'bus', 'bus'])
})
test('times that fill in the hour with a space are read, and those that cannot be are counted', async () => {
  assert.deepEqual([' 4:15:00', '4:15:00', '04:15:00', ' 04:15:00 ', '  4:15:00'].map(parseTime), Array(5).fill(15300))
  assert.deepEqual(['4:15', 'x4:15:00', ' :15:00', '1 :15:00'].map(parseTime), Array(4).fill(-1))
  const trips = (times: string[]) => feedFromTexts({
    'stop_times.txt': `trip_id,arrival_time,departure_time,stop_id,stop_sequence\n${times.map((time, i) => `a,${time},${time},s${i},${i}`).join('\n')}`,
  }).st
  assert.equal(trips([' 4:15:00', '', '10:15:00']).badTimes, 0)
  assert.equal(trips(['4.15', '', '10:15:00']).badTimes, 1)
})

test('the ADA service area of a timetable goes by its trips, and a copy stands in for the original', async () => {
  const project = structuredClone(city)
  const all = await answer(project, 'adaArea')
  const { runs, alone, peakOnly } = all.routes[key('BR')]!
  // Northbound and southbound together, from the first departure to the last arrival, rounded out to 15 minutes.
  assert.deepEqual([runs!.weekday, runs!.saturday, runs!.sunday, peakOnly], [[{ from: 360, to: 1290 }], [{ from: 480, to: 1170 }], [], false])
  assert.ok(alone!.sqMi > 0 && alone!.residents! > 0)
  // Two stations, too far apart to share land.
  assert.ok(Math.abs(all.routes[key('RL')]!.sqMi - 2 * Math.PI * 0.75 ** 2) < 0.02, String(all.routes[key('RL')]!.sqMi))
  setAda(project, key('CX'), 'bus', 'exempt')
  const less = await answer(project, 'adaArea')
  assert.ok(Math.abs(all.sqMi - less.sqMi - all.routes[key('CX')]!.alone!.sqMi) < 0.001)
  const copy = await copyOf(project, 'CX')
  const both = await answer(project, 'adaArea', { network: 'compare' })
  assert.deepEqual([Object.keys(both.routes).sort(), both.routes[copy]!.ada, Object.keys(both.before!.routes).length], [[copy, key('BR'), key('RL')].sort(), 'exempt', 3])
  assert.ok(both.changed![0]!.sqMi < 0.001 && both.changed![2]!.sqMi < 0.001)
  // Without a Saturday or a Sunday in the timetable, only weekdays count.
  const { dates } = (project.layers[layer.id] as FeedLayer).source
  Object.assign(dates, { saturday: null, sunday: null })
  const weekdays = await answer(project, 'adaArea', { network: 'existing', basis: 'all' })
  assert.deepEqual(weekdays.routes[key('BR')]!.runs!.saturday, [])
  assert.ok(weekdays.sqMi > 0)
})
test('the ADA service area takes in every path that trips with the same stops take, when they take it', async () => {
  const texts = timetable({ only: ['BR'] })
  // The last trip on a weekday goes another way, about two miles to the east.
  const [head, ...trips] = texts['trips.txt']!.split('\n')
  const last = trips.filter((row) => row.includes('BR-0-wk-')).at(-1)
  texts['trips.txt'] = [`${head},shape_id`, ...trips.map((row) => `${row},${row === last ? 'detour' : ''}`)].join('\n')
  texts['shapes.txt'] = ['shape_id,shape_pt_lat,shape_pt_lon,shape_pt_sequence', 'detour,39.76,-104.9875,1', 'detour,39.76,-104.95,2', 'detour,39.7111,-104.95,3', 'detour,39.7111,-104.9875,4'].join('\n')
  const project = newProject()
  const { layer: { id } } = await withFeed(project, zipped(texts), 'detour')
  const [peak, all] = [await answer(project, 'adaArea', { gapSqMi: 0 }), await answer(project, 'adaArea', { gapSqMi: 0, basis: 'all' })]
  const br = routeKey(id, 'BR')
  // 3.4 miles straight, then with two ways of 2 miles and another 3.4 miles beside it.
  assert.ok(Math.abs(peak.routes[br]!.sqMi - (3.38 * 1.5 + Math.PI * 0.75 ** 2)) < 0.05, String(peak.routes[br]!.sqMi))
  assert.ok(all.routes[br]!.sqMi > peak.routes[br]!.sqMi + 5, String(all.routes[br]!.sqMi))
})
