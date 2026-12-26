// How many people are likely to ride transit across an area. Runs in the worker.
import { joinAreas } from '../engines/clip.ts'
import { demandOf, supportedBy, type Support } from '../engines/demand.ts'
import { gridAround, HEXAGON_ACRES, hexagonAt } from '../engines/hexagons.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Demand, LngLat, Parts, PeopleFigures } from '../project/types.ts'
import { CannotAnswer, comparing } from './answering.ts'
import { cutHexagons, groupedByArea, overlapsOf, reporting, sharedLand, type Reporting } from './geography.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { areasAround, piecesOf, type Tools } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, routeArounds, type NearFeeds, type OftenAsked } from './transit.ts'

/** Where to look: an area, or what is around some things. */
export interface FieldAsked extends Reporting { area: Parts | null; around: Around | null; feeds: NearFeeds | null; /** For buffers, which may follow streets. Without them everything is measured in a straight line. */ fieldWays?: Ways }
export interface DemandQuestion extends FieldAsked {
  /** What transit reaches is left out: any, or that with a trip every `within` minutes, or often enough for the place. Null for nothing. */
  without: { transit: OftenAsked; within: number | 'enough' | null } | null
  /** What each frequency takes. */
  limits: Support[]
  ways: Ways
  census: CensusAsked
}
/** The pieces of the area that is meant. They may overlap. */
export async function fieldPieces({ area, around, feeds, fieldWays }: FieldAsked, pause: Tools['pause']): Promise<Parts> {
  if (area) return area
  const things = [...(around ? [around] : []), ...(feeds ? (await aroundsOf(feeds, pause)).values() : [])]
  const measured = await areasAround(things, fieldWays ?? { closed: [], links: [] }, pause)
  if (!measured) throw new CannotAnswer('streets')
  return piecesOf(measured.areas)
}
export function gridOf(blocks: readonly LivingBlock[]): LngLat {
  const [[west, south], [east, north]] = boundsOf(blocks.map(({ at }) => at))!
  return gridAround([(west + east) / 2, (south + north) / 2])
}
const isUsed = ({ residents, households, jobs }: LivingBlock) => residents > 0 || households > 0 || jobs > 0
/** The hexagons with any of the blocks inside, each with all of its blocks, those outside as well. */
export function hexagonsOf(all: readonly LivingBlock[], inside: readonly LivingBlock[], grid = gridOf(inside), acres?: number): { grid: LngLat; blocksIn: Map<number, LivingBlock[]> } {
  const blocksIn = new Map<number, LivingBlock[]>(inside.filter(isUsed).map(({ at }) => [hexagonAt(grid, at, acres), []]))
  for (const block of all) if (isUsed(block)) blocksIn.get(hexagonAt(grid, block.at, acres))?.push(block)
  return { grid, blocksIn }
}
/** Boxes that hold every block of the hexagons at the edge of some pieces: they reach half a mile out. */
export const boxesAround = (pieces: Parts) => pieces.map(([outer]) => {
  const [west, south, east, north] = boxOf(outer!)
  const [lat, lng] = [0.012, 0.012 / Math.cos((((south + north) / 2) * Math.PI) / 180)]
  return [west - lng, south - lat, east + lng, north + lat] as [number, number, number, number]
})
export function grownBox([west, south, east, north]: Box, miles: number): Box {
  const [lat, lng] = [miles / 69, miles / (69 * Math.cos((((south + north) / 2) * Math.PI) / 180))]
  return [west - lng, south - lat, east + lng, north + lat]
}

const tenth = (value: number) => Math.round(value * 10) / 10
/** Half the trips a place supports are too few. Each tier needs its own edge. */
export const enough = (limits: readonly Support[]) => limits.map(({ every }) => 2 * every - 1)
/** `all` are those that say how dense it is: the boundary may cut some of them off. */
interface Hexagon { id: number; some: LivingBlock[]; all: readonly LivingBlock[]; acres: number; wholeAcres: number; supports?: number }
export const demand = comparing(async ({ without, limits, ways, census, ...asked }: DemandQuestion, pause): Promise<Demand | null> => {
  const pieces = await fieldPieces(asked, pause)
  const { mapped, wholes } = await reporting(asked, pieces, boxesAround(pieces), pause)
  const { areas, cellAcres } = mapped
  const isCensus = asked.geography?.kind === 'census'
  const boundary = areas && asked.allocation === 'whole' ? Object.values(areas).flatMap(({ parts }) => parts) : pieces
  const living = await livingNear(boxesAround([...boundary, ...[...wholes.values()].flatMap(({ parts }) => parts)]), census, pause)
  const inside = new Set(blocksInside(boundary, living.blocks))
  let [streetsFrom, far]: [Demand['streetsFrom'], string[]] = [mapped.streetsFrom ?? null, mapped.far ?? []]
  /** What is near transit up to each edge. */
  const reached: Set<LivingBlock>[] = []
  if (without) {
    const edges = without.within === 'enough' ? enough(limits) : without.within === null ? [] : [without.within]
    const used = Math.max(1, edges.length)
    const routes = await routeArounds(without.transit, edges, pause)
    const measured = await areasAround(routes.flatMap(({ bands }) => bands.slice(0, used)), ways, pause)
    if (!measured) return null
    streetsFrom = measured.streetsFrom ?? streetsFrom
    far = [...new Set([...far, ...measured.far])]
    for (let at = 0; at < used; at++) {
      await pause()
      reached.push(new Set(blocksInside(piecesOf(measured.areas.filter((_, i) => i % used <= at)), living.blocks)))
    }
  }
  const isUnder = without?.within === 'enough'
  const blocks = without && !isUnder ? living.blocks.filter((block) => !reached[0]!.has(block)) : living.blocks
  const own = blocks.filter((block) => inside.has(block))
  const ratios = living.ratios.map((of) => of.map((one) => Number(one.toFixed(3)))) as Demand['ratios']
  const details = { ...mapped, streetsFrom, far, ...(limits?.[0]?.every === 10 && { tenMinute: true as const }) }
  const nobody = { ...details, counts: { residents: living.residentsOf([]), jobs: await living.jobsOf([]) }, grid: [0, 0] as LngLat, hexagons: [], ratios }
  const byLand = areas && asked.allocation === 'land' && !without && !census.future
  if (!own.length && !byLand) return nobody
  // Whatever is left out, the same place has the same hexagons.
  const { grid, blocksIn } = areas
    ? { grid: [0, 0] as LngLat, blocksIn: groupedByArea(areas, blocks, isCensus) }
    : hexagonsOf(blocks, own, gridOf([...inside]), cellAcres)
  const cuts = areas ? {} : await cutHexagons(boundary, grid, blocksIn.keys(), cellAcres, pause)
  await pause()
  let left = [...blocksIn].flatMap(([id, found]): Hexagon[] => {
    const cut = wholes.get(id)
    const usual = cellAcres ?? HEXAGON_ACRES
    const acres = areas?.[id]?.acres ?? cuts[id]?.acres ?? usual
    const some = byLand ? living.byLand(areas[id]!.parts, found) : areas ? found : found.filter((block) => inside.has(block))
    if (!some.some(isUsed)) return []
    return [{ id, some, acres, ...(areas
      ? { all: cut ? blocksOf(id, asked.geography, blocks) : some, wholeAcres: cut?.acres ?? acres }
      : { all: found, wholeAcres: usual }) }]
  })
  // What a place supports goes by all of it, and not only by those who are too far from what runs.
  if (isUnder) left = left.flatMap((one): Hexagon[] => {
    const per = (of: 'households' | 'jobs') => one.all.reduce((sum, block) => sum + block[of], 0) / one.wholeAcres
    const supports = supportedBy(per('households'), per('jobs'), limits)
    const some = supports < limits.length ? one.some.filter((block) => !reached[supports]!.has(block)) : []
    return some.length ? [{ ...one, some, supports }] : []
  })
  if (!left.length) return nobody
  const hexagons = left.map(({ id, some, all, acres, wholeAcres, supports }) => {
    const own = figuresIn(some, living.groups)
    const whole = wholeAcres > acres ? { ...figuresIn(all, living.groups), acres: wholeAcres } : undefined
    const { homes, jobs } = whole ?? own
    return { id, supports: supports ?? supportedBy(homes / wholeAcres, jobs / wholeAcres, limits), ...own, ...((areas || cellAcres || whole) && { acres }), ...(whole && { whole }) }
  })
  // Everyone counts once in the total, however many polygons or walksheds they are in.
  const once = new Set(left.flatMap(({ some }) => some))
  const shared = !areas || isCensus ? [] : byLand
    ? (await sharedLand(areas, pause)).map(({ ids, parts }) => ({ ids, blocks: living.byLand(parts, blocksInside(parts, living.blocks)) }))
    : overlapsOf(new Map(left.map(({ id, some }) => [id, some])))
  const overlaps = shared.map(({ ids, blocks: both }) => ({ ids, figures: figuresIn(both, living.groups) }))
  const everyone = byLand && overlaps.length ? living.byLand(joinAreas(left.flatMap(({ id }) => areas[id]!.parts)), [...once]) : [...once]
  return {
    ...details, grid, ratios, ...(Object.keys(cuts).length > 0 && { cuts }), ...(overlaps.length > 0 && { overlaps }),
    counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(byLand ? [...new Set([...blocksIn.values()].flat())] : everyone) },
    hexagons: hexagons.sort((a, b) => demandOf(b.riders, b.jobs) - demandOf(a.riders, a.jobs) || a.id - b.id),
  }
})
/** Every block of a census area. */
const blocksOf = (id: number, geography: Reporting['geography'], blocks: readonly LivingBlock[]) => {
  const digits = geography?.kind === 'census' && geography.level === 'tract' ? 11 : 12
  return blocks.filter(({ geoid }) => Number(geoid.slice(0, digits)) === id)
}
function figuresIn(blocks: readonly LivingBlock[], groups: (area: string) => Record<'noVehicle' | 'poverty' | 'over64' | 'young', number>): PeopleFigures {
  const sum: PeopleFigures = { residents: 0, riders: 0, homes: 0, jobs: 0, noVehicle: 0, poverty: 0, over64: 0, young: 0 }
  for (const { residents, riders, households, jobs, area } of blocks) {
    const shares = groups(area)
    sum.residents += residents
    sum.riders += riders
    sum.homes += households
    sum.jobs += jobs
    sum.noVehicle += households * shares.noVehicle
    for (const id of ['poverty', 'over64', 'young'] as const) sum[id] += residents * shares[id]
  }
  return Object.fromEntries(Object.entries(sum).map(([id, value]) => [id, tenth(value)])) as unknown as PeopleFigures
}
