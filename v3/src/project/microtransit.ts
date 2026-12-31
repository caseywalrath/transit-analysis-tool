// Microtransit zones: polygons with a service of their own, or that of a result about them. And what the map of a result shows.
import { ringOf, HEXAGON_ACRES } from '../engines/hexagons.ts'
import { PLACE_MI, USUAL_ZONE, type TripPattern } from '../engines/microtransit.ts'
import { FT_PER_MI, nearestOnSegment } from '../engines/paths.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import { blocksInside } from '../engines/people.ts'
import type { ComminglingResult, Id, LngLat, Microtransit, MicrotransitResult, Parts, PointFeature, PolygonFeature, Project, ZoneService } from './types.ts'

export const zonesOf = ({ features }: Pick<Project, 'features'>, ids: readonly Id[]): PolygonFeature[] => ids.flatMap((id) => { const feature = features[id]; return feature?.type === 'polygon' ? [feature] : [] })
export const isInside = (parts: Parts, at: LngLat): boolean => blocksInside(parts, [{ geoid: '', at, pop: 0, homes: 0 }]).length > 0
/** What was chosen, or else what is usual. */
export const designOf = ({ waitMin = USUAL_ZONE.waitMin, perHour = USUAL_ZONE.perHour, leastVehicles = USUAL_ZONE.leastVehicles }: Omit<ZoneService, 'hours'>) => ({ waitMin, perHour, leastVehicles })
/** What the longest wait goes by. With a given number of vehicles, it is the usual one. */
export const waitFor = (service: Omit<ZoneService, 'hours'>): number => (service.vehicles ? USUAL_ZONE.waitMin : designOf(service).waitMin)
export const sharingOf = (service: Pick<ZoneService, 'alone' | 'longDetours'>) =>
  service.alone ? 'Off' : service.longDetours ? 'Long detours' : 'Short detours'
export const patternOf = ({ pattern }: Pick<ZoneService, 'pattern'>): TripPattern => pattern ?? 'anywhere'
const milesFrom = (parts: Parts, at: LngLat): number => (isInside(parts, at) ? 0 : Math.min(...parts.flat().flatMap((ring) => ring.slice(1).map((end, i) => nearestOnSegment(at, ring[i]!, end).distFt))) / FT_PER_MI)
/** Whether a hub or set point can be part of a zone: inside it, or a short way outside, like a station across the street. */
export const isNearZone = (parts: Parts, at: LngLat): boolean => milesFrom(parts, at) <= PLACE_MI
/** The hubs or set points of a zone that are near enough to it. */
export const placesOf = ({ features }: Pick<Project, 'features'>, parts: Parts, { points = [] }: Pick<ZoneService, 'points'>): PointFeature[] => points.flatMap((id) => { const point = features[id]; return point?.type === 'point' && isNearZone(parts, point.at) ? [point] : [] })
/** How many of them a pattern takes. */
export const leastPlaces = (pattern: TripPattern): number => ({ anywhere: 0, hubs: 1, points: 2 })[pattern]
export const runs = ({ hours }: ZoneService): boolean => DAY_TYPES.some((day) => hours[day])

export const hasService = (feature: PolygonFeature): feature is PolygonFeature & { zone: ZoneService } => !!feature.zone
export const isZone = ({ features }: Pick<Project, 'features'>, id: Id): boolean => { const feature = features[id]; return feature?.type === 'polygon' && !!feature.zone }
export const microtransitZones = (project: Project): Id[] => project.order.filter((id) => isZone(project, id))
/** That of the zone itself, or else that of the result. */
export const serviceFor = ({ features }: Pick<Project, 'features'>, id: Id, shared: ZoneService): ZoneService => { const feature = features[id]; return (feature?.type === 'polygon' && feature.zone) || shared }

type ZoneResult = MicrotransitResult | ComminglingResult
export const resultsOn = ({ order, results }: Project, id: Id): ZoneResult[] => order.flatMap((one) => { const result = results[one]; return (result?.kind === 'microtransit' || result?.kind === 'commingling') && result.inputs.zones.includes(id) ? [result] : [] })
// A JSON round trip copies a draft as well as a plain object, and leaves out what is not there.
const OWN = ['waitMin', 'vehicles', 'pattern', 'points', 'per1000', 'alone', 'longDetours', 'perHour', 'leastVehicles'] as const satisfies (keyof ZoneService)[]
const copyOf = (service: ZoneService): ZoneService => JSON.parse(JSON.stringify(Object.fromEntries((['hours', ...OWN] as const).map((name) => [name, service[name]])))) as ZoneService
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
      for (const name of OWN) delete inputs[name]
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
