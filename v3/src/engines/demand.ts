// How likely people are to ride: residents by how many vehicles are at home, and jobs. One measure for the demand map and the
// scores of transit routes.
import type { Estimate } from './people.ts'

/** Workers and those of them who ride transit to work, with no vehicle at home, one, and more. */
export const RIDE_CELLS = {
  workers: [['B08141_002'], ['B08141_003'], ['B08141_004', 'B08141_005']],
  riders: [['B08141_017'], ['B08141_018'], ['B08141_019', 'B08141_020']],
} as const
/** Households with no vehicle, one, and more, of owners and then renters. */
export const VEHICLE_CELLS = [
  ['B25044_003', 'B25044_010'], ['B25044_004', 'B25044_011'],
  ['B25044_005', 'B25044_006', 'B25044_007', 'B25044_008', 'B25044_012', 'B25044_013', 'B25044_014', 'B25044_015'],
] as const
/** How much people ride with no vehicle at home, one, and more, compared with the average household around them. */
export type RideRatios = [none: number, one: number, more: number]
export const EVEN: RideRatios = [1, 1, 1]

/** From 90% confidence to one standard error. */
const CONFIDENCE = 1.645
/**
 * `riders` and `workers` are those of a region by vehicles at home, and `homes` its households. A ratio whose margin of error is wide
 * is pulled toward 1, by the square of its distance from 1 over that plus its variance.
 */
export function rideRatios(riders: readonly Estimate[], workers: readonly Estimate[], homes: readonly number[]): RideRatios {
  const [ridden, worked, lived] = [riders.reduce((sum, { value }) => sum + value, 0), workers.reduce((sum, { value }) => sum + value, 0), homes.reduce((sum, one) => sum + one, 0)]
  if (!(ridden > 0) || !(worked > 0) || !(lived > 0)) return EVEN
  const everyone = ridden / worked
  const pulled = riders.map(({ value, margin }, i) => {
    const { value: all, margin: ofAll } = workers[i]!
    if (!(all > 0) || margin === null || ofAll === null) return 1
    const share = value / all
    const spread = Math.sqrt(margin ** 2 + (share * ofAll) ** 2) / all / CONFIDENCE / everyone
    const off = share / everyone - 1
    return off ? 1 + (off * off ** 2) / (off ** 2 + spread ** 2) : 1
  })
  // The average is that of homes, so that adjusting a whole region changes nothing. Fewer people without a vehicle work.
  const average = pulled.reduce((sum, one, i) => sum + one * homes[i]!, 0) / lived
  return pulled.map((one) => one / average) as RideRatios
}
/** What one resident of an area counts for, from its households by vehicles. */
export function adjustment(homes: readonly number[], ratios: RideRatios): number {
  const all = homes.reduce((sum, one) => sum + one, 0)
  return all > 0 ? homes.reduce((sum, one, i) => sum + one * ratios[i]!, 0) / all : 1
}

/** A job counts as much as two residents. */
export const PER_JOB = 2
export const demandOf = (riders: number, jobs: number): number => riders + PER_JOB * jobs

// ---- How often transit an area can support ----

/** Minutes between trips, with the least homes and the least jobs per acre. */
export interface Support { every: number; homes: number; jobs: number }
/** The usual ones. See docs/analyses.md for whose limits these are. */
export const SUPPORTED: readonly Support[] = [
  { every: 15, homes: 12, jobs: 13 },
  { every: 30, homes: 6, jobs: 8 },
  { every: 60, homes: 3, jobs: 4 },
]
/** The best that either homes or jobs support, as a place in the list above. Its length when that is none of them. */
export function supportedBy(homes: number, jobs: number, limits: readonly Support[] = SUPPORTED): number {
  const found = limits.findIndex((one) => homes >= one.homes || jobs >= one.jobs)
  return found < 0 ? limits.length : found
}

/** Minutes between trips of a class of supported frequency. Null for the lowest one. */
export const minutesSupported = (index: number, tenMinute?: boolean): number | null => (tenMinute && index === 0 ? 10 : SUPPORTED[index - (tenMinute ? 1 : 0)]?.every ?? null)
