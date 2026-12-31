// Riders of the Denver project: what the worker finds about each transit route, and what the counts and the pairs make of it.
import './fixtures/fakeDb.ts'
import './fixtures/fakeWorker.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { detour } from './fixtures/denver/detour.ts'
import { timetable, zipped } from './fixtures/timetable.ts'
import { readFeed } from '../src/data/feeds.ts'
import { addFeed } from '../src/project/addShapes.ts'
import { openDatabase } from '../src/storage.ts'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import type { Answer } from '../src/data/answering.ts'
import { cost } from '../src/data/costs.ts'
import { ridership } from '../src/data/ridership.ts'
import { routeReach } from '../src/data/routeReach.ts'
import { countsIn } from '../src/engines/riderCounts.ts'
import { exactly } from '../src/engines/ridership.ts'
import { duplicateItems } from '../src/project/duplicate.ts'
import { setRiders } from '../src/project/riders.ts'
import { routeKey, setMembership } from '../src/project/routes.ts'
import type { CostResult, Project, Ridership, RidershipResult, RouteKey } from '../src/project/types.ts'
import { pairsMeant, setPair } from '../src/feeds.ts'
import { countOf, frequencyRows, ridersFor, ridersInAll } from '../src/ridership.ts'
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

test('a five-mile bus at 12 mph takes 25 minutes and a six-mile detour takes 30 without a separate ridership penalty', async () => {
  const { own, was, is } = detour()
  const { result } = await answered(own)
  const one = of(own, result, is.id)
  assert.deepEqual([one.was!.trips, one.is!.trips, one.is!.cost - one.was!.cost], [40, 60, 3000])
  assert.equal(one.before, 1000)
  assert.ok(Math.abs(one.after!.middle - 1301.5453903668833) < 1e-8)
  const cells = (r: RidershipResult) => {
    const [table] = resultTables(own, r)
    return ['runexisting', 'runproposed', 'runchange', 'costadded'].map((id) => table!.columns.find((c) => c.id === id)?.value(table!.rows[0]!))
  }
  assert.deepEqual(cells(result), [25, 30, 5, 9.95])
  const old = structuredClone(result)
  delete old.output!.routes[was.id]!.runMinutes
  old.locked = true
  assert.deepEqual(cells(old), [undefined, undefined, undefined, 9.95])
  is.schedule.weekday = was.schedule.weekday
  const same = await answered(own)
  assert.deepEqual(of(own, same.result, is.id).after, exactly(1000))
  assert.deepEqual(cells(same.result), [25, 30, 5, null])
  // With 10% more likely riders, the time difference by itself still has no effect.
  for (const minutes of [25, 30]) {
    const more = structuredClone(same.result)
    const routes = more.output!.routes
    routes[was.id]!.nearby = { all: 10000, perAcre: 10 }
    routes[is.id]!.nearby = { all: 11000, perAcre: 11 }
    routes[is.id]!.runMinutes = minutes
    assert.equal(Math.round(of(own, more, is.id).after!.middle), 1064)
  }
  // Shorten both directions so the daily cost falls even as the higher speed attracts riders.
  for (const direction of is.directions) direction.patterns[0]!.runMinutes = 22
  assert.deepEqual(cells((await answered(own)).result), [25, 22, -3, null])
})

test('a loop reports one circuit and a timetable uses elapsed minutes without layover', async () => {
  const { own, was } = detour()
  was.directions.splice(1)
  const drawing = own.features[was.directions[0]!.patterns[0]!.path.featureId]!
  assert.ok(drawing.type === 'route' || drawing.type === 'line')
  drawing.path.push(drawing.path[0]!)
  const zip = zipped(timetable())
  const id = 'run-times'
  await openDatabase('files', ['files']).write([{ store: 'files', key: id, value: zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength) }])
  const feed = (await readFeed({ fileId: id }, tools))!
  const layer = addFeed(own, { id, name: 'feed', kind: 'gtfs', bytes: zip.length }, 'City', feed.busiest)
  own.study.cost.layover.percent = 13
  const { output } = await answered(own)
  const loop = output.routes[was.id]!
  assert.equal(loop.isLoop, true)
  assert.equal(Math.round(loop.runMinutes!), 50)
  assert.deepEqual(['BR', 'CX', 'RL'].map((key) => output.routes[routeKey(layer, key)]!.runMinutes), [20, 20, 10])
})

test('the cost per added rider uses net totals, skips new and discontinued routes and requires both increases', async () => {
  const own = withCounts(networks())
  const { result, output } = await answered(own)
  const costColumn = (r: RidershipResult) => {
    const [table] = resultTables(own, r)
    const cost = table!.columns.find(({ id }) => id === 'costadded')!
    return { rows: table!.rows.map((row) => cost.value(row)), total: table!.total?.costadded }
  }
  assert.ok(costColumn(result).rows.every((value) => value === null))
  const net = ridersInAll(own, ridersFor(own, result))!
  assert.ok(net.after.middle < net.before)
  assert.equal(costColumn(result).total, null)
  const change = (factor: number) => {
    const next = structuredClone(result)
    next.output!.routes[university]!.hours = output.routes[university]!.hours * 100
    next.output!.routes[university]!.cost = output.routes[colfax]!.cost * factor
    return next
  }
  const more = change(2)
  const all = ridersInAll(own, ridersFor(own, more))!
  assert.ok(all.after.middle > all.before)
  assert.equal(costColumn(more).total, Number((output.routes[colfax]!.cost / (all.after.middle - all.before)).toFixed(2)))
  assert.ok(costColumn(more).rows.every((value) => value === null))
  for (const factor of [1, 0.5]) assert.equal(costColumn(change(factor)).total, null)
})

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

test('a monthly-sized Riders value stays intact and warns once for the bus, including when used only as a peer', async () => {
  const count = countsIn({ columns: ['Route', 'Riders'], rows: [['15', '250000']] })![0]!.riders.weekday!
  const own = withCounts(networks(), [[colfax, count], [broadway, 10], [colorado, 10], [evans, 10]])
  const { result, output } = await answered(own)
  const warnings = (r: RidershipResult) => resultProblems(own, r, null).filter(({ text }) => text.startsWith('Very high'))
  assert.equal(of(own, result, colfax).before, 250000)
  const expected = [{ text: 'Very high riders per revenue hour: 15' }]
  assert.deepEqual(warnings(result), expected)
  const alone = { ...result, inputs: { ...result.inputs, routes: [university] } }
  assert.deepEqual(warnings(alone), expected)
  assert.deepEqual(warnings({ ...alone, inputs: { ...alone.inputs, without: [colfax] } }), [])
  const route = output.routes[colfax]!
  const check = (hours: number, trips: number, isRail = false) => warnings({ ...result, output: { ...output, routes: {
    ...output.routes, [colfax]: { ...route, hours, trips, ...(isRail && { isRail: true as const }) },
  } } })
  assert.deepEqual(check(0, 10), [])
  assert.deepEqual(check(2, 0), [])
  assert.deepEqual(check(2, 10, true), [])
  const boundary = structuredClone(own)
  setRiders(boundary, colfax, 'weekday', 1500)
  const at = (hours: number) => resultProblems(boundary, { ...result, output: { ...output, routes: { ...output.routes, [colfax]: { ...route, hours } } } }, null).filter(({ text }) => text.startsWith('Very high'))
  assert.deepEqual(at(10), [])
  assert.deepEqual(at(9.999), expected)
})

test('without a count there is no estimate', async () => {
  const own = networks()
  const { result } = await answered(own)
  assert.equal(ridersInAll(own, ridersFor(own, result)), null)
  assert.deepEqual([of(own, result, broadway).doubts, of(own, result, university).doubts], [['none'], ['few']])
  assert.deepEqual(resultProblems(own, result, null), [{ text: 'Weekday riders needed', fixes: ['countsTable', 'countsFile'] }])
})

test('frequency uses one uncounted bus and the current timetable and elasticity', async () => {
  const own = withCounts(networks())
  const { result } = await answered(own, { routes: [university] })
  const found = ridersFor(own, result)
  const [base] = found
  assert.ok(base?.is && base.after)
  const original = frequencyRows(own, found)
  assert.equal(original[1]!.boardings, base.after.middle)
  assert.equal(original[1]!.perRider, base.is.cost / base.after.middle)
  const route = { ...base, is: { ...base.is, trips: 40, hours: 20, cost: 2000 }, after: exactly(500) }
  const rows = frequencyRows(own, [route])
  assert.deepEqual(rows.map((r) => [r.trips, Math.round(r.boardings), r.hours, r.perRider?.toFixed(2)]), [
    [20, 319, 10, '3.14'], [40, 500, 20, '4.00'], [60, 651, 30, '4.61'], [80, 785, 40, '5.10'],
  ])
  const odd = { ...route, is: { ...route.is, trips: 41 } }
  assert.deepEqual(frequencyRows(own, [odd]).map((r) => r.trips), [20.5, 41, 61.5, 82])
  assert.equal(frequencyRows(own, [{ ...route, after: exactly(0) }])[0]!.perRider, null)
  for (const excluded of [[route, route], [{ ...route, peers: null }], [{ ...route, existing: colfax }],
    [{ ...route, is: { ...route.is, isRail: true as const } }], [{ ...route, is: { ...route.is, trips: 0 } }]]) {
    assert.deepEqual(frequencyRows(own, excluded), [])
  }
  const custom = structuredClone(own)
  custom.study.assumptions = { tripsMiddle: 0.5 }
  assert.equal(frequencyRows(custom, [route])[3]!.boardings, 500 * Math.sqrt(2))
  assert.deepEqual(frequencyRows(structuredClone(own), found), original)
  setRiders(own, university, 'weekday', 0)
  assert.deepEqual(frequencyRows(own, found), [])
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
  own.transitRoutes[broadway]!.replaces = [key]
  assert.equal(countOf(own, broadway), 7000)
  setRiders(own, broadway, 'weekday', 8000)
  assert.equal(countOf(own, broadway), 8000)
})

test('several transit routes that stand in for one are estimated as a group, from all their trips', async () => {
  const own = withCounts(networks())
  // Broadway is split in two: a copy of it runs the same trips again.
  const copy = 'broadway2'
  own.transitRoutes[copy] = { ...structuredClone(own.transitRoutes[broadway]!), id: copy, name: 'Broadway local', number: '0L' }
  delete own.transitRoutes[copy]!.riders
  own.order.push(copy)
  setMembership(own, broadway, 'existing')
  own.transitRoutes.main = { ...structuredClone(own.transitRoutes[copy]!), id: 'main', name: 'Broadway main', number: '0M' }
  own.order.push('main')
  for (const id of [copy, 'main']) { setMembership(own, id, 'proposed'); own.transitRoutes[id]!.replaces = [broadway] }
  const { result } = await answered(own)
  const group = ridersFor(own, result).find((one) => one.group)!
  assert.deepEqual([group.group, group.before], [{ existing: [broadway], proposed: [copy, 'main'] }, 9000])
  assert.equal(group.is!.trips, group.was!.trips * 2)
  assert.equal(Math.round(group.after!.middle), Math.round(9000 * 2 ** 0.65))
  // Its members are listed, and count once in the total.
  assert.deepEqual(ridersFor(own, result).filter((one) => one.isMember).map(({ after }) => after), [null, null])
  assert.equal(ridersInAll(own, ridersFor(own, result))!.before, COUNTS.reduce((sum, [, riders]) => sum + riders, 0))
  const [table] = resultTables(own, result)
  const at = table!.rows.findIndex((_, i) => table!.columns.find(({ id }) => id === 'name')!.value(table!.rows[i]!) === '2 in place of 1')
  const cells = (row: number) => ['number', 'was', 'status'].map((id) => table!.columns.find((column) => column.id === id)!.value(table!.rows[row]!))
  assert.deepEqual(cells(at), ['0L + 0M', '0', 'Changed'])
  // Costs add up, above the rows of the members.
  const costing = { ...ANALYSES.cost.start(own, [])!, id: 'c', name: '', kind: 'cost', inputsHash: '', inputs: { routes: 'all', network: 'compare' } } as unknown as CostResult
  const output = found(await cost(questionOf(own, costing) as Parameters<typeof cost>[0], tools)) as CostResult['output']
  const [costs] = resultTables(own, { ...costing, output })
  const hours = costs!.columns.filter(({ id }) => id === 'hoursexisting' || id === 'hoursproposed')
  const from = costs!.rows.findIndex(({ id }) => id.startsWith('group|'))
  const [whole, ...members] = costs!.rows.slice(from, from + 3).map((row) => hours.map(({ value }) => value(row) as number | null))
  assert.deepEqual(whole, [0, 1].map((side) => members.reduce((sum, one) => sum + (one[side] ?? 0), 0)))
  assert.equal(whole![1], whole![0]! * 2)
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
