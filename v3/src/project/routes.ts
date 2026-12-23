// Transit routes and stops wherever they are from: drawn, or in a feed. Results name both by keys.
import type { FeedSource, Id, Layer, Project, RouteChoice, RouteKey, ShapesSource, StopKey, TransitRoute } from './types.ts'

export type FeedLayer = Layer & { source: FeedSource }
export const isFeed = (layer: Layer | undefined): layer is FeedLayer => layer?.source.kind === 'feed'
export type ShapesLayer = Layer & { source: ShapesSource }
export const isShapes = (layer: Layer | undefined): layer is ShapesLayer => layer?.source.kind === 'shapes'
/** In the order of the list. */
export const feedsIn = ({ layers, order }: Pick<Project, 'layers' | 'order'>): FeedLayer[] => order.flatMap((id) => (isFeed(layers[id]) ? [layers[id]] : []))

export const routeKey = (layerId: Id, routeId: string): RouteKey => `${layerId}/${routeId}`
export const stopKey = (layerId: Id, stopId: string): StopKey => `${layerId}#${stopId}`
export interface FeedKey { layerId: Id; kind: 'route' | 'stop'; id: string }
/** Null for the id of something drawn, which never holds a slash or a hash. */
export function feedKey(key: string): FeedKey | null {
  const at = key.search(/[/#]/)
  return at < 0 ? null : { layerId: key.slice(0, at), kind: key[at] === '/' ? 'route' : 'stop', id: key.slice(at + 1) }
}
/** Whether what a key names can still be there. What is in a feed never changes. */
export function isThere({ transitRoutes, features, layers }: Project, key: string, kind: FeedKey['kind']): boolean {
  const inFeed = feedKey(key)
  if (inFeed) return inFeed.kind === kind && isFeed(layers[inFeed.layerId])
  return kind === 'route' ? key in transitRoutes : features[key]?.type === 'point'
}

/** The transit routes of a feed that drawn ones stand in for. */
export const replacedIn = ({ transitRoutes }: Pick<Project, 'transitRoutes'>, layerId: Id): string[] =>
  Object.values(transitRoutes).flatMap(({ replaces }) => { const key = replaces ? feedKey(replaces) : null; return key?.layerId === layerId ? [key.id] : [] }).sort()

/** Some transit routes of one feed, as the worker is told about them. */
export interface FeedPart {
  layerId: Id
  fileId: Id
  dates: FeedSource['dates']
  /** Null for all but those in `without`. */
  only: string[] | null
  without: string[]
}
export interface Chosen { drawn: TransitRoute[]; feeds: FeedPart[] }
export function chosenRoutes(project: Project, routes: RouteChoice): Chosen {
  const { transitRoutes, order } = project
  const only = new Map<Id, string[]>()
  if (routes !== 'all') for (const key of routes) {
    const inFeed = feedKey(key)
    if (inFeed) only.set(inFeed.layerId, [...(only.get(inFeed.layerId) ?? []), inFeed.id])
  }
  return {
    drawn: order.flatMap((id) => (transitRoutes[id] && (routes === 'all' || routes.includes(id)) ? [transitRoutes[id]] : [])),
    feeds: feedsIn(project).flatMap(({ id, source: { fileId, dates } }): FeedPart[] => {
      if (routes !== 'all' && !only.has(id)) return []
      return [{ layerId: id, fileId, dates, only: only.get(id) ?? null, without: routes === 'all' ? replacedIn(project, id) : [] }]
    }),
  }
}
/** The stops of feeds among some keys, those of each together. */
export function stopsIn({ layers }: Pick<Project, 'layers'>, keys: readonly StopKey[]): { layerId: Id; fileId: Id; ids: string[] }[] {
  const found = new Map<Id, string[]>()
  for (const key of keys) {
    const stop = feedKey(key)
    if (stop?.kind === 'stop') found.set(stop.layerId, [...(found.get(stop.layerId) ?? []), stop.id])
  }
  return [...found].flatMap(([layerId, ids]) => { const layer = layers[layerId]; return isFeed(layer) ? [{ layerId, fileId: layer.source.fileId, ids }] : [] })
}
/** Whether there is any transit route to ask about. */
export const hasRoutes = (project: Project): boolean => Object.keys(project.transitRoutes).length > 0 || feedsIn(project).length > 0
