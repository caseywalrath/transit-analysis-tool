// Commingling as a result: the ADA trips inside a zone, the vehicles with and without them, and what the panel, the table and the
// printed page make of it.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { sharingEstimated } from '../src/commingling.ts'
import { commingling } from '../src/data/commingling.ts'
import { microtransit } from '../src/data/microtransit.ts'
import { USUAL_ZONE } from '../src/engines/microtransit.ts'
import { setAda } from '../src/project/ada.ts'
import { removeItems } from '../src/project/arrange.ts'
import { assume } from '../src/project/assumptions.ts'
import { brokenLinks } from '../src/project/check.ts'
import { setZone } from '../src/project/studyAreas.ts'
import type { ComminglingDay, ComminglingResult, Commingling, Id, Microtransit, PolygonFeature, Project } from '../src/project/types.ts'
import { newName } from '../src/resultNames.ts'
import { adjustedFor, askedOf } from '../src/ui/print/said.ts'
import { breakEvenText, middleOf, SHARING_ROWS } from '../src/ui/results/comminglingRows.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { resultProblems } from '../src/ui/warnings.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
mock.method(globalThis, 'fetch', async (address: string) => (address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const tools = { pause: async () => {}, progress: () => {} }

const project = denver()
const area = Object.values(project.features).find((one): one is PolygonFeature => one.type === 'polygon')!
const box = (id: Id, [west, south, east, north]: [number, number, number, number]): PolygonFeature => ({ ...area, id, name: `Zone ${id}`, parts: [[[[west, south], [east, south], [east, north], [west, north], [west, south]]]] })
const zoned = (study: Partial<Project['study']> = {}): Project => ({
  ...project, study: { ...project.study, ...study }, order: [...project.order, 'A', 'far'],
  // Along route 15, and beyond everything.
  features: { ...project.features, A: box('A', [-104.99, 39.725, -104.95, 39.755]), far: box('far', [-104.6, 39.4, -104.58, 39.42]) },
})
const agency = zoned({ paratransit: { trips: 120_000, perRevenueHour: 1.9, perHour: 115 } })
const made = (inputs: Partial<ComminglingResult['inputs']> = {}): ComminglingResult => ({ ...ANALYSES.commingling.start(agency, ['A'])!, id: 'share', name: 'Commingling', kind: 'commingling', inputsHash: '', output: null, inputs: { zones: ['A'], hours: { ...USUAL_ZONE.hours }, ...inputs } })
const withEstimate = (own: Project, result: ComminglingResult): ComminglingResult => { const estimate = sharingEstimated(result, own); return { ...result, ...(estimate && { estimate }) } }
async function answer(own: Project, inputs?: Partial<ComminglingResult['inputs']>): Promise<ComminglingResult> {
  const result = made(inputs)
  const found = await commingling(questionOf(own, result) as never, tools)
  assert.ok('output' in found, JSON.stringify(found))
  return withEstimate(own, { ...result, output: found.output })
}
const problems = (own: Project, result: ComminglingResult) => resultProblems(own, result, null).map(({ text }) => text)
const today = await answer(agency)

test('apart, the zone is the typical case of Microtransit', async () => {
  const question = questionOf(agency, { ...made(), kind: 'microtransit' } as never)
  const { output } = await microtransit(question as never, tools) as { output: Microtransit }
  const own = today.output!.days.weekday!
  const typical = output.zones[0]!.cases[1]!.weekday!
  assert.ok(typical.extraHours! > 0)
  assert.deepEqual([own.trips, own.hours, own.apart], [typical.trips, typical.hours, { vehicles: typical.vehicles, averageWait: typical.averageWait, extraHours: typical.extraHours }])
  const scheduled = typical.vehicles! * 14 * 255
  assert.ok(Math.abs(today.estimate!.apart.zoneHours - scheduled - typical.extraHours! * 255) < 1e-8)
  assert.deepEqual([today.output!.zone.residents, today.output!.zone.jobs], [output.zones[0]!.residents, output.zones[0]!.jobs])
})

test('ADA trips inside the zone are a share of those of the agency, in its hours', async () => {
  const { estimated, inside, required, days } = today.output!
  assert.ok(inside > 0.01 && inside < 0.6, String(inside))
  assert.ok(required > 0.9 && required <= 1)
  // 120,000 in a year are 407.8 on a weekday, and 14 of its 15 hours have most of them.
  assert.ok(Math.abs(estimated! / inside - 407.83 * (84 / 87)) < 0.1, String(estimated! / inside))
  assert.deepEqual([days.weekday!.adaTrips, days.saturday], [estimated, undefined])
  assert.ok(days.weekday!.shared.vehicles! >= days.weekday!.apart.vehicles! && days.weekday!.shared.longestRide! > 0)
  assert.deepEqual((await answer(agency)).output, today.output)
  // Longer trips leave a zone more often.
  const far = structuredClone(agency)
  assume(far, 'adaTripMiles', 3)
  assert.ok((await answer(far)).output!.inside > inside)
})

test('a count that someone typed is what it goes by', async () => {
  const typed = await answer(zoned(), { adaTrips: 30, hours: { weekday: { from: 360, to: 1200 }, saturday: { from: 360, to: 1200 }, sunday: null } })
  const { days, estimated } = typed.output!
  assert.deepEqual([days.weekday!.adaTrips, estimated], [30, null])
  assert.ok(Math.abs(days.saturday!.adaTrips - 30 * 0.42) < 1e-6)
  assert.deepEqual(problems(zoned(), typed), [])
  // None at all is one more answer: nothing to share, and nothing saved.
  const none = await answer(agency, { adaTrips: 0 })
  assert.deepEqual([none.estimate!.breakEven, none.estimate!.cases.map(({ change }) => change), none.output!.days.weekday!.shared], [null, [0, 0, 0], none.output!.days.weekday!.apart])
  assert.deepEqual(problems(agency, none), ['No ADA trips inside the zone'])
})

test('without a count of trips there is a question to answer first', () => {
  assert.equal(questionOf(zoned(), made()), null)
  assert.deepEqual(resultProblems(zoned(), made(), null).map(({ text, fixes }) => [text, fixes]), [['Paratransit trips per year needed', ['agency']]])
  assert.deepEqual(problems(agency, made({ zones: [] })), ['No zone chosen'])
})

test('a zone outside the ADA area has no ADA trips', async () => {
  const exempt = structuredClone(agency)
  for (const { id } of Object.values(exempt.transitRoutes)) setAda(exempt, id, 'bus', 'exempt')
  const found = await answer(exempt)
  assert.deepEqual([found.output!.required, found.output!.estimated, found.estimate!.breakEven], [0, 0, null])
  assert.deepEqual(problems(exempt, found), ['Nothing in the zone requires paratransit today'])
  // Someone who knows the trips is believed.
  assert.equal((await answer(exempt, { adaTrips: 12 })).output!.days.weekday!.adaTrips, 12)
})

/** Three vehicles apart and four with 30 ADA trips, for 14 hours on 255 days. */
const day: ComminglingDay = { hours: 14, trips: 80, adaTrips: 30, apart: { vehicles: 3, averageWait: 8 }, shared: { vehicles: 4, averageWait: 9, averageRide: 14, longestRide: 31 } }
const output: Commingling = { ...today.output!, days: { weekday: day } }
const example = withEstimate(agency, { ...made(), output })

test('the example of the plan is the same in the panel, the table and on paper', () => {
  const { estimate } = example
  assert.deepEqual(SHARING_ROWS.map(({ id, text }) => text(estimate!.apart[id])), ['3', '4', '10,700', '$964,000', '4,030', '$463,000', '$1.43M'])
  assert.deepEqual(SHARING_ROWS.map(({ id, text }) => text(middleOf(estimate!)[id])), ['4', '6', '14,300', '$1.29M', '1,010', '$116,000', '$1.40M'])
  assert.deepEqual([breakEvenText(estimate!.breakEven), estimate!.cases.map(({ change }) => Math.round(change))], ['69% of hours saved', [89_787, -25_970, -141_726]])
  const [costs, days] = resultTables(agency, example)
  const lines = toCSV(costs!.columns, costs!.rows).trim().split(/\r?\n/)
  assert.deepEqual(lines.slice(1), ['Separate,,3,4,10710,963900,4026,463026,1426926,', 'Commingled,50,4,6,14280,1285200,2013,231513,1516713,89787', 'Commingled,75,4,6,14280,1285200,1007,115757,1400957,-25970', 'Commingled,100,4,6,14280,1285200,0,0,1285200,-141726'])
  assert.deepEqual(days!.rows.length, 1)
  const said = Object.fromEntries(askedOf(agency, { ...example, inputs: { ...example.inputs, adaTrips: 30 } }))
  assert.deepEqual([said.Zone, said['Weekday hours'], said['Weekday ADA trips in zone'], said.Paratransit, said['Days per year']], ['Zone A', '6 AM–8 PM', '30', '1.9 trips/rev hr, $115 per hour', '255, 52, 58'])
  assert.deepEqual(adjustedFor(agency, example), [])
  assert.equal(newName(agency, example, 'x'), 'Zone A Commingling')
})

test('rates and the shares of hours saved change the cost without asking again', () => {
  const other = structuredClone(agency)
  other.study.paratransit!.perHour = 60
  assume(other, 'savedMiddle', 60)
  const found = sharingEstimated(example, other)!
  assert.ok(found.breakEven! > 1 && breakEvenText(found.breakEven) === 'Never')
  assert.deepEqual(found.cases.map(({ saved }) => saved), [0.5, 0.6, 1])
  assert.equal(JSON.stringify(questionOf(other, example)), JSON.stringify(questionOf(agency, example)))
  assert.equal(sharingEstimated({ ...example, output: { ...output, days: { weekday: { ...day, shared: { vehicles: null, averageWait: 0 } } } } }, agency), undefined)
})

test('the zone that a result is about takes it along when it is deleted', () => {
  const own: Project = structuredClone({ ...agency, results: { share: example }, order: ['share', ...agency.order] })
  assert.deepEqual(brokenLinks(own), [])
  removeItems(own, ['A'])
  assert.deepEqual([own.results.share, brokenLinks(own)], [undefined, []])
})

test('trips of the agency grow to another year, and those that someone typed do not', () => {
  const asked = (inputs: Partial<ComminglingResult['inputs']>) => questionOf(agency, made(inputs)) as { perWeekday: number; typed: number | null }
  const counted = asked({}).perWeekday
  assert.ok(Math.abs(asked({ growth: 2, year: 2035 }).perWeekday / counted - 1.02 ** 10) < 1e-9)
  assert.equal(asked({ growth: 2, year: 2035, adaTrips: 30 }).typed, 30)
})

test('a zone at night has only the ADA trips that someone counted', async () => {
  const hours = { weekday: { from: 1260, to: 1500 }, saturday: null, sunday: null }
  assert.equal((await answer(agency, { hours })).output!.days.weekday!.adaTrips, 0)
  assert.ok(Math.abs((await answer(agency, { hours, adaTrips: 8 })).output!.days.weekday!.adaTrips - 8) < 1e-6)
})

test('what the estimate goes without is said, and nothing of it beside a typed number', async () => {
  const [bus] = Object.values(agency.transitRoutes)
  const own = { ...today, output: { ...today.output!, bare: [bus!.id], byResidents: true as const } }
  assert.deepEqual(problems(agency, own).slice(-2).map((text) => text.replace(/:.*/, '')), ['No data on difficulty walking, all residents used', 'Without a path or stations, left out'])
  assert.deepEqual(problems(agency, { ...own, inputs: { ...own.inputs, adaTrips: 30 } }), problems(agency, { ...today, inputs: { ...today.inputs, adaTrips: 30 } }))
})

test('another zone has none of the trips that were typed for the one before', () => {
  const typed = made({ adaTrips: 60 })
  setZone(typed, 'A')
  assert.equal(typed.inputs.adaTrips, 60)
  setZone(typed, 'far')
  assert.deepEqual([typed.inputs.zones, typed.inputs.adaTrips], [['far'], undefined])
})
