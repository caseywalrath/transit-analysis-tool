import assert from 'node:assert/strict'
import { test } from 'node:test'
import { alongMi, distFt, distMi, lengthMi, nearestOnSegment } from '../src/engines/paths.ts'
import type { LngLat } from '../src/engines/paths.ts'

const L: LngLat[] = [[-104.8, 38.8], [-104.79, 38.8], [-104.79, 38.81]]
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-9, `expected ${expected}, got ${actual}`)

test('paths: one degree of latitude', () => {
  // 2 x pi x 3958.7613 / 360
  close(distMi([-104.8, 38], [-104.8, 39]), 69.093418985531)
  close(distFt([-104.8, 38], [-104.8, 39]), 69.093418985531 * 5280)
})

test('paths: length sums the segments', () => {
  close(lengthMi(L), distMi(L[0]!, L[1]!) + distMi(L[1]!, L[2]!))
  assert.equal(lengthMi([]), 0)
})

test('paths: distance along a line', () => {
  assert.equal(alongMi(L, { segIndex: 0, t: 0 }), 0)
  close(alongMi(L, { segIndex: 1, t: 0.5 }), distMi(L[0]!, L[1]!) + distMi(L[1]!, L[2]!) / 2)
})

test('paths: nearest point clamps to the segment and handles zero length', () => {
  close(nearestOnSegment([-104.795, 38.801], L[0]!, L[1]!).t, 0.5)
  assert.equal(nearestOnSegment([-104.81, 38.8], L[0]!, L[1]!).t, 0)
  const flat = nearestOnSegment([-104.8, 38.801], L[0]!, L[0]!)
  assert.equal(flat.t, 0)
  close(flat.distFt, distFt([-104.8, 38.801], L[0]!))
})
