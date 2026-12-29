// Boardings from a file, given to the transit routes and stops of the project.
import { matchCounts, type Countable, type CountProblem, type CountRow } from '../../engines/riderCounts.ts'
import { openedFeed, readFeed, titleOf } from '../../feeds.ts'
import { setRiders } from '../../project/riders.ts'
import { feedKey, feedsIn, routeKey, stopKey } from '../../project/routes.ts'
import { DAY_TYPES } from '../../engines/schedule.ts'
import { store } from '../../session.ts'
import { select, view } from '../../view.ts'

/** Opens the table where weekday riders are typed: of a feed, or of what is drawn. */
export function showCounts(): void {
  const project = store.get()
  const [feed] = feedsIn(project)
  select(feed ? [feed.id] : Object.keys(project.transitRoutes).slice(0, 1))
  view.set({ tableOpen: true, feedPart: 'routes', tableColumn: 'weekdayRiders' })
}

/** Unmatched names, null if nothing matched, or a conflict that prevents the whole edit. */
export async function addCounts(rows: readonly CountRow[]): Promise<string[] | CountProblem | null> {
  await Promise.all(feedsIn(store.get()).map(({ source }) => readFeed(source.fileId).catch(() => null)))
  const project = store.get()
  const drawn: Countable[] = [
    ...Object.values(project.transitRoutes).map((route): Countable => ({ key: route.id, kind: 'route', names: [route.number, route.name, titleOf(route)] })),
    ...Object.values(project.features).flatMap((feature): Countable[] => (feature.type === 'point' && feature.role === 'stop' ? [{ key: feature.id, kind: 'stop', names: [feature.stopCode ?? '', feature.name] }] : [])),
  ]
  const feeds = feedsIn(project).map((layer): Countable[] => {
    const feed = openedFeed(layer)
    return [
      ...(feed?.routes ?? []).map((route): Countable => ({ key: routeKey(layer.id, route.id), kind: 'route', names: [route.number, route.id, route.name, titleOf(route)] })),
      ...(feed?.stops ?? []).map(({ id, code, name }): Countable => ({ key: stopKey(layer.id, id), kind: 'stop', names: [code, id, name] })),
    ]
  })
  const { riders, missed, problem } = matchCounts(rows, drawn, feeds)
  if (problem) return problem
  if (!riders.size) return null
  store.edit('Add riders', (draft) => {
    for (const [key, counted] of riders) for (const day of DAY_TYPES) if (counted[day] !== undefined) setRiders(draft, key, day, counted[day])
  })
  // The table is where they all show.
  const keys = [...riders.keys()]
  const layerId = keys.map((key) => feedKey(key)?.layerId).find(Boolean)
  select(layerId ? [layerId] : keys)
  view.set({ tableOpen: true, feedPart: keys.some((key) => project.transitRoutes[key] || feedKey(key)?.kind === 'route') ? 'routes' : 'stops' })
  return missed
}
