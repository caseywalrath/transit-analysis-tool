// A drawn transit route's schedule as one timeline for all its directions, and what a change of it does to each pattern.
import { togetherOf } from '../engines/often.ts'
import { bandsOn, DAY_TYPES, tripsOn, type Band } from '../engines/schedule.ts'
import { averaged, spread } from '../engines/timeline.ts'
import { partsOf } from './network.ts'
import { patternsIn, runMinutesOf, scheduleOf, setSchedules, type Scope } from './transit.ts'
import type { DayType, Id, Pattern, Project, Schedule, TransitRoute } from './types.ts'

/** Its patterns each way: all of them, or the one at a position. */
const waysOf = ({ directions }: TransitRoute, pattern: Scope['pattern']): Pattern[][] =>
  directions.map(({ patterns }) => (pattern === null ? patterns : patterns.slice(pattern, pattern + 1))).filter((patterns) => patterns.length)

/** When it runs and how often, averaged over its directions. Frequencies are exact; they are shown to the minute. */
export function hoursOf({ study }: Pick<Project, 'study'>, route: TransitRoute, day: DayType, pattern: Scope['pattern'] = null): Band[] {
  return averaged(waysOf(route, pattern).map((patterns) => {
    const running = patterns.map((one) => ({ bands: bandsOn(scheduleOf(route, one), day) })).filter(({ bands }) => tripsOn(bands))
    return running.length ? togetherOf(running, partsOf(study)) : []
  }))
}
export function timelineOf(project: Pick<Project, 'study'>, route: TransitRoute, pattern: Scope['pattern']): Schedule {
  const [weekday, saturday, sunday] = DAY_TYPES.map((day) => hoursOf(project, route, day, pattern)) as [Band[], Band[], Band[]]
  const follows = waysOf(route, pattern).flat().every((one) => scheduleOf(route, one).sunday === 'saturday')
  return { weekday, saturday: saturday.length ? saturday : 'none', sunday: follows ? 'saturday' : sunday.length ? sunday : 'none' }
}

/** Changes days of the timeline. Each pattern keeps its part of the trips. */
export function setTimeline(draft: Project, routeId: Id, pattern: Scope['pattern'], change: Partial<Schedule>): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const ways = waysOf(route, pattern)
  for (const day of DAY_TYPES) {
    const next = change[day]
    if (next === undefined) continue
    const spreads = Array.isArray(next) && spread(ways.map((patterns) => patterns.map((one) => bandsOn(scheduleOf(route, one), day))), hoursOf(draft, route, day, pattern), next)
    const bands = new Map(spreads ? ways.flatMap((patterns, way) => patterns.map((one, i) => [one.id, spreads[way]![i]!] as const)) : [])
    setSchedules(route, ways.flat(), (schedule, { id }) => ({ ...schedule, [day]: spreads ? daily(day, bands.get(id)!) : next }))
  }
}
/** Each pattern's own day, so that a copy keeps what differs between them. */
export function copyDay(draft: Project, routeId: Id, pattern: Scope['pattern'], from: DayType, to: DayType): void {
  const route = draft.transitRoutes[routeId]
  if (route) setSchedules(route, waysOf(route, pattern).flat(), (schedule) => ({ ...schedule, [to]: daily(to, bandsOn(schedule, from)) }))
}
const daily = (day: DayType, bands: Band[]) => (day !== 'weekday' && !bands.length ? 'none' : bands)

/** What a trip takes, averaged over the directions in scope. */
export function runTimeOf(project: Pick<Project, 'features'>, route: TransitRoute, scope: Scope): number {
  const times = patternsIn(route, { ...scope, pattern: scope.pattern ?? 0 }).map((one) => runMinutesOf(project, route, one))
  return times.reduce((sum, minutes) => sum + minutes, 0) / Math.max(1, times.length)
}
/** Trips one way may take longer than the other. They then change by the same share. Null goes back to the time that follows from the speed. */
export function setRunTime(draft: Project, routeId: Id, scope: Scope, minutes: number | null): void {
  const route = draft.transitRoutes[routeId]
  if (!route) return
  const share = minutes ? minutes / runTimeOf(draft, route, scope) : 0
  const times = patternsIn(route, scope).map((one) => ({ one, now: runMinutesOf(draft, route, one) }))
  const isOne = scope.pattern !== null || route.directions.every(({ patterns }) => patterns.length < 2)
  const alike = isOne && times.every(({ now }) => Math.abs(now - times[0]!.now) < 0.05)
  for (const { one, now } of times) {
    if (!minutes) delete one.runMinutes
    else one.runMinutes = alike || !Number.isFinite(share) ? minutes : Math.max(0.1, Math.round(now * share * 1000) / 1000)
  }
}
