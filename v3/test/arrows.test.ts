// Arrows between places: their ends lie inside the borders and apart from each other.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { arrowsBetween, DIRECTIONS, edgeOfParts, edgeOfSpots, spread, type Ended } from '../src/engines/arrows.ts'
import { distMi, MI_PER_DEG, type LngLat } from '../src/engines/paths.ts'

const at = (east: number, north: number): LngLat => [-105 + east / (MI_PER_DEG * Math.cos((40 * Math.PI) / 180)), 40 + north / MI_PER_DEG]
const box = (west: number, south: number, east: number, north: number) => [[[at(west, south), at(east, south), at(east, north), at(west, north), at(west, south)]]]
const arrowBetween = (from: Ended, to: Ended) => arrowsBetween([{ from, to }])[0]!
const flat = ([lng, lat]: LngLat) => [(lng + 105) * MI_PER_DEG * Math.cos((40 * Math.PI) / 180), (lat - 40) * MI_PER_DEG] as const

test('the edge of a place is where its farthest side is in each direction', () => {
  const edge = edgeOfParts(at(0, 0), box(-2, -1, 4, 3))
  assert.equal(edge.length, DIRECTIONS)
  assert.deepEqual([0, 6, 12, 18].map((i) => edge[i]), [3, 4, 1, 2])
  // Two parts, with nothing to the north or the south of the middle.
  assert.deepEqual([0, 6, 18].map((i) => edgeOfParts(at(0, 0), [...box(1, -1, 2, 1), ...box(-6, -1, -5, 1)])[i]), [0, 2, 6])
  assert.deepEqual([0, 6].map((i) => edgeOfSpots(at(0, 0), [at(0, 3), at(0, 1), at(5, 0)])[i]), [3, 5])
})
test('an arrow starts and ends inside both borders, on the way, and the way back lies beside it', () => {
  const place = (east: number) => ({ at: at(east, 0), edge: edgeOfParts(at(east, 0), box(east - 5, -5, east + 5, 5)) })
  const [one, other] = [place(0), place(20)]
  const [there, back] = [arrowBetween(one, other), arrowBetween(other, one)]
  const [[x1, y1], [x2, y2]] = [flat(there[0]!), flat(there.at(-1)!)]
  assert.ok(x1 > 2 && x1 < 5 && x2 > 15 && x2 < 18, `${x1} to ${x2}`)
  // To the right of the way: south while going east, and north on the way back.
  assert.ok(y1 < -0.2 && y2 < -0.2)
  assert.ok(flat(back[0]!)[1] > 0.2 && flat(back.at(-1)!)[1] > 0.2)
})
test('neighbors keep an arrow that is long enough to see, and a place without an edge has it in the middle', () => {
  const edge = Array<number>(DIRECTIONS).fill(6)
  const near = arrowBetween({ at: at(0, 0), edge }, { at: at(5, 0), edge })
  assert.ok(distMi(near[0]!, near.at(-1)!) >= 0.45 * 5)
  assert.ok(flat(near[0]!)[0] < flat(near.at(-1)!)[0])
  const plain = arrowBetween({ at: at(0, 0) }, { at: at(5, 0) })
  assert.deepEqual([plain[0], plain.at(-1)], [at(0, 0), at(5, 0)])
})
test('arrows of one place that come from the same direction end apart, and the others stay', () => {
  assert.deepEqual(spread([90, 200], 12), [90, 200])
  assert.deepEqual(spread([200, 202, 90], 12), [195, 207, 90])
  // Across north, in the order given.
  assert.deepEqual(spread([1, 359], 12), [6, 354])
  assert.deepEqual(spread([10, 10, 10], 10), [0, 10, 20])
  const middle = { at: at(0, 0), edge: Array<number>(DIRECTIONS).fill(5) }
  const tips = arrowsBetween([20, 21, 22].map((east) => ({ from: { at: at(east, 0) }, to: middle }))).map((path) => path.at(-1)!)
  assert.ok(distMi(tips[0]!, tips[1]!) > 0.5 && distMi(tips[1]!, tips[2]!) > 0.5)
})
