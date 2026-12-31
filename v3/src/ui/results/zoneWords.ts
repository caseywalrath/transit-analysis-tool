// How the service of a microtransit zone reads.
import type { TripPattern } from '../../engines/microtransit.ts'
import { DAY_TYPES } from '../../engines/schedule.ts'
import { DAY_NAMES } from '../../format.ts'
import { zoneDemandOf } from '../../project/assumptions.ts'
import { designOf, patternOf } from '../../project/microtransit.ts'
import type { Project, ZoneService } from '../../project/types.ts'
import { timeLabel } from '../schedule/times.ts'

export const PATTERNS: Record<TripPattern, string> = { anywhere: 'Anywhere', hubs: 'To or from hubs', points: 'Between set points' }
export const SHORT_PATTERNS: Record<TripPattern, string> = { anywhere: 'Anywhere', hubs: 'Hubs', points: 'Set points' }
export const vehiclesText = (count: number): string => `${count} ${count === 1 ? 'vehicle' : 'vehicles'}`
export const short = (minutes: number) => timeLabel(minutes).replace(':00', '')
export const period = (from: number, to: number): string => `${short(from)}–${short(to)}`
/** Every setting. */
export function serviceSaid(project: Project, service: ZoneService): (readonly [label: string, value: string])[] {
  const { waitMin, perHour, leastVehicles } = designOf(service)
  const { vehicles, points = [], per1000 } = service
  const pattern = patternOf(service)
  const places = points.flatMap((id) => project.features[id]?.name ?? []).join(', ')
  return [
    ...DAY_TYPES.map((day) => { const own = service.hours[day]; return [`${DAY_NAMES[day]} hours`, own ? period(own.from, own.to) : 'No service'] as const }),
    vehicles ? ['Vehicles in service', String(vehicles)] : ['Target wait', `${waitMin} min`], ...(pattern === 'anywhere' ? [] : [['Trips', PATTERNS[pattern]] as const]), ...(places ? [[pattern === 'points' ? 'Set points' : 'Hubs', places] as const] : []),
    ...(pattern === 'anywhere' && per1000 === undefined ? [] : [['Trips per 1,000 people', String(per1000 ?? zoneDemandOf(project.study).per1000[1])] as const]), ...(service.alone ? [['Shared rides', 'No'] as const] : []), ['Rate per hour', `$${perHour}`],
    ...(leastVehicles > 1 && !vehicles ? [['Minimum vehicles', String(leastVehicles)] as const] : []),
  ]
}
/** When it runs and what it promises, in one line. */
export function serviceText(service: ZoneService): string {
  const days = DAY_TYPES.flatMap((day) => { const own = service.hours[day]; return own ? [`${DAY_NAMES[day]} ${period(own.from, own.to)}`] : [] })
  return [...(days.length ? days : ['No service']), service.vehicles ? vehiclesText(service.vehicles) : `${designOf(service).waitMin} min wait`, ...(service.pattern ? [PATTERNS[service.pattern].toLowerCase()] : []), ...(service.alone ? ['no shared rides'] : [])].join(', ')
}
