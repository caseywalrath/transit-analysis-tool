// Copies of drawings, transit routes, results and timetables, each placed just above its original.
import { newId } from './create.ts'
import { feedKey, isFeed, routeKey, type FeedLayer } from './routes.ts'
import type { Feature, Id, LngLat, Project, TransitRoute } from './types.ts'

// A JSON round trip copies a draft as well as a plain object, and everything saved survives it.
const clone = <T>(value: T): T => JSON.parse(JSON.stringify(value)) as T

/** "Trail copy", then "Trail copy 2". */
function copyName(name: string, taken: ReadonlySet<string>): string {
  let next = `${name} copy`
  for (let n = 2; taken.has(next); n++) next = `${name} copy ${n}`
  return next
}
const namesOf = (table: Record<Id, { name: string }>) => new Set(Object.values(table).map(({ name }) => name))

/**
 * Copies features, transit routes and results and returns the new ids, in the order given. Points, text and polygons move by
 * `offset` degrees; lines stay put. A transit route gets its own copies of its paths and keeps its stops. A timetable is there twice
 * to compare two networks: the original is the existing one, and its copy, which uses the same file, the proposed one.
 */
export function duplicateItems(draft: Project, ids: readonly Id[], offset: LngLat): Id[] {
  const above = new Map<Id, Id[]>()
  const place = (original: Id, copy: Id) => above.set(original, [...(above.get(original) ?? []), copy])
  const move = ([lng, lat]: LngLat): LngLat => [lng + offset[0], lat + offset[1]]

  const copyFeature = (source: Feature): Feature => {
    const feature = { ...clone(source), id: newId() }
    draft.features[feature.id] = feature
    place(source.id, feature.id)
    return feature
  }
  const copyRoute = (source: TransitRoute): TransitRoute => {
    const route = { ...clone(source), id: newId(), name: copyName(source.name, namesOf(draft.transitRoutes)) }
    // The counts, and the feed's transit route it stands in for, are the original's.
    delete route.riders
    delete route.replaces
    delete route.copied
    draft.transitRoutes[route.id] = route
    place(source.id, route.id)
    // Both directions of a two-way path go on sharing one drawing.
    const paths = new Map<Id, Id>()
    for (const pattern of route.directions.flatMap(({ patterns }) => patterns)) {
      pattern.id = newId()
      const from = pattern.path.featureId
      const drawing = draft.features[from]
      if (!paths.has(from) && drawing) paths.set(from, copyFeature(drawing).id)
      pattern.path.featureId = paths.get(from) ?? from
    }
    return route
  }

  // Each has all of the transit routes. The copy can then leave some out.
  const copyFeed = (original: FeedLayer): Id => {
    const copy = { ...clone(original), id: newId(), name: copyName(original.name, namesOf(draft.layers)) }
    // The counts are of what runs today.
    delete copy.source.riders
    draft.layers[copy.id] = copy
    for (const [{ source }, network] of [[original, 'existing'], [copy, 'proposed']] as const) {
      source.network = network
      delete source.networks
    }
    // A proposed route that stands in for some of it now stands in for those of the copy, and one in both networks for either.
    for (const route of Object.values(draft.transitRoutes)) if (route.replaces && route.network !== 'existing') route.replaces = route.replaces.flatMap((key) => {
      const inFeed = feedKey(key)
      return inFeed?.layerId !== original.id ? [key] : [...(route.network === 'both' ? [key] : []), routeKey(copy.id, inFeed.id)]
    })
    place(original.id, copy.id)
    return copy.id
  }

  const made = ids.flatMap((id) => {
    const route = draft.transitRoutes[id]
    if (route) return [copyRoute(route).id]
    const result = draft.results[id]
    if (result) {
      const copy = { ...clone(result), id: newId(), name: copyName(result.name, namesOf(draft.results)) }
      draft.results[copy.id] = copy
      place(id, copy.id)
      return [copy.id]
    }
    const layer = draft.layers[id]
    if (isFeed(layer)) return [copyFeed(layer)]
    const source = draft.features[id]
    if (!source) return []
    const name = copyName(source.name, namesOf(draft.features))
    const feature = copyFeature(source)
    feature.name = name
    if (feature.type === 'point' || feature.type === 'text') feature.at = move(feature.at)
    if (feature.type === 'polygon') feature.parts = feature.parts.map((rings) => rings.map((ring) => ring.map(move)))
    return [feature.id]
  })
  draft.order = draft.order.flatMap((id) => [...(above.get(id) ?? []), id])
  return made
}
