// Commutes to and from an area that cuts through what they are counted by, and how its answer is written. docs/methods/commute-flows.md has the method.

/** All jobs, and those paying up to $1,250 a month. */
export interface JobCount { all: number; low: number }
export type Pay = keyof JobCount

/** A census block in a part of a tract that has commutes. */
export interface UnitBlock { unit: string; residents: number; jobs: number; isInside: boolean }
/** From 0 to 1: the part of the residents and of the jobs of a unit that is inside. */
export interface UnitShare { residents: number; jobs: number }
/**
 * What part of each unit is inside, for those that partly are. Without any residents, or jobs, in its blocks, each block counts
 * the same: people have moved there since the census.
 */
export function sharesOf(blocks: Iterable<UnitBlock>): Map<string, UnitShare> {
  const sums = new Map<string, Record<'residents' | 'jobs' | 'blocks', [inside: number, all: number]>>()
  for (const { unit, residents, jobs, isInside } of blocks) {
    let sum = sums.get(unit)
    if (!sum) sums.set(unit, (sum = { residents: [0, 0], jobs: [0, 0], blocks: [0, 0] }))
    for (const [name, value] of [['residents', residents], ['jobs', jobs], ['blocks', 1]] as const) {
      sum[name][1] += value
      if (isInside) sum[name][0] += value
    }
  }
  return new Map([...sums].flatMap(([unit, sum]): [string, UnitShare][] => {
    if (!sum.blocks[0]) return []
    const shareOf = (name: 'residents' | 'jobs') => { const [inside, all] = sum[name][1] > 0 ? sum[name] : sum.blocks; return inside / all }
    return [[unit, { residents: shareOf('residents'), jobs: shareOf('jobs') }]]
  }))
}

// ---- Names ----

const KINDS = /^(.+?) (city and borough|consolidated government|metropolitan government|metro government|unified government|urban county|metro township|plantation|municipality|township|borough|village|town|city|CDP|gore|grant|location|purchase|corporation|charter township|unorganized territory|UT)( \(balance\))?$/
export interface PlaceName { name: string; /** With what the Census Bureau says it is. */ full: string; state: string; county: string }
/** "Aurora city, CO", "Rest of Adams County, CO" or "Brewster town (Barnstable, MA)", taken apart. Towns keep what they are, since a city can have the same name. */
export function placeName(text: string): PlaceName {
  const town = /^(.*) \((.+), ([A-Z]{2})\)$/.exec(text)
  if (town) return { name: town[1]!, full: `${town[1]} (${town[2]})`, state: town[3]!, county: town[2]! }
  const [, own = text, state = ''] = /^(.*), ([A-Z]{2})$/.exec(text) ?? []
  return { name: own.startsWith('Rest of ') ? own : KINDS.exec(own)?.[1] ?? own.replace(/ \(balance\)$/, ''), full: own, state, county: '' }
}
/** What a list of places calls each: with its state unless that is the area's only one, and in full where two would be the same. */
export function placeNames(texts: readonly string[], states: ReadonlySet<string>): string[] {
  const parts = texts.map(placeName)
  const called = ({ state }: PlaceName, name: string) => (states.size === 1 && states.has(state) ? name : `${name}, ${state}`)
  const uses = new Map<string, number>()
  for (const one of parts) uses.set(called(one, one.name), (uses.get(called(one, one.name)) ?? 0) + 1)
  return parts.map((one) => called(one, uses.get(called(one, one.name))! > 1 ? one.full : one.name))
}

// ---- Rounding ----

export const twoDigits = (value: number) => Number(value.toPrecision(2))
/** Below this many, a number says more about how the Census Bureau hides people than about them. */
export const FEWEST = 50
/** As an answer gives a number of jobs: to two digits. Null when there are too few to say. */
export const roundJobs = (value: number): number | null => (value < FEWEST ? null : twoDigits(value))
export const jobsText = (value: number): string => { const jobs = roundJobs(value); return jobs === null ? `<${FEWEST}` : jobs.toLocaleString('en-US') }
/** Jobs that change. None at all is known for sure. */
export const changeText = (value: number): string => (value < 0.5 ? '0' : jobsText(value))
/** What part of some jobs others are, in percent and as sure as they are. Null when there are too few. */
export const shareOf = (part: number, all: number): number | null => (part < FEWEST || all < FEWEST ? null : twoDigits((100 * part) / all))
/** The same where the whole is large enough: a small part is said to be below what that many jobs are, as "<9". */
export const partOf = (part: number, all: number): number | string | null => (all < FEWEST ? null : part < 0.5 ? 0 : part < FEWEST ? `<${Math.ceil((100 * FEWEST) / all)}` : twoDigits((100 * part) / all))
export const shareText = (part: number, all: number): string => { const share = shareOf(part, all); return share === null ? '' : `${share}%` }
