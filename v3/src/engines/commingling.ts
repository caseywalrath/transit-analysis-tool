// ADA trips on the vehicles of a microtransit zone: how many of an agency's trips stay inside the zone, and what serving them there
// costs beside serving them apart. docs/methods/commingling.md has the sources and the limits.
import { hoursWithin, type Place } from './dispatch.ts'
import type { Cases } from './paratransit.ts'
import type { DayType } from './schedule.ts'
import type { Run } from './serviceHours.ts'

/** What an ADA trip is like. `averageMi` is by street, and `window` is on each side of the time that was booked. */
export interface AdaRules { averageMi: number; boardMin: number; rideShare: number; rideExtra: number; window: number }
export const USUAL_ADA_RIDE: AdaRules = { averageMi: 7.5, boardMin: 4, rideShare: 1.5, rideExtra: 15, window: 15 }
/** The share of the paratransit hours of these trips that an agency would no longer run. */
export const USUAL_SAVED: Cases = [0.5, 0.75, 1]
/** ADA trips of each weekday trip: medians of the National Transit Database of 2025. */
export const ADA_DAYS: Record<DayType, number> = { weekday: 1, saturday: 0.42, sunday: 0.3 }
/** The day of a paratransit service, whose trips spread over it like those of anyone. */
const ADA_DAY: Run = { from: 360, to: 1260 }

/** The trips of a weekday, from those of a year. */
export const weekdayAda = (perYear: number, days: Record<DayType, number>): number => {
  const all = Object.entries(ADA_DAYS).reduce((sum, [day, share]) => sum + share * days[day as DayType], 0)
  return all > 0 ? perYear / all : 0
}
const weightOf = ({ from, to }: Run) => hoursWithin(from, to).reduce((sum, { weight }) => sum + weight, 0)
/** What of some hours is in the day of a paratransit service. */
export const adaDayOf = ({ from, to }: Run): Run => { const start = Math.max(from, ADA_DAY.from); return { from: start, to: Math.max(start, Math.min(to, ADA_DAY.to)) } }
/** How many trips some hours hold, for each one in the day of a paratransit service. */
export const adaWithin = (hours: Run): number => weightOf(hours) / weightOf(ADA_DAY)

export interface TripEnd { at: Place; weight: number; isInside: boolean }
/**
 * The share of trips with both ends in a zone. Each home sends trips to jobs, fewer the farther they are, so that the average trip
 * is as long as asked for. `falloff` is by how much for each mile, and 0 where trips cannot be that long.
 */
export function insideShare(homes: readonly TripEnd[], jobs: readonly TripEnd[], averageMi: number): { share: number; falloff: number } {
  const all = homes.reduce((sum, { weight }) => sum + weight, 0)
  if (!(all > 0) || !jobs.some(({ weight }) => weight > 0)) return { share: 0, falloff: 0 }
  const miles = homes.map(({ at: [x, y] }) => Float64Array.from(jobs, ({ at }) => Math.hypot(at[0] - x, at[1] - y)))
  const tripsAt = (falloff: number) => {
    let [length, inside] = [0, 0]
    homes.forEach(({ weight, isInside }, i) => {
      const far = miles[i]!
      let [sum, long, kept] = [0, 0, 0]
      // From the nearest one, so that a home far from every job still has trips.
      const nearest = falloff ? far.reduce((least, one) => Math.min(least, one), Infinity) : 0
      for (let j = 0; j < jobs.length; j++) {
        const pull = jobs[j]!.weight * Math.exp(-falloff * (far[j]! - nearest))
        sum += pull
        long += pull * far[j]!
        if (isInside && jobs[j]!.isInside) kept += pull
      }
      if (!sum) return
      length += (weight * long) / sum
      inside += (weight * kept) / sum
    })
    return { length: length / all, share: inside / all }
  }
  let [low, high] = [0, 1 / averageMi]
  const even = tripsAt(0)
  if (even.length <= averageMi) return { share: even.share, falloff: 0 }
  for (let tries = 0; tries < 8 && tripsAt(high).length > averageMi; tries++) { low = high; high *= 2 }
  for (let tries = 0; tries < 24; tries++) { const middle = (low + high) / 2; if (tripsAt(middle).length > averageMi) low = middle; else high = middle }
  return { share: tripsAt(high).share, falloff: high }
}

/** Hours and trips in a year. Zone hours are those of separate vehicles, then those of shared ones. */
export interface ComminglingAsked { zoneHours: [number, number]; zoneRate: number; adaTrips: number; adaPerRevenueHour: number; adaRate: number }
/** `adaHours` and `adaCost` are before anything is saved. `breakEven` is the share of them that has to be saved for the same cost, over 1 when that is never. */
export interface ComminglingFound { zoneCost: [number, number]; adaHours: number; adaCost: number; breakEven: number | null; /** Negative when money is saved. */ change: (saved: number) => number }
export function commingled({ zoneHours: [apart, shared], zoneRate, adaTrips, adaPerRevenueHour, adaRate }: ComminglingAsked): ComminglingFound {
  if (!(adaPerRevenueHour > 0)) throw new Error('Paratransit carries no trips in an hour')
  const zoneCost: [number, number] = [apart * zoneRate, shared * zoneRate]
  const added = zoneCost[1] - zoneCost[0]
  const adaHours = adaTrips / adaPerRevenueHour
  const adaCost = adaHours * adaRate
  return { zoneCost, adaHours, adaCost, breakEven: adaCost > 0 ? Math.max(0, added) / adaCost : null, change: (saved) => added - saved * adaCost }
}
