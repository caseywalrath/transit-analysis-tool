// Jobs by census block. The Census Bureau's server does not let web pages read them, so this site keeps its own copy of
// each state's newest year. tools/jobs.mjs makes it.
import { gunzipSync } from 'fflate'
import { keep, readKept } from './cache.ts'
import { fetchBytes, fetchJson } from './fetchJson.ts'

/** The address of this copy, from the worker's own. */
const address = (name: string) => new URL(`../data/jobs/${name}`, location.href).href

let years: Promise<Record<string, number>> | null = null
const states = new Map<string, Promise<JobsByBlock>>()

function publishedYears(): Promise<Record<string, number>> {
  years ??= fetchJson(address('years.json')) as Promise<Record<string, number>>
  years.catch(() => { years = null })
  return years
}

/** All jobs, those paying up to $1,250 a month, and those in retail, education and health care. The site's copy may be from before it had the last two. */
export interface Jobs { jobs: number; lowWage: number | null; daily: number | null }
type JobsByBlock = ReadonlyMap<string, Jobs>
export interface JobsFound extends Jobs {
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
    ...blocks.reduce((sum, geoid) => added(sum, byState.get(geoid.slice(0, 2))?.get(geoid)), NONE),
    years: found.map((state) => known[state]!),
    isPartial: found.length < wanted.length,
  }
}

const NONE: Jobs = { jobs: 0, lowWage: 0, daily: 0 }
const both = (a: number | null, b: number | null) => (a === null || b === null ? null : a + b)
const added = (a: Jobs, b: Jobs | undefined): Jobs => (b ? { jobs: a.jobs + b.jobs, lowWage: both(a.lowWage, b.lowWage), daily: both(a.daily, b.daily) } : a)

/** Jobs in each of some blocks that has any. Null when none of their states has figures. */
export async function jobsByBlock(blocks: readonly string[]): Promise<ReadonlyMap<string, number> | null> {
  const known = await publishedYears()
  const wanted = [...new Set(blocks.map((geoid) => geoid.slice(0, 2)))].filter((state) => known[state])
  if (!wanted.length) return blocks.length ? null : new Map()
  const byState = new Map(await Promise.all(wanted.map(async (state) => [state, await stateJobs(state)] as const)))
  return new Map(blocks.flatMap((geoid) => { const found = byState.get(geoid.slice(0, 2))?.get(geoid); return found?.jobs ? [[geoid, found.jobs]] : [] }))
}

const byLength = new Map<string, Promise<JobsByBlock>>()
/** Jobs in whole census areas, all block groups or all tracts. Leaves out states without figures. */
export async function jobsByArea(geoids: readonly string[]): Promise<JobsByBlock> {
  const known = await publishedYears()
  const length = geoids[0]?.length ?? 0
  const states = [...new Set(geoids.map((geoid) => geoid.slice(0, 2)))].filter((state) => known[state])
  const sums = new Map(await Promise.all(states.map(async (state) => {
    const name = `${state}:${length}`
    let adding = byLength.get(name)
    if (!adding) {
      byLength.set(name, adding = stateJobs(state).then((blocks) => {
        const sum = new Map<string, Jobs>()
        for (const [block, jobs] of blocks) sum.set(block.slice(0, length), added(jobs, sum.get(block.slice(0, length))))
        return sum
      }))
      adding.catch(() => byLength.delete(name))
    }
    return [state, await adding] as const
  })))
  return new Map(geoids.flatMap((geoid) => { const state = sums.get(geoid.slice(0, 2)); return state ? [[geoid, state.get(geoid) ?? NONE]] : [] }))
}

const DAYS = 30
/** A state's file as published, kept in the browser. Its year is part of the name, so a new year is downloaded at once. */
async function stateFile(state: string): Promise<Uint8Array> {
  const name = `jobs:${state}:${(await publishedYears())[state]}`
  const kept = await readKept<Uint8Array>(name)
  if (kept && Date.now() - kept.at < DAYS * 86_400_000) return kept.value
  const bytes = await fetchBytes(address(`${state}.csv.gz`), { timeoutMs: 60_000 })
  void keep(name, bytes)
  return bytes
}
function stateJobs(state: string): Promise<JobsByBlock> {
  let reading = states.get(state)
  if (!reading) {
    states.set(state, reading = stateFile(state).then((bytes) => parseJobs(new TextDecoder().decode(gunzipSync(bytes)))))
    reading.catch(() => states.delete(state))
  }
  return reading
}

/** Rows of block, jobs, then some of them by the names that the Census Bureau gives its columns. */
export function parseJobs(text: string): Map<string, Jobs> {
  const [header = '', ...lines] = text.split('\n')
  const names = header.trim().split(',')
  const [low, ...daily] = ['CE01', 'CNS07', 'CNS15', 'CNS16'].map((name) => names.indexOf(name)) as [number, ...number[]]
  const hasDaily = !daily.includes(-1)
  const jobs = new Map<string, Jobs>()
  for (const line of lines) {
    const values = line.split(',')
    if (values[0] && values[1]) jobs.set(values[0], { jobs: Number(values[1]), lowWage: low < 0 ? null : Number(values[low]), daily: hasDaily ? daily.reduce((sum, at) => sum + Number(values[at]), 0) : null })
  }
  return jobs
}
