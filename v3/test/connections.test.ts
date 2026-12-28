// Connections: which transit trip each commute has, on a made-up network where all of it can be worked out by hand.
// Blocks lie on a flat grid in miles. People start at stops where there are any, and every trip leaves at a full five minutes.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { denver } from './fixtures/denver/servers.ts'
import { flowsFile } from './fixtures/flows.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { commutes, type ConnectionsQuestion } from '../src/data/connections.ts'
import { USUAL_RIDING } from '../src/engines/byTransit.ts'
import { CHANGES_OF_TRIP, changeOfTrip, groupOf, NO_EITHER, NO_HOME, NO_WORK, ONE_SEAT, OVER, togetherIn, WALK } from '../src/engines/connected.ts'
import type { DrawnPart } from '../src/engines/gtfs/network.ts'
import { DETOUR, MI_PER_DEG, type LngLat } from '../src/engines/paths.ts'
import { leavings, prepare, profile, profileByRides, route, type RoutedTrip } from '../src/engines/raptor.ts'
import type { DayType } from '../src/engines/schedule.ts'
import { dashesAlong } from '../src/map/flow.ts'
import { buildChosen, buildScene } from '../src/map/scene.ts'
import { brokenLinks } from '../src/project/check.ts'
import { linesOf, sizedOf } from '../src/project/flows.ts'
import { newProject } from '../src/project/create.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { CommuteFlows, Connections, FlowsResult, Parts, Project } from '../src/project/types.ts'
import { newName } from '../src/resultNames.ts'
import { askedOf } from '../src/ui/print/said.ts'
import { flowFigures } from '../src/ui/results/figures.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { resultProblems } from '../src/ui/warnings.ts'

const at = (east: number, north: number): LngLat => [-105 + east / (MI_PER_DEG * Math.cos((40 * Math.PI) / 180)), 40 + north / MI_PER_DEG]
const MPH = 3
/** Miles as the crow flies that take some minutes on foot. */
const onFoot = (minutes: number) => (minutes / 60) * MPH / DETOUR
interface Made { geoid: string; at: LngLat; pop: number; jobs: number }
const tract = (state: string, number: number) => `${state}0010000${number}0`
const [H, N, F, NEW, W, X, K19, K21, Y] = [tract('08', 1), tract('08', 2), tract('08', 3), tract('08', 4), tract('08', 5), tract('08', 6), tract('08', 7), tract('08', 8), tract('56', 9)]
const BLOCKS: Made[] = [
  // Three quarters live at the stop, and the block group of the others is miles from any.
  { geoid: `${H}1000`, at: at(0, 0), pop: 75, jobs: 0 }, { geoid: `${H}2000`, at: at(0, 3), pop: 25, jobs: 0 },
  { geoid: `${N}1000`, at: at(0, 5), pop: 10, jobs: 0 }, { geoid: `${F}1000`, at: at(4, 5), pop: 10, jobs: 0 },
  // Built since the census.
  { geoid: `${NEW}1000`, at: at(0, 0.01), pop: 0, jobs: 0 },
  { geoid: `${W}1000`, at: at(10, 0), pop: 0, jobs: 40 }, { geoid: `${X}1000`, at: at(10, 5), pop: 0, jobs: 10 },
  { geoid: `${K19}1000`, at: at(4 + onFoot(19), 5), pop: 0, jobs: 10 }, { geoid: `${K21}1000`, at: at(4 + onFoot(21), 5), pop: 0, jobs: 10 },
  { geoid: `${Y}1000`, at: at(10, 0.01), pop: 0, jobs: 10 },
]
/** Each tract as the box around its blocks. */
const TRACTS = [...new Set(BLOCKS.map(({ geoid }) => geoid.slice(0, 11)))].map((geoid) => {
  const own = BLOCKS.filter((block) => block.geoid.startsWith(geoid)).map((block) => block.at)
  const [lngs, lats] = [0, 1].map((axis) => own.map((spot) => spot[axis as 0 | 1])) as [number[], number[]]
  const [west, south, east, north] = [Math.min(...lngs) - 1e-4, Math.min(...lats) - 1e-4, Math.max(...lngs) + 1e-4, Math.max(...lats) + 1e-4]
  return { type: 'Feature', properties: { GEOID: geoid }, geometry: { type: 'Polygon', coordinates: [[[west, south], [east, south], [east, north], [west, north], [west, south]]] } }
})
const [HOMES, NORTH, WORKS, WYOMING] = ['0800001', '0800002', '0800003', '5600004']
const PLACES = { [HOMES]: 'Homes city, CO', [NORTH]: 'North city, CO', [WORKS]: 'Works city, CO', [WYOMING]: 'Border city, WY' }
const [h, n, f, made, w, x, k19, k21, y] = [[H, HOMES], [N, NORTH], [F, NORTH], [NEW, HOMES], [W, WORKS], [X, WORKS], [K19, NORTH], [K21, NORTH], [Y, WYOMING]].map((unit) => unit.join(' ')) as [string, string, string, string, string, string, string, string, string]
const ACROSS: [string, string, number, number] = [y, h, 200, 40]
const files = {
  '08': flowsFile({ state: '08', year: 2024, places: PLACES, pairs: [[w, h, 1000, 100], [x, h, 400, 0], [w, n, 200, 0], [x, n, 100, 0], [k19, f, 60, 0], [k21, f, 70, 0], [w, made, 80, 0], ACROSS] }),
  '56': flowsFile({ state: '56', year: 2024, places: PLACES, pairs: [ACROSS] }),
}
Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => {
  const url = new URL(String(address))
  const file = /\/data\/(.*)$/.exec(url.pathname)?.[1]
  const [folder, state] = [file?.split('/')[0], file?.split('/')[1]?.slice(0, 2) as '08' | '56']
  if (file?.endsWith('years.json')) return new Response('{"08":2024,"56":2024}')
  if (folder === 'flows') return new Response(new Uint8Array(files[state]))
  if (folder === 'jobs') return new Response(new Uint8Array(gzipSync(['w_geocode,C000', ...BLOCKS.filter(({ geoid }) => geoid.startsWith(state)).map(({ geoid, jobs }) => `${geoid},${jobs}`)].join('\n'))))
  if (!url.pathname.includes('MapServer/2/')) return new Response(JSON.stringify({ type: 'FeatureCollection', features: url.pathname.includes('MapServer/10/') ? TRACTS : [] }))
  const [west, south, east, north] = url.searchParams.get('geometry')!.split(',').map(Number) as [number, number, number, number]
  return new Response(JSON.stringify({ features: BLOCKS.filter(({ at: [lng, lat] }) => lng >= west && lng < east && lat >= south && lat < north).map(({ geoid, at: [lng, lat], pop }) => ({ attributes: { GEOID: geoid, INTPTLON: String(lng), INTPTLAT: String(lat), POP100: pop, HU100: pop } })) }))
})
const tools = { pause: async () => {}, progress: () => {} }

const ALL_DAY = [{ from: 300, to: 1200, everyMin: 5 }]
/** A drawn transit route with trips every five minutes on weekdays. */
const line = (id: string, runMinutes: number, ...stops: LngLat[]): DrawnPart => ({
  id, stops: stops.map((spot, i) => ({ id: `${id}${i}`, name: `${id}${i}`, at: spot })),
  patterns: [{ id: `${id}-p`, directionId: '0', runMinutes, miles: 10, stops: stops.map((_, i) => ({ id: `${id}${i}`, mi: (10 * i) / (stops.length - 1) })), bands: { weekday: ALL_DAY, saturday: ALL_DAY, sunday: [] } }],
} as DrawnPart)
// 55 minutes on one seat. With a transfer, 15 minutes, a wait of 5 and 15 more: 35 minutes.
const SLOW = line('slow', 55, at(0, 0), at(10, 0))
const QUICK = [line('a', 15, at(0, 0), at(5, 0)), line('b', 15, at(5, 0), at(10, 0))]
const box = (west: number, south: number, east: number, north: number): Parts => [[[at(west, south), at(east, south), at(east, north), at(west, north), at(west, south)]]]
const ALL = box(-1, -1, 11, 6)
const ask = (change: Partial<Omit<ConnectionsQuestion, 'transit'>> = {}, drawn: DrawnPart[] = [SLOW, ...QUICK], day: DayType = 'weekday'): ConnectionsQuestion =>
  ({ within: ALL, polygons: [], minutes: 60, transit: { drawn, feeds: [], day, from: 420, to: 480, mph: MPH, riding: USUAL_RIDING }, ...change })
const answer = async (question: Parameters<typeof commutes>[0]): Promise<Connections> => {
  const found = await commutes(question, tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output as Connections
}
const pair = ({ areas, pairs }: Connections, from: string, to: string) => pairs.find((one) => areas[one.from]!.name === from && areas[one.to]!.name === to)
/** The jobs of a list by where they are in it, without those that have none. */
const some = (jobs: readonly number[]) => Object.fromEntries(jobs.flatMap((one, i) => (one ? [[i, one]] : [])))

test('a commute goes into the first group that fits', () => {
  const trip = { foot: 3000, home: true, work: true, rides: [3300, 2100, 2100] }
  assert.deepEqual([groupOf(trip, 3600), groupOf(trip, 3000), groupOf(trip, 1800)], [ONE_SEAT, ONE_SEAT + 1, OVER])
  assert.deepEqual([[1200, true, true], [1201, false, true], [1201, true, false], [1201, false, false], [1200, false, false]].map(([foot, home, work]) => groupOf({ foot, home, work, rides: [60] } as never, 3600)), [WALK, NO_HOME, NO_WORK, NO_EITHER, WALK])
})
test('a change is a trip gained or lost, or one seat instead of a transfer', () => {
  const change = (before: number, after: number) => { const found = changeOfTrip(before, after); return found === null ? null : CHANGES_OF_TRIP[found] }
  assert.deepEqual([change(OVER, ONE_SEAT), change(NO_HOME, ONE_SEAT + 1), change(ONE_SEAT, NO_WORK), change(ONE_SEAT + 1, ONE_SEAT), change(ONE_SEAT, ONE_SEAT + 2)], ['gained', 'gained', 'lost', 'toOneSeat', 'fromOneSeat'])
  assert.deepEqual([change(OVER, NO_HOME), change(ONE_SEAT + 1, ONE_SEAT + 2), change(WALK, WALK)], [null, null, null])
})
test('the times by rides are those that Travel Times has, with none for a stop reached on foot', async () => {
  const trip = (id: string, stops: number[], times: number[]): RoutedTrip => ({ id, route: id, directionId: '0', stops: Int32Array.from(stops), arr: Float64Array.from(times), dep: Float64Array.from(times) } as unknown as RoutedTrip)
  const trips = [...Array(40)].flatMap((_, i) => { const from = 25_000 + i * 420; return [trip(`s${i}`, [0, 1], [from, from + 3300]), trip(`a${i}`, [0, 2], [from, from + 900]), trip(`b${i}`, [2, 1], [from + 200, from + 1100])] })
  const network = prepare({ stops: [{}, {}, {}, {}], trips } as never)
  const [access, transfers, options] = [[{ stop: 0, sec: 60 }, { stop: 3, sec: 100 }], [], { maxRounds: 3, maxSec: 5400, minTransferSec: 120 }] as const
  const rides = await profileByRides(leavings(network, 25_200, 28_800, 300, 5400), access, transfers as never, options)
  const { typical } = await profile(network, access, transfers as never, 25_200, 28_800, 300, options)
  assert.deepEqual([rides[2]![1], rides[2]![2]], [typical[1], typical[2]])
  assert.ok(rides[0]![1]! > rides[1]![1]!, 'the seat without a transfer takes longer')
  assert.deepEqual([rides[1]![3], typical[3]], [Infinity, 100])
  // Being told of each round changes nothing.
  const plain = route(network, access, transfers as never, 25_200, options)
  const told: number[] = []
  assert.deepEqual(route(network, access, transfers as never, 25_200, { ...options, each: (ride) => told.push(ride) }), plain)
  assert.deepEqual(told, [1, 2, 3])
})

const output = await answer(ask())
test('each commute is sorted by the trip that it has, and a pair adds up to its jobs', () => {
  // 1,000 and 400 jobs held by residents of a tract with a quarter of them far from any stop, and 80 by those of a new tract.
  assert.deepEqual(some(pair(output, 'Homes, CO', 'Works, CO')!.all), { [ONE_SEAT]: 750 + 80, [NO_HOME]: 250, [NO_WORK]: 300, [NO_EITHER]: 100 })
  assert.deepEqual(some(pair(output, 'Homes, CO', 'Works, CO')!.low), { [ONE_SEAT]: 75, [NO_HOME]: 25 })
  assert.deepEqual(some(pair(output, 'North, CO', 'Works, CO')!.all), { [NO_HOME]: 200, [NO_EITHER]: 100 })
  assert.deepEqual(some(pair(output, 'North, CO', 'North, CO')!.all), { [WALK]: 60, [NO_EITHER]: 70 })
  assert.equal(togetherIn(output.total.all).all, 1000 + 400 + 200 + 100 + 60 + 70 + 80 + 200)
  // Between two states, a commute is in the files of both and counts once.
  assert.equal(togetherIn(pair(output, 'Homes, CO', 'Border, WY')!.all).all, 200)
})
test('a slower trip on one seat counts as one seat while it is within the limit', async () => {
  const rides = async (minutes: number) => some(pair(await answer(ask({ minutes })), 'Homes, CO', 'Works, CO')!.all)
  assert.deepEqual([(await rides(60))[ONE_SEAT], (await rides(50))[ONE_SEAT + 1], (await rides(30))[OVER]], [830, 830, 830])
  // Residents of the new tract walk a few seconds, so they wait for the next trip and get there after an hour.
  assert.deepEqual([(await rides(56))[ONE_SEAT], (await rides(56))[ONE_SEAT + 1]], [750, 80])
  assert.equal((await rides(50))[ONE_SEAT], undefined)
})
test('without any transit that day there is no stop near anyone', async () => {
  for (const question of [ask({}, undefined, 'sunday'), ask({}, [])]) {
    const { total } = await answer(question)
    assert.equal(togetherIn(total.all).connected, 0)
    assert.equal(total.all[WALK], 60)
  }
})
test('two networks are told apart by the jobs that change', async () => {
  const [both, same] = await Promise.all([answer({ proposed: ask({}, QUICK), existing: ask({}, [QUICK[0]!]) }), answer({ proposed: ask(), existing: ask() })])
  assert.deepEqual(some(pair(both, 'Homes, CO', 'Works, CO')!.changed!.all), { [CHANGES_OF_TRIP.indexOf('gained')]: 830 })
  assert.equal(togetherIn(both.before!.total.all).connected, 0)
  assert.deepEqual([some(same.total.changed!.all), same.before!.total.all], [{}, same.total.all])
  const seat = await answer({ proposed: ask(), existing: ask({}, QUICK) })
  assert.deepEqual(some(pair(seat, 'Homes, CO', 'Works, CO')!.changed!.all), { [CHANGES_OF_TRIP.indexOf('toOneSeat')]: 830 })
})
test('polygons take the place of cities, and what lies in two counts in each', async () => {
  const polygons = [{ id: 'p', name: 'South', parts: box(-1, -1, 1, 1) }, { id: 'q', name: 'West', parts: box(-1, -1, 1, 6) }, { id: 'r', name: 'East', parts: box(9, -1, 11, 1) }]
  const found = await answer(ask({ within: null, polygons }))
  assert.deepEqual(some(pair(found, 'South', 'East')!.all), { [ONE_SEAT]: 750 + 80 + 150 })
  assert.deepEqual(some(pair(found, 'West', 'East')!.all), { [ONE_SEAT]: 980, [NO_HOME]: 250 + 200 + 50 })
  assert.equal(found.overlap, true)
  assert.equal(togetherIn(found.total.all).all, 1000 + 200 + 80 + 200)
  assert.equal(output.overlap, undefined)
})

test('without transit, only the commutes are counted, and they are the same ones', async () => {
  const plain = await answer({ ...ask(), transit: null })
  assert.equal(plain.isPlain, true)
  assert.deepEqual(plain.pairs.map(({ from, to, all }) => [plain.areas[from]!.name, plain.areas[to]!.name, all]).sort(), output.pairs.map(({ from, to, all }) => [output.areas[from]!.name, output.areas[to]!.name, [togetherIn(all).all]]).sort())
  assert.equal(plain.total.all[0], togetherIn(output.total.all).all)
  // Every commute of a place, once in each direction.
  const sums = (found: Connections, name: string) => { const { out, in: into, within } = found.areas.find((one) => one.name === name)!.sums!; return [out.all, into.all, within.all] }
  for (const found of [plain, output]) assert.deepEqual([sums(found, 'Homes, CO'), sums(found, 'Works, CO'), sums(found, 'North, CO')], [[1680, 0, 0], [0, 1780, 0], [300, 0, 130]])
})
test('the trips of a map of areas are those from the area, or to it', async () => {
  const { transit } = ask()
  const linked = async (side: 'work' | 'home', parts: Parts) => (await answer({ area: parts, year: 2024, links: { side, area: { id: 'p', name: 'Own', parts }, minutes: 60, transit: transit! } }) as unknown as CommuteFlows)
  const from = await linked('work', box(-1, -1, 1, 1))
  assert.deepEqual(some(pair(from.links!, 'Own', 'Works, CO')!.all), { [ONE_SEAT]: 750 + 80, [NO_WORK]: 300 })
  assert.ok(from.links!.pairs.every(({ from: home }) => home === 0))
  // The same commutes as on the map of areas, by the place where they end.
  assert.equal(from.work.places.find(({ name }) => name.startsWith('Works'))!.all, 1000 * 0.75 + 80 + 400 * 0.75)
  const to = await linked('home', box(9, -1, 11, 1))
  assert.deepEqual(some(pair(to.links!, 'Homes', 'Own')!.all), { [ONE_SEAT]: 750 + 80 + 150, [NO_HOME]: 250 + 50 })
  assert.ok(to.links!.pairs.every(({ to: work }) => work === 0))
})

// ---- What is said of it ----

const { transitRoutes } = denver()
const project: Project = { ...newProject('Made'), transitRoutes, features: { all: { id: 'all', type: 'polygon', name: 'Region', parts: ALL }, p: { id: 'p', type: 'polygon', name: 'South', parts: box(-1, -1, 1, 1) } }, order: ['all', 'p', ...Object.keys(transitRoutes)] } as Project
const flows = (inputs: Partial<FlowsResult['inputs']> = {}, own: Connections | null = output): FlowsResult => ({ id: 'flows', name: '', kind: 'flows', inputsHash: '', output: own, inputs: { between: ['all'], show: 'connections', ...inputs } })
const pairsOf = (result: FlowsResult) => linesOf(result)!.pairs
const problems = (result: FlowsResult) => resultProblems(project, result, null).map(({ text }) => text)

const gapOf = ([from, to]: readonly unknown[]) => togetherIn(pair(output, from as string, to as string)!.all).gap
test('the largest gaps are lines, and the table has every pair in the same order', () => {
  const pairs = pairsOf(flows())
  assert.deepEqual(pairs.map(({ from, to, path }) => [from.name, to.name, !!path]), [['Homes, CO', 'Works, CO', true], ['North, CO', 'Works, CO', true], ['North, CO', 'North, CO', false], ['Homes, CO', 'Border, WY', true]].sort((a, b) => gapOf(b) - gapOf(a)))
  const { unit, classes, lines } = shownResult(flows())
  assert.equal(unit, 'With a trip in 60 min, sized by workers without a trip')
  assert.deepEqual([classes.length, lines.filter(({ paths }) => paths.length).map(({ at: own }) => own).sort()], [4, pairs.filter(({ path }) => path).map(({ connected, all }) => [0.1, 0.25, 0.5].filter((end) => connected / all >= end).length).sort()])
  const [table] = resultTables(project, flows())
  const csv = toCSV(table!.columns, table!.rows)
  assert.ok(csv.startsWith('Home,Work,Workers,Share of workers there (%),Workers without a trip,Within 60 min (%),One seat (%)'), csv)
  assert.equal(table!.rows.length, pairs.length)
  assert.equal(flowFigures(flows())[0]!.sides[0]!.text, '46%')
  const saved = shapesOut({ ...project, results: { flows: flows() }, order: [...project.order, 'flows'] }, ['flows'])
  assert.ok(JSON.stringify(saved).includes('without_trip'))
})

test('its question, its name and what is wrong with it', () => {
  assert.equal(newName(project, flows(), 'flows'), 'Commutes in Region')
  assert.equal(newName(project, flows({ between: ['all', 'p'] }), 'flows'), 'Commutes Between 2 Locations')
  const question = questionOf(project, flows({ minutes: 45 })) as ConnectionsQuestion
  // One location stands for the cities in it, and with others only where that is chosen.
  const both = (split?: string[]) => { const { within, polygons } = questionOf(project, flows({ between: ['all', 'p'], ...(split && { split }) })) as ConnectionsQuestion; return [within, polygons.map(({ id }) => id)] }
  assert.deepEqual([both(), both(['all'])], [[null, ['all', 'p']], [ALL, ['p']]])
  assert.deepEqual([question.within, question.polygons, question.minutes, question.transit!.day, question.transit!.from], [ALL, [], 45, 'weekday', 420])
  // Pay needs no new calculation, and a change of the limit does.
  assert.deepEqual(questionOf(project, flows({ pay: 'low' })), questionOf(project, flows()))
  assert.notDeepEqual(questionOf(project, flows({ minutes: 45 })), questionOf(project, flows()))
  assert.equal(questionOf(project, flows({ between: [] })), null)
  assert.deepEqual(problems(flows()), [])
  const bare = { ...project, transitRoutes: {} }
  assert.deepEqual([questionOf(bare, flows()), resultProblems(bare, flows(), null).map(({ text }) => text)], [null, ['No transit routes']])
  assert.ok(problems(flows({ between: [] })).includes('No location chosen'))
  assert.ok(problems(flows({}, { ...output, overlap: true })).some((text) => text.startsWith('Locations overlap')))
  const said = JSON.stringify(askedOf(project, flows({ minutes: 45, between: ['p'] }, null)))
  for (const text of ['Between', 'South', '45 min']) assert.ok(said.includes(text), said)
  assert.ok(brokenLinks({ ...project, results: { flows: flows({ between: ['gone'] }) }, order: [...project.order, 'flows'] }).includes('flows has a missing polygon'))
  assert.ok(ANALYSES.flows)
})

test('a chosen line has dashes that move to work, and the others step back', () => {
  const colors = (moved: number) => (dashesAlong(110, 1, moved, 'white') as unknown[]).slice(2) as (string | number)[]
  const ends = (moved: number) => colors(moved).filter((one): one is number => typeof one === 'number').map((end) => Math.round(end * 110))
  // Seven pixels of every 22.
  assert.deepEqual([colors(0)[0], ends(0)], ['white', [7, 22, 29, 44, 51, 66, 73, 88, 95]])
  assert.deepEqual(ends(3).slice(0, 3), [3, 10, 25])
  assert.deepEqual(ends(22), ends(0))
  assert.ok(ends(3).every((end, i, all) => !i || end > all[i - 1]!))
  // A line that is long on the screen has no more than so many.
  assert.ok(colors(0).length > 5 && (dashesAlong(50_000, 1, 0, 'white') as unknown[]).length < 260)

  const scene = buildScene({ ...project, results: { flows: flows() }, order: [...project.order, 'flows'] }, 'all', false, null)
  const at = pairsOf(flows()).findIndex(({ path }) => path)
  const found = buildChosen(scene, 'flows', [at])!
  assert.deepEqual(found.line!.path, pairsOf(flows())[at]!.path)
  assert.match(String(found.said!.properties.text), / to .*workers/s)
  assert.ok(found.back.length > 0 && !found.back.includes(found.line!.item.properties.key))
  // A commute within one city has no line, and neither has another kind of map.
  assert.equal(buildChosen(scene, 'flows', [pairsOf(flows()).findIndex(({ path }) => !path)]), null)
  assert.equal(buildChosen(scene, 'all', [0]), null)
})

test('lines are as wide as all commutes, those without a trip or those with one, also for one city', () => {
  const widest = (inputs: Partial<FlowsResult['inputs']>) => { const { pairs, sized } = linesOf(flows(inputs))!; return [sized, pairs[0]!.from.name, pairs[0]!.to.name] }
  assert.deepEqual([widest({}), widest({ lines: 'all' }), widest({ lines: 'with' })].map(([sized]) => sized), ['without', 'all', 'with'])
  assert.deepEqual(widest({ lines: 'with' }).slice(1), ['Homes, CO', 'Works, CO'])
  assert.deepEqual([sizedOf(flows({ lines: 'with' }, { ...output, isPlain: true })), sizedOf(flows({}, null))], ['all', null])
  const { units, own } = { units: shownResult(flows({ lines: 'all' })).unit, own: shownResult(flows({}, { ...output, isPlain: true })) }
  assert.equal(units, 'With a trip in 60 min, sized by workers')
  assert.deepEqual([own.unit, own.classes.map(({ label }) => label)], ['Commutes, sized by workers', ['All commutes']])
  // Two colors for the way there and the way back.
  const north = output.areas.find(({ name }) => name === 'North, CO')!
  const one = shownResult(flows({ city: north.id }))
  assert.deepEqual(one.classes.map(({ label }) => label), ['From North, CO', 'To North, CO'])
  assert.ok(pairsOf(flows({ city: north.id })).every(({ from, to }) => from === north || to === north))
  // The place itself can be chosen, and then its lines stay.
  const scene = buildScene({ ...project, results: { flows: flows() }, order: [...project.order, 'flows'] }, 'all', false, null)
  const spot = shownResult(flows()).places.find(({ key }) => key === north.id)!
  const { back: all } = buildChosen(scene, 'flows', [spot.shape])!
  const back = all.filter((key) => !key.endsWith('amount'))
  assert.ok(back.some((key) => key.includes('0800001 5600004')) && !back.some((key) => key.includes(`${north.id} 0800003`)), back.join())
})

test('a location can be beside the cities of another, and a share is of all workers who live there', async () => {
  const found = await answer({ ...ask({ within: ALL, polygons: [{ id: 'p', name: 'South', parts: box(-1, -1, 1, 1) }] }), transit: null })
  assert.deepEqual(found.areas.map(({ name }) => name).slice(0, 2), ['South', 'Homes, CO'])
  assert.equal(found.overlap, true)
  // The part of Homes at the stop, in South and in its city.
  assert.equal(pair(found, 'South', 'Works, CO')!.all[0], 750 + 80 + 300)
  assert.equal(pair(found, 'Homes, CO', 'Works, CO')!.all[0], 1480)
  assert.deepEqual(found.areas.slice(0, 2).map(({ workers }) => workers!.all), [1680 * 0.75 + 80 * 0.25, 1680])
  const [first] = pairsOf(flows({ lines: 'all' }, { ...output, isPlain: true })).filter(({ from, to }) => from.name === 'Homes, CO' && to.name === 'Works, CO')
  assert.equal(first!.share, '88%')
})
