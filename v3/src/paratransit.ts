// What a result about paratransit comes to: from its answer, its inputs and what Settings say. The answer has areas and who is
// in them, so a new count or rate changes the rest at once.
import { NATIONAL, paratransitCase, type ParatransitBase, type ParatransitCase, type ParatransitChange } from './engines/paratransit.ts'
import { roundUp } from './engines/schedule.ts'
import { paratransitDemandOf } from './project/assumptions.ts'
import { agencyOf } from './project/paratransit.ts'
import type { ParatransitEstimate, ParatransitResult, Study } from './project/types.ts'

/** Until another one is chosen, trips are of the year that they were counted in. */
export const yearOf = ({ inputs }: Pick<ParatransitResult, 'inputs'>, study: Pick<Study, 'paratransit'>): number => inputs.year ?? agencyOf(study).year
/** Trips of the year that is meant for each one counted. */
export const growthOf = (result: Pick<ParatransitResult, 'inputs'>, study: Pick<Study, 'paratransit'>): number => (1 + (result.inputs.growth ?? 0) / 100) ** (yearOf(result, study) - agencyOf(study).year)

/** In service at once, as counted or from the revenue hours of the count. */
export function vehiclesOf(study: Pick<Study, 'paratransit'>): number {
  const { trips, perRevenueHour, vehicles } = agencyOf(study)
  return vehicles ?? roundUp((trips ?? 0) / perRevenueHour / NATIONAL.hoursPerVehicle)
}
/** Undefined without a count of trips, or without any area that they were counted in. */
export function estimateOf(result: Pick<ParatransitResult, 'inputs' | 'output'>, study: Study): ParatransitEstimate | undefined {
  const { output } = result
  const { trips, perRevenueHour, perHour, vehicles } = agencyOf(study)
  if (!output || !trips || !(output.base.sqMi > 0)) return undefined
  const { base: today, homes: weight, isSame, servedSqMi, gained, lostHomes, lostJobs, keepsRiders } = output
  const base: ParatransitBase = { trips, perRevenueHour, perHour, vehicles: vehicles ?? trips / perRevenueHour / NATIONAL.hoursPerVehicle, sqMi: today.sqMi }
  const growth = growthOf(result, study)
  const change: ParatransitChange = { sqMi: servedSqMi, gained, lostHomes, lostJobs, keepsRiders: !!keepsRiders, growth }
  const { response, productivity } = paratransitDemandOf(study)
  const now: ParatransitCase = { ...paratransitCase(base, { sqMi: today.sqMi, gained: 0, lostHomes: 0, lostJobs: 0, keepsRiders: false, growth: 1 }, 0, 0), vehicles: roundUp(base.vehicles) }
  const all = isSame && growth === 1 ? [] : response.map((one, i) => paratransitCase(base, change, one, productivity[i]!))
  const cases = all.length && all.every((one) => JSON.stringify(one) === JSON.stringify(all[0])) ? [all[0]!] : all
  // Lost trips are taken from everyone who is left, since either end of them can be the one that is lost.
  const each = weight > 0 ? trips / weight : 0
  const typical = all[1]?.trips ?? trips
  const ofNew = isSame ? 0 : response[1] * each * growth
  const left = weight * (keepsRiders ? 1 : 1 - lostHomes)
  return { base: now, cases, each: { kept: left > 0 ? (typical - ofNew * gained * weight) / left : 0, gained: ofNew } }
}
