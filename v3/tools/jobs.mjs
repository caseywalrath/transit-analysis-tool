// Copies jobs by census block, which the Census Bureau's server does not let web pages read, for the site to serve itself.
// .github/workflows/jobs-data.yml runs it. For a local preview, from v3/: node tools/jobs.mjs data/jobs co wy
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { gunzipSync, gzipSync } from 'node:zlib'

const SERVER = 'https://lehd.ces.census.gov/data/lodes/LODES8'
const STATES = {
  al: '01', ak: '02', az: '04', ar: '05', ca: '06', co: '08', ct: '09', de: '10', dc: '11', fl: '12', ga: '13', hi: '15', id: '16', il: '17', in: '18', ia: '19', ks: '20',
  ky: '21', la: '22', me: '23', md: '24', ma: '25', mi: '26', mn: '27', ms: '28', mo: '29', mt: '30', ne: '31', nv: '32', nh: '33', nj: '34', nm: '35', ny: '36', nc: '37',
  nd: '38', oh: '39', ok: '40', or: '41', pa: '42', ri: '44', sc: '45', sd: '46', tn: '47', tx: '48', ut: '49', vt: '50', va: '51', wa: '53', wv: '54', wi: '55', wy: '56', pr: '72',
}
/** The block, all jobs, those paying up to $1,250 a month, and those in retail, education and health care. */
const COLUMNS = ['w_geocode', 'C000', 'CE01', 'CNS07', 'CNS15', 'CNS16']
const AT_ONCE = 4

async function get(url) {
  for (let tries = 1; ; tries++) {
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(120_000) })
      if (response.status === 404) return null
      if (!response.ok) throw new Error(`${response.status}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (tries === 4) throw new Error(`${url}: ${error.message}`)
      await new Promise((resolve) => setTimeout(resolve, tries * 5000))
    }
  }
}

/** Saves a state's newest year and returns it, or null when none is published. */
async function copyState(folder, state) {
  const listing = await get(`${SERVER}/${state}/wac/`)
  // All jobs (JT00) of everyone (S000).
  const years = [...String(listing ?? '').matchAll(new RegExp(`${state}_wac_S000_JT00_(\\d{4})\\.csv\\.gz`, 'g'))].map(([, year]) => Number(year))
  if (!years.length) return null
  const year = Math.max(...years)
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
