// What some transit routes take to run. Runs in the worker.
import { costRoute, type CostRoute } from '../engines/cost.ts'
import { togetherAt, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { linesIn } from '../engines/gtfs/figures.ts'
import { serviceYear } from '../engines/gtfs/service.ts'
import { leastOf } from '../engines/often.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import type { TransitLine } from '../engines/transitLines.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { CostSettings, DayType, Id, NetworkCost, RouteCostFigures } from '../project/types.ts'
import { comparing, tidyNumber as tidy } from './answering.ts'
import type { Tools } from './near.ts'
import { openParts } from './transit.ts'

export interface CostQuestion {
  drawn: { id: Id; runs: CostRoute; perHour: number; lines: TransitLine[] }[]
  feeds: FeedPart[]
  /** When midday is, for the frequency beside what it costs. */
  midday: Hours
  settings: Pick<CostSettings, 'perHour' | 'hours' | 'layover' | 'deadheadPercent' | 'days'>
}

type Days = RouteCostFigures['days']
const NONE: Days = { weekday: null, saturday: null, sunday: null }
const byDay = (of: (day: DayType) => Days[DayType]): Days => Object.fromEntries(DAY_TYPES.map((day) => [day, of(day)])) as Days
/** Figures of a year, and the most vehicles on any type of day. */
function figuresOf(days: Days, dayCounts: Record<DayType, number>): RouteCostFigures {
  const year = (key: 'trips' | 'hours' | 'cost') => tidy(DAY_TYPES.reduce((sum, day) => sum + (days[day]?.[key] ?? 0) * dayCounts[day], 0))
  return { days, year: { trips: year('trips'), hours: year('hours'), cost: year('cost') }, vehicles: Math.max(0, ...DAY_TYPES.map((day) => days[day]?.vehicles ?? 0)) }
}

export async function networkCost({ drawn, feeds, midday, settings }: CostQuestion, pause: Tools['pause']): Promise<NetworkCost> {
  const all: NetworkCost['routes'] = {}
  /** What to add up. Those of a feed share vehicles, so they come as one. */
  const parts: Days[] = []
  const everyOf = (lines: readonly TransitLine[]) => leastOf(togetherAt(lines, { parts: [], hours: midday, at: () => undefined }).values())
  for (const { id, runs, perHour, lines } of drawn) {
    const { perDay } = costRoute(runs, { ...settings, perHour })
    const days = byDay((day) => { const { trips, revenueHours, cost: dollars, vehicles } = perDay[day]; return trips ? { trips, hours: tidy(revenueHours), cost: tidy(dollars), vehicles } : null })
    all[id] = { ...figuresOf(days, settings.days), every: everyOf(lines) }
    parts.push(days)
  }
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) {
    const found = serviceYear(feed, {
      dates, dayCounts: settings.days, layover: { mode: 'share', value: settings.layover.percent }, deadheadShare: settings.deadheadPercent,
      rateBasis: settings.hours, rate: settings.perHour, routeIds,
    })
    await pause()
    const daysOf = (perDay: (typeof found)['total']['perDay']): Days => byDay((day) => {
      const one = perDay[day]
      return one?.trips ? { trips: one.trips, hours: tidy(one.revenueHrs), cost: tidy(one.cost), vehicles: one.peakVehicles } : null
    })
    // One that does not run on any of the dates has nothing to say.
    const only: Dates = { weekday: dates.weekday, saturday: null, sunday: null }
    for (const id of routeIds) {
      await pause()
      const key = routeKey(layerId, id)
      all[key] = { ...figuresOf(found.routes[id] ? daysOf(found.routes[id].perDay) : NONE, settings.days), every: everyOf(linesIn(feed, key, waysIn(feed, id, only), 'weekday', [midday.from])) }
    }
    parts.push(daysOf(found.total.perDay))
  }
  const total = byDay((day) => {
    const own = parts.flatMap((days) => days[day] ?? [])
    const sum = (key: 'trips' | 'hours' | 'cost' | 'vehicles') => tidy(own.reduce((at, one) => at + one[key], 0))
    return own.length ? { trips: sum('trips'), hours: sum('hours'), cost: sum('cost'), vehicles: sum('vehicles') } : null
  })
  return { ...figuresOf(total, settings.days), routes: all }
}
export const cost = comparing(networkCost)
