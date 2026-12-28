// Microtransit zones: polygons with a service of their own, or that of a result about them. And what the map of a result shows.
import { ringOf, HEXAGON_ACRES } from '../engines/hexagons.ts'
import { USUAL_ZONE } from '../engines/microtransit.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import { blocksInside } from '../engines/people.ts'
import type { ComminglingResult, Id, LngLat, Microtransit, MicrotransitResult, Parts, PolygonFeature, Project, ZoneService } from './types.ts'

export const zonesOf = ({ features }: Pick<Project, 'features'>, ids: readonly Id[]): PolygonFeature[] => ids.flatMap((id) => { const feature = features[id]; return feature?.type === 'polygon' ? [feature] : [] })
export const isInside = (parts: Parts, at: LngLat): boolean => blocksInside(parts, [{ geoid: '', at, pop: 0, homes: 0 }]).length > 0
/** What was chosen, or else what is usual. */
export const designOf = ({ waitMin = USUAL_ZONE.waitMin, perHour = USUAL_ZONE.perHour, leastVehicles = USUAL_ZONE.leastVehicles }: Omit<ZoneService, 'hours'>) => ({ waitMin, perHour, leastVehicles })
export const runs = ({ hours }: ZoneService): boolean => DAY_TYPES.some((day) => hours[day])

export const hasService = (feature: PolygonFeature): feature is PolygonFeature & { zone: ZoneService } => !!feature.zone
export const isZone = ({ features }: Pick<Project, 'features'>, id: Id): boolean => { const feature = features[id]; return feature?.type === 'polygon' && !!feature.zone }
export const microtransitZones = (project: Project): Id[] => project.order.filter((id) => isZone(project, id))
/** That of the zone itself, or else that of the result. */
export const serviceFor = ({ features }: Pick<Project, 'features'>, id: Id, shared: ZoneService): ZoneService => { const feature = features[id]; return (feature?.type === 'polygon' && feature.zone) || shared }

type ZoneResult = MicrotransitResult | ComminglingResult
const resultsOn = ({ order, results }: Project, id: Id): ZoneResult[] => order.flatMap((one) => { const result = results[one]; return (result?.kind === 'microtransit' || result?.kind === 'commingling') && result.inputs.zones.includes(id) ? [result] : [] })
// A JSON round trip copies a draft as well as a plain object, and leaves out what is not there.
const copyOf = ({ hours, waitMin, hub, perHour, leastVehicles }: ZoneService): ZoneService => JSON.parse(JSON.stringify({ hours, waitMin, hub, perHour, leastVehicles })) as ZoneService
/** Makes a polygon a microtransit zone, or takes that away. What a result about it says goes with it both ways, so that its figures stay. */
export function setZoned(draft: Project, id: Id, value: boolean): void {
  const feature = draft.features[id]
  if (feature?.type !== 'polygon' || feature.locked || !!feature.zone === value) return
  const about = resultsOn(draft, id)
  if (value) feature.zone = copyOf(about[0]?.inputs ?? { hours: USUAL_ZONE.hours })
  else {
    const own = feature.zone!
    delete feature.zone
    for (const { inputs, locked } of about) {
      if (locked || inputs.zones.length > 1) continue
      for (const name of ['waitMin', 'hub', 'perHour', 'leastVehicles'] as const) delete inputs[name]
      Object.assign(inputs, copyOf(own))
    }
  }
}
/** The type of day that the waits and the map are for. */
export const dayShown = ({ zones }: Pick<Microtransit, 'zones'>): DayType => DAY_TYPES.find((day) => zones.some(({ cases }) => cases[1]?.[day])) ?? 'weekday'

export interface MappedZoneTrips { id: number; parts: Parts; acres: number; trips: number; perSqMi: number }
export function mappedMicrotransit({ output }: Pick<MicrotransitResult, 'output'>): MappedZoneTrips[] {
  return output?.hexagons.map((one) => { const cut = output.cuts?.[one.id]; return { ...one, parts: cut?.parts ?? [[ringOf(output.grid, one.id)]], acres: cut?.acres ?? HEXAGON_ACRES } }) ?? []
}
