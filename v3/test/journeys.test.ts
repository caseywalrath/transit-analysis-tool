// Trips between areas: the spots they start from, and the shortest, middle and longest of them.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { gathered, journeysUpTo, middleOfSpots, MOST_STARTS, type Spot } from '../src/engines/journeys.ts'
import { tripsShown } from '../src/project/journeys.ts'
import type { Times, TravelTime } from '../src/project/types.ts'

test('many blocks become few spots with the same people in the same middle', () => {
  const blocks: Spot[] = Array.from({ length: 900 }, (_, i) => ({ at: [-105 + (i % 30) * 0.004, 39.7 + Math.floor(i / 30) * 0.003], weight: i % 7 }))
  const spots = gathered(blocks)
  assert.ok(spots.length <= MOST_STARTS && spots.length > MOST_STARTS / 4, String(spots.length))
  const people = (some: readonly Spot[]) => some.reduce((sum, { weight }) => sum + weight, 0)
  assert.ok(Math.abs(people(spots) - people(blocks)) < 1e-6)
  const [[lng, lat], [ownLng, ownLat]] = [middleOfSpots(spots)!, middleOfSpots(blocks)!]
  assert.ok(Math.abs(lng - ownLng) < 1e-9 && Math.abs(lat - ownLat) < 1e-9)
  // A few stay as they are, without those where nobody lives.
  assert.deepEqual(gathered(blocks.slice(0, 8)).length, 6)
  assert.deepEqual([gathered([]), middleOfSpots([])], [[], null])
})

test('the middle trip goes by people, and those that nobody can make are only in the share', () => {
  const trips = journeysUpTo(7200)
  trips.add(600, 1)
  trips.add(1200, 6)
  trips.add(1800, 2)
  trips.add(3600, 1)
  trips.add(Infinity, 10)
  assert.deepEqual(trips.found(), { shortest: 600, middle: 1200, most: 1800, longest: 3600, share: 0.5 })
  const none = journeysUpTo(7200)
  none.add(9000, 5)
  assert.equal(none.found(), null)
})

test('each trip that somebody can make has an arrow, and a change has the gain in minutes', () => {
  const pair = (from: string, to: string, minutes: number | null): TravelTime => ({ from, to, minutes, walk: 0, wait: 0, ride: 0, transfers: 0 })
  const spots = { a: { at: [-105, 39.7] as [number, number] }, b: { at: [-104.9, 39.75] as [number, number] }, c: { at: [-104.95, 39.65] as [number, number] } }
  const answer = (pairs: TravelTime[]): Times => ({ pairs, spots, grid: [0, 0], hexagons: [], counts: null })
  const now = answer([pair('a', 'b', 30), pair('b', 'a', null), pair('a', 'c', 50)])
  assert.deepEqual(tripsShown(now).map(({ path }) => !!path), [true, false, true])
  const compared: Times = { ...now, before: answer([pair('a', 'b', 45), pair('b', 'a', 60), pair('a', 'c', 52)]) }
  assert.deepEqual(tripsShown(compared).map(({ gain, at, path }) => [gain, at, !!path]), [[15, 0, true], [-60, 4, true], [2, 2, true]])
})
