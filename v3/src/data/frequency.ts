// The streets that transit routes run along, by how often something comes, those of all of them taken together. Runs in the worker.
import { everyIn, partsAsHours, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { simplify } from '../engines/paths.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { milesByHour, streetService, type Ridden, type StreetRun } from '../engines/sharedStreets.ts'
import { modeOfType } from '../project/modes.ts'
import { streetOf } from '../project/network.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, Frequencies, LngLat, NetworkCost, Parts, RouteKey, RouteService, ServiceMeasure, StreetTrips } from '../project/types.ts'
import { answering, isBoth, type Both } from './answering.ts'
import { networkCost, type CostQuestion } from './costs.ts'
import type { Tools } from './near.ts'
import { peopleNear, type PeopleAsked } from './serviceNear.ts'
import { openParts } from './transit.ts'

export interface FrequencyQuestion extends ServiceMeasure {
  drawn: StreetRun[]
  feeds: FeedPart[]
  day: DayType
  /** When each part of the day starts, in minutes. */
  parts: number[]
  /** Otherwise the best of them. */
  hours: Hours | null
  /** What the trips take, for revenue hours. Its rates are not used. */
  cost: CostQuestion
  /** Leaves out what is outside. */
  area: Parts | null
  /** Who is near is only counted when asked. */
  people?: PeopleAsked
}

const DETAIL_FT = 10
const place = ([lng, lat]: LngLat): LngLat => [Math.round(lng * 1e5) / 1e5, Math.round(lat * 1e5) / 1e5]
async function runsOf({ drawn, feeds, day, metric }: FrequencyQuestion, pause: Tools['pause']): Promise<StreetRun[]> {
  const runs = [...drawn]
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) {
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    for (const id of routeIds) {
      await pause()
      const kind = streetOf(modeOfType(field(feed.routes.get(id)!, 'route_type')))
      waysIn(feed, id, metric === 'days' ? dates : only).forEach((ways, way) => ways.forEach((one) => {
        const days = metric === 'days' ? DAY_TYPES.filter((type) => one.days[type].length) : undefined
        const trips = days ? days.flatMap((type) => one.days[type]) : one.days[day]
        const minutes = trips.reduce((sum, { start, end }) => sum + end - start, 0) / Math.max(1, trips.length) / 60
        runs.push({ route: routeKey(layerId, id), way: String(way), kind, path: simplify(wayPath(feed, one), DETAIL_FT), starts: trips.map(({ start }) => start / 60), minutes, end: trips.reduce((last, { end }) => Math.max(last, end), 0) / 60, ...(days && { days }) })
      }))
    }
  }
  return runs
}
const whole = (value: number, digits = 2) => Number(value.toFixed(digits))
/** Each transit route by itself on one day, from the first stop of its trips. As often as both directions are on average. */
function routesOf(runs: readonly StreetRun[], all: readonly Ridden[], { hours, parts, day }: FrequencyQuestion, cost: NetworkCost): RouteService[] {
  const byRoute = new Map<RouteKey, Map<string, number[]>>()
  const ends = new Map<RouteKey, number>()
  for (const { route, way, starts, minutes, end } of runs) {
    if (starts.length) ends.set(route, Math.max(ends.get(route) ?? 0, end ?? Math.max(...starts) + minutes))
    const ways = byRoute.get(route) ?? new Map<string, number[]>()
    byRoute.set(route, ways.set(way, [...(ways.get(way) ?? []), ...starts]))
  }
  const windows = hours ? [hours] : partsAsHours(parts)
  const miles = new Map(all.map((one) => [one.route, one.miles]))
  return [...byRoute].flatMap(([id, ways]): RouteService[] => {
    const starts = [...ways.values()].flat()
    if (!starts.length) return []
    const often = windows.flatMap((window) => { const each = [...ways.values()].flatMap((times) => everyIn(times, window) ?? []); return each.length ? [each.reduce((sum, one) => sum + one, 0) / each.length] : [] })
    return [{ id, every: often.length ? Math.round(Math.min(...often)) : null, first: Math.round(Math.min(...starts)), last: Math.round(Math.max(...starts)), end: Math.round(ends.get(id)!), trips: starts.length, hours: cost.routes[id]?.days[day]?.hours ?? null, miles: whole(miles.get(id) ?? 0, 1) }]
  })
}
/** The revenue hours of each transit route, layover and all, by how much of the time of its trips is along each street. */
function tripsBy(all: readonly Ridden[], day: DayType, cost: NetworkCost): (some: readonly Ridden[]) => StreetTrips {
  const perMinute = new Map(all.map(({ route, minutes }) => { const hours = cost.routes[route]?.days[day]?.hours ?? 0; return [route, minutes > 0 ? hours / minutes : 0] }))
  return (some) => ({ hours: whole(some.reduce((sum, { route, minutes }) => sum + minutes * perMinute.get(route)!, 0)), miles: whole(some.reduce((sum, { miles }) => sum + miles, 0)) })
}

/** Two networks are worked out as one, so that both are on the same streets. */
export const frequency = answering(async (question: FrequencyQuestion | Both<FrequencyQuestion>, pause): Promise<Frequencies> => {
  const { proposed, existing } = isBoth(question) ? question : { proposed: question, existing: null }
  const { hours, parts, metric, target, area, day } = proposed
  const [now, before] = [await runsOf(proposed, pause), existing ? (await runsOf(existing, pause)).map((run) => ({ ...run, isBefore: true })) : []]
  const allDay = metric === 'standard' || metric === 'frequency' ? undefined : metric
  const { streets: found, ridden, idle, all } = await streetService([...now, ...before], hours ? [hours] : partsAsHours(parts), pause, { ...(allDay && { metric: allDay }), compare: !!existing, within: area })
  const streets = found.map(({ miles, paths, ...street }) => ({ ...street, miles: Number(miles.toFixed(2)), paths: paths.map((path) => path.map(place)) }))
  const measure: ServiceMeasure = { ...(metric && { metric }), ...(metric === 'standard' && target && { target }) }

  const cost = await networkCost(proposed.cost, pause)
  const oldCost = existing && await networkCost(existing.cost, pause)
  const of = (some: readonly Ridden[], isOld: boolean) => some.filter(({ isBefore }) => isBefore === isOld)
  // Days of service are about the trips of three days, which have no hours in common.
  const isOneDay = metric !== 'days'
  const [tripsNow, tripsOld] = [tripsBy(of(all, false), day, cost), oldCost && tripsBy(of(all, true), day, oldCost)]
  const onDay = async (own: FrequencyQuestion, runs: StreetRun[]) => (isOneDay ? runs : runsOf({ ...own, drawn: own.drawn.filter(({ days }) => days?.includes(day)), metric: 'frequency' }, pause))
  const milesOf = async (runs: StreetRun[], isOld: boolean) => (isOneDay ? of(all, isOld) : (await streetService(runs, [], pause, { metric: 'trips' })).all)
  const [runsNow, runsOld] = [await onDay(proposed, now), existing && await onDay(existing, before)]
  const counted = proposed.people && await peopleNear(proposed.people, streets, measure, area, false, pause)
  const people = counted?.people
  const oldPeople = people && 'near' in people && existing?.people ? (await peopleNear(existing.people, streets, measure, area, true, pause)).people : null
  return {
    ...measure,
    streets: isOneDay ? streets.map((street, i) => ({ ...street, trips: tripsNow(of(ridden[i]!, false)), ...(tripsOld && { oldTrips: tripsOld(of(ridden[i]!, true)) }) })) : streets,
    ...(isOneDay && { idle: tripsNow(of(idle, false)), ...(tripsOld && { oldIdle: tripsOld(of(idle, true)) }) }),
    routes: routesOf(runsNow, await milesOf(runsNow, false), proposed, cost),
    ...(existing && { oldRoutes: routesOf(runsOld!, await milesOf(runsOld!, true), existing, oldCost!) }),
    ...((metric ?? 'frequency') === 'frequency' && { byHour: (await milesByHour(now, pause, area)).map((some) => some.map((miles) => whole(miles, 1))) }),
    ...(people && { people: 'near' in people && oldPeople ? ('near' in oldPeople ? { ...people, before: oldPeople.near } : oldPeople) : people }),
    ...(counted?.measured && { streetsFrom: counted.measured.streetsFrom, ...(counted.measured.far.length > 0 && { far: counted.measured.far }) }),
  }
})
