// Riders of the Denver project: what the worker finds about each transit route, and what the counts and the pairs make of it.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import type { Answer } from '../src/data/answering.ts'
import { cost } from '../src/data/costs.ts'
import { ridership } from '../src/data/ridership.ts'
import { routeReach } from '../src/data/routeReach.ts'
import { exactly } from '../src/engines/ridership.ts'
import { duplicateItems } from '../src/project/duplicate.ts'
import { setRiders } from '../src/project/riders.ts'
import { routeKey, setMembership } from '../src/project/routes.ts'
import type { Project, Ridership, RidershipResult, RouteKey } from '../src/project/types.ts'
import { pairsMeant, setPair } from '../src/feeds.ts'
import { countOf, ridersFor, ridersInAll } from '../src/ridership.ts'
import { store } from '../src/session.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { resultProblems } from '../src/ui/warnings.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string | URL) => (String(address).endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(String(address)))))))
const tools = { pause: async () => {}, progress: () => {} }
const found = <T,>(answer: Answer<T>): T => { assert.ok('output' in answer, JSON.stringify(answer)); return answer.output }

const project = denver()
const routes = Object.values(project.transitRoutes)
const idOf = (number: string) => routes.find((route) => route.number === number)!.id
const [colfax, broadway, colorado, evans, university] = ['15', '0', '40', '21', '24'].map(idOf) as [RouteKey, RouteKey, RouteKey, RouteKey, RouteKey]
/** Colfax is discontinued, University is new, and the rest are in both. */
function networks(): Project {
  const own = structuredClone(project)
  for (const { id } of routes) setMembership(own, id, 'both')
  setMembership(own, colfax, 'existing')
  setMembership(own, university, 'proposed')
  return own
}
const COUNTS: [RouteKey, number][] = [[colfax, 20_000], [broadway, 9000], [colorado, 3000], [evans, 2500]]
const withCounts = (own: Project, counts = COUNTS) => { for (const [key, riders] of counts) setRiders(own, key, 'weekday', riders); return own }
async function answered(own: Project, inputs: Partial<RidershipResult['inputs']> = {}): Promise<{ result: RidershipResult; output: Ridership }> {
  const start = ANALYSES.ridership.start(own, [])!
  const result: RidershipResult = { ...start, id: 'r', name: 'Ridership', kind: 'ridership', inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } }
  const output = found(await ridership(questionOf(own, result) as Parameters<typeof ridership>[0], tools)) as Ridership
  return { result: { ...result, output }, output }
}
const of = (own: Project, result: RidershipResult, key: RouteKey) => ridersFor(own, result).find(({ existing, proposed }) => key === proposed || key === existing)!

test('what is found about a transit route is what the other analyses say of it', async () => {
  const own = withCounts(networks())
  const { output } = await answered(own)
  assert.deepEqual(Object.keys(output.routes).sort(), routes.map(({ id }) => id).sort())
  const costs = found(await cost(questionOf(project, { ...ANALYSES.cost.start(project, [])!, id: 'c', kind: 'cost', name: '', inputsHash: '', output: null }) as Parameters<typeof cost>[0], tools))!
  const near = found(await routeReach(questionOf(project, { ...ANALYSES.routeReach.start(project, [])!, id: 's', kind: 'routeReach', name: '', inputsHash: '', output: null }) as Parameters<typeof routeReach>[0], tools))!
  for (const { id, number } of routes) {
    const [mine, { trips, hours, cost: dollars }] = [output.routes[id]!, costs.routes[id]!.days.weekday!]
    assert.deepEqual([mine.trips, mine.hours, mine.cost], [trips, hours, dollars], number)
    const { residents, jobs } = near.routes.find(({ key }) => key === id)!
    // Residents adjusted for their vehicles, and two for each job.
    assert.ok(mine.nearby!.all > (residents + 2 * jobs) * 0.8 && mine.nearby!.all < (residents + 2 * jobs) * 1.4, `${number}: ${mine.nearby!.all}, ${residents}, ${jobs}`)
    assert.ok(mine.pace! > 2 && mine.pace! < 12, `${number}: ${mine.pace}`)
  }
  // Only a new one is held against what is there now.
  assert.deepEqual(routes.filter(({ id }) => output.routes[id]!.covered !== undefined).map(({ id }) => id), [university])
  const { covered, onto } = output.routes[university]!
  assert.ok(covered! > 0 && covered! < 1 && Array.isArray(onto), String(covered))
})

test('without a count there is no estimate', async () => {
  const own = networks()
  const { result } = await answered(own)
  assert.equal(ridersInAll(own, ridersFor(own, result)), null)
  assert.deepEqual([of(own, result, broadway).doubts, of(own, result, university).doubts], [['none'], ['few']])
  assert.deepEqual(resultProblems(own, result, null), [{ text: 'Weekday riders needed', fixes: ['countsTable', 'countsFile'] }])
})

test('the same trips have the same riders, a discontinued one none, and a new one those of its peers', async () => {
  const own = withCounts(networks())
  const { result, output } = await answered(own)
  const one = (key: RouteKey) => of(own, result, key)
  for (const [key, riders] of COUNTS.slice(1)) assert.deepEqual([one(key).status, one(key).before, one(key).after], ['same', riders, exactly(riders)])
  assert.deepEqual([one(colfax).status, one(colfax).after], ['discontinued', exactly(0)])
  const { status, before, after, peers } = one(university)
  assert.deepEqual([status, before, peers!.map(({ key }) => key).sort()], ['new', 0, COUNTS.map(([key]) => key).sort()])
  const rates = COUNTS.map(([key, riders]) => riders / output.routes[key]!.hours).sort((a, b) => a - b)
  const { hours } = output.routes[university]!
  assert.ok(Math.abs(after!.middle - ((rates[1]! + rates[2]!) / 2) * hours) < 1e-6 && after!.low < rates[0]! * hours && after!.high > rates[3]! * hours, JSON.stringify(after))
  const all = ridersInAll(own, ridersFor(own, result))!
  assert.equal(all.before, 34_500)
  assert.ok(Math.abs(all.after.middle - 14_500 - after!.middle) < 1e-6)
  // One that is left out is not among them, nor is its place taken by nothing at all.
  const less = { ...result, inputs: { ...result.inputs, without: [colfax] } }
  assert.deepEqual(of(own, less, university).peers!.map(({ key }) => key).sort(), [broadway, colorado, evans].sort())
  assert.deepEqual(of(own, { ...result, inputs: { ...result.inputs, without: [colfax, evans] } }, university).doubts, ['few'])
  // It is still in the table, to be taken back.
  const [transitRoutes, similar] = resultTables(own, less)
  assert.deepEqual([transitRoutes!.rows.length, similar!.rows.length, similar!.rows.map((row) => similar!.columns.find(({ id }) => id === 'used')!.value(row)).sort()], [5, 4, ['no', 'yes', 'yes', 'yes']])
})

test('a change is held to what it is a change of, and a new count changes it at once', async () => {
  const own = withCounts(networks())
  setMembership(own, colorado, 'existing')
  const copy = duplicateItems(own, [colorado], [0, 0]).find((id) => id in own.transitRoutes)!
  setMembership(own, copy, 'proposed')
  delete own.transitRoutes[copy]!.riders
  const { schedule } = own.transitRoutes[copy]!
  schedule.weekday = schedule.weekday.map((band) => ({ ...band, everyMin: band.everyMin / 2 }))
  own.study.pairs = { [copy]: colorado }
  const { result, output } = await answered(own)
  assert.deepEqual(output.routes[copy]!.onto, [colorado])
  const more = output.routes[copy]!.trips / output.routes[colorado]!.trips
  const { status, before, after, peers } = of(own, result, copy)
  assert.deepEqual([status, before, peers], ['changed', 3000, null])
  for (const [end, power] of [['low', 0.3], ['middle', 0.65], ['high', 1]] as const) assert.ok(Math.abs(after![end] - 3000 * more ** power) < 1e-6, `${end}: ${after![end]}`)
  const counted = structuredClone(own)
  setRiders(counted, colorado, 'weekday', 6000)
  assert.ok(Math.abs(of(counted, result, copy).after!.middle - 2 * after!.middle) < 1e-6)
  // As a change of nothing it is new, and as a change of what runs elsewhere too.
  const alone = structuredClone(own)
  alone.study.pairs = { [copy]: null }
  assert.deepEqual([of(alone, result, copy).status, of(alone, result, copy).peers!.length], ['new', 4])
  const elsewhere = structuredClone(own)
  elsewhere.study.pairs = { [copy]: evans }
  assert.equal(of(elsewhere, result, copy).peers!.length, 4)
  // No count is used twice.
  assert.equal(ridersInAll(elsewhere, ridersFor(elsewhere, result))!.before, 34_500)
})

test('results about some transit routes follow what they are said to be a change of', () => {
  const own = networks()
  const made = (id: string, kind: 'ridership' | 'cost' | 'stops', inputs: object) => { own.results[id] = { ...ANALYSES[kind].start(own, [])!, id, name: '', kind, inputsHash: '', output: null, inputs } as unknown as Project['results'][string] }
  made('riders', 'ridership', { routes: [university] })
  made('cost', 'cost', { routes: [evans, university], network: 'compare' })
  made('proposed', 'cost', { routes: [university] })
  made('all', 'cost', { routes: 'all', network: 'compare' })
  const chosen = () => Object.values(own.results).map(({ inputs }) => (inputs as { routes: 'all' | RouteKey[] }).routes)
  const pairs = () => pairsMeant(own, chosen()[0]!).map(({ existing, proposed }) => [existing, proposed])
  setPair(own, university, colfax)
  assert.deepEqual(chosen(), [[university, colfax], [evans, university, colfax], [university], 'all'])
  assert.deepEqual(pairs(), [[colfax, university]])
  // One that is in both networks stays for its own sake.
  setPair(own, university, evans)
  assert.deepEqual(chosen(), [[university, evans], [evans, university], [university], 'all'])
  setPair(own, university, null)
  assert.deepEqual(chosen()[1], [evans, university])
  assert.deepEqual(pairs().filter(([, proposed]) => proposed === university), [[null, university]])
})

test('a copy carries the riders of the one in a feed that it stands in for', async () => {
  const own = withCounts(networks())
  const key = routeKey('feed', '15')
  own.layers.feed = { id: 'feed', name: 'Feed', visible: true, source: { kind: 'feed', fileId: 'none', riders: { routes: { 15: { weekday: 7000 } }, stops: {} } } } as unknown as Project['layers'][string]
  delete own.transitRoutes[broadway]!.riders
  own.transitRoutes[broadway]!.replaces = key
  assert.equal(countOf(own, broadway), 7000)
  setRiders(own, broadway, 'weekday', 8000)
  assert.equal(countOf(own, broadway), 8000)
})

test('one network is estimated too, from its own counts', async () => {
  const own = withCounts(structuredClone(project))
  const { result } = await answered(own)
  assert.deepEqual(COUNTS.map(([key, riders]) => [of(own, result, key).after, riders]), COUNTS.map(([, riders]) => [exactly(riders), riders]))
  assert.equal(of(own, result, university).peers!.length, 4)
  // Trips that stopped after the count leave no way to say.
  own.transitRoutes[evans]!.schedule.weekday = []
  const { result: idle } = await answered(own)
  assert.deepEqual([of(own, idle, evans).after, of(own, idle, evans).doubts], [null, ['idle']])
  store.open(own)
})
