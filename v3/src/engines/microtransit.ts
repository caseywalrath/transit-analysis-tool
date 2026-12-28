// What a microtransit zone takes: the trips of a day, from who lives and works there, and what its vehicles come to in a year.
// engines/dispatch.ts finds the vehicles. docs/methods/microtransit.md has the sources and the limits.
import { hoursWithin } from './dispatch.ts'
import type { Cases } from './paratransit.ts'
import { DAY_TYPES, roundUp, type DayType } from './schedule.ts'
import type { Run } from './serviceHours.ts'

/** When a zone runs. Null on a day without any service. */
export type ZoneHours = Record<DayType, Run | null>
/** A weekday from 6 AM to 8 PM, which the trips for each 1,000 people are for as well. */
const FULL_DAY: Run = { from: 360, to: 1200 }
/** The design that a zone starts with. */
export const USUAL_ZONE = { hours: { weekday: FULL_DAY, saturday: null, sunday: null }, waitMin: 15, perHour: 90, leastVehicles: 1 } as const satisfies { hours: ZoneHours } & Record<string, unknown>
/** Trips per revenue hour of most zones in operation. */
export const IN_OPERATION = [1.5, 4] as const
/** Larger ones tend to carry fewer trips per hour. */
export const LARGE_SQ_MI = 15

/** `per1000` are weekday trips for each 1,000 residents and jobs. The others are shares, from 0 to 1: of a weekday's trips, and of the ends of trips. */
export interface ZoneDemand { per1000: Cases; saturday: number; sunday: number; hub: number }
export const USUAL_ZONE_DEMAND: ZoneDemand = { per1000: [1, 2, 3], saturday: 0.35, sunday: 0.25, hub: 0.15 }
/** Vehicles that a zone needs for each one that is in service. Breaks, charging and driving to the zone are not in revenue hours. */
export const USUAL_ALLOWANCE = 1.33

const weightOf = ({ from, to }: Run) => hoursWithin(from, to).reduce((sum, { weight }) => sum + weight, 0)
/** The trips of a day of service. A shorter one has fewer, by when people travel, and a longer one no more. */
export const tripsOn = (people: number, per1000: number, day: DayType, hours: Run, demand: Pick<ZoneDemand, 'saturday' | 'sunday'>): number =>
  (people / 1000) * per1000 * (day === 'weekday' ? 1 : demand[day]) * Math.min(1, weightOf(hours) / weightOf(FULL_DAY))

/** A day of one type. Vehicles are those in service, and null where there would have to be more than the simulation goes to. */
export interface ZoneDay { hours: number; trips: number; vehicles: number | null; averageWait: number }
export type ZoneDays = Partial<Record<DayType, ZoneDay>>
export interface ZoneRates { perHour: number; days: Record<DayType, number>; allowance: number }
/** In a year, but for the trips of a weekday. `vehicles` are in service on a weekday or else on the busiest day, and `needed` are for the busiest. */
export interface ZoneFigures { weekdayTrips: number | null; vehicles: number | null; needed: number | null; trips: number; revenueHours: number | null; cost: number | null; perRevenueHour: number | null; perTrip: number | null }

const withRatios = (one: Omit<ZoneFigures, 'perRevenueHour' | 'perTrip'>): ZoneFigures => ({ ...one, perRevenueHour: one.revenueHours ? one.trips / one.revenueHours : null, perTrip: one.trips > 0 && one.cost !== null ? one.cost / one.trips : null })
export function zoneFigures(all: ZoneDays, { perHour, days, allowance }: ZoneRates): ZoneFigures {
  const run = DAY_TYPES.flatMap((day) => (all[day] ? [{ ...all[day], count: days[day] }] : []))
  const isKnown = run.every(({ vehicles }) => vehicles !== null)
  const most = isKnown ? Math.max(0, ...run.map(({ vehicles }) => vehicles!)) : null
  const revenueHours = isKnown ? run.reduce((sum, { vehicles, hours, count }) => sum + vehicles! * hours * count, 0) : null
  return withRatios({
    weekdayTrips: all.weekday?.trips ?? null, trips: run.reduce((sum, { trips, count }) => sum + trips * count, 0),
    vehicles: all.weekday ? all.weekday.vehicles : most, needed: most === null ? null : roundUp(most * allowance), revenueHours, cost: revenueHours === null ? null : revenueHours * perHour,
  })
}
/** Several zones, each with vehicles of its own. Unknown when one of them is. One that does not run on weekdays has no trips then. */
export function zonesTogether(zones: readonly ZoneFigures[]): ZoneFigures {
  const sum = (of: (one: ZoneFigures) => number | null) => zones.reduce<number | null>((all, one) => { const value = of(one); return all === null || value === null ? null : all + value }, 0)
  return withRatios({ weekdayTrips: zones.some(({ weekdayTrips }) => weekdayTrips !== null) ? sum(({ weekdayTrips }) => weekdayTrips ?? 0) : null, trips: sum(({ trips }) => trips)!, vehicles: sum(({ vehicles }) => vehicles), needed: sum(({ needed }) => needed), revenueHours: sum(({ revenueHours }) => revenueHours), cost: sum(({ cost }) => cost) })
}
