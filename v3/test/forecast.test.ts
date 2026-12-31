// Forecasts: which columns are read, where the growth goes, and that none is lost or counted twice.
import './fixtures/fakeDb.ts'
import type { FeatureCollection } from 'geojson'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import type { Answer } from '../src/data/answering.ts'
import { areaProfile, coverage, reach } from '../src/data/answers.ts'
import { demand } from '../src/data/demand.ts'
import { countIn } from '../src/data/near.ts'
import { openFiles } from '../src/data/openFile.ts'
import { routeReach } from '../src/data/routeReach.ts'
import { times } from '../src/data/times.ts'
import { changeIn, columnsFor, forecastIn, futureYears, layerChanges, spread } from '../src/engines/forecast.ts'
import type { FileShape } from '../src/engines/files/shapes.ts'
import { addFeature } from '../src/project/add.ts'
import { addLayer, layerFile } from '../src/project/addShapes.ts'
import { removeItems } from '../src/project/arrange.ts'
import { brokenLinks } from '../src/project/check.ts'
import { censusFor, renameYear, tidyFutures, yearsAhead } from '../src/project/forecast.ts'
import type { AnalysisKind, FutureYear, Id, Project, ResultOf, ShapesSource } from '../src/project/types.ts'
import { nameWithYear, newName } from '../src/resultNames.ts'
import { openDatabase } from '../src/storage.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
let isDown = false
mock.method(globalThis, 'fetch', async (address: string | URL) => {
  if (isDown) return new Response('', { status: 403 })
  const url = new URL(String(address))
  return url.pathname.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(url)))
})
const tools = { pause: async () => {}, progress: () => {} }
const files = openDatabase('files', ['files'])

test('columns are known by their names', () => {
  const found = (...columns: string[]) => forecastIn(columns, 2026)
  assert.deepEqual(found('TAZ', 'POP2020', 'POP2050', 'EMP2020', 'EMP2050', 'HH2020', 'PopDens2050'), {
    changes: false, years: [{ year: 2020, residents: 'POP2020', jobs: 'EMP2020' }, { year: 2050, residents: 'POP2050', jobs: 'EMP2050' }],
  })
  assert.deepEqual(found('HHPOP20', 'TOTPOP20', 'TOTPOP45', 'RetEmp45', 'TotEmp45', 'TotEmp20'), {
    changes: false, years: [{ year: 2020, residents: 'TOTPOP20', jobs: 'TotEmp20' }, { year: 2045, residents: 'TOTPOP45', jobs: 'TotEmp45' }],
  })
  assert.deepEqual(found('2025 Residents', '2050 Residents', '2050 Jobs')!.years, [{ year: 2025, residents: '2025 Residents' }, { year: 2050, residents: '2050 Residents', jobs: '2050 Jobs' }])
  // What the current app reads: with nothing to compare them with, they are what is added.
  assert.deepEqual(found('GEOID', 'pop_2030', 'pop_2040'), { changes: true, years: [{ year: 2030, residents: 'pop_2030' }, { year: 2040, residents: 'pop_2040' }] })
  assert.deepEqual(found('POP2020', 'POPCHG2050', 'EMPCHG2050'), { changes: true, years: [{ year: 2050, residents: 'POPCHG2050', jobs: 'EMPCHG2050' }] })
  // Boundaries often come with the counts of past years.
  assert.equal(found('NAME', 'POP2010', 'POP2020'), null)
  assert.equal(found('NAME', 'AREA', 'ACRES2050'), null)
})

test('the change is from the earliest year', () => {
  const forecast = { changes: false, years: [{ year: 2050, residents: 'c', jobs: 'j' }, { year: 2020, residents: 'a' }, { year: 2035, residents: 'b' }] }
  assert.deepEqual(futureYears(forecast).map(({ year }) => year), [2035, 2050])
  assert.deepEqual(columnsFor(forecast, 2050), { from: { residents: 'a' }, to: { residents: 'c', jobs: 'j' } })
  assert.equal(columnsFor(forecast, 2020), null)
  const columns = columnsFor(forecast, 2050)!
  assert.deepEqual(changeIn({ a: 100, b: 150, c: '1,200', j: 50 }, columns), { residents: 1100, jobs: 0 }, 'jobs have nothing to be compared with')
  assert.deepEqual(changeIn({ a: 100, c: null }, columns), { residents: 0, jobs: 0 }, 'an empty one is not zero')
  assert.deepEqual(changeIn({ up: 30 }, { from: null, to: { residents: 'up' } }), { residents: 30, jobs: 0 })
})

test('the forecast summary adds polygons only, keeps a true zero and leaves unusable pairs blank', () => {
  const forecast = { changes: false, years: [
    { year: 2050, residents: 'future', jobs: 'jobs' },
    { year: 2020, residents: 'base', jobs: 'old' },
    { year: 2035, residents: 'early', jobs: 'empty' },
  ] }
  const ring = [[0, 0], [1, 0], [0, 1], [0, 0]]
  const data: FeatureCollection = { type: 'FeatureCollection', features: [
    { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: { base: '10,000', early: 10100, future: 12000, old: 500, jobs: 400, empty: ' ' } },
  ] }
  assert.deepEqual(layerChanges(forecast, data), [
    { year: 2035, residents: 100, jobs: null }, { year: 2050, residents: 2000, jobs: -100 },
  ])
  assert.deepEqual(layerChanges({ changes: true, years: [{ year: 2050, residents: 'future' }] }, data), [
    { year: 2050, residents: 12000, jobs: null },
  ])
  data.features.push(
    { type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: [[ring]] }, properties: { base: 100, early: 0, future: null, old: 'unknown', jobs: 200, empty: 1 } },
    { type: 'Feature', geometry: { type: 'Point', coordinates: [0, 0] }, properties: { base: 0, future: 100, old: 10, jobs: 0 } },
  )
  assert.deepEqual(layerChanges(forecast, data), [
    { year: 2035, residents: 0, jobs: null }, { year: 2050, residents: 2000, jobs: -100 },
  ])
  assert.deepEqual(layerChanges({ changes: false, years: [{ year: 2050, residents: 'future' }] }, data), [])
})

test('a zone shares its change by who is there', () => {
  const grown = spread({ residents: 100, jobs: 60 }, [{ residents: 30, jobs: 0 }, { residents: 10, jobs: 0 }, { residents: 0, jobs: 0 }])
  assert.deepEqual(grown.map(({ residents }) => residents), [75, 25, 0])
  assert.deepEqual(grown.map(({ jobs }) => jobs), [20, 20, 20], 'evenly where nobody works')
  const shrunk = spread({ residents: -50, jobs: 0 }, [{ residents: 30, jobs: 5 }, { residents: 10, jobs: 5 }])
  assert.deepEqual(shrunk.map(({ residents, heldResidents }) => [residents, heldResidents]), [[-30, 7.5], [-10, 2.5]], 'nobody is left, and ten could not go')
})

// ---- On the Denver reference project ----

const census = async () => (await openFiles({ files: [{ name: 'growth.csv', data: new Blob([TABLE]) }] }))
const project = denver()
/** Two tracts of the project: one grows, one loses more than it has, and one id is of nowhere. */
const [GROWS, SHRINKS] = await tractsInside()
const TABLE = `GEOID,Notes,Pop 2020,Pop 2050,Emp 2020,Emp 2050\n${GROWS!.slice(1)},x,"1,000","3,000",500,1500\n${SHRINKS!.slice(1)},,90000,0,10,10\n8031999999,,1,2,3,4\n`
async function tractsInside(): Promise<string[]> {
  const { tracts } = await import('./fixtures/denver/servers.ts').then(({ tractIds }) => ({ tracts: tractIds() }))
  return tracts.slice(0, 2)
}
const { sets: [set], unread } = await census()
const shapes = set!.shapes
const file: Id = 'forecast'
await files.write([{ store: 'files', key: file, value: await layerFile(shapes).arrayBuffer() }])
const withLayer = structuredClone(project)
const layerId = addLayer(withLayer, shapes, { id: file, name: 'growth', kind: 'data', bytes: 1 }, undefined)
const in2050: FutureYear = { layerId, year: 2050 }

const JOB = { areaProfile, coverage, reach, demand, routeReach, times }
async function answer<K extends keyof typeof JOB & AnalysisKind>(from: Project, kind: K, inputs: Partial<ResultOf<K>['inputs']>, selected: Id[] = []): Promise<NonNullable<ResultOf<K>['output']>> {
  const start = ANALYSES[kind].start(from, selected)!
  const result = { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
  const found = await (JOB[kind] as (question: unknown, use: typeof tools) => Promise<Answer<NonNullable<ResultOf<K>['output']>>>)(questionOf(from, result), tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
const near = (value: number | null | undefined, wanted: number, off = 0.5) => assert.ok(typeof value === 'number' && Math.abs(value - wanted) <= off, `${value}, expected ${wanted}`)
/** The project with one of the tracts as a polygon. */
function around(shape: FileShape): { own: Project; id: Id } {
  const own = structuredClone(withLayer)
  assert.ok(shape.geometry.type === 'polygon')
  return { own, id: addFeature(own, { type: 'polygon', parts: shape.geometry.parts }) }
}

test('a table by tract gets the shapes of the census', async () => {
  assert.deepEqual(unread, [])
  assert.deepEqual([shapes.length, set!.skipped, set!.table], [2, 1, undefined])
  assert.deepEqual(shapes[0]!.fields, { GEOID: GROWS, Notes: 'x', 'Pop 2020': 1000, 'Pop 2050': 3000, 'Emp 2020': 500, 'Emp 2050': 1500 })
  assert.deepEqual((withLayer.layers[layerId]!.source as ShapesSource).forecast, { changes: false, years: [{ year: 2020, residents: 'Pop 2020', jobs: 'Emp 2020' }, { year: 2050, residents: 'Pop 2050', jobs: 'Emp 2050' }] })
  assert.deepEqual(brokenLinks(withLayer), [])
  isDown = true
  const { sets, unread: refused } = await census()
  isDown = false
  assert.deepEqual([sets[0]!.shapes.length, refused], [0, [{ name: 'growth', problem: 'noAreas' }]])
})

test('all of a tract\'s growth is there once, whatever counts it', async () => {
  const { own, id } = around(shapes[0]!)
  for (const level of ['blockGroup', 'tract'] as const) {
    own.study.census = { ...own.study.census, level }
    const [today, later] = [await answer(own, 'areaProfile', { ids: [id] }), await answer(own, 'areaProfile', { ids: [id], future: in2050 })]
    near(later.total.residents!.value, today.total.residents!.value! + 2000)
    near(later.total.jobs!.value, today.total.jobs!.value! + 1000)
    near(later.counts.residents.value, today.counts.residents.value! + 2000)
    near(later.total.residentDensity!.value, later.total.residents!.value! / later.total.sqMi!.value!, 0.1)
    near(later.total.households!.value! / later.total.residents!.value!, today.total.households!.value! / today.total.residents!.value!, 1e-6)
    assert.equal(later.total.residents!.margin, undefined, 'a forecast has no margin of error')
    assert.equal(later.total.noVehicle!.value, today.total.noVehicle!.value)
    // The census areas of the map add up to the same.
    const total = (found: typeof today) => found.areas.filter(({ geoid }) => geoid.startsWith(GROWS!)).reduce((sum, { values }) => sum + values.residentDensity!, 0)
    assert.ok(total(later) > total(today))
  }
  assert.ok(shapes[0]!.geometry.type === 'polygon')
  const asked = { parts: shapes[0]!.geometry.parts, census: own.study.census }
  const [before, after] = [await countIn(asked, tools), await countIn({ ...asked, census: censusFor(own, in2050) }, tools)]
  near(after.residents.value, before.residents.value! + 2000)
  near(after.jobs.value, before.jobs.value! + 1000)
})

test('a zone cannot lose more than it has', async () => {
  const { own, id } = around(shapes[1]!)
  const [today, later] = [await answer(own, 'areaProfile', { ids: [id] }), await answer(own, 'areaProfile', { ids: [id], future: in2050 })]
  near(later.total.residents!.value, 0)
  assert.ok(later.counts.residents.value !== null)
  near(later.counts.residents.held, 90_000 - today.total.residents!.value!, 1)
  near(later.total.jobs!.value, today.total.jobs!.value!, 0)
})

test('every analysis with people in it counts the same growth', async () => {
  const { own, id } = around(shapes[0]!)
  own.study.areaId = id
  const both = async <K extends keyof typeof JOB & AnalysisKind>(kind: K, inputs: Partial<ResultOf<K>['inputs']> = {}, selected: Id[] = []) => [await answer(own, kind, inputs, selected), await answer(own, kind, { ...inputs, future: in2050 } as Partial<ResultOf<K>['inputs']>, selected)] as const
  const [covered, coveredLater] = await both('coverage')
  near(coveredLater.whole!.residents.value, covered.whole!.residents.value! + 2000)
  near(coveredLater.whole!.jobs.value, covered.whole!.jobs.value! + 1000)
  const [mapped, mappedLater] = await both('demand')
  const sum = (found: typeof mapped, of: 'residents' | 'jobs' | 'homes') => found.hexagons.reduce((all, one) => all + one[of], 0)
  // The hexagons at the edge reach into the tract that shrinks.
  assert.ok(sum(mappedLater, 'jobs') - sum(mapped, 'jobs') > 995 && sum(mappedLater, 'jobs') - sum(mapped, 'jobs') < 1005)
  assert.ok(sum(mappedLater, 'homes') !== sum(mapped, 'homes'), 'households change with residents')
  near(mappedLater.counts.residents.value, sum(mappedLater, 'residents'), sum(mappedLater, 'residents') * 0.001)
  // A place that everyone in the tract can walk from.
  const point = addFeature(own, { type: 'point', at: (shapes[0]!.geometry as { parts: [number, number][][][] }).parts[0]![0]![0]!, role: null })
  const [jobs, jobsLater] = await both('times', { measure: 'jobs', areaId: id })
  assert.ok(jobsLater.hexagons.reduce((all, one) => all + one.value!, 0) > jobs.hexagons.reduce((all, one) => all + one.value!, 0))
  assert.ok(point)
})

test('years go with their layer, and names follow', () => {
  const own = structuredClone(withLayer)
  assert.deepEqual(yearsAhead(own), [{ layerId, year: 2050, label: '2050' }])
  own.study.future = { ...in2050 }
  const result = { ...ANALYSES.demand.start(own, [])!, id: 'map', kind: 'demand', name: '', inputsHash: '', output: null } as ResultOf<'demand'>
  own.results.map = result
  own.order.unshift('map')
  result.name = newName(own, result, 'map')
  assert.equal(result.name, 'East Denver study area Market Analysis, 2050')
  renameYear(own, layerId, 1, 2045)
  assert.deepEqual([own.study.future.year, nameWithYear(own, result)], [2045, 'East Denver study area Market Analysis, 2045'])
  // One that was saved when the analysis had another name keeps that.
  assert.equal(nameWithYear(own, { ...result, name: 'East Denver study area Transit Demand, 2050 2' }), 'East Denver study area Transit Demand, 2045')
  result.inputs.future = null
  assert.equal(nameWithYear(own, result), 'East Denver study area Market Analysis', 'one result can be of today')
  result.inputs.future = { layerId, year: 2045 }
  result.name = 'Mine'
  assert.equal(nameWithYear(own, result), null)
  ;(own.layers[layerId]!.source as ShapesSource).forecast!.changes = true
  tidyFutures(own)
  assert.deepEqual(yearsAhead(own).map(({ year }) => year), [2020, 2045])
  removeItems(own, [layerId])
  assert.deepEqual([own.study.future, 'future' in result.inputs, brokenLinks(own)], [null, false, []])
  assert.equal('future' in censusFor(own, null), false)
})
