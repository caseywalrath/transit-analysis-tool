// The analyses on the Denver reference project, against what the current app answers for it. fixtures/denver/record.mjs recorded that.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import type { Answer } from '../src/data/answering.ts'
import { areaProfile, coverage, reach } from '../src/data/answers.ts'
import { cost } from '../src/data/costs.ts'
import { stops } from '../src/data/stops.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import type { Counts } from '../src/engines/people.ts'
import type { AnalysisKind, Coverage, CoverageResult, Id, NearRule, Project, Result, ResultOf } from '../src/project/types.ts'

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

const JOB = { areaProfile, coverage, reach, cost, stops }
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
  assert.deepEqual([withoutJobs.near.jobs, typeof withoutJobs.near.residents.value], [{ value: null, problem: 'failed' }, 'number'])
  const profile = await answer(project, 'areaProfile')
  assert.deepEqual([profile.counts.jobs, typeof profile.total.residents!.value, profile.areas[0]!.values.jobDensity], [{ value: null, problem: 'failed' }, 'number', null])
  down.clear()
})

for (const miles of [0.5, 0.25]) {
  test(`coverage of ${miles} miles is what the current app gives`, async () => {
    const wanted = expected.coverage[`${miles} mi, 64 sides`]!
    const found = await answer(project, 'coverage', { near: { bus: straight(miles) } })
    same(found.whole!, expected.area)
    same(found.near, wanted.all)
    same(found.nearFrequent, wanted.frequent)
    for (const [number, counted] of Object.entries(wanted.routes)) same(found.routes[idOf(number)] as Counts, counted)
    assert.deepEqual(routes.filter(({ id }) => found.routes[id]!.every! <= 15).map(({ number }) => number).sort(), [...FREQUENT].sort())
    // It draws 32 sides around a stop there, where this draws 64: a hundredth of a percent of the residents, or a few thousandths near fewer.
    const now = expected.coverage[`${miles} mi, 32 sides`]!
    close(found.near.residents, now.all.residents, 0.01)
    close(found.nearFrequent.residents, now.frequent.residents, 0.01)
    // What is drawn is inside the study area, and nothing twice.
    const area = project.features[project.study.areaId!]
    assert.ok(area?.type === 'polygon' && areaSqMi(found.frequent) + areaSqMi(found.other) < areaSqMi(area.parts))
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
  close({ value: all.routes[id]!.alone }, all.near.residents.value! - others.near.residents.value!)
})

test('a transit route that does not run that day covers nothing, and one without times is not frequent', async () => {
  const changed = structuredClone(project)
  const [saturday, untimed] = [changed.transitRoutes[idOf('15')]!, changed.transitRoutes[idOf('0')]!]
  saturday.schedule = { ...saturday.schedule, weekday: [] }
  untimed.schedule = { weekday: [], saturday: [], sunday: [] }
  if (!saturday.schedule.saturday.length) saturday.schedule.saturday = [{ from: 360, to: 1200, everyMin: 10 }]
  const found = await answer(changed, 'coverage')
  assert.deepEqual([found.routes[saturday.id]!.every, found.routes[saturday.id]!.residents.value], [null, 0])
  assert.equal(found.routes[untimed.id]!.every, null)
  assert.ok(found.routes[untimed.id]!.residents.value! > 1000)
  const question = questionOf(changed, made(changed, 'coverage')) as { routes: { id: Id; frequent: { straight: unknown[] } }[] }
  assert.equal(question.routes.find(({ id }) => id === untimed.id)!.frequent.straight.length, 0)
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
  close(total.households, wanted.households)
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
    frequency: (_, { inputs }) => { inputs.frequentMin = 12 },
    routes: (_, { inputs }) => { inputs.routes = [idOf('15')] },
    day: (_, { inputs }) => { inputs.day = 'sunday' },
    'study day': ({ study }) => { study.day = 'sunday' },
    area: ({ study }) => { study.areaId = null },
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
  for (const kind of ['areaProfile', 'coverage', 'reach'] as const) assert.equal(ANALYSES[kind].start(empty, []), null)
})

test('a map of a profile has five classes that hold about as many areas, and says when one has no figure', async () => {
  const result = made(project, 'areaProfile')
  result.output = await answer(project, 'areaProfile')
  const { unit, classes, shapes } = shownResult({ ...result, shade: 'income' })
  assert.equal(unit, 'Median household income')
  assert.equal(new Set(classes.map(({ color }) => color)).size, 5)
  const sizes = classes.map((_, at) => shapes.filter((shape) => shape.at === at).length)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) < 5, sizes.join())
  assert.ok(shapes.some(({ at }) => at === null))
  assert.match(classes[0]!.label, /^\$[\d,]+ – \$[\d,]+$/)
  // A count is shown by how many there are per square mile.
  assert.equal(shownResult(result).unit, 'Residents per sq mi')
})

test('coverage is drawn in two classes, the frequent one darker', () => {
  const output = { frequent: [[[[0, 0], [1, 0], [1, 1], [0, 0]]]], other: [], whole: null, routes: {} } as unknown as Coverage
  const { classes, shapes } = shownResult({ ...made(project, 'coverage'), output })
  assert.deepEqual(classes.map(({ label }) => label), ['Every 15 min or better', 'Less often'])
  const light = (color: string) => [1, 3, 5].reduce((sum, at) => sum + parseInt(color.slice(at, at + 2), 16), 0)
  assert.ok(light(classes[0]!.color) < light(classes[1]!.color))
  assert.deepEqual(shapes.map(({ key }) => key), ['frequent'])
})
