// Copies where workers live and work, by census tract and city, with only the main job of each worker ("primary jobs", JT01). The Census Bureau's server does not let web pages read it, so the
// site serves its own copy. .github/workflows/jobs-data.yml runs this. For a local preview, from v3/: node tools/flows.mjs data/flows co wy
// It downloads about 200 MB before the first state, because the workers of any state live in all of them.
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { get, newestYear, SERVER, STATES } from './lodes.mjs'

const AT_ONCE = 4
/** src/data/flows.ts reads no other. */
const VERSION = 2
/** Where the Census Bureau counts towns and townships as governments. Land outside cities goes by their name there, and by the county's elsewhere. */
const TOWN_STATES = new Set(['ct', 'me', 'ma', 'mi', 'mn', 'nh', 'nj', 'ny', 'pa', 'ri', 'vt', 'wi'])
const NO_PLACE = '9999999'
/** More than all units together, so that two of them make one number. */
const MOST_UNITS = 2 ** 21
const [LINE, RETURN, COMMA, ZERO] = [10, 13, 44, 48]

const eachOf = (list, work) => {
  const waiting = [...list]
  return Promise.all(Array.from({ length: AT_ONCE }, async () => { for (let one = waiting.shift(); one !== undefined; one = waiting.shift()) await work(one) }))
}
/** A list of numbers that grows. */
function createColumn(Type) {
  let values = new Type(1024)
  let length = 0
  return {
    push(value) {
      if (length === values.length) { const more = new Type(2 * length); more.set(values); values = more }
      values[length++] = value
    },
    done: () => values.slice(0, length),
  }
}

// ---- Units: the part of a tract in one city, or outside all of them ----

/** The tract and the place of each, in this order: seven digits for a city, ten for a town and five for a county. */
const units = []
const placeNames = new Map()
/** The units of each block of a state, both in the order of the blocks. */
const crosswalks = {}

/** The values of a line, some of them in quotes. */
const valuesOf = (line) => (line.includes('"') ? [...line.matchAll(/(?:"([^"]*)"|([^,]*))(?:,|$)/g)].map(([, quoted, plain]) => quoted ?? plain) : line.split(','))
function readCrosswalk(state, bytes) {
  let at = null
  const rows = []
  const townsWithCities = new Set()
  for (let start = 0; start < bytes.length;) {
    const end = bytes.indexOf(LINE, start)
    const values = valuesOf(bytes.toString('utf8', start, end < 0 ? bytes.length : end).trim())
    start = end < 0 ? bytes.length : end + 1
    if (!at) {
      at = ['tabblk2020', 'cty', 'ctyname', 'ctycsub', 'ctycsubname', 'stplc', 'stplcname'].map((name) => values.indexOf(name))
      if (at.includes(-1)) throw new Error(`${state}: not the expected crosswalk`)
      continue
    }
    const [block, county, countyName, town, townName, city, cityName] = at.map((i) => values[i])
    if (block.length !== 15 || !block.startsWith(STATES[state])) throw new Error(`${state}: ${block} is not a block`)
    if (city && city !== NO_PLACE && cityName) {
      townsWithCities.add(town)
      placeNames.set(city, cityName)
      rows.push([block, city])
    } else if (TOWN_STATES.has(state) && townName && !/not defined/i.test(townName)) {
      placeNames.set(town, townName)
      rows.push([block, town])
    } else {
      placeNames.set(county, `Rest of ${countyName}`)
      rows.push([block, county])
    }
  }
  if (!rows.length) throw new Error(`${state}: an empty crosswalk`)
  for (const town of townsWithCities) if (placeNames.has(town)) placeNames.set(town, `Rest of ${placeNames.get(town)}`)
  const keyOf = ([block, place]) => `${block.slice(0, 11)} ${place}`
  const own = [...new Set(rows.map(keyOf))].sort()
  const unitAt = new Map(own.map((key, i) => [key, units.length + i]))
  for (const key of own) units.push(key.split(' '))
  if (units.length > MOST_UNITS) throw new Error('Too many units')
  rows.sort(([a], [b]) => (a < b ? -1 : 1))
  crosswalks[state] = { blocks: Float64Array.from(rows, ([block]) => Number(block)), unitOf: Int32Array.from(rows, (row) => unitAt.get(keyOf(row))) }
}
function unitOf({ blocks, unitOf: found }, block) {
  let low = 0
  let high = blocks.length - 1
  while (low <= high) {
    const middle = (low + high) >> 1
    if (blocks[middle] === block) return found[middle]
    if (blocks[middle] < block) low = middle + 1
    else high = middle - 1
  }
  throw new Error(`Block ${block} is not in its crosswalk`)
}

// ---- Pairs ----

const byCode = Object.entries(STATES).reduce((all, [state, code]) => { all[Number(code)] = state; return all }, [])
/**
 * Adds up a file of pairs of blocks by units, in the order of the workplace and then the home. The file is in the order of the
 * workplace's block, so what belongs to one tract is together.
 */
async function readPairs(state, year, part) {
  const name = `${state}_od_${part}_JT01_${year}.csv.gz`
  const file = await get(`${SERVER}/${state}/od/${name}`)
  if (!file) throw new Error(`${name} is missing`)
  const bytes = gunzipSync(file)
  const wrong = () => { throw new Error(`${name}: not the expected table`) }
  const first = bytes.indexOf(LINE)
  const names = bytes.toString('latin1', 0, first).trim().split(',')
  const lowAt = names.indexOf('SE01')
  if (names.slice(0, 3).join() !== 'w_geocode,h_geocode,S000' || lowAt < 3) wrong()

  const columns = { key: createColumn(Float64Array), all: createColumn(Int32Array), low: createColumn(Int32Array) }
  const total = { all: 0, low: 0 }
  let inTract = new Map()
  let tract = 0
  let lastBlock = 0
  let workUnit = 0
  const finishTract = () => {
    for (const [key, sums] of [...inTract].sort(([a], [b]) => a - b)) { columns.key.push(key); columns.all.push(sums[0]); columns.low.push(sums[1]) }
    inTract = new Map()
  }
  const add = (workBlock, homeBlock, all, low) => {
    if (workBlock !== lastBlock) {
      if (workBlock < lastBlock) wrong()
      if (Math.floor(workBlock / 1e4) !== tract) { finishTract(); tract = Math.floor(workBlock / 1e4) }
      workUnit = unitOf(crosswalks[state], workBlock)
      lastBlock = workBlock
    }
    const key = workUnit * MOST_UNITS + unitOf(crosswalks[byCode[Math.floor(homeBlock / 1e13)]], homeBlock)
    const sums = inTract.get(key)
    if (sums) { sums[0] += all; sums[1] += low } else inTract.set(key, [all, low])
    total.all += all
    total.low += low
  }
  const values = names.map(() => 0)
  let column = 0
  for (let i = first + 1; i < bytes.length; i++) {
    const byte = bytes[i]
    if (byte >= ZERO && byte < ZERO + 10) values[column] = values[column] * 10 + byte - ZERO
    else if (byte === COMMA) column++
    else if (byte === LINE) {
      if (column !== names.length - 1) wrong()
      add(values[0], values[1], values[2], values[lowAt])
      values.fill(0)
      column = 0
    } else if (byte !== RETURN) wrong()
  }
  if (column) wrong()
  finishTract()
  return { key: columns.key.done(), all: columns.all.done(), low: columns.low.done(), total }
}
/** One list from several, each in order and without a pair of another. */
function merged(lists) {
  const length = lists.reduce((sum, { key }) => sum + key.length, 0)
  const all = { key: new Float64Array(length), all: new Int32Array(length), low: new Int32Array(length) }
  const at = lists.map(() => 0)
  for (let i = 0; i < length; i++) {
    let next = -1
    lists.forEach(({ key }, j) => { if (at[j] < key.length && (next < 0 || key[at[j]] < lists[next].key[at[next]])) next = j })
    for (const name of ['key', 'all', 'low']) all[name][i] = lists[next][name][at[next]]
    at[next]++
  }
  return all
}
const ofState = (unit) => byCode[Number(units[unit][0].slice(0, 2))]
/** The part of a list whose homes are in each state. */
function byHome({ key, all, low }) {
  const parts = {}
  key.forEach((one, i) => {
    const part = parts[ofState(one % MOST_UNITS)] ??= { key: createColumn(Float64Array), all: createColumn(Int32Array), low: createColumn(Int32Array) }
    part.key.push(one); part.all.push(all[i]); part.low.push(low[i])
  })
  return Object.fromEntries(Object.entries(parts).map(([state, part]) => [state, { key: part.key.done(), all: part.all.done(), low: part.low.done() }]))
}

// ---- Files ----

/** Whole numbers from 0 up, seven bits to a byte, with the top bit set on all but the last byte of each. */
function varints(values) {
  const bytes = createColumn(Uint8Array)
  for (let value of values) {
    for (; value > 127; value >>>= 7) bytes.push((value & 127) | 128)
    bytes.push(value)
  }
  return bytes.done()
}
/**
 * A line of JSON, then columns of whole numbers. For each unit, how many homes its workers have. For each pair, by workplace and then
 * home: the step from the home before it, all workers, and those with a job paying up to $1,250 a month. For each block of a tract of this state
 * that is in several units: the step from the block before it, and which of the tract's units it is in.
 */
function fileOf(state, year, { key, all, low }) {
  const { blocks, unitOf: unitOfBlock } = crosswalks[state]
  const isUsed = new Uint8Array(units.length)
  for (const unit of unitOfBlock) isUsed[unit] = 1
  for (const one of key) { isUsed[Math.floor(one / MOST_UNITS)] = 1; isUsed[one % MOST_UNITS] = 1 }
  const at = new Int32Array(units.length)
  const used = units.filter((_, unit) => { at[unit] = at[unit - 1] + isUsed[unit - 1] || 0; return isUsed[unit] })
  const places = [...new Set(used.map(([, place]) => place))].sort()
  const placeAt = new Map(places.map((place, i) => [place, i]))
  const tracts = [...new Set(used.map(([tract]) => tract))]
  const tractAt = new Map(tracts.map((tract, i) => [tract, i]))
  const firstOf = new Map()
  const unitsIn = tracts.map(() => 0)
  used.forEach(([tract], i) => { if (!unitsIn[tractAt.get(tract)]++) firstOf.set(tract, i) })

  const homes = new Int32Array(used.length)
  const steps = new Int32Array(key.length)
  let [lastWork, lastHome] = [-1, 0]
  key.forEach((one, i) => {
    const [work, home] = [at[Math.floor(one / MOST_UNITS)], at[one % MOST_UNITS]]
    steps[i] = home - (work === lastWork ? lastHome : 0)
    homes[work]++
    ;[lastWork, lastHome] = [work, home]
  })
  const split = []
  const [blockSteps, blockUnits] = [[], []]
  let lastBlock = 0
  blocks.forEach((block, i) => {
    const [tract] = units[unitOfBlock[i]]
    if (unitsIn[tractAt.get(tract)] < 2) return
    if (split.at(-1)?.[0] !== tract) { split.push([tract, 0]); lastBlock = 0 }
    split.at(-1)[1]++
    blockSteps.push(block % 1e4 - lastBlock)
    blockUnits.push(at[unitOfBlock[i]] - firstOf.get(tract))
    lastBlock = block % 1e4
  })
  const head = { version: VERSION, state: STATES[state], year, tracts, unitsIn, placeOf: used.map(([, place]) => placeAt.get(place)), places: places.map((place) => [place, placeNames.get(place)]), pairs: key.length, split }
  return gzipSync(Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), ...[homes, steps, all, low, blockSteps, blockUnits].map(varints)]), { level: 9 })
}

const [folder, ...chosen] = process.argv.slice(2)
if (!folder || chosen.some((state) => !STATES[state])) throw new Error('Usage: node tools/flows.mjs <folder> [state ...]')
await mkdir(folder, { recursive: true })
const files = {}
const years = {}
await eachOf(Object.keys(STATES), async (state) => {
  files[state] = await get(`${SERVER}/${state}/${state}_xwalk.csv.gz`)
  if (!files[state]) throw new Error(`${state} has no crosswalk`)
  const year = await newestYear(state, 'od', 'od_main_JT01')
  if (year) years[state] = year
})
// In the order of their codes, so that the units are in order as well.
for (const state of Object.keys(STATES)) { readCrosswalk(state, gunzipSync(files[state])); delete files[state] }
console.log(`${units.length} units`)

const elsewhere = {}
await eachOf(Object.keys(years), async (state) => {
  const { total, ...pairs } = await readPairs(state, years[state], 'aux')
  elsewhere[state] = { total, pairs, parts: byHome(pairs) }
})
await eachOf(chosen.length ? chosen.filter((state) => years[state]) : Object.keys(years), async (state) => {
  const { total, ...pairs } = await readPairs(state, years[state], 'main')
  const incoming = Object.keys(elsewhere).flatMap((other) => elsewhere[other].parts[state] ?? [])
  await writeFile(join(folder, `${STATES[state]}.bin.gz`), fileOf(state, years[state], merged([pairs, elsewhere[state].pairs, merged(incoming)])))
  const from = incoming.reduce((sum, { all }) => sum + all.reduce((a, b) => a + b, 0), 0)
  console.log(state, years[state], `${total.all} workers with both ends here, ${elsewhere[state].total.all} held from elsewhere, ${from} held elsewhere`)
})
await writeFile(join(folder, 'years.json'), JSON.stringify(Object.fromEntries(Object.entries(years).filter(([state]) => !chosen.length || chosen.includes(state)).map(([state, year]) => [STATES[state], year]).sort())))
