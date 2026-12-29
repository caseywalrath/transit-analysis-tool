// Two networks: which transit routes are in each, which is a change of which, and what every analysis says changed.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { checkGolden } from './golden.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import type { Answer, Both } from '../src/data/answering.ts'
import { coverage } from '../src/data/answers.ts'
import { cost } from '../src/data/costs.ts'
import { demand } from '../src/data/demand.ts'
import { frequency } from '../src/data/frequency.ts'
import { times } from '../src/data/times.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { changedAreas, changeOfEvery, changeOfValue } from '../src/engines/changedAreas.ts'
import type { LngLat } from '../src/engines/paths.ts'
import type { Counts } from '../src/engines/people.ts'
import { groupsOf, pairRoutes, percentChange, rulesMet, statusOf, type Named } from '../src/engines/routePairs.ts'
import { demandPairs, timesPairs } from '../src/project/changes.ts'
import { runsTogether } from '../src/project/equity.ts'
import { chosenIn, chosenRoutes, hasTwoNetworks, membershipOf, networkMeant, setFeedNetwork, setMembership } from '../src/project/routes.ts'
import { drawingsOf } from '../src/project/transit.ts'
import type { AnalysisKind, FeedSource, Project, Result, ResultOf } from '../src/project/types.ts'

// ---- Pairs, as the current app makes them ----

type Metrics = Record<string, { a: number | null; b: number | null; diff: number | null; pct: number | null }>
interface Old { id: string; shortName: string; longName: string }
interface Year { routes: Record<string, { annual: Record<string, number>; peakVehicles: number; perDay: { weekday: { spanHrs: number } } }>; total: { annual?: Record<string, number>; peakVehicles?: number; perDay?: { weekday: { spanHrs: number } } } }
interface Side { year: Year; routes: Record<string, Old> }
const METRICS = ['trips', 'runningHrs', 'revenueHrs', 'platformHrs', 'cost']
const round = (value: number | null) => (value === null ? null : Math.round(value * 100) / 100)
const named = (routes: Record<string, Old>) => new Map(Object.entries(routes ?? {}).map(([key, { shortName, longName }]): [string, Named] => [key, { number: shortName, name: longName }]))
const HOW = { chosen: 'pair', same: 'id', number: 'short', name: 'long' }
const matchRoutes = (a: Record<string, Old>, b: Record<string, Old>, pairs: { a: string; b: string | null }[] | null) =>
  pairRoutes(named(a), named(b), (pairs ?? []).map(({ a: existing, b: proposed }) => ({ existing, proposed }))).map(({ existing, proposed, by }) => ({ a: existing, b: proposed, how: by && HOW[by] }))
const figures = (one: Year['routes'][string] | Year['total'] | undefined, nothing: number | null): Record<string, number | null> => ({
  ...Object.fromEntries(METRICS.map((id) => [id, one?.annual?.[id] ?? 0])), peakVehicles: one?.peakVehicles ?? 0, spanHrs: one?.perDay?.weekday.spanHrs ?? nothing,
})
const metrics = (a: Record<string, number | null>, b: Record<string, number | null>, write = round): Metrics => Object.fromEntries(Object.keys(a).map((id) => {
  const [was, is] = [a[id]!, b[id]!]
  return [id, { a: write(was), b: write(is), diff: write(was === null || is === null ? null : is - was), pct: write(percentChange(was, is)) }]
}))
function compare(a: Side, b: Side, { pairs }: { pairs: { a: string; b: string | null }[] }) {
  const words = { new: 'added', discontinued: 'removed', changed: 'changed', same: 'unchanged' }
  const counts: Record<string, number> = { added: 0, removed: 0, changed: 0, unchanged: 0 }
  const rows = matchRoutes(a.routes, b.routes, pairs).map(({ a: aKey, b: bKey, how: match }) => {
    const of = (side: Side, key: string | null) => (key === null ? figures(undefined, 0) : figures(side.year.routes[key], null))
    const [was, is] = [of(a, aKey), of(b, bKey)]
    const status = words[statusOf({ existing: aKey, proposed: bKey }, Object.keys(was).map((id) => [was[id]!, is[id]!] as const))]
    counts[status]! += 1
    const { shortName, longName } = aKey === null ? b.routes[bKey!]! : a.routes[aKey]!
    return { aKey, bKey, name: shortName || longName, match, status, metrics: metrics(was, is) }
  })
  return { rows, total: { metrics: metrics(figures(a.year.total, null), figures(b.year.total, null)) }, counts }
}
interface OldRules { revenueHoursPct: { threshold: number }; spanHoursPct: { threshold: number }; routeElimination: { enabled: boolean } }
const precheck = (rows: ReturnType<typeof compare>['rows'], rules?: OldRules) => rows.filter(({ status }) => status !== 'unchanged').map(({ aKey, bKey, name, status, metrics: own }) => {
  const isNew = status === 'added'
  const [hours, span] = [own.revenueHrs!.pct, own.spanHrs!.pct]
  const met = rulesMet(isNew ? 'new' : status === 'removed' ? 'discontinued' : 'changed', { hours, span, miles: null }, { hours: rules?.revenueHoursPct.threshold ?? null, span: rules?.spanHoursPct.threshold ?? null, miles: null, whole: !!rules?.routeElimination.enabled })
  // A new transit route is a major change here too, as the rules of the Federal Transit Administration have it.
  const triggers = met.flatMap((rule) => (rule === 'hours' ? ['revenueHoursPct'] : rule === 'span' ? ['spanHoursPct'] : rule === 'whole' && !isNew ? ['routeElimination'] : []))
  return { aKey, bKey, name, changeType: isNew ? 'new_route' : status === 'removed' ? 'elimination' : 'adjustment', revenueHoursPct: hours, spanHoursPct: span, triggers, suggested: triggers.length > 0 }
})
const EVALUATED: Record<string, (...args: never[]) => unknown> = { compare, matchRoutes, precheck }
await checkGolden('service-compare', { 'ServiceCompare.evaluate': (name: string, args: never[]) => EVALUATED[name]!(...args) }, { skip: { 'csv-basic': 'Version 3 writes its own tables' } })

test('a pair with what is no longer there is no pair, and a new transit route can be a change of nothing', () => {
  const [olds, news] = [new Map([['a', { number: '1', name: '' }]]), new Map([['b', { number: '1', name: '' }]])]
  assert.deepEqual(pairRoutes(olds, news, [{ existing: 'gone', proposed: 'b' }]).map(({ by }) => by), ['number'])
  assert.deepEqual(pairRoutes(olds, news, [{ existing: null, proposed: 'b' }]), [{ existing: null, proposed: 'b', by: 'chosen' }, { existing: 'a', proposed: null, by: null }])
  assert.deepEqual(rulesMet('new', { miles: null, hours: null, span: null }, { miles: 25, hours: 25, span: null, whole: true }), ['whole'])
  assert.deepEqual(rulesMet('changed', { miles: -25, hours: 24.9, span: 90 }, { miles: 25, hours: 25, span: null, whole: true }), ['miles'])
})

// ---- Networks ----

const project = denver()
const routes = Object.values(project.transitRoutes)
const idOf = (number: string) => routes.find((route) => route.number === number)!.id
const withFeed = (): Project => {
  const copy = structuredClone(project)
  copy.layers.city = { id: 'city', name: 'City', source: { kind: 'feed', fileId: 'f', dates: { weekday: '20260107', saturday: null, sunday: null } } }
  copy.order.push('city')
  return copy
}
const [first, second] = [routes[0]!.id, routes[1]!.id]

test('a transit route is in the networks chosen for it, and a drawn one takes the place of one in a feed', () => {
  const own = withFeed()
  assert.deepEqual([membershipOf(own, first), membershipOf(own, 'city/1')], ['proposed', 'both'])
  own.transitRoutes[first]!.replaces = ['city/1']
  assert.deepEqual([membershipOf(own, 'city/1'), chosenRoutes(own, 'all').feeds[0]!.without, chosenRoutes(own, 'all', 'existing').feeds[0]!.without], ['existing', ['1'], []])
  setMembership(own, first, 'both')
  assert.equal(membershipOf(own, 'city/1'), null)
  assert.deepEqual([chosenRoutes(own, 'all', 'existing').drawn.map(({ id }) => id), chosenRoutes(own, 'all', 'either').feeds[0]!.without], [[first], ['1']])
  setMembership(own, 'city/2', 'existing')
  setFeedNetwork(own, 'city', 'existing')
  assert.deepEqual((own.layers.city!.source as FeedSource).networks, undefined)
  setMembership(own, 'city/3', 'both')
  assert.deepEqual(chosenRoutes(own, 'all').feeds, [{ layerId: 'city', fileId: 'f', dates: { weekday: '20260107', saturday: null, sunday: null }, only: ['3'], without: [] }])
  // Named ones are meant in one network whatever they are in, and in a comparison only where they are.
  assert.deepEqual([chosenRoutes(own, [first, second]).drawn.length, chosenIn(own, [first, second], 'existing').drawn.length], [2, 1])
})

test('transit routes that stand in for each other form a group, unless they are a plain pair', () => {
  const link = (existing: string, proposed: string) => ({ existing, proposed })
  assert.deepEqual(groupsOf([link('a', 'x')]), [])
  assert.deepEqual(groupsOf([link('a', 'x'), link('a', 'y'), link('b', 'z')]), [{ existing: ['a'], proposed: ['x', 'y'] }])
  assert.deepEqual(groupsOf([link('a', 'x'), link('b', 'x')]), [{ existing: ['a', 'b'], proposed: ['x'] }])
  // The last one joins the two before.
  assert.deepEqual(groupsOf([link('a', 'x'), link('b', 'y'), link('b', 'x')]), [{ existing: ['a', 'b'], proposed: ['x', 'y'] }])
})
test('the figures of a group add up, and its span is from the start of the first trip of any to the end of the last', () => {
  const one = (from: number, span: number) => ({ miles: 5, hours: 1000, trips: 300, span, from })
  assert.deepEqual(runsTogether([one(6, 10), one(9, 12)]), { miles: 10, hours: 2000, trips: 600, span: 15 })
  assert.deepEqual([runsTogether([]), runsTogether([one(6, 10), { miles: 5, hours: 1000, trips: 300, span: 12 }])!.span], [null, null])
})

test('there are two networks once they differ, and the only one is meant whatever was chosen', () => {
  assert.deepEqual([hasTwoNetworks(project), networkMeant(project, 'compare')], [false, 'proposed'])
  const own = structuredClone(project)
  for (const { id } of routes) setMembership(own, id, 'both')
  assert.equal(hasTwoNetworks(own), false)
  for (const { id } of routes) setMembership(own, id, 'existing')
  assert.deepEqual([hasTwoNetworks(own), networkMeant(own, undefined)], [false, 'existing'])
  assert.ok(ANALYSES.cost.ask(own, { inputs: { routes: 'all' } } as ResultOf<'cost'>))
  setMembership(own, first, 'proposed')
  assert.deepEqual([hasTwoNetworks(own), networkMeant(own, undefined), networkMeant(own, 'compare')], [true, 'proposed', 'compare'])
  const startOf = (ids: string[]) => ANALYSES.coverage.start(own, ids)!.inputs.network
  assert.deepEqual([startOf([]), startOf([first]), startOf([second]), startOf([first, second])], [undefined, undefined, 'existing', 'compare'])
  assert.equal(ANALYSES.stops.start(own, [first, second])!.inputs.network, undefined)
})

// ---- What changed ----

const box = (west: number, east: number): LngLat[][][] => [[[[west, 0], [east, 0], [east, 1], [west, 1], [west, 0]]]]
test('a place is new, better, the same, worse or gone', () => {
  // Often from 0 to 2 before and from 1 to 3 after; at all from 0 to 4 before and from 1 to 5 after.
  const areas = changedAreas([box(0, 2), box(0, 4)], [box(1, 3), box(1, 5)])
  const one = areaSqMi(box(0, 1))
  assert.deepEqual(areas.map((parts) => Math.round((areaSqMi(parts) / one) * 100) / 100), [1, 1, 2, 0, 1])
  // Turned around, each is its opposite.
  assert.deepEqual(changedAreas([box(1, 3), box(1, 5)], [box(0, 2), box(0, 4)]).map((parts) => Math.round((areaSqMi(parts) / one) * 100) / 100), [1, 0, 2, 1, 1])
  assert.deepEqual(changedAreas([box(0, 2)], [box(0, 2)]).map((parts) => parts.length), [0, 0, 1, 0, 0])
})
test('small changes are no changes', () => {
  assert.deepEqual([changeOfEvery(null, 15), changeOfEvery(30, 15), changeOfEvery(30, 27), changeOfEvery(5, 6), changeOfEvery(15, 30), changeOfEvery(30, null)], [0, 1, 2, 2, 3, 4])
  assert.deepEqual([12, 10, 3, 2.9, 0, -3, -11].map((change) => changeOfValue(change, [3, 10])), [0, 0, 1, 2, 2, 3, 4])
})

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const JOB = { coverage, demand, times, frequency, cost }
type Kind = keyof typeof JOB
const tools = { pause: async () => {}, progress: () => {} }
/** Without its best transit route, which is the existing one, and without another, which is new. */
const two = structuredClone(project)
for (const { id } of routes) setMembership(two, id, 'both')
setMembership(two, idOf('15'), 'existing')
setMembership(two, idOf('24'), 'proposed')
function made<K extends AnalysisKind>(kind: K, inputs: object = {}): ResultOf<K> {
  const start = ANALYSES[kind].start(two, [])!
  return { ...start, id: kind, name: '', kind, inputsHash: '', output: null, inputs: { ...start.inputs, ...inputs } } as unknown as ResultOf<K>
}
const ask = async <K extends Kind>(kind: K, question: unknown): Promise<NonNullable<ResultOf<K>['output']>> => {
  const found = await (JOB[kind] as (question: unknown, use: typeof tools) => Promise<Answer<unknown>>)(question, tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output as NonNullable<ResultOf<K>['output']>
}
async function compared<K extends Kind>(kind: K, inputs: object) {
  const result = made(kind, inputs)
  const question = questionOf(two, result) as Both<unknown>
  assert.ok(question && 'existing' in question, kind)
  const { existing, proposed } = question
  const [now, turned, still, was, is] = await Promise.all([question, { existing: proposed, proposed: existing }, { existing: proposed, proposed }, existing, proposed].map((one) => ask(kind, one)))
  return { result, now: now!, turned: turned!, still: still!, was: was!, is: is! }
}
const plain = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T
const without = <T extends object>(output: T, ...keys: string[]) => plain(Object.fromEntries(Object.entries(output).filter(([key]) => !keys.includes(key))))
const residentsOf = (all: readonly Counts[]) => all.map(({ residents }) => Math.round(residents.value ?? 0))

test('coverage says who gains and loses, and the rest is as if each network were asked about alone', async () => {
  const { result, now, turned, still, was, is } = await compared('coverage', { network: 'compare' })
  assert.deepEqual(without(now, 'before', 'changed', 'parts'), without(is, 'parts', 'outside'))
  assert.deepEqual(without(now.before!, 'parts'), without(was, 'parts', 'outside'))
  const [gained, better, same, worse, lost] = residentsOf(now.changed!)
  assert.ok(gained! > 0 && same! > 0 && worse! > 0 && lost! > 0, String([gained, better, same, worse, lost]))
  // Everyone near one of the two networks is in one of the classes.
  const near = (output: typeof now) => output.near.at(-1)!.residents.value!
  assert.ok(Math.abs(near(is) - near(was) - (gained! - lost!)) < 3, `${near(is) - near(was)} ${gained! - lost!}`)
  assert.ok(Math.abs(near(is) - (gained! + better! + same! + worse!)) < 3, `${near(is)} ${gained! + better! + same! + worse!}`)
  assert.deepEqual(residentsOf(turned.changed!), [lost, worse, same, better, gained])
  assert.deepEqual(residentsOf(still.changed!).map((count) => count > 0), [false, false, true, false, false])
  assert.deepEqual(shownResult({ ...result, output: now } as Result).classes.map(({ label }) => label), ['Newly near', 'More often', 'Same', 'Less often', 'No longer near'])
})

test('a street has how often transit comes in both networks', async () => {
  const { now, turned, still, was, is } = await compared('frequency', { network: 'compare' })
  const milesOf = (streets: typeof now.streets, isIn: (street: (typeof now.streets)[number]) => boolean) => streets.reduce((sum, street) => sum + (isIn(street) ? street.miles : 0), 0)
  const near = (a: number, b: number) => assert.ok(Math.abs(a - b) < Math.max(0.5, b * 0.03), `${a} ${b}`)
  near(milesOf(now.streets, ({ before }) => before !== null), milesOf(was.streets, () => true))
  near(milesOf(now.streets, ({ every }) => every !== null), milesOf(is.streets, () => true))
  assert.ok(now.streets.some(({ before }) => before === null) && now.streets.some(({ every }) => every === null))
  const totals = (streets: typeof now.streets) => [0, 1, 2, 3, 4].map((at) => Math.round(milesOf(streets, ({ before = null, every }) => changeOfEvery(before, every) === at)))
  assert.deepEqual(totals(turned.streets).toReversed(), totals(now.streets))
  assert.ok(still.streets.every(({ before, every }) => before === every))
})

test('a corridor has both networks, each as if it were asked about alone', async () => {
  // Along the first miles of the transit route that only the existing network has.
  const colfax = drawingsOf(two.transitRoutes[idOf('15')]!).map((id) => two.features[id]!).find((feature) => feature.type === 'route')!
  two.features.corridor = { type: 'line', id: 'corridor', name: 'Corridor', path: colfax.path } as (typeof two.features)[string]
  const { now, was, is } = await compared('frequency', { network: 'compare', lines: ['corridor'] })
  const [both, old, own] = [now, was, is].map(({ corridors }) => corridors![0]!)
  assert.equal(both!.ways.length, 2)
  for (const { name, now: after, before } of both!.ways) {
    assert.deepEqual(before, old!.ways.find((way) => way.name === name)!.now)
    assert.deepEqual(after, own!.ways.find((way) => way.name === name)?.now ?? null)
    assert.ok(before!.every! > 0)
  }
  assert.ok(both!.routes.some(({ id }) => id === idOf('15')) && !own!.routes.some(({ id }) => id === idOf('15')))
  assert.ok(now.streets.every(({ names }) => names === undefined || Array.isArray(names)))
  delete two.features.corridor
})

test('service and cost of both are those of each alone', async () => {
  const { now, was, is } = await compared('cost', { network: 'compare' })
  assert.deepEqual([without(now, 'before'), plain(now.before)], [plain(is), plain(was)])
})

test('demand that a network leaves out is on the same hexagons as before', async () => {
  const { result, now, turned, still } = await compared('demand', { without: { routes: 'all', network: 'compare' } })
  assert.deepEqual(now.grid, now.before!.grid)
  const count = (output: typeof now) => [0, 1, 2].map((at) => demandPairs(output).filter((one) => one.at === at).length)
  const [gained, , lost] = count(now)
  assert.ok(gained! > 0 && lost! > 0, String(count(now)))
  assert.deepEqual([count(turned).toReversed(), count(still)[0], count(still)[2]], [count(now), 0, 0])
  assert.equal(shownResult({ ...result, output: now } as Result).shapes.length, demandPairs(now).length)
})

test('travel times and jobs within reach have both, and averages of groups', async () => {
  const [place] = Object.values(two.features).filter(({ type }) => type === 'point')
  const transit = { routes: 'all', network: 'compare', from: 720, to: 780 }
  const { now, still } = await compared('times', { measure: 'jobs', minutes: 45, ids: [], transit })
  assert.deepEqual(now.hexagons.map(({ id }) => id).sort(), now.before!.hexagons.map(({ id }) => id).sort())
  assert.deepEqual(now.averages!.map(({ id }) => id), ['residents', 'minority', 'poverty', 'noVehicle', 'over64'])
  // The average is of everyone on the map.
  const all = now.hexagons.reduce((sum, { residents }) => sum + residents, 0)
  const average = now.hexagons.reduce((sum, { residents, value }) => sum + residents * (value ?? 0), 0) / all
  assert.ok(Math.abs(now.averages![0]!.value - average) < average * 0.01, `${now.averages![0]!.value} ${average}`)
  assert.ok(timesPairs(now, 'jobs').some(({ at }) => at !== 2) && timesPairs(still, 'jobs').every(({ at }) => at === 2))
  const { now: to } = await compared('times', { measure: 'to', minutes: 45, ids: [place!.id], transit })
  assert.ok(timesPairs(to, 'to').every(({ gain, before, after }) => before === null || after === null || gain === before - after))
})

test('what only one of the networks has can be compared with nothing', async () => {
  for (const [id, isNew] of [[idOf('24'), true], [idOf('15'), false]] as const) {
    const transit = { routes: [id], network: 'compare', from: 720, to: 780 }
    const asks: [Kind, object][] = [['coverage', { routes: [id], network: 'compare' }], ['frequency', { routes: [id], network: 'compare' }], ['cost', { routes: [id], network: 'compare' }], ['demand', { without: { routes: [id], network: 'compare' } }], ['times', { measure: 'jobs', minutes: 45, ids: [], transit }]]
    for (const [kind, inputs] of asks) {
      const output = await ask(kind, questionOf(two, made(kind, inputs)))
      const shown = shownResult({ ...made(kind, inputs), output } as Result)
      const at = new Set((shown.shapes ?? shown.lines ?? []).map((shape) => shape.at))
      if (kind !== 'cost' && kind !== 'times' && kind !== 'demand') assert.deepEqual([...at].filter((one) => one !== null && (isNew ? one > 2 : one < 2)), [], `${kind} ${isNew}`)
      if (kind === 'coverage') { const [gained, , same, , lost] = residentsOf((output as { changed: Counts[] }).changed); assert.ok(isNew ? gained! > 0 && !same && !lost : lost! > 0 && !same && !gained, `${gained} ${same} ${lost}`) }
      if (kind === 'cost') { const { trips, before } = { trips: Object.keys((output as { routes: object }).routes).length, before: Object.keys((output as { before: { routes: object } }).before.routes).length }; assert.deepEqual([before, trips], isNew ? [0, 1] : [1, 0]) }
    }
  }
})
