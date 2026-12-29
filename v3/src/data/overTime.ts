// An area profile at several times: the surveys five years apart, and the jobs of every year, for the whole area and for each hexagon of its map.
import { gridAround, HEXAGON_SQ_MI, hexagonAt } from '../engines/hexagons.ts'
import { cellFor, censusesOf, dollarsTo, periodsTo } from '../engines/overTime.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside, homesInside, sharesInside, type Block, type CensusArea } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { CELLS, comparable, FIGURES, isAsked, profileOf, TRACT_CELLS, type Inside, type Profile, type Surveys } from '../engines/profile.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { OverTime, Parts } from '../project/types.ts'
import { CannotAnswer, tidyNumber } from './answering.ts'
import { areasNear, areasOf2010, blocksNear, blocksOf2010, surveyOf } from './census.ts'
import { cutHexagons } from './geography.ts'
import { FetchError } from './fetchJson.ts'
import { jobsByYear } from './jobsHistory.ts'
import { MOST_SQUARES } from './living.ts'
import type { Tools } from './near.ts'
import { boxOf } from './squares.ts'

/** Boxes that hold every block of the hexagons at the edge of some pieces, however large those are: they reach a mile and a quarter out. */
const REACH_MI = 1.25
export const boxesOver = (pieces: Parts): Box[] => pieces.map(([outer]) => {
  const [west, south, east, north] = boxOf(outer!)
  const [lat, lng] = [REACH_MI / 69, REACH_MI / (69 * Math.cos((((south + north) / 2) * Math.PI) / 180))]
  return [west - lng, south - lat, east + lng, north + lat]
})

/** What the map can be colored by, in the order that a hexagon has them. */
const SURVEYED = ['residentDensity', 'householdDensity', 'income', ...FIGURES.filter(({ id, unit }) => unit === 'percent' && id !== 'lowWage' && id !== 'daily').map(({ id }) => id)]
const WORKED = ['jobDensity', 'daily']

/** The census areas that a survey goes by, with the blocks that say where in them people live. `nameOf` is the area of a block. */
export interface SurveyAreas { areas: readonly CensusArea[]; blocks: readonly Block[]; nameOf: (block: Block) => string | undefined }
const lengthOf = (level: CensusAsked['level']) => (level === 'tract' ? 11 : 12)
export const byName = (level: CensusAsked['level']): SurveyAreas['nameOf'] => ({ geoid }) => geoid.slice(0, lengthOf(level))

/** The areas of 2010 with the blocks of 2020, each in the area that holds it. The areas get what those blocks count, and each block a name that begins with that of its area. */
async function acrossCensuses(level: CensusAsked['level'], boxes: readonly Box[], used: readonly Block[], pause: Tools['pause']): Promise<SurveyAreas> {
  const near = await areasOf2010[level](boxes, pause)
  const placed = async (blocks: readonly Block[], some: readonly CensusArea[]) => {
    const names = new Map<string, string>()
    for (const [i, { geoid, parts }] of some.entries()) {
      if (i % 50 === 0) await pause()
      for (const block of blocksInside(parts, blocks)) if (!names.has(block.geoid)) names.set(block.geoid, geoid)
    }
    return names
  }
  const wanted = new Set((await placed(used, near)).values())
  const some = near.filter(({ geoid }) => wanted.has(geoid))
  // All blocks of these areas count, also those far from the boundary.
  const wide = [...boxes, ...some.map(({ parts }) => boxOf(parts.flatMap(([outer]) => outer!)))]
  if (squaresForBoxes(wide, 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  const blocks = await blocksNear(wide, pause)
  const names = await placed(blocks, some)
  const counted = new Map(some.map(({ geoid }) => [geoid, { pop: 0, homes: 0 }]))
  for (const { geoid, pop, homes } of blocks) {
    const sums = counted.get(names.get(geoid) ?? '')
    if (!sums) continue
    sums.pop += pop
    sums.homes += homes
  }
  return { areas: some.map((area) => ({ ...area, ...counted.get(area.geoid)! })), blocks, nameOf: ({ geoid }) => names.get(geoid) }
}

/** The share of each census area that some blocks have, of its residents and of its homes. Where nobody lived in 2020, each block has as much. */
export function sharesOf(some: readonly Block[], { nameOf }: SurveyAreas, known: ReadonlyMap<string, CensusArea>, sizes: ReadonlyMap<string, number>): Inside {
  const [residents, homes] = [new Map<string, number>(), new Map<string, number>()]
  const add = (to: Map<string, number>, name: string, share: number) => { if (share > 0) to.set(name, Math.min(1, (to.get(name) ?? 0) + share)) }
  for (const block of some) {
    const name = nameOf(block)
    const area = name && known.get(name)
    if (!area) continue
    const even = 1 / (sizes.get(name) ?? 1)
    const [ofResidents, ofHomes] = [area.pop ? block.pop / area.pop : area.homes ? block.homes / area.homes : even, area.homes ? block.homes / area.homes : area.pop ? block.pop / area.pop : even]
    add(residents, name, ofResidents)
    add(homes, name, ofHomes)
  }
  return { residents, homes }
}

/** Income in the dollars of the last survey. */
function inDollarsOf(profile: Profile, from: number, to: number): Profile {
  const factor = dollarsTo(from, to)
  const { value, margin } = profile.income!
  return { ...profile, income: value === null || factor === undefined ? { value: null } : { value: value * factor, ...(margin !== undefined && { margin: margin * factor }) } }
}
const digits = (value: number, count: number) => Number(value.toPrecision(count))
const tidy = (profile: Profile): Profile => Object.fromEntries(Object.entries(profile).map(([id, { value, margin }]) => [id, { value: value === null ? null : tidyNumber(value), ...(margin !== undefined && { margin: tidyNumber(margin) }) }]))

/** `blocks` are all those of 2020 near the area, and `inside` those in it. */
export async function overTimeOf(pieces: Parts, blocks: readonly Block[], inside: readonly Block[], sqMi: number, { level, year, partial }: CensusAsked, pause: Tools['pause']): Promise<OverTime> {
  const boxes = boxesOver(pieces)
  const cellAcres = cellFor(sqMi)
  const cellSqMi = cellAcres ? cellAcres / 640 : HEXAGON_SQ_MI
  const [[west, south], [east, north]] = boundsOf(pieces.flatMap(([outer]) => outer!))!
  const grid = gridAround([(west + east) / 2, (south + north) / 2])
  const hexagonOf = ({ at }: Block) => hexagonAt(grid, at, cellAcres)
  const periods = periodsTo(year)

  const old = periods.some((period) => censusesOf(period).blocks === 2010) ? await blocksOf2010(boxes, pause) : []
  const insideOld = blocksInside(pieces, old)
  const wanted = new Set([...inside, ...insideOld].map(hexagonOf))
  const used = blocks.filter((block) => wanted.has(hexagonOf(block)))
  await pause()
  const work = await jobsByYear(used.map(({ geoid }) => geoid)).catch((error: unknown) => {
    if (error instanceof FetchError) return 'failed' as const
    throw error
  })
  const history = work === 'failed' ? null : work

  /** The blocks of each hexagon, by the census that counted them. */
  const grouped = (some: readonly Block[]) => {
    const found = new Map<number, Block[]>([...wanted].map((id) => [id, []]))
    for (const block of some) found.get(hexagonOf(block))?.push(block)
    return found
  }
  const [then, now] = [grouped(old), grouped(used)]
  const isLived = (some: readonly Block[]) => some.some(({ pop, homes }) => pop || homes)
  const hexagons = [...wanted].filter((id) => isLived(now.get(id)!) || isLived(then.get(id)!) || history?.sum(now.get(id)!.map(({ geoid }) => geoid)).jobs.some(Boolean))
    .sort((a, b) => a - b).map((id) => ({ id, survey: [] as (number | null)[][], jobs: [] as (number | null)[][] }))

  const geographies = new Map<string, Promise<SurveyAreas>>()
  const geographyOf = (period: number) => {
    const by = censusesOf(period)
    const key = `${by.areas} ${by.blocks}`
    const known = geographies.get(key) ?? (by.areas !== by.blocks ? acrossCensuses(level, boxes, used, pause) : by.areas === 2010
      ? areasOf2010[level](boxes, pause).then((areas): SurveyAreas => ({ areas, blocks: old, nameOf: byName(level) }))
      : areasNear[level](boxes, pause).then((areas): SurveyAreas => ({ areas, blocks, nameOf: byName(level) })))
    geographies.set(key, known)
    return known
  }
  const totals: Profile[] = []
  for (const period of periods) {
    const geography = await geographyOf(period)
    const { areas, nameOf } = geography
    const [own, ownInside] = censusesOf(period).blocks === 2010 ? [then, insideOld] : [now, inside]
    await pause()
    // The engine tells a block's area by how its name begins.
    const named = ownInside.flatMap((block) => { const name = nameOf(block); return name ? [{ ...block, geoid: `${name} ${block.geoid}` }] : [] })
    const shares = sharesInside(pieces, areas, named, partial)
    const whole: Inside = { residents: shares, homes: partial === 'residents' ? homesInside(areas, named, shares) : shares }
    await pause()
    const known = new Map(areas.map((area) => [area.geoid, area]))
    const sizes = new Map<string, number>()
    for (const block of geography.blocks) { const name = nameOf(block); if (name) sizes.set(name, (sizes.get(name) ?? 0) + 1) }
    const near = [...new Set([...whole.residents.keys(), ...whole.homes.keys(), ...[...own.values()].flat().flatMap((block) => nameOf(block) ?? [])])]
    const asked = (cells: readonly string[]) => cells.filter((cell) => isAsked(cell, period))
    const [byArea, byTract] = await Promise.all([surveyOf(near, level, period, asked(CELLS)), surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', period, asked(TRACT_CELLS))])
    const surveys: Surveys = { areas: byArea, tracts: byTract }
    const look = (some: Inside, land: number) => inDollarsOf(comparable(profileOf(some, surveys, { jobs: null }, land), some, surveys), period, periods.at(-1)!)
    totals.push(tidy(Object.fromEntries(Object.entries(look(whole, sqMi)).filter(([id, { value }]) => value !== null && id !== 'sqMi'))))
    for (const [i, hexagon] of hexagons.entries()) {
      if (i % 20 === 0) await pause()
      const found = look(sharesOf(own.get(hexagon.id)!, geography, known, sizes), cellSqMi)
      const { value, margin } = found.households!
      found.householdDensity = value === null ? { value } : { value: value / cellSqMi, ...(margin !== undefined && { margin: margin / cellSqMi }) }
      hexagon.survey.push(SURVEYED.flatMap((figure) => { const one = found[figure]; return one?.value == null ? [null, null] : [digits(one.value, 4), one.margin === undefined ? null : digits(one.margin, 2)] }))
    }
  }
  if (history) {
    for (const hexagon of hexagons) {
      const { jobs, daily } = history.sum(now.get(hexagon.id)!.map(({ geoid }) => geoid))
      hexagon.jobs = [jobs.map((some) => digits(some / cellSqMi, 4)), jobs.map((some, i) => (some ? digits((daily[i]! / some) * 100, 3) : null))]
    }
  }
  const cuts = await cutHexagons(pieces, grid, hexagons.map(({ id }) => id), cellAcres, pause)
  const sums = history?.sum(inside.map(({ geoid }) => geoid))
  return {
    periods, totals, grid, ...(cellAcres && { cellAcres }), surveyed: SURVEYED, worked: WORKED,
    jobs: history && sums
      ? { years: history.years, totals: sums.jobs.map((jobs, i) => tidy({ jobs: { value: jobs }, jobDensity: { value: sqMi > 0 ? jobs / sqMi : null }, dailyCount: { value: sums.daily[i]! }, daily: { value: jobs ? (sums.daily[i]! / jobs) * 100 : null } })) }
      : { value: null, problem: work === 'failed' ? 'failed' : 'none' },
    hexagons: hexagons.map(({ id, ...own }) => ({ id, ...(cuts[id] && { cut: cuts[id].parts }), ...own })),
  }
}
