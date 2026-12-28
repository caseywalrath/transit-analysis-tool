// The simulated day that the map plays: when each trip is drawn, and what is left when the day is over.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { minuteAt, tripsAt } from '../src/map/replay.ts'
import type { Drawn } from '../src/map/scene.ts'

const day = { from: 360, to: 1200, trips: [{ from: [0, 0], to: [1, 0], at: 355, pickup: 360, dropoff: 370 }, { from: [0, 0], to: [0, 2], at: 1190, pickup: 1200, dropoff: 1215 }] } as Parameters<typeof tripsAt>[0]
const points = (items: readonly Drawn[]) => items.filter(({ geometry }) => geometry.type === 'Point')

test('a trip starts at its pickup, moves in a straight line, and stays until the day is over', () => {
  const done = new Map<number, Drawn>()
  const at = (share: number) => tripsAt(day, share, done, '#123456', 'zone')
  assert.deepEqual(at(0.05), [])
  const [line, rider] = at(0.105) as [Drawn, Drawn]
  assert.deepEqual([line.properties.key, rider.geometry.type], ['trip 0', 'Point'])
  const [x, y] = (rider.geometry as GeoJSON.Point).coordinates as [number, number]
  assert.ok(Math.abs(x - 0.5) < 0.01 && y === 0)
  // One that is over is the same item each time, so that the map is not told again.
  assert.equal(at(0.4)[0], at(0.5)[0])
  assert.deepEqual([at(0.4).length, points(at(0.75)).length, at(0.8).length, points(at(0.8)).length], [1, 1, 2, 0])
  assert.deepEqual([minuteAt(day, 0), minuteAt(day, 0.9), Math.round(minuteAt(day, (0.06 + 0.71) / 2))], [360, 1200, 780])
})
