// Commingling: booked trips in the dispatcher, the share of trips that stay in a zone, and what sharing vehicles costs.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { adaDayOf, adaWithin, commingled, insideShare, USUAL_ADA_RIDE, weekdayAda, type TripEnd } from '../src/engines/commingling.ts'
import { dispatch, drawBooked, fleetFor, randomFrom, servedBy, type Place, type Request } from '../src/engines/dispatch.ts'
import { rulesFor, square, threeDays } from './fixtures/squareZone.ts'

const booked = (sqMi: number, trips: number, seed: number): Request[] => {
  const [random, side] = [randomFrom(seed), Math.sqrt(sqMi)]
  const place = (): Place => [random() * side, random() * side]
  return drawBooked(trips, 360, 1200, random, () => [place(), place()], USUAL_ADA_RIDE)
}
const merged = (some: readonly Request[], more: readonly Request[]) => [...some, ...more].sort((a, b) => a.at - b.at)

test('booked trips keep their times, everyone keeps to their limits, and vehicles have time for their way', () => {
  for (const [sqMi, trips, ada, vehicles, seats] of [[10, 80, 30, 4, 6], [10, 0, 60, 5, 6], [20, 150, 40, 7, 3], [5, 200, 10, 4, 6]] as const) {
    const rules = { ...rulesFor(sqMi), seats }
    const requests = merged(square(sqMi, trips, 7, 360, 1200), booked(sqMi, ada, 8))
    const riders = dispatch(vehicles, requests, rules)
    assert.ok(riders, 'no answer')
    const way = (a: Place, b: Place) => (Math.hypot(a[0] - b[0], a[1] - b[1]) * rules.detour * 60) / rules.mph
    assert.equal(riders.filter(({ request }) => request.window).length, ada)
    for (const { request, pickup, dropoff } of riders) {
      if (request.window) assert.ok(Math.abs(pickup - request.at) <= request.window + 1e-5, `${pickup - request.at} from its time`)
      else assert.ok(pickup >= request.at - 1e-6 && pickup - request.at <= rules.longestWait + 1e-5)
      assert.ok(dropoff - pickup - request.boardMin <= way(request.from, request.to) * request.rideShare + request.rideExtra + 1e-5)
    }
    for (let vehicle = 0; vehicle < vehicles; vehicle++) {
      const stops = riders.filter((rider) => rider.vehicle === vehicle)
        .flatMap(({ request, pickup, dropoff }) => [{ at: pickup, place: request.from, change: 1, board: request.boardMin }, { at: dropoff, place: request.to, change: -1, board: request.boardMin }]).sort((a, b) => a.at - b.at)
      let [aboard, place, free] = [0, rules.starts[vehicle]!, 0]
      for (const stop of stops) {
        assert.ok(stop.at >= free + way(place, stop.place) - 1e-5, `${stop.at} is too soon`)
        aboard += stop.change
        assert.ok(aboard >= 0 && aboard <= seats, `${aboard} aboard`)
        place = stop.place
        free = stop.at + stop.board
      }
    }
  }
})

test('a fleet that cannot take one booked trip is too small, and no booked trip changes nothing', async () => {
  const rules = rulesFor(10)
  const days = threeDays(10, 80)
  const [apart, shared] = [(await fleetFor(days, rules))!, (await fleetFor(days.map((one, i) => merged(one, booked(10, 40, 20 + i))), rules))!]
  assert.ok(shared.vehicles > apart.vehicles, `${shared.vehicles}`)
  assert.ok(shared.booked!.longestRide > 0 && shared.booked!.averageRide <= shared.booked!.longestRide)
  assert.equal(apart.booked, undefined)
  // Two at the same time in opposite corners.
  const one = (from: Place, to: Place): Request => ({ at: 600, from, to, ...USUAL_ADA_RIDE })
  const far = [one([0, 0], [0, 9]), one([9, 9], [9, 0])]
  assert.equal((await fleetFor([far], rulesFor(100)))!.vehicles, 2)
  assert.deepEqual(servedBy(2, [far], rulesFor(100)).served, 1)
})

test('trips that stay in a zone', () => {
  const end = (x: number, isInside: boolean, weight = 1): TripEnd => ({ at: [x, 0], weight, isInside })
  const two = [end(0, true), end(20, false)]
  const { share, falloff } = insideShare(two, two, 2)
  assert.ok(Math.abs(share - 0.45) < 1e-4, String(share))
  assert.ok(Math.abs(Math.exp(-20 * falloff) - 1 / 9) < 1e-4)
  // All of the area, trips that cannot be so long, and nobody.
  assert.equal(insideShare([end(0, true), end(3, true)], [end(1, true)], 7.5).share, 1)
  assert.deepEqual(insideShare(two, two, 50), { share: 0.25, falloff: 0 })
  assert.deepEqual([insideShare([], two, 2).share, insideShare(two, [end(0, true, 0)], 2).share], [0, 0])
  // Homes far from every job.
  assert.ok(insideShare([end(0, true)], [end(500, true), end(600, false)], 7.5).share > 0.99)
})

test('days and hours of ADA trips', () => {
  assert.equal(weekdayAda(29_424, { weekday: 255, saturday: 52, sunday: 58 }).toFixed(4), '100.0000')
  assert.deepEqual([weekdayAda(100, { weekday: 0, saturday: 0, sunday: 0 }), adaWithin({ from: 360, to: 1260 }), adaWithin(adaDayOf({ from: 300, to: 1500 }))], [0, 1, 1])
  // A zone in the evening has only the hours before paratransit ends, and one at night has none.
  assert.deepEqual([adaDayOf({ from: 1080, to: 1440 }), adaWithin(adaDayOf({ from: 1260, to: 1560 }))], [{ from: 1080, to: 1260 }, 0])
  assert.ok(adaWithin({ from: 480, to: 1020 }) < 0.8)
})

test('what sharing costs is the example of the plan', () => {
  const found = commingled({ zoneHours: [10_710, 14_280], zoneRate: 90, adaTrips: 7650, adaPerRevenueHour: 1.9, adaRate: 115 })
  assert.deepEqual([...found.zoneCost, found.adaHours.toFixed(1), Math.round(found.adaCost), found.breakEven!.toFixed(3)], [963_900, 1_285_200, '4026.3', 463_026, '0.694'])
  assert.deepEqual([0.5, 0.75, 1].map((saved) => Math.round(found.change(saved))), [89_787, -25_970, -141_726])
  const none = commingled({ zoneHours: [100, 100], zoneRate: 90, adaTrips: 0, adaPerRevenueHour: 1.9, adaRate: 115 })
  assert.deepEqual([none.adaHours, none.adaCost, none.breakEven, none.change(1)], [0, 0, null, 0])
  assert.equal(commingled({ zoneHours: [100, 100], zoneRate: 90, adaTrips: 10, adaPerRevenueHour: 2, adaRate: 115 }).breakEven, 0)
  assert.throws(() => commingled({ zoneHours: [1, 1], zoneRate: 1, adaTrips: 1, adaPerRevenueHour: 0, adaRate: 1 }))
})
