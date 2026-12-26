// Where an agency's ADA paratransit goes today and where it would go: how large both are, who is inside, and what is gained and
// lost between them. The page works out trips and money from that. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import { blocksInside, type Counts } from '../engines/people.ts'
import { shareReader, TRACT_CELLS } from '../engines/profile.ts'
import type { LngLat, Paratransit, ParatransitArea, Parts, RouteKey } from '../project/types.ts'
import { piecesOf, requiredArea, type AdaQuestion } from './adaArea.ts'
import { answering, tidyNumber } from './answering.ts'
import { fieldOf, nobody } from './answers.ts'
import { surveyOf } from './census.ts'
import { gridOf, grownBox, hexagonsOf } from './demand.ts'
import { cutHexagons } from './geography.ts'
import { livingNear, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'

export interface ParatransitQuestion { base: AdaQuestion; /** Null when it is the same as the base. */ scenario: AdaQuestion | null; keepsRiders: boolean }

const WALKING = 'ambulatory'
type Required = Awaited<ReturnType<typeof requiredArea>>
async function countsOf({ total, required, all, boxes }: Required, { census, area }: AdaQuestion, pause: Tools['pause']): Promise<Counts> {
  if (!total.length) return { residents: nobody(), jobs: nobody() }
  const field = await fieldOf(total, census, pause, boxes)
  const inside = blocksInside(total, field.blocks)
  await pause()
  const within = area ?? undefined
  return { residents: field.residents(total, inside, within, field.share(piecesOf(required, all.gaps), inside, within)), jobs: await field.jobs(inside) }
}
const sumOf = (blocks: Iterable<LivingBlock>, weight: (block: LivingBlock) => number) => { let sum = 0; for (const block of blocks) sum += weight(block); return sum }
/** Nothing is a share of nothing. */
const shareOf = (some: number, all: number) => (all > 0 ? tidyNumber(Math.min(1, some / all)) : 0)

/** Transit routes that some areas go without, or count at all times. */
export function leftOutOf(areas: readonly Required[]): Pick<Paratransit, 'outside' | 'bare' | 'untimed'> {
  const each = (of: (one: Required) => RouteKey[]) => [...new Set(areas.flatMap(of))]
  return { outside: each(({ outside }) => outside), bare: each(({ bare }) => bare), untimed: each(({ around }) => around.flatMap(({ key, ada, corridors }) => (ada === 'required' && corridors.some(({ runs }) => !runs) ? [key] : []))) }
}
/** Who has difficulty walking, by the share of each tract. All residents where the survey does not say. */
export async function walkingIn(inside: readonly LivingBlock[], year: number): Promise<{ hasRates: boolean; walking: (block: LivingBlock) => number }> {
  const read = shareReader(await surveyOf([...new Set(inside.map(({ geoid }) => geoid.slice(0, 11)))], 'tract', year, TRACT_CELLS))
  const lived = inside.filter(({ residents }) => residents > 0)
  const hasRates = !lived.length || lived.some(({ geoid }) => read(geoid.slice(0, 11), WALKING) !== null)
  return { hasRates, walking: ({ geoid, residents }) => (hasRates ? residents * (read(geoid.slice(0, 11), WALKING) ?? 0) : residents) }
}

export const paratransit = answering(async ({ base: today, scenario: other, keepsRiders }: ParatransitQuestion, pause): Promise<Paratransit> => {
  const { census } = today
  const was = await requiredArea(today, pause)
  const is = other ? await requiredArea(other, pause) : was
  const served = other && keepsRiders ? joinAreas([...was.total, ...is.total]) : is.total
  const everywhere = [...was.total, ...(other ? is.total : [])]
  const counts = await countsOf(was, today, pause)
  const next = other ? await countsOf(is, other, pause) : counts
  const answer: Paratransit = {
    base: { sqMi: tidyNumber(areaSqMi(was.total)), ...counts, walking: 0 }, scenario: { sqMi: tidyNumber(areaSqMi(is.total)), ...next, walking: 0 }, counts: next, ...(!other && { isSame: true as const }),
    servedSqMi: tidyNumber(areaSqMi(served)), homes: 0, gained: 0, lostHomes: 0, lostJobs: 0, ...leftOutOf([was, is]),
    grid: [0, 0], hexagons: [],
  }
  if (!everywhere.length) return answer

  // Along the corridors, and as far out as the hexagons at the edge reach. One box around everything would hold much that is far from them.
  const living = await livingNear([...was.boxes, ...(other ? is.boxes : [])].map((box) => grownBox(box, 0.75)), census, pause)
  const inBase = new Set(blocksInside(was.total, living.blocks))
  const inScenario = other ? new Set(blocksInside(is.total, living.blocks)) : inBase
  const inside = [...new Set([...inBase, ...inScenario])]
  await pause()
  if (!living.blocks.length) return answer
  const { hasRates, walking } = await walkingIn(inside, census.year)
  const gained = [...inScenario].filter((block) => !inBase.has(block))
  const lost = [...inBase].filter((block) => !inScenario.has(block))
  const [homes, jobs] = [sumOf(inBase, walking), sumOf(inBase, (block) => block.jobs)]
  const areaOf = (one: ParatransitArea, some: Iterable<LivingBlock>): ParatransitArea => ({ ...one, walking: hasRates && one.residents.value !== null ? tidyNumber(sumOf(some, walking)) : null })
  const servedBlocks = keepsRiders ? inside : [...inScenario]
  // Around what is served today, so that every scenario has the same hexagons.
  const map = await hexagonsFor(served, living.blocks, servedBlocks, gridOf(inBase.size ? [...inBase] : inside.length ? inside : living.blocks), inBase, walking, pause)
  return {
    ...answer, ...(keepsRiders && { keepsRiders: true as const }), base: areaOf(answer.base, inBase), scenario: areaOf(answer.scenario, inScenario), ...(!hasRates && { byResidents: true as const }),
    homes: tidyNumber(homes), gained: homes > 0 ? tidyNumber(sumOf(gained, walking) / homes) : 0, lostHomes: shareOf(sumOf(lost, walking), homes), lostJobs: shareOf(sumOf(lost, (block) => block.jobs), jobs), ...map,
  }
})

/** Those with any who have difficulty walking in what is served. */
async function hexagonsFor(served: Parts, all: readonly LivingBlock[], inside: readonly LivingBlock[], grid: LngLat, inBase: ReadonlySet<LivingBlock>, walking: (block: LivingBlock) => number, pause: Tools['pause']): Promise<Pick<Paratransit, 'grid' | 'hexagons' | 'cuts'>> {
  const some = inside.filter((block) => walking(block) > 0)
  if (!some.length) return { grid: [0, 0], hexagons: [] }
  const isInside = new Set(some)
  const { blocksIn } = hexagonsOf(all, some, grid)
  const cuts = await cutHexagons(served, grid, blocksIn.keys(), undefined, pause)
  const short = (value: number) => Number(value.toPrecision(5))
  const hexagons = [...blocksIn].map(([id, blocks]) => {
    const own = blocks.filter((block) => isInside.has(block))
    return { id, kept: short(sumOf(own.filter((block) => inBase.has(block)), walking)), gained: short(sumOf(own.filter((block) => !inBase.has(block)), walking)), perSqMi: short(sumOf(blocks, walking) / (HEXAGON_ACRES / 640)) }
  })
  return { grid, hexagons: hexagons.sort((a, b) => b.kept + b.gained - a.kept - a.gained || a.id - b.id), ...(Object.keys(cuts).length > 0 && { cuts }) }
}
