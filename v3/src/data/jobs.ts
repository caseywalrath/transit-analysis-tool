// Jobs by census block. The Census Bureau's server does not let web pages read them, so this site keeps its own copy of
// each state's newest year. tools/jobs.mjs makes it.
import { gunzipSync } from 'fflate'
import { fetchBytes, fetchJson } from './fetchJson.ts'

/** The address of this copy, from the worker's own. */
const address = (name: string) => new URL(`../data/jobs/${name}`, location.href).href

let years: Promise<Record<string, number>> | null = null
const states = new Map<string, Promise<ReadonlyMap<string, number>>>()

export interface JobsFound {
  jobs: number
  /** The years they are from, one for each state. */
  years: number[]
  /** Whether a state has no figures. */
  isPartial: boolean
}
/** Adds up the jobs in some blocks. Null when none of their states has figures. */
export async function jobsIn(blocks: readonly string[]): Promise<JobsFound | null> {
  years ??= fetchJson(address('years.json')) as Promise<Record<string, number>>
  years.catch(() => { years = null })
  const known = await years
  const wanted = [...new Set(blocks.map((geoid) => geoid.slice(0, 2)))]
  const found = wanted.filter((state) => known[state])
  if (wanted.length && !found.length) return null
  const byState = new Map(await Promise.all(found.map(async (state) => [state, await stateJobs(state)] as const)))
  return {
    jobs: blocks.reduce((sum, geoid) => sum + (byState.get(geoid.slice(0, 2))?.get(geoid) ?? 0), 0),
    years: found.map((state) => known[state]!),
    isPartial: found.length < wanted.length,
  }
}

function stateJobs(state: string): Promise<ReadonlyMap<string, number>> {
  let reading = states.get(state)
  if (!reading) {
    states.set(state, reading = fetchBytes(address(`${state}.csv.gz`), { timeoutMs: 60_000 }).then((bytes) => parseJobs(new TextDecoder().decode(gunzipSync(bytes)))))
    reading.catch(() => states.delete(state))
  }
  return reading
}

/** Rows of block, jobs, then jobs in each of three bands of earnings. */
export function parseJobs(text: string): Map<string, number> {
  const jobs = new Map<string, number>()
  for (const line of text.split('\n').slice(1)) {
    const [block, total] = line.split(',', 2)
    if (block && total) jobs.set(block, Number(total))
  }
  return jobs
}
