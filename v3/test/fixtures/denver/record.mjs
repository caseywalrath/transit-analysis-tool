// Records what the current app answers for the Denver reference project, for test/analyses.test.ts to compare with.
// session.json: five transit routes with 94 stops, three hub sites, a concept line and a study area, saved by the current app.
// census.json.gz: 2020 census areas and blocks, 2024 ACS, 2023 LODES jobs, for what touches the study area.
// Run from v3/: node test/fixtures/denver/record.mjs
import { readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import vm from 'node:vm'
import { gunzipSync } from 'node:zlib'

const here = import.meta.dirname
const root = join(here, '../../../..')
const session = JSON.parse(readFileSync(join(here, 'session.json')))
const census = JSON.parse(gunzipSync(readFileSync(join(here, 'census.json.gz'))))

const inert = new Proxy(function () {}, { get: (_, key) => (key === 'then' || key === Symbol.toPrimitive ? undefined : inert), apply: () => inert, construct: () => inert })
const blocks = { type: 'FeatureCollection', features: census.blocks.features.map(({ attributes }) => ({ type: 'Feature', geometry: null, properties: attributes })) }
const reply = (data) => {
  const bytes = new TextEncoder().encode(JSON.stringify(data))
  return new Response(bytes, { headers: { 'Content-Length': String(bytes.length) } })
}
const App = { map: null, setStatus() {}, networkStore: null, points: session.points, lines: session.lines, routes: session.routes, polygons: session.polygons }
const sandbox = {
  App, console, performance, setTimeout, clearTimeout, URLSearchParams, TextDecoder, TextEncoder, CustomEvent, Response,
  document: { getElementById: () => null, addEventListener() {}, createElement: () => inert, querySelector: () => null, querySelectorAll: () => [] },
  fetch: async () => reply(blocks),
  addEventListener() {}, dispatchEvent() {}, localStorage: { getItem: () => null, setItem() {} },
}
sandbox.window = sandbox.self = sandbox.globalThis = sandbox
vm.createContext(sandbox)
for (const file of ['test/ui-screens/vendor/turf.min.js', 'js/core/apportion.js', 'js/core/census.js', 'js/core/lodes.js', 'js/core/module-buffers.js']) {
  vm.runInContext(readFileSync(join(root, file), 'utf8'), sandbox, { filename: file })
}
const { turf } = sandbox
App.bboxStringFromFeature = (feature) => turf.bbox(feature).join(',')

const { cells, rows } = census.surveys.blockGroup
const valuesOf = (cell) => new Map(Object.entries(rows).map(([geoid, row]) => [geoid, row[cells.indexOf(cell) * 2]]))
const [residents, households] = [valuesOf('B01003_001'), valuesOf('B11001_001')]
async function count(feature) {
  const areas = census.blockGroups.features.filter((one) => turf.booleanIntersects(one, feature))
  const { fractions, methodUsed } = await App.computeApportionFractions(feature, areas, 'blockPop')
  if (methodUsed !== 'blockPop') throw new Error('Blocks were not read')
  const sum = (values) => App.aggregateWithinUnion(feature, areas, values, 'sum', { fractions }).value
  const inside = await App.fetchBlocksInternalPointsInUnion(feature)
  return { residents: sum(residents), households: sum(households), jobs: [...inside].reduce((total, geoid) => total + (census.jobs[geoid] ?? 0), 0) }
}

const [area] = session.polygons
const stopsOf = (route) => App.associatedStopPoints('route', route)
/** The current app draws 32 sides around a stop here, and 64 around a point elsewhere. */
const around = (routes, miles, steps) => App.foldAnalysisUnion(routes.flatMap(stopsOf).map(({ geometry }) => turf.circle(geometry, miles, { units: 'miles', steps })))
const isFrequent = ({ properties }) => Math.min(...properties.attributes.service.weekday.map(({ frequency }) => frequency)) <= 15
const expected = { area: await count(area), coverage: {}, buffers: {} }
for (const miles of [0.5, 0.25]) {
  for (const sides of [32, 64]) {
    const near = async (routes) => count(turf.intersect(around(routes, miles, sides), area))
    const found = { all: await near(session.routes), frequent: await near(session.routes.filter(isFrequent)), routes: {} }
    if (sides === 64) for (const route of session.routes) found.routes[route.properties.attributes.serviceId] = await near([route])
    expected.coverage[`${miles} mi, ${sides} sides`] = found
  }
}
for (const [name, feature] of [['Speer–Leetsdale concept', session.lines[0]], ['24 University', session.routes[4]]]) {
  const buffer = App.buildAnalysisBuffer(feature, 0.5)
  expected.buffers[name] = { ...await count(buffer), squareMeters: turf.area(buffer) }
}
writeFileSync(join(here, 'expected.json'), `${JSON.stringify(expected, null, 1)}\n`)
const share = (part, whole) => `${Math.round(part)} (${(part / whole * 100).toFixed(1)}%)`
for (const [name, { all, frequent }] of Object.entries(expected.coverage)) console.log(name, share(all.residents, expected.area.residents), share(frequent.residents, expected.area.residents), share(all.jobs, expected.area.jobs), share(frequent.jobs, expected.area.jobs))
console.log(expected.area, expected.buffers)
