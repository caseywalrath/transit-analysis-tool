// Where a figure stands among those of a whole network.

/** One route or stretch: residents and jobs per acre, and the two together, with how much of the network it is. */
export interface Standing { weight: number; density: number; residents: number; jobs: number }
/** Percentiles, from 1 to 99. */
export type Ranks = Record<'density' | 'residents' | 'jobs', number>

/** With fewer routes in the network, one route more or less moves a percentile by more than ten. Our judgment. */
export const FEWEST_RANKED = 10

/** Gives the share of the network that is below each figure. None is above all of itself, nor below. */
export function rankerOf(all: readonly Standing[]): (one: Standing) => Ranks {
  const total = all.reduce((sum, { weight }) => sum + weight, 0)
  const rank = (one: Standing, key: keyof Ranks) => {
    const below = all.reduce((sum, other) => (other[key] < one[key] ? sum + other.weight : sum), 0)
    return Math.min(99, Math.max(1, Math.round((100 * below) / total)))
  }
  return (one) => ({ density: rank(one, 'density'), residents: rank(one, 'residents'), jobs: rank(one, 'jobs') })
}
