import assert from 'node:assert/strict'
import { test } from 'node:test'
import { produce } from 'immer'
import { duplicateItems } from '../src/project/duplicate.ts'
import type { Feature, Id, LngLat, Project } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const OFFSET: LngLat = [0.5, -0.25]
const duplicate = (ids: Id[], project: Project = sampleProject()) => {
  let made: Id[] = []
  const next = produce(project, (draft) => { made = duplicateItems(draft, ids, OFFSET) })
  return { next, made, before: project }
}
const above = (project: Project, original: Id) => project.order[project.order.indexOf(original) - 1]

test('points, text and polygons move; lines stay; each copy sits above its original in its group', () => {
  const { next, made, before } = duplicate(['site', 'trail', 'downtown', 'label'])
  const [site, trail, downtown, label] = made.map((id) => next.features[id]!) as [Feature, Feature, Feature, Feature]
  assert.deepEqual(made.map((id) => next.features[id]!.name), ['Union Station copy', 'Cherry Creek Trail copy', 'Downtown copy', 'Civic Center copy'])
  assert.ok(site.type === 'point' && label.type === 'text' && trail.type === 'line' && downtown.type === 'polygon')
  assert.deepEqual(site.at, [-105.0002 + 0.5, 39.7527 - 0.25])
  assert.deepEqual(label.at, [-104.9890 + 0.5, 39.7365 - 0.25])
  assert.deepEqual(downtown.parts[0]![0]![0], [-105.0080 + 0.5, 39.7560 - 0.25])
  assert.deepEqual(trail.path, (before.features.trail as typeof trail).path)
  assert.equal(trail.groupId, 'ideas')
  ;['site', 'trail', 'downtown', 'label'].forEach((id, i) => assert.equal(above(next, id), made[i]))
})

test('a taken name counts up', () => {
  const once = duplicate(['site'])
  const twice = duplicate(['site'], once.next)
  assert.equal(twice.next.features[twice.made[0]!]!.name, 'Union Station copy 2')
})

test('a transit route gets its own path and keeps its stops and number', () => {
  const { next, made, before } = duplicate(['r15'])
  const route = next.transitRoutes[made[0]!]!
  assert.equal(route.name, 'Colfax copy')
  assert.equal(route.number, '15')
  const paths = route.directions.map(({ patterns }) => patterns[0]!.path)
  assert.notEqual(paths[0]!.featureId, 'colfax-path')
  assert.equal(paths[0]!.featureId, paths[1]!.featureId)
  assert.deepEqual(paths.map((path) => path.reversed), [false, true])
  assert.deepEqual(route.directions[0]!.patterns[0]!.stopIds, before.transitRoutes.r15!.directions[0]!.patterns[0]!.stopIds)
  assert.notEqual(route.directions[0]!.patterns[0]!.id, 'r15-0')
  assert.equal(Object.keys(next.features).length, Object.keys(before.features).length + 1)
  assert.equal(above(next, 'r15'), made[0])
  assert.equal(above(next, 'colfax-path'), paths[0]!.featureId)
  assert.equal(next.features.label, before.features.label)
})
