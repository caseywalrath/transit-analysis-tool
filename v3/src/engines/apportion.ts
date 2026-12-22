// Census-geography apportionment: for each geography, the share of its residents who live inside a study area,
// from 2020 census-block populations. Block GEOIDs nest inside block-group and tract GEOIDs, so membership is a
// string-prefix match, never a geometry test.
// Fallback per geography: population share, then housing-unit share when the population is all zero, then the
// caller's land-area fraction when there are no blocks to weigh.
// Port of js/core/apportion.js; test/apportion.test.ts checks it against the recorded values.

export interface CensusBlock {
  geoid: string
  pop: number
  hu: number
}

/** Which measure a share came from: block population, housing units, the caller's land-area fraction, or nothing. */
export type Basis = 'pop' | 'hu' | 'area' | 'none'

export interface Apportionment {
  fractions: Record<string, number>
  basis: Record<string, Basis>
}

interface Totals {
  popAll: number
  popIn: number
  huAll: number
  huIn: number
}

// Non-numbers, NaN, Infinity and negatives count as zero. Letting a negative through would shrink the
// denominator and push a share above its true value.
const nonNegative = (x: number): number => (Number.isFinite(x) && x > 0 ? x : 0)

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x))

// One share per requested geography, computed from the blocks inside it. Blocks are read once per distinct
// GEOID length, so the cost does not grow with the number of geographies.
export function blockWeightedFractions(
  geoids: readonly unknown[] | null,
  blocks: readonly (CensusBlock | null | undefined)[] | null,
  insideBlockIds: readonly unknown[] | null,
  areaFractions: Readonly<Record<string, number>> | null,
): Apportionment {
  const inside = new Set<string>()
  for (const id of insideBlockIds ?? []) {
    if (typeof id === 'string') inside.add(id)
  }

  // A block listed twice is counted once, from its first entry.
  const seen = new Set<string>()
  const unique: CensusBlock[] = []
  for (const blk of blocks ?? []) {
    if (!blk || typeof blk.geoid !== 'string' || blk.geoid.length === 0) continue
    if (seen.has(blk.geoid)) continue
    seen.add(blk.geoid)
    unique.push(blk)
  }

  // An empty string would prefix-match every block in the file, so it is treated like any other unusable GEOID.
  const wanted: string[] = []
  for (const g of geoids ?? []) {
    if (typeof g === 'string' && g.length > 0) wanted.push(g)
  }

  const totalsByLength = new Map<number, Map<string, Totals>>()
  for (const len of new Set(wanted.map((g) => g.length))) {
    const byPrefix = new Map<string, Totals>()
    for (const b of unique) {
      if (b.geoid.length < len) continue
      const key = b.geoid.slice(0, len)
      const t = byPrefix.get(key) ?? { popAll: 0, popIn: 0, huAll: 0, huIn: 0 }
      byPrefix.set(key, t)
      const pop = nonNegative(b.pop)
      const hu = nonNegative(b.hu)
      t.popAll += pop
      t.huAll += hu
      if (inside.has(b.geoid)) {
        t.popIn += pop
        t.huIn += hu
      }
    }
    totalsByLength.set(len, byPrefix)
  }

  const fractions: Record<string, number> = {}
  const basis: Record<string, Basis> = {}
  for (const geoid of new Set(wanted)) {
    const totals = totalsByLength.get(geoid.length)?.get(geoid)
    const areaFrac = areaFractions && Object.hasOwn(areaFractions, geoid) ? areaFractions[geoid] : undefined
    let frac = 0
    let how: Basis = 'none'
    if (totals && totals.popAll > 0) {
      frac = totals.popIn / totals.popAll
      how = 'pop'
    } else if (totals && totals.huAll > 0) {
      frac = totals.huIn / totals.huAll
      how = 'hu'
    } else if (areaFrac !== undefined && Number.isFinite(areaFrac)) {
      frac = areaFrac
      how = 'area'
    }
    fractions[geoid] = clamp01(frac)
    basis[geoid] = how
  }

  return { fractions, basis }
}
