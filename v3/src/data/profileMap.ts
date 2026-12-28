// The map of an area profile by hexagons or polygons. Surveys count census areas, so each has the share of them that its census blocks have.
import { areaSqMi } from '../engines/areas.ts'
import { gridAround, HEXAGON_ACRES, hexagonAt, ringOf } from '../engines/hexagons.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside, type Block, type CensusArea } from '../engines/people.ts'
import { CELLS, PROFILE_COUNTS, FIGURES, profileOf, TRACT_CELLS } from '../engines/profile.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { GeographyAsked } from '../project/geography.ts'
import type { AreaProfile, Parts } from '../project/types.ts'
import { surveyOf } from './census.ts'
import { growthOf, type GrowthIn } from './forecast.ts'
import { areasInside, cutHexagons } from './geography.ts'
import { jobsIn } from './jobs.ts'
import { nullWhenRefused, type Tools } from './near.ts'
import { byName, sharesOf, type SurveyAreas } from './overTime.ts'

export type ProfileGeography = Extract<GeographyAsked, { kind: 'hex' | 'custom' }>
interface Unit { geoid: string; name?: string; parts: Parts; some: readonly Block[]; sqMi: number }
/** Hexagons have all of their blocks, those outside the area as well, so that the edge of the area does not change what a hexagon says. */
async function unitsOf(pieces: Parts, blocks: readonly Block[], geography: ProfileGeography, pause: Tools['pause']): Promise<Unit[]> {
  if (geography.kind === 'custom') return Object.entries(areasInside(pieces, geography.polygons)).map(([id, { name, parts }]) => ({ geoid: id, name, parts, some: blocksInside(parts, blocks), sqMi: areaSqMi(parts) }))
  const cellAcres = geography.acres === HEXAGON_ACRES ? undefined : geography.acres
  const [[west, south], [east, north]] = boundsOf(pieces.flatMap(([outer]) => outer!))!
  const grid = gridAround([(west + east) / 2, (south + north) / 2])
  const blocksIn = new Map<number, Block[]>(blocksInside(pieces, blocks).map(({ at }) => [hexagonAt(grid, at, cellAcres), []]))
  for (const block of blocks) blocksIn.get(hexagonAt(grid, block.at, cellAcres))?.push(block)
  const cuts = await cutHexagons(pieces, grid, blocksIn.keys(), cellAcres, pause)
  return [...blocksIn].sort(([a], [b]) => a - b).map(([id, some]) => ({ geoid: String(id), parts: cuts[id]?.parts ?? [[ringOf(grid, id, cellAcres)]], some, sqMi: geography.acres / 640 }))
}

const MAPPED = [...FIGURES, ...PROFILE_COUNTS].map(({ id }) => id).filter((id) => !['residents', 'jobs', 'households', 'sqMi'].includes(id))
export async function mappedBy(pieces: Parts, geography: ProfileGeography, { areas, blocks, growth }: { areas: readonly CensusArea[]; blocks: readonly Block[]; growth: GrowthIn | null }, { level, year }: CensusAsked, pause: Tools['pause']): Promise<AreaProfile['areas']> {
  const units = await unitsOf(pieces, blocks, geography, pause)
  const geographyOfSurvey: SurveyAreas = { areas, blocks, nameOf: byName(level) }
  const known = new Map(areas.map((area) => [area.geoid, area]))
  const sizes = new Map<string, number>()
  for (const block of blocks) { const name = geographyOfSurvey.nameOf(block)!; sizes.set(name, (sizes.get(name) ?? 0) + 1) }
  const near = [...new Set(units.flatMap(({ some }) => some.map((block) => geographyOfSurvey.nameOf(block)!)))]
  const surveys = { areas: await surveyOf(near, level, year, CELLS), tracts: await surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', year, TRACT_CELLS) }
  const found: AreaProfile['areas'] = []
  for (const [i, { geoid, name, parts, some, sqMi }] of units.entries()) {
    if (i % 20 === 0) await pause()
    const work = await jobsIn(some.map((block) => block.geoid)).catch(nullWhenRefused)
    const profile = profileOf(sharesOf(some, geographyOfSurvey, known, sizes), surveys, work ?? { jobs: null }, sqMi)
    const per = (value: number | null, more = 0) => (value === null || !(sqMi > 0) ? null : Math.max(0, value + more) / sqMi)
    const [residents, homes] = [profile.residents!.value, profile.households!.value]
    const more = growthOf(some, growth, 'residents')
    const values: Record<string, number | null> = {
      ...Object.fromEntries(MAPPED.map((id) => [id, profile[id]?.value ?? null])),
      residentDensity: per(residents, more), jobDensity: per(profile.jobs!.value, growthOf(some, growth, 'jobs')),
      // In households as large as those of today.
      householdDensity: per(homes === null || !residents ? homes : homes * Math.max(0, (residents + more) / residents)),
    }
    found.push({ geoid, ...(name !== undefined && { name }), parts, values })
  }
  return found
}
