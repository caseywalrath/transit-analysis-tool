// How much of the wait before the first ride counts.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { NO_LIMIT, ridesOf, USUAL_RIDING } from '../src/engines/byTransit.ts'
import { leavings, lookAhead, prepare, profile, profileByRides, type Transfers } from '../src/engines/raptor.ts'
import { tripsOver } from '../src/engines/trips.ts'

const trip = (id: string, ...calls: [stop: number, time: number][]) => ({ id, stops: calls.map(([stop]) => stop), arr: calls.map(([, time]) => time), dep: calls.map(([, time]) => time) })
const at = (hour: number, minute: number) => hour * 3600 + minute * 60
const limited = (min: number) => ({ maxSec: 7200, ...ridesOf({ ...USUAL_RIDING, firstWaitMin: min }) })
const [seven, eight] = [at(7, 0), at(8, 0)]
const access = [{ stop: 0, sec: 300 }]
const minutes = (seconds: number) => Math.round(seconds / 6) / 10

test('a rider of an hourly train waits 10 minutes, and one of a frequent bus as long as before', async () => {
  // A train at half past every hour to 1, 20 minutes away. A bus every 10 minutes to 2, 15 minutes away.
  const trains = [6, 7, 8, 9].map((hour) => trip(`t${hour}`, [0, at(hour, 30)], [1, at(hour, 50)]))
  const buses = Array.from({ length: 30 }, (_, i) => trip(`b${i}`, [0, at(6, i * 10)], [2, at(6, i * 10 + 15)]))
  const network = prepare({ stops: [0, 1, 2], trips: [...trains, ...buses] })
  const typical = async (min: number) => (await profile(network, access, [], seven, eight, 120, limited(min))).typical
  const [whole, usual, none] = [await typical(NO_LIMIT), await typical(10), await typical(0)]
  // Five minutes of walking and 20 of riding, with a wait from 1 to 59 minutes.
  assert.deepEqual([whole[1]! / 60, usual[1]! / 60, none[1]! / 60], [54, 35, 25])
  assert.ok(whole[2] === usual[2] && none[2] === 20 * 60)
  assert.equal(ridesOf({ ...USUAL_RIDING, firstWaitMin: NO_LIMIT }).maxFirstWaitSec, undefined)
})
test('the wait for a transfer counts in full, and riders leave home as late as it allows', async () => {
  // Buses every 15 minutes to 1. From there one train at 8:00 to 2.
  const buses = Array.from({ length: 8 }, (_, i) => trip(`b${i}`, [0, at(7, i * 15)], [1, at(7, i * 15 + 5)]))
  const network = prepare({ stops: [0, 1, 2], trips: [...buses, trip('t', [1, at(8, 0)], [2, at(8, 30)])] })
  const [first] = await tripsOver(network, access, [{ stop: 2, sec: 60 }], [], seven, eight, 120, limited(10))
  // The bus at 7:45 is the last for the train. It gets there at 7:50, and the 10 minutes after that are for the transfer.
  assert.deepEqual(first!.trip.steps.map(({ walk, wait, ride }) => [walk, wait, ride].map(minutes)), [[5, 10, 5], [0, 10, 30]])
  assert.deepEqual([minutes(first!.leaves - seven), minutes(first!.trip.total)], [30, 61])
})
test('service that starts more than an hour later is not timed', async () => {
  const network = prepare({ stops: [0, 1], trips: [trip('t', [0, at(8, 30)], [1, at(8, 40)])] })
  const all = await tripsOver(network, access, [{ stop: 1, sec: 0 }], [], seven, eight, 300, limited(10))
  // Leaving at 7:25 is an hour before the last moment to do so.
  assert.deepEqual([0, 4, 5, 11].map((i) => minutes(all[i]!.trip.total)), [100, 80, 25, 25])
})
test('a trip that only fits with less of a wait is found', async () => {
  const network = prepare({ stops: [0, 1], trips: [trip('t', [0, at(7, 58)], [1, at(8, 38)])] })
  const total = async (min: number) => (await profile(network, access, [], seven, seven + 60, 120, { ...limited(min), maxSec: 3600 })).typical[1]! / 60
  assert.deepEqual([await total(NO_LIMIT), await total(10)], [Infinity, 55])
})

const random = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
test('the map, the trip and the times by rides agree, in any timetable', async () => {
  const next = random(5)
  const pick = (n: number) => Math.floor(next() * n)
  for (let round = 0; round < 25; round++) {
    const trips = Array.from({ length: 50 }, (_, i) => {
      let time = pick(9000)
      return trip(`t${i}`, ...Array.from({ length: 5 }, (_, k): [number, number] => [(pick(3) + k * 3 + i) % 16, (time += 60 + pick(300))]))
    })
    const transfers: Transfers = Array.from({ length: 16 }, (_, stop) => [{ to: (stop + 5) % 16, sec: 100 + pick(200) }])
    const [network, from, to] = [prepare({ stops: Array.from({ length: 16 }), trips }), 1000, 3400]
    const start = pick(16)
    const near = [{ stop: start, sec: 120 + pick(200) }, { stop: (start + 3) % 16, sec: 120 + pick(200) }]
    const [options, whole] = [limited(pick(20)), limited(NO_LIMIT)]
    const { typical } = await profile(network, near, transfers, from, to, 120, options)
    const before = (await profile(network, near, transfers, from, to, 120, whole)).typical
    const byRides = await profileByRides(leavings(network, from, to + lookAhead(options), 120, 7200), near, transfers, options, undefined, 20)
    for (let stop = 0; stop < 16; stop++) {
      assert.ok(typical[stop]! <= before[stop]!)
      if (near.some((one) => one.stop === stop)) continue
      const all = await tripsOver(network, near, [{ stop, sec: 0 }], transfers, from, to, 120, options)
      assert.equal(all.length, 20)
      const totals = all.map((one) => one?.trip.total ?? Infinity).sort((a, b) => a - b)
      const close = (a: number, b: number) => assert.ok(a === b || Math.abs(a - b) < 0.01, `${a} and ${b}`)
      close(totals[9]!, typical[stop]!)
      close(byRides[2]![stop]!, typical[stop]!)
      for (const one of all) if (one) {
        const { steps, last, walk, wait, ride, total } = one.trip
        close(steps.reduce((sum, step) => sum + step.walk + step.wait + step.ride, last), total)
        close(walk + wait + ride, total)
        assert.ok(one.leaves >= from)
      }
    }
  }
})
