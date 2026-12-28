import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { gzipSync } from 'node:zlib'
import { boundaryAt } from '../src/data/boundaries.ts'
import { askTigerweb, residentsOf } from '../src/data/census.ts'
import { FetchError } from '../src/data/fetchJson.ts'
import { jobsIn, parseJobs } from '../src/data/jobs.ts'
import { countIn } from '../src/data/near.ts'
import { meets, rectangles, squareSource } from '../src/data/squares.ts'
import { circle } from '../src/engines/areas.ts'
import { squareKey, squaresForBoxes, type Box } from '../src/engines/prefetchGrid.ts'
import { hasBuffer, milesOf, nearKind, nearOf, remeasured, setNear, usesStreets } from '../src/project/near.ts'
import { ANALYSES } from '../src/analyses/index.ts'
import type { DemandQuestion } from '../src/data/demand.ts'
import { aroundOf } from '../src/project/around.ts'
import { patternsOf } from '../src/project/transit.ts'
import type { DemandResult, LngLat, NearRule, PointFeature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

afterEach(() => mock.restoreAll())
const pause = async () => {}
const refused = () => new Response('', { status: 403 })
/** Answers requests by a part of their address, and returns the addresses asked for. */
function serve(answers: Record<string, (url: URL) => Response>): string[] {
  const asked: string[] = []
  mock.method(globalThis, 'fetch', async (address: string | URL) => {
    asked.push(String(address))
    const found = Object.entries(answers).find(([part]) => String(address).includes(part))
    return found ? found[1](new URL(String(address))) : refused()
  })
  return asked
}
const json = (value: unknown) => () => new Response(JSON.stringify(value))

// ---- Map squares ----

test('squares are put together in rectangles that cover each once', () => {
  const at = (col: number, row: number) => ({ col, row, key: squareKey(col, row) })
  const block = [0, 1, 2, 3, 4].flatMap((row) => [0, 1, 2, 3, 4].map((col) => at(col, row)))
  for (const squares of [block, block.filter(({ col, row }) => col !== 2 || row !== 2), block.filter(({ col, row }) => col > row)]) {
    const groups = rectangles(squares, 4)
    assert.deepEqual(groups.flat().map(({ key }) => key).sort(), squares.map(({ key }) => key).sort())
    for (const group of groups) {
      const [cols, rows] = [new Set(group.map(({ col }) => col)), new Set(group.map(({ row }) => row))]
      assert.equal(group.length, cols.size * rows.size)
      assert.ok(cols.size <= 4 && rows.size <= 4)
    }
  }
  assert.equal(rectangles(block, 5).length, 1)
})

interface Thing { id: number; box: Box }
const things: Thing[] = [{ id: 1, box: [0.1, 0.1, 0.2, 0.2] }, { id: 2, box: [0.5, 0.5, 1.5, 0.6] }, { id: 3, box: [1.6, 0.1, 1.7, 0.2] }, { id: 4, box: [5, 5, 5.1, 5.1] }]
const source = (fetch: (box: Box) => Promise<Thing[]>) => squareSource<Thing>({ name: 'things', size: 1, most: 2, days: 1, fetch, boxOf: ({ box }) => box, idOf: ({ id }) => id })

test('a square is downloaded once, and what crosses two squares is given once', async () => {
  const asked: Box[] = []
  const near = source(async (box) => { asked.push(box); return things.filter((thing) => meets(thing.box, box)) })
  const first = await near([[0.1, 0.1, 0.9, 0.9]], pause)
  assert.deepEqual(first.map(({ id }) => id), [1, 2])
  assert.equal(await near([[0.3, 0.3, 0.4, 0.4]], pause), first)
  const both = await near([[0.1, 0.1, 1.9, 0.9]], pause)
  assert.deepEqual(both.map(({ id }) => id).sort(), [1, 2, 3])
  assert.equal(asked.length, 2)
  assert.ok(asked[1]![0] >= 0.9, 'only the new square')
})
test('two callers at once share a download, and a failed one is tried again', async () => {
  let count = 0
  const near = source(async () => {
    count++
    await new Promise((resolve) => setTimeout(resolve, 5))
    if (count === 1) throw new FetchError('busy', 'no')
    return things.slice(0, 1)
  })
  const box: Box = [0.1, 0.1, 0.2, 0.2]
  const results = await Promise.allSettled([near([box], pause), near([box], pause)])
  assert.deepEqual(results.map(({ status }) => status), ['rejected', 'rejected'])
  assert.equal(count, 1)
  assert.equal((await near([box], pause)).length, 1)
})
test('a canceled run leaves nothing half done', async () => {
  let count = 0
  const near = source(async () => { count++; return [] })
  await assert.rejects(near([[0.1, 0.1, 0.2, 0.2]], async () => { throw new Error('canceled') }))
  assert.equal(count, 0)
  assert.deepEqual(await near([[0.1, 0.1, 0.2, 0.2]], pause), [])
})

// ---- The Census Bureau ----

test('trouble inside an ordinary answer counts as a failure', async () => {
  for (const answer of [{ error: { code: 500 } }, { features: [], exceededTransferLimit: true }, { features: [], properties: { exceededTransferLimit: true } }]) {
    serve({ tigerweb: json(answer) })
    await assert.rejects(askTigerweb('any', {}), FetchError)
  }
})
test('residents are read by county, without the codes that stand for no figure', async () => {
  const asked = serve({ 'api.census.gov': json([['B01003_001E', 'B01003_001M', 'state', 'county', 'tract', 'block group'], ['1200', '210', '08', '031', '001000', '1'], ['-666666666', '-222222222', '08', '031', '001000', '2'], [null, null, '08', '031', '001000', '3'], ['900', '-555555555', '08', '031', '001000', '4'], ['800', '-222222222', '08', '031', '001000', '5']]) })
  const found = await residentsOf(['080310010001', '080310010002', '080310010003', '080310010004', '080310010005'], 'blockGroup', 2023)
  assert.deepEqual([...found], [['080310010001', { value: 1200, margin: 210 }], ['080310010004', { value: 900, margin: 0 }], ['080310010005', { value: 800, margin: null }]])
  await residentsOf(['080310010001'], 'blockGroup', 2023)
  assert.equal(asked.length, 1)
  assert.match(asked[0]!, /\/2023\/acs\/acs5\?get=B01003_001E,B01003_001M&for=block%20group:\*&in=state:08&in=county:031&in=tract:\*/)
})
test('Connecticut is matched though the survey has other counties', async () => {
  const asked = serve({ 'api.census.gov': json([['B01003_001E', 'B01003_001M', 'state', 'county', 'tract'], ['900', '90', '09', '110', '500100']]) })
  assert.deepEqual([...await residentsOf(['09003500100'], 'tract', 2024)], [['09003500100', { value: 900, margin: 90 }]])
  assert.match(asked[0]!, /in=state:09&in=county:\*/)
})
test('a town or settlement is found only by its name, and a city also under another name', async () => {
  const shape = (name: string) => ({ properties: { BASENAME: name, NAME: `${name} County` }, geometry: { type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] } })
  serve({ 'MapServer/4/': json({ features: [] }), 'MapServer/5/': json({ features: [shape('St. Mary')] }), 'SubMCD/MapServer/1/': json({ features: [shape('Big Town')] }), State_County: json({ features: [shape('Boulder')] }) })
  assert.equal((await boundaryAt('city', 'Saint Mary', [0, 0]))!.name, 'St. Mary')
  assert.equal(await boundaryAt('city', 'Elsewhere', [0, 0]), null)
  const county = (await boundaryAt('county', 'Boulder', [0, 0]))!
  assert.equal(county.name, 'Boulder County')
  assert.equal(county.parts.length, 1)
  serve({ 'MapServer/4/': json({ features: [shape('Nashville-Davidson')] }), tigerweb: json({ features: [] }) })
  assert.equal((await boundaryAt('city', 'Nashville', [0, 0]))!.name, 'Nashville-Davidson')
  serve({ tigerweb: json({ features: [] }) })
  assert.equal(await boundaryAt('city', 'Paris', [2, 48]), null)
})

// ---- Jobs ----

test('jobs are added up by block, and states without figures are told apart', async () => {
  assert.deepEqual([...parseJobs('w_geocode,C000,CE01\n080010001001000,12,3\n\n')], [['080010001001000', { jobs: 12, lowWage: 3, daily: null }]])
  assert.deepEqual([...parseJobs('w_geocode,C000,CE01,CNS07,CNS15,CNS16\r\n080010001001000,12,3,1,2,4')], [['080010001001000', { jobs: 12, lowWage: 3, daily: 7 }]])
  Object.defineProperty(globalThis, 'location', { configurable: true, value: { href: 'https://example.test/v3/dist/worker.js' } })
  let isDown = true
  const asked = serve({
    'years.json': (url) => (isDown ? refused() : json({ '08': 2024, 26: 2021 })()) ?? url,
    '08.csv.gz': () => new Response(gzipSync('w_geocode,C000\n080010001001000,12\n080010001001001,5\n')),
    '26.csv.gz': () => new Response(gzipSync('w_geocode,C000\n260010001001000,7\n')),
  })
  await assert.rejects(jobsIn(['080010001001000']), FetchError)
  isDown = false
  assert.deepEqual(await jobsIn(['080010001001000', '080010001001001', '080010001001009']), { jobs: 17, lowWage: null, daily: null, years: [2024], isPartial: false })
  assert.equal(asked.at(-1), 'https://example.test/v3/data/jobs/08.csv.gz')
  assert.deepEqual(await jobsIn(['080010001001000', '260010001001000']), { jobs: 19, lowWage: null, daily: null, years: [2024, 2021], isPartial: false })
  assert.deepEqual(await jobsIn(['080010001001000', '720010001001000']), { jobs: 12, lowWage: null, daily: null, years: [2024], isPartial: true })
  assert.equal(await jobsIn(['720010001001000']), null)
})

// ---- Figures or a reason, never a wrong number ----

const census = { level: 'tract', year: 2022, partial: 'residents' } as const
const countAt = (at: LngLat) => countIn({ parts: [[circle(at, 0.25)]], census }, { pause })
const square = ([lng, lat]: LngLat, half: number) => [[lng - half, lat - half], [lng + half, lat - half], [lng + half, lat + half], [lng - half, lat + half], [lng - half, lat - half]]
/** One tract with one block in the middle of it. */
const country = (at: LngLat, tract: string) => ({
  'MapServer/10/': json({ features: [{ properties: { GEOID: tract, POP100: 50, HU100: 20 }, geometry: { type: 'Polygon', coordinates: [square(at, 0.01)] } }] }),
  'MapServer/2/': json({ features: [{ attributes: { GEOID: `${tract}1000`, INTPTLAT: String(at[1]), INTPTLON: String(at[0]), POP100: 50, HU100: 20 } }] }),
})

test('a server that refuses leaves a figure out', async () => {
  serve({})
  assert.deepEqual(await countAt([-100.02, 40.02]), { residents: { value: null, problem: 'failed' }, jobs: { value: null, problem: 'failed' } })
  serve({ ...country([-101.02, 40.02], '31001000100'), 'api.census.gov': refused })
  const { residents, jobs } = await countAt([-101.02, 40.02])
  assert.deepEqual(residents, { value: null, problem: 'failed' })
  assert.equal(jobs.value, null)
})
test('a survey without figures for a place is not nobody', async () => {
  serve({ ...country([-102.02, 40.02], '31003000100'), 'api.census.gov': json([['B01003_001E', 'B01003_001M', 'state', 'county', 'tract']]) })
  assert.deepEqual((await countAt([-102.02, 40.02])).residents, { value: null, problem: 'none' })
})
test('a figure comes with its margin of error, its years and how much it adds up', async () => {
  serve({ ...country([-103.02, 40.02], '31005000100'), 'api.census.gov': json([['B01003_001E', 'B01003_001M', 'state', 'county', 'tract'], ['60', '25', '31', '005', '000100']]), 'years.json': json({ 31: 2022 }) })
  assert.deepEqual((await countAt([-103.02, 40.02])).residents, { value: 60, margin: 25, years: [2022], areas: 1 })
})
test('outside the country there are no figures', async () => {
  serve({ tigerweb: json({ features: [] }) })
  assert.deepEqual(await countAt([2.35, 48.85]), { residents: { value: null, problem: 'none' }, jobs: { value: null, problem: 'none' } })
})
test('squares around a place reach every side of it', () => {
  assert.equal(squaresForBoxes([[-0.01, -0.01, 0.01, 0.01]], 0.05).length, 4)
})

// ---- How far is near ----

test('a point follows the project until it has a distance of its own', () => {
  const project = sampleProject()
  project.features.site = { type: 'point', id: 'site', name: 'Site', at: [0, 0], role: null }
  assert.equal(nearOf(project, 'site'), project.study.near.point)
  assert.equal(usesStreets(project), false)
  setNear(project, 'site', { along: 'streets', minutes: 5 })
  assert.deepEqual((project.features.site as PointFeature).near, { along: 'streets', minutes: 5 })
  assert.equal(usesStreets(project), true)
  setNear(project, 'site', { ...project.study.near.point })
  assert.equal('near' in project.features.site!, false)
  project.study.near.bus = { along: 'streets', miles: 1 }
  assert.equal(usesStreets(project), true)
})
test('a line has a distance as a point does, until a transit route follows it', () => {
  const project = sampleProject()
  project.features.trail = { type: 'line', id: 'trail', name: 'Trail', path: [[-105, 39.7], [-104.9, 39.7]] }
  const { point } = project.study.near
  const miles = (rule?: () => NearRule) => aroundOf(project, ['trail'], rule).paths.map((one) => one.miles)
  assert.deepEqual([nearOf(project, 'trail'), hasBuffer(project, 'trail'), miles()], [point, true, [point.miles]])
  setNear(project, 'trail', { along: 'straight', miles: 0.75 })
  assert.deepEqual([miles(), miles(() => ({ along: 'straight', miles: 1 }))], [[0.75], [1]])
  setNear(project, 'trail', { along: 'streets', minutes: 5 })
  assert.equal(aroundOf(project, ['trail']).walks.length, 1)
  assert.equal(usesStreets(project), true)
  const route = project.transitRoutes.r15!
  const drawing = patternsOf(route)[0]!.path.featureId
  assert.equal(hasBuffer(project, drawing), false)
})
test('Market Analysis of points and lines starts from their buffers', () => {
  const project = sampleProject()
  project.features.trail = { type: 'line', id: 'trail', name: 'Trail', path: [[-105, 39.7], [-104.9, 39.7]], near: { along: 'straight', miles: 0.75 } }
  const { start, ask } = ANALYSES.demand
  const begun = start(project, ['trail'])!
  assert.deepEqual(begun.inputs, { around: ['trail'], within: { along: 'straight', miles: 0.75 } })
  const reach = (inputs: DemandResult['inputs']) => {
    const asked = ask(project, { ...begun, inputs, id: 'd', name: 'D', kind: 'demand', inputsHash: null, output: null } as unknown as DemandResult) as DemandQuestion
    return asked.around!.paths.map(({ miles }) => miles)
  }
  assert.deepEqual([reach(begun.inputs), reach({ around: ['trail'] })], [[0.75], [1]])
  // Those that differ each keep their own.
  project.features.path = { type: 'line', id: 'path', name: 'Path', path: [[-105, 39.8], [-104.9, 39.8]], near: { along: 'straight', miles: 0.25 } }
  assert.deepEqual([start(project, ['trail', 'path'])!.inputs, reach({ around: ['trail', 'path'], buffers: true })], [{ around: ['trail', 'path'], buffers: true }, [0.75, 0.25]])
  // A transit route has no buffer of its own.
  assert.deepEqual(start(project, ['trail', 'r15'])!.inputs, { around: ['trail', 'r15'] })
})
test('a stop has the distance of what serves it', () => {
  const project = sampleProject()
  project.transitRoutes.r0!.mode = 'lightRail'
  project.features.alone = { type: 'point', id: 'alone', name: 'Alone', at: [0, 0], role: 'stop' }
  const kinds = () => ['s-york', 's-broadway', 's-alameda', 'alone', 'site'].map((id) => nearKind(project, id))
  // 15 is a bus and 0 light rail. Both stop at Broadway.
  assert.deepEqual(kinds(), ['bus', 'rail', 'rail', 'bus', 'point'])
  assert.equal(nearOf(project, 's-broadway'), project.study.near.rail)
})
test('a distance keeps its length when it is measured another way, and a walking time starts at 15 minutes', () => {
  const half = { along: 'straight', miles: 0.5 } as const
  assert.deepEqual(remeasured(half, 'streets', 3), { along: 'streets', miles: 0.5 })
  const timed = remeasured(half, 'minutes', 3)
  assert.deepEqual(timed, { along: 'streets', minutes: 15 })
  assert.equal(milesOf(timed, 3), 0.75)
  assert.deepEqual(remeasured(timed, 'straight', 3), { along: 'straight', miles: 0.75 })
  assert.deepEqual(remeasured({ along: 'straight', miles: 10 }, 'streets', 3), { along: 'streets', miles: 3 })
  assert.deepEqual(remeasured({ along: 'straight', miles: 0.05 }, 'minutes', 6), { along: 'streets', minutes: 15 })
})
