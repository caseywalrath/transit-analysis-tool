// Service standards: what the transit routes of a class should at least run and carry on a weekday.
import { tripsIn, type Band } from './schedule.ts'

export interface Standard {
  id: string
  name: string
  /** Minutes between trips, for as long as it should run. */
  every: number
  /** When it should run, in minutes. */
  from: number
  to: number
  /** Riders per revenue hour. Null when it does not matter. */
  perHour: number | null
  /** The modes it is for. All of them without any. */
  modes?: string[]
}
/** What a transit route does on a weekday. */
export interface Weekday { bands: readonly Band[]; /** Where they are counted. */ riders?: number; hours: number }
export type Missed = 'Frequency' | 'Hours' | 'Riders'

/** Noon, when the frequency is what a transit route runs without a rush. */
const NOON = 720
/** Timetables are rarely even. */
const SLACK = 1.1
/** A period that only touches the hours of a standard is not judged by it. */
const OVERLAP = 30

/** Those that a transit route of a mode can be placed in. */
export const forMode = <S extends Standard>(standards: readonly S[], mode: string): S[] => standards.filter(({ modes }) => !modes?.length || modes.includes(mode))
/** The most demanding class whose frequency it has at midday, else the least demanding. Null without a weekday to judge. */
export function classFor<S extends Standard>(standards: readonly S[], bands: readonly Band[]): S | null {
  if (!bands.length || !standards.length) return null
  const every = bands.find(({ from, to }) => from <= NOON && NOON < to)?.everyMin ?? Infinity
  const byEvery = [...standards].sort((a, b) => a.every - b.every)
  return byEvery.find((one) => every <= one.every * SLACK) ?? byEvery.at(-1)!
}

export function missedBy({ every, from, to, perHour }: Standard, { bands, riders, hours }: Weekday): Missed[] {
  if (!bands.length) return []
  const [first, last] = [bands[0]!, bands.at(-1)!]
  const lastTrip = last.from + Math.max(0, tripsIn(last) - 1) * last.everyMin
  // From one trip to the next, across a part of the day without any as well.
  const apart = bands.flatMap((band, i) => {
    const next = bands[i + 1]
    return [{ ...band }, ...(next && next.from > band.to ? [{ from: band.to, to: next.from, everyMin: next.from - band.to }] : [])]
  })
  const isRare = apart.some((one) => Math.min(one.to, to) - Math.max(one.from, from) >= OVERLAP && one.everyMin > every * SLACK)
  const isShort = first.from > from + every || lastTrip < to - every
  const isEmpty = perHour !== null && riders !== undefined && hours > 0 && riders / hours < perHour
  return [...(isRare ? ['Frequency' as const] : []), ...(isShort ? ['Hours' as const] : []), ...(isEmpty ? ['Riders' as const] : [])]
}
