import assert from 'node:assert/strict'
import { test } from 'node:test'
import { leastOf, oftenAt, oftenOf, togetherOf } from '../src/engines/often.ts'
import type { Band } from '../src/engines/schedule.ts'
import { closePairs, everyAt, stopRows, type TransitLine } from '../src/engines/transitLines.ts'

const PARTS = [0, 360, 540, 900, 1080, 1260]
const band = (from: number, to: number, everyMin: number): Band => ({ from, to, everyMin })
const line = (stops: string, bands: Band[], more: Partial<TransitLine> = {}): TransitLine => ({ route: 'a', way: '0', stops: [...stops], bands, ...more })

test('a frequency lasts an hour and has three trips; otherwise there is none', () => {
  assert.equal(oftenOf([band(360, 540, 10), band(540, 1080, 30)]), 10)
  assert.equal(oftenOf([band(900, 915, 5), band(360, 900, 30)]), 30, 'three trips in a quarter of an hour, after school')
  assert.equal(oftenOf([band(360, 480, 60)]), 60, 'two trips an hour apart are better than nothing')
  assert.equal(oftenOf([band(900, 915, 5)]), Infinity)
  assert.equal(oftenOf([band(360, 1260, 15.3)]), 15, 'to the minute')
  assert.equal(oftenOf([]), null)
  assert.deepEqual([leastOf([20, Infinity, 12]), leastOf([Infinity]), leastOf([])], [12, null, null])
})
test('a timetable that is a little uneven runs as often as it is meant to', () => {
  const starts = [0, 14, 30, 44, 60, 77, 90, 104, 120, 134, 151, 164, 180].map((minutes) => 400 + minutes)
  assert.deepEqual([...oftenAt([line('a', [band(400, 585, 15.4)], { starts })], [0])], [['a', 15]])
  assert.deepEqual([...oftenAt([line('a', [band(400, 585, 15.4)], { starts }), line('a', [band(407, 592, 15.4)], { starts: starts.map((minutes) => minutes + 7) })], [0])], [['a', 7]])
})
test('branches come more often where they share stops', () => {
  const lines = [line('abc', [band(360, 1080, 20)]), line('abd', [band(370, 1090, 20)])]
  assert.deepEqual([...oftenAt(lines, PARTS)].map(([stop, every]) => stop + every), ['a10', 'b10', 'c20', 'd20'])
  assert.deepEqual(togetherOf(lines, PARTS).map(({ from, everyMin }) => [from, everyMin]), [[360, 10]])
})
test('trips that start in different places count by when they reach a stop', () => {
  // The second starts ten minutes along the first and leaves with it, so at b there is one every ten minutes. Leaving together from the same place is one chance to ride.
  const [whole, short] = [line('abcd', [band(360, 1080, 20)], { after: [0, 10, 20, 30] }), line('bcd', [band(380, 1080, 20)], { after: [0, 10, 20] })]
  assert.deepEqual([oftenAt([whole, short], PARTS).get('b'), oftenAt([{ ...whole, after: undefined }, { ...short, after: undefined }], PARTS).get('b')], [10, 20])
})
test('the direction with more trips counts, and transit routes never add up', () => {
  const lines = [line('ab', [band(360, 1080, 30)]), line('ba', [band(360, 1080, 15)], { way: '1' }), line('ab', [band(360, 1080, 12)], { route: 'b' })]
  assert.deepEqual([...everyAt(lines.slice(0, 2), PARTS)], [['a', 15], ['b', 15]])
  const { stops, spacing } = stopRows(lines, { parts: PARTS, closeFt: 600, feet: () => 1000, isStation: () => false })
  assert.deepEqual(stops.map(({ id, every, routes, trips }) => [id, every, routes, trips]), [['a', 12, ['a', 'b'], 24 + 60], ['b', 12, ['a', 'b'], 48]])
  assert.equal(spacing, 1000)
})
test('a stop says how far the ones before and after it are, on each transit route', () => {
  const at: Record<string, number> = { a: 0, b: 400, c: 1000, d: 3000 }
  const options = { parts: PARTS, closeFt: 100, feet: (x: string, y: string) => Math.abs(at[x]! - at[y]!), isStation: () => false }
  const lines = [line('abc', [band(360, 1080, 15)]), line('abd', [band(360, 1080, 60)]), line('cb', [band(360, 1080, 30)], { route: 'b' })]
  const { stops } = stopRows(lines, options)
  const of = (id: string) => { const { routes, apart } = stops.find((one) => one.id === id)!; return Object.fromEntries(routes.map((route, i) => [route, apart[i]])) }
  assert.deepEqual([of('a'), of('b'), of('c'), of('d')], [{ a: [null, 400] }, { a: [400, 600], b: [600, null] }, { a: [600, null], b: [null, 600] }, { a: [2600, null] }])
  // At its end, the way back says how far the next stop is.
  const both = stopRows([line('ab', [band(360, 1080, 15)]), line('ba', [band(360, 1080, 15)], { way: '1' })], options).stops
  assert.deepEqual(both.map(({ apart }) => apart[0]), [[400, 400], [400, 400]])
})
test('of two stops close together one could go: never the end, a station, or both', () => {
  const at: Record<string, number> = { a: 0, b: 400, c: 700, d: 2000 }
  const options = { maxFt: 600, feet: (x: string, y: string) => Math.abs(at[x]! - at[y]!), tripsAt: (id: string) => (id === 'c' ? 5 : 10), isStation: () => false }
  assert.deepEqual([...closePairs([[...'abcd'], [...'dcba']], options)], [['b', { into: 'a', feet: 400 }], ['c', { into: 'b', feet: 300 }]])
  assert.deepEqual([...closePairs([[...'abcd'], [...'dcba']], { ...options, isStation: (id) => id === 'b' })], [])
  assert.deepEqual([...closePairs([[...'xbcy'], [...'ycbx']], { ...options, feet: (x, y) => (x + y === 'bc' || x + y === 'cb' ? 300 : 2000), tripsAt: () => 10 })], [['c', { into: 'b', feet: 300 }]])
})
