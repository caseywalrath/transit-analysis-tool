// The area around a place, and who lives and works in it, against what the current app answers for a mile of central Denver.
// fixtures/near/record.mjs made the recording.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { gunzipSync } from 'fflate'
import type { FeatureCollection, MultiPolygon, Polygon } from 'geojson'
import { areaSqMi, circle } from '../src/engines/areas.ts'
import { walkArea } from '../src/engines/near.ts'
import type { LngLat } from '../src/engines/paths.ts'
import { blocksInside, marginOf, sharesInside, sumOf, type Block, type CensusArea, type Estimate, type Partial } from '../src/engines/people.ts'
import { buildStreets, cornerKey, snapToStreet, walkFrom, type Way } from '../src/engines/streets.ts'
import { crosses } from '../src/engines/walkShape.ts'

const file = (name: string) => readFileSync(new URL(`fixtures/near/${name}`, import.meta.url))
const unpack = (name: string): unknown => JSON.parse(new TextDecoder().decode(gunzipSync(file(name))))
const KM_PER_MI = 1.609344
/** The current app measures lengths on a globe of the mean radius and areas on one of the radius at the equator. Here both use the mean. */
const MEAN_RADIUS = (6371.0088 / 6378.137) ** 2

const ways: Way[] = (unpack('streets.json.gz') as { elements: { id: number; tags: Record<string, string>; geometry: { lat: number; lon: number }[] }[] }).elements
  .map(({ id, tags, geometry }) => ({ id, kind: tags.highway!, foot: tags.foot, name: tags.name, path: geometry.map(({ lat, lon }): LngLat => [lon, lat]) }))
type Census2020 = FeatureCollection<Polygon | MultiPolygon, { GEOID: string; POP100: number; HU100: number }>
const census = unpack('census.json.gz') as Record<'blockGroups' | 'tracts', Census2020> & {
  blocks: { features: { attributes: { GEOID: string; INTPTLAT: string; INTPTLON: string; POP100: number; HU100: number } }[] }
  residents: Record<string, string>
  jobs: Record<string, number>
}
const areasOf = ({ features }: Census2020): CensusArea[] => features.map(({ geometry, properties: { GEOID, POP100, HU100 } }) =>
  ({ geoid: GEOID, pop: POP100, homes: HU100, parts: (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as LngLat[][][] }))
const areas = { blockGroups: areasOf(census.blockGroups), tracts: areasOf(census.tracts) }
const blocks: Block[] = census.blocks.features.map(({ attributes: { GEOID, INTPTLAT, INTPTLON, POP100, HU100 } }) => ({ geoid: GEOID, at: [Number(INTPTLON), Number(INTPTLAT)], pop: POP100, homes: HU100 }))

interface Area { sqMi: number; parts: LngLat[][][] }
interface Recorded { points: LngLat[]; km: number; corners: number; distances: Record<string, number>; area: Area; people: Record<string, number>; closed?: number[]; link?: LngLat[] }
const recorded = JSON.parse(file('expected.json').toString()) as {
  walks: Record<string, Recorded>
  straight: Record<string, { at: LngLat; miles: number; area: Area; people: Record<string, number> }>
  delayed: { point: LngLat; km: number; majorSec: number; minorSec: number; corners: number }
}
const isWithin = (value: number, expected: number, share: number, what: string) => assert.ok(Math.abs(value - expected) <= expected * share, `${what}: ${value}, expected ${expected}`)
const reached = (miles: Float64Array) => miles.filter(Number.isFinite).length

function assertPeople(parts: LngLat[][][], people: Record<string, number>): void {
  const inside = blocksInside(parts, blocks)
  for (const level of ['blockGroups', 'tracts'] as const) {
    for (const partial of ['residents', 'land', 'whole'] satisfies Partial[]) {
      isWithin(sumOf(sharesInside(parts, areas[level], inside, partial), (geoid) => Number(census.residents[geoid])), people[`${level}.${partial}`]!, partial === 'land' ? 5e-5 : 1e-6, `${level}, ${partial}`)
    }
  }
  assert.equal(inside.reduce((sum, { geoid }) => sum + (census.jobs[geoid] ?? 0), 0), people.jobs)
}

for (const [name, { points, km, corners, distances, area, people, closed = [], link }] of Object.entries(recorded.walks)) {
  test(`along streets matches the current app: ${name}`, () => {
    const streets = buildStreets(ways, { closed: new Set(closed), links: link && [{ id: 'link', path: link }] })
    const { miles } = walkFrom(streets, points, km / KM_PER_MI)
    assert.equal(reached(miles), corners)
    const at = new Map(streets.corners.map((corner, i) => [cornerKey(corner), miles[i]! * KM_PER_MI]))
    for (const [key, distance] of Object.entries(distances)) assert.ok(Math.abs(at.get(key)! - distance) < 1e-5, `${key}: ${at.get(key)}, expected ${distance}`)
    // The outline is traced on a grid that starts elsewhere, so its area is only close.
    const { parts, missed } = walkArea(streets, points, km / KM_PER_MI)
    isWithin(areaSqMi(parts), area.sqMi * MEAN_RADIUS, 0.01, 'square miles')
    assert.deepEqual(missed, [])
    assert.ok(!crosses(parts))
    assertPeople(area.parts, people)
  })
}

for (const [name, { at, miles, area, people }] of Object.entries(recorded.straight)) {
  test(`a straight line matches the current app: ${name}`, () => {
    const parts = [[circle(at, miles)]]
    isWithin(areaSqMi(parts), area.sqMi * MEAN_RADIUS, 1e-6, 'square miles')
    assertPeople(parts, people)
  })
}

test('crossing streets takes time, and crossing paths does not', () => {
  const { point, km, majorSec, minorSec, corners } = recorded.delayed
  const perSec = (3.1 / 3600)
  const delays = { major: majorSec * perSec, minor: minorSec * perSec }
  const walk = (kinds: Way[]) => reached(walkFrom(buildStreets(kinds), [point], km / KM_PER_MI, delays).miles)
  // The current app waits wherever paths meet too, which cuts walks along mapped sidewalks short.
  assert.equal(walk(ways.map((way) => (['footway', 'path', 'steps', 'pedestrian', 'cycleway'].includes(way.kind) && way.foot !== 'no' ? { ...way, kind: 'service' } : way))), corners)
  const kept = walk(ways)
  assert.ok(kept > corners * 1.5 && kept < recorded.walks['capitol 10']!.corners)
})
test('the margin of error of a sum is the root of the squares, with one of those around nobody', () => {
  const survey: Record<string, Estimate> = { a: { value: 100, margin: 30 }, b: { value: 200, margin: 80 }, empty: { value: 0, margin: 12 }, bare: { value: 0, margin: 10 }, unknown: { value: 5, margin: null } }
  const margin = (shares: Record<string, number>) => marginOf(new Map(Object.entries(shares)), (geoid) => survey[geoid])
  assert.equal(margin({ a: 1, b: 0.5 }), 50)
  assert.equal(margin({ a: 1, b: 0.5, empty: 1, bare: 1, gone: 1 }), Math.sqrt(2500 + 144))
  assert.equal(margin({ a: 1, unknown: 0.1 }), null)
})
