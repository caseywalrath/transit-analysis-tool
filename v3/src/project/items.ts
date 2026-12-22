// Reading any listed thing by its id, whatever its kind.
import type { Feature, Group, Id, Layer, LngLat, Project, Result, TransitRoute } from './types.ts'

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
export const nameOf = (item: Item): string => ('number' in item ? [item.number, item.name].filter(Boolean).join(' ') : item.name)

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

export function pointsOf(feature: Feature): readonly LngLat[] {
  switch (feature.type) {
    case 'point': case 'text': return [feature.at]
    case 'line': case 'route': return feature.path
    case 'polygon': return feature.parts.flatMap(([outer = []]) => outer)
  }
}

/** The southwest and northeast corners around some things, or null if none of them has a place. */
export function extentOf(project: Project, ids: readonly Id[]): [LngLat, LngLat] | null {
  let west = Infinity, south = Infinity, east = -Infinity, north = -Infinity
  const add = (feature: Feature | undefined) => {
    for (const [lng, lat] of feature ? pointsOf(feature) : []) {
      west = Math.min(west, lng); east = Math.max(east, lng)
      south = Math.min(south, lat); north = Math.max(north, lat)
    }
  }
  for (const id of ids) {
    add(project.features[id])
    for (const { patterns } of project.transitRoutes[id]?.directions ?? []) for (const { path } of patterns) add(project.features[path.featureId])
  }
  return west <= east ? [[west, south], [east, north]] : null
}
