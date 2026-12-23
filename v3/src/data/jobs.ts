// Jobs by census block. The Census Bureau's server does not let web pages read them, so this site keeps its own copy of
// each state's newest year. tools/jobs.mjs makes it.
import { gunzipSync } from 'fflate'
import { fetchBytes, fetchJson } from './fetchJson.ts'

/** The address of this copy, from the worker's own. */
const address = (name: string) => new URL(`../data/jobs/${name}`, location.href).href

let years: Promise<Record<string, number>> | null = null
const states = new Map<string, Promise<ReadonlyMap<string, number>>>()

function publishedYears(): Promise<Record<string, number>> {
  years ??= fetchJson(address('years.json')) as Promise<Record<string, number>>
  years.catch(() => { years = null })
  return years
}

export interface JobsFound {
  jobs: number
  /** The years they are from, one for each state. */
  years: number[]
  /** Whether a state has no figures. */
  isPartial: boolean
}
/** Adds up the jobs in some blocks. Null when none of their states has figures. */
export async function jobsIn(blocks: readonly string[]): Promise<JobsFound | null> {
  const known = await publishedYears()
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

const byLength = new Map<string, Promise<ReadonlyMap<string, number>>>()
/** Jobs in whole census areas, all block groups or all tracts. Leaves out states without figures. */
export async function jobsByArea(geoids: readonly string[]): Promise<ReadonlyMap<string, number>> {
  const known = await publishedYears()
  const length = geoids[0]?.length ?? 0
  const states = [...new Set(geoids.map((geoid) => geoid.slice(0, 2)))].filter((state) => known[state])
  const sums = new Map(await Promise.all(states.map(async (state) => {
    const name = `${state}:${length}`
    let adding = byLength.get(name)
    if (!adding) {
      byLength.set(name, adding = stateJobs(state).then((blocks) => {
        const sum = new Map<string, number>()
        for (const [block, jobs] of blocks) sum.set(block.slice(0, length), (sum.get(block.slice(0, length)) ?? 0) + jobs)
        return sum
      }))
      adding.catch(() => byLength.delete(name))
    }
    return [state, await adding] as const
  })))
  return new Map(geoids.flatMap((geoid) => { const state = sums.get(geoid.slice(0, 2)); return state ? [[geoid, state.get(geoid) ?? 0]] : [] }))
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
