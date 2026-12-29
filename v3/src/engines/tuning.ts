// Densities for each rating that follow what a network already runs, in place of published ones.
import type { Support } from './demand.ts'

/** A transit route with the density around it, a job counting as two residents, and the minutes between its trips. */
export interface Running { density: number; every: number | null; /** The share of its path that is far from any stop, from 0 to 1. */ gaps: number }
/** What a rating comes to, from how many routes. Null where they are too few to say. */
export interface Tuned { density: number | null; routes: number }

/** Fewer routes than this say more about each of them than about a frequency. */
export const FEW_RUNNING = 5
/** A route that runs every 33 minutes on average is one that runs every half hour. */
const ABOUT = 1.15
/** What is near an express or a commuter train is near a few stops only, and not along its way. */
const MOST_GAPS = 0.15
/** This share of the routes with a frequency is below the density that their rating starts at. */
const BELOW = 0.25

/** For each rating, the density that three in four of the routes with its frequency reach. */
export function tunedTo(routes: readonly Running[], limits: readonly Pick<Support, 'every'>[]): Tuned[] {
  const along = routes.filter(({ gaps }) => gaps < MOST_GAPS)
  return limits.map(({ every: most }, i) => {
    const least = i ? limits[i - 1]!.every * ABOUT : 0
    const found = along.flatMap(({ density, every }) => (every !== null && every > least && every <= most * ABOUT ? [density] : [])).sort((a, b) => a - b)
    return { density: found.length < FEW_RUNNING ? null : Number(found[Math.floor(BELOW * (found.length - 1))]!.toFixed(1)), routes: found.length }
  })
}
