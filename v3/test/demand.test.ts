// Demand, hexagons, and how well a transit route connects places, against what can be worked out by hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaSqMi } from '../src/engines/areas.ts'
import { bothWays, directness, milesRidden, placesOf, reachedOn, walkMinutes, type Nearby } from '../src/engines/connections.ts'
import { adjustment, demandOf, EVEN, rideRatios, supportedBy } from '../src/engines/demand.ts'
import { gridAround, HEXAGON_SQ_MI, hexagonAt, middleOf, ringOf } from '../src/engines/hexagons.ts'
import { distMi, MI_PER_DEG, type LngLat } from '../src/engines/paths.ts'
import { prepare, route, type Transfers } from '../src/engines/raptor.ts'
import { legsOf, reversed, tripOf } from '../src/engines/trips.ts'

const close = (found: number | null, wanted: number, off = 1e-3) => assert.ok(found !== null && Math.abs(found - wanted) <= off, `${found}, expected ${wanted}`)
/** Numbers that look random and are the same every time. */
const random = (seed: number) => () => { seed = (seed * 48271) % 2147483647; return seed / 2147483647 }

// ---- Hexagons ----

test('hexagons are of one size and hold what is closest to their middle', () => {
  for (const place of [[-104.98, 39.74], [-104.2, 39.2], [151.2, -33.9], [-0.3, 0.4]] as LngLat[]) {
    const [grid, next] = [gridAround(place), random(7)]
    close(areaSqMi([[ringOf(grid, hexagonAt(grid, place))]]), HEXAGON_SQ_MI, HEXAGON_SQ_MI * 0.012)
    for (let i = 0; i < 200; i++) {
      const at: LngLat = [place[0] + (next() - 0.5) * 0.2, place[1] + (next() - 0.5) * 0.2]
      const id = hexagonAt(grid, at)
      const middle = middleOf(grid, id)
      assert.equal(hexagonAt(grid, middle), id)
      // No middle of a hexagon around it is closer. Distances as the grid has them, flat.
      const flat = ([lng, lat]: LngLat) => Math.hypot((lng - at[0]) * Math.cos((grid[1] * Math.PI) / 180), lat - at[1])
      const around = Array.from({ length: 6 }, (_, k): LngLat => [middle[0] + Math.cos((k * Math.PI) / 3) * 0.01, middle[1] + Math.sin((k * Math.PI) / 3) * 0.008]).map((one) => middleOf(grid, hexagonAt(grid, one)))
      assert.ok(around.every((one) => flat(one) >= flat(middle) - 1e-9))
    }
  }
})
test('maps of one region share a grid', () => {
  assert.deepEqual(gridAround([-104.9, 39.7]), gridAround([-105.3, 40.2]))
})

// ---- Demand ----

const exact = (...values: number[]) => values.map((value) => ({ value, margin: 0 }))
test('people without a vehicle count for as much more as they ride more', () => {
  // A fifth, 7.5% and a thirtieth ride, against a twentieth of everyone: 4, 1.5 and 2/3 times as much. By homes that averages 4/3.
  const ratios = rideRatios(exact(20, 30, 50), exact(100, 400, 1500), [100, 400, 500])
  ratios.forEach((ratio, i) => close(ratio, [3, 1.125, 0.5][i]!, 1e-9))
  close(adjustment([1, 1, 2], [3, 1, 0.5]), 1.25)
  close(adjustment([100, 400, 500], ratios), 1, 1e-9)
  assert.equal(adjustment([0, 0, 0], ratios), 1)
})
test('a ratio that nobody can be sure of is pulled toward 1, and there is none where nobody rides', () => {
  // The margin makes one standard error 3, as far as 4 is from 1: half of that is left.
  const [none, one, more] = rideRatios([{ value: 20, margin: 24.675 }, ...exact(30, 50)], exact(100, 400, 1500), [100, 400, 500])
  const average = (2.5 * 100 + 1.5 * 400 + (2 / 3) * 500) / 1000
  close(none, 2.5 / average, 1e-9)
  close(one / more, 1.5 / (2 / 3), 1e-9)
  assert.deepEqual(rideRatios(exact(0, 0, 0), exact(100, 400, 1500), [1, 1, 1]), EVEN)
  assert.deepEqual(rideRatios([{ value: 20, margin: null }, { value: 30, margin: null }, { value: 50, margin: null }], exact(100, 400, 1500), [1, 1, 1]), EVEN)
})
test('a job counts twice, and residents and jobs together have a rating', () => {
  assert.equal(demandOf(100, 50), 200)
  assert.deepEqual([[26, 0], [0, 13], [10, 8], [10, 7.9], [3, 5], [5, 0.5], [6, 0.2], [0, 0]].map(([residents, jobs]) => supportedBy(demandOf(residents!, jobs!))), [0, 0, 0, 1, 1, 3, 3, 3])
})

// ---- Connections ----

const at = (east: number, north: number): LngLat => [-105 + east / (MI_PER_DEG * Math.cos((40 * Math.PI) / 180)), 40 + north / MI_PER_DEG]
const some = (walk: number, residents: number, jobs = 0): Nearby => ({ walk, residents, jobs })
const [A, B] = [at(0, 0), at(3, 0)]
const line = [[0, 1], [1, 0]]

test('the two sides of a street are one place', () => {
  const { places, placeOf } = placesOf([at(0, 0), at(1, 0), at(1, 0.05), at(0.02, 0)])
  assert.deepEqual([places.length, placeOf], [2, [0, 1, 1, 0]])
  close(walkMinutes(1, 3), 26)
})
test('what is reached is what the walk, the wait, the ride and the walk leave time for', () => {
  const reached = (near: Nearby[][], within: number, places = [A, B], ways = line) => reachedOn(milesRidden(ways, places), places, near, within, 3)
  // Half of 15 minutes waiting, 3 miles at 12 mph, and a walk of 4 and of 5 minutes: 31.5.
  const near = [[some(4, 100)], [some(5, 0, 300), some(9, 0, 50)]]
  assert.deepEqual([31, 32, 35, 36].map((within) => reached(near, within)!.jobs), [0, 300, 300, 350])
  // Those who live there count too, and more people at one place reach as much each.
  assert.deepEqual(reached([[some(4, 200)], near[1]!], 36), { residents: 200, jobs: 350 })
  // Someone too far to get there still counts among those the average is of.
  assert.equal(reached([[some(4, 100), some(20, 100)], near[1]!], 36)!.jobs, 175)
  assert.equal(reached([[], near[1]!], 36), null)
})
test('a ride counts only when it beats walking, and one way pays for the way around', () => {
  // Half a mile: 13 minutes on foot, or 10 with the wait. A quarter: 6.5 on foot, or 8.75.
  const reached = (miles: number, within: number) => reachedOn(milesRidden(line, [at(0, 0), at(miles, 0)]), [at(0, 0), at(miles, 0)], [[some(0, 1)], [some(0, 0, 7)]], within, 3)!.jobs
  assert.deepEqual([[0.5, 9.9], [0.5, 10.1], [0.25, 6.4], [0.25, 6.6]].map(([miles, within]) => reached(miles!, within!)), [0, 7, 0, 7])
  // Around a square of 2 miles a side, one way: 10 minutes to the next corner, and 30 from there back.
  const corners = [at(0, 0), at(2, 0), at(2, 2), at(0, 2)]
  const back = (ways: number[][]) => reachedOn(milesRidden(ways, corners), corners, [[some(0, 0, 9)], [some(0, 1)], [], []], 20, 3)!.jobs
  assert.deepEqual([back([[0, 1, 2, 3, 0]]), back([[0, 1, 2, 3, 0], [0, 3, 2, 1, 0]])], [0, 9])
})
test('both ways is the share of the pairs of places that it also goes back between', () => {
  assert.equal(bothWays([[0, 1, 2], [2, 1, 0]], 3), 1)
  assert.equal(bothWays([[0, 1, 2]], 3), 0)
  // Back only between two of the three.
  assert.equal(bothWays([[0, 1, 2], [2, 1]], 3), 1 / 3)
})
test('a line is direct, a corner less so, and a loop least', () => {
  const straight = (ways: number[][], places: LngLat[]) => directness(milesRidden(ways, places), places)
  const [line, corner] = [[at(0, 0), at(1, 0), at(2, 0)], [at(0, 0), at(1, 0), at(1, 1)]]
  close(straight([[0, 1, 2], [2, 1, 0]], line), 1)
  // Two sides of a mile each, and 1.414 miles across them that take 2.
  close(straight([[0, 1, 2], [2, 1, 0]], corner), (2 + Math.SQRT2) / 4)
  // One way around a square: every pair takes the whole 4 miles there and back. Four sides and two diagonals.
  close(straight([[0, 1, 2, 3, 0]], [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]), (4 * 2 + 2 * 2 * Math.SQRT2) / (6 * 4))
  assert.equal(straight([], line), null)
})
// ---- Trips, taken apart ----

const trip = (id: string, ...calls: [stop: number, time: number][]) => ({ id, stops: calls.map(([stop]) => stop), arr: calls.map(([, time]) => time), dep: calls.map(([, time]) => time) })
test('a trip is taken apart into its walks, waits and rides', () => {
  const network = { stops: [0, 1, 2], trips: [trip('b', [1, 1000], [2, 1600]), trip('a', [0, 600], [1, 900])] }
  const [access, egress] = [[{ stop: 0, sec: 60 }], [{ stop: 2, sec: 120 }]]
  assert.deepEqual(legsOf(prepare(network), access, egress, [], 500), { total: 1220, walk: 180, wait: 140, ride: 900, rides: 2 })
  const { steps, last, total } = tripOf(prepare(network), access, egress, [], 500)!
  assert.deepEqual(steps.map(({ trip: { id }, on, off, walk, wait, ride }) => [id, on, off, walk, wait, ride]), [['a', 0, 1, 60, 40, 300], ['b', 0, 1, 0, 100, 600]])
  assert.deepEqual([last, total], [120, 1220])
  assert.equal(legsOf(prepare(network), access, egress, [], 541), null)
  assert.equal(legsOf(prepare(network), access, egress, [], 500, { maxRounds: 1 }), null)
  // Backward from a minute after it ends: the walk there, then what it took from the first stop.
  const { arrival } = route(prepare(reversed(network, 1780)), egress, [], 0)
  assert.equal(arrival[0], 1780 - 600)
})
test('a transfer takes its least time, or the walk when that is longer', () => {
  // Off at 1 at 900 and at 2 at 960. From 2 it is a walk to 3. Then every 30 seconds a ride from 1 to 4, and from 3 to 5.
  const later = Array.from({ length: 20 }, (_, i) => [trip(`x${i}`, [1, 900 + i * 30], [4, 1000 + i * 30]), trip(`y${i}`, [3, 900 + i * 30], [5, 1000 + i * 30])]).flat()
  const prepared = prepare({ stops: Array.from({ length: 6 }), trips: [trip('a', [0, 600], [1, 900], [2, 960]), ...later] })
  const access = [{ stop: 0, sec: 60 }]
  const arrivals = (walk: number, minTransferSec: number) => {
    const transfers: Transfers = [undefined, undefined, [{ to: 3, sec: walk }]]
    const { arrival } = route(prepared, access, transfers, 540, { minTransferSec })
    for (const stop of [3, 4, 5]) assert.equal(legsOf(prepared, access, [{ stop, sec: 0 }], transfers, 540, { minTransferSec })?.total, arrival[stop]! - 540)
    return [3, 4, 5].map((stop) => arrival[stop])
  }
  assert.deepEqual(arrivals(45, 0), [1005, 1000, 1120])
  // Someone who only walks on, to where they are going, needs no more than the walk.
  assert.deepEqual(arrivals(45, 120), [1005, 1120, 1180])
  assert.deepEqual(arrivals(200, 120), [1160, 1120, 1270])
  // The first ride needs no such time.
  assert.equal(route(prepared, access, [], 540, { minTransferSec: 600 }).arrival[1], 900)
})
test('it is as quick as the router finds, in any timetable', () => {
  const next = random(11)
  const pick = (n: number) => Math.floor(next() * n)
  for (let round = 0; round < 40; round++) {
    const trips = Array.from({ length: 60 }, (_, i) => {
      let time = pick(4000)
      return trip(`t${i}`, ...Array.from({ length: 5 }, (_, k): [number, number] => [(pick(3) + k * 3 + i) % 16, (time += 60 + pick(300))]))
    })
    const transfers: Transfers = Array.from({ length: 16 }, (_, stop) => [{ to: (stop + 5) % 16, sec: 100 + pick(200) }])
    const [prepared, access] = [prepare({ stops: Array.from({ length: 16 }), trips }), [{ stop: pick(16), sec: pick(200) }]]
    const depart = pick(2000)
    const options = { minTransferSec: round % 2 ? 0 : 60 + pick(240) }
    const { arrival, rounds } = route(prepared, access, transfers, depart, options)
    for (let stop = 0; stop < 16; stop++) {
      if (rounds[stop] === 0) continue
      const legs = legsOf(prepared, access, [{ stop, sec: 50 }], transfers, depart, options)
      assert.equal(legs?.total ?? Infinity, arrival[stop]! + 50 - depart > 7200 ? Infinity : arrival[stop]! + 50 - depart)
      if (!legs) continue
      assert.equal(legs.walk + legs.wait + legs.ride, legs.total)
      // Step by step it is the same trip.
      const { steps, last, ...sums } = tripOf(prepared, access, [{ stop, sec: 50 }], transfers, depart, options)!
      const sum = (of: 'walk' | 'wait' | 'ride') => steps.reduce((all, step) => all + step[of], 0)
      assert.deepEqual([steps.length, sum('walk') + last, sum('wait'), sum('ride')], [sums.rides, sums.walk, sums.wait, sums.ride])
      assert.ok(sums.total === legs.total && sums.walk + sums.wait + sums.ride === legs.total && sums.rides === legs.rides && sums.walk <= legs.walk)
    }
  }
  assert.ok(distMi(A, B) > 2.99)
})
