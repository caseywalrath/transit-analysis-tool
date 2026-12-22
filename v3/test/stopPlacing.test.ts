import assert from 'node:assert/strict'
import { test } from 'node:test'
import { distFt, lengthMi, type LngLat } from '../src/engines/paths.ts'
import { along, crossings, placeStops, pointAlong, type Street } from '../src/engines/stopPlacing.ts'

// A grid: Colfax runs east at y = 0. Cross streets every 400 feet. Feet to degrees near Denver.
const LAT = 39.74
const at = (x: number, y: number): LngLat => [-105 + x / (364_829 * Math.cos((LAT * Math.PI) / 180)), LAT + y / 364_829]
const street = (name: string, ...points: [number, number][]): Street => ({ name, path: points.map(([x, y]) => at(x, y)) })
const colfax = [street('Colfax', [-2000, 0], [0, 0], [400, 0], [800, 0]), street('Colfax', [800, 0], [9000, 0])]
const crosses = Array.from({ length: 21 }, (_, i) => street(`${i}th`, [i * 400, -500], [i * 400, 0], [i * 400, 500]))
const path = [at(0, 0), at(3000, 0), at(8000, 0)]
const names = (found: { name: string | null }[]) => found.map(({ name }) => name)

test('cross streets are found in order, without the street being followed', () => {
  const found = crossings(path, [...crosses.toReversed(), ...colfax])
  assert.deepEqual(names(found), crosses.map(({ name }) => name))
  found.forEach(({ along: feet }, i) => assert.ok(Math.abs(feet - i * 400) < 5, `${i}: ${feet}`))
})
test('a divided street, and one that changes its name, is one crossing', () => {
  const divided = [street('Broadway', [1000, -500], [1000, 500]), street('Broadway', [1080, 500], [1080, -500]), street('North Lincoln', [2000, 0], [2000, 500]), street('South Lincoln', [2000, -500], [2000, 0])]
  assert.deepEqual(names(crossings(path, [...divided, ...colfax])), ['Broadway', 'North Lincoln'])
})
test('a street that only comes close, or runs beside, does not cross', () => {
  assert.deepEqual(crossings(path, [street('Alley', [1000, 40], [1000, 500]), street('Frontage', [0, 60], [8000, 60])]), [])
})
test('after a turn the street that was followed is not a crossing at the corner', () => {
  const turn = [at(0, 0), at(2000, 0), at(2000, 3000)]
  const found = crossings(turn, [street('Colfax', [-1000, 0], [2000, 0], [5000, 0]), street('5th', [2000, -900], [2000, 0], [2000, 4000]), street('16th', [0, 1000], [2000, 1000], [4000, 1000])])
  assert.deepEqual(names(found), ['16th'])
})
test('spacing puts stops at the cross streets nearest to even steps, and at both ends', () => {
  const found = crossings(path, [...crosses, ...colfax])
  const stops = placeStops(path, 1320, found)
  // 8,000 feet in six steps of 1,333.
  assert.deepEqual(names(stops), ['0th', '3th', '7th', '10th', '13th', '17th', '20th'])
  assert.ok(distFt(stops[0]!.at, path[0]!) < 1 && distFt(stops.at(-1)!.at, path.at(-1)!) < 1)
  assert.equal(placeStops(path, 'crossings', found).length, 21)
})
test('without streets stops are evenly spaced and have no names', () => {
  const stops = placeStops(path, 2640, [])
  assert.deepEqual(names(stops), [null, null, null, null])
  stops.forEach(({ along: feet }, i) => assert.ok(Math.abs(feet - lengthMi(path) * 5280 * i / 3) < 1))
  assert.equal(placeStops(path, 50_000, []).length, 2)
})
test('a loop has one stop where it starts', () => {
  const loop = [at(0, 0), at(2000, 0), at(2000, 2000), at(0, 2000), at(0, 0)]
  assert.equal(placeStops(loop, 2000, []).length, 4)
})
test('finding a place along a path', () => {
  assert.ok(distFt(pointAlong(path, 4000), at(4000, 0)) < 2)
  const { along: feet, away } = along(path, at(5000, 90))
  assert.ok(Math.abs(feet - 5000) < 3 && Math.abs(away - 90) < 1)
})
