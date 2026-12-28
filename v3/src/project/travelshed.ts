// How people travel in a Travelshed, and the area of each of its places.
import { distMi } from '../engines/paths.ts'
import { isInside } from './microtransit.ts'
import type { Id, LngLat, ReachResult, Result } from './types.ts'

type Inputs = ReachResult['inputs']
/** `transit` leaves out what can only be reached on foot. */
export type Travel = 'foot' | 'transit' | 'both'
export const TRAVELS = [{ value: 'foot', label: 'On foot' }, { value: 'transit', label: 'Transit' }, { value: 'both', label: 'On foot and transit' }] as const satisfies readonly { value: Travel; label: string }[]
export const travelOf = ({ transit }: Pick<Inputs, 'transit'>): Travel => (!transit ? 'foot' : transit.only ? 'transit' : 'both')
export const travelLabel = (inputs: Pick<Inputs, 'transit'>): string => TRAVELS.find(({ value }) => value === travelOf(inputs))!.label

/** Minutes on foot, and with transit: a ride takes longer than most walks. */
const USUAL = { foot: [5, 10, 15], transit: [30, 45, 60] }
const MOST = { foot: 60, transit: 120 }
const speedOf = ({ transit }: Pick<Inputs, 'transit'>) => (transit ? 'transit' : 'foot')
export const mostMinutes = (inputs: Pick<Inputs, 'transit'>): number => MOST[speedOf(inputs)]
/** Times that nobody changed follow how people travel. */
export function setTravel(inputs: Inputs, travel: Travel): void {
  const before = speedOf(inputs)
  const isUsual = inputs.minutes.join() === USUAL[before].join()
  if (travel === 'foot') delete inputs.transit
  else {
    inputs.transit ??= { routes: 'all', from: 420, to: 480 }
    if (travel === 'transit') inputs.transit.only = true
    else delete inputs.transit.only
  }
  const now = speedOf(inputs)
  if (now === before) return
  inputs.minutes = isUsual ? [...USUAL[now]] : inputs.minutes.map((one) => Math.min(one, MOST[now]))
}

/** Its places, in the order of its table. */
export const placesOf = ({ inputs, output }: ReachResult): Id[] => (output ? inputs.ids.filter((id) => output.each[id]) : [])
/** Whether the area of each place is known too, so that they can be chosen one by one. */
export const hasOwnAreas = (result: Result | undefined): result is ReachResult =>
  result?.kind === 'reach' && !result.output?.before && placesOf(result).some((id) => result.output!.each[id]!.some(({ parts }) => parts))
/** Those that reach a spot, by their place in the table: the soonest first, and of those the closest. */
export function reachingTo(result: ReachResult, spot: LngLat, placeAt: (id: Id) => LngLat | null): number[] {
  return placesOf(result).flatMap((id, at) => {
    const band = result.output!.each[id]!.findIndex(({ parts }) => parts && isInside(parts, spot))
    const from = placeAt(id)
    return band < 0 ? [] : [{ at, band, miles: from ? distMi(from, spot) : Infinity }]
  }).sort((a, b) => a.band - b.band || a.miles - b.miles).map(({ at }) => at)
}
/** On another click at the same spot, the next one that reaches it, until the last. */
export const nextReaching = (found: readonly number[], chosen: readonly number[]): number | null =>
  found[Math.min(chosen.length === 1 ? found.indexOf(chosen[0]!) + 1 : 0, found.length - 1)] ?? null
