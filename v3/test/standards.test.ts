import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classFor, missedBy, type Standard } from '../src/engines/standards.ts'
import { brokenLinks } from '../src/project/check.ts'
import { addStandards, judge, removeStandard, setStandard } from '../src/project/standards.ts'
import type { Project } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const standard = (every: number, more: Partial<Standard> = {}): Standard => ({ id: `s${every}`, name: `${every}`, every, from: 360, to: 1320, perHour: null, ...more })
const band = (from: number, to: number, everyMin: number) => ({ from, to, everyMin })

test('a transit route is in the class whose frequency it has at midday', () => {
  const standards = [standard(60), standard(15), standard(30)]
  const at = (everyMin: number) => classFor(standards, [band(360, 540, 5), band(540, 900, everyMin), band(900, 1320, 5)])?.id
  assert.deepEqual([10, 15, 16, 20, 30, 40, 90].map(at), ['s15', 's15', 's15', 's30', 's30', 's60', 's60'])
  // Without midday trips it is in the loosest one, and without any day in none.
  assert.equal(classFor(standards, [band(360, 540, 5)])?.id, 's60')
  assert.deepEqual([classFor(standards, []), classFor([], [band(360, 540, 5)])], [null, null])
})

test('a standard is missed by the frequency, the hours or the riders', () => {
  const missed = (bands: ReturnType<typeof band>[], more: { riders?: number } = {}, own: Partial<Standard> = {}) => missedBy(standard(15, own), { bands, hours: 100, ...more })
  assert.deepEqual(missed([band(360, 1321, 15)]), [])
  assert.deepEqual(missed([band(300, 1400, 16)]), [])
  // In the evening it runs half as often as it should.
  assert.deepEqual(missed([band(360, 1140, 15), band(1140, 1330, 30)]), ['Frequency'])
  // A few minutes of it do not count.
  assert.deepEqual(missed([band(360, 1300, 15), band(1300, 1400, 30)]), [])
  assert.deepEqual(missed([band(420, 1321, 15)]), ['Hours'])
  assert.deepEqual(missed([band(360, 1200, 15)]), ['Hours'])
  // Two peaks have nothing between them.
  assert.deepEqual(missed([band(360, 540, 15), band(900, 1321, 15)]), ['Frequency'])
  assert.deepEqual(missed([band(360, 1321, 15)], { riders: 2499 }, { perHour: 25 }), ['Riders'])
  assert.deepEqual(missed([band(360, 1321, 15)], { riders: 2500 }, { perHour: 25 }), [])
  // Nobody counted them.
  assert.deepEqual(missed([band(360, 1321, 15)], {}, { perHour: 25 }), [])
  assert.deepEqual(missed([]), [])
})

test('classes start as the usual ones, and a transit route can be put in another', () => {
  const project: Project = sampleProject()
  const day = { bands: [band(360, 1321, 15)], hours: 10 }
  assert.equal(judge(project, 'r15', day, 'bus'), null)
  addStandards(project)
  assert.deepEqual(project.study.standards!.map(({ name, every }) => [name, every]), [['Frequent', 15], ['Local', 30], ['Community', 60]])
  const [frequent, local] = project.study.standards!
  assert.equal(judge(project, 'r15', day, 'bus')!.standard.id, frequent!.id)
  setStandard(project, 'r15', local!.id)
  assert.deepEqual([judge(project, 'r15', day, 'bus')!.standard.id, judge(project, 'r0', day, 'bus')!.standard.id], [local!.id, frequent!.id])
  // One for other modes is passed over, unless someone chose it.
  frequent!.modes = ['brt']
  assert.deepEqual([judge(project, 'r0', day, 'bus')!.standard.id, judge(project, 'r0', day, 'brt')!.standard.id], [local!.id, frequent!.id])
  setStandard(project, 'r0', frequent!.id)
  assert.equal(judge(project, 'r0', day, 'bus')!.standard.id, frequent!.id)
  setStandard(project, 'r0', null)
  addStandards(project)
  assert.deepEqual(project.study.standards!.slice(3).map(({ name, every }) => [name, every]), [['Class 4', 60]])
  removeStandard(project, local!.id)
  assert.deepEqual([project.study.standards!.length, 'standard' in project.transitRoutes.r15!, brokenLinks(project)], [3, false, []])
  for (const { id } of [...project.study.standards!]) removeStandard(project, id)
  assert.equal('standards' in project.study, false)
})
