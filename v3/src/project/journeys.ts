// The trips between places in an answer of Travel Times: what each is called on the map, and the arrows that they are drawn as.
import { arrowsBetween } from '../engines/arrows.ts'
import { changeOfValue } from '../engines/changedAreas.ts'
import type { LngLat, Times, TravelTime } from './types.ts'

/** More of them cross each other too much to be read. */
const MOST_ARROWS = 100
/** Nobody travels longer. */
const LONGEST = 120
export interface TripShown {
  pair: TravelTime
  /** On the existing network, when two were compared. */
  before: TravelTime | null
  /** Minutes sooner, and what kind of change that is, as in `CHANGED.minutes`. */
  gain: number
  at: number
  /** Null where nobody gets there, on neither network. */
  path: LngLat[] | null
}
const known = new WeakMap<Times, TripShown[]>()
/** Every pair in the order of its table. The quickest have an arrow. */
export function tripsShown(output: Times): TripShown[] {
  let found = known.get(output)
  if (!found) {
    const { pairs, spots = {}, before } = output
    found = pairs.map((pair, i): TripShown => {
      const old = before?.pairs[i] ?? null
      const gain = before ? (old?.minutes ?? LONGEST) - (pair.minutes ?? LONGEST) : 0
      return { pair, before: old, gain, at: changeOfValue(gain, [3, 10]), path: null }
    })
    const minutesOf = ({ pair, before: old }: TripShown) => Math.min(pair.minutes ?? Infinity, old?.minutes ?? Infinity)
    const drawn = found.filter((one) => spots[one.pair.from] && spots[one.pair.to] && minutesOf(one) < Infinity).sort((a, b) => minutesOf(a) - minutesOf(b)).slice(0, MOST_ARROWS)
    arrowsBetween(drawn.map(({ pair }) => ({ from: spots[pair.from]!, to: spots[pair.to]! }))).forEach((path, i) => { drawn[i]!.path = path })
    known.set(output, found)
  }
  return found
}
/** Whether any of its trips starts or ends in an area. */
export const hasAreas = ({ pairs }: Pick<Times, 'pairs'>): boolean => pairs.some(({ spread }) => spread)
