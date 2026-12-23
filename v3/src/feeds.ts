// Open transit feeds, as the page knows them: read once in the background, and shared by the map, the list, the panels and the table.
import type { Feature, FeatureCollection } from 'geojson'
import type { FeedDrawing, FeedRoute, FeedStop } from './data/feeds.ts'
import type { FeedFigures } from './engines/gtfs/figures.ts'
import { layerLook } from './project/looks.ts'
import { partsOf } from './project/network.ts'
import { chosenRoutes, feedKey, isFeed, replacedIn, routeKey, stopKey, type FeedLayer } from './project/routes.ts'
import type { Id, Layer, LngLat, Mode, Project, Riders, RouteChoice, RouteKey, StopKey } from './project/types.ts'
import { createStore } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export interface OpenedFeed extends FeedDrawing {
  /** Its transit routes, then its stops. A shape's place here is how the map and the selection name it. */
  shapes: FeatureCollection
  routeAt: ReadonlyMap<string, number>
  stopAt: ReadonlyMap<string, number>
}
interface Feeds {
  /** By file. Null when it cannot be read. */
  opened: Readonly<Record<Id, OpenedFeed | null>>
  /** The latest of each feed, which may still be for other dates. */
  figures: Readonly<Record<Id, { asked: string; found: FeedFigures | null }>>
  /** By file. Something went wrong on the way, so it may work the next time. */
  failed: Readonly<Record<Id, boolean>>
}
export const feeds = createStore<Feeds>({ opened: {}, figures: {}, failed: {} })
const reading = new Map<Id, Promise<OpenedFeed | null>>()
const setFailed = (fileId: Id, failed: boolean) => { if (!!feeds.get().failed[fileId] !== failed) feeds.set({ failed: { ...feeds.get().failed, [fileId]: failed } }) }

/** Null when the file is missing or cannot be read. */
export function readFeed(fileId: Id, options: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<OpenedFeed | null> {
  let one = reading.get(fileId)
  if (!one) {
    setFailed(fileId, false)
    one = run('readFeed', { fileId }, options).then((drawing) => {
      const feed = drawing && openedFrom(drawing)
      feeds.set({ opened: { ...feeds.get().opened, [fileId]: feed } })
      // A missing file may still come with a project file.
      if (!feed) reading.delete(fileId)
      return feed
    })
    reading.set(fileId, one)
    one.catch((error: unknown) => {
      reading.delete(fileId)
      if (!isCanceled(error)) setFailed(fileId, true)
    })
  }
  return one
}
function openedFrom(drawing: FeedDrawing): OpenedFeed {
  const { routes, stops } = drawing
  const shapes: Feature[] = [
    ...routes.map(({ id, color, paths }): Feature => ({ type: 'Feature', properties: { kind: 'route', id, ...(color && { color }) }, geometry: { type: 'MultiLineString', coordinates: paths } })),
    ...stops.map(({ id, at }): Feature => ({ type: 'Feature', properties: { kind: 'stop', id }, geometry: { type: 'Point', coordinates: at } })),
  ]
  return {
    ...drawing, shapes: { type: 'FeatureCollection', features: shapes },
    routeAt: new Map(routes.map(({ id }, i) => [id, i])), stopAt: new Map(stops.map(({ id }, i) => [id, routes.length + i])),
  }
}
/** Undefined until it has been read. */
export const openedFeed = ({ source: { fileId } }: Pick<Layer, 'source'>): OpenedFeed | null | undefined => feeds.get().opened[fileId]

/** What a shape of a feed is. */
export function thingAt(feed: OpenedFeed, shape: number): { kind: 'route'; route: FeedRoute } | { kind: 'stop'; stop: FeedStop } | null {
  const route = feed.routes[shape]
  if (route) return { kind: 'route', route }
  const stop = feed.stops[shape - feed.routes.length]
  return stop ? { kind: 'stop', stop } : null
}

/** The dates and parts of the day last asked about, by file. */
const wanted = new Map<Id, string>()
/** Asks for the figures of a feed on its dates, if they are not known. */
export async function askFigures({ study }: Pick<Project, 'study'>, { source: { fileId, dates } }: FeedLayer): Promise<void> {
  const parts = partsOf(study)
  const layoverPercent = study.cost.layover.percent
  const asked = JSON.stringify([dates, parts, layoverPercent])
  wanted.set(fileId, asked)
  if (feeds.get().figures[fileId]?.asked === asked) return
  setFailed(fileId, false)
  try {
    const found = await run('feedFigures', { fileId, dates, parts, layoverPercent }, { slot: `feedFigures:${fileId}` })
    // The dates may have changed back meanwhile.
    if (wanted.get(fileId) === asked) feeds.set({ figures: { ...feeds.get().figures, [fileId]: { asked, found } } })
  } catch (error) {
    if (isCanceled(error)) return
    setFailed(fileId, true)
    throw error
  }
}
/** Tries again after a failure. */
export async function retryFeed(project: Pick<Project, 'study'>, layer: FeedLayer): Promise<void> {
  if (await readFeed(layer.source.fileId)) await askFigures(project, layer)
}

/** What is not on the map: transit routes that are hidden or replaced, and stops that no other serves. */
export function leftOut(project: Pick<Project, 'transitRoutes'>, layer: FeedLayer): { routes: string[]; stops: string[] } {
  const routes = [...new Set([...layer.source.hiddenRouteIds ?? [], ...replacedIn(project, layer.id)])]
  const feed = openedFeed(layer)
  if (!feed || !routes.length) return { routes, stops: [] }
  const out = new Set(routes.map((id) => feed.routeAt.get(id)))
  return { routes, stops: feed.stops.filter((stop) => stop.routes.every((at) => out.has(at))).map(({ id }) => id) }
}

export interface RouteShown { key: RouteKey; number: string; name: string; mode: Mode; color: string; riders: Riders | undefined }
/** A transit route by its key, drawn or in a feed. Null for one in a feed that is not open yet. */
export function routeShown(project: Project, key: RouteKey): RouteShown | null {
  const inFeed = feedKey(key)
  if (!inFeed) {
    const route = project.transitRoutes[key]
    return route ? { key, number: route.number, name: route.name, mode: route.mode, color: route.color, riders: route.riders } : null
  }
  const layer = project.layers[inFeed.layerId]
  const feed = isFeed(layer) && openedFeed(layer)
  const route = feed && feed.routes[feed.routeAt.get(inFeed.id) ?? -1]
  return route && isFeed(layer) ? { key, number: route.number, name: route.name, mode: route.mode, color: route.color ?? layerLook(layer).color, riders: layer.source.riders?.routes[inFeed.id] } : null
}
export const titleOf = ({ number, name }: Pick<RouteShown, 'number' | 'name'>): string => [number, name].filter(Boolean).join(' ')

export interface StopShown { key: StopKey; name: string; code: string; at: LngLat; riders: Riders | undefined }
export function stopShown(project: Project, key: StopKey): StopShown | null {
  const inFeed = feedKey(key)
  if (!inFeed) {
    const point = project.features[key]
    return point?.type === 'point' ? { key, name: point.name, code: point.stopCode ?? '', at: point.at, riders: point.riders } : null
  }
  const layer = project.layers[inFeed.layerId]
  const feed = isFeed(layer) && openedFeed(layer)
  const stop = feed && feed.stops[(feed.stopAt.get(inFeed.id) ?? -1) - feed.routes.length]
  return stop && isFeed(layer) ? { key, name: stop.name, code: stop.code, at: stop.at, riders: layer.source.riders?.stops[inFeed.id] } : null
}
/** What is chosen, by key. Shapes of a feed stand for themselves, and a feed for all of its transit routes. */
export function keysChosen({ layers }: Pick<Project, 'layers'>, selected: readonly Id[], shapes: readonly number[]): string[] {
  return selected.flatMap((id) => {
    const layer = layers[id]
    const feed = isFeed(layer) && openedFeed(layer)
    if (!feed) return [id]
    if (!shapes.length) return feed.routes.map((route) => routeKey(id, route.id))
    return shapes.flatMap((at) => { const thing = thingAt(feed, at); return !thing ? [] : thing.kind === 'route' ? [routeKey(id, thing.route.id)] : [stopKey(id, thing.stop.id)] })
  })
}
/** Every transit route that is meant, in the order of the list. Those of a feed that is not open yet are left out. */
export function routesMeant(project: Project, routes: RouteChoice): RouteShown[] {
  const { drawn, feeds: parts } = chosenRoutes(project, routes)
  const keys = [...drawn.map(({ id }) => id), ...parts.flatMap(({ layerId, only, without }) => {
    const feed = openedFeed(project.layers[layerId]!)
    const [some, out] = [only && new Set(only), new Set(without)]
    return feed ? feed.routes.flatMap(({ id }) => ((!some || some.has(id)) && !out.has(id) ? [routeKey(layerId, id)] : [])) : []
  })]
  return keys.flatMap((key) => routeShown(project, key) ?? [])
}
/** The transit routes of a feed that stop somewhere. */
export const routesAtStop = (layer: FeedLayer, feed: OpenedFeed, { routes }: FeedStop): RouteKey[] => routes.map((at) => routeKey(layer.id, feed.routes[at]!.id))
