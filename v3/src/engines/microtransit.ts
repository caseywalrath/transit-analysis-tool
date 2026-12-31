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
/** Where trips may go: anywhere in the zone, with one end at a hub, or from one set point to another. */
export type TripPattern = 'anywhere' | 'hubs' | 'points'
/** Farther from the zone than this, a hub or set point is no part of it. */
export const PLACE_MI = 1
/** How far people go on foot to a set point, in a straight line. */
export const POINT_WALK_MI = 0.25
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

/** A day of one type. Vehicles are those in service, and null where there would have to be more than the simulation goes to. The share served is `served` for a given fleet and `completion` for a wait target. `extraHours` is the fleet's time after closing. */
export interface ZoneDay { /** Days simulated for the fleet. Absent without trips, and on older results, which had three. */ simulated?: number; extraHours?: number; completion?: number; hours: number; trips: number; vehicles: number | null; averageWait: number; served?: number; /** The share of the riders who ride with someone else for some of the way. */ shared?: number }
export type ZoneDays = Partial<Record<DayType, ZoneDay>>
export interface ZoneRates { perHour: number; days: Record<DayType, number>; allowance: number }
export interface DailyService {
  day: DayType
  requests: number
  vehicles: number | null
  served: number | null
  wait: number | null
}

/** Only zones operating on the displayed day contribute to its fleet and wait. */
export function dailyService(day: DayType, cases: ZoneDays[]): DailyService {
  const active = cases.flatMap((one) => one[day] ?? [])
  const requests = active.reduce((sum, one) => sum + one.trips, 0)
  const vehicles = active.some((one) => one.vehicles === null) ? null : active.reduce((sum, one) => sum + one.vehicles!, 0)
  if (vehicles === null || active.some((one) => one.trips && one.served === undefined && one.completion === undefined)) {
    return { day, requests, vehicles, served: null, wait: null }
  }
  const served = active.reduce((sum, one) => sum + completed(one), 0)
  const wait = served ? active.reduce((sum, one) => sum + completed(one) * one.averageWait, 0) / served : null
  return { day, requests, vehicles, served, wait }
}

/** In a year, but for the trips of a weekday. `vehicles` are in service on a weekday or else on the busiest day, and `needed` are for the busiest. With a given number of vehicles, `served` and `averageWait` are over all of the year's trips, and the ratios count those that are served. */
export interface ZoneFigures { daily?: DailyService; completed?: number; served?: number; averageWait?: number; /** Over all of the year's trips that are served. */ shared?: number; weekdayTrips: number | null; vehicles: number | null; needed: number | null; trips: number; revenueHours: number | null; cost: number | null; perRevenueHour: number | null; perTrip: number | null }

/** The automatic fleet can also decline requests. Older results have no completion measure. */
const completed = (one: { trips: number; completed?: number; served?: number; completion?: number }) =>
  one.completed ?? one.trips * (one.served ?? one.completion ?? 1)

const withRatios = (one: Omit<ZoneFigures, 'perRevenueHour' | 'perTrip'>): ZoneFigures => {
  const rides = completed(one)
  return { ...one, perRevenueHour: one.revenueHours ? rides / one.revenueHours : null, perTrip: rides > 0 && one.cost !== null ? one.cost / rides : null }
}

/** Add riders first. A day without a pickup contributes no observations to wait or sharing. */
function service(some: readonly (ZoneDay | ZoneFigures)[]): Pick<ZoneFigures, 'completed' | 'served' | 'averageWait' | 'shared'> {
  const total = (of: (one: (typeof some)[number]) => number) => some.reduce((sum, one) => sum + of(one), 0)
  const [requests, rides] = [total((one) => one.trips), total(completed)]
  const fixed = some.some(({ served }) => served !== undefined) && some.every(({ trips, served }) => !trips || served !== undefined)
  const average = (key: 'averageWait' | 'shared') => total((one) => (completed(one) / rides) * (one[key] ?? 0))
  return {
    completed: rides,
    ...(fixed && requests > 0 && { served: rides / requests }),
    ...(fixed && rides > 0 && { averageWait: average('averageWait') }),
    ...(rides > 0 && some.every((one) => !completed(one) || one.shared !== undefined) && { shared: average('shared') }),
  }
}
export function zoneFigures(all: ZoneDays, { perHour, days, allowance }: ZoneRates): ZoneFigures {
  const run = DAY_TYPES.flatMap((day) => (all[day] ? [{ ...all[day], count: days[day] }] : []))
  const isKnown = run.every(({ vehicles }) => vehicles !== null)
  const most = isKnown ? Math.max(0, ...run.map(({ vehicles }) => vehicles!)) : null
  const revenueHours = isKnown ? run.reduce((sum, { vehicles, hours, count, extraHours = 0 }) => sum + (vehicles! * hours + extraHours) * count, 0) : null
  return withRatios({
    weekdayTrips: all.weekday?.trips ?? null, trips: run.reduce((sum, { trips, count }) => sum + trips * count, 0),
    vehicles: all.weekday ? all.weekday.vehicles : most, needed: most === null ? null : roundUp(most * allowance), revenueHours, cost: revenueHours === null ? null : revenueHours * perHour,
    ...(isKnown && service(run.map((one) => ({ ...one, trips: one.trips * one.count })))),
  })
}
/** Several zones, each with vehicles of its own. Unknown when one of them is. One that does not run on weekdays has no trips then. */
export function zonesTogether(zones: readonly ZoneFigures[]): ZoneFigures {
  const sum = (of: (one: ZoneFigures) => number | null) => zones.reduce<number | null>((all, one) => { const value = of(one); return all === null || value === null ? null : all + value }, 0)
  return withRatios({ weekdayTrips: zones.some(({ weekdayTrips }) => weekdayTrips !== null) ? sum(({ weekdayTrips }) => weekdayTrips ?? 0) : null, trips: sum(({ trips }) => trips)!, vehicles: sum(({ vehicles }) => vehicles), needed: sum(({ needed }) => needed), revenueHours: sum(({ revenueHours }) => revenueHours), cost: sum(({ cost }) => cost), ...(zones.every(({ revenueHours }) => revenueHours !== null) && service(zones)) })
}
