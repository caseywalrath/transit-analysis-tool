// Demand, hexagons, and how well a transit route connects places, against what can be worked out by hand.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { areaSqMi } from '../src/engines/areas.ts'
import { bothWays, DAY, directness, evenRides, placesOf, scoreOf, walkMinutes, type Mass, type Ride } from '../src/engines/connections.ts'
import { adjustment, demandOf, EVEN, rideRatios, supportedBy } from '../src/engines/demand.ts'
import { gridAround, HEXAGON_SQ_MI, hexagonAt, middleOf, ringOf } from '../src/engines/hexagons.ts'
import { distMi, MI_PER_DEG, type LngLat } from '../src/engines/paths.ts'
import { prepare, route, type Transfers } from '../src/engines/raptor.ts'
import { legsOf, reversed } from '../src/engines/trips.ts'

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
test('a job counts twice, and either homes or jobs support a frequency', () => {
  assert.equal(demandOf(100, 50), 200)
  assert.deepEqual([[12, 0], [11.9, 8], [0, 4], [6, 0], [2.9, 3.9]].map(([homes, jobs]) => supportedBy(homes!, jobs!)), [0, 1, 2, 1, 3])
})

// ---- Connections ----

const at = (east: number, north: number): LngLat => [-105 + east / (MI_PER_DEG * Math.cos((40 * Math.PI) / 180)), 40 + north / MI_PER_DEG]
const some = (riders: number, demand: number): Mass => ({ riders, nearRiders: riders, nearDemand: demand })
/** Every so many minutes from 5 AM to midnight, or part of the day. */
const often = (places: number[], minutes: number, every: number, [from, to] = [DAY.from, DAY.to]): Ride[] =>
  Array.from({ length: Math.floor((to - from) / every) + 1 }, (_, i) => { const times = places.map((_, k) => from + i * every + (k * minutes) / (places.length - 1)); return { places, arr: times, dep: times } })
const [A, B] = [at(0, 0), at(3, 0)]

test('the two sides of a street are one place', () => {
  const { places, placeOf } = placesOf([at(0, 0), at(1, 0), at(1, 0.05), at(0.02, 0)])
  assert.deepEqual([places.length, placeOf], [2, [0, 1, 1, 0]])
  close(walkMinutes(1, 3), 26)
})
test('a score is what the average likely rider can get to, less for every minute of waiting and riding', () => {
  // A trip every 10 minutes that takes 10: from 10 to 20 minutes after coming to the stop, all as often. The average of e^(-t/20).
  const left = (20 / 10) * (Math.exp(-0.5) - Math.exp(-1))
  const rides = [...often([0, 1], 10, 10), ...often([1, 0], 10, 10)]
  close(scoreOf(rides, [A, B], [some(100, 0), some(0, 300)], 3), 300 * left, 0.01)
  // Twice as many riders at the same place get to as much each.
  close(scoreOf(rides, [A, B], [some(200, 0), some(0, 300)], 3), 300 * left, 0.01)
  // Residents too far to walk are still counted among those the average is of.
  close(scoreOf(rides, [A, B], [{ riders: 200, nearRiders: 100, nearDemand: 0 }, some(0, 300)], 3), 150 * left, 0.01)
  assert.equal(scoreOf([], [A, B], [some(1, 0), some(0, 1)], 3), null)
  assert.equal(scoreOf(rides, [A, B], [some(0, 9), some(0, 9)], 3), null)
})
test('half the day is half the score, and a trip less often is less', () => {
  const masses = [some(100, 0), some(0, 300)]
  const score = (every: number, hours?: [number, number]) => scoreOf([...often([0, 1], 10, every, hours), ...often([1, 0], 10, every, hours)], [A, B], masses, 3)!
  close(score(10, [DAY.from, (DAY.from + DAY.to) / 2]) / score(10), 0.5, 0.01)
  assert.ok(score(10) > score(20) && score(20) > score(60))
})
test('one way pays for the way around, and nothing for a way that never comes back', () => {
  const corners = [at(0, 0), at(1.5, 0), at(1.5, 1.5), at(0, 1.5)]
  const two = [some(100, 100), some(100, 100), some(0, 0), some(0, 0)]
  const loop = [...often([0, 1, 2, 3, 0], 24, 15)]
  const both = [...often([0, 1, 2, 3, 0], 24, 15), ...often([0, 3, 2, 1, 0], 24, 15)]
  // Between the first two: 6 minutes there and 18 back, or 6 each way. Each minute is 5%, and there and back share the 12 that differ.
  close(scoreOf(both, corners, two, 3)! / scoreOf(loop, corners, two, 3)!, Math.exp(0.05 * 6), 0.01)
  assert.equal(scoreOf(often([0, 1], 10, 10), [A, B], [some(100, 100), some(100, 100)], 3), 0)
})
test('a ride counts only when it beats walking', () => {
  // Half a mile: 13 minutes on foot. A trip every hour is worth waiting for only in the last 11 minutes before it.
  const places = [at(0, 0), at(0.5, 0)]
  const rides = [...often([0, 1], 2, 60), ...often([1, 0], 2, 60)]
  close(scoreOf(rides, places, [some(1, 0), some(0, 1)], 3), (20 / 60) * (Math.exp(-0.1) - Math.exp(-0.65)), 1e-3)
})
test('both ways is the share of trips that also run back', () => {
  const [out, back] = [often([0, 1, 2], 10, 60), often([2, 1, 0], 10, 60)]
  assert.equal(bothWays([...out, ...back], 3), 1)
  assert.equal(bothWays(out, 3), 0)
  assert.equal(bothWays([...out, ...out, ...back], 3), 0.5)
})
test('a line is direct, a corner less so, and a loop least', () => {
  const [line, corner] = [[at(0, 0), at(1, 0), at(2, 0)], [at(0, 0), at(1, 0), at(1, 1)]]
  close(directness([[0, 1, 2], [2, 1, 0]], line), 1)
  // Two sides of a mile each, and 1.414 miles across them that take 2.
  close(directness([[0, 1, 2], [2, 1, 0]], corner), (2 + Math.SQRT2) / 4)
  // One way around a square: every pair takes the whole 4 miles there and back. Four sides and two diagonals.
  close(directness([[0, 1, 2, 3, 0]], [at(0, 0), at(1, 0), at(1, 1), at(0, 1)]), (4 * 2 + 2 * 2 * Math.SQRT2) / (6 * 4))
  assert.equal(directness([], line), null)
})
test('the same service for all is trips at one speed, from the first hour to the last', () => {
  const rides = evenRides([[0, 1], [1, 0]], [A, B], { every: 15, from: 360, to: 1320, mph: 12 })
  assert.equal(rides.length, 128)
  assert.deepEqual([rides[0]!.dep[0], rides[63]!.dep[0]], [360, 1305])
  close(rides[0]!.arr[1]! - rides[0]!.dep[0]!, 15, 0.01)
})

// ---- Trips, taken apart ----

const trip = (id: string, ...calls: [stop: number, time: number][]) => ({ id, stops: calls.map(([stop]) => stop), arr: calls.map(([, time]) => time), dep: calls.map(([, time]) => time) })
test('a trip is taken apart into its walks, waits and rides', () => {
  const network = { stops: [0, 1, 2], trips: [trip('b', [1, 1000], [2, 1600]), trip('a', [0, 600], [1, 900])] }
  const [access, egress] = [[{ stop: 0, sec: 60 }], [{ stop: 2, sec: 120 }]]
  assert.deepEqual(legsOf(prepare(network), access, egress, [], 500), { total: 1220, walk: 180, wait: 140, ride: 900, rides: 2 })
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
      if (legs) assert.equal(legs.walk + legs.wait + legs.ride, legs.total)
    }
  }
  assert.ok(distMi(A, B) > 2.99)
})
