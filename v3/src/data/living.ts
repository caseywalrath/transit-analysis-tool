// Who lives and works in each census block, for analyses that are finer than census areas. A block's share of the people the
// survey counts in its census area is its share of them in 2020. Runs in the worker.
import { adjustment, EVEN, RIDE_CELLS, rideRatios, VEHICLE_CELLS, type RideRatios } from '../engines/demand.ts'
import { marginOf, sharesInside, sumOf, type Block, type Estimate, type Figure } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { shareCells, shareParts, shareReader } from '../engines/profile.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { LngLat, Parts } from '../project/types.ts'
import { CannotAnswer, tidyNumber } from './answering.ts'
import { areasNear, blocksNear, countiesOf, regionAround, residentsOf, surveyOf } from './census.ts'
import { grown, growthNear } from './forecast.ts'
import { jobsByBlock } from './jobs.ts'
import { FAILED, jobsInside, nullWhenRefused, type Tools } from './near.ts'

/** Groups of residents, or for `homes` of households, by their names in an area profile. */
const GROUPS = [{ id: 'noVehicle', of: 'homes' }, { id: 'poverty', of: 'residents' }, { id: 'twicePoverty', of: 'residents' }, { id: 'over64', of: 'residents' }, { id: 'young', of: 'residents' }, { id: 'minority', of: 'residents' }] as const
const HOMES = 'B25044_001'
const CELLS = [...new Set([HOMES, ...VEHICLE_CELLS.flat(), ...shareCells(GROUPS.map(({ id }) => id))])]

export interface LivingBlock extends Block { landShare?: number; residents: number; riders: number; households: number; jobs: number; area: string }
export interface Living {
  blocks: LivingBlock[]
  /** Area-weighted survey counts, with workplace counts still located at their blocks. */
  byLand: (parts: Parts, inside: readonly LivingBlock[]) => LivingBlock[]
  /** One for each region. */
  ratios: RideRatios[]
  /** Shares of the people in a census area, from 0 to 1. */
  groups: (area: string) => Record<(typeof GROUPS)[number]['id'], number>
  /** What these come to, with where the figures are from. */
  residentsOf: (some: readonly LivingBlock[]) => Figure
  jobsOf: (some: readonly LivingBlock[]) => Promise<Figure>
}
/** People in a household where nobody lives yet. */
const USUAL_HOME = 2.5
/** Map squares of 0.05 degrees. A few hundred hold a large city and its suburbs. */
export const MOST_SQUARES = 500

export async function livingNear(boxes: readonly Box[], census: CensusAsked, pause: Tools['pause']): Promise<Living> {
  const { level, year } = census
  if (squaresForBoxes([...boxes], 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  const [areas, blocks] = await Promise.all([areasNear[level](boxes, pause), blocksNear(boxes, pause)])
  await pause()
  const ids = areas.map(({ geoid }) => geoid)
  const [counted, survey, ratios, worked, growth] = await Promise.all([
    residentsOf(ids, level, year), surveyOf(ids, level, year, CELLS), ratiosAround(ids, year),
    jobsByBlock(blocks.map(({ geoid }) => geoid)), growthNear(boxes, census, pause),
  ])
  await pause()
  const read = shareReader(survey)
  const cellOf = new Map(CELLS.map((cell, i) => [cell, i * 2]))
  const sum = (geoid: string, cells: readonly string[]) => cells.reduce((all, cell) => all + (survey.rows.get(geoid)?.[cellOf.get(cell)!] ?? 0), 0)
  /** Poverty as a part of all residents, as an area profile counts it. The survey rates it for fewer: not for those in dormitories, for instance. */
  const ofEveryone = (geoid: string, id: 'poverty' | 'twicePoverty') => {
    const everyone = counted.get(geoid)?.value ?? 0
    return everyone > 0 ? Math.min(1, sum(geoid, shareParts(id)) / everyone) : 0
  }
  const known = new Map(areas.map(({ geoid, pop, homes }) => [geoid, {
    pop, homes, residents: counted.get(geoid)?.value ?? 0, households: sum(geoid, [HOMES]), rides: adjustment(VEHICLE_CELLS.map((cells) => sum(geoid, cells)), ratios.get(regionAround(geoid).join())!),
  }]))
  const length = ids[0]?.length ?? 0
  const living = blocks.flatMap((block): LivingBlock[] => {
    const geoid = block.geoid.slice(0, length)
    const area = known.get(geoid)
    if (!area) return []
    const added = growth?.get(block.geoid)
    const residents = Math.max(0, (area.pop ? area.residents * (block.pop / area.pop) : 0) + (added?.residents ?? 0))
    // Those who come live in households as large as those of today.
    const homes = area.households > 0 && area.residents > 0 ? (added?.residents ?? 0) * (area.households / area.residents) : (added?.residents ?? 0) / USUAL_HOME
    return [{
      ...block, area: geoid, residents, riders: residents * area.rides,
      households: Math.max(0, (area.homes ? area.households * (block.homes / area.homes) : 0) + homes), jobs: Math.max(0, (worked?.get(block.geoid) ?? 0) + (added?.jobs ?? 0)),
    }]
  })
  return {
    byLand: (parts, inside) => {
      const shares = sharesInside(parts, areas, [], 'land')
      const residents = [...shares].map(([area, share]): LivingBlock => {
        const one = known.get(area)!
        return {
          geoid: area, area, landShare: share, at: parts[0]![0]![0]!, pop: share * one.pop, homes: share * one.homes,
          residents: share * one.residents, households: share * one.households, riders: share * one.residents * one.rides, jobs: 0,
        }
      })
      return [...residents, ...inside.filter(({ jobs }) => jobs > 0).map((one) => ({ ...one, pop: 0, homes: 0, residents: 0, riders: 0, households: 0 }))]
    },
    blocks: living, ratios: [...ratios.values()],
    groups: (area) => Object.fromEntries(GROUPS.map(({ id }) => [id, id === 'poverty' || id === 'twicePoverty' ? ofEveryone(area, id) : read(area, id) ?? 0])) as ReturnType<Living['groups']>,
    residentsOf: (some) => {
      const shares = new Map<string, number>()
      for (const { area, pop, landShare } of some) if (landShare || known.get(area)!.pop) shares.set(area, (shares.get(area) ?? 0) + (landShare ?? pop / known.get(area)!.pop))
      const missing = [...shares.keys()].filter((geoid) => !counted.has(geoid)).length
      if (!areas.length || (missing && missing === shares.size)) return { value: null, problem: 'none' }
      const margin = marginOf(shares, (geoid) => counted.get(geoid))
      return grown({ value: tidyNumber(sumOf(shares, (geoid) => counted.get(geoid)?.value)), ...(margin !== null && { margin: tidyNumber(margin) }), years: [year], areas: shares.size, ...(missing > 0 && { problem: 'partial' as const }) }, 'residents', some, growth)
    },
    jobsOf: async (some) => grown(await jobsInside(some, blocks.length > 0).catch((error: unknown) => nullWhenRefused(error) ?? FAILED), 'jobs', some, growth),
  }
}

/** How much people with fewer vehicles ride, in each region that some census areas are in, whichever those are. By the counties of the region. */
async function ratiosAround(geoids: readonly string[], year: number): Promise<Map<string, RideRatios>> {
  const regions = new Map(geoids.map((geoid) => { const counties = regionAround(geoid); return [counties.join(), counties] }))
  return new Map(await Promise.all([...regions].map(async ([key, counties]) => [key, await ratiosIn(counties, year)] as const)))
}
/** Even when it is not known. */
async function ratiosIn(counties: readonly string[], year: number): Promise<RideRatios> {
  const cells = [...RIDE_CELLS.workers.flat(), ...RIDE_CELLS.riders.flat(), ...VEHICLE_CELLS.flat()]
  const rows = await countiesOf(counties, year, cells)
  if (!rows.length) return EVEN
  const sum = (some: readonly string[]): Estimate => {
    const at = some.map((cell) => (cells as string[]).indexOf(cell) * 2)
    const margins = rows.flatMap((row) => at.map((i) => row[i + 1] ?? null))
    return { value: rows.reduce((all, row) => all + at.reduce((one, i) => one + (row[i] ?? 0), 0), 0), margin: margins.includes(null) ? null : Math.sqrt(margins.reduce((all: number, one) => all + one! ** 2, 0)) }
  }
  return rideRatios(RIDE_CELLS.riders.map(sum), RIDE_CELLS.workers.map(sum), VEHICLE_CELLS.map((some) => sum(some).value))
}
