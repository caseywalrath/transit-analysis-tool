// What a map of commutes shows of its answer, which has both directions and all jobs beside those that pay the least.
import type { Pay } from '../engines/flows.ts'
import type { Figure } from '../engines/people.ts'
import type { CommuteFlows, FlowsResult, Parts } from './types.ts'

type About = Pick<FlowsResult, 'inputs'>
export const sideOf = ({ inputs }: About): 'work' | 'home' => inputs.show ?? 'work'
export const payOf = ({ inputs }: About): Pay => inputs.pay ?? 'all'
export const SHOWS = { work: 'Where residents work', home: 'Where workers live' } as const
export const PAYS: Record<Pay, string> = { all: 'All jobs', low: 'Up to $1,250 a month' }

export interface MappedTract { geoid: string; parts: Parts; all: number; low: number; perSqMi: number }
const known = new WeakMap<CommuteFlows, Map<string, MappedTract[]>>()
/** The tracts with some of the jobs, those with the most per square mile first. */
export function mappedFlows(result: Pick<FlowsResult, 'inputs' | 'output'>): MappedTract[] {
  const { output } = result
  if (!output) return []
  const [side, pay] = [sideOf(result), payOf(result)]
  if (!known.has(output)) known.set(output, new Map())
  const own = known.get(output)!
  let found = own.get(`${side} ${pay}`)
  if (!found) {
    found = output.areas.flatMap(({ geoid, parts, sqMi, ...sides }) => (sides[side][pay] > 0 && sqMi > 0 ? [{ geoid, parts, ...sides[side], perSqMi: sides[side][pay] / sqMi }] : [])).sort((a, b) => b.perSqMi - a.perSqMi)
    own.set(`${side} ${pay}`, found)
  }
  return found
}
/** The jobs that it is about, for whatever asks where figures come from and what is missing. */
export const flowJobs = ({ home, years, isPartial }: CommuteFlows): Figure => (years.length
  ? { value: home.all, years, areas: 0, ...(isPartial ? { problem: 'partial' as const } : years.length > 1 && { problem: 'years' as const }) }
  : { value: null, problem: 'none' })
