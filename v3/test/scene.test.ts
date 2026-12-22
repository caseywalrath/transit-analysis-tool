import assert from 'node:assert/strict'
import { test } from 'node:test'
import { nextOf } from '../src/map/pick.ts'
import { buildGlow, buildScene } from '../src/map/scene.ts'
import { changes } from '../src/map/sources.ts'
import { setHidden } from '../src/project/arrange.ts'
import { createProjectStore } from '../src/project/store.ts'
import { sampleProject } from './fixtures/sample.ts'

const keys = (items: readonly { properties: { key: string } }[]) => items.map(({ properties }) => properties.key).sort()

test('the map draws every feature once and each transit route once along its drawing', () => {
  const scene = buildScene(sampleProject())
  assert.deepEqual(keys(scene.polygons), ['downtown'])
  assert.deepEqual(keys(scene.lines), ['r0|broadway-path', 'r15|colfax-path', 'trail'])
  assert.deepEqual(keys(scene.points), ['note-point', 's-alameda', 's-broadway', 's-federal', 's-york', 'site'])
  assert.deepEqual(keys(scene.texts), ['label'])
  assert.equal(scene.lines.find(({ properties }) => properties.key === 'r15|colfax-path')!.properties.color, '#1f6fb2')
})

test('what is higher in the list is drawn on top', () => {
  const { lines } = buildScene(sampleProject())
  const sort = (owner: string) => lines.find(({ properties }) => properties.owner === owner)!.properties.sort as number
  assert.ok(sort('r15') > sort('r0'))
  assert.ok(sort('r0') > sort('trail'))
})

test('hiding a transit route hides the stops only it uses, and hiding a group hides its members', () => {
  const store = createProjectStore(sampleProject())
  store.edit('Hide', (draft) => setHidden(draft, ['r15'], true))
  let scene = buildScene(store.get())
  assert.deepEqual(keys(scene.points), ['note-point', 's-alameda', 's-broadway', 'site'])
  assert.equal(scene.of.has('r15'), false)
  store.edit('Hide', (draft) => setHidden(draft, ['ideas'], true))
  scene = buildScene(store.get())
  assert.deepEqual(keys(scene.points), ['s-alameda', 's-broadway', 'site'])
  assert.deepEqual(keys(scene.lines), ['r0|broadway-path'])
})

test('an edit sends only what it changed', () => {
  const store = createProjectStore(sampleProject())
  const before = buildScene(store.get())
  const shown = changes(new Map(), before.lines).now
  store.edit('Color', (draft) => { draft.transitRoutes.r15!.color = '#000000' })
  const after = buildScene(store.get())
  assert.deepEqual(keys(changes(shown, after.lines).add), ['r15|colfax-path'])
  assert.deepEqual(changes(shown, after.lines).remove, [])
  assert.equal(after.points[0], before.points[0])
  store.edit('Delete', (draft) => { delete draft.features.trail })
  assert.deepEqual(changes(shown, buildScene(store.get()).lines).remove, ['trail'])
})

test('the study area has no fill', () => {
  const project = sampleProject()
  const fill = (areaId: string | null) => buildScene({ ...project, study: { ...project.study, areaId } }).polygons[0]!.properties.fill
  assert.ok(Number(fill(null)) > 0)
  assert.equal(fill('downtown'), 0)
})

test('selected things glow strongly, the hovered one or its group faintly', () => {
  const project = sampleProject()
  const glow = buildGlow(project, buildScene(project), ['r15'], 'ideas')
  assert.deepEqual(glow.map(({ properties }) => [properties.owner, properties.strong]), [['r15', true], ['note-point', false], ['trail', false]])
  assert.deepEqual(buildGlow(project, buildScene(project), ['gone'], null), [])
})

test('clicking the same spot again takes the next thing there', () => {
  assert.equal(nextOf(['a', 'b'], undefined, false), 'a')
  assert.equal(nextOf(['a', 'b'], 'a', true), 'b')
  assert.equal(nextOf(['a', 'b'], 'b', true), 'a')
  assert.equal(nextOf(['a', 'b'], 'a', false), 'a')
  assert.equal(nextOf(['a', 'b'], 'other', true), 'a')
  assert.equal(nextOf([], 'a', true), null)
})
