// What a result about paratransit comes to: from its answer, its inputs and what Settings say. The answer has areas and who is
// in them, so a new count or rate changes the rest at once.
import { lostTrips, NATIONAL, paratransitCase, type ParatransitBase, type ParatransitCase, type ParatransitChange } from './engines/paratransit.ts'
import { routesMeant } from './feeds.ts'
import { roundUp } from './engines/schedule.ts'
import { paratransitDemandOf } from './project/assumptions.ts'
import { agencyOf, growthOf } from './project/paratransit.ts'
import { chosenRoutes, feedKey, hasTwoNetworks } from './project/routes.ts'
import type { AdaAreaResult, ParatransitEstimate, ParatransitResult, Project, RouteChoice, ShiftEstimate, Study, TripShift } from './project/types.ts'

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
  const growth = growthOf(result.inputs, study)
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

/** Whether the first of two areas is that of today, which the trips were counted in: all of the existing network, at the distance in use. */
export const isToday = ({ inputs, output }: Pick<AdaAreaResult, 'inputs' | 'output'>, project: Project): boolean =>
  output?.before?.miles === agencyOf(project.study).miles && isWhole(inputs.routes, project) && (!!inputs.network || !hasTwoNetworks(project))
/** Also when each of today's transit routes is chosen by itself, as those of a feed are. While a feed is not open, what it has is not known. */
function isWhole(routes: RouteChoice, project: Project): boolean {
  if (routes === 'all') return true
  const [today, chosen] = [routesMeant(project, { routes: 'all', network: 'existing' }), new Set<string>(routes)]
  return today.length > 0 && chosenRoutes(project, 'all', 'existing').feeds.every(({ layerId }) => today.some(({ key }) => feedKey(key)?.layerId === layerId)) && today.every(({ key }) => chosen.has(key))
}
/** Trips a year in what is gained, kept and lost, as in the typical case of a cost. Undefined where they were not counted in the first of the two areas. */
export function shiftEstimated({ inputs, output }: Pick<AdaAreaResult, 'inputs' | 'output'>, project: Project): ShiftEstimate | undefined {
  const { trips } = agencyOf(project.study)
  if (!output?.shift || !trips || !isToday({ inputs, output }, project) || !(output.shift.homes > 0)) return undefined
  const all = trips * growthOf(inputs, project.study)
  const response = paratransitDemandOf(project.study).response[1]
  const lost = all * lostTrips({ ...output.shift, keepsRiders: !!inputs.keepsRiders })
  return { trips: [all * response * output.shift.gained, all - lost, lost], all, response }
}
/** Those of one piece of what is gained or lost, as if nothing else changed. */
export function tripsOfPiece({ all, response }: ShiftEstimate, shift: TripShift, piece: { homes: number; work: number }, isGained: boolean): number {
  const [homes, jobs] = [Math.min(1, piece.homes / shift.homes), shift.jobs > 0 ? Math.min(1, piece.work / shift.jobs) : 0]
  return all * (isGained ? response * (piece.homes / shift.homes) : lostTrips({ keepsRiders: false, lostHomes: homes, lostJobs: jobs }))
}
