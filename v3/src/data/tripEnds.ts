// Where the trips of ADA paratransit begin and end: who has difficulty walking, block by block, and jobs, in the area of today and in
// another. What the page works out trips from. Runs in the worker.
import { blocksInside } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { shareReader, TRACT_CELLS } from '../engines/profile.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Parts, TripShift } from '../project/types.ts'
import { tidyNumber } from './answering.ts'
import { surveyOf } from './census.ts'
import { grownBox } from './demand.ts'
import { livingNear, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'

const WALKING = 'ambulatory'
export type Weight = (block: LivingBlock) => number
export const sumBlocks = (blocks: Iterable<LivingBlock>, weight: Weight): number => { let sum = 0; for (const block of blocks) sum += weight(block); return sum }
/** Nothing is a share of nothing. */
const shareOf = (some: number, all: number) => (all > 0 ? tidyNumber(Math.min(1, some / all)) : 0)

/** Who has difficulty walking, by the share of each tract. All residents where the survey does not say. */
export async function walkingIn(inside: readonly LivingBlock[], year: number): Promise<{ hasRates: boolean; walking: Weight }> {
  const read = shareReader(await surveyOf([...new Set(inside.map(({ geoid }) => geoid.slice(0, 11)))], 'tract', year, TRACT_CELLS))
  const lived = inside.filter(({ residents }) => residents > 0)
  const hasRates = !lived.length || lived.some(({ geoid }) => read(geoid.slice(0, 11), WALKING) !== null)
  return { hasRates, walking: ({ geoid, residents }) => (hasRates ? residents * (read(geoid.slice(0, 11), WALKING) ?? 0) : residents) }
}
export interface TripEnds extends TripShift { living: LivingBlock[]; groups: (area: string) => { over64: number }; inBase: ReadonlySet<LivingBlock>; inNext: ReadonlySet<LivingBlock>; inside: LivingBlock[]; hasRates: boolean; walking: Weight }
/** `next` is null when it is the same area. The boxes are those of both. Null where there is no census. */
export async function tripEnds(today: Parts, next: Parts | null, boxes: readonly Box[], census: CensusAsked, pause: Tools['pause']): Promise<TripEnds | null> {
  // Along the corridors, and as far out as the hexagons at the edge reach. One box around everything would hold much that is far from them.
  const { blocks: living, groups } = await livingNear(boxes.map((box) => grownBox(box, 0.75)), census, pause)
  if (!living.length) return null
  const inBase = new Set(blocksInside(today, living))
  const inNext = next ? new Set(blocksInside(next, living)) : inBase
  const inside = [...new Set([...inBase, ...inNext])]
  await pause()
  const { hasRates, walking } = await walkingIn(inside, census.year)
  const gained = [...inNext].filter((block) => !inBase.has(block))
  const lost = [...inBase].filter((block) => !inNext.has(block))
  const jobsOf: Weight = ({ jobs }) => jobs
  const [homes, jobs] = [sumBlocks(inBase, walking), sumBlocks(inBase, jobsOf)]
  return {
    living, groups, inBase, inNext, inside, hasRates, walking, homes: tidyNumber(homes), jobs: tidyNumber(jobs),
    gained: homes > 0 ? tidyNumber(sumBlocks(gained, walking) / homes) : 0, lostHomes: shareOf(sumBlocks(lost, walking), homes), lostJobs: shareOf(sumBlocks(lost, jobsOf), jobs),
  }
}
