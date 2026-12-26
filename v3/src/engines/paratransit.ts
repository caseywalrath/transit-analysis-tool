// What ADA paratransit takes when its area changes: trips, hours, vehicles and money in a year, from what the agency counts today.
// docs/methods/paratransit.md has the formulas, their sources and their limits.
import { roundUp } from './schedule.ts'

/**
 * Medians of the National Transit Database of 2025, for whatever an agency has not said about itself: trips per revenue hour and
 * revenue hours per vehicle of 164 services, dollars per revenue hour of 141.
 */
export const NATIONAL = { year: 2025, perRevenueHour: 1.9, perHour: 115, hoursPerVehicle: 1921, /** Trips a year for each resident, in the middle half of 232 urban areas. */ perResident: [0.15, 0.4] } as const

/** What runs today. Vehicles are those in service at once, without spares. */
export interface ParatransitBase { trips: number; perRevenueHour: number; perHour: number; vehicles: number; sqMi: number }
/** Shares are from 0. A growth of 1 is none. `sqMi` holds the area of today as well when riders are kept. */
export interface ParatransitChange { sqMi: number; gained: number; lostHomes: number; lostJobs: number; keepsRiders: boolean; growth: number }
export interface ParatransitCase { trips: number; perRevenueHour: number; revenueHours: number; cost: number; vehicles: number; perTrip: number | null }

/** Low, typical and high, in the order of trips. */
export type Cases = readonly [number, number, number]
/** By how much trips follow the residents of a new area, and productivity the size of the area. */
export interface ParatransitDemand { response: Cases; productivity: Cases }
export const USUAL_DEMAND: ParatransitDemand = { response: [0.1, 0.5, 1], productivity: [-0.1, -0.2, -0.3] }

/** A trip needs both of its ends inside. */
export const lostTrips = ({ keepsRiders, lostHomes, lostJobs }: Pick<ParatransitChange, 'keepsRiders' | 'lostHomes' | 'lostJobs'>): number => (keepsRiders ? 0 : 1 - (1 - lostHomes) * (1 - lostJobs))

export function paratransitCase(base: ParatransitBase, change: ParatransitChange, response: number, elasticity: number): ParatransitCase {
  if (!(base.sqMi > 0)) throw new Error('Paratransit has no area today')
  const trips = change.sqMi > 0 ? base.trips * change.growth * (1 - lostTrips(change) + response * change.gained) : 0
  if (!trips) return { trips: 0, perRevenueHour: 0, revenueHours: 0, cost: 0, vehicles: 0, perTrip: null }
  const perRevenueHour = base.perRevenueHour * (change.sqMi / base.sqMi) ** elasticity
  const revenueHours = trips / perRevenueHour
  const cost = revenueHours * base.perHour
  return { trips, perRevenueHour, revenueHours, cost, vehicles: roundUp((base.vehicles * revenueHours) / (base.trips / base.perRevenueHour)), perTrip: cost / trips }
}
