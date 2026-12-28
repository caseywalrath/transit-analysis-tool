import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Network, NetworkTrip } from '../src/engines/gtfs/network.ts'
import { waitsAt } from '../src/engines/gtfs/waits.ts'
import type { LngLat } from '../src/engines/paths.ts'
import { changesAt, crossingsWithout, placesOf, usualOf } from '../src/engines/transferPlaces.ts'

/** Feet east and north of a corner in Denver. */
const at = (east: number, north = 0): LngLat => [-105 + east / 280_800, 39.7 + north / 364_800]

test('stops within the distance are one place, as long as another transit route is there', () => {
  const stops = [
    { at: at(0), routes: ['1'] }, { at: at(200), routes: ['2'] }, { at: at(400), routes: ['3'] },
    // The next stops of one transit route, and one that is too far.
    { at: at(5000), routes: ['1'] }, { at: at(5200), routes: ['1'] }, { at: at(0, 900), routes: ['4'] },
    // Two transit routes at one stop are a place of their own.
    { at: at(9000), routes: ['1', '2'] },
  ]
  assert.deepEqual(placesOf(stops, 330), [[0, 1, 2], [6]])
  assert.deepEqual(placesOf(stops, 100), [[6]])
  assert.deepEqual(placesOf([], 330), [])
})

const trip = (route: string, stops: number[], times: number[], directionId = '0'): NetworkTrip => ({ id: `${route}${times[0]}`, route, directionId, stops, arr: times.map((minutes) => minutes * 60), dep: times.map((minutes) => minutes * 60) })
const network: Network = {
  dropped: 0, stops: [at(-3000), at(0), at(264), at(3000)].map((place, i) => ({ id: String(i), name: String(i), at: place })),
  trips: [trip('a', [0, 1], [470, 480]), trip('a', [0, 1], [500, 510]), trip('a', [0, 1], [530, 540]), trip('b', [2, 3], [485, 490]), trip('b', [2, 3], [515, 520])],
}
test('the changes at a place are those between its stops, with the walk and the last one', () => {
  const [[one, ...others]] = changesAt(network, [-1, 0, 0, -1], 1) as [ReturnType<typeof changesAt>[number]]
  assert.equal(others.length, 0)
  const { from, to, changes, usual, first, last, lastArrival, feet } = one!
  assert.deepEqual([from.route, to.route, changes, usual, first, last, lastArrival], ['a', 'b', 2, 300, 480 * 60, 510 * 60, 540 * 60])
  assert.ok(Math.abs(feet - 264) < 3)
  assert.deepEqual(waitsAt(network, [1, 2]).map(({ usual: wait }) => wait), [300])
  assert.equal(usualOf([one!]), 300)
  // One that is possible more often counts more.
  assert.deepEqual([usualOf([{ usual: 10, changes: 5 }, { usual: 60, changes: 1 }, { usual: 80, changes: 1 }]), usualOf([])], [10, null])
  // The clock times of a drawn transit route are made up, so the wait is half of the time between its departures.
  const [[drawn]] = changesAt(network, [-1, 0, 0, -1], 1, { isMadeUp: (route) => route === 'b' }) as [ReturnType<typeof changesAt>[number]]
  assert.deepEqual([drawn!.usual, drawn!.isEstimate], [15 * 60, true])
})

test('two transit routes that cross count where riders cannot change nearby', () => {
  const east = [at(-10_000), at(10_000)]
  const north = [at(0, -10_000), at(0, 10_000)]
  const cross = (stops: [LngLat[], LngLat[]]) => crossingsWithout([{ paths: [east], stops: stops[0] }, { paths: [north], stops: stops[1] }], 1015)
  // Stops at the corner, then only half a mile and more away, and never close to each other.
  assert.equal(cross([[at(-200)], [at(0, 300)]]).length, 0)
  const [far] = cross([[at(-4000)], [at(0, 5000)]])
  assert.deepEqual([far!.a, far!.b, far!.feet], [0, 1, null])
  assert.ok(Math.abs(far!.at[0] + 105) < 1e-6 && Math.abs(far!.at[1] - 39.7) < 1e-6)
  // They do connect, but a mile away.
  const [mile] = cross([[at(5280)], [at(5280, 500)]])
  assert.ok(Math.abs(mile!.feet! - 5280) < 60, String(mile!.feet))
  // One beside the other does not cross it.
  assert.deepEqual(crossingsWithout([{ paths: [east], stops: [at(-4000)] }, { paths: [[at(-10_000, -50), at(10_000, 50)]], stops: [at(0, 5000)] }], 1015), [])
})
