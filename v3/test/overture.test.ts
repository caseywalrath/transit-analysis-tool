// Streets as Overture Maps publishes them, against OpenStreetMap's own answer and the walks the current app recorded.
// fixtures/near/record-tiles.mjs made the sample.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, mock, test } from 'node:test'
import { gunzipSync } from 'fflate'
import { findArea } from '../src/data/near.ts'
import { askOvertureAgain } from '../src/data/overture.ts'
import { waysNear } from '../src/data/streetMap.ts'
import { tilesIn } from '../src/data/streetTiles.ts'
import { areaSqMi, circle } from '../src/engines/areas.ts'
import { lengthMi, type LngLat } from '../src/engines/paths.ts'
import type { Box } from '../src/engines/prefetchGrid.ts'
import { isWalkable, type Way } from '../src/engines/streets.ts'

const read = (name: string) => readFileSync(new URL(`fixtures/near/${name}`, import.meta.url))
const file = read('streets.pmtiles')
const osm = JSON.parse(new TextDecoder().decode(gunzipSync(read('streets.json.gz')))) as { elements: { id: number; tags: Record<string, string>; geometry: { lat: number; lon: number }[] }[] }
const { walks } = JSON.parse(read('expected.json').toString()) as { walks: Record<string, { points: LngLat[]; km: number; area: { sqMi: number } }> }
const { points: [CAPITOL], km, area } = walks['capitol 5']!
const walkOf = (miles: number) => ({ straight: [], paths: [], parts: [], walks: [{ places: [{ id: 'capitol', at: CAPITOL! }], miles, delays: { major: 0, minor: 0 } }], closed: [], links: [] })
const FIVE_MINUTES = walkOf(km / 1.609344)
const pause = async () => {}
const refused = () => new Response('', { status: 403 })

/** Serves these monthly files, and Overpass when it is up. Returns the addresses asked for. */
function serve({ listed = [], there = listed, overpass = false }: { listed?: string[]; there?: string[]; overpass?: boolean }): string[] {
  const asked: string[] = []
  mock.method(globalThis, 'fetch', async (address: string, { headers }: { headers: Record<string, string> }) => {
    asked.push(address)
    if (address.includes('list-type')) return listed.length ? new Response(`<L><Prefix>tiles/</Prefix>${listed.map((name) => `<CommonPrefixes><Prefix>tiles/${name}/</Prefix></CommonPrefixes>`).join('')}</L>`) : refused()
    if (there.some((name) => address.endsWith(`tiles/${name}/transportation.pmtiles`))) {
      const [from, to] = /bytes=(\d+)-(\d+)/.exec(headers.Range!)!.slice(1).map(Number)
      return new Response(file.subarray(from, to! + 1), { status: 206 })
    }
    return overpass && address.includes('overpass') ? new Response(JSON.stringify(osm)) : refused()
  })
  return asked
}
const areaFrom = async (...asked: Parameters<typeof findArea>) => {
  const found = await findArea(...asked)
  assert.ok(found && found !== 'tooLarge')
  return found
}
afterEach(() => {
  mock.restoreAll()
  askOvertureAgain()
})

test('the walking area comes from another server when the street file cannot be reached', async () => {
  serve({})
  assert.equal(await findArea(FIVE_MINUTES, { pause }), null)
  const asked = serve({ overpass: true })
  const found = await areaFrom(FIVE_MINUTES, { pause })
  assert.ok(Math.abs(areaSqMi(found.parts) / area.sqMi - 1) < 0.01)
  assert.equal(asked.filter((address) => address.includes('overpass')).length, 1)
  // The street file is left alone for a while, and then asked for again.
  const before = asked.length
  await findArea(walkOf(0.2), { pause })
  assert.equal(asked.length, before)
  const later = Date.now() + 6 * 60_000
  mock.method(Date, 'now', () => later)
  await findArea(walkOf(0.2), { pause })
  assert.ok(asked.length > before)
})

test('the newest file that is there is read, and gives the walk the current app recorded', async () => {
  const asked = serve({ listed: ['2026-11-18.0', '2027-01-20.0', '2026-12-16.0'], there: ['2026-11-18.0', '2026-12-16.0'] })
  const found = await areaFrom(FIVE_MINUTES, { pause })
  assert.ok(Math.abs(areaSqMi(found.parts) / area.sqMi - 1) < 0.01, `${areaSqMi(found.parts)}, expected ${area.sqMi}`)
  assert.ok(found.streets.some(({ name, isMajor }) => name === 'East Colfax Avenue' && isMajor))
  assert.ok(asked.at(-1)!.includes('2026-12-16.0'))
  const before = asked.length
  await findArea(walkOf(0.2), { pause })
  assert.equal(asked.length, before)
})

test('places spread over a whole region are too many streets to load', async () => {
  const asked = serve({})
  const places = Array.from({ length: 90 }, (_, i) => ({ id: `${i}`, at: [-105.5 + (i % 10) * 0.1, 39.4 + Math.floor(i / 10) * 0.1] as [number, number] }))
  assert.equal(await findArea({ ...FIVE_MINUTES, walks: [{ ...FIVE_MINUTES.walks[0]!, places }] }, { pause }), 'tooLarge')
  assert.equal(asked.length, 0)
})

test('several places are one area, each spot in it once', async () => {
  serve({})
  const [lng, lat] = CAPITOL!
  const found = await areaFrom({ ...FIVE_MINUTES, straight: [0, 0.002, 1].map((east) => ({ id: `${east}`, at: [lng + east, lat], miles: 0.25 })) }, { pause })
  const one = areaSqMi([[circle([lng, lat], 0.25)]])
  assert.equal(found.parts.length, 2)
  assert.ok(areaSqMi(found.parts) > one * 2.2 && areaSqMi(found.parts) < one * 2.35, `${areaSqMi(found.parts) / one}`)
  assert.equal(found.isFar, false)
  // In the middle of an ocean.
  const far = await areaFrom({ ...FIVE_MINUTES, walks: [{ ...FIVE_MINUTES.walks[0]!, places: [{ id: 'capitol', at: CAPITOL! }, { id: 'sea', at: [-150, 30] }] }] }, { pause })
  assert.equal(far.isFar, true)
  assert.equal(far.parts.length, 2)
})

test('streets keep the number, name, kind and walking rules they have in OpenStreetMap', async () => {
  serve({})
  const near: Box = [-104.9835, 39.7365, -104.9775, 39.7405]
  const ways = new Map(osm.elements.map(({ id, tags }) => [id, { kind: tags.highway!, foot: tags.foot, name: tags.name }]))
  const pieces = (await waysNear([near], pause)).ways.filter(({ path }) => lengthMi(path) > 0.003)
  assert.ok(pieces.length > 500)
  let known = 0
  for (const piece of pieces) {
    const way = ways.get(piece.id)
    if (!way) continue
    known++
    assert.equal(piece.kind, way.kind)
    assert.equal(piece.name, way.name, `${piece.id}`)
    assert.equal(isWalkable(piece), isWalkable({ ...way, id: 0, path: [] } as Way), `${piece.id}`)
  }
  assert.ok(known > pieces.length * 0.95)
})

test('streets go on across the edges of tiles', async () => {
  serve({})
  const pieces = (await waysNear([[-104.9875, 39.7340, -104.9735, 39.7430]], pause)).ways as readonly (Way & { of: string })[]
  // The tiles meet at this meridian.
  const [edge] = tilesIn([-104.98, 39.74, -104.98, 39.74]).map(({ col }) => (col / 2 ** 14) * 360 - 180)
  const ends = new Map<string, string[]>()
  for (const { of, path } of pieces) for (const [lng, lat] of [path[0]!, path.at(-1)!]) if (Math.abs(lng - edge!) < 1e-9) ends.set(of, [...ends.get(of) ?? [], String(lat)])
  assert.ok(ends.size > 5)
  const met = [...ends.values()].filter((all) => all.length % 2 === 0 && new Set(all).size === all.length / 2)
  assert.ok(met.length >= ends.size - 1, `${met.length} of ${ends.size}`)
})
