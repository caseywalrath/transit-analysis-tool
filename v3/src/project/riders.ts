// Riders someone counted: average boardings on each type of day, kept with a transit route or stop.
import { DAY_TYPES } from '../engines/schedule.ts'
import { feedKey, isFeed, routeKey } from './routes.ts'
import type { DayType, FeedSource, Project, Riders, RouteCostFigures, RouteKey, StopKey } from './types.ts'

export function ridersOf({ layers, transitRoutes, features }: Project, key: RouteKey | StopKey): Riders | undefined {
  const inFeed = feedKey(key)
  if (inFeed) {
    const layer = layers[inFeed.layerId]
    return isFeed(layer) ? layer.source.riders?.[inFeed.kind === 'route' ? 'routes' : 'stops'][inFeed.id] : undefined
  }
  const feature = features[key]
  return transitRoutes[key]?.riders ?? (feature?.type === 'point' ? feature.riders : undefined)
}

/** The boardings at some stops on a day, by every transit route there, and at how many of the stops someone counted. Null without any. */
export function boardingsAt(project: Project, stops: readonly StopKey[], day: DayType): { boardings: number; counted: number } | null {
  const counts = stops.flatMap((key) => ridersOf(project, key)?.[day] ?? [])
  return counts.length ? { boardings: counts.reduce((sum, one) => sum + one, 0), counted: counts.length } : null
}

/** Every transit route with a weekday count. */
export const countedIn = ({ layers, transitRoutes }: Project): RouteKey[] => [
  ...Object.values(transitRoutes).flatMap(({ id, riders }) => (riders?.weekday === undefined ? [] : [id])),
  ...Object.values(layers).flatMap((layer) => (isFeed(layer) ? Object.entries(layer.source.riders?.routes ?? {}).flatMap(([id, { weekday }]) => (weekday === undefined ? [] : [routeKey(layer.id, id)])) : [])),
].sort()

/** Null takes the count of a day away. Those of a feed are kept with its layer, since what is in the feed never changes. */
export function setRiders(draft: Project, key: RouteKey | StopKey, day: DayType, value: number | null): void {
  const { [day]: _, ...others } = ridersOf(draft, key) ?? {}
  const next: Riders = value === null ? others : { ...others, [day]: value }
  const has = Object.keys(next).length > 0
  const inFeed = feedKey(key)
  if (!inFeed) {
    const thing = draft.transitRoutes[key] ?? draft.features[key]
    if (!thing || ('type' in thing && thing.type !== 'point')) return
    if (has) thing.riders = next
    else delete thing.riders
    return
  }
  const source = draft.layers[inFeed.layerId]?.source as FeedSource | undefined
  if (source?.kind !== 'feed') return
  const all = source.riders ?? { routes: {}, stops: {} }
  const own = all[inFeed.kind === 'route' ? 'routes' : 'stops']
  if (has) own[inFeed.id] = next
  else delete own[inFeed.id]
  if (Object.keys(all.routes).length || Object.keys(all.stops).length) source.riders = all
  else delete source.riders
}

/** What the days with a count add up to in a year. */
export interface Ridden { riders: number; hours: number; trips: number; cost: number }
export function riddenOn({ days }: RouteCostFigures, riders: Riders | undefined, dayCounts: Record<DayType, number>): Ridden | null {
  const found: Ridden = { riders: 0, hours: 0, trips: 0, cost: 0 }
  let isCounted = false
  for (const day of DAY_TYPES) {
    const [figures, count] = [days[day], riders?.[day]]
    if (!figures || count === undefined) continue
    isCounted = true
    found.riders += count * dayCounts[day]
    for (const key of ['hours', 'trips', 'cost'] as const) found[key] += figures[key] * dayCounts[day]
  }
  return isCounted ? found : null
}
/** All boardings of the transit routes with counts, and all that those take. */
export function riddenInAll(routes: readonly (Ridden | null)[]): Ridden | null {
  const known = routes.filter((one) => one !== null)
  const sum = (key: keyof Ridden) => known.reduce((total, one) => total + one[key], 0)
  return known.length ? { riders: sum('riders'), hours: sum('hours'), trips: sum('trips'), cost: sum('cost') } : null
}
