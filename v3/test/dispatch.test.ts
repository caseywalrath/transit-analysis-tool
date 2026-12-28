// The dispatcher against the prototype that the plan was made with, and against its own limits.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dispatch, drawRequests, fleetFor, hoursWithin, randomFrom, servedBy, sharing, type Place, type Request } from '../src/engines/dispatch.ts'
import { rulesFor, square, threeDays } from './fixtures/squareZone.ts'

test('fleets are those of the prototype', async () => {
  for (const [sqMi, trips, wanted] of [[10, 40, 1], [10, 80, 2], [10, 120, 2], [20, 200, 4], [5, 60, 1]] as const) {
    assert.equal((await fleetFor(threeDays(sqMi, trips), rulesFor(sqMi)))!.vehicles, wanted, `${sqMi} sq mi, ${trips} trips`)
  }
})

test('more vehicles serve more riders, sooner', () => {
  const found = [1, 2, 3, 4].map((vehicles) => servedBy(vehicles, threeDays(10, 80), rulesFor(10)))
  assert.deepEqual(found.map(({ served, averageWait }) => [Number((served * 100).toFixed(1)), Number(averageWait.toFixed(1))]), [[79.2, 12.8], [99.6, 7.2], [100, 5.2], [100, 4.2]])
})

test('nobody is kept over a limit, no vehicle is overfull, and each has time for its way', () => {
  for (const [sqMi, trips, vehicles, seats] of [[10, 200, 3, 6], [10, 200, 3, 2], [2, 300, 4, 3], [30, 150, 6, 6]] as const) {
    const rules = { ...rulesFor(sqMi), seats }
    const requests = square(sqMi, trips, 7)
    const riders = dispatch(vehicles, requests, rules)
    assert.ok(riders.length > trips / 4 && new Set(riders.map(({ request }) => request)).size === riders.length)
    const way = (a: Place, b: Place) => (Math.hypot(a[0] - b[0], a[1] - b[1]) * rules.detour * 60) / rules.mph
    for (const { request, pickup, dropoff } of riders) {
      assert.ok(pickup >= request.at - 1e-6 && pickup - request.at <= rules.longestWait + 1e-5, `waited ${pickup - request.at}`)
      assert.ok(dropoff - pickup - request.boardMin <= way(request.from, request.to) * request.rideShare + request.rideExtra + 1e-5, `rode ${dropoff - pickup}`)
    }
    for (let vehicle = 0; vehicle < vehicles; vehicle++) {
      const stops = riders.filter((rider) => rider.vehicle === vehicle)
        .flatMap(({ request, pickup, dropoff }) => [{ at: pickup, place: request.from, change: 1, board: request.boardMin }, { at: dropoff, place: request.to, change: -1, board: request.boardMin }]).sort((a, b) => a.at - b.at || a.change - b.change)
      let [aboard, place, free] = [0, rules.starts[vehicle]!, 0]
      for (const stop of stops) {
        assert.ok(stop.at >= free + way(place, stop.place) - 1e-5, `${stop.at} is too soon`)
        aboard += stop.change
        assert.ok(aboard >= 0 && aboard <= seats, `${aboard} aboard`)
        place = stop.place
        free = stop.at + stop.board
      }
      assert.equal(aboard, 0)
    }
  }
})

test('riders share where they are on board at the same time, and never with one seat', () => {
  const rider = (vehicle: number, pickup: number, dropoff: number) => ({ request: { at: pickup, from: [0, 0], to: [1, 0], boardMin: 1, rideShare: 1.5, rideExtra: 5 } as Request, vehicle, pickup, dropoff })
  // The first three overlap in a chain. The next begins as the last of them ends, and the other is in another vehicle.
  assert.equal(sharing([rider(0, 0, 20), rider(0, 5, 10), rider(0, 15, 30), rider(0, 30, 40), rider(1, 5, 25)]), 3)
  // One long ride around two short ones.
  assert.equal(sharing([rider(0, 0, 30), rider(0, 5, 8), rider(0, 20, 25)]), 3)
  const [many, alone] = [6, 1].map((seats) => servedBy(4, threeDays(10, 200), { ...rulesFor(10), seats }))
  assert.ok(many!.shared > 0.2 && alone!.shared === 0, `${many!.shared}`)
  assert.ok(many!.served >= alone!.served)
})

test('no trips need no vehicles, and too many have no answer', async () => {
  assert.deepEqual(await fleetFor([[], []], rulesFor(10)), { vehicles: 0, served: 1, averageWait: 0, longestRide: 0, shared: 0 })
  // Rides of 20 miles that all begin within the same minutes.
  const far = Array.from({ length: 70 }, (_, i): Request => ({ at: 600 + i / 100, from: [0, i], to: [20, i], boardMin: 1, rideShare: 1, rideExtra: 0 }))
  assert.equal(await fleetFor([far], { ...rulesFor(10), starts: [[0, 0]] }), null)
})

test('trips are the same every time, are too long to walk and keep to the hours', () => {
  assert.deepEqual(square(10, 50, 3), square(10, 50, 3))
  assert.ok(square(2, 300, 1).every(({ from, to }) => Math.hypot(from[0] - to[0], from[1] - to[1]) >= 0.4))
  const random = randomFrom(1)
  const late = drawRequests(400, 22 * 60 + 30, 25 * 60, random, () => [[random() * 5, random() * 5], [random() * 5, random() * 5]])
  assert.ok(late.length === 400 && late.every(({ at }, i) => at >= 1350 && at <= 1500 && (!i || at >= late[i - 1]!.at)))
  // Where everything is close, trips are short after all. Without any hours there are none.
  assert.deepEqual([drawRequests(5, 360, 420, random, () => [[0, 0], [0, 0]]).length, drawRequests(5, 360, 360, random, () => [[0, 0], [0, 0]])], [5, []])
  // From 6 AM to 8 PM are 84 of the 87 parts of a day that ends at 9 PM.
  const weight = (from: number, to: number) => hoursWithin(from, to).reduce((sum, hour) => sum + hour.weight, 0)
  assert.deepEqual([weight(360, 1200), weight(360, 1260), weight(390, 450), weight(1320, 1500)], [84, 87, 4, 9])
})

test('two hundred trips take under a second', async () => {
  const some = threeDays(20, 200)
  const start = performance.now()
  await fleetFor(some, rulesFor(20))
  assert.ok(performance.now() - start < 1000)
})
