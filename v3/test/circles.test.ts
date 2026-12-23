import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaSqMi, circle } from '../src/engines/areas.ts'
import { pointInRing } from '../src/engines/boxHits.ts'
import { followCircles, joinCircles, type Circle } from '../src/engines/circles.ts'
import { joinAreas } from '../src/engines/clip.ts'
import type { LngLat } from '../src/engines/paths.ts'

const inside = (parts: LngLat[][][], at: LngLat) => parts.some(([outer, ...holes]) => pointInRing(at, outer!) && !holes.some((hole) => pointInRing(at, hole)))
let x = 11
const next = () => (x = (x * 48271) % 2147483647) / 2147483647

/** The same area as joining them as polygons, everywhere. */
function compare(circles: Circle[]) {
  // Joining polygons takes over when an outline cannot be followed, which must not be needed.
  const [mine, slow] = [followCircles(circles)!, joinAreas(circles.map(({ at, miles }) => [circle(at, miles)]))]
  const [a, b] = [areaSqMi(mine), areaSqMi(slow)]
  assert.ok(Math.abs(a - b) <= 0.004 * b, `${a} and ${b} square miles`)
  let differ = 0
  for (let i = 0; i < 400; i++) {
    const at: LngLat = [-105 + next() * 0.1, 39.7 + next() * 0.1]
    if (inside(mine, at) !== inside(slow, at)) differ++
  }
  assert.ok(differ <= 6, `${differ} of 400 places differ`)
}

test('joined circles cover what the circles do', () => {
  for (const count of [1, 2, 5, 30, 120, 300]) compare(Array.from({ length: count }, () => ({ at: [-105 + next() * 0.1, 39.7 + next() * 0.1], miles: next() < 0.5 ? 0.25 : 0.5 })))
})
test('stops in a grid, across the street from each other, and in one place twice', () => {
  const grid = Array.from({ length: 144 }, (_, i): Circle => ({ at: [-105 + (i % 12) * 0.005, 39.7 + Math.floor(i / 12) * 0.004], miles: 0.25 }))
  compare(grid)
  compare(grid.flatMap(({ at: [lng, lat], miles }): Circle[] => [{ at: [lng, lat], miles }, { at: [lng + 0.0002, lat], miles }, { at: [lng, lat], miles: 0.1 }]))
})
test('a ring of circles leaves a hole', () => {
  const ring = Array.from({ length: 24 }, (_, i): Circle => ({ at: [-105 + 0.02 * Math.cos((i * Math.PI) / 12), 39.7 + 0.016 * Math.sin((i * Math.PI) / 12)], miles: 0.25 }))
  const joined = joinCircles(ring)
  assert.deepEqual(joined.map((rings) => rings.length), [2])
  assert.equal(inside(joined, [-105, 39.7]), false)
  compare(ring)
})
test('none, and one', () => {
  assert.deepEqual(joinCircles([]), [])
  assert.equal(joinCircles([{ at: [-105, 39.7], miles: 1 }]).length, 1)
})
