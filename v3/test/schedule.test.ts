import assert from 'node:assert/strict'
import { test } from 'node:test'
import { addBand, bandsOn, bestEvery, moveEdge, removeBand, setEvery, splitBand, tripsIn, tripsOn, type Band } from '../src/engines/schedule.ts'

const band = (from: number, to: number, everyMin = 15): Band => ({ from: from * 60, to: to * 60, everyMin })
const day = [band(6, 9), band(9, 15, 30), band(16, 19)]

test('trips and the best frequency', () => {
  assert.equal(tripsIn(band(6, 9)), 12)
  // The last departure is at 7:50, before the end.
  assert.equal(tripsIn({ from: 360, to: 480, everyMin: 22 }), 6)
  assert.equal(tripsIn({ from: 1320, to: 1560, everyMin: 30 }), 8)
  assert.equal(tripsIn({ from: 360, to: 360, everyMin: 15 }), 0)
  assert.equal(tripsIn({ from: 360, to: 480, everyMin: 0 }), 0)
  assert.equal(tripsOn(day), 36)
  assert.equal(bestEvery(day), 15)
  assert.equal(bestEvery([]), null)
})
test('Sunday can follow Saturday', () => {
  const schedule = { weekday: day, saturday: [band(8, 20)], sunday: 'saturday' as const }
  assert.deepEqual(bandsOn(schedule, 'sunday'), [band(8, 20)])
  assert.deepEqual(bandsOn({ ...schedule, saturday: 'none' }, 'sunday'), [])
})
test('moving an edge takes time from a period that touches it', () => {
  assert.deepEqual(moveEdge(day, 0, 'to', 607), [band(6, 10), band(10, 15, 30), band(16, 19)])
  assert.deepEqual(moveEdge(day, 1, 'from', 480), [band(6, 8), band(8, 15, 30), band(16, 19)])
  // The neighbor keeps at least one step.
  assert.deepEqual(moveEdge(day, 0, 'to', 1200)[1], { from: 885, to: 900, everyMin: 30 })
})
test('moving an edge stops at a period that does not touch it, and at the ends of the day', () => {
  assert.deepEqual(moveEdge(day, 1, 'to', 1100)[1], band(9, 16, 30))
  assert.deepEqual(moveEdge(day, 2, 'from', 0)[2], band(15, 19))
  assert.deepEqual(moveEdge(day, 0, 'from', 0)[0], band(3, 9))
  assert.deepEqual(moveEdge(day, 2, 'to', 5000)[2], band(16, 27))
  assert.deepEqual(moveEdge(day, 2, 'to', 0)[2], { from: 960, to: 975, everyMin: 15 })
})
test('adding fills the free time', () => {
  assert.deepEqual(addBand(day, 15.5 * 60), [...day.slice(0, 2), band(15, 16, 30), day[2]])
  assert.deepEqual(addBand(day, 4 * 60)[0], band(3, 6))
  assert.deepEqual(addBand(day, 22 * 60)[3], band(19, 27))
  assert.deepEqual(addBand([], 600), [band(3, 27, 30)])
  assert.deepEqual(addBand(day, 7 * 60), day)
})
test('splitting, removing and setting a frequency', () => {
  assert.deepEqual(splitBand(day, 1), [day[0], band(9, 12, 30), band(12, 15, 30), day[2]])
  assert.deepEqual(splitBand(day, 0, 370)[0], { from: 360, to: 375, everyMin: 15 })
  assert.deepEqual(splitBand([{ from: 360, to: 375, everyMin: 15 }], 0).length, 1)
  assert.deepEqual(removeBand(day, 1), [day[0], day[2]])
  assert.equal(setEvery(day, 0, 0)[0]!.everyMin, 1)
  assert.equal(setEvery(day, 0, 7.5)[0]!.everyMin, 7.5)
})
