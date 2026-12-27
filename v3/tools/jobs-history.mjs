// Copies the jobs of every year since 2010 by census block, for an area profile over time. Like jobs.mjs, which has the newest year alone.
// .github/workflows/jobs-data.yml runs it. For a local preview, from v3/: node tools/jobs-history.mjs data/jobs-history co wy
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'
import { get, SERVER, STATES, yearsOf } from './lodes.mjs'

/** Federal jobs are in the figures since this year. Before it, a jump would only be a change in who is counted. */
const FIRST = 2010
/** Retail, education and health care. */
const DAILY = ['CNS07', 'CNS15', 'CNS16']
const AT_ONCE = 3

/** Jobs by block in one year: all of them, and those of `DAILY`. */
async function yearOf(state, year) {
  const [header, ...rows] = gunzipSync(await get(`${SERVER}/${state}/wac/${state}_wac_S000_JT00_${year}.csv.gz`)).toString().trim().split('\n')
  const names = header.trim().split(',')
  const [block, all, ...daily] = ['w_geocode', 'C000', ...DAILY].map((name) => names.indexOf(name))
  if ([block, all, ...daily].includes(-1) || !rows.length) throw new Error(`${state} ${year}: not the expected table`)
  return rows.map((row) => {
    const values = row.trim().split(',')
    const jobs = [values[all], ...daily.map((at) => values[at])]
    if (values[block]?.length !== 15 || !values[block].startsWith(STATES[state]) || jobs.some((value) => !/^\d+$/.test(value))) throw new Error(`${state} ${year}: a row is not a block with its jobs`)
    return [values[block], Number(jobs[0]), jobs.slice(1).reduce((sum, value) => sum + Number(value), 0)]
  })
}
/** Saves a state's years in one table and returns them. A row is a block, its jobs in each year, then those of `DAILY`. No jobs are left empty. */
async function copyState(folder, state) {
  // All jobs (JT00) of everyone (S000).
  const years = (await yearsOf(state, 'wac', 'wac_S000_JT00')).filter((year) => year >= FIRST)
  if (!years.length) return years
  const blocks = new Map()
  for (const [i, year] of years.entries()) {
    for (const [block, jobs, daily] of await yearOf(state, year)) {
      if (!blocks.has(block)) blocks.set(block, new Array(2 * years.length).fill(''))
      const row = blocks.get(block)
      row[i] = jobs || ''
      row[years.length + i] = daily || ''
    }
  }
  const rows = [...blocks].sort(([a], [b]) => (a < b ? -1 : 1)).map(([block, values]) => `${block},${values.join()}`)
  await writeFile(join(folder, `${STATES[state]}.csv.gz`), gzipSync([['block', ...years, ...years.map((year) => `daily${year}`)].join(), ...rows].join('\n'), { level: 9 }))
  return years
}

const [folder, ...chosen] = process.argv.slice(2)
if (!folder || chosen.some((state) => !STATES[state])) throw new Error('Usage: node tools/jobs-history.mjs <folder> [state ...]')
await mkdir(folder, { recursive: true })
const waiting = chosen.length ? chosen : Object.keys(STATES)
const years = {}
await Promise.all(Array.from({ length: AT_ONCE }, async () => {
  for (let state = waiting.shift(); state; state = waiting.shift()) {
    const found = await copyState(folder, state)
    console.log(state, found.length ? `${found[0]}-${found.at(-1)}` : 'none')
    if (found.length) years[STATES[state]] = found
  }
}))
await writeFile(join(folder, 'years.json'), JSON.stringify(Object.fromEntries(Object.entries(years).sort())))
