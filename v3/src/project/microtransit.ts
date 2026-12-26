// The zones of a microtransit result, its design where it says nothing, and what its map shows.
import { ringOf, HEXAGON_ACRES } from '../engines/hexagons.ts'
import { USUAL_ZONE } from '../engines/microtransit.ts'
import { blocksInside } from '../engines/people.ts'
import type { Id, LngLat, MicrotransitResult, Parts, PolygonFeature, Project, ZoneDesign } from './types.ts'

export const zonesOf = ({ features }: Pick<Project, 'features'>, ids: readonly Id[]): PolygonFeature[] => ids.flatMap((id) => { const feature = features[id]; return feature?.type === 'polygon' ? [feature] : [] })
export const isInside = (parts: Parts, at: LngLat): boolean => blocksInside(parts, [{ geoid: '', at, pop: 0, homes: 0 }]).length > 0
/** What was chosen, or else what is usual. */
export const designOf = ({ waitMin = USUAL_ZONE.waitMin, perHour = USUAL_ZONE.perHour, leastVehicles = USUAL_ZONE.leastVehicles }: Omit<ZoneDesign, 'future'>) => ({ waitMin, perHour, leastVehicles })

export interface MappedZoneTrips { id: number; parts: Parts; acres: number; trips: number; perSqMi: number }
export function mappedMicrotransit({ output }: Pick<MicrotransitResult, 'output'>): MappedZoneTrips[] {
  return output?.hexagons.map((one) => { const cut = output.cuts?.[one.id]; return { ...one, parts: cut?.parts ?? [[ringOf(output.grid, one.id)]], acres: cut?.acres ?? HEXAGON_ACRES } }) ?? []
}
