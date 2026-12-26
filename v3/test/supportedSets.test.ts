import assert from 'node:assert/strict'
import { test } from 'node:test'
import { limitsOf } from '../src/project/assumptions.ts'
import { newProject } from '../src/project/create.ts'
import { addTen, applySupportedSet, SUPPORTED_SETS, supportedSet, TEN } from '../src/project/supportedSets.ts'

test('a project starts with the usual densities, and choosing a set replaces them all', () => {
  const project = newProject()
  assert.equal(supportedSet(project.study)?.id, 'usual')
  const before = limitsOf(project.study)
  for (const set of SUPPORTED_SETS) {
    applySupportedSet(project, set)
    assert.equal(supportedSet(project.study)?.id, set.id)
    assert.deepEqual(project.study.tenMinute, set.ten ? { homes: set.ten[0], jobs: set.ten[1] } : undefined)
  }
  applySupportedSet(project, SUPPORTED_SETS[0]!)
  assert.deepEqual([limitsOf(project.study), project.study.assumptions], [before, newProject().study.assumptions])
})
test('the 10-minute tier can be added alone', () => {
  const project = newProject()
  addTen(project)
  assert.deepEqual([supportedSet(project.study)?.id, project.study.tenMinute], ['usualTen', { homes: TEN[0], jobs: TEN[1] }])
  project.study.tenMinute = { homes: 22, jobs: 25 }
  assert.equal(supportedSet(project.study), null)
})
test('every set asks for more people the more often transit runs', () => {
  for (const { ten, fifteen, thirty, sixty } of SUPPORTED_SETS) for (const i of [0, 1]) {
    const row = [sixty, thirty, fifteen, ...(ten ? [ten] : [])].map((pair) => pair[i as 0 | 1])
    assert.deepEqual(row, [...row].sort((a, b) => a - b))
  }
})
