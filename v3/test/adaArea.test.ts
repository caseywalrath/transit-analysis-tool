// The ADA service area of a network: the same area as its corridors, who is inside, what each transit route adds, and what changed.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, peaksOf, questionOf } from '../src/analyses/index.ts'
import { shownResult } from '../src/analyses/looks.ts'
import { adaArea, adaCorridors, type AdaCorridor } from '../src/data/adaArea.ts'
import type { Answer } from '../src/data/answering.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { joinAreas, sharedBy } from '../src/engines/clip.ts'
import { corridorOf, fillGaps } from '../src/engines/serviceArea.ts'
import { unpack } from '../src/engines/packed.ts'
import { adaSides, aroundGap, setAda } from '../src/project/ada.ts'
import { asAnswered, saidOf } from '../src/project/asAnswered.ts'
import { removeItems } from '../src/project/arrange.ts'
import { setMembership } from '../src/project/routes.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import { tripPath } from '../src/project/transit.ts'
import { adaPiece, type AdaPiece, type AdaQuestion } from '../src/data/adaArea.ts'
import { paratransit } from '../src/data/paratransit.ts'
import { estimateOf, shiftEstimated } from '../src/paratransit.ts'
import type { AdaArea, AdaAreaResult, Id, Paratransit, ParatransitResult, Project } from '../src/project/types.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { askedOf, settingsText } from '../src/ui/print/said.ts'
import { resultProblems } from '../src/ui/warnings.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const tools = { pause: async () => {}, progress: () => {} }
const made = (project: Project, inputs: Partial<AdaAreaResult['inputs']> = {}): AdaAreaResult => ({ ...ANALYSES.adaArea.start(project, [])!, id: 'ada', name: 'ADA', kind: 'adaArea', inputsHash: '', output: null, inputs: { routes: 'all', ...inputs } })
async function answer(project: Project, inputs?: Partial<AdaAreaResult['inputs']>): Promise<AdaArea> {
  const found = await (adaArea as (question: unknown, use: typeof tools) => Promise<Answer<AdaArea>>)(questionOf(project, made(project, inputs)), tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
const close = (found: number | null | undefined, wanted: number, off: number) => assert.ok(found != null && Math.abs(found - wanted) <= off, `${found}, expected ${wanted}`)

const project = denver()
const routes = Object.values(project.transitRoutes)
const idOf = (number: string) => routes.find((route) => route.number === number)!.id
const changed = (change: (draft: Project) => void) => { const draft = structuredClone(project); change(draft); return draft }
const exempt = (...numbers: string[]) => changed((draft) => { for (const number of numbers) setAda(draft, idOf(number), 'bus', 'exempt') })
const pathsOf = (id: Id, miles: number) => project.transitRoutes[id]!.directions.flatMap(({ patterns }) => patterns.flatMap((pattern) => corridorOf('bus', tripPath(project, pattern), [], miles)))
const people = ({ counts: { residents } }: AdaArea) => residents.value!
const all = await answer(project)

test('the area is that of its corridors, and holds more people the wider they are', async () => {
  const wanted = fillGaps(joinAreas(routes.flatMap(({ id }) => pathsOf(id, 0.75))), 1)
  close(all.sqMi, areaSqMi(wanted.parts), 5e-3)
  close(all.gapsSqMi, areaSqMi(wanted.gaps), 5e-3)
  // What is drawn is to the nearest yard.
  close(all.sqMi, areaSqMi(all.parts), 5e-3)
  const [wide, open] = [await answer(project, { miles: 1.5 }), await answer(project, { gapSqMi: 0 })]
  close(areaSqMi(sharedBy(wide.parts, all.parts)), all.sqMi, 5e-3)
  assert.ok(wide.sqMi > all.sqMi && people(wide) > people(all) && wide.counts.jobs.value! >= all.counts.jobs.value!)
  close(open.sqMi, all.sqMi - all.gapsSqMi, 1e-3)
  assert.equal(open.gapsSqMi, 0)
  for (const { value } of all.groups) assert.ok(value! > 0 && value! < people(all), String(value))
})

test('an exempt transit route takes away what only it has', async () => {
  let some = 0
  for (const { id, number } of routes) {
    const { alone } = all.routes[id]!
    const left = await answer(exempt(number))
    close(alone!.sqMi, all.sqMi - left.sqMi, 1e-3)
    close(alone!.residents, people(all) - people(left), Math.max(2, people(all) * 1e-4))
    assert.deepEqual([left.routes[id]!.ada, left.routes[id]!.alone], ['exempt', null])
    if (alone!.residents) some++
  }
  assert.ok(some > 0)
  const none = await answer(exempt(...routes.map(({ number }) => number)))
  assert.deepEqual([none.sqMi, none.gapsSqMi, people(none), none.counts.jobs.value, none.parts, none.groups.map(({ value }) => value)], [0, 0, 0, 0, [], [0, 0, 0]])
  assert.equal(Object.keys(none.routes).length, routes.length)
})

test('it is of the weekday peaks, unless all hours count', async () => {
  const late = changed((draft) => { draft.transitRoutes[idOf('24')]!.schedule = { weekday: [{ from: 1320, to: 1440, everyMin: 30 }], saturday: [], sunday: [] } })
  const [peak, any, without] = [await answer(late), await answer(late, { basis: 'all' }), await answer(exempt('24'))]
  assert.deepEqual([peak.outside, any.outside], [[idOf('24')], []])
  close(peak.sqMi, without.sqMi, 1e-6)
  close(any.sqMi, all.sqMi, 1e-6)
  assert.deepEqual(peak.routes[idOf('24')]!.alone, null)
  // One part of the day can hold both peaks, and then nothing runs only at the peaks.
  const long = structuredClone(project)
  long.study.dayParts = [{ name: 'Day', from: 0 }, { name: 'Night', from: 1200 }]
  assert.deepEqual([peaksOf(project.study), peaksOf(long.study).length], [[{ from: 360, to: 540 }, { from: 900, to: 1080 }], 1])
  const rush = (draft: Project) => { draft.transitRoutes[idOf('24')]!.schedule = { weekday: [{ from: 375, to: 480, everyMin: 30 }, { from: 930, to: 1050, everyMin: 30 }], saturday: [], sunday: [] }; return draft }
  assert.equal((await answer(rush(structuredClone(project)))).routes[idOf('24')]!.peakOnly, true)
  assert.equal((await answer(rush(long))).routes[idOf('24')]!.peakOnly, false)
})

test('a transit route without a schedule counts, and one without a path or stations has nothing', async () => {
  const draft = changed(({ transitRoutes }) => {
    transitRoutes[idOf('15')]!.schedule = { weekday: [], saturday: [], sunday: [] }
    Object.assign(transitRoutes[idOf('24')]!, { mode: 'lightRail' })
    for (const { patterns } of transitRoutes[idOf('24')]!.directions) for (const pattern of patterns) pattern.stopIds = []
  })
  const output = await answer(draft)
  assert.deepEqual([output.routes[idOf('15')]!.runs, output.bare], [null, [idOf('24')]])
  assert.ok(output.routes[idOf('15')]!.sqMi > 0)
  assert.deepEqual(resultProblems(draft, { ...made(draft), output }, null).map(({ text }) => text), ['Without a path or stations, left out: 24', 'Without a schedule, counted at all times: 15'])
})

test('it stays within an area, until that is deleted', async () => {
  const { areaId } = project.study
  const within = await answer(project, { areaId: areaId! })
  const area = project.features[areaId!]!
  assert.ok(area.type === 'polygon')
  close(within.sqMi, areaSqMi(sharedBy(all.parts, area.parts)), 1e-2)
  assert.ok(people(within) < people(all))
  const draft = structuredClone(project)
  draft.results.ada = made(project, { areaId: areaId! })
  removeItems(draft, [areaId!])
  assert.equal((draft.results.ada as AdaAreaResult).inputs.areaId, undefined)
})

/** Without its best transit route, which only the existing one has, and with another, which is new. */
const two = changed((draft) => {
  for (const { id } of routes) setMembership(draft, id, 'both')
  setMembership(draft, idOf('15'), 'existing')
  setMembership(draft, idOf('24'), 'proposed')
})
const both = await answer(two, { network: 'compare' })
test('two networks have what was gained, kept and lost', async () => {
  const [was, is] = [await answer(two, { network: 'existing' }), await answer(two)]
  const [gained, kept, lost] = both.changed!
  assert.deepEqual([both.sqMi, both.before!.sqMi], [is.sqMi, was.sqMi])
  close(gained!.sqMi + kept!.sqMi, is.sqMi, 1e-3)
  close(lost!.sqMi + kept!.sqMi, was.sqMi, 1e-3)
  for (const one of both.changed!) close(areaSqMi(one.parts), one.sqMi, 0.02)
  const of = (one: typeof gained) => one!.residents.value!
  close(of(gained) + of(kept), people(is), 3)
  close(of(lost) + of(kept), people(was), 3)
  assert.ok(gained!.jobs.value! + kept!.jobs.value! === is.counts.jobs.value && lost!.sqMi > 0 && gained!.sqMi > 0)
  assert.deepEqual([Object.keys(both.routes).includes(idOf('15')), Object.keys(both.before!.routes).includes(idOf('15'))], [false, true])
})

test('each part says who is there, and what trips it stands for', () => {
  const [gained, kept, lost] = both.changed!
  for (const i of [0, 1, 2]) {
    close(gained!.groups![i]! + kept!.groups![i]!, both.groups[i]!.value!, 0.03 * both.groups[i]!.value!)
    close(lost!.groups![i]! + kept!.groups![i]!, both.before!.groups[i]!.value!, 0.03 * both.before!.groups[i]!.value!)
  }
  const counted = structuredClone(two)
  counted.study.paratransit = { trips: 120_000 }
  const result = { ...made(counted, { network: 'compare' }), output: both }
  const { trips, all: every } = shiftEstimated(result, counted)!
  assert.ok(every === 120_000 && trips.every((some) => some > 0))
  close(trips[1] + trips[2], 120_000, 1e-6)
  close(trips[0], 60_000 * both.shift!.gained, 1e-6)
  // Whoever rides today is kept, and only trips of the area of today can be counted.
  assert.deepEqual(shiftEstimated({ ...result, inputs: { ...result.inputs, keepsRiders: true } }, counted)!.trips.slice(1), [120_000, 0])
  counted.study.paratransit = { trips: 120_000, miles: 1 }
  assert.equal(shiftEstimated(result, counted), undefined)
  assert.equal(shiftEstimated(result, two), undefined)
})
test('its trips are those of the cost of the same change', async () => {
  const counted = structuredClone(two)
  counted.study.paratransit = { trips: 120_000 }
  const cost: ParatransitResult = { ...ANALYSES.paratransit.start(counted, [])!, id: 'cost', name: '', kind: 'paratransit', inputsHash: '', output: null, inputs: { routes: 'all', network: 'compare' } }
  const found = await (paratransit as (question: unknown, use: typeof tools) => Promise<Answer<Paratransit>>)(questionOf(counted, cost), tools)
  assert.ok('output' in found)
  const { trips } = shiftEstimated({ ...made(counted, { network: 'compare' }), output: both }, counted)!
  close(trips[0] + trips[1], estimateOf({ ...cost, output: found.output }, counted.study)!.cases[1]!.trips, 0.01)
})
test('one network has what a second distance adds', async () => {
  const [wide, narrow, compared] = [await answer(project, { miles: 1.5 }), all, await answer(project, { miles: 1.5, wasMiles: 0.75 })]
  assert.deepEqual([compared.sqMi, compared.before!.sqMi, compared.miles, compared.before!.miles], [wide.sqMi, narrow.sqMi, 1.5, 0.75])
  close(compared.changed![0]!.sqMi, wide.sqMi - narrow.sqMi, 1e-2)
  close(compared.changed![2]!.sqMi, 0, 1e-2)
  assert.deepEqual(adaSides({ ...made(project, { miles: 1.5, wasMiles: 0.75 }), output: compared }), ['0.75 mi', '1.5 mi'])
  assert.deepEqual([adaSides({ ...made(two, { network: 'compare' }), output: both }), adaSides({ ...made(two, { network: 'compare' }), output: { ...both, miles: 1.5 } })], [['Existing', 'Proposed'], ['Existing, 0.75 mi', 'Proposed, 1.5 mi']])
  // The same distance twice is no comparison.
  assert.equal((await answer(project, { miles: 1.5, wasMiles: 1.5 })).before, undefined)
})
test('a piece of what is gained has its own figures', async () => {
  const { area, census } = (questionOf(two, made(two)) as AdaQuestion)
  const pieces = both.changed![0]!.parts
  const each = await Promise.all(pieces.map((part) => adaPiece({ parts: [part], area, census }, tools as never)))
  const sum = (of: (one: AdaPiece) => number) => each.reduce((total, one) => total + ('output' in one ? of(one.output) : NaN), 0)
  close(sum(({ sqMi }) => sqMi), both.changed![0]!.sqMi, 0.05)
  close(sum(({ residents }) => residents.value!), both.changed![0]!.residents.value!, 0.02 * both.changed![0]!.residents.value! + 5)
  close(sum(({ homes }) => homes) / both.shift!.homes, both.shift!.gained, 0.02 * both.shift!.gained + 1e-4)
})

test('the table, the shapes and the words say what was asked', () => {
  const now: AdaAreaResult = { ...made(project), output: all, said: saidOf(made(project))! }
  const [table, ...others] = resultTables(project, now)
  const [head, first] = toCSV(table!.columns, table!.rows).trim().split(/\r?\n/)
  assert.equal(others.length, 0)
  assert.equal(head, 'Number,Name,ADA paratransit,Peak only,Weekday first,Weekday last,Saturday first,Saturday last,Sunday first,Sunday last,Area (sq mi),Only this transit route (sq mi),Only this transit route (residents)')
  assert.match(first!, /^0,Broadway,Required,,5:00 AM,\d+:\d\d AM,6:00 AM,/)
  assert.deepEqual(resultTables(two, { ...made(two, { network: 'compare' }), output: both }).map(({ label, rows }) => [label, rows.length]), [['Change in area', 6], ['Proposed', 4], ['Existing', 4]])

  // It lists what it was asked about, also when that is in another network by now.
  const gone = changed((draft) => { draft.transitRoutes[idOf('0')]!.network = 'existing' })
  assert.equal(resultTables(gone, { ...made(gone, { routes: [idOf('0')] }), output: all })[0]!.rows.length, table!.rows.length)

  const shapes = (output: AdaArea, draft: Project, inputs = {}) => { const own = structuredClone(draft); own.results.ada = { ...made(draft, inputs), output, said: {} }; own.results.ada.said = saidOf(own.results.ada)!; return shapesOut(own, ['ada']).map(({ fields }) => fields) }
  const parts = shapes(all, project)
  assert.deepEqual(parts.map(({ part }) => part), all.gaps.length ? ['peak extent', 'filled gaps'] : ['peak extent'])
  close(parts[0]!.sq_miles as number, all.sqMi, 1e-4)
  assert.deepEqual(shapes(both, two, { network: 'compare' }).map(({ change }) => change), ['Gained', 'Kept', 'Lost'])

  // Until it is worked out again, it says what it was asked before.
  const asked = { ...now, inputs: { ...now.inputs, basis: 'all' as const } }
  assert.equal(asAnswered(asked).inputs.basis, undefined)
  assert.equal(asAnswered(JSON.parse(JSON.stringify(asked)) as AdaAreaResult).inputs.basis, undefined)
  assert.deepEqual([shownResult(asked).classes[0]!.label, shownResult({ ...asked, said: { basis: 'all' } }).classes[0]!.label], ['Peak extent', 'All service hours'])
  assert.deepEqual(askedOf(project, now), [['Transit routes', 'All'], ['Distance', '0.75 mi'], ['Basis', 'Weekday peak'], ['Peaks', '6 AM–9 AM, 3 PM–6 PM'], ['Filled gaps', 'Up to 1 sq mi'], ['Out-of-service gap', '120 min, between trips'], ['Disability, difficulty walking', 'Rate of the tract']])
  assert.equal(settingsText(project, asked), 'All service hours, gaps up to 1 sq mi')
})

async function corridorsIn(own: Project, inputs?: Partial<AdaAreaResult['inputs']>): Promise<AdaCorridor[]> {
  const found = await (adaCorridors as (question: unknown, use: typeof tools) => Promise<Answer<AdaCorridor[]>>)(questionOf(own, made(own, inputs)), tools)
  assert.ok('output' in found, JSON.stringify(found))
  return found.output
}
test('every part of the area is made by the corridors of some transit routes', async () => {
  const found = await corridorsIn(project)
  assert.deepEqual(found.map(({ key }) => key).sort(), routes.filter(({ id }) => all.routes[id]!.sqMi > 0).map(({ id }) => id).sort())
  for (const { key, parts, paths, only } of found) {
    // The map has thinner outlines than the figures.
    close(areaSqMi(unpack(parts)), all.routes[key]!.sqMi, all.routes[key]!.sqMi * 0.01)
    assert.ok(unpack(paths).length > 0 && only === undefined)
  }
  const corridors = found.map(({ parts }) => unpack(parts))
  close(areaSqMi(joinAreas(corridors.flat())), all.sqMi - all.gapsSqMi, all.sqMi * 0.01)
  assert.ok(!(await corridorsIn(exempt('15'))).some(({ key }) => key === idOf('15')))
})
test('of two networks, a corridor says which one has it', async () => {
  const both = changed((draft) => { for (const { id, number } of routes) setMembership(draft, id, number === '15' ? 'existing' : number === '24' ? 'proposed' : 'both') })
  const only = Object.fromEntries((await corridorsIn(both, { network: 'compare' })).map(({ key, only: side }) => [key, side]))
  assert.deepEqual([only[idOf('15')], only[idOf('24')], only[idOf('0')]], ['existing', 'proposed', undefined])
  // At another distance every corridor is there twice.
  const wider = await corridorsIn(project, { miles: 1.5, wasMiles: 0.75 })
  assert.deepEqual(wider.filter(({ key }) => key === idOf('0')).map(({ of, only: side }) => [of, side]), [['proposed', undefined], ['existing', undefined]])
})
test('a gap belongs to the corridors around it', () => {
  const box = (west: number, south: number, east: number, north: number) => [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] as AdaArea['parts']
  const [gap] = box(-105, 39.7, -104.99, 39.71)
  const corridors = [box(-105.02, 39.69, -105, 39.72), box(-104.99, 39.69, -104.97, 39.72), box(-104.9, 39.69, -104.8, 39.72), box(-105.02, 39.71, -104.97, 39.73)]
  assert.deepEqual(aroundGap(gap!, corridors), [0, 1, 3])
})
