// Build reporting polygons before filtering by service so that both networks have exactly the same boundaries.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas, sharedBy, without } from '../engines/clip.ts'
import { blocksInside } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import type { GeographyAsked, Zone } from '../project/geography.ts'
import type { Demand, Parts } from '../project/types.ts'
import { CannotAnswer } from './answering.ts'
import { areasNear } from './census.ts'
import { MOST_SQUARES, type LivingBlock } from './living.ts'
import { areasAround, joinedOf, type Tools } from './near.ts'

export interface Reporting {
  geography?: GeographyAsked
  allocation?: 'land' | 'whole'
}
interface Measured {
  areas?: Record<number, Zone>
  cellAcres?: number
  streetsFrom?: Demand['streetsFrom']
  far?: string[]
}

/** A place belongs to the first chosen polygon. Remove overlap from its acreage too. */
export function partition(pieces: Parts, polygons: { name: string; parts: Parts }[], census = false, whole = false): Record<number, Zone> {
  const boundary = joinAreas(pieces)
  let taken: Parts = []
  const areas: Record<number, Zone> = {}
  for (const [id, one] of polygons.entries()) {
    const cut = sharedBy(boundary, one.parts)
    if (!cut.length) continue
    const parts = census ? whole ? one.parts : cut : without(cut, taken)
    const acres = areaSqMi(parts) * 640
    if (!(acres > 0)) continue
    areas[census ? Number(one.name) : id] = { name: one.name, parts, acres }
    if (!census) taken = joinAreas([...taken, ...parts])
  }
  return areas
}

/** Returning the grid size alone keeps old projects and the default answer small. */
export async function reporting({ geography, allocation }: Reporting, pieces: Parts, boxes: Box[], pause: Tools['pause']): Promise<Measured> {
  if (!geography) return {}
  if (geography.kind === 'hex') return { cellAcres: geography.acres }
  if (squaresForBoxes(boxes, 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  if (geography.kind === 'census') {
    const polygons = (await areasNear[geography.level](boxes, pause)).map(({ geoid, parts }) => ({ name: geoid, parts }))
    return { areas: partition(pieces, polygons, true, allocation === 'whole') }
  }
  if (geography.kind === 'custom') return { areas: partition(pieces, geography.polygons) }
  const { origins, ways } = geography
  const found = await areasAround(origins.map(({ around }) => around), ways, pause)
  if (!found) throw new CannotAnswer('streets')
  const polygons = origins.map(({ name }, i) => ({ name, parts: joinedOf([found.areas[i]!]) }))
  return { areas: partition(pieces, polygons), streetsFrom: found.streetsFrom, far: found.far }
}

/** Clipped areas are disjoint. Assign any point exactly on a shared edge only once. */
export function groupedByArea(areas: Record<number, Zone>, blocks: LivingBlock[]): Map<number, LivingBlock[]> {
  const seen = new Set<LivingBlock>()
  const grouped = new Map<number, LivingBlock[]>()
  for (const [key, { parts }] of Object.entries(areas)) {
    const some = blocksInside(parts, blocks).filter((block) => !seen.has(block))
    for (const block of some) seen.add(block)
    grouped.set(Number(key), some)
  }
  return grouped
}
