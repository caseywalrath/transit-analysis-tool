import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Counts } from '../src/engines/people.ts'
import { newProject } from '../src/project/create.ts'
import { areaColumns, coverageFigures, notesOn, profileFigures, questionAbout, sizeFigures, type AreaRow } from '../src/ui/table/areaComparison.ts'
import { toCSV } from '../src/ui/table/tableModel.ts'

const row = (id: string, name: string, size: number, counts: Counts | null | undefined): AreaRow => ({ id, name, size, figures: sizeFigures(size, counts), status: notesOn(counts) })
const counts = (residents: number, jobs: number): Counts => ({ residents: { value: residents, years: [2020], areas: 1 }, jobs: { value: jobs, years: [2020], areas: 1 } })

test('Area export keeps row order, quotes names and distinguishes zero from missing data', () => {
  const one = row('1', 'City, west', 2, { ...counts(100, 0), jobs: { value: 0, years: [2020], areas: 1, problem: 'partial' } })
  const two = row('2', '=County', 0, null)
  assert.equal(toCSV(areaColumns('size', [two, one]), [two, one]).split('\r\n').slice(1).join('\n'),
    "'=County,\"Residents unavailable, Jobs unavailable\",0,,,,\n\"City, west\",Jobs incomplete,2,100,0,50,0\n")
})

test('Zero area has no density, pending rows are marked, and notes only have a column when there are some', () => {
  assert.equal(sizeFigures(0, counts(0, 0)).jobDensity, null)
  assert.equal(notesOn(undefined), 'Loading…')
  const [full, pending] = [row('1', 'A', 1, counts(5, 5)), row('2', 'B', 1, undefined)]
  const has = (rows: AreaRow[]) => areaColumns('size', rows).some(({ id }) => id === 'status')
  assert.deepEqual([has([full]), has([full, pending])], [false, true])
})

test('Coverage of an area is out of everyone in it, and frequent is every 15 minutes or better', () => {
  const figures = coverageFigures({ near: [counts(10, 0), counts(25, 10), counts(40, 10), counts(45, 10), counts(50, 20)], whole: counts(100, 40) })
  assert.deepEqual(figures, { nearResidents: 50, nearResidentsShare: 50, oftenResidentsShare: 25, nearJobs: 20, nearJobsShare: 50, oftenJobsShare: 25 })
})

test('A figure that the survey does not have stays empty', () => {
  assert.deepEqual([profileFigures({ total: { residents: { value: 3 } } }).residents, profileFigures({ total: {} }).income], [3, null])
})

test('Every area is asked the same question about itself', () => {
  const project = newProject()
  for (const id of ['a', 'b']) project.features[id] = { type: 'polygon', id, name: id, studyArea: true, parts: [[[[0, 0], [id === 'a' ? 1 : 2, 0], [1, 1], [0, 0]]]] }
  const [a, b] = ['a', 'b'].map((id) => questionAbout(project, 'areaProfile', id)) as { things: unknown; census: unknown }[]
  assert.notDeepEqual(a!.things, b!.things)
  assert.deepEqual(a!.census, b!.census)
})
