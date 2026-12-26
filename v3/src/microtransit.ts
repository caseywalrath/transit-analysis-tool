// What a result about microtransit comes to in a year: from its answer, its rate and what Settings say. The answer has trips and
// vehicles, so another rate changes the rest at once.
import { zoneFigures, zonesTogether } from './engines/microtransit.ts'
import { DAY_TYPES } from './engines/schedule.ts'
import { assumed } from './project/assumptions.ts'
import { designOf } from './project/microtransit.ts'
import type { MicrotransitEstimate, MicrotransitResult, Study } from './project/types.ts'

export function zonesEstimated({ inputs, output }: Pick<MicrotransitResult, 'inputs' | 'output'>, study: Study): MicrotransitEstimate | undefined {
  // Without a count of anyone there is nothing to go by, which is not the same as no trips.
  if (!output || output.counts.residents.value === null) return undefined
  const rates = { perHour: designOf(inputs).perHour, days: study.cost.days, allowance: assumed(study, 'vehicleAllowance') }
  const zones = output.zones.map(({ id, cases, waits }) => {
    const typical = cases[1]!
    const day = DAY_TYPES.find((one) => typical[one])
    return { id, cases: cases.map((one) => zoneFigures(one, rates)), waitCosts: waits.map(({ vehicles }) => zoneFigures({ ...typical, [day!]: { ...typical[day!]!, vehicles } }, rates).cost) }
  })
  return { days: { ...rates.days }, zones, total: [0, 1, 2].map((i) => zonesTogether(zones.map(({ cases }) => cases[i]!))) }
}
