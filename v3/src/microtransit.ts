// What a result about microtransit comes to in a year: from its answer, its rate and what Settings say. The answer has trips and
// vehicles, so another rate changes the rest at once.
import { dailyService, zoneFigures, zonesTogether } from './engines/microtransit.ts'
import { DAY_TYPES } from './engines/schedule.ts'
import { assumed } from './project/assumptions.ts'
import { dayShown, designOf, serviceFor } from './project/microtransit.ts'
import type { MicrotransitEstimate, MicrotransitResult, Project } from './project/types.ts'

export function zonesEstimated({ inputs, output }: Pick<MicrotransitResult, 'inputs' | 'output'>, project: Pick<Project, 'features' | 'study'>): MicrotransitEstimate | undefined {
  // Without a count of anyone there is nothing to go by, which is not the same as no trips.
  if (!output || output.counts.residents.value === null) return undefined
  const { study } = project
  const shared = { days: study.cost.days, allowance: assumed(study, 'vehicleAllowance') }
  const shown = dayShown(output)
  const zones = output.zones.map(({ id, cases, waits }) => {
    const typical = cases[1]!
    const rates = { ...shared, perHour: designOf(serviceFor(project, id, inputs)).perHour }
    const day = DAY_TYPES.find((one) => typical[one])
    return { id, cases: cases.map((one) => ({ ...zoneFigures(one, rates), daily: dailyService(shown, [one]) })), waitCosts: waits.map(({ vehicles, extraHours = 0 }) => zoneFigures({ ...typical, [day!]: { ...typical[day!]!, vehicles, extraHours } }, rates).cost) }
  })
  return { days: { ...shared.days }, zones, total: [0, 1, 2].map((i) => ({
    ...zonesTogether(zones.map(({ cases }) => cases[i]!)),
    daily: dailyService(shown, output.zones.map(({ cases }) => cases[i]!)),
  })) }
}
