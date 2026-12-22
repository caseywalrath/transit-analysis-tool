import assert from 'node:assert/strict'
import { test } from 'node:test'
import { checkGolden } from './golden.ts'
import { describe, distinctValues, matches, normalize, textOf, toExpression } from '../src/engines/gpkgFilter.ts'

test('a null condition and an "is one of" list with no items are both dropped', () => {
  // Hand-worked: the null entry is not an object, and ' , ' has no items once split, so no
  // condition survives and the filter is inactive.
  assert.equal(normalize({ conditions: [null, { field: 'a', op: 'in', value: ' , ' }] }), null)
})

test('a column named constructor reads as missing on a row without it', () => {
  // Hand-worked: only own properties count, so the row has no constructor value and "is blank" holds.
  assert.equal(matches({}, { conditions: [{ field: 'constructor', op: 'blank' }] }), true)
})

await checkGolden('gpkg-filter', {
  'GpkgFilter.normalize': normalize,
  'GpkgFilter.textOf': textOf,
  'GpkgFilter.matches': matches,
  'GpkgFilter.toExpression': toExpression,
  'GpkgFilter.describe': describe,
  'GpkgFilter.distinctValues': distinctValues
})
