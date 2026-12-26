// What is shown of a result: its legend, table, exported shapes and place in the list.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blend, shadeBy, shownResult } from '../src/analyses/looks.ts'
import { amount, percent } from '../src/format.ts'
import type { Counts } from '../src/engines/people.ts'
import { creditsOf, legendOf, sourceLine } from '../src/legend.ts'
import { extentOf } from '../src/project/items.ts'
import { sections } from '../src/project/list.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { AreaProfileResult, CoverageResult, Parts, Project, ReachResult, ResultLook } from '../src/project/types.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { sampleProject } from './fixtures/sample.ts'

const square = (from: number, size: number): Parts => [[[[from, 0], [from + size, 0], [from + size, size], [from, size], [from, 0]]]]
const people = (residents: number, jobs: number | null): Counts => ({
  residents: { value: residents, years: [2024], areas: 1, margin: 12 },
  jobs: jobs === null ? { value: null, problem: 'failed' } : { value: jobs, years: [2023], areas: 1 },
})
const base = { look: {}, inputsHash: 'x' }
const coverage: CoverageResult = {
  ...base, id: 'cover', name: 'Coverage', kind: 'coverage', inputs: { routes: 'all', time: 'Midday' },
  output: {
    parts: [[], square(0, 0.1), [], [], square(1, 0.1)], whole: people(1000, 500), near: [people(0, 0), people(300.4, 200), people(300.4, 200), people(300.4, 200), people(400.6, 250)],
    groups: [{ id: 'poverty', near: [0, 40.2, 40.2, 40.2, 60], whole: 120 }], streetsFrom: null, far: [],
    routes: { r15: { every: 15, ...people(300.4, 200), alone: 250.2 }, r0: { every: null, ...people(150, 60), alone: 100 } },
  },
}
const reached = (residents: number, sqMi: number) => ({ ...people(residents, 10), sqMi })
const reach: ReachResult = {
  ...base, id: 'reach', name: 'Reach', kind: 'reach', inputs: { ids: ['site', 'note-point'], minutes: [5, 10] },
  output: {
    times: [{ minutes: 5, parts: square(0, 0.1), ...reached(50, 0.2) }, { minutes: 10, parts: [[[...square(0, 0.3)[0]![0]!], [...square(0.1, 0.1)[0]![0]!]]], ...reached(90, 0.61234) }],
    each: { site: [reached(30, 0.1), reached(60, 0.4)], 'note-point': [reached(25, 0.1), reached(45, 0.3)] },
    streetsFrom: 'overture', far: [],
  },
}
const area = (geoid: string, from: number, residents: number, density: number | null) => ({ geoid, parts: square(from, 0.1), values: { residents, residentDensity: density, poverty: density && 0.123456 } })
const profile: AreaProfileResult = {
  ...base, id: 'prof', name: 'Area profile', kind: 'areaProfile', shade: 'residents', inputs: { ids: ['downtown'] },
  output: {
    total: { residents: { value: 1234.4, margin: 55 }, poverty: { value: 0.1234, margin: 0.02 }, sqMi: { value: 1.234 }, income: { value: null } },
    each: { downtown: { residents: { value: 1234.4, margin: 55 }, poverty: { value: 0.1234, margin: 0.02 }, sqMi: { value: 1.234 } } },
    counts: people(1234.4, null), areas: [area('1', 0, 10, 100), area('2', 1, 20, 200), area('3', 2, 30, null)], streetsFrom: null, far: [],
  },
}
function withResults(...results: Project['results'][string][]): Project {
  const project = sampleProject()
  project.results = Object.fromEntries(results.map((result) => [result.id, structuredClone(result)]))
  project.order.unshift(...results.map(({ id }) => id))
  return project
}

test('results lead the list', () => {
  const [first] = sections(withResults(coverage, reach)).filter(({ rows }) => rows.length)
  assert.deepEqual([first!.id, first!.rows.map(({ id }) => id)], ['results', ['cover', 'reach']])
})

test('the legend shows what the map shows, in the order of the list', () => {
  const project = withResults(coverage, reach)
  assert.deepEqual(legendOf(project, '#ffffff').map(({ title, unit, rows }) => [title, unit, rows.map(({ label }) => label)]), [
    ['Coverage', '', ['Every 10 min or better', 'Every 15 min', 'Every 30 min', 'Every 60 min', 'Less often']],
    ['Reach', 'Walking', ['5 min', '10 min']],
  ])
  project.results.cover!.hidden = true
  assert.deepEqual(legendOf(project, '#ffffff').map(({ title }) => title), ['Reach'])
  project.results.reach!.output = null
  assert.deepEqual(legendOf(project, '#ffffff'), [])
})

test('legend colors look as they do on the base map', () => {
  assert.equal(blend('#000000', 0.5, '#ffffff'), '#808080')
  assert.equal(blend('#102030', 1, '#ffffff'), '#102030')
  assert.notEqual(legendOf(withResults(reach), '#ffffff')[0]!.rows[0]!.color, legendOf(withResults(reach), '#000000')[0]!.rows[0]!.color)
})

test('credits name the years and streets of what shows only', () => {
  const project = withResults(coverage, reach)
  assert.deepEqual(creditsOf(project), { streetsFrom: 'overture', residents: [2024], jobs: [2023], hasPlaces: false })
  assert.match(sourceLine(project), /2020–2024 · .*2023$/)
  project.results.reach!.hidden = true
  assert.equal(creditsOf(project).streetsFrom, null)
  const { layers, ...plain } = sampleProject()
  assert.deepEqual(creditsOf({ ...plain, layers }), { streetsFrom: null, residents: [], jobs: [], hasPlaces: false })
  const parks = { id: 'parks', name: 'Parks', source: { kind: 'shapes' as const, fileId: 'f', has: ['point' as const], from: { places: 'parks' as const, box: [0, 0, 1, 1] as [number, number, number, number] } } }
  assert.deepEqual([false, true].map((hidden) => creditsOf({ ...plain, layers: { parks: { ...parks, hidden } } }).hasPlaces), [true, false])
})

test('a count colors the map by density, a share by itself, and areas without a figure apart', () => {
  const { unit, classes, shapes } = shownResult(profile)
  assert.equal(unit, 'Residents per sq mi')
  assert.deepEqual(shapes.map(({ at }) => at), [0, classes.length - 1, null])
  assert.equal(shownResult({ ...profile, shade: 'poverty' }).unit, 'In poverty')
})

test('classes end where someone says, until the map is of something else', () => {
  const areas = [100, 200, 300, 400, 900, 1000].map((residentDensity, i) => ({ geoid: String(i), parts: profile.output!.areas[0]!.parts, values: { residentDensity, poverty: i } }))
  const result = (look: ResultLook): AreaProfileResult => ({ ...profile, output: { ...profile.output!, areas }, look }) as unknown as AreaProfileResult
  const typed = shownResult(result({ method: 'manual', breaks: [250, 5000] }))
  assert.deepEqual(typed.classes.map(({ label }) => label), ['Up to 250', '250–5,000', 'Over 5,000'])
  assert.deepEqual(typed.shapes.map(({ at }) => at), [0, 0, 1, 1, 1, 1])
  assert.equal(shownResult(result({ method: 'equal', count: 3 })).classes.length, 3)
  const other = result({ method: 'manual', breaks: [250], opacity: 0.5 })
  shadeBy(other, 'poverty')
  assert.deepEqual([other.shade, other.look], ['poverty', { opacity: 0.5 }])
  // Those that mean something by themselves stay as they are.
  assert.equal(shownResult(coverage).breaks, null)
})

test('chosen colors take the place of a palette\'s, one by one', () => {
  const [own, ...others] = shownResult(coverage).classes
  const { classes } = shownResult({ ...coverage, look: { colors: ['#123456'] } })
  assert.deepEqual(classes.map(({ color }) => color), ['#123456', ...others.map(({ color }) => color)])
  assert.notEqual(own!.color, '#123456')
  assert.deepEqual(shownResult({ ...coverage, look: { ramp: 'gone' } }).classes.map(({ color }) => color), [own!, ...others].map(({ color }) => color))
})

test('a coverage table has a row for each transit route, and all of them once', () => {
  const project = withResults(coverage)
  const table = resultTables(project, project.results.cover!)[0]!
  const lines = toCSV(table.columns, table.rows, table.total).trim().split(/\r?\n/)
  assert.deepEqual(lines, ['Number,Name,Every (min),Residents,Jobs,Residents near no other', '15,Colfax,15,300,200,250', '0,Broadway,,150,60,100', 'All,,,401,250,'])
  const groups = resultTables(project, project.results.cover!)[1]!
  assert.deepEqual(toCSV(groups.columns, groups.rows).trim().split(/\r?\n/), [
    'Group,Every 10 min or better,Every 15 min or better,Every 30 min or better,Every 60 min or better,Near,All,Near (%)',
    'Residents,0,300,300,300,401,1000,40.1', 'Jobs,0,200,200,200,250,500,50', 'In poverty,0,40,40,40,60,120,50',
  ])
})

test('a reach table has columns for each time, and a total for several places only', () => {
  const project = withResults(reach)
  const table = resultTables(project, project.results.reach!)[0]!
  assert.deepEqual(table.columns.map(({ label }) => label), ['Name', 'Residents, 5 min', 'Jobs, 5 min', 'Sq mi, 5 min', 'Residents, 10 min', 'Jobs, 10 min', 'Sq mi, 10 min'])
  assert.equal(toCSV(table.columns, table.rows, table.total).trim().split(/\r?\n/).at(-1), 'All,50,10,0.2,90,10,0.61')
  const one = withResults({ ...reach, inputs: { ...reach.inputs, ids: ['site'] } })
  assert.equal(resultTables(one, one.results.reach!)[0]!.total, undefined)
})

test('a profile table leaves out what is unknown, and its file has the margins of error', () => {
  const project = withResults(profile)
  const table = resultTables(project, project.results.prof!)[0]!
  assert.deepEqual(table.columns.map(({ label }) => label), ['Name', 'Residents', 'Area (sq mi)', 'In poverty (%)'])
  assert.deepEqual(table.more.map(({ label }) => label), ['Residents ±', 'In poverty ±'])
  assert.deepEqual(resultTables(project, { ...profile, output: null }), [])
})

test('exported shapes carry the figures, and each time reaches all the way in', () => {
  const near = shapesOut(withResults(coverage), ['cover'])
  assert.deepEqual(near.map(({ fields }) => fields), [{ type: 'Result', near: 'Every 15 min or better', residents: 300, jobs: 200 }, { type: 'Result', near: 'Any', residents: 401, jobs: 250 }])
  const [five, ten] = shapesOut(withResults(reach), ['reach'])
  assert.deepEqual([five!.fields!.minutes, ten!.fields!.sq_miles], [5, 0.6123])
  assert.equal(ten!.geometry.type === 'polygon' && ten!.geometry.parts[0]!.length, 1, 'no hole where it is reached sooner')
  assert.deepEqual(shapesOut(withResults(profile), ['prof'])[0]!.fields, { type: 'Result', geoid: '1', residents: 10, resident_density: 100, poverty: 0.12 })
})

test('zooming to a result shows all of it', () => {
  assert.deepEqual(extentOf(withResults(coverage), ['cover']), [[0, 0], [1.1, 0.1]])
})

test('amounts are written with their unit', () => {
  assert.deepEqual([amount('count', 1234.6), amount('dollars', 94100), amount('percent', 12.34), percent(20.6)], ['1,235', '$94,100', '12.3%', '20.6%'])
})
