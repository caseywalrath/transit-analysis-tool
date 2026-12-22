// Intersection crossing penalties. Port of js/core/walk-cost.js, checked against the same
// recorded values (test/walkCost.test.ts).
// The penalty belongs to the junction, not the turn: a deliberate approximation.
export type Tier = 'major' | 'minor'
export interface CrossingSettings {
  majorSec?: number
  minorSec?: number
  speedKmh?: number
}

// Tertiary streets stay minor on purpose: they are usually collectors, often without signals.
const MAJOR = new Set(['primary', 'primary_link', 'secondary', 'secondary_link'])

/** Unknown or missing street classes count as minor. */
export const roadTier = (highway?: string | null): Tier => (MAJOR.has(highway ?? '') ? 'major' : 'minor')

/** Takes the class of every street meeting at a point. Fewer than three is a bend or dead end, not a junction. */
export function nodeTier(highways?: readonly string[] | null): Tier | null {
  if (!highways || highways.length < 3) return null
  return highways.some((highway) => roadTier(highway) === 'major') ? 'major' : 'minor'
}

/** Converts a fixed delay in seconds to the distance walked in that time, so the delay is the same at any speed. */
export function penaltyKm(tier: Tier | null, settings: CrossingSettings = {}): number {
  if (!tier) return 0
  const seconds = tier === 'major' ? settings.majorSec : settings.minorSec
  if (!seconds || !settings.speedKmh) return 0
  return (settings.speedKmh * seconds) / 3600
}
