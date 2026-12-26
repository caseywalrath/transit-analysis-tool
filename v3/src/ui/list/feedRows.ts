// The transit routes of a feed and the named places of a layer from OpenStreetMap, as rows under it.
import { openedFeed, routeShown, titleOf } from '../../feeds.ts'
import { namedPlaces } from '../../layerData.ts'
import type { FeedRouteItem, PlaceItem, Row, Section } from '../../project/list.ts'
import { itemOf, kindOf } from '../../project/items.ts'
import { layerLook } from '../../project/looks.ts'
import { feedKey, isFeed, isShapes, replacedIn, routeKey, type FeedLayer, type ShapesLayer } from '../../project/routes.ts'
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

const BETWEEN = '|'
const placeRows = new WeakMap<ShapesLayer, { from: unknown; rows: Row[] }>()
function placesOf(layer: ShapesLayer): Row[] {
  const from = namedPlaces(layer) ?? []
  const last = placeRows.get(layer)
  if (last?.from === from) return last.rows
  const hidden = new Set(layer.source.hiddenPlaces)
  const { color } = layerLook(layer)
  const rows = from.map(({ name, shapes, isLine }): Row => {
    const id = layer.id + BETWEEN + name
    return { id, kind: 'place', item: { id, name, shapes, isLine, color, hidden: hidden.has(name) } satisfies PlaceItem }
  })
  placeRows.set(layer, { from, rows })
  return rows
}

/** The sections, with the parts of every layer that has some and is open as its members. */
export const withParts = (project: Project, sections: readonly Section[]): Section[] =>
  sections.map(({ id, rows }) => ({
    id,
    rows: rows.map((row) => {
      const layer = project.layers[row.id]
      if (isFeed(layer)) return openedFeed(layer) ? { ...row, members: rowsOf(project, layer) } : row
      const members = isShapes(layer) ? placesOf(layer) : []
      return members.length ? { ...row, members } : row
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

/** The named places whose name contains the text. */
export function searchParts(project: Project, text: string): Row[] {
  const wanted = text.trim().toLowerCase()
  if (!wanted) return []
  const found = project.order.flatMap((id) => { const layer = project.layers[id]; return isShapes(layer) ? placesOf(layer) : [] }).filter(({ item }) => item.name.toLowerCase().includes(wanted))
  const starts = ({ item }: Row) => item.name.toLowerCase().startsWith(wanted)
  return [...found.filter(starts), ...found.filter((row) => !starts(row))]
}

/** The row of something in the project, or of a transit route in one of its open feeds, by its id. Null when it is not here. */
export function rowOf(project: Project, id: string): Row | null {
  const [kind, item] = [kindOf(project, id), itemOf(project, id)]
  if (kind && item) return { id, kind, item }
  const layer = project.layers[feedKey(id)?.layerId ?? '']
  return isFeed(layer) ? rowsOf(project, layer).find((row) => row.id === id) ?? null : null
}

/** How to select a part: its layer, and its shapes there. */
export function placeOf(project: Project, key: string): { layer: FeedLayer | ShapesLayer; part: string; shapes: readonly number[] } | null {
  const inFeed = feedKey(key)
  const feed = inFeed ? project.layers[inFeed.layerId] : undefined
  const shape = inFeed && isFeed(feed) ? openedFeed(feed)?.routeAt.get(inFeed.id) : undefined
  if (isFeed(feed) && shape !== undefined) return { layer: feed, part: inFeed!.id, shapes: [shape] }
  const at = key.indexOf(BETWEEN)
  const layer = at < 0 ? undefined : project.layers[key.slice(0, at)]
  const part = key.slice(at + 1)
  const found = isShapes(layer) ? namedPlaces(layer)?.find(({ name }) => name === part) : undefined
  return isShapes(layer) && found ? { layer, part, shapes: found.shapes } : null
}
/** The keys of the parts of a layer that are chosen: those with any of the shapes. */
export function partsChosen(project: Project, layerId: string, shapes: readonly number[]): string[] {
  const layer = project.layers[layerId]
  if (!shapes.length) return []
  if (isFeed(layer)) return shapes.flatMap((at) => { const route = openedFeed(layer)?.routes[at]; return route ? [routeKey(layerId, route.id)] : [] })
  const chosen = new Set(shapes)
  return isShapes(layer) ? placesOf(layer).filter(({ item }) => (item as PlaceItem).shapes.some((shape) => chosen.has(shape))).map(({ id }) => id) : []
}
