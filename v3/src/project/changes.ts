// How a map of two networks is read: which class of change each of its shapes is in, from the best to the worst.
import { changeOfEvery, changeOfValue } from '../engines/changedAreas.ts'
import { demandOf } from '../engines/demand.ts'
import { percentChange } from '../engines/routePairs.ts'
import type { Demand, Equity, PeopleFigures, Result, Street, Times, TimesMeasure } from './types.ts'

/** Whether an answer is about two networks. */
export function isCompared({ output }: Pick<Result, 'output'>): boolean {
  if (!output) return false
  return 'streets' in output ? output.streets.some(({ before }) => before !== undefined) : 'before' in output && !!output.before
}
export const CHANGED = {
  adaArea: ['Gained', 'Kept', 'Lost'],
  coverage: ['Newly near', 'More often', 'Same', 'Less often', 'No longer near'],
  frequency: ['New', 'More often', 'Same', 'Less often', 'Gone'],
  reach: ['Newly reached', 'Sooner', 'Same', 'Later', 'No longer reached'],
  minutes: ['Over 10 min sooner', '3–10 min sooner', 'Same', '3–10 min later', 'Over 10 min later'],
  connections: ['More with a trip', 'Fewer with a trip'],
  /** Jobs, or trips. */
  jobs: ['Over 25% more', '5–25% more', 'Same', '5–25% fewer', 'Over 25% fewer'],
}
/** What is near transit in one of two networks and not in the other. */
export const nearLabels = (isUnder: boolean): string[] => (isUnder ? ['No longer underserved', 'Underserved', 'Newly underserved'] : ['Newly near transit', 'Not near transit', 'No longer near transit'])

export const classOfStreet = ({ before = null, every }: Street): number => changeOfEvery(before, every)

export interface DemandPair { id: number; /** Who is left out by the existing network. */ before: PeopleFigures; after: PeopleFigures; /** Null as `at` is never. */ at: number }
export const NOBODY: PeopleFigures = { residents: 0, riders: 0, homes: 0, jobs: 0, noVehicle: 0, poverty: 0, over64: 0, young: 0 }
const demands = new WeakMap<Demand, DemandPair[]>()
/** Every hexagon that either network leaves out, those with the largest change first. */
export function demandPairs(output: Demand): DemandPair[] {
  let found = demands.get(output)
  if (!found) {
    const [was, is] = [output.before?.hexagons ?? [], output.hexagons].map((all) => new Map(all.map((one) => [one.id, one])))
    const demand = ({ riders, jobs }: PeopleFigures) => demandOf(riders, jobs)
    found = [...new Set([...is!.keys(), ...was!.keys()])].map((id) => {
      const [before, after] = [was!.get(id) ?? NOBODY, is!.get(id) ?? NOBODY]
      const change = demand(after) - demand(before)
      return { id, before, after, at: Math.abs(change) < 1 ? 1 : change < 0 ? 0 : 2 }
    })
    const size = ({ before, after }: DemandPair) => Math.abs(demand(after) - demand(before))
    demands.set(output, found.sort((a, b) => size(b) - size(a) || a.id - b.id))
  }
  return found
}

export interface EquityPair { id: number; residents: number; minority: number; lowIncome: number; before: number; after: number; at: number }
/** Trips near the average resident of each hexagon. */
export const equityPairs = ({ hexagons }: Pick<Equity, 'hexagons'>): EquityPair[] => hexagons.map(({ trips: after, before = after, ...one }) =>
  ({ ...one, before, after, at: changeOfValue(before ? percentChange(before, after)! : after ? Infinity : 0, [5, 25]) }))

export interface TimesPair { id: number; residents: number; before: number | null; after: number | null; /** More jobs, or fewer minutes, in percent or minutes. */ gain: number; at: number }
/** Nobody travels longer. */
const LONGEST = 120
export function timesPairs({ hexagons, before }: Pick<Times, 'hexagons' | 'before'>, measure: TimesMeasure): TimesPair[] {
  const was = new Map(before?.hexagons.map((one) => [one.id, one.value]))
  return hexagons.map(({ id, residents, value: after }) => {
    const old = was.get(id) ?? null
    const gain = measure !== 'jobs' ? (old ?? LONGEST) - (after ?? LONGEST) : old ? percentChange(old, after ?? 0)! : after ? Infinity : 0
    return { id, residents, before: old, after, gain, at: changeOfValue(gain, measure === 'jobs' ? [5, 25] : [3, 10]) }
  })
}
