// Who lives and works inside an area, from census areas it covers partly and census blocks counted whole.
// Follows js/core/census.js; test/near.test.ts checks it against what the current app recorded.
import { intersect } from '@turf/intersect'
import { featureCollection, multiPolygon } from '@turf/helpers'
import { blockWeightedFractions } from './apportion.ts'
import { areaSqMi } from './areas.ts'
import { pointInRing } from './boxHits.ts'
import { boundsOf, type LngLat } from './paths.ts'

type Parts = LngLat[][][]
/** A block group or tract. `pop` and `homes` are its 2020 residents and housing units. */
export interface CensusArea { geoid: string; pop: number; homes: number; parts: Parts }
/** `at` is a place the Census chose inside the block. */
export interface Block { geoid: string; at: LngLat; pop: number; homes: number }
/** What decides how much of a census area that is partly inside counts. */
export type Partial = 'residents' | 'land' | 'whole'

export function blocksInside(parts: Parts, blocks: readonly Block[]): Block[] {
  const bounded = parts.map((rings) => ({ rings, bounds: boundsOf(rings[0]!)! }))
  return blocks.filter(({ at }) => bounded.some(({ rings: [outer, ...holes], bounds: [[west, south], [east, north]] }) =>
    at[0] >= west && at[0] <= east && at[1] >= south && at[1] <= north && pointInRing(at, outer!) && !holes.some((hole) => pointInRing(at, hole))))
}

/** The share of each census area that is inside, for those that are at least partly. */
export function sharesInside(parts: Parts, areas: readonly CensusArea[], inside: readonly Block[], partial: Partial): Map<string, number> {
  const box = boundsOf(parts.flatMap(([outer]) => outer!))
  if (!box) return new Map()
  const near = areas.filter((area) => {
    const bounds = boundsOf(area.parts.flatMap(([outer]) => outer!))
    return bounds && bounds[0][0] <= box[1][0] && bounds[1][0] >= box[0][0] && bounds[0][1] <= box[1][1] && bounds[1][1] >= box[0][1]
  })
  // Working out land takes long, so only where it decides: everywhere, or where nobody lives.
  const land: Record<string, number> = {}
  for (const area of near) if (partial !== 'residents' || !(area.pop || area.homes)) land[area.geoid] = landShare(parts, area.parts)
  if (partial !== 'residents') return new Map(Object.entries(land).filter(([, share]) => share > 0).map(([geoid, share]) => [geoid, partial === 'whole' ? 1 : share]))

  const lengths = new Set(near.map(({ geoid }) => geoid.length))
  const counted = new Map(near.map(({ geoid }) => [geoid, { pop: 0, homes: 0 }]))
  for (const { geoid, pop, homes } of inside) {
    for (const length of lengths) {
      const sums = counted.get(geoid.slice(0, length))
      if (!sums) continue
      sums.pop += pop
      sums.homes += homes
    }
  }
  // Blocks outside do not have to be known one by one: together they are what is left of the census area's own totals.
  const outside = near.map(({ geoid, pop, homes }) => {
    const sums = counted.get(geoid)!
    return { geoid: `${geoid}outside`, pop: pop - sums.pop, hu: homes - sums.homes }
  })
  const { fractions } = blockWeightedFractions([...counted.keys()], [...inside.map(({ geoid, pop, homes }) => ({ geoid, pop, hu: homes })), ...outside], inside.map(({ geoid }) => geoid), land)
  return new Map(Object.entries(fractions).filter(([, share]) => share > 0))
}

function landShare(parts: Parts, area: Parts): number {
  const shared = intersect(featureCollection([multiPolygon(parts), multiPolygon(area)]))
  if (!shared) return 0
  const { geometry } = shared
  const whole = areaSqMi(area)
  return whole > 0 ? Math.min(1, areaSqMi((geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as Parts) / whole) : 0
}

/** Adds up a figure over census areas by the share of each that counts. Only for counts: medians and percentages cannot be added. */
export function sumOf(shares: ReadonlyMap<string, number>, figure: (geoid: string) => number | undefined): number {
  let sum = 0
  for (const [geoid, share] of shares) sum += (figure(geoid) ?? 0) * share
  return sum
}

/** A figure of a survey. `margin` is its margin of error at 90% confidence, null when it has none. */
export interface Estimate { value: number; margin: number | null }
/**
 * The margin of error of such a sum, as the Census Bureau works it out: the square root of the squares added up, with only the
 * largest of those around nobody. Null when one is missing.
 */
export function marginOf(shares: ReadonlyMap<string, number>, figure: (geoid: string) => Estimate | undefined): number | null {
  let squares = 0
  let ofNobody = 0
  for (const [geoid, share] of shares) {
    const one = figure(geoid)
    if (!one) continue
    if (one.margin === null) return null
    const square = (one.margin * share) ** 2
    if (one.value) squares += square
    else ofNobody = Math.max(ofNobody, square)
  }
  return Math.sqrt(squares + ofNobody)
}
