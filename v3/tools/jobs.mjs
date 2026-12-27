// Copies jobs by census block, which the Census Bureau's server does not let web pages read, for the site to serve itself.
// .github/workflows/jobs-data.yml runs it. For a local preview, from v3/: node tools/jobs.mjs data/jobs co wy
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { get, newestYear, SERVER, STATES } from './lodes.mjs'

/** The block, all jobs, those paying up to $1,250 a month, and those in retail, education and health care. */
const COLUMNS = ['w_geocode', 'C000', 'CE01', 'CNS07', 'CNS15', 'CNS16']
const AT_ONCE = 4

/** Saves a state's newest year and returns it, or null when none is published. */
async function copyState(folder, state) {
  // All jobs (JT00) of everyone (S000).
  const year = await newestYear(state, 'wac', 'wac_S000_JT00')
  if (!year) return null
  const [header, ...rows] = gunzipSync(await get(`${SERVER}/${state}/wac/${state}_wac_S000_JT00_${year}.csv.gz`)).toString().trim().split('\n')
  const names = header.trim().split(',')
  const places = COLUMNS.map((name) => names.indexOf(name))
  if (places.includes(-1) || !rows.length) throw new Error(`${state} ${year}: not the expected table`)
  const kept = [COLUMNS, ...rows.map((row) => { const values = row.trim().split(','); return places.map((place) => values[place]) })]
  if (kept.slice(1).some(([block, ...jobs]) => !block.startsWith(STATES[state]) || block.length !== 15 || jobs.some((value) => !/^\d+$/.test(value)))) throw new Error(`${state} ${year}: a row is not a block with its jobs`)
  await writeFile(join(folder, `${STATES[state]}.csv.gz`), gzipSync(kept.map((row) => row.join()).join('\n'), { level: 9 }))
  return year
}

const [folder, ...chosen] = process.argv.slice(2)
if (!folder || chosen.some((state) => !STATES[state])) throw new Error('Usage: node tools/jobs.mjs <folder> [state ...]')
await mkdir(folder, { recursive: true })
const waiting = chosen.length ? chosen : Object.keys(STATES)
const years = {}
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let state = waiting.shift(); state; state = waiting.shift()) {
    const year = await copyState(folder, state)
    console.log(state, year ?? 'none')
    if (year) years[STATES[state]] = year
  }
}))
await writeFile(join(folder, 'years.json'), JSON.stringify(Object.fromEntries(Object.entries(years).sort())))
