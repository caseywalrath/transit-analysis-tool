// Reading any listed thing by its id, whatever its kind.
import { isConnections, linesOf } from './flows.ts'
import { tripsShown } from './journeys.ts'
import { inView, type NetworkView } from './mapInteraction.ts'
import { partsOfZone } from './geography.ts'
import { mappedMicrotransit } from './microtransit.ts'
import { partsOfHexagon } from './overTime.ts'
import { mappedParatransit } from './paratransit.ts'
import { boundsOf } from '../engines/paths.ts'
import type { Feature, FeatureType, Group, Id, Layer, LngLat, Parts, PointFeature, Project, Result, TransitRoute } from './types.ts'

export type Kind = 'feature' | 'transitRoute' | 'group' | 'layer' | 'result'
export type Item = Feature | TransitRoute | Group | Layer | Result
type Tables = Pick<Project, 'features' | 'transitRoutes' | 'groups' | 'layers' | 'results'>

const TABLE: Record<Kind, keyof Tables> = { feature: 'features', transitRoute: 'transitRoutes', group: 'groups', layer: 'layers', result: 'results' }
const KINDS = Object.keys(TABLE) as Kind[]

export const kindOf = (project: Tables, id: Id): Kind | null => KINDS.find((kind) => id in project[TABLE[kind]]) ?? null
export function itemOf(project: Tables, id: Id): Item | undefined {
  const kind = kindOf(project, id)
  return kind ? project[TABLE[kind]][id] : undefined
}
export const tableOf = (project: Tables, kind: Kind) => project[TABLE[kind]] as Record<Id, Item>

/** "15 Colfax" for a transit route, the name for anything else. */
export const nameOf = (item: Item | { name: string; number: string }): string => ('number' in item ? [item.number, item.name].filter(Boolean).join(' ') : item.name)

const TYPES = { point: 'Point', stop: 'Stop', line: 'Line', route: 'Line', polygon: 'Polygon', text: 'Text' }
/** What kind of drawing it is, in words. */
export const typeOf = (feature: { type: FeatureType; role?: PointFeature['role'] }): string => TYPES[feature.role ?? feature.type]

/** Which transit routes use each drawing or stop. */
export function findUsage(routes: Project['transitRoutes']): Map<Id, Id[]> {
  const found = new Map<Id, Id[]>()
  for (const route of Object.values(routes)) {
    const ids = route.directions.flatMap(({ patterns }) => patterns.flatMap(({ path, stopIds }) => [path.featureId, ...stopIds]))
    for (const id of new Set(ids)) found.set(id, [...(found.get(id) ?? []), route.id])
  }
  return found
}
const usage = new WeakMap<Project['transitRoutes'], ReadonlyMap<Id, readonly Id[]>>()
/** The same, remembered until the transit routes change. Not for drafts, which change in place. */
export function usedBy({ transitRoutes }: Pick<Project, 'transitRoutes'>): ReadonlyMap<Id, readonly Id[]> {
  const known = usage.get(transitRoutes) ?? findUsage(transitRoutes)
  usage.set(transitRoutes, known)
  return known
}

/** Members of a group, first in the list first. */
export const membersOf = (project: Project, groupId: Id): Id[] =>
  project.order.filter((id) => (project.features[id]?.groupId ?? project.transitRoutes[id]?.groupId) === groupId)

/** Everything on the map except what is hidden, by itself, with its group, or with every transit route that uses it. */
export function visibleIds(project: Project, network: NetworkView = 'all'): Set<Id> {
  const hidden = new Set<Id>()
  for (const [id, group] of Object.entries(project.groups)) if (group.hidden) for (const member of membersOf(project, id)) hidden.add(member)
  for (const item of [...Object.values(project.features), ...Object.values(project.transitRoutes)]) if (item.hidden) hidden.add(item.id)
  if (network === 'existing' || network === 'proposed') {
    for (const route of Object.values(project.transitRoutes)) if (!inView(network, route.network ?? 'proposed')) hidden.add(route.id)
  }
  for (const [id, routes] of usedBy(project)) if (routes.every((route) => hidden.has(route))) hidden.add(id)
  return new Set([...Object.keys(project.features), ...Object.keys(project.transitRoutes)].filter((id) => !hidden.has(id)))
}

export function pointsOf(feature: Feature): readonly LngLat[] {
  switch (feature.type) {
    case 'point': case 'text': return [feature.at]
    case 'line': case 'route': return feature.path
    case 'polygon': return feature.parts.flatMap(([outer = []]) => outer)
  }
}

/** Where the outer edges of what a result draws are. */
function placesOf(result: Result): LngLat[] {
  const { kind, output } = result
  if (!output) return []
  const edges = (parts: Parts) => parts.flatMap(([outer = []]) => outer)
  switch (kind) {
    case 'adaArea': return edges([...output.parts, ...output.changed?.flatMap(({ parts }) => parts) ?? []])
    case 'coverage': return edges(output.parts.flat())
    case 'reach': return output.times.flatMap(({ parts }) => edges(parts))
    case 'areaProfile': return output.over ? output.over.hexagons.flatMap((hexagon) => edges(partsOfHexagon(output.over!, hexagon))) : output.areas.flatMap(({ parts }) => edges(parts))
    case 'flows': return isConnections(output) ? linesOf(result)!.pairs.flatMap(({ path }) => path ?? []) : output.areas.flatMap(({ parts }) => edges(parts))
    case 'stops': return [...output.stops, ...output.transfers?.places ?? [], ...output.transfers?.crossings ?? []].map(({ at }) => at)
    case 'times': if (output.pairs.length) return [...tripsShown(output).flatMap(({ path }) => path ?? []), ...Object.values(output.spots ?? {}).map(({ at }) => at)]
    // falls through
    case 'demand': return [...new Set([...output.hexagons.map(({ id }) => id), ...(output.before?.hexagons.map(({ id }) => id) ?? [])])].flatMap((id) => partsOfZone(output, id).flat(2))
    case 'paratransit': return mappedParatransit(result).flatMap(({ parts }) => parts.flat(2))
    case 'microtransit': return mappedMicrotransit({ output }).flatMap(({ parts }) => parts.flat(2))
    case 'equity': return output.hexagons.flatMap(({ id }) => partsOfZone(output, id).flat(2))
    case 'routeReach': return output.routes.flatMap(({ paths }) => paths.flat())
    case 'frequency': return output.streets.flatMap(({ paths }) => paths.flat())
    case 'cost': case 'ridership': case 'commingling': return []
  }
}

/** The southwest and northeast corners around some things, or null if none of them has a place. */
export function extentOf(project: Project, ids: readonly Id[]): [LngLat, LngLat] | null {
  const drawings = ids.flatMap((id) => [id, ...(project.transitRoutes[id]?.directions ?? []).flatMap(({ patterns }) => patterns.map(({ path }) => path.featureId))])
  return boundsOf([
    ...drawings.flatMap((id) => (project.features[id] ? pointsOf(project.features[id]) : [])),
    ...ids.flatMap((id) => (project.results[id] ? placesOf(project.results[id]) : [])),
  ])
}
