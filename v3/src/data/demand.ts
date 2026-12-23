// How many people are likely to ride transit across an area, in hexagons. Runs in the worker.
import { demandOf, SUPPORTED, supportedBy, type Support } from '../engines/demand.ts'
import { gridAround, HEXAGON_ACRES, hexagonAt } from '../engines/hexagons.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Demand, HexagonFigures, LngLat, Parts } from '../project/types.ts'
import { comparing } from './answering.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { areasAround, piecesOf, type Tools } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, routeArounds, type NearFeeds, type OftenAsked } from './transit.ts'

/** Where to look: an area, or what is around some things. */
export interface FieldAsked { area: Parts | null; around: Around | null; feeds: NearFeeds | null }
export interface DemandQuestion extends FieldAsked {
  /** What transit reaches is left out: any, or that with a trip every `within` minutes, or often enough for the place. Null for nothing. */
  without: { transit: OftenAsked; within: number | 'enough' | null } | null
  /** What each frequency takes. */
  limits: Support[]
  ways: Ways
  census: CensusAsked
}
/** The pieces of the area that is meant. They may overlap. */
export async function fieldPieces({ area, around, feeds }: FieldAsked, pause: Tools['pause']): Promise<Parts> {
  if (area) return area
  const things = [...(around ? [around] : []), ...(feeds ? (await aroundsOf(feeds, pause)).values() : [])]
  // Straight lines, which need no streets.
  const measured = await areasAround(things, { closed: [], links: [] }, pause)
  return piecesOf(measured!.areas)
}
export function gridOf(blocks: readonly LivingBlock[]): LngLat {
  const [[west, south], [east, north]] = boundsOf(blocks.map(({ at }) => at))!
  return gridAround([(west + east) / 2, (south + north) / 2])
}
/** The hexagons with any of these blocks, each with all of its blocks: one at the edge is whole. */
export function hexagonsOf(all: readonly LivingBlock[], inside: readonly LivingBlock[], grid = gridOf(inside)): { grid: LngLat; blocksIn: Map<number, LivingBlock[]> } {
  const isUsed = ({ residents, households, jobs }: LivingBlock) => residents > 0 || households > 0 || jobs > 0
  const blocksIn = new Map<number, LivingBlock[]>(inside.filter(isUsed).map(({ at }) => [hexagonAt(grid, at), []]))
  for (const block of all) if (isUsed(block)) blocksIn.get(hexagonAt(grid, block.at))?.push(block)
  return { grid, blocksIn }
}
/** Boxes that hold every block of the hexagons at the edge of some pieces: they reach half a mile out. */
export const boxesAround = (pieces: Parts) => pieces.map(([outer]) => {
  const [west, south, east, north] = boxOf(outer!)
  const [lat, lng] = [0.012, 0.012 / Math.cos((((south + north) / 2) * Math.PI) / 180)]
  return [west - lng, south - lat, east + lng, north + lat] as [number, number, number, number]
})

const tenth = (value: number) => Math.round(value * 10) / 10
/** Half of the trips that a place supports are too few, so more than that are enough. One edge for each frequency in SUPPORTED. */
const ENOUGH = SUPPORTED.map(({ every }) => 2 * every - 1)
type Hexagon = [id: number, blocks: LivingBlock[], supports?: number]
export const demand = comparing(async ({ without, limits, ways, census, ...asked }: DemandQuestion, pause): Promise<Demand | null> => {
  const pieces = await fieldPieces(asked, pause)
  const living = await livingNear(boxesAround(pieces), census, pause)
  const inside = new Set(blocksInside(pieces, living.blocks))
  let [streetsFrom, far]: [Demand['streetsFrom'], string[]] = [null, []]
  /** What is near transit up to each edge. */
  const reached: Set<LivingBlock>[] = []
  if (without) {
    const edges = without.within === 'enough' ? ENOUGH : without.within === null ? [] : [without.within]
    const used = Math.max(1, edges.length)
    const routes = await routeArounds(without.transit, edges, pause)
    const measured = await areasAround(routes.flatMap(({ bands }) => bands.slice(0, used)), ways, pause)
    if (!measured) return null
    ;({ streetsFrom, far } = measured)
    for (let at = 0; at < used; at++) {
      await pause()
      reached.push(new Set(blocksInside(piecesOf(measured.areas.filter((_, i) => i % used <= at)), living.blocks)))
    }
  }
  const isUnder = without?.within === 'enough'
  const blocks = without && !isUnder ? living.blocks.filter((block) => !reached[0]!.has(block)) : living.blocks
  const own = blocks.filter((block) => inside.has(block))
  const ratios = living.ratios.map((of) => of.map((one) => Number(one.toFixed(3)))) as Demand['ratios']
  const nobody = { streetsFrom, far, counts: { residents: living.residentsOf([]), jobs: await living.jobsOf([]) }, grid: [0, 0] as LngLat, hexagons: [], ratios }
  if (!own.length) return nobody
  // Whatever is left out, the same place has the same hexagons.
  const { grid, blocksIn } = hexagonsOf(blocks, own, gridOf([...inside]))
  await pause()
  let left: Hexagon[] = [...blocksIn]
  // What a place supports goes by all of it, and not only by those who are too far from what runs.
  if (isUnder) left = left.flatMap(([id, all]): Hexagon[] => {
    const per = (of: 'households' | 'jobs') => all.reduce((sum, one) => sum + one[of], 0) / HEXAGON_ACRES
    const supports = supportedBy(per('households'), per('jobs'), limits)
    const some = supports < limits.length ? all.filter((block) => !reached[supports]!.has(block)) : []
    return some.length ? [[id, some, supports]] : []
  })
  const everyone = left.flatMap(([, some]) => some)
  if (!everyone.length) return nobody
  const hexagons = left.map(([id, some, supports]) => { const own = figuresIn(some, living.groups); return { id, supports: supports ?? supportedBy(own.homes / HEXAGON_ACRES, own.jobs / HEXAGON_ACRES, limits), ...own } })
  return {
    streetsFrom, far, grid, ratios,
    counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(everyone) },
    hexagons: hexagons.sort((a, b) => demandOf(b.riders, b.jobs) - demandOf(a.riders, a.jobs) || a.id - b.id),
  }
})
function figuresIn(blocks: readonly LivingBlock[], groups: (area: string) => Record<'noVehicle' | 'poverty' | 'over64' | 'young', number>): HexagonFigures {
  const sum: HexagonFigures = { residents: 0, riders: 0, homes: 0, jobs: 0, noVehicle: 0, poverty: 0, over64: 0, young: 0 }
  for (const { residents, riders, households, jobs, area } of blocks) {
    const shares = groups(area)
    sum.residents += residents
    sum.riders += riders
    sum.homes += households
    sum.jobs += jobs
    sum.noVehicle += households * shares.noVehicle
    for (const id of ['poverty', 'over64', 'young'] as const) sum[id] += residents * shares[id]
  }
  return Object.fromEntries(Object.entries(sum).map(([id, value]) => [id, tenth(value)])) as unknown as HexagonFigures
}
