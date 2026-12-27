// Jobs by census block in every year since 2010, for an area profile over time. This site keeps its own copy, as of the newest year in jobs.ts.
// tools/jobs-history.mjs makes it.
import { gunzipSync } from 'fflate'
import { keep, readKept } from './cache.ts'
import { fetchBytes, fetchJson } from './fetchJson.ts'
import { createShelf } from './shelf.ts'

const address = (name: string) => new URL(`../data/jobs-history/${name}`, location.href).href
let years: Promise<Record<string, number[]>> | null = null
function publishedYears(): Promise<Record<string, number[]>> {
  years ??= fetchJson(address('years.json')) as Promise<Record<string, number[]>>
  years.catch(() => { years = null })
  return years
}

/** One row for each block: its jobs in each year, then those in retail, education and health care. */
export interface History { years: number[]; rows: ReadonlyMap<string, number>; values: Uint32Array }
const states = createShelf<History>('jobsHistory', ({ rows, values }) => 90 * rows.size + values.byteLength)
const DAYS = 30
async function stateFile(state: string, known: readonly number[]): Promise<Uint8Array> {
  const name = `jobsHistory:${state}:${known.join()}`
  const kept = await readKept<Uint8Array>(name)
  if (kept && Date.now() - kept.at < DAYS * 86_400_000) return kept.value
  const bytes = await fetchBytes(address(`${state}.csv.gz`), { timeoutMs: 120_000 })
  void keep(name, bytes)
  return bytes
}
export function parseHistory(text: string): History {
  const lines = text.trim().split('\n')
  const header = lines[0]!.split(',')
  const found = header.filter((name) => /^\d{4}$/.test(name)).map(Number)
  const width = header.length - 1
  const values = new Uint32Array(width * (lines.length - 1))
  const rows = new Map<string, number>()
  for (let i = 1; i < lines.length; i++) {
    const cells = lines[i]!.split(',')
    rows.set(cells[0]!, i - 1)
    for (let at = 0; at < width; at++) values[(i - 1) * width + at] = Number(cells[at + 1])
  }
  return { years: found, rows, values }
}

export interface JobsByYear {
  /** Those that every state here has. */
  years: number[]
  /** Adds up some blocks, by year. */
  sum: (blocks: Iterable<string>) => { jobs: number[]; daily: number[] }
}
/** Null when a state of these blocks has no figures: a total without it would be of a smaller place. */
export async function jobsByYear(blocks: readonly string[]): Promise<JobsByYear | null> {
  const known = await publishedYears()
  const wanted = [...new Set(blocks.map((geoid) => geoid.slice(0, 2)))]
  if (!wanted.length || wanted.some((state) => !known[state])) return null
  const byState = new Map(await Promise.all(wanted.map(async (state) => [state, await states.take(state, async () => parseHistory(new TextDecoder().decode(gunzipSync(await stateFile(state, known[state]!)))))] as const)))
  const all = [...byState.values()]
  const shared = all[0]!.years.filter((year) => all.every((one) => one.years.includes(year)))
  if (!shared.length) return null
  return {
    years: shared,
    sum(some) {
      const [jobs, daily] = [shared.map(() => 0), shared.map(() => 0)]
      for (const geoid of some) {
        const state = byState.get(geoid.slice(0, 2))
        const row = state?.rows.get(geoid)
        if (!state || row === undefined) continue
        const from = row * 2 * state.years.length
        for (const [i, year] of shared.entries()) {
          const at = state.years.indexOf(year)
          jobs[i]! += state.values[from + at]!
          daily[i]! += state.values[from + state.years.length + at]!
        }
      }
      return { jobs, daily }
    },
  }
}
