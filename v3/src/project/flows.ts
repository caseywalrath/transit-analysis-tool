// What a map of commutes shows of its answer, which has both directions and all jobs beside those that pay the least.
import { arc } from '../engines/arcs.ts'
import { CHANGES_OF_TRIP, NO_EITHER, NO_HOME, NO_WORK, ONE_SEAT, OVER, togetherIn, WALK } from '../engines/connected.ts'
import { FEWEST, type Pay } from '../engines/flows.ts'
import type { Figure } from '../engines/people.ts'
import type { CommuteFlows, Connections, FlowsResult, LngLat, Parts, ReachByTransit } from './types.ts'

type About = Pick<FlowsResult, 'inputs'>
export const sideOf = ({ inputs }: About): 'work' | 'home' => (inputs.show === 'home' ? 'home' : 'work')
export const payOf = ({ inputs }: About): Pay => inputs.pay ?? 'all'
export const SHOWS = { work: 'Where residents work', home: 'Where workers live', connections: 'Connections' } as const
export const PAYS: Record<Pay, string> = { all: 'All jobs', low: 'Up to $1,250 a month' }

export interface MappedTract { geoid: string; parts: Parts; all: number; low: number; perSqMi: number }
const known = new WeakMap<CommuteFlows, Map<string, MappedTract[]>>()
/** The tracts with some of the jobs, those with the most per square mile first. */
export function mappedFlows(result: Pick<FlowsResult, 'inputs' | 'output'>): MappedTract[] {
  const { output } = result
  if (!output || isConnections(output)) return []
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
export function flowJobs(output: CommuteFlows | Connections): Figure {
  const { years, isPartial } = output
  if (!years.length) return { value: null, problem: 'none' }
  const value = isConnections(output) ? togetherIn(output.total.all).all : output.home.all
  return { value, years, areas: 0, ...(isPartial ? { problem: 'partial' as const } : years.length > 1 && { problem: 'years' as const }) }
}

// ---- Connections ----

/** Whether the answer is about transit trips. While another is worked out, it can differ from what was chosen. */
export const isConnections = (output: CommuteFlows | Connections | null | undefined): output is Connections => !!output && 'pairs' in output
/** Of a trip that connects home and work, door to door. Nobody publishes a limit, so it is a round number that people can change. */
export const USUAL_MINUTES = 60
/** When most people go to work. */
export const USUAL_PERIOD = { from: 420, to: 480 }
export const ridesFor = ({ transit }: FlowsResult['inputs']): ReachByTransit => transit ?? { routes: 'all', ...USUAL_PERIOD }

const TRANSFERS = ['One seat', 'One transfer', 'Two transfers', 'Three transfers', 'Four transfers']
/** What each kind of commute is called, those with a trip first. `at` is its place in a list of jobs. */
export interface TripKind { id: string; label: string; at: number }
export const tripKinds = ({ minutes, total }: Pick<Connections, 'minutes' | 'total'>): TripKind[] => [
  ...total.all.slice(ONE_SEAT).map((_, i): TripKind => ({ id: `ride${i}`, label: TRANSFERS[i]!, at: ONE_SEAT + i })),
  { id: 'over', label: `Over ${minutes} min`, at: OVER },
  { id: 'noHome', label: 'No stop near home', at: NO_HOME },
  { id: 'noWork', label: 'No stop near work', at: NO_WORK },
  { id: 'noEither', label: 'No stop near either', at: NO_EITHER },
  { id: 'walk', label: 'Walk', at: WALK },
]
export const CHANGE_NAMES: Record<(typeof CHANGES_OF_TRIP)[number], string> = { gained: 'Gain a trip', lost: 'Lose a trip', toOneSeat: 'Change to one seat', fromOneSeat: 'Change from one seat' }

/** Fewer jobs than this between two places change too much from year to year for a line, in one kind of pay. */
const FEWEST_DRAWN = 100
const MOST_DRAWN = 30
/** To the right, as people drive, so that the way there and the way back are two lines. */
const BEND = -0.3
/** `connected` and `gap` are the jobs with a trip, and those without one that are too far to walk. */
export interface PairShown {
  from: Connections['areas'][number]
  to: Connections['areas'][number]
  jobs: readonly number[]
  all: number
  connected: number
  gap: number
  /** In the existing network, when two were compared. */
  before: { connected: number; gap: number } | null
  /** In the order of `CHANGES_OF_TRIP`. */
  changed: readonly number[]
  /** Null for one without a line. */
  path: LngLat[] | null
}
const shownPairs = new WeakMap<Connections, Map<Pay, PairShown[]>>()
/** Those with the most jobs without a trip first, or of two networks those with the most that change. */
export function pairsOf(output: Connections, pay: Pay): PairShown[] {
  if (!shownPairs.has(output)) shownPairs.set(output, new Map())
  const own = shownPairs.get(output)!
  let found = own.get(pay)
  if (!found) {
    const all = output.pairs.map(({ from, to, [pay]: jobs, before, changed }) => ({ from: output.areas[from]!, to: output.areas[to]!, jobs, ...togetherIn(jobs), before: before ? togetherIn(before[pay]) : null, changed: changed?.[pay] ?? [], path: null as LngLat[] | null }))
    const size = ({ gap, changed }: PairShown) => (output.before ? gainedIn(changed) + lostIn(changed) : gap)
    found = all.sort((a, b) => size(b) - size(a) || b.all - a.all)
    for (const pair of found.filter((one) => one.from !== one.to && one.all >= FEWEST_DRAWN && size(one) >= FEWEST).slice(0, MOST_DRAWN)) pair.path = arc(pair.from.at, pair.to.at, BEND)
    own.set(pay, found)
  }
  return found
}
export const gainedIn = (changed: readonly number[]) => changed[CHANGES_OF_TRIP.indexOf('gained')] ?? 0
export const lostIn = (changed: readonly number[]) => changed[CHANGES_OF_TRIP.indexOf('lost')] ?? 0
export const pairName = ({ from, to }: Pick<PairShown, 'from' | 'to'>) => `${from.name} to ${to.name}`
/** Jobs that a line stands for. */
export const widthOf = ({ gap, before, changed }: PairShown) => (before ? Math.abs(gainedIn(changed) - lostIn(changed)) : gap)
