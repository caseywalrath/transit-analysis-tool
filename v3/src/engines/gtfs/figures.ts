// What a feed's transit routes and stops amount to on the dates that stand for each type of day.
import { leastOf } from '../often.ts'
import { lengthMi } from '../paths.ts'
import { DAY_TYPES, type Band, type DayType } from '../schedule.ts'
import { everyAt, type TransitLine } from '../transitLines.ts'
import { averaged, wholeMinutes } from '../timeline.ts'
import { bandsOf, byBoarding, minutesOf, waysIn, type Dates, type Way } from './copy.ts'
import { shapePath, stopPath } from './drawing.ts'
import { NO_BOARDING, type Feed } from './feed.ts'
import { routeServiceDay } from './service.ts'
import { filteredEntries, riderRows, timesFor, tripStopIds } from './trips.ts'

type ByDay<T> = Record<DayType, T>
export interface FeedRouteFigures {
  /** When it runs and how often, averaged over its directions. */
  bands: ByDay<Band[]>
  /** Both ways. */
  trips: ByDay<number>
  /** Minutes between trips one way, in the best part of the day. */
  every: ByDay<number | null>
  /** When the first and the last trip leave, in minutes. */
  span: ByDay<[first: number, last: number] | null>
  /** Of a trip on the most used pattern, averaged over its directions. */
  runMinutes: number
  miles: number
}
export interface FeedFigures {
  routes: Record<string, FeedRouteFigures>
  /** With riders, on a weekday, with layovers. */
  hours: Record<string, number>
  /** Departures at each stop. */
  stops: Record<string, ByDay<number>>
}

const byDay = <T>(make: (day: DayType) => T): ByDay<T> => ({ weekday: make('weekday'), saturday: make('saturday'), sunday: make('sunday') })
/** The path of its trips, as the feed draws it or from stop to stop. */
export function wayPath(feed: Feed, { shapes, ti }: Way) {
  const [shapeId] = [...shapes].filter(([id]) => feed.shapes.has(id)).sort((a, b) => b[1] - a[1])[0] ?? []
  return shapeId === undefined ? stopPath(feed, tripStopIds(feed, ti)) : shapePath(feed, shapeId)
}

/** What each of its patterns runs on a day. `timed` is for comparing them with those of other transit routes. */
export const linesIn = (feed: Feed, route: string, ways: readonly (readonly Way[])[], day: DayType, parts: readonly number[], timed = false): TransitLine[] =>
  ways.flatMap((way, i) => way.flatMap(({ stopIds, ti, days }): TransitLine[] => {
    const times = days[day].length && (way.length > 1 || timed) ? timesFor(feed, ti, true) : null
    const after = times && riderRows(feed, ti).map((row) => Math.max(0, times.arr[row - times.a]! - times.dep[0]!) / 60)
    return byBoarding(feed, days[day]).map(({ trips, closed }): TransitLine => ({ route, way: String(i), stops: stopIds, bands: bandsOf(trips.map(({ start }) => start), parts), starts: trips.map(({ start }) => start / 60), ...(after && { after }), ...(closed && { closed }) }))
  }))

export function routeFigures(feed: Feed, routeId: string, dates: Dates, parts: readonly number[]): FeedRouteFigures | null {
  const ways = waysIn(feed, routeId, dates)
  const main = ways[0]?.[0]
  if (!main) return null
  const starts = byDay((day) => ways.map((way) => way.flatMap(({ days }) => days[day].map(({ start }) => start))))
  return {
    bands: byDay((day) => wholeMinutes(averaged(starts[day].map((way) => bandsOf(way, parts))))),
    trips: byDay((day) => starts[day].flat().length),
    every: byDay((day) => leastOf(everyAt(linesIn(feed, routeId, ways, day, parts), parts).values())),
    span: byDay((day) => { const all = starts[day].flat(); return all.length ? [all.reduce((a, b) => Math.min(a, b)) / 60, all.reduce((a, b) => Math.max(a, b)) / 60] : null }),
    runMinutes: ways.reduce((sum, way) => sum + minutesOf(way[0]!), 0) / ways.length,
    miles: lengthMi(wayPath(feed, main)),
  }
}

export async function feedFigures(feed: Feed, dates: Dates, parts: readonly number[], layoverShare: number, pause: () => Promise<void> | void = () => {}): Promise<FeedFigures> {
  const routes: FeedFigures['routes'] = {}
  for (const id of feed.routes.keys()) {
    const figures = routeFigures(feed, id, dates, parts)
    if (figures) routes[id] = figures
    await pause()
  }
  const weekday = dates.weekday ? routeServiceDay(feed, dates.weekday, { layover: { mode: 'share', value: layoverShare } }).routes : {}
  const hours = Object.fromEntries(Object.entries(weekday).map(([id, { revenueSec }]) => [id, revenueSec / 3600]))
  await pause()
  const { st } = feed
  const counts = byDay(() => new Int32Array(st.stopIds.length))
  for (const day of DAY_TYPES) {
    const date = dates[day]
    if (!date) continue
    for (const { ti } of filteredEntries(feed, date)) for (let row = st.tripStart[ti]!; row < st.tripStart[ti + 1]! - 1; row++) if (!(st.not[row]! & NO_BOARDING)) counts[day][st.stop[row]!]!++
    await pause()
  }
  const stops: FeedFigures['stops'] = {}
  st.stopIds.forEach((id, i) => { stops[id] = byDay((day) => counts[day][i]!) })
  return { routes, hours, stops }
}
