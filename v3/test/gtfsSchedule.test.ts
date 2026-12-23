import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { feedFromTexts, readFeed } from '../src/engines/gtfs/feed.ts'
import { serviceDayFromTrips, type CostTrip } from '../src/engines/gtfs/service.ts'
import { checkGolden } from './golden.ts'
import { functions } from './gtfsHelpers.ts'

interface Case { id: string; call: string; args: never[] }
const root = new URL('../../test/', import.meta.url)
const { cases } = (await import(new URL('cases/gtfs-schedule.mjs', root).href)).default as { cases: Case[] }
const golden = JSON.parse(readFileSync(new URL('golden/gtfs-schedule.json', root), 'utf8')) as Record<string, unknown>

const TEXT = 'on-screen text belongs to the interface'
// Recorded values that hold labels or notes beside their data: everything but that text is still compared, below.
const withText = cases.filter(({ id, call }) => call !== 'GtfsSchedule.reconciliationNote' && /"(label|note)":/.test(JSON.stringify(golden[id])))

await checkGolden('gtfs-schedule', functions, {
  skip: { 'GtfsSchedule.reconciliationNote': TEXT, ...Object.fromEntries(withText.map(({ id }) => [id, TEXT])) },
})

const withoutText = (value: unknown) => JSON.parse(JSON.stringify(value), (key, item) => (key === 'label' || key === 'note' ? undefined : item))

const close = (actual: unknown, expected: unknown, path: string) => {
  if (typeof actual === 'number' && typeof expected === 'number') {
    assert.ok(Math.abs(actual - expected) <= Math.max(1e-12, 1e-9 * Math.abs(expected)), `${path}: expected ${expected}, got ${actual}`)
  } else if (actual && expected && typeof actual === 'object' && typeof expected === 'object') {
    assert.deepEqual(Object.keys(actual).sort(), Object.keys(expected).sort(), path)
    for (const [key, item] of Object.entries(actual)) close(item, (expected as Record<string, unknown>)[key], `${path}.${key}`)
  } else {
    assert.equal(actual, expected, path)
  }
}

for (const { id, call, args } of withText) {
  test(`gtfs-schedule without text: ${id}`, () => {
    const run = functions[call as keyof typeof functions] as (...args: never[]) => unknown
    close(withoutText(run(...args)), withoutText(golden[id]), id)
  })
}

test('reading in slices builds the same feed, pausing and reporting as it goes', async () => {
  const stopTimes = Array.from({ length: 20000 }, (_, i) => `T${i % 100},08:00:00,08:00:00,S${i % 7},${i}`)
  const texts = { 'stops.txt': 'stop_id\nS0\n', 'stop_times.txt': `trip_id,arrival_time,departure_time,stop_id,stop_sequence\r\n${stopTimes.join('\r\n')}` }
  const shares: number[] = []
  let pauses = 0
  const feed = await readFeed(texts, { pause: () => { pauses++ }, onProgress: (share) => shares.push(share) })
  assert.deepEqual(feed, feedFromTexts(texts))
  assert.equal(feed.st.rowCount, 20000)
  assert.equal(pauses, shares.length)
  assert.ok(pauses > 2)
  assert.equal(shares.at(-1), 1)
})

// The current app counts a bus from its first trip on a transit route to its last, wherever it is in between.
const LAYOVER = { mode: 'percent', value: 15 } as const
const at = (routeId: string, blockId: string, from: number, to: number): CostTrip => ({ tripId: `${routeId}${blockId}${from}`, routeId, blockId, start: from * 60, end: to * 60, generated: false })
const vehicles = (trips: readonly CostTrip[], routeIds?: string[]): Record<string, number> => {
  const { routes, total } = serviceDayFromTrips(trips, '20260105', { layover: LAYOVER, ...(routeIds && { routeIds }) })
  return { ...Object.fromEntries(Object.entries(routes).map(([id, row]) => [id, row.peakVehicles])), all: total.peakVehicles }
}

test('a bus counts for a transit route only while it works there', () => {
  // Three buses take turns: at any time one is on A and two are on B.
  const trips = ['x', 'y', 'z'].flatMap((block, turn) => Array.from({ length: 9 }, (_, i) => at((i + turn) % 3 === 0 ? 'A' : 'B', block, 360 + i * 60, 420 + i * 60)))
  assert.deepEqual(vehicles(trips), { A: 1, B: 2, all: 3 })
  // One analyzed alone needs what it does among the others, and both together need every bus.
  assert.deepEqual(vehicles(trips, ['A']), { A: 1, all: 1 })
  assert.deepEqual(vehicles(trips, ['A', 'B']), { A: 1, B: 2, all: 3 })
})

test('the wait before another transit route belongs to the one it came from, up to an hour', () => {
  const next = (from: number) => [at('A', 'x', 360, 400), at('B', 'x', from, from + 40), at('A', 'y', 410, 450)]
  assert.equal(vehicles(next(420)).A, 2)
  // Gone for longer, it was not waiting.
  assert.equal(vehicles(next(480)).A, 1)
})

test('a bus that stays on one transit route counts through its breaks, as does every bus in the network', () => {
  const trips = [at('A', 'x', 360, 400), at('A', 'x', 600, 640), at('A', 'y', 420, 460), at('B', 'z', 360, 400), at('C', 'z', 600, 640)]
  assert.deepEqual(vehicles(trips), { A: 2, B: 1, C: 1, all: 3 })
})

test('trips of one bus that overlap are still one bus, and those without a bus are one each', () => {
  assert.deepEqual(vehicles([at('A', 'x', 360, 420), at('A', 'x', 400, 460)]), { A: 1, all: 1 })
  assert.deepEqual(vehicles([at('A', '', 360, 420), at('A', '', 425, 485), at('A', '', 440, 500)]), { A: 2, all: 2 })
})
