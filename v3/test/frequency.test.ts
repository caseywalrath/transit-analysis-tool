import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classOf, everyIn, togetherAt } from '../src/engines/frequency.ts'
import type { LngLat } from '../src/engines/paths.ts'
import { sharedStreets, type StreetRun } from '../src/engines/sharedStreets.ts'
import type { TransitLine } from '../src/engines/transitLines.ts'

const MIDDAY = { from: 540, to: 900 }
const each = (every: number, from = 360, to = 1320) => Array.from({ length: Math.ceil((to - from) / every) }, (_, i) => from + i * every)

test('a frequency over some hours is the time between trips, whether or not the hours divide evenly', () => {
  for (const every of [7, 10, 12, 15, 20, 25, 30, 45, 50, 60, 65]) for (const first of [361, 365, 371]) assert.ok(Math.abs(everyIn(each(every, first), MIDDAY)! - every) <= 1, `${every} ${everyIn(each(every, first), MIDDAY)}`)
  assert.equal(everyIn([], MIDDAY), null)
  assert.equal(everyIn(each(15, 360, 540), MIDDAY), null)
  // A little uneven is meant to be even.
  assert.equal(everyIn(each(15).map((time, i) => time + (i % 3) - 1), MIDDAY), 15)
})
test('trips in bunches, or for part of the hours only, are as infrequent as the wait for them', () => {
  assert.equal(everyIn([...each(30), ...each(30, 362)], MIDDAY), 26)
  assert.equal(everyIn([...each(30), ...each(30, 375)], MIDDAY), 15)
  assert.equal(everyIn([...each(30), ...each(30)], MIDDAY), 30)
  assert.ok(everyIn([600, 630, 660], MIDDAY)! > 200)
  assert.equal(everyIn([600], MIDDAY), 360)
})
test('classes are up to and including each limit', () => {
  assert.deepEqual([9, 10, 11, 15, 16, 30, 60, 61, Infinity].map(classOf), [0, 0, 1, 1, 2, 2, 3, 4, 4])
})

const PLACES: Record<string, LngLat> = { a: [0, 0], b: [0.01, 0], c: [0.02, 0], n: [0.01, 0.01], w: [-0.01, 0] }
const line = (route: string, stops: string[], starts: number[], way = '0'): TransitLine => ({ route, way, stops, bands: [{ from: starts[0]!, to: starts.at(-1)! + 1, everyMin: 30 }], starts, after: stops.map((_, i) => i * 5) })
const at = (stop: string) => PLACES[stop]
test('transit routes that leave a stop the same way count together there, and others do not', () => {
  const [one, two] = [line('1', ['a', 'b', 'c'], each(30)), line('2', ['b', 'c'], each(30, 380))]
  const found = togetherAt([one, two], { parts: [540, 900], hours: MIDDAY, at })
  assert.deepEqual([found.get('a'), found.get('b')], [30, 15])
  // North from the same stop.
  assert.equal(togetherAt([one, line('2', ['b', 'n'], each(30, 380))], { parts: [540], hours: MIDDAY, at }).get('b'), 30)
  // Both ways of one transit route.
  assert.equal(togetherAt([one, line('1', ['c', 'b', 'a'], each(30, 370), '1')], { parts: [540], hours: MIDDAY, at }).get('b'), 30)
  // Without hours, the best part of the day counts, and one with too few trips to have a frequency is still there.
  const any = togetherAt([one, line('3', ['w', 'a'], [400])], { parts: [0, 540, 900], hours: null, at })
  assert.deepEqual([any.get('b'), any.get('w')], [30, Infinity])
  assert.equal(togetherAt([line('3', ['w', 'a'], [400])], { parts: [540], hours: MIDDAY, at }).has('w'), false)
})

const run = (route: string, path: LngLat[], starts: number[], kind = 'bus', way = '0'): StreetRun => ({ route, way, kind, path, starts, minutes: 20 })
test('a street that transit routes share is drawn once, at the frequency they have together', async () => {
  const main: LngLat[] = [[0, 0], [0.05, 0]]
  const branch: LngLat[] = [[0, 0.0001], [0.025, 0.0001], [0.025, 0.02]]
  const back = [...main].reverse()
  const streets = await sharedStreets([run('1', main, each(30)), run('1', back, each(30), 'bus', '1'), run('2', branch, each(30, 375))], [MIDDAY])
  assert.deepEqual(streets.map(({ routes, every }) => [routes.join(), every]), [['1,2', 15], ['1', 30], ['2', 30]])
  const [shared, first, second] = streets.map(({ miles }) => miles)
  assert.ok(Math.abs(shared! - 0.025 * 69.1) < 0.1 && Math.abs(first! - 0.025 * 69.1) < 0.1 && Math.abs(second! - 0.02 * 69.1) < 0.1, `${shared} ${first} ${second}`)
  assert.ok(streets.every(({ paths }) => paths.length === 1))
  // Only what runs at that time, and a train by itself.
  assert.deepEqual((await sharedStreets([run('1', main, each(30, 360, 500)), run('R', main, each(10), 'rail'), run('2', main, each(60))], [MIDDAY])).map(({ routes, every }) => [routes.join(), every]), [['R', 10], ['2', 60]])
})
