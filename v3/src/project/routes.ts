// Transit routes and stops wherever they are from: drawn, or in a feed. Results name both by keys.
import { hasTrips } from './flows.ts'
import type { FeedSource, Id, Layer, Membership, NetworkChoice, NetworkName, Project, Result, RouteChoice, RouteKey, RoutesChosen, ShapesSource, StopKey, TransitRoute } from './types.ts'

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
  Object.values(transitRoutes).flatMap(({ replaces = [] }) => replaces.flatMap((one) => { const key = feedKey(one); return key?.layerId === layerId ? [key.id] : [] })).sort()

export const NETWORKS = ['existing', 'proposed'] as const satisfies NetworkName[]
const isIn = (one: Membership, network: NetworkName) => one === 'both' || one === network
/** The networks that a transit route is in. A drawn one takes the place of a feed's in its own networks. Null when that leaves none. */
export function membershipOf({ transitRoutes, layers }: Pick<Project, 'transitRoutes' | 'layers'>, key: RouteKey): Membership | null {
  const inFeed = feedKey(key)
  if (!inFeed) return transitRoutes[key]?.network ?? 'proposed'
  const layer = layers[inFeed.layerId]
  const own = isFeed(layer) ? layer.source.networks?.[inFeed.id] ?? layer.source.network ?? 'both' : 'both'
  if (own === 'none') return null
  const instead = Object.values(transitRoutes).flatMap(({ replaces, network }): Membership[] => (replaces?.includes(key) ? [network ?? 'proposed'] : []))
  if (!instead.length) return own
  const left = NETWORKS.filter((network) => isIn(own, network) && !instead.some((one) => isIn(one, network)))
  return left.length > 1 ? 'both' : left[0] ?? null
}
export const isInNetwork = (project: Pick<Project, 'transitRoutes' | 'layers'>, key: RouteKey, network: NetworkName): boolean => {
  const own = membershipOf(project, key)
  return !!own && isIn(own, network)
}
/** Puts a transit route in others than it was in. Null is for one of a feed that is in neither. */
export function setMembership(draft: Project, key: RouteKey, network: Membership | null): void {
  const inFeed = feedKey(key)
  if (!inFeed) {
    const route = draft.transitRoutes[key]
    if (!route || !network) return
    if (network === 'proposed') delete route.network
    else route.network = network
    return
  }
  const layer = draft.layers[inFeed.layerId]
  if (!isFeed(layer)) return
  const { [inFeed.id]: _, ...others } = layer.source.networks ?? {}
  const next = network === (layer.source.network ?? 'both') ? others : { ...others, [inFeed.id]: network ?? ('none' as const) }
  if (Object.keys(next).length) layer.source.networks = next
  else delete layer.source.networks
}
/** The same for all of a feed. */
export function setFeedNetwork(draft: Project, layerId: Id, network: Membership): void {
  const layer = draft.layers[layerId]
  if (!isFeed(layer)) return
  if (network === 'both') delete layer.source.network
  else layer.source.network = network
  const others = Object.entries(layer.source.networks ?? {}).filter(([, one]) => one !== network)
  if (others.length) layer.source.networks = Object.fromEntries(others)
  else delete layer.source.networks
}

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
/** All are those of a network, or of `either` one. Those that are named are meant whatever they are in. */
export function chosenRoutes(project: Project, routes: RouteChoice, network: NetworkName | 'either' = 'proposed'): Chosen {
  const { transitRoutes, order } = project
  const isMeant = (key: RouteKey) => (network === 'either' ? membershipOf(project, key) !== null : isInNetwork(project, key, network))
  const only = new Map<Id, string[]>()
  if (routes !== 'all') for (const key of routes) {
    const inFeed = feedKey(key)
    if (inFeed) only.set(inFeed.layerId, [...(only.get(inFeed.layerId) ?? []), inFeed.id])
  }
  return {
    drawn: order.flatMap((id) => (transitRoutes[id] && (routes === 'all' ? isMeant(id) : routes.includes(id)) ? [transitRoutes[id]] : [])),
    feeds: feedsIn(project).flatMap(({ id, source: { fileId, dates, network: usual, networks = {} } }): FeedPart[] => {
      const part = { layerId: id, fileId, dates }
      if (routes !== 'all') return only.has(id) ? [{ ...part, only: only.get(id)!, without: [] }] : []
      const special = [...new Set([...Object.keys(networks), ...replacedIn(project, id)])].sort()
      const own = special.filter((route) => isMeant(routeKey(id, route)))
      if (network === 'either' || isIn(usual ?? 'both', network)) return [{ ...part, only: null, without: special.filter((route) => !own.includes(route)) }]
      return own.length ? [{ ...part, only: own, without: [] }] : []
    }),
  }
}
/** The only network with something of its own, or null where there are two to compare. */
function onlyNetwork(project: Project): NetworkName | null {
  const [existing, proposed] = NETWORKS.map((network) => chosenRoutes(project, 'all', network)) as [Chosen, Chosen]
  const isNone = ({ drawn, feeds }: Chosen) => !drawn.length && !feeds.length
  if (isNone(existing) || isNone(proposed)) return isNone(proposed) && !isNone(existing) ? 'existing' : 'proposed'
  const textOf = ({ drawn, feeds }: Chosen) => JSON.stringify([drawn.map(({ id }) => id), feeds])
  return textOf(existing) === textOf(proposed) ? 'proposed' : null
}
export const hasTwoNetworks = (project: Project): boolean => onlyNetwork(project) === null
/** What a choice comes to. With one network, there is only that. */
export const networkMeant = <Choice extends NetworkName | NetworkChoice>(project: Project, network: Choice | undefined): Choice | NetworkName => onlyNetwork(project) ?? network ?? 'proposed'
/** The transit routes that are meant in one of two networks that are compared. */
export const chosenIn = (project: Project, routes: RouteChoice, network: NetworkName): Chosen =>
  chosenRoutes(project, routes === 'all' ? routes : routes.filter((key) => isInNetwork(project, key, network)), network)
/** The transit routes that a result is about, where its inputs have them. */
export function routesOf(about: Pick<Result, 'kind' | 'inputs'>): RoutesChosen | undefined {
  const { kind, inputs } = about as Result
  switch (kind) {
    case 'areaProfile': case 'microtransit': case 'commingling': return undefined
    case 'flows': return hasTrips(inputs) ? inputs.transit : undefined
    case 'reach': case 'times': return inputs.transit
    case 'demand': return inputs.without
    default: return inputs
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
