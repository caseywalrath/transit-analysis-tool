// What some transit routes take to run. Runs in the worker.
import { costRoute, type CostRoute } from '../engines/cost.ts'
import { togetherAt, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { linesIn } from '../engines/gtfs/figures.ts'
import { serviceYear } from '../engines/gtfs/service.ts'
import { leastOf } from '../engines/often.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import type { TransitLine } from '../engines/transitLines.ts'
import type { LinkedCosts } from '../project/costing.ts'
import type { LinkFigures } from '../project/costingRecord.ts'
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
  /** What the costing tool says about feeds that are from there, in place of what is worked out here. */
  linked?: LinkedCosts
}

type Days = RouteCostFigures['days']
const NONE: Days = { weekday: null, saturday: null, sunday: null }
const byDay = (of: (day: DayType) => Days[DayType]): Days => Object.fromEntries(DAY_TYPES.map((day) => [day, of(day)])) as Days
/** Figures of a year, and the most vehicles on any type of day. */
function figuresOf(days: Days, dayCounts: Record<DayType, number>): RouteCostFigures {
  const year = (key: 'trips' | 'hours' | 'cost') => tidy(DAY_TYPES.reduce((sum, day) => sum + (days[day]?.[key] ?? 0) * dayCounts[day], 0))
  return { days, year: { trips: year('trips'), hours: year('hours'), cost: year('cost') }, vehicles: Math.max(0, ...DAY_TYPES.map((day) => days[day]?.vehicles ?? 0)) }
}

/** The costing tool's, with vehicles counted here where it has only an estimate. */
const linkedDays = (figures: LinkFigures, own: Days): Days => byDay((day) => {
  const one = figures.days[day]
  return one && { trips: one.trips, hours: tidy(one.hours), cost: tidy(one.cost), vehicles: one.vehicles ?? own[day]?.vehicles ?? 0 }
})
const KINDS = ['trips', 'hours', 'cost'] as const
/** Of days of other kinds, such as holidays, which only its year has. */
const beyond = (figures: LinkFigures, dayCounts: Record<DayType, number>) => {
  const counted = figuresOf(linkedDays(figures, NONE), dayCounts).year
  return Object.fromEntries(KINDS.map((key) => [key, figures.year[key] - counted[key]])) as Record<(typeof KINDS)[number], number>
}
const yearOf = ({ trips, hours, cost }: LinkFigures['year']) => ({ trips, hours: tidy(hours), cost: tidy(cost) })

export async function networkCost({ drawn, feeds, midday, settings, linked = {} }: CostQuestion, pause: Tools['pause']): Promise<NetworkCost> {
  const all: NetworkCost['routes'] = {}
  /** What to add up. Those of a feed share vehicles, so they come as one. */
  const parts: Days[] = []
  const others: ReturnType<typeof beyond>[] = []
  const everyOf = (lines: readonly TransitLine[]) => leastOf(togetherAt(lines, { parts: [], hours: midday, at: () => undefined }).values())
  for (const { id, runs, perHour, lines } of drawn) {
    const { perDay } = costRoute(runs, { ...settings, perHour })
    const days = byDay((day) => { const { trips, revenueHours, cost: dollars, vehicles } = perDay[day]; return trips ? { trips, hours: tidy(revenueHours), cost: tidy(dollars), vehicles } : null })
    all[id] = { ...figuresOf(days, settings.days), every: everyOf(lines) }
    parts.push(days)
  }
  for (const { layerId, feed, dates, routeIds, only: named, without } of await openParts(feeds, pause)) {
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
    const there = linked[layerId]
    const ownDays = (id: string) => (found.routes[id] ? daysOf(found.routes[id].perDay) : NONE)
    for (const id of routeIds) {
      await pause()
      const key = routeKey(layerId, id)
      const known = there?.routes[id]
      const days = known ? linkedDays(known, ownDays(id)) : ownDays(id)
      all[key] = { ...figuresOf(days, settings.days), ...(known && { year: yearOf(known.year) }), every: everyOf(linesIn(feed, key, waysIn(feed, id, only), 'weekday', [midday.from])) }
    }
    const total = daysOf(found.total.perDay)
    if (!there) {
      parts.push(total)
      continue
    }
    // Some of them may have no place on the map, and so are not in the feed. They cost as much.
    const meant = named ?? Object.keys(there.routes).filter((id) => !without.includes(id))
    const isWhole = Object.keys(there.routes).every((id) => meant.includes(id))
    const known = isWhole ? [there.whole] : meant.flatMap((id) => there.routes[id] ?? [])
    const unknown = isWhole ? [] : routeIds.filter((id) => !there.routes[id]).map(ownDays)
    const days = [...known.map((figures) => linkedDays(figures, NONE)), ...unknown]
    // Transit routes can share vehicles, so those of several are counted together.
    const vehiclesOn = (day: DayType) => (isWhole ? there.whole.days[day]?.vehicles : null) ?? total[day]?.vehicles ?? 0
    parts.push(byDay((day) => {
      const own = days.flatMap((one) => one[day] ?? [])
      const sum = (key: (typeof KINDS)[number]) => tidy(own.reduce((at, one) => at + one[key], 0))
      return own.length ? { trips: sum('trips'), hours: sum('hours'), cost: sum('cost'), vehicles: vehiclesOn(day) } : null
    }))
    others.push(...known.map((figures) => beyond(figures, settings.days)))
  }
  const total = byDay((day) => {
    const own = parts.flatMap((days) => days[day] ?? [])
    const sum = (key: 'trips' | 'hours' | 'cost' | 'vehicles') => tidy(own.reduce((at, one) => at + one[key], 0))
    return own.length ? { trips: sum('trips'), hours: sum('hours'), cost: sum('cost'), vehicles: sum('vehicles') } : null
  })
  const figures = figuresOf(total, settings.days)
  for (const key of others.length ? KINDS : []) figures.year[key] = tidy(others.reduce((sum, one) => sum + one[key], figures.year[key]))
  return { ...figures, routes: all }
}
export const cost = comparing(networkCost)
