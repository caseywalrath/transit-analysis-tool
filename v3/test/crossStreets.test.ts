import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { simplify, streetsAlong } from '../src/data/crossStreets.ts'
import { parseWays } from '../src/data/overpass.ts'
import type { LngLat } from '../src/engines/paths.ts'

const way = (name: string | undefined, ...points: LngLat[]) => ({ type: 'way', id: 1, tags: { highway: 'residential', name }, geometry: points.map(([lon, lat]) => ({ lat, lon })) })
const reply = { elements: [way('Race St', [-104.96, 39.7], [-104.96, 39.8]), way(undefined, [0, 0], [1, 1]), way('Stub', [0, 0])] }
const path: LngLat[] = [[-105, 39.74], [-104.99, 39.74001], [-104.98, 39.74], [-104.98, 39.75]]
afterEach(() => mock.restoreAll())

test('ways need a line, and an answer without ways is not an answer', () => {
  assert.deepEqual(parseWays(reply).map(({ path }) => path.length), [2, 2])
  assert.deepEqual(parseWays({ elements: [] }), [])
  assert.throws(() => parseWays(null))
})
test('simplifying keeps the ends and the corners', () => {
  assert.deepEqual(simplify(path, 60), [path[0], path[2], path[3]])
  const loop: LngLat[] = [[0, 0], [0, 1], [1, 1], [0, 0]]
  assert.deepEqual(simplify(loop, 60), loop)
})
test('the second server is asked when the first fails, and an answer is remembered', async () => {
  const asked: string[] = []
  mock.method(globalThis, 'fetch', async (url: string) => {
    asked.push(new URL(url).host)
    return asked.length === 1 ? new Response('', { status: 504 }) : new Response(JSON.stringify(reply))
  })
  // One of the two has no name.
  assert.deepEqual(await streetsAlong(path), [{ name: 'Race St', path: [[-104.96, 39.7], [-104.96, 39.8]] }])
  await streetsAlong(path)
  assert.deepEqual(asked, ['overpass-api.de', 'overpass.private.coffee'])
})
test('an answer cut short counts as none', async () => {
  mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ elements: [], remark: 'runtime error: Query timed out in "query" at line 1 after 21 seconds.' })))
  await assert.rejects(streetsAlong([[5, 5], [6, 5]]))
})
test('when no server answers it fails', async () => {
  mock.method(globalThis, 'fetch', async () => new Response('', { status: 504 }))
  await assert.rejects(streetsAlong([[0, 0], [1, 0]]))
})
