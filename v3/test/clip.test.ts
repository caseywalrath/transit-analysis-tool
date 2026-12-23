import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaSqMi, circle } from '../src/engines/areas.ts'
import { beyond, rounded, without } from '../src/engines/clip.ts'
import type { LngLat } from '../src/engines/paths.ts'

const side = ([ax, ay]: LngLat, [bx, by]: LngLat, [px, py]: LngLat) => Math.sign((bx - ax) * (py - ay) - (by - ay) * (px - ax))
/** How often a ring crosses itself. */
const crossings = (ring: readonly LngLat[]) => {
  let found = 0
  for (let i = 1; i < ring.length; i++) for (let j = i + 2; j < ring.length; j++) {
    const [a, b, c, d] = [ring[i - 1]!, ring[i]!, ring[j - 1]!, ring[j]!]
    if ((i > 1 || j < ring.length - 1) && side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) found++
  }
  return found
}

test('what is left beside nearly the same area does not cross itself', () => {
  // Stops of two transit routes across a street from each other.
  const at = (i: number, off: number): LngLat => [-111.9 + off, 40.7 + i * 0.0031]
  let before = 0
  for (let i = 0; i < 60; i++) {
    const [one, other]: LngLat[][][][] = [[[circle(at(i, 0), 0.25)]], [[circle(at(i, i * 3e-6), 0.25 - i * 1e-5)]]]
    before += rounded(without(one!, other!)).flat().reduce((sum, ring) => sum + crossings(ring), 0)
    assert.equal(beyond(one!, other!).flat().reduce((sum, ring) => sum + crossings(ring), 0), 0, String(i))
  }
  assert.ok(before > 0)
})

test('what is not thin stays as it is', () => {
  const [one, other]: [LngLat[][][], LngLat[][][]] = [[[circle([-111.9, 40.7], 0.5)]], [[circle([-111.896, 40.7], 0.5)]]]
  const [exact, drawn] = [areaSqMi(without(one, other)), areaSqMi(beyond(one, other))]
  assert.ok(Math.abs(exact - drawn) < 1e-4, `${exact} ${drawn}`)
  assert.deepEqual(beyond(one, []), rounded(one))
  assert.deepEqual(beyond(one, one), [])
  // A real wedge has a sharp corner too.
  const wedge: LngLat[][][] = [[[[-111.9, 40.7], [-111.8, 40.7], [-111.8, 40.71], [-111.9, 40.7]]]]
  assert.deepEqual(beyond(wedge, []), wedge)
})
