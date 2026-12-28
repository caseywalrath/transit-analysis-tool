// Paratransit as a result: the two areas and who is in them, the estimate that the page makes of it, and what the panel, the
// table, the map and the printed page say.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { adaArea } from '../src/data/adaArea.ts'
import type { Answer } from '../src/data/answering.ts'
import { paratransit } from '../src/data/paratransit.ts'
import { estimateOf } from '../src/paratransit.ts'
import { setAda } from '../src/project/ada.ts'
import { assume } from '../src/project/assumptions.ts'
import { mappedParatransit, setAgency } from '../src/project/paratransit.ts'
import { removeItems } from '../src/project/arrange.ts'
import { setMembership } from '../src/project/routes.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { AdaArea, Paratransit, ParatransitResult, Project } from '../src/project/types.ts'
import { adjustedFor, askedOf } from '../src/ui/print/said.ts'
import { casesNamed, PARATRANSIT_ROWS } from '../src/ui/results/paratransitRows.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { resultProblems } from '../src/ui/warnings.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
let hasSurvey = true
mock.method(globalThis, 'fetch', async (address: string) => {
  if (address.endsWith('08.csv.gz')) return new Response(new Uint8Array(JOBS))
  const found = answerTo(new URL(address))
  // The survey can lack a table for a place.
  return new Response(JSON.stringify(!hasSurvey && address.includes('B18105') ? (found as (string | null)[][]).map((row, i) => (i ? row.map((cell, at) => (String((found as string[][])[0]![at]).startsWith('B18105') ? null : cell)) : row)) : found))
})
const tools = { pause: async () => {}, progress: () => {} }
const made = (project: Project, inputs: Partial<ParatransitResult['inputs']> = {}): ParatransitResult => ({ ...ANALYSES.paratransit.start(project, [])!, id: 'para', name: 'Paratransit', kind: 'paratransit', inputsHash: '', output: null, inputs: { routes: 'all', ...inputs } })
async function answer(project: Project, inputs?: Partial<ParatransitResult['inputs']>): Promise<Paratransit> {
  const found = await paratransit(questionOf(project, made(project, inputs)) as never, tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
/** As the app keeps it. */
function kept(project: Project, output: Paratransit, inputs?: Partial<ParatransitResult['inputs']>): ParatransitResult {
  const result = { ...made(project, inputs), output }
  const estimate = estimateOf(result, project.study)
  return { ...result, ...(estimate && { estimate }) }
}
const close = (found: number | null | undefined, wanted: number, off: number) => assert.ok(found != null && Math.abs(found - wanted) <= off, `${found}, expected ${wanted}`)

const project = denver()
const routes = Object.values(project.transitRoutes)
const idOf = (number: string) => routes.find((route) => route.number === number)!.id
const changed = (change: (draft: Project) => void, of = project) => { const draft = structuredClone(of); change(draft); return draft }
const agency = changed(({ study }) => { study.paratransit = { trips: 120_000, perRevenueHour: 1.9, perHour: 115, vehicles: 34 } })
const today = await answer(project)

test('both areas are those of ADA Service Area', async () => {
  const ada = async (miles: number) => ((await (adaArea as (question: unknown, use: typeof tools) => Promise<Answer<AdaArea>>)(questionOf(project, { ...made(project), kind: 'adaArea', inputs: { routes: 'all', miles } } as never), tools)) as { output: AdaArea }).output
  const wide = await answer(project, { miles: 1.5 })
  for (const [found, wanted] of [[wide.base, await ada(0.75)], [wide.scenario, await ada(1.5)]] as const) {
    assert.deepEqual([found.sqMi, found.residents, found.jobs], [wanted.sqMi, wanted.counts.residents, wanted.counts.jobs])
    assert.deepEqual(found.groups, wanted.groups.map(({ value }) => value))
    assert.ok(found.groups[0]! > 0 && found.groups[0]! < found.residents.value! * 0.2, String(found.groups))
  }
  assert.ok(!('isSame' in wide) && wide.gained > 0 && wide.servedSqMi === wide.scenario.sqMi)
  assert.deepEqual([wide.lostHomes, wide.lostJobs], [0, 0])
  // Block by block, while the counts go by census area.
  close(wide.gained, wide.scenario.groups[0]! / wide.base.groups[0]! - 1, 0.01)
})

test('the network of today at the distance of today is one column', () => {
  assert.deepEqual([today.isSame, today.gained, today.lostHomes, today.lostJobs, today.base], [true, 0, 0, 0, today.scenario])
  const { estimate } = kept(agency, today)
  assert.deepEqual([estimate!.cases, Math.round(estimate!.base.revenueHours), estimate!.base.vehicles], [[], 63_158, 34])
  const [table] = resultTables(agency, kept(agency, today))
  assert.deepEqual(table!.columns.map(({ label }) => label), ['Figure', 'Existing'])
  // Growth alone is the same in every case.
  const later = kept(agency, today, { growth: 2, year: 2035 })
  assert.deepEqual(later.estimate!.cases.map(({ trips, perRevenueHour }) => [Math.round(trips), perRevenueHour]), [[146_279, 1.9]])
  assert.deepEqual(resultTables(agency, later)[0]!.columns.map(({ label }) => label), ['Figure', 'Existing', 'Scenario'])
})

/** The areas of the plan's example, around the answer of a real network. */
const example: Paratransit = { ...today, base: { ...today.base, sqMi: 120 }, scenario: { ...today.base, sqMi: 138 }, servedSqMi: 138, gained: 0.1 }
delete example.isSame
test('the example of the plan is the same in the panel, the table and on paper', () => {
  const result = kept(agency, example)
  const text = (id: string) => { const { of, text: write } = PARATRANSIT_ROWS.find((row) => row.id === id)!; return [result.estimate!.base, ...casesNamed(result.estimate!.cases).map(({ one }) => one)].map((one) => write(of(one)!)) }
  assert.deepEqual(text('trips'), ['120,000', '121,000', '126,000', '132,000'])
  assert.deepEqual(text('hours'), ['63,200', '64,700', '68,200', '72,400'])
  assert.deepEqual(text('cost'), ['$7.26M', '$7.44M', '$7.84M', '$8.33M'])
  assert.deepEqual([text('vehicles'), text('perTrip')], [['34', '35', '37', '40'], ['$60.53', '$61.38', '$62.24', '$63.12']])
  const [table] = resultTables(agency, result)
  const lines = toCSV(table!.columns, table!.rows).trim().split(/\r?\n/)
  assert.deepEqual(lines.slice(0, 8), [
    'Figure,Existing,Low,Typical,High', 'Trips per year,120000,121200,126000,132000', 'Revenue hours per year,63158,64687,68196,72449', 'Cost per year ($),7263158,7439036,7842497,8331583',
    'Trips/rev hr,1.9,1.87,1.85,1.82', 'Peak vehicles,34,35,37,40', 'Cost per trip ($),60.53,61.38,62.24,63.12', 'Square miles,120,138,138,138',
  ])
  const said = Object.fromEntries(askedOf(agency, result))
  assert.deepEqual([said['Trips per year'], said['Year of trips'], said['Trips/rev hr'], said['Rate per hour'], said['Peak vehicles'], said['Distance in use'], said.Distance], ['120,000', '2025', '1.9', '$115', '34', '0.75 mi', '0.75 mi'])
  assert.deepEqual(adjustedFor(agency, result), [])
})

test('without a count of trips there are areas and no estimate, and medians stand in for the rest', () => {
  const result = kept(project, example)
  assert.equal(result.estimate, undefined)
  assert.deepEqual(resultProblems(project, result, null).map(({ text, fixes }) => [text, fixes]), [['Paratransit trips per year needed', ['agency']]])
  const [table] = resultTables(project, result)
  assert.deepEqual([table!.columns.map(({ label }) => label), table!.rows.length], [['Figure', 'Existing', 'Scenario'], 6])
  const some = changed((draft) => setAgency(draft, 'trips', 120_000))
  const { base } = kept(some, example).estimate!
  assert.deepEqual([base.perRevenueHour, Math.round(base.cost), base.vehicles], [1.9, 7_263_158, 33])
  assert.equal(Object.fromEntries(askedOf(some, result))['Trips/rev hr'], '1.9, U.S. median')
  assert.deepEqual(resultProblems(some, result, null), [])
  // One that is locked keeps its estimate, so that nothing is missing from it.
  assert.deepEqual(resultProblems(project, kept(some, example), null), [])
  setAgency(some, 'trips', null)
  assert.equal(some.study.paratransit, undefined)
})

test('a scenario can gain and lose area, and current riders can stay', async () => {
  const two = changed((draft) => {
    for (const { id } of routes) setMembership(draft, id, 'both')
    setMembership(draft, idOf('15'), 'existing')
    setMembership(draft, idOf('24'), 'proposed')
  }, agency)
  const [now, stay] = [await answer(two), await answer(two, { keepsRiders: true })]
  assert.ok(now.gained > 0 && now.lostHomes > 0 && now.lostJobs > 0, JSON.stringify([now.gained, now.lostHomes, now.lostJobs]))
  close(now.scenario.groups[0]!, now.base.groups[0]! * (1 + now.gained - now.lostHomes), 0.02 * now.base.groups[0]!)
  assert.equal(now.servedSqMi, now.scenario.sqMi)
  assert.ok(stay.servedSqMi > Math.max(now.base.sqMi, now.scenario.sqMi) && stay.scenario.sqMi === now.scenario.sqMi)
  const [less, more] = [kept(two, now).estimate!, kept(two, stay, { keepsRiders: true }).estimate!]
  assert.ok(less.cases[0]!.trips < 120_000 && more.cases[0]!.trips > 120_000)
  // The map holds the trips of the typical case.
  for (const [output, estimate, inputs] of [[now, less, {}], [stay, more, { keepsRiders: true as const }]] as const) {
    const mapped = mappedParatransit(kept(two, output, inputs))
    close(mapped.reduce((sum, { trips }) => sum + trips!, 0), estimate.cases[1]!.trips, 30)
    assert.ok(mapped.every(({ trips, perSqMi }) => trips! > 0 && perSqMi > 0))
  }
  // The network of today is the scenario when someone asks for it.
  assert.equal((await answer(two, { network: 'existing' })).isSame, true)
})

test('nothing left is no paratransit, and nothing today is no estimate', async () => {
  const proposal = changed((draft) => { for (const { id } of routes) setMembership(draft, id, 'existing'); setMembership(draft, idOf('24'), 'proposed'); setAda(draft, idOf('24'), 'bus', 'exempt') }, agency)
  const none = await answer(proposal)
  assert.deepEqual([none.scenario.sqMi, none.lostHomes, none.lostJobs, none.hexagons], [0, 1, 1, []])
  assert.deepEqual(kept(proposal, none).estimate!.cases, [{ trips: 0, perRevenueHour: 0, revenueHours: 0, cost: 0, vehicles: 0, perTrip: null }])
  const exempt = changed((draft) => { for (const { id } of routes) setAda(draft, id, 'bus', 'exempt') }, agency)
  const empty = await answer(exempt, { miles: 1 })
  assert.deepEqual([empty.base.sqMi, empty.scenario.sqMi, kept(exempt, empty).estimate], [0, 0, undefined])
  assert.deepEqual(resultProblems(exempt, kept(exempt, empty), null).map(({ text }) => text), ['Nothing requires paratransit today, no estimate'])
})

test('without data on difficulty walking, all residents count, and it says so', async () => {
  const other = changed(({ study }) => { study.census.year = 2023 }, agency)
  hasSurvey = false
  const found = await answer(other, { miles: 1 }).finally(() => { hasSurvey = true })
  assert.deepEqual([found.byResidents, found.base.groups[0], found.scenario.groups[0]], [true, null, null])
  close(found.gained, found.scenario.residents.value! / found.base.residents.value! - 1, 0.02)
  assert.deepEqual(resultProblems(other, kept(other, found), null).map(({ text }) => text), ['No data on difficulty walking, all residents used'])
  // The map goes by blocks, also when census areas count whole in the figures.
  const whole = changed(({ study }) => { study.census.partial = 'whole' }, other)
  hasSurvey = false
  const result = kept(whole, await answer(whole, { miles: 1 }).finally(() => { hasSurvey = true }), { miles: 1 })
  assert.ok(result.output!.base.residents.value! > result.output!.homes * 1.1)
  close(mappedParatransit(result).reduce((sum, { trips }) => sum + trips!, 0), result.estimate!.cases[1]!.trips, 30)
})

test('the map, its shapes and its words go by trips, or by people without them', async () => {
  const own = structuredClone(agency)
  own.results.para = kept(agency, today)
  const [first, ...others] = shapesOut(own, ['para'])
  assert.ok(others.length > 20 && (first!.fields.trips_per_year as number) > 0 && (first!.fields.difficulty_walking as number) > 0)
  assert.equal(shownResult(own.results.para).unit, 'Paratransit trips per year per sq mi')
  assert.equal(shownResult(kept(project, today)).unit, 'Difficulty walking per sq mi')
  const [, map] = resultTables(agency, own.results.para as ParatransitResult)
  assert.deepEqual([map!.rows.length, map!.columns.map(({ label }) => label)], [today.hexagons.filter(({ kept: some }) => some > 0).length, ['Rank', 'Difficulty walking', 'Paratransit trips per year', 'Trips per sq mi', 'Acres']])
  // Who is in the area has the same answer, with a map of its own.
  for (const [who, unit, column] of [['walking', 'Difficulty walking', 'difficulty_walking'], ['over64', '65 and over', 'age_65_and_over'], ['residents', 'Residents', 'residents'], ['jobs', 'Jobs', 'jobs']] as const) {
    const demand: ParatransitResult = { ...kept(agency, today), shows: 'demand', who }
    assert.equal(shownResult(demand).unit, `${unit} per sq mi`)
    const mapped = mappedParatransit(demand)
    const base = { walking: today.base.groups[0]!, over64: today.base.groups[2]!, residents: today.base.residents.value!, jobs: today.base.jobs.value! }[who]
    close(mapped.reduce((sum, { count }) => sum + count, 0), base, base * 0.03)
    own.results.para = demand
    assert.ok((shapesOut(own, ['para'])[0]!.fields[column] as number) > 0)
  }
  // Another number in Settings changes the estimate without another question.
  const strong = changed((draft) => assume(draft, 'responseMiddle', 0.9), agency)
  assert.deepEqual(questionOf(strong, made(strong)), questionOf(agency, made(agency)))
  assert.equal(Math.round(kept(strong, example).estimate!.cases[1]!.trips), 130_800)
  // The area that it is limited to can be deleted.
  const { areaId } = project.study
  own.results.para = made(own, { areaId: areaId! })
  removeItems(own, [areaId!])
  assert.equal((own.results.para as ParatransitResult).inputs.areaId, undefined)
})
