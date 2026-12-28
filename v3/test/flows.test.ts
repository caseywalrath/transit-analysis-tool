// Commute Flows: how a tract that the boundary cuts is shared out, names and rounding, the files of commutes, and what the panel,
// the table, the map, the layer file and the printed page say. The commutes are made up. Adams County plays a part of Wyoming here,
// so that the area lies in two states.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { gunzipSync, gzipSync } from 'node:zlib'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { flowsFile, type MadeFlows } from './fixtures/flows.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { blocksNear } from '../src/data/census.ts'
import { commutes } from '../src/data/connections.ts'
import { parseFlows } from '../src/data/flows.ts'
import { jobsByBlock } from '../src/data/jobs.ts'
import { breaksFor } from '../src/engines/classBreaks.ts'
import { jobsText, placeName, placeNames, roundJobs, sharesOf, shareText } from '../src/engines/flows.ts'
import type { LngLat } from '../src/engines/paths.ts'
import { simplerTogether } from '../src/engines/sharedBorders.ts'
import { brokenLinks } from '../src/project/check.ts'
import { mappedFlows } from '../src/project/flows.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { CommuteFlows, FlowsResult, PolygonFeature, Project } from '../src/project/types.ts'
import { newName } from '../src/resultNames.ts'
import { askedOf } from '../src/ui/print/said.ts'
import { flowFigures } from '../src/ui/results/figures.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { resultProblems } from '../src/ui/warnings.ts'

const [MINE, OTHER, FAR, ELSEWHERE] = ['08031004403', '56001007900', '08031001500', '49035100100']
const [DENVER, REST, TOWN, UTAH] = ['0820000', '56001', '0812345', '4967000']
const PLACES = { [DENVER]: 'Denver city, CO', [REST]: 'Rest of Adams County, WY', [TOWN]: 'Glendale city, CO', [UTAH]: 'Salt Lake City city, UT' }
// Between the two states, so that it is in the files of both.
const SHARED: MadeFlows['pairs'] = [[`${MINE} ${DENVER}`, `${OTHER} ${REST}`, 300, 90], [`${OTHER} ${REST}`, `${MINE} ${DENVER}`, 500, 100]]
const COLORADO = flowsFile({
  state: '08', year: 2024, places: PLACES,
  pairs: [...SHARED, [`${FAR} ${DENVER}`, `${MINE} ${DENVER}`, 1000, 200], [`${FAR} ${TOWN}`, `${MINE} ${DENVER}`, 60, 10], [`${MINE} ${DENVER}`, `${FAR} ${DENVER}`, 40, 40], [`${MINE} ${DENVER}`, `${MINE} ${DENVER}`, 200, 30], [`${ELSEWHERE} ${UTAH}`, `${MINE} ${DENVER}`, 80, 0], [`${FAR} ${DENVER}`, `${FAR} ${DENVER}`, 9000, 0]],
  split: { [FAR]: [['1000', DENVER], ['1001', TOWN], ['2000', DENVER], ['2017', TOWN]] },
})
const WYOMING = flowsFile({ state: '56', year: 2021, places: PLACES, pairs: [...SHARED, [`${OTHER} ${REST}`, `${OTHER} ${REST}`, 100, 20]] })

const moved = (text: string) => text.replaceAll('08001', '56001')
const bytes = (data: Uint8Array) => new Response(new Uint8Array(data))
Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => {
  const url = new URL(String(address))
  switch (/\/data\/(.*)$/.exec(url.pathname)?.[1]) {
    case 'flows/years.json': return new Response('{"08":2024,"56":2021}')
    case 'flows/08.bin.gz': return bytes(COLORADO)
    case 'flows/56.bin.gz': return bytes(WYOMING)
    case 'jobs/years.json': return new Response('{"08":2023,"56":2023}')
    case 'jobs/08.csv.gz': return bytes(JOBS)
    case 'jobs/56.csv.gz': return bytes(gzipSync(moved(gunzipSync(JOBS).toString())))
    default: return url.pathname.includes('/acs/acs5') ? new Response(JSON.stringify([['B08301_001E', 'B08301_001M', 'B08301_021E', 'B08301_021M', 'B08008_002E', 'B08008_002M', 'B08008_003E', 'B08008_003M', 'state', 'county', 'tract'], ...(url.href.includes('56') ? [] : [['2000', '100', '300', '50', '1000', '80', '600', '60', '08', '031', MINE.slice(5)]])])) : new Response(moved(JSON.stringify(answerTo(new URL(moved(url.href).replaceAll('56001', '08001'))))))
  }
})
const tools = { pause: async () => {}, progress: () => {} }

const [WEST, EAST, SOUTH, NORTH] = [-104.895, -104.873, 39.735, 39.7515]
const ring: LngLat[] = [[WEST, SOUTH], [EAST, SOUTH], [EAST, NORTH], [WEST, NORTH], [WEST, SOUTH]]
const project: Project = denver()
const own = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
project.features[own.id] = { ...own, parts: [[ring]] }
const made = (inputs: Partial<FlowsResult['inputs']> = {}, output: CommuteFlows | null = null): FlowsResult => ({ id: 'flows', name: '', kind: 'flows', inputsHash: '', output, inputs: { areaId: own.id, ...inputs } })
const problems = (result: FlowsResult) => resultProblems(project, result, null).map(({ text }) => text)
const asked = await commutes(questionOf(project, made()) as never, tools)
assert.ok('output' in asked, JSON.stringify(asked))
const output = asked.output as CommuteFlows

test('what a tract has is shared out by where its residents and jobs are', () => {
  const block = (unit: string, residents: number, jobs: number, isInside: boolean) => ({ unit, residents, jobs, isInside })
  const shares = sharesOf([block('cut', 30, 0, true), block('cut', 10, 8, false), block('cut', 0, 8, true), block('new', 0, 0, true), block('new', 0, 0, false), block('out', 5, 5, false)])
  // Homes in "new" were built since the census, so each of its two blocks counts the same.
  assert.deepEqual([...shares], [['cut', { residents: 0.75, jobs: 0.5 }], ['new', { residents: 0.5, jobs: 0.5 }]])
})

test('places are called by their own names, with more where two would be the same', () => {
  assert.deepEqual(['Aurora city, CO', 'Rest of Adams County, CO', 'Brewster town (Barnstable, MA)', 'Indianapolis city (balance), IN', 'Carson City, NV'].map((text) => placeName(text).name), ['Aurora', 'Rest of Adams County', 'Brewster town', 'Indianapolis', 'Carson City'])
  assert.deepEqual(placeNames(['Denver city, CO', 'Cheyenne city, WY'], new Set(['CO'])), ['Denver', 'Cheyenne, WY'])
  assert.deepEqual(placeNames(['Denver city, CO', 'Cheyenne city, WY'], new Set(['CO', 'WY'])), ['Denver, CO', 'Cheyenne, WY'])
  assert.deepEqual(placeNames(['Dover city, NJ', 'Dover town, NJ', 'Newark city, NJ'], new Set(['NJ'])), ['Dover city', 'Dover town', 'Newark'])
})

test('jobs have two digits, and fewer than 50 are not said', () => {
  assert.deepEqual([0, 49.9, 50, 104, 58_183, 1_249_000].map(jobsText), ['<50', '<50', '50', '100', '58,000', '1,200,000'])
  assert.deepEqual([roundJobs(49), roundJobs(155)], [null, 160])
  assert.deepEqual([shareText(49, 9000), shareText(58_183, 187_117), shareText(60, 187_117)], ['', '31%', '0.032%'])
})

test('a file of commutes is read back, with the city of each block', () => {
  const flows = parseFlows(gunzipSync(COLORADO))
  const named = (unit: number) => `${flows.tracts[flows.tractOf[unit]!]} ${flows.places[flows.placeOf[unit]!]![0]}`
  const pairs = Array.from(flows.work, (work, i) => [named(work), named(flows.home[i]!), flows.all[i], flows.low[i]])
  assert.equal(pairs.length, 8)
  assert.deepEqual(pairs.find(([work]) => work === `${FAR} ${TOWN}`), [`${FAR} ${TOWN}`, `${MINE} ${DENVER}`, 60, 10])
  assert.deepEqual(pairs.filter(([, , all]) => all === 9000).length, 1)
  const place = (block: string) => { const unit = flows.unitOf(block); return unit === null ? null : named(unit) }
  assert.deepEqual([`${FAR}1000`, `${FAR}1001`, `${FAR}2017`, `${FAR}9999`, `${MINE}1003`, `${OTHER}1000`, '080990001001000'].map(place), [`${FAR} ${DENVER}`, `${FAR} ${TOWN}`, `${FAR} ${TOWN}`, null, `${MINE} ${DENVER}`, null, null])
  assert.throws(() => parseFlows(gunzipSync(COLORADO).subarray(0, -1)))
})

test('each end counts by the part of its tract inside, once for commutes between two states', async () => {
  // Worked out apart from the analysis: the shares of the two tracts by hand, from their blocks.
  const blocks = await blocksNear([[-104.92, 39.72, -104.85, 39.77]] as never, tools.pause)
  const jobs = (await jobsByBlock(blocks.map(({ geoid }) => geoid)))!
  const shares = [MINE, OTHER].map((tract) => {
    const all = blocks.filter(({ geoid }) => geoid.startsWith(tract))
    const inside = all.filter(({ at: [lng, lat] }) => lng > WEST && lng < EAST && lat > SOUTH && lat < NORTH)
    const sum = (list: typeof all, of: (one: (typeof all)[number]) => number) => list.reduce((total, one) => total + of(one), 0)
    return [({ pop }: { pop: number }) => pop, ({ geoid }: { geoid: string }) => jobs.get(geoid) ?? 0].map((of) => sum(inside, of as never) / sum(all, of as never)) as [number, number]
  })
  const [[r1, j1], [r2, j2]] = shares as [[number, number], [number, number]]
  for (const share of [r1, j1, r2, j2]) assert.ok(share > 0 && share <= 1, shares.join())
  assert.ok(r1 < 1 && r2 < 1, 'both tracts are cut')
  const near = (found: number, expected: number) => assert.ok(Math.abs(found - expected) < 0.15, `${found} for ${expected}`)
  near(output.work.all, r1 * (500 + 1000 + 60 + 200 + 80) + r2 * (300 + 100))
  near(output.work.low, r1 * (100 + 200 + 10 + 30) + r2 * (90 + 20))
  near(output.home.all, j1 * (300 + 40 + 200) + j2 * (500 + 100))
  near(output.inside.all, r2 * j1 * 300 + r1 * j2 * 500 + r1 * j1 * 200 + r2 * j2 * 100)
  const place = (id: string) => output.work.places.find((one) => one.id === id)!
  near(place(DENVER).all, r1 * 1200 + r2 * 300)
  near(place(TOWN).all, r1 * 60)
  // A line has only what goes out of the area, and there is none to Utah, which is not on the map.
  const { line, all: toDenver } = place(DENVER)
  assert.ok(line!.out.all < toDenver && line!.out.all >= toDenver - output.inside.all - 0.2, `${line!.out.all} of ${toDenver}`)
  assert.equal(output.work.places.find(({ name }) => name === 'Salt Lake City, UT')!.line, undefined)
  assert.deepEqual(output.work.places.map(({ name }) => name).sort(), ['Denver, CO', 'Glendale, CO', 'Rest of Adams County, WY', 'Salt Lake City, UT'])
  // Utah is not on the map, and is said to be beyond it.
  near(output.work.beyond.all, r1 * 80)
  near(output.areas.reduce((sum, { work }) => sum + work.all, 0) + output.work.beyond.all, output.work.all)
  assert.deepEqual([output.years, output.isPartial, output.fromHome.value, output.ownCity!.value], [[2021, 2024], undefined, 15, 60])
  // Without the other tract, whose survey is missing: the square root of 60² − 0.6² × 80², of 1,000.
  assert.equal((output.ownCity as { margin: number }).margin, 3.6)
  // Of all workers who live there, wherever they work.
  assert.deepEqual(output.home.places.map(({ name, workers }) => [name, workers?.all]).sort(), [['Denver, CO', 500 + 1000 + 60 + 40 + 200 + 80 + 9000], ['Rest of Adams County, WY', 300 + 100]])
})

test('the panel, table, map and exports round alike', () => {
  const [work, home] = [made({ arrows: 0 }, output), made({ show: 'home' }, output)]
  assert.deepEqual([flowFigures(work)[0]!.label, flowFigures(home)[0]!.label], ['Residents who also work here', 'Workers who also live here'])
  assert.equal(flowFigures(work)[1]!.sides[0]!.text, jobsText(output.work.all))
  assert.deepEqual(flowFigures(work).slice(2).map(({ sides: [one] }) => one!.text), ['60% ±4', '15% ±2'])
  assert.equal(flowFigures(home).length, 2)
  const [places, tracts] = resultTables(project, work)
  const csv = toCSV(places!.columns, places!.rows)
  assert.ok(csv.includes(jobsText(output.work.places[0]!.all).replace(',', '')), csv)
  assert.equal(tracts!.rows.length, mappedFlows(work).length)
  const outside = output.work.places.find(({ all }) => all < 50)
  if (outside) assert.ok(csv.includes('<50'))
  const { unit, shapes } = shownResult(work)
  assert.deepEqual([unit, shapes.length], ['Workplaces of residents, per sq mi', mappedFlows(work).length])
  assert.equal(shownResult(made({ show: 'home', pay: 'low' }, output)).unit, 'Homes of workers paid up to $1,250 a month, per sq mi')
  // Lines come after the tracts, in a class of their own.
  const withLines = shownResult(made({ lines: 'all' }, output))
  const drawn = withLines.lines.filter(({ paths }) => paths.length)
  assert.deepEqual([withLines.classes.at(-1)!.label, withLines.classes.length, withLines.marks], ['All commutes', shownResult(work).classes.length + 1, 1])
  assert.ok(drawn.length > 0 && drawn.every(({ at, shape }) => at === withLines.classes.length - 1 && shape! >= mappedFlows(work).length))
  assert.deepEqual(withLines.classes.slice(0, -1), shownResult(work).classes)
  const saved = shapesOut({ ...project, results: { flows: work }, order: [...project.order, 'flows'] }, ['flows'])
  assert.ok(JSON.stringify(saved).includes('workplaces'))
})

test('its name, its question and what is wrong with it', () => {
  assert.equal(newName(project, made(), 'flows'), `Workers Out of ${own.name}`)
  assert.equal(newName(project, made({ show: 'home' }), 'flows'), `Workers Into ${own.name}`)
  assert.deepEqual(ANALYSES.flows.start(project, []), { inputs: { areaId: own.id, show: 'home', lines: 'all' } })
  // Another direction or pay needs no new calculation.
  assert.deepEqual(questionOf(project, made({ show: 'home', pay: 'low' })), questionOf(project, made()))
  assert.deepEqual(problems(made({}, { ...output, years: [2024] })), [])
  assert.ok(problems(made({}, output)).length > 0, 'two states with different years')
  assert.ok(problems(made({}, { ...output, years: [2024], isPartial: true })).length > 0)
  assert.ok(problems(made({}, { ...output, years: [] })).length > 0)
  assert.ok(JSON.stringify(askedOf(project, made({ show: 'home', pay: 'low' }, output))).includes('Up to $1,250 a month'))
  assert.deepEqual(brokenLinks({ ...project, results: { flows: made({ areaId: 'gone' }) }, order: [...project.order, 'flows'] }).length, 1)
})

test('classes that multiply keep a region and its job centers apart', () => {
  const values = [...Array(80)].map((_, i) => 10 * 1.05 ** i)
  assert.deepEqual(breaksFor([...values, 5000, 40_000], 'geometric', 5), [20, 50, 200, 500])
  assert.deepEqual([breaksFor([], 'geometric'), breaksFor([7], 'geometric')], [breaksFor([], 'natural'), breaksFor([7], 'natural')])
})

test('neighbors keep one border when they are drawn with fewer points', () => {
  // Two squares of about a mile whose shared side wobbles by a few feet.
  const side: LngLat[] = [...Array(21)].map((_, i) => [-105 + (i % 2 ? 0.00001 : 0), 39.7 + i * 0.0007])
  const [bottom, top] = [side[0]!, side.at(-1)!]
  const west: LngLat[] = [...side, [-105.02, top[1]], [-105.02, bottom[1]], bottom]
  const east: LngLat[] = [bottom, [-104.98, bottom[1]], [-104.98, top[1]], ...side.toReversed()]
  const [one, other] = simplerTogether([[[west]], [[east]]], 100).map((parts) => parts[0]![0]!) as [LngLat[], LngLat[]]
  assert.deepEqual([one.length, other.length], [5, 5])
  const shared = one.filter((at) => other.some((to) => to.join() === at.join()))
  assert.equal(new Set(shared.map(String)).size, 2)
  for (const drawn of [one, other]) assert.deepEqual(drawn[0], drawn.at(-1))
})
