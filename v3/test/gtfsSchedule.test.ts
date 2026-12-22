import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { feedFromTexts, readFeed } from '../src/engines/gtfs/feed.ts'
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
