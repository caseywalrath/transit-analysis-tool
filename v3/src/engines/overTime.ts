// An area at several times: which surveys can be compared, in which dollars, and whether what changed is more than their margins of error.
import type { Amount } from './profile.ts'

/** The first year whose five-year survey has block groups. */
const FIRST_YEAR = 2013
/** Surveys that share a year share answers, so only those five years apart are compared, as the Census Bureau says to. */
export const SPAN = 5
const MOST_PERIODS = 3
/** The last years of the surveys up to one of them, from the first. */
export const periodsTo = (year: number): number[] => Array.from({ length: MOST_PERIODS }, (_, i) => year - SPAN * (MOST_PERIODS - 1 - i)).filter((one) => one >= FIRST_YEAR)

/** The first survey that goes by the census areas of 2020. Those before go by the areas of 2010. */
const AREAS_OF_2020 = 2020
/** The first survey whose middle year is nearer to the count of 2020 than to that of 2010. */
const BLOCKS_OF_2020 = 2018
/** Which census drew the areas that a survey goes by, and which counted the blocks that say where in them people live. */
export const censusesOf = (year: number): { areas: 2010 | 2020; blocks: 2010 | 2020 } => ({ areas: year < AREAS_OF_2020 ? 2010 : 2020, blocks: year < BLOCKS_OF_2020 ? 2010 : 2020 })

/** What a dollar of one survey is in the survey five years later: the annual averages of the consumer price index R-CPI-U-RS, one divided by
    the other. Each is from the Census Bureau's guidance on comparing those two surveys, and that of 2013 from the Bureau of Labor Statistics' table.
    The index of a year is corrected later, so two of them should be of one publication. */
const LATER_DOLLARS: Readonly<Record<number, number>> = {
  2013: 369.8 / 342.5, 2014: 1.08096469, 2015: 1.09257667, 2016: 399.0 / 353.4, 2017: 431.5 / 360.3, 2018: 449.3 / 369.1, 2019: 462.5 / 375.8,
}
/** Undefined between years without a factor. */
export function dollarsTo(from: number, to: number): number | undefined {
  let factor = 1
  for (let year = from; year < to; year += SPAN) factor *= LATER_DOLLARS[year] ?? NaN
  return Number.isNaN(factor) ? undefined : factor
}

/** Hexagons of the usual size up to this many square miles, and larger ones over it, so that the map stays quick. */
const USUAL_UP_TO_SQ_MI = 800
const LARGE_ACRES = 640
export const cellFor = (sqMi: number): number | undefined => (sqMi > USUAL_UP_TO_SQ_MI ? LARGE_ACRES : undefined)

/** How much a figure changed. `isClear` is null where nobody publishes a margin of error, as for jobs. */
export interface Difference { change: number; isClear: boolean | null }
/** At 90% confidence, as the margins of error are. Null where one of the two is not known. */
export function differenceOf(before: Amount | undefined, after: Amount | undefined, isExact = false): Difference | null {
  if (before?.value == null || after?.value == null) return null
  const change = after.value - before.value
  if (isExact) return { change, isClear: null }
  // Without a margin of error it cannot be told.
  return { change, isClear: before.margin !== undefined && after.margin !== undefined && Math.abs(change) > Math.hypot(before.margin, after.margin) }
}

/** The nearest of 1, 2 and 5 at any size. */
function roundStep(value: number): number {
  const size = 10 ** Math.floor(Math.log10(value))
  return Number((([1, 2, 5, 10].find((one) => one * size >= value * 0.75) ?? 10) * size).toPrecision(1))
}
/** What counts as a large change on a map: about the middle of those that are clear. A fifth of it counts as little. */
export function changeSteps(clear: readonly number[]): { large: number; little: number } {
  const sizes = clear.map(Math.abs).filter((one) => one > 0).sort((a, b) => a - b)
  const large = roundStep(sizes[sizes.length >> 1] ?? 1)
  return { large, little: Number((large / 5).toPrecision(2)) }
}
/** From the largest rise to the largest fall. In the middle are those that changed little, or by less than can be told. */
export function changeClass({ change, isClear }: Difference, { large, little }: { large: number; little: number }): number {
  if (isClear === false || Math.abs(change) < little) return 2
  return change > 0 ? (change >= large ? 0 : 1) : change <= -large ? 4 : 3
}
