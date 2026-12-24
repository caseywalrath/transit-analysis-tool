import assert from 'node:assert/strict'
import test from 'node:test'
import { partition } from '../src/data/geography.ts'
import { hexagonAt, middleOf, ringOf } from '../src/engines/hexagons.ts'
import type { Parts } from '../src/project/types.ts'

const square = (left: number, right: number): Parts => [[[[left, 0], [right, 0], [right, 1], [left, 1], [left, 0]]]]
test('custom areas share neither land nor acreage', () => {
  const areas = partition(square(0, 2), [{ name: 'First', parts: square(0, 1) }, { name: 'Next', parts: square(0.5, 3) }])
  assert.ok(Math.abs(areas[0]!.acres / areas[1]!.acres - 1) < 1e-6)
  assert.deepEqual(partition([], [{ name: 'Empty', parts: square(0, 1) }]), {})
})
test('grid sizes keep centers and boundaries consistent', () => {
  for (const size of [96, 192, 320]) {
    const id = hexagonAt([0, 0], [0.1, 0.1], size)
    assert.equal(hexagonAt([0, 0], middleOf([0, 0], id, size), size), id)
    assert.equal(ringOf([0, 0], id, size).length, 7)
  }
})
