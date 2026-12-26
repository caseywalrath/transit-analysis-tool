// Which legends show, and what a click or a box on a result chooses.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geometryHits, normRect } from '../src/engines/boxHits.ts'
import { legendsOpen } from '../src/legendState.ts'
import { deeper } from '../src/map/pick.ts'
import type { Layer, Project } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

const project = (): Project => {
  const made = sampleProject()
  for (const id of ['a', 'b', 'c']) made.layers[id] = { id, name: id, source: { kind: 'shapes', fileId: 'f', has: ['polygon'] } } as Layer
  return { ...made, order: ['a', 'b', 'c', ...made.order] }
}
const open = (own: Project, last: readonly string[] | null) => ['a', 'b', 'c'].filter(legendsOpen(own, last))

test('the legend of what was selected last shows, and those kept open', () => {
  const own = project()
  assert.deepEqual(open(own, null), ['a'])
  assert.deepEqual(open(own, ['b']), ['b'])
  assert.deepEqual(open(own, ['b', 'c']), ['b', 'c'])
  assert.deepEqual(open(own, []), [])
  own.layers.c!.keepsLegend = true
  assert.deepEqual(open(own, []), ['c'])
  assert.deepEqual(open(own, ['a']), ['a', 'c'])
  // A hidden one gives way to the highest that shows.
  own.layers.a!.hidden = true
  assert.deepEqual(open(own, ['a']).filter((id) => id !== 'a'), ['b', 'c'])
})

test('a click chooses the whole, then a unit, and that one again the whole', () => {
  assert.deepEqual(deeper(false, [], 4), [])
  assert.deepEqual(deeper(true, [], 4), [4])
  assert.deepEqual(deeper(true, [4], 7), [7])
  assert.deepEqual(deeper(true, [4], 4), [])
  assert.deepEqual(deeper(true, [4, 7], 4), [4])
})

test('an area is in a box once its middle is, a line once it touches it', () => {
  const box = normRect(0, 0, 10, 10)
  const same = (at: [number, number]) => at
  const square = (x: number) => ({ type: 'MultiPolygon', coordinates: [[[[x, 2], [x + 6, 2], [x + 6, 8], [x, 8], [x, 2]]]] })
  assert.deepEqual([6, 8].map((x) => geometryHits(square(x), same, box)), [true, false])
  assert.ok(geometryHits({ type: 'MultiLineString', coordinates: [[[20, 20], [30, 30]], [[-5, 5], [1, 5]]] }, same, box))
  assert.ok(!geometryHits({ type: 'Point', coordinates: [11, 5] }, same, box))
})
