// How many people are likely to ride transit across an area, in hexagons. Runs in the worker.
import { demandOf } from '../engines/demand.ts'
import { gridAround, hexagonAt } from '../engines/hexagons.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Demand, HexagonFigures, LngLat, Parts } from '../project/types.ts'
import { answering } from './answering.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { areasAround, piecesOf, type Tools } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, feedArounds, type FeedsAsked, type NearFeeds, type RouteAround } from './transit.ts'

/** Where to look: an area, or what is around some things. */
export interface FieldAsked { area: Parts | null; around: Around | null; feeds: NearFeeds | null }
export interface DemandQuestion extends FieldAsked {
  /** What transit reaches is left out. Null for nothing. */
  without: { routes: RouteAround[]; feeds: FeedsAsked | null; onlyFrequent: boolean } | null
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
/** The hexagons with any of these blocks, each with all of its blocks: one at the edge is whole. */
export function hexagonsOf(all: readonly LivingBlock[], inside: readonly LivingBlock[]): { grid: LngLat; blocksIn: Map<number, LivingBlock[]> } {
  const [[west, south], [east, north]] = boundsOf(inside.map(({ at }) => at))!
  const grid = gridAround([(west + east) / 2, (south + north) / 2])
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
export const demand = answering(async ({ without, ways, census, ...asked }: DemandQuestion, pause): Promise<Demand | null> => {
  const pieces = await fieldPieces(asked, pause)
  const living = await livingNear(boxesAround(pieces), census, pause)
  const inside = new Set(blocksInside(pieces, living.blocks))
  let blocks = living.blocks
  let [streetsFrom, far]: [Demand['streetsFrom'], string[]] = [null, []]
  if (without) {
    const routes = [...without.routes, ...without.feeds ? await feedArounds(without.feeds, pause) : []]
    const measured = await areasAround(routes.flatMap(({ frequent, other }) => (without.onlyFrequent ? [frequent] : [frequent, other])), ways, pause)
    if (!measured) return null
    ;({ streetsFrom, far } = measured)
    await pause()
    const reached = new Set(blocksInside(piecesOf(measured.areas), blocks))
    blocks = blocks.filter((block) => !reached.has(block))
  }
  const own = blocks.filter((block) => inside.has(block))
  const ratios = living.ratios.map((of) => of.map((one) => Number(one.toFixed(3)))) as Demand['ratios']
  if (!own.length) return { streetsFrom, far, counts: { residents: living.residentsOf([]), jobs: await living.jobsOf([]) }, grid: [0, 0], hexagons: [], ratios }
  const { grid, blocksIn } = hexagonsOf(blocks, own)
  await pause()
  const hexagons = [...blocksIn].map(([id, some]) => ({ id, ...figuresIn(some, living.groups) }))
  return {
    streetsFrom, far, grid, ratios,
    counts: { residents: living.residentsOf([...blocksIn.values()].flat()), jobs: await living.jobsOf([...blocksIn.values()].flat()) },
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
