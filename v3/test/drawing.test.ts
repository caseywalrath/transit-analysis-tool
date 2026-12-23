import assert from 'node:assert/strict'
import { afterEach, mock, test } from 'node:test'
import { wayBetween } from '../src/data/streetRouting.ts'
import { areaSqMi, ringSqMi } from '../src/engines/areas.ts'
import { joinAreas } from '../src/engines/clip.ts'
import type { XY } from '../src/engines/boxHits.ts'
import type { LngLat } from '../src/engines/paths.ts'
import { snap, stretchAt } from '../src/map/snap.ts'
import { addFeature, nextName } from '../src/project/add.ts'
import { createProjectStore } from '../src/project/store.ts'
import type { Feature } from '../src/project/types.ts'
import { sampleProject } from './fixtures/sample.ts'

afterEach(() => mock.restoreAll())

// One degree is a hundred pixels.
const project = ([lng, lat]: LngLat): XY => [lng * 100, -lat * 100]
const point: Feature = { type: 'point', id: 'p', name: 'p', at: [1, 0], role: null }
const line: Feature = { type: 'line', id: 'l', name: 'l', path: [[0, 0.02], [2, 0.02]] }

test('snapping prefers a point, then a corner, then the line', () => {
  assert.deepEqual(snap([102, 0], [line, point], project, 10), { at: [1, 0], to: 'point' })
  assert.deepEqual(snap([3, 0], [line, point], project, 10), { at: [0, 0.02], to: 'corner' })
  const onLine = snap([50, 1], [line, point], project, 10)!
  assert.equal(onLine.to, 'line')
  assert.ok(Math.abs(onLine.at[0] - 0.5) < 1e-9)
  assert.equal(snap([50, 40], [line, point], project, 10), null)
  assert.equal(snap([100, 0], [{ type: 'text', id: 't', name: 't', at: [1, 0], text: 'T' }], project, 10), null)
  assert.equal(stretchAt([150, 0], [[0, 0], [1, 0], [2, 0]], project, 5)!.segIndex, 1)
})

test('areas are measured on the globe, without their holes', () => {
  const square = (lng: number, lat: number, size: number): LngLat[] => [[lng, lat], [lng + size, lat], [lng + size, lat + size], [lng, lat + size], [lng, lat]]
  // A tenth of a degree: 6.907 miles north to south, narrower by the cosine of the latitude east to west.
  const outer = square(-105, 39.7, 0.1)
  const expected = 6.9094 * 6.9094 * Math.cos((39.75 * Math.PI) / 180)
  assert.ok(Math.abs(ringSqMi(outer) / expected - 1) < 0.002, `${ringSqMi(outer)} is not near ${expected}`)
  assert.equal(ringSqMi(outer.toReversed()), ringSqMi(outer))
  const hole = square(-104.98, 39.72, 0.05)
  assert.ok(Math.abs(areaSqMi([[outer, hole]]) / areaSqMi([[outer]]) - 0.75) < 0.001)
  assert.equal(joinAreas([[outer], [square(-104.95, 39.75, 0.1)]]).length, 1)
  assert.equal(joinAreas([[outer], [square(-104, 39.7, 0.1)]]).length, 2)
})

test('new drawings are numbered after the highest and go on top of the list', () => {
  const store = createProjectStore(sampleProject())
  let id = ''
  store.edit('Draw', (draft) => {
    addFeature(draft, { type: 'line', path: [[0, 0], [1, 1]], name: 'Line 7' })
    id = addFeature(draft, { type: 'line', path: [[0, 0], [1, 1]] })
  })
  assert.equal(store.get().features[id]!.name, 'Line 8')
  assert.equal(store.get().order[0], id)
  assert.equal(nextName(store.get(), 'Polygon'), 'Polygon 1')
})

test('new drawings are named for what they are, lines alike whether they follow streets or not', () => {
  const store = createProjectStore(sampleProject())
  const path: LngLat[] = [[0, 0], [1, 1]]
  let ids: string[] = []
  store.edit('Draw', (draft) => {
    ids = [
      addFeature(draft, { type: 'line', path }), addFeature(draft, { type: 'route', path, waypoints: [0, 1] }),
      ...(['stop', null, null, 'stop'] as const).map((role) => addFeature(draft, { type: 'point', at: [0, 0], role })),
    ]
  })
  assert.deepEqual(ids.map((id) => store.get().features[id]!.name), ['Line 1', 'Line 2', 'Stop 1', 'Point 1', 'Point 2', 'Stop 2'])
})

test('street routing asks a second server, remembers, and knows no way from no answer', async () => {
  const asked: string[] = []
  const replies = [
    () => new Response('', { status: 503 }),
    () => Response.json({ code: 'Ok', routes: [{ geometry: { coordinates: [[0, 0], [0, 1], [1, 1]] } }] }),
    () => Response.json({ code: 'NoRoute' }),
  ]
  mock.method(globalThis, 'fetch', async (url: string) => {
    asked.push(new URL(url).host)
    return (replies.shift() ?? (() => new Response('', { status: 503 })))()
  })
  assert.equal((await wayBetween([0, 0], [1, 1]))!.length, 3)
  assert.equal((await wayBetween([0, 0], [1, 1]))!.length, 3)
  assert.deepEqual(asked, ['router.project-osrm.org', 'routing.openstreetmap.de'])
  assert.equal(await wayBetween([0, 0], [2, 2]), null)
  await assert.rejects(wayBetween([0, 0], [3, 3]))
})
