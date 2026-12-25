import assert from 'node:assert/strict'
import test from 'node:test'
import { areasInside, censusInside, cutHexagons, groupedByArea, overlapsOf, sharedLand } from '../src/data/geography.ts'
import type { LivingBlock } from '../src/data/living.ts'
import { areaSqMi } from '../src/engines/areas.ts'
import { HEXAGON_ACRES, hexagonAt, middleOf, ringOf } from '../src/engines/hexagons.ts'
import { accessDistribution, togetherIn } from '../src/project/geography.ts'
import type { Parts } from '../src/project/types.ts'

const square = (left: number, right: number): Parts => [[[[left, 0], [right, 0], [right, 1], [left, 1], [left, 0]]]]
const block = (geoid: string, lng: number) => ({ geoid, at: [lng, 0.5] }) as LivingBlock
test('polygons that overlap keep all of their own land and people', async () => {
  const areas = areasInside(square(0, 2), [{ name: 'First', parts: square(0, 1) }, { name: 'Next', parts: square(0.5, 3) }])
  assert.ok(Math.abs(areas[1]!.acres / areas[0]!.acres - 1.5) < 1e-6, 'the boundary cuts only the second one')
  const [a, both, b] = [block('a', 0.25), block('both', 0.75), block('b', 1.5)]
  const grouped = groupedByArea(areas, [a, both, b], false)
  assert.deepEqual([...grouped.values()], [[a, both], [both, b]])
  assert.deepEqual(overlapsOf(grouped), [{ ids: [0, 1], blocks: [both] }])
  const shared = await sharedLand(areas, async () => {})
  assert.deepEqual(shared.map(({ ids }) => ids), [[0, 1]])
  assert.ok(Math.abs(areaSqMi(shared[0]!.parts) * 640 / areas[0]!.acres - 0.5) < 1e-6)
  assert.deepEqual(areasInside([], [{ name: 'Empty', parts: square(0, 1) }]), {})
})
test('land that three polygons share is found once, and an area inside another stays', async () => {
  const areas = areasInside(square(0, 3), [{ name: 'All', parts: square(0, 3) }, { name: 'Left', parts: square(0, 2) }, { name: 'Middle', parts: square(1, 2) }])
  assert.equal(Object.keys(areas).length, 3)
  const shared = await sharedLand(areas, async () => {})
  assert.deepEqual(shared.map(({ ids }) => ids.join()).sort(), ['0,1', '0,1,2'])
})
test('census areas at the edge are cut, and known whole', () => {
  const { areas, wholes } = censusInside(square(0, 1.5), [{ name: '8', parts: square(0, 1) }, { name: '9', parts: square(1, 2) }], false)
  assert.ok(Math.abs(areas[9]!.acres / areas[8]!.acres - 0.5) < 1e-6)
  assert.deepEqual([...wholes.keys()], [9])
  const all = censusInside(square(0, 1.5), [{ name: '9', parts: square(1, 2) }], true)
  assert.equal(all.wholes.size, 0)
})
test('a point on the edge between two census areas counts once', () => {
  const { areas } = censusInside(square(0, 2), [{ name: '8', parts: square(0, 1) }, { name: '9', parts: square(1, 2) }], false)
  assert.equal([...groupedByArea(areas, [block('edge', 1)], true).values()].flat().length, 1)
})
test('hexagons at the edge are cut to the boundary, and others are not', async () => {
  const boundary: Parts = [[[[0, 0], [0.05, 0], [0.05, 0.05], [0, 0.05], [0, 0]]]]
  const [edge, inner] = [hexagonAt([0, 0], [0.0001, 0.025]), hexagonAt([0, 0], [0.025, 0.025])]
  const cuts = await cutHexagons(boundary, [0, 0], [edge, inner], undefined, async () => {})
  assert.deepEqual(Object.keys(cuts), [String(edge)])
  assert.ok(cuts[edge]!.acres > 0 && cuts[edge]!.acres < HEXAGON_ACRES)
})
test('whoever is in several areas counts once in what they come to', () => {
  const rows = [{ id: 1, residents: 100 }, { id: 2, residents: 80 }, { id: 3, residents: 50 }]
  const overlaps = [{ ids: [1, 2], figures: { residents: 30 } }, { ids: [1, 2, 3], figures: { residents: 10 } }]
  const sum = (some: typeof rows) => togetherIn(some, overlaps, ({ residents }) => residents)
  assert.equal(sum(rows), 230 - 30 - 2 * 10)
  assert.equal(sum(rows.slice(1)), 130 - 10)
  assert.equal(sum(rows.slice(0, 1)), 100)
  const spread = accessDistribution([{ id: 1, residents: 60, value: 10 }, { id: 2, residents: 60, value: 30 }], false, [{ ids: [1, 2], figures: { residents: 20 } }])
  assert.deepEqual(spread, { residents: 100, bestTenth: 10, median: 10, nineTenths: 30 })
})
test('grid sizes keep centers and boundaries consistent', () => {
  for (const size of [96, 192, 320]) {
    const id = hexagonAt([0, 0], [0.1, 0.1], size)
    assert.equal(hexagonAt([0, 0], middleOf([0, 0], id, size), size), id)
    assert.equal(ringOf([0, 0], id, size).length, 7)
  }
})
