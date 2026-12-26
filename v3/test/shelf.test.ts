import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { createShelf, onShelf, roomFor, setRoom } from '../src/data/shelf.ts'

const feeds = createShelf<number | null>('feed', (size) => size)
const jobs = createShelf<number>('jobs', (size) => size)
let reads: string[] = []
const take = (shelf: typeof feeds, key: string, size: number | null) => shelf.take(key, async () => { reads.push(key); return size })
beforeEach(() => { reads = []; setRoom(100) })
afterEach(() => { feeds.keepOnly(new Set()); jobs.keepOnly(new Set()) })

test('what is on the shelf is not read again, and small ones are not limited in number', async () => {
  for (const key of ['a', 'b', 'c', 'd', 'e', 'a', 'b']) await take(feeds, key, 20)
  assert.deepEqual(reads, ['a', 'b', 'c', 'd', 'e'])
})
test('when room runs out, what was used longest ago goes first, of whatever kind', async () => {
  await take(jobs as typeof feeds, 'utah', 40)
  await take(feeds, 'a', 40)
  await take(jobs as typeof feeds, 'utah', 40)
  await take(feeds, 'b', 40)
  assert.deepEqual(onShelf(), ['jobs:utah', 'feed:b'])
})
test('one that takes more than all the room stays while it is the last one used', async () => {
  await take(feeds, 'a', 10)
  await take(feeds, 'huge', 500)
  assert.deepEqual(onShelf(), ['feed:huge'])
  await take(feeds, 'a', 10)
  assert.deepEqual(onShelf(), ['feed:a'])
})
test('two that ask at once share one reading, and a failure or a missing file is asked for again', async () => {
  assert.deepEqual(await Promise.all([take(feeds, 'a', 1), take(feeds, 'a', 1)]), [1, 1])
  assert.deepEqual(reads, ['a'])
  assert.equal(await take(feeds, 'gone', null), null)
  await assert.rejects(feeds.take('bad', () => Promise.reject(new Error('no'))))
  assert.deepEqual(onShelf(), ['feed:a'])
  assert.equal(await take(feeds, 'gone', 3), 3)
})
test('letting go of feeds leaves other things, and one that is still being read', async () => {
  await take(feeds, 'a', 1)
  await take(feeds, 'b', 1)
  await take(jobs as typeof feeds, 'utah', 1)
  let finish = (_: number) => {}
  const reading = feeds.take('c', () => new Promise<number>((resolve) => { finish = resolve }))
  feeds.keepOnly(new Set(['b']))
  assert.deepEqual(onShelf(), ['feed:b', 'jobs:utah', 'feed:c'])
  finish(5)
  assert.equal(await reading, 5)
})
test('a device with less memory gets less room', () => {
  assert.ok(roomFor(2) < roomFor(4) && roomFor(4) < roomFor(undefined) && roomFor(undefined) < roomFor(8))
})
