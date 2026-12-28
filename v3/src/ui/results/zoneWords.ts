// How the service of a microtransit zone reads.
import { DAY_TYPES } from '../../engines/schedule.ts'
import { DAY_NAMES } from '../../format.ts'
import { designOf } from '../../project/microtransit.ts'
import type { Project, ZoneService } from '../../project/types.ts'
import { timeLabel } from '../schedule/times.ts'

export const short = (minutes: number) => timeLabel(minutes).replace(':00', '')
export const period = (from: number, to: number): string => `${short(from)}–${short(to)}`
/** Every setting. */
export function serviceSaid(project: Project, service: ZoneService): (readonly [label: string, value: string])[] {
  const { waitMin, perHour, leastVehicles } = designOf(service)
  const hub = project.features[service.hub ?? '']?.name
  return [
    ...DAY_TYPES.map((day) => { const own = service.hours[day]; return [`${DAY_NAMES[day]} hours`, own ? period(own.from, own.to) : 'No service'] as const }),
    ['Average wait', `${waitMin} min`], ...(hub ? [['Hub', hub] as const] : []), ['Rate per hour', `$${perHour}`],
    ...(leastVehicles > 1 ? [['Minimum vehicles', String(leastVehicles)] as const] : []),
  ]
}
/** When it runs and what it promises, in one line. */
export function serviceText(service: ZoneService): string {
  const days = DAY_TYPES.flatMap((day) => { const own = service.hours[day]; return own ? [`${DAY_NAMES[day]} ${period(own.from, own.to)}`] : [] })
  return [...(days.length ? days : ['No service']), `${designOf(service).waitMin} min wait`].join(', ')
}
