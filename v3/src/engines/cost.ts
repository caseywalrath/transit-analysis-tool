// What running a transit route takes: trips, hours, miles, vehicles and money, per day and per year.
// The method is the current app's Route Costing (docs/reference/modules/route-costing.md), with both directions always counted.
// Layover and deadhead are shares of the hours that they are part of, as blocks give them, so that those of a real timetable can be used.
import { bestEvery, DAY_TYPES, roundUp, tripsIn, tripsOn, type Band, type DayType } from './schedule.ts'

/** One path that trips follow, one way. For a loop, once around. */
export interface CostPattern {
  miles: number
  runMinutes: number
  /** Ends where it starts, so a vehicle that has gone around is ready for the next trip. */
  loop?: boolean
  bands: Record<DayType, readonly Band[]>
}
export interface CostRoute {
  /** The patterns of each direction. */
  directions: CostPattern[][]
}
export interface CostSettings {
  perHour: number
  /** Which hours the rate buys. Platform hours add the trips to and from the garage. */
  hours: 'revenue' | 'platform'
  /** Of each round trip, or as a share of revenue hours. */
  layover: { minutes: number } | { percent: number }
  /** To and from the garage, as a share of platform hours. */
  deadheadPercent: number
  days: Record<DayType, number>
}
export interface DayCost {
  trips: number
  miles: number
  /** With riders, moving. */
  runningHours: number
  layoverHours: number
  /** Running and layover. */
  revenueHours: number
  deadheadHours: number
  platformHours: number
  cost: number
  /** The most vehicles out at once. */
  vehicles: number
}
export interface RouteCost {
  perDay: Record<DayType, DayCost>
  perYear: Omit<DayCost, 'vehicles'>
  /** On the busiest type of day, without spares. */
  vehicles: number
}

/** What some time takes on top of it, when that is a share of both together. */
export const onTop = (time: number, percent: number): number => time * percent / (100 - percent)

/** All that an agency needs to own to run this many. */
export const withSpares = (vehicles: number, percent: number): number => roundUp(vehicles * (1 + percent / 100))

export function costRoute(route: CostRoute, settings: CostSettings): RouteCost {
  const layover = (minutes: number) => ('minutes' in settings.layover ? settings.layover.minutes : onTop(minutes, settings.layover.percent))
  const patterns = route.directions.flat()
  const isPair = route.directions.length === 2 && patterns.length === 2
  // One direction that does not loop: vehicles come back empty, which takes hours and vehicles but carries nobody.
  const isOneWay = ({ loop }: CostPattern) => !loop && route.directions.length === 1
  const pairLayover = isPair ? layover(patterns[0]!.runMinutes + patterns[1]!.runMinutes) / 2 : 0
  // Each trip carries half of the layover of a round trip. Once around a loop is a round trip.
  const layovers = patterns.map(({ runMinutes, loop }) => (isPair ? pairLayover : loop ? layover(runMinutes) : layover(2 * runMinutes) / 2))

  const on = (day: DayType): DayCost => {
    let [trips, miles, running, resting, empty] = [0, 0, 0, 0, 0]
    /** Vehicles each pattern needs while a period lasts. */
    const needs: (Band & { vehicles: number })[] = []
    patterns.forEach((pattern, i) => {
      const { miles: length, runMinutes, bands } = pattern
      const ways = isOneWay(pattern) ? 2 : 1
      const count = tripsOn(bands[day])
      trips += count
      miles += count * length
      running += count * runMinutes
      resting += count * layovers[i]!
      if (ways === 2) empty += count * runMinutes
      for (const band of bands[day]) if (tripsIn(band)) needs.push({ ...band, vehicles: (runMinutes + layovers[i]!) * ways / band.everyMin })
    })
    // Patterns that run at different times of the day can share vehicles.
    let vehicles = Math.max(0, ...needs.map(({ from }) => needs.reduce((sum, need) => sum + (need.from <= from && need.to > from ? need.vehicles : 0), 0)))
    if (isPair) {
      // Every vehicle goes out and back, so the busier direction sets how many there are.
      const every = bestEvery(patterns.flatMap(({ bands }) => bands[day]))
      if (every) vehicles = (patterns[0]!.runMinutes + patterns[1]!.runMinutes + 2 * pairLayover) / every
    }
    const revenue = (running + resting) / 60
    const deadhead = onTop(revenue, settings.deadheadPercent) + empty / 60
    return {
      trips, miles, runningHours: running / 60, layoverHours: resting / 60, revenueHours: revenue, deadheadHours: deadhead,
      platformHours: revenue + deadhead, cost: (settings.hours === 'revenue' ? revenue : revenue + deadhead) * settings.perHour, vehicles: roundUp(vehicles),
    }
  }

  const perDay = Object.fromEntries(DAY_TYPES.map((day) => [day, on(day)])) as Record<DayType, DayCost>
  const year = (key: keyof DayCost) => DAY_TYPES.reduce((sum, day) => sum + perDay[day][key] * settings.days[day], 0)
  return {
    perDay,
    perYear: {
      trips: year('trips'), miles: year('miles'), runningHours: year('runningHours'), layoverHours: year('layoverHours'), revenueHours: year('revenueHours'),
      deadheadHours: year('deadheadHours'), platformHours: year('platformHours'), cost: year('cost'),
    },
    vehicles: Math.max(...DAY_TYPES.map((day) => perDay[day].vehicles)),
  }
}
