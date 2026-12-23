import assert from 'node:assert/strict'
import { test } from 'node:test'
import { breaksFor, classLabels, naturalBreaks } from '../src/engines/classBreaks.ts'

/** The same numbers every time, spread like jobs within reach: many small and a few very large. */
function longTail(count: number, seed = 7): number[] {
  let state = seed
  const next = () => (state = (state * 48271) % 2147483647) / 2147483647
  return Array.from({ length: count }, () => Math.round(Math.exp(6 + next() * 6)))
}
const leftWithin = (values: readonly number[], breaks: readonly number[]) => {
  const classes = [...breaks, Infinity].map((end, i) => values.filter((value) => value <= end && value > (breaks[i - 1] ?? -Infinity)))
  return classes.reduce((sum, own) => { const mean = own.reduce((a, b) => a + b, 0) / own.length; return sum + own.reduce((a, b) => a + (b - mean) ** 2, 0) }, 0)
}
const sizes = (values: readonly number[], breaks: readonly number[]) => [...breaks, Infinity].map((end, i) => values.filter((value) => value <= end && value > (breaks[i - 1] ?? -Infinity)).length)

test('natural breaks fall in the gaps', () => {
  assert.deepEqual(naturalBreaks([1, 2, 3, 100, 101, 102, 900, 901], 3), [3, 102])
  assert.deepEqual(naturalBreaks([5, 5, 5], 5), [])
  assert.deepEqual(naturalBreaks([], 5), [])
  assert.deepEqual(naturalBreaks([1, 2], 5), [1])
})
test('no other breaks leave less difference within classes', () => {
  for (const seed of [3, 11, 29]) {
    const values = longTail(14, seed)
    const own = [...new Set(values)].sort((a, b) => a - b)
    let least = Infinity
    for (let a = 0; a < own.length - 3; a++) for (let b = a + 1; b < own.length - 2; b++) for (let c = b + 1; c < own.length - 1; c++) least = Math.min(least, leftWithin(values, [own[a]!, own[b]!, own[c]!]))
    assert.ok(leftWithin(values, naturalBreaks(values, 4)) <= least * (1 + 1e-9))
  }
})
test('a value that many share weighs as many times', () => {
  const values = [...Array<number>(50).fill(10), 11, 12, 13, 14, 15]
  assert.deepEqual(naturalBreaks(values, 2), [11])
})
test('they are put at round numbers, with something in every class', () => {
  const values = longTail(2000)
  const breaks = breaksFor(values, 'natural')
  assert.equal(breaks.length, 4)
  for (const end of breaks) assert.ok(Number(end.toPrecision(2)) === end, breaks.join())
  assert.ok(sizes(values, breaks).every(Boolean))
  assert.ok(leftWithin(values, breaks) - leftWithin(values, naturalBreaks(values, 5)) <= 0.05 * leftWithin(values, []))
  // Close together, they need more digits: years as well as shares.
  const years = breaksFor(Array.from({ length: 60 }, (_, i) => 1961 + i), 'natural')
  assert.ok(years.every((year, i) => year > 1961 && year < 2020 && (!i || year > years[i - 1]!)), years.join())
})
test('below zero they round the same way', () => {
  const values = [-90, -85, -80, -20, -15, 0, 5, 40, 45]
  const breaks = breaksFor(values, 'natural', 3)
  assert.equal(breaks.length, 2)
  assert.ok(sizes(values, breaks).every(Boolean), breaks.join())
})
test('quantiles hold as many each, equal intervals are as wide each', () => {
  const values = longTail(1000)
  const quantile = sizes(values, breaksFor(values, 'quantile', 4))
  assert.ok(Math.max(...quantile) - Math.min(...quantile) < 20, quantile.join())
  assert.deepEqual(breaksFor([0, 1, 2, 3, 100], 'equal', 4), [25, 50, 75])
})
test('no class is over the highest value, though most have it', () => {
  const values = [...Array<number>(90).fill(100), 10, 20, 30, 40, 50, 60]
  for (const method of ['natural', 'quantile', 'equal'] as const) {
    const breaks = breaksFor(values, method)
    assert.ok(breaks.length && breaks.every((end) => end < 100), `${method}: ${breaks.join()}`)
  }
})
test('there are never more classes than values, and each of a few is named by itself', () => {
  assert.deepEqual(breaksFor([2, 2, 4, 9], 'natural'), [2, 4])
  assert.deepEqual(breaksFor([1234.5678, 1236.1, 5000.123], 'natural'), [1235, 1240])
  assert.deepEqual(classLabels([2, 4], [2, 2, 4, 9], String), ['2', '4', '9'])
  assert.deepEqual(classLabels([], [7, 7], String), ['7'])
  assert.deepEqual(classLabels([], [], String), [])
  assert.deepEqual(classLabels([10, 20], [1, 12, 13, 40], String), ['Up to 10', '10–20', 'Over 20'])
})
test('a hundred thousand values take a moment at most', () => {
  const values = Array.from({ length: 100_000 }, (_, i) => i + (i % 7) / 10)
  const begun = performance.now()
  assert.equal(breaksFor(values, 'natural', 7).length, 6)
  assert.ok(performance.now() - begun < 3000)
})
