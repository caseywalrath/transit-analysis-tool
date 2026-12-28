// Which legends show, and what a click or a box on a result chooses.
import './fixtures/fakeDb.ts'
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { geometryHits, normRect } from '../src/engines/boxHits.ts'
import { canOpenLegends, legendsOpen } from '../src/legendState.ts'
import { measured } from '../src/format.ts'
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

test('a legend can be opened while it is not on the map', () => {
  const own = project()
  // Before anything is selected, the highest one shows.
  assert.equal(canOpenLegends(['a'], own), false)
  assert.equal(canOpenLegends(['b'], own), true)
  assert.equal(canOpenLegends(['a', 'b'], own), true)
  own.layers.b!.keepsLegend = true
  assert.equal(canOpenLegends(['b'], own), false)
  // What is hidden has none.
  own.layers.c!.hidden = true
  assert.equal(canOpenLegends(['c'], own), false)
})

test('a measured length stays in its unit, however short', () => {
  assert.deepEqual([0.02, 0.4, 12.34].map((length) => measured(length, 'miles')), ['0.020 mi', '0.40 mi', '12.3 mi'])
  assert.deepEqual([0.02, 0.4, 12.34].map((length) => measured(length, 'feet')), ['106 ft', '2,112 ft', '65,155 ft'])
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
