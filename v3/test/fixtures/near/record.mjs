// Records what the current app answers for a mile of central Denver, for test/near.test.ts to compare with.
// streets.json.gz: OpenStreetMap ways, 2026-12-22. census.json.gz: 2020 census areas and blocks, 2024 ACS residents, 2023 LODES jobs.
// Run from v3/: node test/fixtures/near/record.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { gunzipSync } from 'node:zlib'

const here = import.meta.dirname
const root = join(here, '../../../..')
const read = (name) => JSON.parse(gunzipSync(readFileSync(join(here, `${name}.json.gz`))))
const [streets, census] = [read('streets'), read('census')]

const inert = new Proxy(function () {}, { get: (_, key) => (key === 'then' || key === Symbol.toPrimitive ? undefined : inert), apply: () => inert, construct: () => inert })
const blocks = { type: 'FeatureCollection', features: census.blocks.features.map(({ attributes }) => ({ type: 'Feature', geometry: null, properties: attributes })) }
const reply = (data) => {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })
}
const App = { map: null, setStatus() {}, networkStore: null }
const sandbox = {
  App, console, performance, setTimeout, clearTimeout, URLSearchParams, TextDecoder, TextEncoder, CustomEvent, Response,
  document: { getElementById: () => null, addEventListener() {}, createElement: () => inert, querySelector: () => null, querySelectorAll: () => [] },
  fetch: async (url) => reply(String(url).includes('overpass') ? streets : blocks),
  addEventListener() {}, dispatchEvent() {}, localStorage: { getItem: () => null, setItem() {} },
}
sandbox.window = sandbox.self = sandbox.globalThis = sandbox
vm.createContext(sandbox)
for (const file of ['test/ui-screens/vendor/turf.min.js', 'js/core/walk-cost.js', 'js/core/road-network.js', 'js/core/network-connectors.js', 'js/core/connector-graph.js', 'js/core/walk-shape.js', 'js/core/apportion.js', 'js/core/census.js', 'js/core/lodes.js']) {
  vm.runInContext(readFileSync(join(root, file), 'utf8'), sandbox, { filename: file })
}
const { turf } = sandbox
App.bboxStringFromFeature = (feature) => turf.bbox(feature).join(',')
if (!await App.fetchRoadNetworkForExtent(turf.bboxPolygon([-104.990, 39.730, -104.966, 39.747]))) throw new Error('No streets')

const MPH = 1.609344
const sites = { capitol: [-104.9805, 39.7385], cheesman: [-104.9702, 39.7331], alley: [-104.9762, 39.7411] }
const km = (minutes) => 3.1 * MPH * minutes / 60
const round = (feature) => JSON.parse(JSON.stringify(feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates, (_, value) => (typeof value === 'number' ? Number(value.toFixed(6)) : value)))
const sqMi = (feature) => turf.area(feature) / 2_589_988.110336
const area = (feature) => ({ sqMi: sqMi(feature), parts: round(feature) })
/** Every twentieth corner reached, so a wrong distance anywhere shows. */
const distances = (map, skip) => Object.fromEntries([...map].filter(([key]) => key !== skip).sort(([a], [b]) => (a < b ? -1 : 1)).filter((_, i) => i % 20 === 0).map(([key, distance]) => [key, Number(distance.toFixed(7))]))

async function people(feature) {
  const out = {}
  for (const level of ['blockGroups', 'tracts']) {
    const areas = census[level].features.filter((one) => turf.booleanIntersects(one, feature))
    const values = new Map(areas.map(({ properties: { GEOID } }) => [GEOID, Number(census.residents[GEOID])]))
    for (const [method, partial] of [['blockPop', 'residents'], ['area', 'land'], ['whole', 'whole']]) {
      const { fractions, methodUsed } = await App.computeApportionFractions(feature, areas, method)
      if (methodUsed !== method) throw new Error('Blocks were not read')
      out[`${level}.${partial}`] = App.aggregateWithinUnion(feature, areas, values, 'sum', { fractions }).value
    }
  }
  const inside = await App.fetchBlocksInternalPointsInUnion(feature)
  out.jobs = [...inside].reduce((sum, geoid) => sum + (census.jobs[geoid] ?? 0), 0)
  return out
}

const expected = { walks: {}, straight: {} }
const record = async (name, points, budgetKm, options) => {
  const { polygon, snapped } = App.multiWalkPolygon(points.map((lngLat, id) => ({ lngLat, id })), budgetKm, options)
  const map = App.computeMultiWalkCostMap(points.map((lngLat, id) => ({ lngLat, id })), budgetKm, options).distMap
  expected.walks[name] = { points, km: budgetKm, snapped, corners: map.size, distances: distances(map), area: area(polygon), people: await people(polygon) }
}
for (const [name, at] of Object.entries(sites)) for (const minutes of [5, 10]) await record(`${name} ${minutes}`, [at], km(minutes))
await record('three sites', Object.values(sites), 0.25 * MPH)
// Delays count from the first corner on, which only the single-site form does.
const crossing = { major: km(1), minor: km(0.25) }
expected.delayed = { point: sites.capitol, km: km(10), majorSec: 60, minorSec: 15, corners: App.computeWalkshed(sites.capitol, km(10), { crossingPenaltyKm: crossing }).reachableCount - 1 }
const closed = [...new Set(App.getWalkNetworkSegments().filter(({ name }) => name === 'East Colfax Avenue').map(({ wayId }) => wayId))]
App.setExcludedWays(closed)
await record('Colfax closed', [sites.capitol], km(10))
expected.walks['Colfax closed'].closed = closed
App.setExcludedWays([])
const link = [[-104.9716, 39.7352], [-104.9689, 39.7318]]
App.setNetworkConnectors([{ id: 'link', coords: link }], { snapToleranceKm: 50 * 0.0003048 })
await record('with a link', [sites.cheesman], km(5))
expected.walks['with a link'].link = link

for (const [name, at] of Object.entries(sites)) {
  const circle = turf.circle(turf.point(at), 0.25, { units: 'miles', steps: 64 })
  expected.straight[name] = { at, miles: 0.25, area: area(circle), people: await people(circle) }
}
writeFileSync(join(here, 'expected.json'), JSON.stringify(expected))
for (const [name, { km: budget, corners, area: { sqMi: size }, people: { jobs, ...rest } }] of Object.entries(expected.walks)) console.log(name, budget.toFixed(3), corners, size.toFixed(4), Math.round(rest['blockGroups.residents']), Math.round(rest['blockGroups.land']), jobs)
console.log(expected.delayed, closed.length)
for (const [name, { area: { sqMi: size }, people: found }] of Object.entries(expected.straight)) console.log(name, size.toFixed(4), JSON.stringify(found))
