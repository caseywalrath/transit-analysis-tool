import { isOffered } from './forecast.ts'
import { feedKey, isFeed, isThere } from './routes.ts'
import type { Id, Project } from './types.ts'

/** Lists every broken link inside a project. Empty means it is sound. Run on opened files and in tests. */
export function brokenLinks(project: Project): string[] {
  const { features, transitRoutes, groups, layers, results, files, order, study, costing } = project
  const found: string[] = []
  const need = (ok: unknown, message: string) => { if (!ok) found.push(message) }

  const listed = { ...features, ...transitRoutes, ...groups, ...layers, ...results }
  const seen = new Set<Id>()
  for (const id of order) {
    need(listed[id], `order has unknown ${id}`)
    need(!seen.has(id), `order repeats ${id}`)
    seen.add(id)
  }
  for (const id of Object.keys(listed)) need(seen.has(id), `${id} is missing from order`)
  const tables = [features, transitRoutes, groups, layers, results, files]
  need(new Set(tables.flatMap(Object.keys)).size === tables.flatMap(Object.keys).length, 'an id is used twice')
  for (const table of tables) for (const [key, item] of Object.entries(table)) need(item.id === key, `${key} is stored under the wrong id`)

  for (const item of [...Object.values(features), ...Object.values(transitRoutes)]) {
    need(!item.groupId || groups[item.groupId], `${item.id} is in a missing group`)
  }
  for (const { id, ...feature } of Object.values(features)) {
    if (feature.type === 'line' || feature.type === 'route') need(feature.path.length > 1, `${id} has no path`)
    if (feature.type === 'polygon') need(feature.parts.length > 0 && feature.parts.every((rings) => rings.length > 0 && rings.every((ring) => ring.length > 3 && String(ring[0]) === String(ring.at(-1)))), `${id} has an open or empty ring`)
    if (feature.type === 'polygon') need((feature.bends ?? []).every(({ part, ring, from, to }) => from >= 0 && to > from && to < (feature.parts[part]?.[ring]?.length ?? 0)), `${id} has a misplaced bend`)
    if (feature.type === 'route') {
      const { waypoints, path, straight = [], pending = [], bends = [] } = feature
      need(waypoints[0] === 0 && waypoints.at(-1) === path.length - 1 && waypoints.every((at, i) => i === 0 || at > waypoints[i - 1]!), `${id} has misplaced waypoints`)
      need([...straight, ...pending, ...bends.map(({ leg }) => leg)].every((leg) => leg >= 0 && leg < waypoints.length - 1), `${id} has a missing leg`)
    }
  }
  for (const feature of Object.values(features)) if (feature.type === 'polygon') for (const id of feature.zone?.points ?? []) need(features[id]?.type === 'point', `${feature.id} has a missing hub`)
  for (const route of Object.values(transitRoutes)) {
    for (const key of route.replaces ?? []) need(isThere(project, key, 'route') && feedKey(key), `${route.id} replaces something missing`)
    need(route.directions.length === 1 || route.directions.length === 2, `${route.id} has the wrong number of directions`)
    need(route.directions.every(({ id }, i) => id === i), `${route.id} has its directions out of order`)
    for (const direction of route.directions) {
      need(direction.patterns.length > 0, `${route.id} has a direction without a path`)
      for (const { path, stopIds } of direction.patterns) {
        const type = features[path.featureId]?.type
        need(type === 'line' || type === 'route', `${route.id} follows a missing drawing`)
        for (const id of stopIds) need(features[id]?.type === 'point', `${route.id} has a missing stop`)
        for (const id of [path.from, path.to]) need(!id || stopIds.includes(id), `${route.id} starts or ends at a stop it does not have`)
      }
    }
  }
  for (const { id, kind, inputs } of Object.values(results)) {
    const routes = kind === 'areaProfile' || kind === 'microtransit' || kind === 'commingling' ? 'all' : kind === 'demand' ? inputs.without?.routes ?? 'all' : kind === 'reach' || kind === 'times' || kind === 'flows' ? inputs.transit?.routes ?? 'all' : inputs.routes
    if (routes !== 'all') for (const one of routes) need(isThere(project, one, 'route'), `${id} has a missing transit route`)
    if (kind === 'areaProfile') for (const one of inputs.ids) need(features[one] || isThere(project, one, 'route') || isThere(project, one, 'stop'), `${id} is about something missing`)
    if (kind === 'microtransit' || kind === 'commingling') {
      for (const one of inputs.zones) need(features[one]?.type === 'polygon', `${id} has a missing zone`)
      for (const one of inputs.points ?? []) need(features[one]?.type === 'point', `${id} has a missing hub`)
    }
    if (kind === 'flows') for (const one of [...inputs.between ?? [], ...inputs.split ?? []]) need(features[one]?.type === 'polygon', `${id} has a missing polygon`)
    if (kind === 'reach' || kind === 'times') for (const one of [...inputs.ids, ...(kind === 'times' && inputs.ends) || []]) need(features[one] || isThere(project, one, 'stop'), `${id} is about something missing`)
    if (kind === 'routeReach' || kind === 'frequency') for (const one of inputs.lines ?? []) need(features[one], `${id} is about something missing`)
    if (kind === 'demand' || kind === 'times') for (const one of inputs.around ?? []) need(features[one] || isThere(project, one, 'route') || isThere(project, one, 'stop'), `${id} is around something missing`)
    if ('geography' in inputs && inputs.geography && 'ids' in inputs.geography) {
      const geo = inputs.geography
      for (const one of geo.ids) need(features[one]?.type === 'polygon', id + ' has a missing reporting feature')
    }
    if ('areaId' in inputs) need(!inputs.areaId || features[inputs.areaId]?.type === 'polygon', `${id} has a missing area`)
    if ('future' in inputs) need(!inputs.future || isOffered(project, inputs.future), `${id} has a missing forecast`)
    if (kind === 'ridership') for (const one of inputs.without ?? []) need(isThere(project, one, 'route'), `${id} has a missing transit route`)
    if (kind === 'stops') for (const one of inputs.stops ?? []) need(isThere(project, one, 'stop'), `${id} has a missing stop`)
  }
  for (const layer of Object.values(layers)) {
    need(files[layer.source.fileId], `${layer.id} uses a missing file`)
    if (isFeed(layer)) need(files[layer.source.fileId]?.kind === 'gtfs', `${layer.id} is not a feed`)
  }
  need(!study.areaId || features[study.areaId]?.type === 'polygon', 'the study area is missing')
  const classes = new Set(study.standards?.map(({ id }) => id))
  for (const { id, standard } of Object.values(transitRoutes)) need(!standard || classes.has(standard), `${id} is in a missing class`)
  for (const { id, source } of Object.values(layers)) if (source.kind === 'feed') need(Object.values(source.standards ?? {}).every((one) => classes.has(one)), `${id} has a missing class`)
  for (const [proposed, existing] of Object.entries(study.pairs ?? {})) for (const key of [proposed, existing]) need(!key || isThere(project, key, 'route'), 'a pair has a missing transit route')
  need(!study.future || isOffered(project, study.future), 'the population forecast is missing')
  const linked = [costing?.existing, costing?.proposed].flatMap((side) => side?.layerId ?? [])
  need(linked.every((id) => isFeed(layers[id])) && new Set(linked).size === linked.length, 'the costing link has a missing layer')
  return found
}
