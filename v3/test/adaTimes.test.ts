// The area in service at every time of a day: the same as one joined for that time alone, on the map, in the legend, the table and files.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, JOBS } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { FAINT } from '../src/analyses/looks.ts'
import { adaArea, adaTimes, type AdaTimes } from '../src/data/adaArea.ts'
import type { Answer } from '../src/data/answering.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { joinAreas } from '../src/engines/clip.ts'
import { pack, unpack } from '../src/engines/packed.ts'
import { DAY_END, DAY_START, type DayType } from '../src/engines/schedule.ts'
import { corridorOf, stepsOf, type Corridor } from '../src/engines/serviceArea.ts'
import { runsIn } from '../src/engines/serviceHours.ts'
import { legendOf } from '../src/legend.ts'
import { buildMoment, buildScene } from '../src/map/scene.ts'
import { setMembership } from '../src/project/routes.ts'
import { tripPath } from '../src/project/transit.ts'
import type { AdaArea, AdaAreaResult, LngLat, Project } from '../src/project/types.ts'
import { store } from '../src/session.ts'
import { shownMoment, stepAt, stepsOut, timeline } from '../src/timeline.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'
import { view } from '../src/view.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
/** In that year the survey has rows for nowhere. */
const UNKNOWN = 2015
mock.method(globalThis, 'fetch', async (address: string) => (address.includes(`/data/${UNKNOWN}/`) ? new Response(JSON.stringify((answerTo(new URL(address)) as unknown[]).slice(0, 1))) : address.endsWith('08.csv.gz') ? new Response(new Uint8Array(JOBS)) : new Response(JSON.stringify(answerTo(new URL(address))))))
const shares: number[] = []
const tools = { pause: async () => {}, progress: (share: number) => { shares.push(share) } }
const close = (found: number | null | undefined, wanted: number, off: number) => assert.ok(found != null && Math.abs(found - wanted) <= off, `${found}, expected ${wanted}`)
const made = (project: Project, inputs: Partial<AdaAreaResult['inputs']> = {}): AdaAreaResult => ({ ...ANALYSES.adaArea.start(project, [])!, id: 'ada', name: 'ADA', kind: 'adaArea', inputsHash: '', output: null, inputs: { routes: 'all', ...inputs } })
async function found<T>(answer: Promise<Answer<unknown>>): Promise<T> {
  const one = await answer
  assert.ok('output' in one, JSON.stringify(one))
  return one.output as T
}
const answerOf = (project: Project, inputs?: Partial<AdaAreaResult['inputs']>) => found<AdaArea>(adaArea(questionOf(project, made(project, inputs)) as never, tools))
function timesOf(project: Project, day: DayType, inputs?: Partial<AdaAreaResult['inputs']>): Promise<AdaTimes> {
  const question = questionOf(project, made(project, inputs)) as object
  return found(adaTimes(('existing' in question && 'proposed' in question ? { existing: { ...question.existing as object, day }, proposed: { ...question.proposed as object, day } } : { ...question, day }) as never, tools))
}

const project = denver()
const [weekday, sunday, answer] = [await timesOf(project, 'weekday'), await timesOf(project, 'sunday'), await answerOf(project)]

test('at ten times of day the area is that of what is in service then', async () => {
  let seed = 5
  const next = () => (seed = (seed * 48271) % 2147483647) / 2147483647
  const quarter = (from: number, to: number) => Math.round((from + next() * (to - from)) / 15) * 15
  const corridors = Array.from({ length: 24 }, (_, i): Corridor => {
    const path = Array.from({ length: 4 }, (): LngLat => [-105 + next() * 0.2, 39.6 + next() * 0.2])
    // Some only run at the peaks, and one has no schedule.
    const weekday = i % 4 === 1 ? [{ from: 360, to: quarter(420, 600) }, { from: 900, to: quarter(960, 1110) }] : [{ from: quarter(270, 480), to: quarter(1080, 1560) }]
    return { route: String(i), parts: corridorOf('bus', path, [], 0.75), runs: i === 7 ? null : { weekday, saturday: [], sunday: [] } }
  })
  const steps = await stepsOf(corridors, 'weekday')
  assert.deepEqual([steps[0]!.from, steps.at(-1)!.to], [DAY_START, DAY_END])
  assert.ok(steps.every(({ from }, i) => !i || from === steps[i - 1]!.to))
  for (const at of [180, 300, 360, 450, 585, 720, 915, 1050, 1290, 1605]) {
    const now = corridors.flatMap((one) => (runsIn(one, 'weekday', [{ from: at, to: at + 15 }]) ? one.parts : []))
    close(areaSqMi(steps.find(({ from, to }) => at >= from && at < to)!.parts), areaSqMi(joinAreas(now)), 1e-3)
  }
  const saturday = await stepsOf(corridors, 'saturday')
  assert.deepEqual(saturday.map(({ from, to, running }) => [from, to, running]), [[DAY_START, DAY_END, [7]]])
})

test('areas come out of their short form as they went in', () => {
  const parts: LngLat[][][] = [[[[0, 0], [2, 0], [2, 2], [0, 0]], [[1, 0.5], [1.5, 0.5], [1.5, 1], [1, 0.5]]], [[[5, 5], [6, 5], [6, 6], [5, 5]]]]
  assert.deepEqual(unpack(pack(parts)), parts)
  assert.deepEqual(unpack(pack([])), [])
})

test('with everything in service, the figures are those of the answer, and before the first trip there are none', () => {
  const [{ now }, night] = [stepAt(weekday, 450)!, stepAt(weekday, DAY_START)!]
  close(now.sqMi, answer.sqMi, 1e-3)
  close(now.residents, answer.counts.residents.value!, 1)
  assert.equal(now.jobs, answer.counts.jobs.value)
  answer.groups.forEach(({ value }, i) => close(now.groups[i], value!, 1))
  assert.equal(now.routes, Object.keys(answer.routes).length)
  assert.deepEqual([night.now, night.shapes.map(unpack)], [{ routes: 0, sqMi: 0, residents: 0, jobs: 0, groups: [0, 0, 0] }, [[]]])
  // What the map shows is simplified, and close all the same.
  for (const { now: { sqMi }, shapes } of weekday.steps) close(areaSqMi(unpack(shapes[0]!)), sqMi, sqMi * 0.005)
  assert.ok(shares.every((share) => share >= 0 && share <= 1))
})

test('two networks have what is gained, kept and lost at every time', async () => {
  const two = structuredClone(project)
  for (const { id, number } of Object.values(two.transitRoutes)) setMembership(two, id, number === '15' ? 'existing' : number === '24' ? 'proposed' : 'both')
  const [both, was, is] = [await timesOf(two, 'weekday', { network: 'compare' }), await timesOf(two, 'weekday', { network: 'existing' }), await timesOf(two, 'weekday')]
  for (const { from, now, before, changedSqMi: [gained, kept, lost] = [], shapes } of both.steps) {
    assert.deepEqual([now, before], [stepAt(is, from)!.now, stepAt(was, from)!.now])
    close(gained! + kept!, now.sqMi, 1e-3)
    close(lost! + kept!, before!.sqMi, 1e-3)
    ;[gained, kept, lost].forEach((size, i) => close(areaSqMi(unpack(shapes[i]!)), size!, Math.max(0.05, size! * 0.01)))
  }
  const peak = await answerOf(two, { network: 'compare' })
  stepAt(both, 450)!.changedSqMi!.forEach((size, i) => close(size, peak.changed![i]!.sqMi, 5e-3))
  const table = resultTables(two, { ...made(two, { network: 'compare' }), output: peak }, { weekday: both })[3]!
  assert.deepEqual([table.label, table.rows.length], ['By time', both.steps.length])
  assert.equal(toCSV(table.columns, table.rows).split(/\r?\n/)[0], 'Day,From,To,"Transit routes, existing","Transit routes, proposed","Transit routes, change","Area (sq mi), existing","Area (sq mi), proposed","Area (sq mi), change",Gained (sq mi),Kept (sq mi),Lost (sq mi),"Residents, existing","Residents, proposed","Residents, change"')
})

test('the map, the legend, the table and files show the time that the timeline is at', () => {
  const own = structuredClone(project)
  own.results.ada = { ...made(own), output: answer }
  own.order.unshift('ada')
  store.open(own)
  view.set({ selected: ['ada'], moment: { day: 'weekday', at: 450 } })
  timeline.set({ id: 'ada', days: { weekday, sunday } })
  const moment = shownMoment()!
  const [plain, scene] = [buildScene(own), buildScene(own, 'all', false, 'ada')]
  const [now, ...more] = buildMoment(scene, moment, false)
  assert.equal(more.length, 0)
  const [before, under] = [plain, scene].map(({ results }) => results.find(({ properties }) => properties.at === 0)!.properties)
  close(under!.fill as number, (before!.fill as number) * FAINT, 1e-9)
  assert.deepEqual([now!.properties.fill, now!.properties.color, Number(now!.properties.sort) > Number(under!.sort)], [before!.fill, before!.color, true])
  const legend = legendOf(own, '#ffffff', 'all', moment)[0]!
  assert.deepEqual([legend.rows[0]!.label, legend.rows.at(-1)!.label, now!.properties.at], ['Peak extent', 'In service, Weekday, 7:30 AM', legend.rows.length - 1])

  const [, times] = resultTables(own, own.results.ada, { weekday, sunday })
  const lines = toCSV(times!.columns, times!.rows).trim().split(/\r?\n/)
  assert.equal(lines[0], 'Day,From,To,Transit routes,Area (sq mi),Share of peak extent (%),Residents')
  assert.equal(lines.length, 1 + weekday.steps.length + sunday.steps.length)
  assert.match(lines[1]!, /^Weekday,3:00 AM,5:00 AM,0,0(\.0)?,0(\.0)?,0$/)
  const nothing = resultTables(own, { ...own.results.ada, output: { ...answer, sqMi: 0 } }, { weekday })[1]!
  assert.equal(nothing.columns.find(({ id }) => id === 'share')!.value(nothing.rows[1]!), null)

  const files = stepsOut('ada')
  assert.equal(files.length, weekday.steps.filter(({ now }) => now.sqMi).length)
  assert.deepEqual({ ...files[0]!.fields, sq_miles: 0 }, { type: 'Result', part: 'in service', day: 'weekday', from: '5:00 AM', to: weekday.steps[1]!.to === 1425 ? '11:45 PM' : '', sq_miles: 0 })
  close(files[0]!.fields.sq_miles as number, weekday.steps[1]!.now.sqMi, 1e-4)
  // Nothing while something is drawn, nor of another result.
  assert.deepEqual(stepsOut('other'), [])
  view.set({ tool: 'line' })
  assert.deepEqual([shownMoment(), stepsOut('ada')], [null, []])
  view.set({ tool: 'select', selected: [] })
})

test('only transit routes near the study area count', async () => {
  const within = await timesOf(project, 'weekday', { areaId: project.study.areaId! })
  close(stepAt(within, 450)!.now.sqMi, (await answerOf(project, { areaId: project.study.areaId! })).sqMi, 1e-3)
  // A small square at the northern end of Broadway, which no other corridor reaches.
  const small = structuredClone(project)
  const broadway = Object.values(small.transitRoutes).find(({ number }) => number === '0')!
  const [lng, lat] = tripPath(small, broadway.directions[0]!.patterns[0]!).reduce((best, at) => (at[1] > best[1] ? at : best))
  const area = small.features[small.study.areaId!]!
  assert.ok(area.type === 'polygon')
  area.parts = [[[[lng - 0.003, lat], [lng, lat], [lng, lat + 0.003], [lng - 0.003, lat + 0.003], [lng - 0.003, lat]]]]
  const { now } = stepAt(await timesOf(small, 'weekday', { areaId: small.study.areaId! }), 450)!
  assert.equal(now.routes, 1)
  close(now.sqMi, areaSqMi(area.parts), 1e-6)
})

test('where the census says nothing about residents, there is no figure and not a zero', async () => {
  const draft = structuredClone(project)
  draft.study.census.year = UNKNOWN
  assert.equal((await answerOf(draft)).counts.residents.value, null)
  const { steps } = await timesOf(draft, 'weekday')
  assert.deepEqual([stepAt({ steps }, 450)!.now.residents, stepAt({ steps }, 450)!.now.groups, stepAt({ steps }, DAY_START)!.now.residents], [null, [null, null, null], 0])
})
