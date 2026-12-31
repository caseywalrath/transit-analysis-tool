import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { gunzipSync } from 'node:zlib'
import { joinAreas } from '../../src/engines/clip.ts'
import { areaSqMi } from '../../src/engines/areas.ts'
import { blocksInside } from '../../src/engines/people.ts'
import { tripsOn, USUAL_ZONE_DEMAND } from '../../src/engines/microtransit.ts'
import { peopleIn } from '../../src/data/microtransit.ts'

const here = new URL('./microtransit-rates-data/', import.meta.url)
const read = async (name, from = here) => JSON.parse(await readFile(new URL(name, from), 'utf8'))
const fixture = await read('../../test/fixtures/zones.json', new URL('.', import.meta.url))
const study = await read('sources.json')
const boundaries = (await read('boundaries.geojson')).features
const fileOf = (name) => new URL(name, here)
const [option, rawDir] = process.argv.slice(2)
const refresh = option === '--refresh' && rawDir
if (option && !refresh) throw new Error('Use --refresh with a directory outside the repository for Census files')
const cache = refresh ? resolve(rawDir) : null
const censusKey = refresh && (process.env.CENSUS_API_KEY ??
  (await readFile(new URL('../../src/config.ts', import.meta.url), 'utf8')).match(/CENSUS_KEY = '([^']+)'/)?.[1])

// Rebuild the old comparison before applying any new interpretation of a trip or service day.
function fixtureWeekday(zone) {
  const [weekday, saturday, sunday] = zone.hours ?? [12, 0, 0]
  const annualOpen = weekday * 255 + saturday * 52 + sunday * 58
  if (!zone.trips) return zone.tripsPerRevenueHour * zone.vehicles * weekday
  const divisor = { year: annualOpen, month: annualOpen / 12, week: 5 * weekday, weekday }
  return zone.trips.value / divisor[zone.trips.per] * weekday
}

const expected = [800, 589, 66, 81, 57, 102, 20, 326, 10, 23, 316, 122, 107, 61]
assert.deepEqual(fixture.map((zone) => Math.round(fixtureWeekday(zone))), expected)
assert.deepEqual(study.map(({ name }) => name), fixture.map(({ name }) => name))
assert.equal(new Set(boundaries.map(({ id }) => id)).size, boundaries.length)

const tiger = 'https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/Tracts_Blocks/MapServer'
const lodes = 'https://lehd.ces.census.gov/data/lodes/LODES8'
const dataCache = new Map()
function cached(name, url) {
  if (!dataCache.has(name)) dataCache.set(name, (async () => {
    const path = resolve(cache, name)
    try { return await readFile(path) } catch (e) { if (e.code !== 'ENOENT') throw e }
    let response
    try { response = await fetch(url, { signal: AbortSignal.timeout(60000) }) } catch {
      throw new Error('Unable to download ' + name)
    }
    if (!response.ok) throw new Error(name + ' returned HTTP ' + response.status)
    const data = Buffer.from(await response.arrayBuffer())
    await writeFile(path, data)
    return data
  })())
  return dataCache.get(name)
}

async function tigerRows(id, label, layer, envelope, fields) {
  const rows = []
  for (let offset = 0; ; offset = rows.length) {
    const qs = new URLSearchParams({
      where: '1=1', inSR: '4326', outSR: '4326', geometry: envelope,
      geometryType: 'esriGeometryEnvelope', spatialRel: 'esriSpatialRelIntersects',
      returnGeometry: 'false', orderByFields: 'GEOID', outFields: fields,
      resultRecordCount: '2000', resultOffset: String(offset), f: 'json',
    })
    const page = JSON.parse(await cached(id + '-' + label + '-' + offset + '.json', tiger + '/' + layer + '/query?' + qs))
    assert.ok(Array.isArray(page.features), id + ' TIGER query failed')
    rows.push(...page.features.map(({ attributes }) => attributes))
    if (!page.exceededTransferLimit) break
    assert.ok(page.features.length > 0 && rows.length < 50000, id + ' TIGER pagination failed')
  }
  assert.ok(rows.length && new Set(rows.map(({ GEOID }) => GEOID)).size === rows.length, id + ' incomplete or duplicated TIGER rows')
  return rows
}

async function acsFor(county, year) {
  const qs = new URLSearchParams({
    get: 'B01003_001E', for: 'block group:*',
    in: 'state:' + county.slice(0, 2) + ' county:' + county.slice(2),
    key: censusKey,
  })
  const rows = JSON.parse(await cached('acs-' + county + '-' + year + '.json',
    'https://api.census.gov/data/' + year + '/acs/acs5?' + qs))
  return rows.slice(1).map(([value, ...id]) => [id.join(''), Number(value)])
}

async function jobsFor(state, year) {
  const name = state + '_wac_S000_JT00_' + year + '.csv.gz'
  const data = gunzipSync(await cached(name, lodes + '/' + state + '/wac/' + name)).toString('utf8')
  assert.ok(data.startsWith('w_geocode,C000,'), state + ' invalid WAC header')
  return new Map(data.trimEnd().split(/\r?\n/).slice(1).map((row) => {
    const [block, jobs] = row.split(',', 2)
    return [block, Number(jobs)]
  }))
}
const jobMaps = new Map()

async function count(zone, feature) {
  const { id, acsYear, jobsYear, state } = zone
  const parts = feature.geometry.type === 'Polygon' ? [feature.geometry.coordinates] : feature.geometry.coordinates
  const points = parts.flat(2)
  const envelope = [Math.min(...points.map(([x]) => x)), Math.min(...points.map(([, y]) => y)),
    Math.max(...points.map(([x]) => x)), Math.max(...points.map(([, y]) => y))].join(',')
  const [blockRows, areaRows] = await Promise.all([
    tigerRows(id, 'blocks', 2, envelope, 'GEOID,INTPTLAT,INTPTLON,POP100,HU100'),
    tigerRows(id, 'groups', 11, envelope, 'GEOID,POP100'),
  ])
  const blocks = blockRows.map((row) => ({
    geoid: row.GEOID, at: [Number(row.INTPTLON), Number(row.INTPTLAT)], pop: row.POP100, homes: row.HU100,
  }))
  const inside = blocksInside(parts, zone.state === 'dc' ? blocks.filter((block) => block.geoid.startsWith('11')) : blocks)
  assert.ok(inside.length > 0, id + ' no blocks')
  const counties = [...new Set(inside.map(({ geoid }) => geoid.slice(0, 5)))]
  const acs = new Map((await Promise.all(counties.map((county) => acsFor(county, acsYear)))).flat())
  const census2020 = new Map(areaRows.map(({ GEOID, POP100 }) => [GEOID, POP100]))
  const jobKey = state + ':' + jobsYear
  if (!jobMaps.has(jobKey)) jobMaps.set(jobKey, jobsFor(state, jobsYear))
  const jobs = await jobMaps.get(jobKey)
  const living = inside.map((block) => {
    const group = block.geoid.slice(0, 12)
    assert.ok(census2020.has(group), id + ' missing 2020 block group ' + group)
    assert.ok(acs.get(group) >= 0, id + ' missing ACS block group ' + group)
    const total = census2020.get(group)
    return { residents: total ? acs.get(group) * block.pop / total : 0, jobs: jobs.get(block.geoid) ?? 0 }
  })
  return {
    blocks: living.length, sqMi: +areaSqMi(joinAreas(parts)).toFixed(3),
    residents: +living.reduce((sum, block) => sum + block.residents, 0).toFixed(6),
    jobs: living.reduce((sum, block) => sum + block.jobs, 0),
  }
}

let counts
if (refresh) {
  assert.ok(censusKey, 'Set CENSUS_API_KEY for the public Census API')
  await mkdir(cache, { recursive: true })
  counts = {}
  for (const zone of study) {
    const feature = boundaries.find(({ id }) => id === zone.id)
    if (feature) counts[zone.id] = await count(zone, feature)
  }
  await writeFile(fileOf('counts.json'), JSON.stringify(counts, null, 2) + '\n')
} else counts = await read('counts.json')

const weight = ([from, to]) => tripsOn(1000, 1, 'weekday', { from, to }, USUAL_ZONE_DEMAND)
const dayShare = (windows) => Math.min(1, windows.reduce((sum, run) => sum + weight(run), 0))
const rows = study.map((zone, i) => {
  const denominator = counts[zone.id]
  const previous = fixtureWeekday(fixture[i])
  const observed = zone.weekday ?? previous
  const share = zone.windows ? dayShare(zone.windows) : null
  const people = denominator ? peopleIn([denominator]) : null
  assert.ok(!denominator || people > 0)
  const rate = people && share ? observed / share * 1000 / people : null
  const annual = fixture[i].trips?.per === 'year' ? fixture[i].trips.value : null
  const [weekday, saturday, sunday] = fixture[i].hours ?? []
  // Test the alternative weekend allocation with the same holiday/calendar assumptions as the old comparator.
  const alternative = annual && share && people ? annual / (255 * share +
    (saturday ? 52 * USUAL_ZONE_DEMAND.saturday * dayShare(zone.saturday) : 0) +
    (sunday ? 58 * USUAL_ZONE_DEMAND.sunday * dayShare(zone.sunday) : 0)) * 1000 / people : null
  return { ...zone, ...denominator, period: fixture[i].period, rideSource: fixture[i].source, ridePage: fixture[i].page, priorWeekday: Math.round(previous), observed, share, rate, alternative, unadjusted: people ? observed * 1000 / people : null }
})
const quantile = (ascending, p) => {
  const i = (ascending.length - 1) * p
  return ascending[Math.floor(i)] + (ascending[Math.ceil(i)] - ascending[Math.floor(i)]) * (i % 1)
}
const main = rows.filter((row) => row.main && row.rate !== null)
assert.ok(rows.every((row) => !row.main || row.rate !== null), 'Every main case needs a boundary, counts and hours')
function summary(label, some, column = 'rate') {
  const values = some.map((row) => row[column] ?? row.rate).sort((a, b) => a - b)
  if (!values.length) return { label, n: 0 }
  return {
    label, n: values.length, quartiles: [0.25, 0.5, 0.75].map((p) => quantile(values, p)),
    bins: [values.filter((x) => x < 1).length, values.filter((x) => x >= 1 && x <= 3).length, values.filter((x) => x > 3).length],
  }
}
const aggregate = [
  summary('Main cases', main),
  ...[...new Set(main.map((row) => row.agency))].map((agency) => summary('Without ' + agency, main.filter((row) => row.agency !== agency))),
  summary('Without the North Carolina report', main.filter((row) => row.state !== 'nc')),
  summary('Without the two city limit proxies', main.filter((row) => !['wilson', 'gastonia'].includes(row.id))),
  summary('Without the Wake County expansion', main.filter((row) => row.id !== 'wake')),
  summary('With all contextual cases that have rates', rows.filter((row) => row.rate !== null)),
  summary('Without weekday span adjustment', main, 'unadjusted'),
  summary('With app weekend allocation for annual observations', main, 'alternative'),
]
const byAgency = aggregate.slice(0, new Set(main.map((row) => row.agency)).size + 1)
const change = [1, 2, 3].map((value, i) => {
  const difference = byAgency[0].quartiles[i] - value
  return byAgency.every(({ quartiles }) => (quartiles[i] - value) * Math.sign(difference) > 0.5)
})
const meetsRule = main.length >= 10 && change.some(Boolean)
console.log(JSON.stringify({ rows, aggregate, decision: { mainCases: main.length, shiftOverHalfInAllAgencyRuns: change, meetsRule } }, null, 2))
