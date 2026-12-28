// Where workers live and work, as pairs of the parts of census tracts that cities cut them into. The Census Bureau's server does
// not let web pages read them, so this site keeps its own copy of each state's newest year. tools/flows.mjs makes it.
import { gunzipSync } from 'fflate'
import { keep, readKept } from './cache.ts'
import { FetchError, fetchBytes, fetchJson } from './fetchJson.ts'
import { createShelf } from './shelf.ts'

const address = (name: string) => new URL(`../data/flows/${name}`, location.href).href
/** Of the files. */
const VERSION = 2

/**
 * Every commute with an end in a state. A unit is the part of a tract in one city, or outside all of them, and is known by its
 * number. Pairs are in the order of the workplace, then the home.
 */
export interface StateFlows {
  year: number
  tracts: string[]
  /** The tract and the place of each unit. */
  tractOf: Int32Array
  placeOf: Int32Array
  /** Seven digits for a city, ten for a town and five for a county, with the name. */
  places: [id: string, name: string][]
  work: Int32Array
  home: Int32Array
  all: Int32Array
  /** Those whose main job pays up to $1,250 a month. */
  low: Int32Array
  /** Where a block is. Null outside this state. */
  unitOf: (block: string) => number | null
}

let years: Promise<Record<string, number>> | null = null
/** By the two digits of the state. */
export function flowYears(): Promise<Record<string, number>> {
  years ??= fetchJson(address('years.json')) as Promise<Record<string, number>>
  years.catch(() => { years = null })
  return years
}

const DAYS = 30
const states = createShelf<StateFlows>('flows', ({ work, placeOf }) => 16 * work.length + 100 * placeOf.length)
/** Null when the state has none. */
export async function stateFlows(state: string): Promise<StateFlows | null> {
  const year = (await flowYears())[state]
  if (!year) return null
  return states.take(state, async () => {
    const name = `flows:${VERSION}:${state}:${year}`
    const kept = await readKept<Uint8Array>(name)
    if (kept && Date.now() - kept.at < DAYS * 86_400_000) return parseFlows(gunzipSync(kept.value))
    const bytes = await fetchBytes(address(`${state}.bin.gz`), { timeoutMs: 90_000 })
    const flows = parseFlows(gunzipSync(bytes))
    void keep(name, bytes)
    return flows
  })
}

interface Head { version: number; state: string; year: number; tracts: string[]; unitsIn: number[]; placeOf: number[]; places: [string, string][]; pairs: number; split: [tract: string, blocks: number][] }
/** The layout is described at `fileOf` in tools/flows.mjs. */
export function parseFlows(bytes: Uint8Array): StateFlows {
  const line = bytes.indexOf(10)
  const { version, state, year, tracts, unitsIn, placeOf, places, pairs, split } = JSON.parse(new TextDecoder().decode(bytes.subarray(0, line))) as Head
  if (version !== VERSION) throw new FetchError('badData', 'The commutes are in another format')
  let at = line + 1
  const column = (length: number) => {
    const values = new Int32Array(length)
    for (let i = 0; i < length; i++) {
      let value = 0
      for (let shift = 0; ; shift += 7) {
        // Past the end, a file that was cut short has nothing to stop at.
        const byte = bytes[at++] ?? 0
        value |= (byte & 127) << shift
        if (byte < 128) break
      }
      values[i] = value
    }
    return values
  }
  const [homes, home, all, low] = [column(placeOf.length), column(pairs), column(pairs), column(pairs)]
  const work = new Int32Array(pairs)
  let pair = 0
  homes.forEach((count, unit) => {
    for (let last = 0, end = pair + count; pair < end; pair++) {
      work[pair] = unit
      last = home[pair] = last + home[pair]!
    }
  })
  const first = new Map<string, number>()
  const tractOf = new Int32Array(placeOf.length)
  let unit = 0
  tracts.forEach((tract, i) => {
    first.set(tract, unit)
    for (const end = unit + unitsIn[i]!; unit < end; unit++) tractOf[unit] = i
  })
  const length = split.reduce((sum, [, blocks]) => sum + blocks, 0)
  const [steps, inTract] = [column(length), column(length)]
  if (pair !== pairs || at !== bytes.length) throw new FetchError('badData', 'The commutes are cut short')
  const cut = new Map<string, Map<number, number>>()
  let block = 0
  for (const [tract, blocks] of split) {
    const own = new Map<number, number>()
    for (let last = 0, end = block + blocks; block < end; block++) own.set(last += steps[block]!, inTract[block]!)
    cut.set(tract, own)
  }
  return {
    year, tracts, tractOf, placeOf: Int32Array.from(placeOf), places, work, home, all, low,
    unitOf: (geoid) => {
      const tract = geoid.slice(0, 11)
      const start = first.get(tract)
      if (start === undefined || !geoid.startsWith(state)) return null
      const own = cut.get(tract)
      if (!own) return start
      const at = own.get(Number(geoid.slice(11)))
      return at === undefined ? null : start + at
    },
  }
}
