// The figures of results: what their panels and Search both read.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { ANALYSES } from '../src/analyses/index.ts'
import { FIGURES } from '../src/engines/profile.ts'
import { setMembership } from '../src/project/routes.ts'
import type { AnalysisKind, Project, ResultOf } from '../src/project/types.ts'
import { figuresOf, idleHours } from '../src/ui/results/figures.ts'
import { figureEntries, findFigures } from '../src/ui/search/entries.ts'
import { FIGURE_WORDS } from '../src/ui/search/words.ts'
import { analyze } from './fixtures/analyze.ts'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => (String(address).endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(String(address)))))))

const project = denver()
/** The same transit routes in both networks but two. */
function networks(): Project {
  const own = denver()
  const [first, last, ...rest] = Object.keys(own.transitRoutes)
  for (const id of rest) setMembership(own, id, 'both')
  setMembership(own, first!, 'existing')
  setMembership(own, last!, 'proposed')
  return own
}
async function add<K extends AnalysisKind>(own: Project, kind: K, id: string = kind, inputs: Partial<ResultOf<K>['inputs']> = {}): Promise<ResultOf<K>> {
  const start = ANALYSES[kind].start(own, [])!
  const output = await analyze(own, kind, inputs)
  const result = { ...start, id, name: `${ANALYSES[kind].name} ${id}`, kind, inputsHash: '', output, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
  own.results[id] = result
  own.order.push(id)
  return result
}
const textOf = (own: Project, result: ResultOf<AnalysisKind>, id: string) => figuresOf(own, result).find((one) => one.id === id)?.sides.map(({ name, text }) => [name, text].filter(Boolean).join(' ')).join(', ')

test('operating cost has a figure for the year, the fleet and the hours', async () => {
  const own = denver()
  const result = await add(own, 'cost')
  assert.equal(textOf(own, result, 'vehicles'), String(result.output!.vehicles))
  assert.deepEqual(figuresOf(own, result).map(({ label, part }) => [label, part].filter(Boolean).join(', ')), ['Cost per year', 'Vehicles', 'Fleet with spares', 'Revenue hours, Per year', 'Trips, Per year'])
})

test('a comparison has both networks', async () => {
  const own = networks()
  const result = await add(own, 'cost', 'cost', { network: 'compare' })
  assert.equal(textOf(own, result, 'vehicles'), `Existing ${result.output!.before!.vehicles}, Proposed ${result.output!.vehicles}`)
  const service = await add(own, 'frequency', 'frequency', { network: 'compare' })
  assert.match(textOf(own, service, 'hours')!, /^Existing [\d.]+, Proposed [\d.]+$/)
})

test('the total of Service Levels is that of its classes and of its table', async () => {
  for (const metric of [undefined, 'last'] as const) {
    const own = denver()
    const result = await add(own, 'frequency', 'frequency', metric && { metric })
    const { streets, idle, routes } = result.output!
    // A street without a class has no row in the panel, so it must carry nothing.
    assert.equal(streets.filter(({ every, level, trips }) => (level ?? every) == null && trips?.hours).length, 0)
    const hours = figuresOf(own, result).find(({ id }) => id === 'hours')!.sides[0]!.value!
    assert.ok(Math.abs(hours - streets.reduce((sum, { trips }) => sum + trips!.hours, idle!.hours)) < 1e-9)
    assert.ok(Math.abs(hours - routes!.reduce((sum, one) => sum + (one.hours ?? 0), 0)) < 0.5)
  }
})

test('the hours of a comparison add up, also where one network runs only at other times', async () => {
  const own = networks()
  const [, late] = Object.values(own.transitRoutes)
  late!.schedule = { ...late!.schedule, weekday: [{ from: 1140, to: 1200, everyMin: 30 }] }
  const result = await add(own, 'frequency', 'frequency', { network: 'compare', time: 'AM peak' })
  const output = result.output!
  assert.ok(output.streets.some(({ every, trips }) => every === null && trips?.hours), 'a street that has a class in one network only')
  const [before, after] = figuresOf(own, result)[0]!.sides.map(({ value }) => value!)
  const classed = (isOld: boolean) => output.streets.reduce((sum, { every, before: was, trips, oldTrips }) => sum + ((isOld ? was : every) == null ? 0 : (isOld ? oldTrips : trips)?.hours ?? 0), 0)
  assert.ok(Math.abs(before! - classed(true) - idleHours(output, true)) < 1e-9)
  assert.ok(Math.abs(after! - classed(false) - idleHours(output, false)) < 1e-9)
  assert.ok(idleHours(output, false) > output.idle!.hours)
})

test('every figure of a profile is there, and shares have their numbers', async () => {
  const own = denver()
  const result = await add(own, 'areaProfile')
  assert.deepEqual(figuresOf(own, result).map(({ id }) => id), FIGURES.filter(({ id }) => result.output!.total[id]?.value != null).map(({ id }) => id))
  assert.match(textOf(own, result, 'noVehicle')!, /^[\d,]+ · \d+\.\d%$/)
})

test('a result without an answer has no figures, and neither has one about single places', async () => {
  const own = denver()
  const cost = await add(own, 'cost')
  assert.deepEqual(figuresOf(own, { ...cost, output: null }), [])
  assert.deepEqual(figuresOf(own, await add(own, 'routeReach')), [])
})

test('Search finds figures by name, by other words and by their result', async () => {
  const own = denver()
  await add(own, 'cost')
  await add(own, 'coverage')
  own.results.cost!.name = 'Downtown costs'
  const entries = figureEntries(own)
  const namesOf = (text: string) => findFigures(entries, text).map(({ name, from }) => `${name}, ${from.id}`)
  assert.deepEqual(namesOf('fleet'), ['Fleet with spares, cost', 'Vehicles, cost'])
  assert.deepEqual(namesOf('downtown vehicles'), ['Vehicles, cost'])
  assert.deepEqual(namesOf('downtown'), [])
  assert.deepEqual(namesOf('population'), ['Residents served, coverage'])
  delete own.results.cost
  assert.deepEqual(findFigures(figureEntries(own), 'fleet'), [])
  assert.equal(new Set(entries.map(({ id }) => id)).size, entries.length)
})

test('every word of a figure is of one that some result can have', async () => {
  const { readFileSync } = await import('node:fs')
  const source = ['figures', 'paratransitRows', 'microtransitRows', 'comminglingRows', 'resultTable'].map((name) => readFileSync(new URL(`../src/ui/results/${name}.ts`, import.meta.url), 'utf8')).join('')
  const known = new Set([...FIGURES.map(({ id }) => id), 'lowIncome', 'minority'])
  for (const id of Object.keys(FIGURE_WORDS)) assert.ok(known.has(id) || source.includes(`'${id}'`), id)
})
