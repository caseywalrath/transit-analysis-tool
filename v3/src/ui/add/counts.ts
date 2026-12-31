// Boardings from a file, given to the transit routes and stops of the project.
import { agencyName, matchCounts, reviewCounts, type Countable, type CountProblem, type CountReview, type CountRow, type CountTable } from '../../engines/riderCounts.ts'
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

/** Load before deciding whether an agency is unique. The panel checks for cancellation after this wait. */
export async function loadCountFeeds(): Promise<void> {
  await Promise.all(feedsIn(store.get()).map(({ source }) => readFeed(source.fileId).catch(() => null)))
}

function targets({ agency, otherAgencies = [] }: Pick<CountReview, 'agency' | 'otherAgencies'> = {}) {
  const project = store.get()
  const drawn: Countable[] = [
    ...Object.values(project.transitRoutes).map((route): Countable => ({ key: route.id, kind: 'route', names: [route.number, route.name, titleOf(route)] })),
    ...Object.values(project.features).flatMap((feature): Countable[] => (feature.type === 'point' && feature.role === 'stop' ? [{ key: feature.id, kind: 'stop', names: [feature.stopCode ?? '', feature.name] }] : [])),
  ]
  const layers = feedsIn(project)
  const agencies = layers.flatMap((layer) => openedFeed(layer)?.agencyNames ?? [])
  const others = new Set(otherAgencies.map(agencyName))
  const isMeant = (layer: (typeof layers)[number]) => {
    const names = (openedFeed(layer)?.agencyNames ?? []).map(agencyName)
    return agency ? names.includes(agencyName(agency)) : !names.length || names.some((name) => !others.has(name))
  }
  const feeds = layers.filter(isMeant).map((layer): Countable[] => {
    const feed = openedFeed(layer)
    return [
      ...(feed?.routes ?? []).map((route): Countable => ({ key: routeKey(layer.id, route.id), kind: 'route', names: [route.number, route.id, route.name, titleOf(route)] })),
      ...(feed?.stops ?? []).map(({ id, code, name }): Countable => ({ key: stopKey(layer.id, id), kind: 'stop', names: [code, id, name] })),
    ]
  })
  return { drawn, feeds, agencies }
}

export function reviewFile(source: CountTable, answers?: Map<string, string>): CountReview {
  const { drawn, feeds, agencies } = targets()
  return reviewCounts(source, agencies, answers, drawn, feeds)
}

/** Unmatched names, null if nothing matched, or a conflict that prevents the whole edit. */
export async function addCounts(rows: CountRow[]): Promise<string[] | CountProblem | null> {
  const project = store.get()
  await loadCountFeeds()
  if (store.get().id !== project.id) return null
  return applyCounts([reviewFile({ rows, fields: [] })])
}

/** Match each file against its own agency. Check the whole selection before writing any counts. */
export function applyCounts(reviews: CountReview[]): string[] | CountProblem | null {
  const project = store.get()
  const riders = new Map<string, CountRow['riders']>()
  const missed: string[] = []
  for (const review of reviews) {
    if (review.problem) return review.problem
    if (!review.rows.length) return null
    const { drawn, feeds } = targets(review)
    const match = matchCounts(review.rows, drawn, feeds)
    if (match.problem) return match.problem
    missed.push(...match.missed)
    for (const [key, counts] of match.riders) {
      const previous = riders.get(key)
      if (previous && DAY_TYPES.some((day) => previous[day] !== undefined && counts[day] !== undefined && (previous[day] || counts[day]))) {
        const target = [...drawn, ...feeds.flat()].find((thing) => thing.key === key)
        return { problem: 'duplicateCounts', rows: [target?.names.find(Boolean) ?? key] }
      }
      riders.set(key, { ...previous, ...counts })
    }
  }
  if (!riders.size) return null
  store.edit('Add riders', (draft) => {
    for (const [key, counted] of riders) for (const day of DAY_TYPES) if (counted[day] !== undefined) setRiders(draft, key, day, counted[day])
  })
  // The table is where they all show.
  const keys = [...riders.keys()]
  const route = keys.find((key) => project.transitRoutes[key] || feedKey(key)?.kind === 'route')
  const layerId = feedKey(route ?? keys[0]!)?.layerId
  select(layerId ? [layerId] : keys.filter((key) => !feedKey(key)))
  view.set({ tableOpen: true, feedPart: route ? 'routes' : 'stops', tableColumn: 'weekdayRiders' })
  return missed
}
