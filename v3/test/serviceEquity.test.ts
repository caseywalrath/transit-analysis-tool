// Who bears a change, against cases worked by hand in docs/methods/service-equity.md.
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import type { Both } from '../src/data/answering.ts'
import { equity, type EquityQuestion } from '../src/data/equity.ts'
import { distFt, type LngLat } from '../src/engines/paths.ts'
import { accessRatio, eachResident, judged, sumsOf, type PlaceTrips } from '../src/engines/serviceEquity.ts'
import { streetMiles } from '../src/engines/sharedStreets.ts'
import { changeOf, limitText, majorText, policyOf, setPolicy, USUAL_POLICY } from '../src/project/equity.ts'
import { setMembership } from '../src/project/routes.ts'
import type { Equity, EquityResult, Project, RouteRuns } from '../src/project/types.ts'

interface Place extends PlaceTrips { minority: number }
const place = (residents: number, minority: number, before: number, after = before): Place => ({ residents, minority, before, after })
const of = (places: Place[]) => [sumsOf(places), sumsOf(places, ({ minority }) => minority)] as const
const near = (value: number | null, wanted: number, off = 1e-9) => assert.ok(value !== null && Math.abs(value - wanted) <= off, `${value}, expected ${wanted}`)

test('an equal cut everywhere takes more trips from those who had more, and the same share of them', () => {
  const { share, over, each, ratio, isOver } = judged(...of([place(100, 0.8, 100, 80), place(100, 0.2, 50, 40)]))
  near(share.residents, 50); near(share.lost, 60); near(over.lost, 10)
  near(each.group.before, 90); near(each.group.after, 72); near(each.others.before, 60); near(each.others.after, 48)
  near(each.group.change, -20); near(ratio, 1)
  assert.deepEqual([share.gained, over.gained], [null, null])
  assert.deepEqual([isOver.points(5), isOver.points(10), isOver.points(15), isOver.ratio(0.8), isOver.ratio(1)], [true, false, false, false, false])
})

test('a group that gains less, or loses while others gain, is over', () => {
  const less = judged(...of([place(100, 1, 100, 110), place(100, 0, 100, 120)]))
  near(less.ratio, 0.5); near(less.share.gained, 100 / 3); near(less.over.gained, 50 - 100 / 3)
  assert.deepEqual([less.isOver.points(15), less.isOver.points(17), less.isOver.ratio(0.8), less.isOver.ratio(0.5)], [true, false, true, false])
  const more = judged(...of([place(100, 1, 100, 90), place(100, 0, 100, 80)]))
  near(more.ratio, 2)
  assert.equal(more.isOver.ratio(0.8), false)
  const against = judged(...of([place(100, 1, 100, 90), place(100, 0, 100, 120)]))
  assert.deepEqual([against.ratio, against.isOver.ratio(0.8)], [null, true])
  const along = judged(...of([place(100, 1, 100, 120), place(100, 0, 100, 90)]))
  assert.deepEqual([along.ratio, along.isOver.ratio(0.8), along.isOver.points(5)], [null, false, false])
  const only = judged(...of([place(100, 1, 100, 90), place(100, 0, 100)]))
  assert.deepEqual([only.ratio, only.isOver.ratio(0.8)], [0, true])
})

test('without any change nobody is over, and without anybody nothing breaks', () => {
  const same = judged(...of([place(100, 0.3, 20), place(50, 0.9, 7)]))
  assert.deepEqual([same.ratio, same.share.lost, same.isOver.points(0), same.isOver.ratio(1)], [1, null, false, false])
  const none = judged(...of([]))
  assert.deepEqual([none.ratio, none.share.residents, none.isOver.points(0), none.isOver.ratio(1)], [null, 0, false, false])
  // Where nothing ran before, there is no percentage.
  assert.deepEqual([judged(...of([place(10, 0.5, 0, 5)])).ratio, accessRatio(...of([]))], [null, null])
})

test('in one network each resident counts in their own group', () => {
  // The blocks of the current app's test case: those of area A are 10% minority, those of B 70%.
  const blocks = (a: number, b: number) => [place(200, a, 21), place(100, a, 5), place(100, b, 2), place(100, b, 1), place(100, b, 1)]
  for (const [a, b, own, others, ratio] of [[0.1, 0.7, 3.125, 12.0833, 0.26], [0.3, 0.1, 12.0833, 7.6042, 1.59], [0.2, 0.6, 4.9167, 10.8889, 0.45]] as const) {
    const [everyone, group] = of(blocks(a, b))
    const each = eachResident(everyone, group)
    near(each.group, own, 0.001); near(each.others, others, 0.001); near(accessRatio(everyone, group), ratio, 0.005)
  }
})

test('a street counts once, there and back and for every pattern', () => {
  const main: LngLat[] = [[0, 0], [0.05, 0]]
  const mile = 0.05 * 69.1
  near(streetMiles([main]), mile, 0.02)
  near(streetMiles([main, [...main].reverse(), [[0.01, 0.0001], [0.03, 0.0001]]]), mile, 0.06)
  near(streetMiles([[[0, 0], [0.05, 0], [0, 0.0001]]]), mile, 0.06)
  near(streetMiles([main, [[0, 0], [0.025, 0], [0.025, 0.02]]]), mile + 0.02 * 69.1, 0.08)
  assert.equal(streetMiles([[], [[0, 0]]]), 0)
})

test('a policy says which changes are major', () => {
  const runs = (miles: number, hours: number, span: number | null = 16): RouteRuns => ({ miles, hours, trips: hours, span })
  const text = (before: RouteRuns | null, after: RouteRuns | null, major = USUAL_POLICY.major) => majorText(changeOf(before, after, major))
  assert.deepEqual([text(runs(10, 100), runs(10, 100)), text(runs(10, 100), runs(10, 80)), text(runs(10, 100), runs(7, 70)), text(runs(10, 100), runs(10, 130, 8))], ['', '', 'Route miles, Revenue hours', 'Revenue hours'])
  assert.deepEqual([text(null, runs(10, 100)), text(runs(10, 100), null), text(null, runs(1, 1), { ...USUAL_POLICY.major, whole: false })], ['New', 'Discontinued', ''])
  assert.equal(text(runs(10, 100), runs(10, 100, 8), { ...USUAL_POLICY.major, span: 25 }), 'Span')
  const project = denver()
  setPolicy(project, (policy) => { policy.limit = { kind: 'ratio', value: 0.9 } })
  assert.deepEqual([policyOf(project.study).limit, USUAL_POLICY.limit, limitText(policyOf(project.study).limit), limitText(USUAL_POLICY.limit)], [{ kind: 'ratio', value: 0.9 }, { kind: 'points', value: 5 }, 'Ratio of 0.90', '5 points'])
})

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const tools = { pause: async () => {}, progress: () => {} }
const asked = (project: Project) => { const start = ANALYSES.equity.start(project, [])!; return questionOf(project, { ...start, id: 'one', name: '', kind: 'equity', inputsHash: '', output: null } as EquityResult)! }
const answer = async (question: EquityQuestion | Both<EquityQuestion>): Promise<Equity> => { const found = await equity(question, tools); assert.ok('output' in found, JSON.stringify(found)); return found.output }

test('trips are those that stop near a block, each once and not where they end', async () => {
  const project = denver()
  const found = await answer(asked(project))
  assert.equal(found.before, undefined)
  const { drawn, places } = asked(project) as EquityQuestion
  // Every trip of a week that passes a spot, by the plain distance to each stop.
  const at = (spot: LngLat) => drawn.flatMap(({ runs }) => runs).reduce((sum, { trips, places: passed }) => sum + (passed.some((key) => places[key]!.straight.some(({ at: stop, miles }) => distFt(stop, spot) <= miles * 5280)) ? trips : 0), 0)
  assert.ok(drawn.every(({ runs }) => runs.every(({ trips }) => trips > 0)))
  const [stop] = Object.values(places).flatMap(({ straight }) => straight)
  assert.ok(at(stop!.at) > 0)
  // The average of the hexagons is that of everyone.
  const everyone = found.everyone.after / found.everyone.residents
  const average = found.hexagons.reduce((sum, { residents, trips }) => sum + residents * trips, 0) / found.hexagons.reduce((sum, { residents }) => sum + residents, 0)
  near(average, everyone, 0.2)
  near(found.residents.value, found.everyone.residents, found.everyone.residents * 0.001)
  assert.deepEqual(found.everyone.lost + found.everyone.gained, 0)
  assert.equal(shownResult({ ...ANALYSES.equity.start(project, [])!, kind: 'equity', output: found } as unknown as EquityResult).classes.length, 5)
})

test('the map can be of census areas or larger hexagons, and the totals stay', async () => {
  const project = denver()
  const question = asked(project) as EquityQuestion
  const usual = await answer(question)
  const totals = ({ grid: _, hexagons: __, cellAcres: ___, areas: ____, ...rest }: Equity) => rest
  const sum = (found: Equity, of: 'residents' | 'trips') => found.hexagons.reduce((all, one) => all + one.residents * (of === 'trips' ? one.trips : 1), 0)
  for (const geography of [{ kind: 'census', level: 'tract' }, { kind: 'hex', acres: 320 }] as const) {
    const found = await answer({ ...question, geography })
    assert.deepEqual(totals(found), totals(usual))
    near(sum(found, 'residents'), sum(usual, 'residents'), 30)
    near(sum(found, 'trips') / sum(found, 'residents'), sum(usual, 'trips') / sum(usual, 'residents'), 0.3)
    assert.ok(found.hexagons.length < usual.hexagons.length)
    assert.equal(geography.kind === 'census', !!found.areas && Object.values(found.areas).every(({ name }) => name.length === 11))
    const shown = shownResult({ ...ANALYSES.equity.start(project, [])!, kind: 'equity', output: found } as unknown as EquityResult)
    assert.equal(shown.shapes.length, found.hexagons.length)
    assert.ok(shown.shapes.every(({ parts }) => parts.length > 0))
  }
})

test('the map can leave only the hexagons where a group is at or above its average', async () => {
  const project = denver()
  const output = await answer(asked(project) as EquityQuestion)
  const mapOf = (only?: 'minority' | 'lowIncome', found = output) => shownResult({ ...ANALYSES.equity.start(project, [])!, kind: 'equity', output: found, ...(only && { only }) } as unknown as EquityResult)
  const all = mapOf()
  assert.equal(all.shapes.length, output.hexagons.length)
  for (const only of ['minority', 'lowIncome'] as const) {
    const [some, least] = [mapOf(only), output.groups[only].residents / output.everyone.residents]
    assert.ok(some.shapes.length > 0 && some.shapes.length < all.shapes.length)
    // Each is still the row of its table, in the same class and color.
    assert.deepEqual(some.shapes.map(({ row }) => row), output.hexagons.flatMap((one, i) => (one[only] >= Number(least.toFixed(3)) ? [i] : [])))
    for (const { row, at, key } of some.shapes) assert.deepEqual([key, at], [String(output.hexagons[row]!.id), all.shapes[row]!.at])
    assert.deepEqual(some.classes, all.classes)
    assert.match(some.unit, new RegExp(`at least ${(least * 100).toFixed(1).replace('.0', '')}% ${only === 'minority' ? 'minority' : 'low-income'}`))
  }
})

test('the span of a transit route is from the start of its first trip to the end of its last', async () => {
  const project = denver()
  const [route] = Object.values(project.transitRoutes)
  route!.schedule = { weekday: [{ from: 360, to: 420, everyMin: 30 }], saturday: [], sunday: [] }
  for (const { patterns } of route!.directions) for (const pattern of patterns) { delete pattern.schedule; pattern.runMinutes = 45 }
  // Trips leave at 6:00 and 6:30.
  near((asked(project) as EquityQuestion).drawn.find(({ id }) => id === route!.id)!.span!, 1.25, 1e-9)
})

test('swapping the networks turns every gain into the same loss, and the same network twice changes nothing', async () => {
  const project = denver()
  const ids = Object.keys(project.transitRoutes)
  for (const id of ids) setMembership(project, id, 'both')
  setMembership(project, ids[0]!, 'existing')
  setMembership(project, ids[1]!, 'proposed')
  const { existing, proposed } = asked(project) as Both<EquityQuestion>
  const [now, turned, still] = await Promise.all([{ existing, proposed }, { existing: proposed, proposed: existing }, { existing, proposed: existing }].map(answer)) as [Equity, Equity, Equity]
  assert.ok(now.everyone.lost > 0 && now.everyone.gained > 0)
  near(now.everyone.lost, turned.everyone.gained, 1e-3)
  near(now.groups.minority.gained, turned.groups.minority.lost, 1e-3)
  near(now.everyone.after - now.everyone.before, now.everyone.gained - now.everyone.lost, 1e-2)
  assert.deepEqual([still.everyone.lost, still.everyone.gained, still.groups.lowIncome.lost], [0, 0, 0])
  assert.deepEqual([Object.keys(now.routes).length, Object.keys(now.before!.routes).length], [ids.length - 1, ids.length - 1])
  assert.deepEqual(still.routes, still.before!.routes)
})
