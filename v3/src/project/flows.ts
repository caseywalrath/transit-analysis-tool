// What a map of commutes shows of its answer, which has both directions and all jobs beside those that pay the least.
import { arc } from '../engines/arcs.ts'
import { CHANGES_OF_TRIP, NO_EITHER, NO_HOME, NO_WORK, ONE_SEAT, OVER, togetherIn, WALK } from '../engines/connected.ts'
import { FEWEST, type Pay } from '../engines/flows.ts'
import type { Figure } from '../engines/people.ts'
import type { CommuteFlows, Connections, FlowLines, FlowsResult, LngLat, Parts, ReachByTransit } from './types.ts'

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

// ---- Lines between places ----

/** What the width of a line stands for. `change` is what a proposed network does. */
export type Sized = FlowLines | 'change'
export const isRidden = (lines: FlowLines | undefined): boolean => lines === 'without' || lines === 'with'
/** Whether it is about transit trips. All commutes are counted without them, unless some were worked out before. */
export const hasTrips = ({ show, lines, transit }: FlowsResult['inputs']): boolean => (show === 'connections' ? lines !== 'all' || !!transit : isRidden(lines))
/** The transit trips in an answer, when it has any. */
export function tripsIn(output: CommuteFlows | Connections | null | undefined): Connections | null {
  const own = isConnections(output) ? output : output?.links
  return own && !own.isPlain ? own : null
}
/** Null without lines. While an answer has nothing on transit yet, they are of all commutes. */
export function sizedOf({ inputs: { lines }, output }: Pick<FlowsResult, 'inputs' | 'output'>): Sized | null {
  if (!output) return null
  if (!isConnections(output)) return lines ? output.links ? lines : 'all' : null
  return output.isPlain ? 'all' : lines ?? (output.before ? 'change' : 'without')
}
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
/** The place at the other end of a line of a map of areas, or both ends. */
export const lineName = (pair: Pick<PairShown, 'from' | 'to'>, { first, isPlain }: Pick<LinesShown, 'first' | 'isPlain'>, side: 'work' | 'home'): string => (first && isPlain ? (side === 'work' ? pair.to : pair.from).name : pairName(pair))
/** `first` is the place of the first pair among the shapes of the result: its tracts come before them. `isPlain` is without figures on transit. */
export interface LinesShown { sized: Sized; pairs: PairShown[]; first: number; isPlain: boolean; city: Connections['areas'][number] | null }
const shownLines = new WeakMap<CommuteFlows | Connections, Map<string, LinesShown>>()
/** Those with the most of what their width stands for first. Null for a map without lines. */
export function linesOf(result: Pick<FlowsResult, 'inputs' | 'output'>): LinesShown | null {
  const { inputs, output } = result
  const sized = sizedOf(result)
  if (!output || !sized) return null
  const [side, pay] = [sideOf(result), payOf(result)]
  if (!shownLines.has(output)) shownLines.set(output, new Map())
  const own = shownLines.get(output)!
  const id = isConnections(output) ? `${sized} ${pay} ${inputs.city ?? ''}` : `${sized} ${pay} ${side}`
  let found = own.get(id)
  if (!found) {
    const between = isConnections(output) ? output : output.links && sized !== 'all' ? output.links : toPlaces(output, side)
    const city = (isConnections(output) && between.areas.find((one) => one.id === inputs.city)) || null
    found = { sized, pairs: pairsBetween(between, pay, sized, city), first: isConnections(output) ? 0 : mappedFlows(result).length, isPlain: !!between.isPlain, city }
    own.set(id, found)
  }
  return found
}
function pairsBetween({ areas, pairs }: Connections, pay: Pay, sized: Sized, city: LinesShown['city']): PairShown[] {
  const all = pairs.map(({ from, to, [pay]: jobs, before, changed }) => ({ from: areas[from]!, to: areas[to]!, jobs, ...togetherIn(jobs), before: before ? togetherIn(before[pay]) : null, changed: changed?.[pay] ?? [], path: null as LngLat[] | null }))
  const size = (pair: PairShown) => (sized === 'change' ? gainedIn(pair.changed) + lostIn(pair.changed) : widthOf(pair, sized))
  const found = all.filter(({ from, to }) => !city || from === city || to === city).sort((a, b) => size(b) - size(a) || b.all - a.all)
  for (const pair of found.filter((one) => one.from !== one.to && one.all >= FEWEST_DRAWN && size(one) >= FEWEST).slice(0, MOST_DRAWN)) pair.path = arc(pair.from.at, pair.to.at, BEND)
  return found
}
/** Between the area and the places at the other end, when nothing is known of transit. The area has no name here. */
function toPlaces(output: CommuteFlows, side: 'work' | 'home'): Connections {
  const lines = output.at ? output[side].places.flatMap(({ id, name, line }) => (line ? [{ id, name, ...line }] : [])) : []
  return {
    minutes: 0, areas: [{ id: '', name: '', at: output.at ?? [0, 0] }, ...lines.map(({ id, name, at }) => ({ id, name, at }))], isPlain: true, years: output.years,
    pairs: lines.map(({ out: { all, low } }, i) => ({ from: side === 'work' ? 0 : i + 1, to: side === 'work' ? i + 1 : 0, all: [all], low: [low] })), total: { all: [], low: [] },
  }
}
export const gainedIn = (changed: readonly number[]) => changed[CHANGES_OF_TRIP.indexOf('gained')] ?? 0
export const lostIn = (changed: readonly number[]) => changed[CHANGES_OF_TRIP.indexOf('lost')] ?? 0
export const pairName = ({ from, to }: Pick<PairShown, 'from' | 'to'>) => `${from.name} to ${to.name}`
/** Jobs that a line stands for. */
export const widthOf = ({ all, gap, connected, changed }: PairShown, sized: Sized): number =>
  (sized === 'change' ? Math.abs(gainedIn(changed) - lostIn(changed)) : { all, without: gap, with: connected }[sized])
/** What the lines are colored by: the change, the way to or from one city, nothing, or the share with a trip. */
export function linesBy({ sized, city, isPlain }: Pick<LinesShown, 'sized' | 'city' | 'isPlain'>): 'change' | 'way' | 'all' | 'share' {
  return sized === 'change' ? 'change' : city ? 'way' : isPlain ? 'all' : 'share'
}
