// The transit routes of a feed, as rows under it.
import { openedFeed, routeShown, titleOf } from '../../feeds.ts'
import type { FeedRouteItem, Row, Section } from '../../project/list.ts'
import { feedKey, isFeed, replacedIn, routeKey, type FeedLayer } from '../../project/routes.ts'
import type { Project } from '../../project/types.ts'

function itemsOf(project: Project, layer: FeedLayer): FeedRouteItem[] {
  const replaced = new Set(replacedIn(project, layer.id))
  const hidden = new Set(layer.source.hiddenRouteIds)
  return (openedFeed(layer)?.routes ?? []).map(({ id }) => {
    const key = routeKey(layer.id, id)
    const { number, name, color } = routeShown(project, key)!
    return { id: key, name, number, color, hidden: hidden.has(id), isReplaced: replaced.has(id) }
  })
}
const known = new WeakMap<FeedLayer, { from: unknown[]; rows: Row[] }>()
/** The same rows until something about them changes, so that they are not drawn again. */
function rowsOf(project: Project, layer: FeedLayer): Row[] {
  const from = [openedFeed(layer), project.transitRoutes]
  const last = known.get(layer)
  if (last && from.every((one, i) => one === last.from[i])) return last.rows
  const rows = itemsOf(project, layer).map((item): Row => ({ id: item.id, kind: 'feedRoute', item }))
  known.set(layer, { from, rows })
  return rows
}

/** The sections, with the transit routes of every feed that is open as its members. */
export const withFeedRoutes = (project: Project, sections: readonly Section[]): Section[] =>
  sections.map(({ id, rows }) => ({
    id,
    rows: rows.map((row) => {
      const layer = project.layers[row.id]
      return isFeed(layer) && openedFeed(layer) ? { ...row, members: rowsOf(project, layer) } : row
    }),
  }))

/** The transit routes of feeds whose number or name contains the text, those that start with it first. */
export function searchFeeds(project: Project, layers: readonly FeedLayer[], text: string): Row[] {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return []
  const found = layers.flatMap((layer) => rowsOf(project, layer)).filter(({ item }) => titleOf(item as FeedRouteItem).toLowerCase().includes(wanted))
  const starts = ({ item }: Row) => [(item as FeedRouteItem).number, item.name].some((one) => one.toLowerCase().startsWith(wanted))
  return [...found.filter(starts), ...found.filter((row) => !starts(row))]
}

/** How to select one: its feed, and its place in it. */
export function placeOf(project: Project, key: string): { layer: FeedLayer; routeId: string; shape: number } | null {
  const inFeed = feedKey(key)
  const layer = inFeed ? project.layers[inFeed.layerId] : undefined
  const shape = inFeed && isFeed(layer) ? openedFeed(layer)?.routeAt.get(inFeed.id) : undefined
  return isFeed(layer) && shape !== undefined ? { layer, routeId: inFeed!.id, shape } : null
}
