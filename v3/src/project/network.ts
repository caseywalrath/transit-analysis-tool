// Drawn transit routes as what runs on a day, ready for the worker. A feed's are made there, since only the worker holds feeds.
import { startsOf, type DrawnPattern } from '../engines/gtfs/drawn.ts'
import type { DrawnPart } from '../engines/gtfs/network.ts'
import { leastOf, oftenOf, togetherOf } from '../engines/often.ts'
import { FT_PER_MI, lengthMi } from '../engines/paths.ts'
import { bandsOn, tripsOn, type Band } from '../engines/schedule.ts'
import type { StreetRun } from '../engines/sharedStreets.ts'
import { along } from '../engines/stopPlacing.ts'
import { everyAt, type TransitLine } from '../engines/transitLines.ts'
import { patternsOf, runMinutesOf, scheduleOf, stopsOf, tripPath } from './transit.ts'
import type { DayType, LngLat, Mode, Pattern, Project, Study, TransitRoute } from './types.ts'

/** When each part of the day starts, in minutes. */
export const partsOf = ({ dayParts }: Pick<Study, 'dayParts'>): number[] => dayParts.map(({ from }) => from)

/** What each of its patterns runs on a day. `timed` is for comparing them with those of other transit routes. */
export const linesOf = (project: Pick<Project, 'features'>, route: TransitRoute, day: DayType, timed = false): TransitLine[] =>
  route.directions.flatMap(({ id, patterns }) => patterns.map((pattern): TransitLine => {
    const line = { route: route.id, way: String(id), stops: stopsOf(project, pattern), bands: bandsOn(scheduleOf(route, pattern), day) }
    if ((patterns.length === 1 && !timed) || !line.bands.length) return line
    const { runMinutes, miles, stops } = patternOut(project, route, id, pattern, [])
    return { ...line, stops: stops.map((stop) => stop.id), after: stops.map(({ mi }) => (miles > 0 ? (mi / miles) * runMinutes : 0)) }
  }))
/** Minutes between trips where they are most frequent. Null on a day without trips. */
export function everyOf(project: Pick<Project, 'features' | 'study'>, route: TransitRoute, day: DayType): number | null {
  const lines = linesOf(project, route, day)
  const found = [...everyAt(lines, partsOf(project.study)).values()]
  // Without stops there is only the frequency of each pattern.
  return leastOf(found.length ? found : lines.flatMap(({ bands }) => oftenOf(bands) ?? []))
}

/** When it runs, in the direction with the most trips. */
export function hoursOf(project: Pick<Project, 'features' | 'study'>, route: TransitRoute, day: DayType): readonly Band[] {
  const ways = route.directions.map(({ patterns }) => patterns.map((pattern) => ({ bands: bandsOn(scheduleOf(route, pattern), day) })).filter(({ bands }) => tripsOn(bands)))
  const tripsIn = (way: { bands: readonly Band[] }[]) => way.reduce((sum, { bands }) => sum + tripsOn(bands), 0)
  const most = ways.reduce((best, one) => (tripsIn(one) > tripsIn(best) ? one : best))
  return most.length ? togetherOf(most, partsOf(project.study)) : []
}

/** One pattern with where along its path each stop is, for making trips. Only the bands of `days` are filled in. */
export function patternOut(project: Pick<Project, 'features'>, route: TransitRoute, way: number, pattern: Pattern, days: readonly DayType[]): DrawnPattern & { path: readonly LngLat[] } {
  const path = tripPath(project, pattern)
  const schedule = scheduleOf(route, pattern)
  const on = (day: DayType) => (days.includes(day) ? bandsOn(schedule, day) : [])
  return {
    id: pattern.id, directionId: String(way), path, bands: { weekday: on('weekday'), saturday: on('saturday'), sunday: on('sunday') },
    runMinutes: runMinutesOf(project, route, pattern), miles: lengthMi(path),
    stops: stopsOf(project, pattern).flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, mi: along(path, point.at).along / FT_PER_MI }] : [] }),
  }
}
export const drawnParts = (project: Pick<Project, 'features'>, routes: readonly TransitRoute[], day: DayType): DrawnPart[] => routes.map((route) => {
  const patterns = route.directions.flatMap(({ id: way, patterns: own }) => own.map((pattern) => {
    const { path: _, ...part } = patternOut(project, route, way, pattern, [day])
    return part
  }))
  const ids = [...new Set(patterns.flatMap(({ stops }) => stops.map(({ id }) => id)))]
  return { id: route.id, patterns, stops: ids.flatMap((id) => { const point = project.features[id]; return point?.type === 'point' ? [{ id, name: point.name, at: point.at }] : [] }) }
})
/** Buses share a street, and a train under it does not. */
export const streetOf = (mode: Mode): string => (mode === 'brt' ? 'bus' : mode)
/** What each of its patterns runs along on a day. */
export const runsOf = (project: Pick<Project, 'features'>, route: TransitRoute, day: DayType): StreetRun[] => route.directions.flatMap(({ id: way, patterns }) => patterns.flatMap((pattern): StreetRun[] => {
  const { path, bands, runMinutes } = patternOut(project, route, way, pattern, [day])
  return path.length > 1 && tripsOn(bands[day]) ? [{ route: route.id, way: String(way), kind: streetOf(route.mode), path, starts: startsOf(bands[day]), minutes: runMinutes }] : []
}))
/** Whether it has a stop anywhere. */
export const hasStops = (route: TransitRoute): boolean => patternsOf(route).some(({ stopIds }) => stopIds.length > 0)
