import assert from 'node:assert/strict'
import { test } from 'node:test'
import { readNumber, showNumber, stepNumber, typedNumber } from '../src/ui/controls/number.ts'
import { place } from '../src/ui/controls/placement.ts'
import { nextIndex } from '../src/ui/controls/roving.ts'

test('reads typed numbers', () => {
  assert.equal(readNumber('1,234.5'), 1234.5)
  assert.equal(readNumber(' -3 '), -3)
  assert.equal(readNumber('.5'), 0.5)
  assert.equal(readNumber('5.'), 5)
  assert.equal(readNumber('1.256', { decimals: 2 }), 1.26)
})

test('refuses text that is not a whole number yet', () => {
  for (const text of ['-', '', '.', '1e', '1e3', 'abc', '1,2', '12,34', '0x10', 'Infinity']) assert.equal(readNumber(text), undefined, text)
})

test('keeps numbers inside the range and allows a blank only when optional', () => {
  assert.equal(readNumber('4', { min: 5 }), undefined)
  assert.equal(readNumber('6', { max: 5 }), undefined)
  assert.equal(readNumber('5', { min: 5, max: 5 }), 5)
  assert.equal(readNumber('  ', { optional: true }), null)
})

test('a number above the most counts as the most while typing', () => {
  assert.deepEqual(['1', '12', '120', '1200'].map((text) => typedNumber(text, { min: 1, max: 90 })), [1, 12, 90, 90])
  assert.equal(typedNumber('3', { min: 5, max: 90 }), undefined)
  assert.equal(typedNumber('', { max: -1, optional: true }), null)
  assert.equal(typedNumber('abc', { max: 90 }), undefined)
})

test('steps without rounding tails and stops at the ends', () => {
  assert.equal(stepNumber(0.2, 1, 0.1), 0.3)
  assert.equal(stepNumber(1.25, -1, 1), 0.25)
  assert.equal(stepNumber(60, 1, 1, { max: 60 }), 60)
  assert.equal(stepNumber(null, 1, 1, { min: 5 }), 5)
  assert.equal(stepNumber(null, -1), 0)
})

const view = { width: 1000, height: 600 }
const menu = { width: 200, height: 100 }

test('places a box below its anchor', () => {
  assert.deepEqual(place({ x: 50, y: 50, width: 80, height: 30 }, menu, view), { x: 50, y: 84 })
  assert.deepEqual(place({ x: 50, y: 50, width: 0, height: 0 }, menu, view), { x: 50, y: 50 })
})

test('flips up and back from the bottom right corner', () => {
  assert.deepEqual(place({ x: 960, y: 560, width: 30, height: 30 }, menu, view), { x: 790, y: 456 })
  assert.deepEqual(place({ x: 999, y: 599, width: 0, height: 0 }, menu, view), { x: 796, y: 496 })
})

test('keeps a box that fits neither way inside the window', () => {
  assert.deepEqual(place({ x: 10, y: 300, width: 30, height: 30 }, { width: 200, height: 500 }, view), { x: 10, y: 96 })
  assert.deepEqual(place({ x: 10, y: 300, width: 30, height: 30 }, { width: 200, height: 900 }, view), { x: 10, y: 4 })
})

test('moves through choices and wraps', () => {
  assert.equal(nextIndex('ArrowRight', 2, 3), 0)
  assert.equal(nextIndex('ArrowUp', 0, 3), 2)
  assert.equal(nextIndex('End', 0, 3), 2)
  assert.equal(nextIndex('a', 0, 3), null)
})

test('numbers show with thousands separators and no made-up places', () => {
  assert.deepEqual([showNumber(1234.5), showNumber(1234.5, 2), showNumber(0.25), showNumber(-1200), showNumber(12)], ['1,234.5', '1,234.50', '0.25', '-1,200', '12'])
  assert.equal(readNumber(showNumber(1234567.25)), 1234567.25)
})
