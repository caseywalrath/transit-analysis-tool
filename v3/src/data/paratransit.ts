// Where an agency's ADA paratransit goes today and where it would go: how large both are, who is inside, and what is gained and
// lost between them. The page works out trips and money from that. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { HEXAGON_ACRES } from '../engines/hexagons.ts'
import { blocksInside, type Counts } from '../engines/people.ts'
import type { LngLat, Paratransit, ParatransitArea, ParatransitCount, Parts, RouteKey } from '../project/types.ts'
import { GROUPS, groupsAmong, piecesOf, requiredArea, type AdaQuestion } from './adaArea.ts'
import { answering, tidyNumber } from './answering.ts'
import { fieldOf, nobody } from './answers.ts'
import { gridOf, hexagonsOf } from './demand.ts'
import { cutHexagons } from './geography.ts'
import type { LivingBlock } from './living.ts'
import type { Tools } from './near.ts'
import { sumBlocks, tripEnds, type Weight } from './tripEnds.ts'

export interface ParatransitQuestion { base: AdaQuestion; /** Null when it is the same as the base. */ scenario: AdaQuestion | null; keepsRiders: boolean }

type Required = Awaited<ReturnType<typeof requiredArea>>
async function countsOf({ total, required, all, boxes }: Required, { census, area }: AdaQuestion, pause: Tools['pause']): Promise<Counts & { groups: (number | null)[] }> {
  if (!total.length) return { residents: nobody(), jobs: nobody(), groups: GROUPS.map(() => 0) }
  const field = await fieldOf(total, census, pause, boxes)
  const inside = blocksInside(total, field.blocks)
  await pause()
  const within = area ?? undefined
  const shares = field.share(piecesOf(required, all.gaps), inside, within)
  const residents = field.residents(total, inside, within, shares)
  return { residents, jobs: await field.jobs(inside), groups: await groupsAmong(field, census, shares, residents.value) }
}

/** Transit routes that some areas go without, or count at all times. */
export function leftOutOf(areas: readonly Required[]): Pick<Paratransit, 'outside' | 'bare' | 'untimed'> {
  const each = (of: (one: Required) => RouteKey[]) => [...new Set(areas.flatMap(of))]
  return { outside: each(({ outside }) => outside), bare: each(({ bare }) => bare), untimed: each(({ around }) => around.flatMap(({ key, ada, corridors }) => (ada === 'required' && corridors.some(({ runs }) => !runs) ? [key] : []))) }
}
export const paratransit = answering(async ({ base: today, scenario: other, keepsRiders }: ParatransitQuestion, pause): Promise<Paratransit> => {
  const { census } = today
  const was = await requiredArea(today, pause)
  const is = other ? await requiredArea(other, pause) : was
  const served = other && keepsRiders ? joinAreas([...was.total, ...is.total]) : is.total
  const everywhere = [...was.total, ...(other ? is.total : [])]
  const areaOf = async (required: Required, question: AdaQuestion): Promise<ParatransitArea> => ({ sqMi: tidyNumber(areaSqMi(required.total)), ...await countsOf(required, question, pause) })
  const base = await areaOf(was, today)
  const scenario = other ? await areaOf(is, other) : base
  const answer: Paratransit = {
    base, scenario, counts: { residents: scenario.residents, jobs: scenario.jobs }, ...(!other && { isSame: true as const }),
    servedSqMi: tidyNumber(areaSqMi(served)), homes: 0, gained: 0, lostHomes: 0, lostJobs: 0, ...leftOutOf([was, is]),
    grid: [0, 0], hexagons: [],
  }
  const ends = everywhere.length ? await tripEnds(was.total, other ? is.total : null, [...was.boxes, ...(other ? is.boxes : [])], census, pause) : null
  if (!ends) return answer
  const { living, groups, inBase, inNext, inside, hasRates, walking, homes, gained, lostHomes, lostJobs } = ends
  // Around what is served today, so that every scenario has the same hexagons.
  const map = await hexagonsFor(served, living, keepsRiders ? inside : [...inNext], gridOf(inBase.size ? [...inBase] : inside.length ? inside : living), inBase, [walking, ({ area, residents }) => residents * groups(area).over64, ({ residents }) => residents, ({ jobs }) => jobs], pause)
  return { ...answer, ...(keepsRiders && { keepsRiders: true as const }), ...(!hasRates && { byResidents: true as const }), homes, gained, lostHomes, lostJobs, ...map }
})

/** Those with anyone or any job in what is served. The first weight is who trips are for. */
async function hexagonsFor(served: Parts, all: readonly LivingBlock[], inside: readonly LivingBlock[], grid: LngLat, inBase: ReadonlySet<LivingBlock>, weights: readonly [Weight, Weight, Weight, Weight], pause: Tools['pause']): Promise<Pick<Paratransit, 'grid' | 'hexagons' | 'cuts'>> {
  const some = inside.filter(({ residents, jobs }) => residents > 0 || jobs > 0)
  if (!some.length) return { grid: [0, 0], hexagons: [] }
  const isInside = new Set(some)
  const { blocksIn } = hexagonsOf(all, some, grid)
  const cuts = await cutHexagons(served, grid, blocksIn.keys(), undefined, pause)
  const short = (value: number) => Number(value.toPrecision(5))
  const hexagons = [...blocksIn].map(([id, blocks]) => {
    const own = blocks.filter((block) => isInside.has(block))
    const [walking, over64, residents, jobs] = weights.map((weight): ParatransitCount => {
      const is = short(sumBlocks(own.filter((block) => !inBase.has(block)), weight))
      return { kept: short(sumBlocks(own.filter((block) => inBase.has(block)), weight)), ...(is && { gained: is }), perSqMi: short(sumBlocks(blocks, weight) / (HEXAGON_ACRES / 640)) }
    }) as [ParatransitCount, ParatransitCount, ParatransitCount, ParatransitCount]
    return { id, kept: walking.kept, gained: walking.gained ?? 0, perSqMi: walking.perSqMi, over64, residents, jobs }
  })
  return { grid, hexagons: hexagons.sort((a, b) => b.kept + b.gained - a.kept - a.gained || a.id - b.id), ...(Object.keys(cuts).length > 0 && { cuts }) }
}
