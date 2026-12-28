// How sure a census figure is, by the limits that the app gives in Method and sources.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { MOST, reliabilityOf } from '../src/engines/reliability.ts'

test('the standard error as a share of the figure says how reliable it is', () => {
  const at = (share: number) => reliabilityOf({ value: 1000, margin: 1000 * share * 1.645 })
  assert.deepEqual([at(0.05), at(0.119), at(0.121), at(0.399), at(0.401), at(2)], ['high', 'high', 'medium', 'medium', 'low', 'low'])
  assert.deepEqual(MOST, { high: 0.12, medium: 0.4 })
})
test('a figure without a margin, or of nothing, has no reliability', () => {
  assert.deepEqual([reliabilityOf({ value: 1000 }), reliabilityOf({ value: null, margin: 5 }), reliabilityOf({ value: 0, margin: 12 })], [null, null, null])
})
