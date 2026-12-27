// An area profile over time: which surveys it compares, what changed, and what the map, the panel, the table, a file and paper make of it.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { mock, test } from 'node:test'
import { answerTo, denver, EARLIER, JOB_YEARS, JOBS, JOBS_BY_YEAR } from './fixtures/denver/servers.ts'
import { ANALYSES, questionOf } from '../src/analyses/index.ts'
import { resultLook, shownResult } from '../src/analyses/looks.ts'
import { areaProfile } from '../src/data/answers.ts'
import { parseHistory } from '../src/data/jobsHistory.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { cellFor, censusesOf, changeClass, changeSteps, differenceOf, dollarsTo, periodsTo } from '../src/engines/overTime.ts'
import { figureShown, partsOfHexagon, periodsOf, periodsShown, showPeriods, shownText, totalIn, valueIn } from '../src/project/overTime.ts'
import { shapesOut } from '../src/project/shapesOut.ts'
import type { AreaProfile, AreaProfileResult, OverTime } from '../src/project/types.ts'
import { askedOf } from '../src/ui/print/said.ts'
import { changeText } from '../src/ui/results/profileRows.ts'
import { resultTables } from '../src/ui/results/resultTable.ts'

Object.assign(globalThis, { location: { href: 'https://app.test/v3/dist/worker.js' } })
const down = new Set<string>()
mock.method(globalThis, 'fetch', async (address: string) => {
  if ([...down].some((part) => address.includes(part))) return new Response('', { status: 403 })
  if (address.endsWith('08.csv.gz')) return new Response(new Uint8Array(address.includes('jobs-history') ? JOBS_BY_YEAR : JOBS))
  const found = answerTo(new URL(address))
  return found ? new Response(JSON.stringify(found)) : new Response('', { status: 400 })
})

const project = denver()
const ids = [project.study.areaId!]
const made = (inputs: Partial<AreaProfileResult['inputs']> = {}): AreaProfileResult => {
  const start = ANALYSES.areaProfile.start(project, ids)!
  return { ...start, id: 'one', name: 'Area Profile', kind: 'areaProfile', shade: 'residents', inputsHash: '', output: null, inputs: { ...start.inputs, ids, ...inputs } } as AreaProfileResult
}
const answer = async (inputs: Partial<AreaProfileResult['inputs']> = {}): Promise<AreaProfile> => {
  const found = await areaProfile(questionOf(project, made(inputs)) as Parameters<typeof areaProfile>[0], { pause: async () => {} })
  assert.ok('output' in found && found.output, JSON.stringify(found))
  return found.output
}
const near = (value: number | null | undefined, wanted: number, off = 1e-6) => assert.ok(value != null && Math.abs(value - wanted) <= Math.abs(wanted) * off, `${value}, expected ${wanted}`)

// First, before any jobs are held.
const without = await (async () => { down.add('jobs-history'); const found = await answer({ overTime: true }); down.clear(); return found })()
const [now, output] = [await answer(), await answer({ overTime: true })]
const over = output.over!
/** The result as the app has it, with the timeline and the map as chosen. */
const shownAs = (shade: string, period?: AreaProfileResult['period']): AreaProfileResult => ({ ...made({ overTime: true }), output, shade, ...(period && { period }) })

test('surveys that share no year are compared, as far back as there are block groups', () => {
  assert.deepEqual([periodsTo(2024), periodsTo(2023), periodsTo(2020)], [[2014, 2019, 2024], [2013, 2018, 2023], [2015, 2020]])
  assert.deepEqual(censusesOf(2014), { areas: 2010, blocks: 2010 })
  assert.deepEqual(censusesOf(2019), { areas: 2010, blocks: 2020 })
  assert.deepEqual(censusesOf(2024), { areas: 2020, blocks: 2020 })
})
test('every survey year that a project can have has its dollars', () => {
  for (const year of [2020, 2021, 2022, 2023, 2024]) for (const from of periodsTo(year)) assert.ok(dollarsTo(from, year), `${from} to ${year}`)
  near(dollarsTo(2014, 2024), 1.08096469 * (462.5 / 375.8))
  assert.equal(dollarsTo(2024, 2024), 1)
  assert.equal(dollarsTo(2010, 2020), undefined)
})
test('a change is clear only when it is more than both margins of error together', () => {
  assert.deepEqual(differenceOf({ value: 100, margin: 30 }, { value: 151, margin: 40 }), { change: 51, isClear: true })
  assert.deepEqual(differenceOf({ value: 100, margin: 30 }, { value: 50, margin: 40 }), { change: -50, isClear: false })
  assert.deepEqual(differenceOf({ value: 100 }, { value: 200, margin: 1 }), { change: 100, isClear: false })
  assert.deepEqual(differenceOf({ value: 100 }, { value: 200 }, true), { change: 100, isClear: null })
  assert.equal(differenceOf({ value: null }, { value: 200, margin: 1 }), null)
  assert.equal(differenceOf(undefined, { value: 200 }), null)
})
test('the classes of a change are round, and what is small or unclear is in the middle', () => {
  const steps = changeSteps([300, -900, 1100, 5000, -20])
  assert.deepEqual(steps, { large: 1000, little: 200 })
  const at = (change: number, isClear: boolean | null = true) => changeClass({ change, isClear }, steps)
  assert.deepEqual([at(1000), at(999), at(200), at(199), at(-199), at(-200), at(-1000)], [0, 1, 1, 2, 2, 3, 4])
  assert.deepEqual([at(5000, false), at(5000, null)], [2, 0])
  assert.ok(changeSteps([]).large > 0)
})
test('a large area has larger hexagons', () => assert.deepEqual([cellFor(800), cellFor(801)], [undefined, 640]))
test('a file of jobs by year has them by block, and none where a block had none', () => {
  const { years, rows, values } = parseHistory('block,2010,2011,daily2010,daily2011\n080010001001000,5,,2,\n080010001001001,,7,,7\n')
  assert.deepEqual([years, [...rows.keys()], [...values]], [[2010, 2011], ['080010001001000', '080010001001001'], [5, 0, 2, 0, 0, 7, 0, 7]])
})

test('the last period is what the area profile has without time', () => {
  for (const [id, { value, margin }] of Object.entries(now.total)) {
    if (['jobs', 'jobDensity', 'daily', 'dailyCount', 'lowWage', 'lowWageCount', 'sqMi'].includes(id) || value === null || id === 'income') continue
    near(over.totals.at(-1)![id]?.value, value, 1e-4)
    if (margin) near(over.totals.at(-1)![id]?.margin, margin, 1e-4)
  }
  // The middle household of all inside, from the same bands. Its margin of error comes with it over time.
  near(over.totals.at(-1)!.income!.value, now.total.income!.value!, 0.01)
  assert.ok('years' in over.jobs)
  for (const id of ['jobs', 'jobDensity', 'daily']) near(over.jobs.totals.at(-1)![id]!.value, now.total[id]!.value!, 0.001)
  assert.deepEqual([output.areas, output.total], [[], now.total])
})
test('earlier periods have their own surveys, in the dollars of the last', () => {
  assert.deepEqual(over.periods, [2014, 2019, 2024])
  const last = over.totals[2]!
  for (const [i, year] of [2014, 2019].entries()) {
    near(over.totals[i]!.residents!.value, last.residents!.value! * EARLIER[year]!, 0.001)
    near(over.totals[i]!.noVehicle!.value, last.noVehicle!.value!, 0.001)
    near(over.totals[i]!.income!.value, last.income!.value! * dollarsTo(year, 2024)!, 0.01)
  }
  // Two tables are younger than the first survey.
  assert.deepEqual(over.totals.map(({ limitedEnglish, noInternet }) => [limitedEnglish, noInternet].map(Boolean)), [[false, false], [true, true], [true, true]])
  assert.ok('years' in over.jobs)
  assert.deepEqual(over.jobs.years, Object.keys(JOB_YEARS).map(Number))
  near(over.jobs.totals[0]!.jobs!.value, over.jobs.totals[2]!.jobs!.value! / 2, 0.02)
})
test('the hexagons cover the area and add up to its residents and jobs', () => {
  const land = areaSqMi(over.hexagons.flatMap((hexagon) => partsOfHexagon(over, hexagon)))
  assert.ok(land <= now.total.sqMi!.value! * 1.01 && land > now.total.sqMi!.value! * 0.7, `${land} of ${now.total.sqMi!.value}`)
  // Those that the boundary does not cut hold fewer than the area, and all of them, with what is outside, hold more.
  const acres = 0.3
  for (const [id, total, period] of [['residents', over.totals[2]!.residents!.value!, 2], ['jobs', now.total.jobs!.value!, 2]] as const) {
    const sum = (some: OverTime['hexagons']) => some.reduce((all, hexagon) => all + (valueIn(over, hexagon, id, { at: period }).value ?? 0) * acres, 0)
    assert.ok(sum(over.hexagons.filter(({ cut }) => !cut)) < total * 1.01, id)
    assert.ok(sum(over.hexagons) > total * 0.99, id)
  }
})
test('without the jobs of earlier years the rest is still answered', () => {
  assert.deepEqual(without.over!.jobs, { value: null, problem: 'failed' })
  assert.deepEqual(without.over!.totals, over.totals)
  assert.equal(periodsShown({ shade: 'jobs' }, without.over!), null)
  assert.deepEqual(shownResult({ ...shownAs('jobs'), output: without }).classes, [])
  assert.deepEqual(resultTables(project, { ...shownAs('jobs'), output: without }).map(({ label }) => label).slice(0, 1), ['By period'])
})

test('the timeline has the periods of the figure on the map, and keeps its place in years', () => {
  assert.deepEqual(periodsOf(over, 'residents').map(({ label }) => label), ['2010–14', '2015–19', '2020–24'])
  assert.deepEqual(periodsOf(over, 'limitedEnglish').map(({ label }) => label), ['2015–19', '2020–24'])
  assert.deepEqual(periodsOf(over, figureShown('dailyCount')).map(({ label }) => label), ['2010', '2016', '2023'])
  const text = (shade: string, period?: AreaProfileResult['period']) => shownText(periodsShown({ shade, ...(period && { period }) }, over)!)
  assert.deepEqual([text('residents'), text('jobs'), text('residents', { change: true }), text('jobs', { change: true })], ['2020–24', '2023', '2010–14 to 2020–24', '2010 to 2023'])
  // From one survey to another it is 2015 to 2019, for jobs the nearest years with a file.
  assert.equal(text('residents', { change: true, from: 2015 }), '2015–19 to 2020–24')
  assert.equal(text('limitedEnglish', { to: 2014 }), '2015–19')
  const result = shownAs('residents')
  const shown = periodsShown(result, over)!
  showPeriods(result, { ...shown, from: 0, to: 1, isChange: true })
  assert.deepEqual(result.period, { change: true, to: 2019 })
  showPeriods(result, shown)
  assert.equal('period' in result, false)
})
test('the classes of the map are the same in every period, and a change has classes of its own', () => {
  const of = (period?: AreaProfileResult['period'], shade = 'residents') => shownResult(shownAs(shade, period))
  const [last, first] = [of(), of({ to: 2014 })]
  assert.deepEqual(last.classes, first.classes)
  assert.deepEqual([last.unit, first.unit], ['Residents per sq mi, 2020–24', 'Residents per sq mi, 2010–14'])
  assert.notDeepEqual(last.shapes!.map(({ at }) => at), first.shapes!.map(({ at }) => at))
  const change = of({ change: true })
  assert.equal(change.unit, 'Residents per sq mi, change 2010–14 to 2020–24')
  assert.equal(change.classes.length, 5)
  assert.equal(change.classes[2]!.label, 'Little or unclear change')
  // Everything grew here, so nothing is in the classes of a fall.
  assert.ok(change.shapes!.every(({ at }) => at === null || at <= 2))
  assert.ok(change.shapes!.some(({ at }) => at! < 2))
  // The same share in every survey.
  assert.ok(of({ change: true }, 'noVehicle').shapes!.every(({ at }) => at === null || at === 2))
  assert.equal(of({ change: true }, 'jobs').classes[2]!.label, 'Little change')
  // A palette that someone chose is for the levels.
  const own = { ...shownAs('residents', { change: true }), look: { ramp: 'greens', opacity: 0.4 } } as AreaProfileResult
  assert.notEqual(resultLook(own).ramp, 'greens')
  assert.equal(resultLook(own).opacity, 0.4)
})
test('changes are in words of their unit', () => {
  assert.equal(changeText('count', 200, { change: 50, isClear: true }), '+25.0%')
  assert.equal(changeText('percent', 20, { change: -3.25, isClear: true }).replace('−', '-'), '-3.3 pts')
  assert.equal(changeText('percent', 20, { change: -3.25, isClear: false }), 'Unclear')
  assert.equal(changeText('count', 200, { change: 50, isClear: null }), '+25.0%')
})
test('the table has every period with its number and margin of error, and jobs by year', () => {
  const [periods, jobs, places] = resultTables(project, shownAs('residents'))
  assert.deepEqual([periods!.label, jobs!.label, places!.label], ['By period', 'Jobs by year', 'Places'])
  const read = (label: string) => { const row = periods!.rows.find((one) => periods!.columns[0]!.value(one) === label)!; return periods!.columns.map((column) => column.value(row)) }
  const residents = read('Residents')
  assert.deepEqual([residents[1], residents[5]], [Math.round(over.totals[0]!.residents!.value!), Math.round(over.totals[2]!.residents!.value!)])
  assert.equal(residents.at(-1), 'Yes')
  assert.equal(read('No vehicle (%)').at(-1), 'No')
  near(read('No vehicle (number)')[1] as number, over.totals[0]!.noVehicleCount!.value!, 0.001)
  assert.equal(read('Limited English (%)')[1], null)
  assert.deepEqual(jobs!.rows.map((row) => jobs!.columns[0]!.value(row)), ['2010', '2016', '2023'])
})
test('a file has every figure of each hexagon, by the last year of its period', () => {
  const result = shownAs('residents', { change: true })
  const shapes = shapesOut({ ...project, results: { one: result } }, ['one'])
  assert.equal(shapes.length, over.hexagons.length)
  const all = new Set(shapes.flatMap(({ fields }) => Object.keys(fields)))
  for (const name of ['hexagon', 'map_change', 'map_from', 'map_to', 'map_change_clear', 'map_margin_2024']) assert.ok(all.has(name), name)
  assert.equal([...all].filter((name) => /_2014$/.test(name) && /english/i.test(name)).length, 0)
  assert.equal([...all].filter((name) => /_2010$/.test(name)).length, 2)
})
test('paper says which period is shown and in which dollars', () => {
  const said = Object.fromEntries(askedOf({ ...project, results: { one: shownAs('residents', { change: true }) } }, shownAs('residents', { change: true })))
  assert.match(said.Period ?? '', /2010–14 to 2020–24/)
  assert.ok(said.Dollars)
})
