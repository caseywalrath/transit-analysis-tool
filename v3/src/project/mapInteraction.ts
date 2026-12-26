import { feedKey, isFeed, membershipOf, replacedIn, routeKey, type FeedLayer } from './routes.ts'
import type { Id, Membership, NetworkName, Project } from './types.ts'

export type NetworkView = 'all' | NetworkName | 'changes'
export interface MapHit { id: Id; shape?: number }
export const NETWORK_COLORS = { existing: '#c25812', proposed: '#1267c6', both: '#808893' }

export const inView = (network: NetworkView, own: Membership | null): boolean =>
  own !== null && (network === 'all' || network === 'changes' || own === 'both' || network === own)

/** Most routes have the feed's network. Only exceptions and replaced routes need a lookup. */
export function feedView(project: Project, layer: FeedLayer, routes: readonly { id: string }[], network: NetworkView) {
  const { source } = layer
  const usual: Membership = source.network ?? 'both'
  const special = new Set([...Object.keys(source.networks ?? {}), ...replacedIn(project, layer.id)])
  const hidden = new Set(source.hiddenRouteIds)
  const colors: Record<Membership, string[]> = { existing: [], proposed: [], both: [] }
  if (!inView(network, usual)) for (const { id } of routes) if (!special.has(id)) hidden.add(id)
  for (const id of special) {
    const own = membershipOf(project, routeKey(layer.id, id))
    if (!inView(network, own)) hidden.add(id)
    else if (own && own !== usual) colors[own].push(id)
  }
  return { hidden: [...hidden], colors, usual }
}

/** The original of an edited route gets its remaining networks from the copy. */
export function assignableRoutes(project: Project, keys: readonly string[]): string[] {
  const replaced = new Set(Object.values(project.transitRoutes).flatMap(({ replaces = [] }) => replaces))
  return keys.filter((key) => {
    const part = feedKey(key)
    if (!part) return !!project.transitRoutes[key]
    return part.kind === 'route' && isFeed(project.layers[part.layerId]) && !replaced.has(key)
  })
}
