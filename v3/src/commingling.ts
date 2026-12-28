// What a result about commingling comes to in a year: from its answer, its rate and what Settings say about the agency. The answer
// has trips and vehicles, so another rate changes the rest at once.
import { commingled } from './engines/commingling.ts'
import { zoneFigures } from './engines/microtransit.ts'
import { DAY_TYPES, type DayType } from './engines/schedule.ts'
import { assumed, savedOf } from './project/assumptions.ts'
import { designOf, serviceFor } from './project/microtransit.ts'
import { agencyOf } from './project/paratransit.ts'
import type { ComminglingEstimate, ComminglingResult, ComminglingSide, Project } from './project/types.ts'

/** Undefined where the vehicles are not known. */
export function sharingEstimated({ inputs, output }: Pick<ComminglingResult, 'inputs' | 'output'>, project: Pick<Project, 'features' | 'study'>): ComminglingEstimate | undefined {
  if (!output || output.counts.residents.value === null) return undefined
  const { study } = project
  const { perHour } = designOf(serviceFor(project, output.zone.id, inputs))
  const { days } = study.cost
  const { perRevenueHour, perHour: adaRate } = agencyOf(study)
  const zone = (side: 'apart' | 'shared') => zoneFigures(Object.fromEntries(DAY_TYPES.flatMap((day) => { const own = output.days[day]; return own ? [[day, { hours: own.hours, trips: own.trips, ...own[side] }]] : [] })), { perHour, days, allowance: assumed(study, 'vehicleAllowance') })
  const [apart, shared] = [zone('apart'), zone('shared')]
  if (apart.revenueHours === null || shared.revenueHours === null) return undefined
  const adaTrips = DAY_TYPES.reduce((sum, day) => sum + (output.days[day]?.adaTrips ?? 0) * days[day as DayType], 0)
  const { zoneCost, adaHours, adaCost, breakEven, change } = commingled({ zoneHours: [apart.revenueHours, shared.revenueHours], zoneRate: perHour, adaTrips, adaPerRevenueHour: perRevenueHour, adaRate })
  const side = ({ vehicles, needed, revenueHours }: typeof apart, cost: number, left: number): ComminglingSide =>
    ({ vehicles: vehicles!, needed: needed!, zoneHours: revenueHours!, zoneCost: cost, adaHours: adaHours * left, adaCost: adaCost * left, total: cost + adaCost * left })
  const cases = savedOf(study).map((saved) => ({ saved, ...side(shared, zoneCost[1], 1 - saved), change: change(saved) }))
  return { days: { ...days }, adaRate, adaPerRevenueHour: perRevenueHour, adaTrips, apart: side(apart, zoneCost[0], 1), cases, breakEven }
}
