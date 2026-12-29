// Edits that touch several places at once. Each takes a draft inside edit().
import { produce } from 'immer'
import { SIDES } from './costingRecord.ts'
import { tidyFutures } from './forecast.ts'
import { findUsage, itemOf, kindOf, membersOf, tableOf } from './items.ts'
import { feedKey, hasRoutes } from './routes.ts'
import { isPath } from './shape.ts'
import type { Id, Pattern, Project, Result, RouteKey } from './types.ts'

const unlist = (draft: Project, gone: ReadonlySet<Id>) => { draft.order = draft.order.filter((id) => !gone.has(id)) }

/** Adds an id at the top of the list. */
export const listFirst = (draft: Project, id: Id): void => { draft.order.unshift(id) }

/** A file is kept only while a layer uses it. */
export function dropUnusedFiles(draft: Project): void {
  const used = new Set(Object.values(draft.layers).map(({ source }) => source.fileId))
  for (const id of Object.keys(draft.files)) if (!used.has(id)) delete draft.files[id]
}

/** A group exists only while something is in it. */
export function dropEmptyGroups(draft: Project): void {
  const empty = Object.keys(draft.groups).filter((id) => !membersOf(draft, id).length)
  for (const id of empty) delete draft.groups[id]
  if (empty.length) unlist(draft, new Set(empty))
}

/** Takes stops out of a pattern, and out of where it starts and ends. */
export function keepOnly(path: Pattern['path'], stopIds: Id[], stays: (id: Id) => boolean): void {
  stopIds.splice(0, stopIds.length, ...stopIds.filter(stays))
  if (path.from && !stays(path.from)) delete path.from
  if (path.to && !stays(path.to)) delete path.to
}

/** Hubs or set points of a microtransit zone. */
function dropPoints(service: { points?: Id[] }, gone: ReadonlySet<Id>): void {
  const left = service.points?.filter((id) => !gone.has(id))
  if (left?.length) service.points = left
  else delete service.points
}

/** Takes things out of what a result is about. False when it is about nothing any more. */
function leaveOut(draft: Project, { kind, inputs }: Result, gone: ReadonlySet<Id>): boolean {
  /** What stays of a list, and whether that is still something. */
  const keep = (keys: readonly string[], store: (kept: string[]) => void): boolean => {
    const kept = keys.filter((key) => !gone.has(feedKey(key)?.layerId ?? key))
    if (kept.length < keys.length) store(kept)
    return kept.length > 0 || !keys.length
  }
  if (kind === 'areaProfile' || kind === 'reach') {
    const transit = kind === 'reach' ? inputs.transit : undefined
    if (transit && transit.routes !== 'all') keep(transit.routes, (kept) => { transit.routes = kept })
    return keep(inputs.ids, (kept) => { inputs.ids = kept })
  }
  if (kind === 'microtransit' || kind === 'commingling') {
    dropPoints(inputs, gone)
    return keep(inputs.zones, (kept) => { inputs.zones = kept })
  }
  if ('areaId' in inputs && inputs.areaId && gone.has(inputs.areaId)) delete inputs.areaId
  if ((kind === 'demand' || kind === 'times') && inputs.around?.length && !keep(inputs.around, (kept) => { inputs.around = kept })) {
    delete inputs.around
    if (kind === 'demand') for (const name of ['within', 'buffers', 'separate'] as const) delete inputs[name]
  }
  if ('geography' in inputs && inputs.geography && 'ids' in inputs.geography) {
    const geo = inputs.geography
    keep(geo.ids, (kept) => { geo.ids = kept })
  }
  if (kind === 'flows') {
    const { transit } = inputs
    if (transit && transit.routes !== 'all' && !keep(transit.routes, (kept) => { transit.routes = kept })) transit.routes = 'all'
    for (const list of ['between', 'split'] as const) if (inputs[list] && !keep(inputs[list], (kept) => { inputs[list] = kept })) delete inputs[list]
    return inputs.show === 'connections' ? !!inputs.between?.length : !!inputs.areaId
  }
  if (kind === 'demand') {
    const { without } = inputs
    if (without && without.routes !== 'all' && !keep(without.routes, (kept) => { without.routes = kept })) delete inputs.without
    return true
  }
  if (kind === 'times') {
    const { transit } = inputs
    if (transit.routes !== 'all') keep(transit.routes, (kept) => { transit.routes = kept })
    // Without any place left at the other end, trips are between those at this one.
    if (inputs.ends && !keep(inputs.ends, (kept) => { inputs.ends = kept })) delete inputs.ends
    return keep(inputs.ids, (kept) => { inputs.ids = kept }) && hasRoutes(draft)
  }
  if (kind === 'routeReach' && inputs.lines) {
    keep(inputs.lines, (kept) => { inputs.lines = kept })
    if (inputs.lines.length) return inputs.routes === 'all' || keep(inputs.routes, (kept) => { inputs.routes = kept }) || true
    delete inputs.lines
    if (inputs.routes !== 'all' && !inputs.routes.length) return false
  }
  // Without one of its corridors left, there is one to choose, and not all of the network to work out.
  if (kind === 'frequency' && inputs.lines) keep(inputs.lines, (kept) => { inputs.lines = kept })
  if (kind === 'ridership' && inputs.without) {
    keep(inputs.without, (kept) => { inputs.without = kept })
    if (!inputs.without.length) delete inputs.without
  }
  if (kind === 'stops' && inputs.stops && !keep(inputs.stops, (kept) => { inputs.stops = kept })) return false
  return inputs.routes === 'all' ? hasRoutes(draft) : keep(inputs.routes, (kept) => { inputs.routes = kept })
}
/** Those of a feed go with its layer. */
export function dropPairs({ study }: Project, gone: ReadonlySet<Id>): void {
  const isGone = (key: string | null) => key !== null && gone.has(feedKey(key)?.layerId ?? key)
  const left = Object.entries(study.pairs ?? {}).filter(([proposed, existing]) => !isGone(proposed) && !isGone(existing))
  if (left.length) study.pairs = Object.fromEntries(left)
  else delete study.pairs
}
/** A side of the link with the costing tool goes with its layer, and the link with the last of them. */
function unlink(draft: Project, gone: ReadonlySet<Id>): void {
  const { costing } = draft
  const lost = costing ? SIDES.filter((name) => gone.has(costing[name]?.layerId ?? '')) : []
  if (!costing || !lost.length) return
  for (const name of lost) costing[name] = null
  if (!SIDES.some((name) => costing[name]?.layerId)) delete draft.costing
}
/** Takes things out of every result, and deletes those that are about nothing any more. Adds them to `gone`. */
function clearResults(draft: Project, gone: Set<Id>): void {
  for (const result of Object.values(draft.results)) {
    if (leaveOut(draft, result, gone)) continue
    delete draft.results[result.id]
    gone.add(result.id)
  }
}
/** Something becomes something else: a drawing that is merged into another, or a transit route that is only drawings again. Results go on with those. */
export function replaceInResults(draft: Project, old: readonly Id[], instead: readonly Id[]): void {
  const gone = new Set(old)
  for (const { kind, inputs } of Object.values(draft.results)) {
    if (kind === 'adaArea' || kind === 'paratransit' || kind === 'coverage' || kind === 'frequency' || kind === 'demand' || kind === 'times' || kind === 'flows') {
      const area = instead.find((id) => draft.features[id]?.type === 'polygon')
      if (area && inputs.areaId && gone.has(inputs.areaId)) inputs.areaId = area
    }
    const others = (ids: readonly Id[]) => [...new Set(ids.flatMap((id) => (gone.has(id) ? instead : [id])))]
    if ((kind === 'microtransit' || kind === 'commingling') && inputs.zones.some((id) => gone.has(id))) inputs.zones = others(inputs.zones).filter((id) => draft.features[id]?.type === 'polygon').slice(0, kind === 'commingling' ? 1 : undefined)
    if (kind === 'flows') for (const list of ['between', 'split'] as const) if (inputs[list]?.some((id) => gone.has(id))) inputs[list] = others(inputs[list]).filter((id) => draft.features[id]?.type === 'polygon')
    if ((kind === 'frequency' || kind === 'routeReach') && inputs.lines?.some((id) => gone.has(id))) inputs.lines = others(inputs.lines).filter((id) => isPath(draft.features[id]))
    if ('ids' in inputs && inputs.ids.some((id) => gone.has(id))) inputs.ids = others(inputs.ids)
    if (kind === 'times' && inputs.ends?.some((id) => gone.has(id))) inputs.ends = others(inputs.ends)
    if ((kind === 'demand' || kind === 'times') && inputs.around?.some((id) => gone.has(id))) inputs.around = others(inputs.around)
    if ('geography' in inputs && inputs.geography && 'ids' in inputs.geography) {
      const geo = inputs.geography
      if (geo.ids.some((id) => gone.has(id))) geo.ids = others(geo.ids).filter((id) => draft.features[id]?.type === 'polygon')
    }
  }
  clearResults(draft, gone)
  unlist(draft, new Set([...gone].filter((id) => !old.includes(id))))
}
/** A transit route takes the place of another one wherever that is named. */
export function renameRoute(draft: Project, old: Id, key: RouteKey): void {
  const renamed = (value: unknown): unknown => value === old ? key
    : Array.isArray(value) ? [...new Set(value.map(renamed))]
      : typeof value === 'object' && value ? Object.fromEntries(Object.entries(value).map(([name, one]) => [name === old ? key : name, renamed(one)])) : value
  for (const result of Object.values(draft.results)) if (JSON.stringify(result.inputs).includes(old)) result.inputs = renamed(result.inputs) as never
  if (draft.study.pairs) draft.study.pairs = renamed(draft.study.pairs) as typeof draft.study.pairs
}

/**
 * Deletes things and every mention of them. A group takes its members with it. Drawings and stops go with the transit route
 * they belong to, unless another one uses them. So does a transit route whose last path is deleted.
 */
export function removeItems(draft: Project, ids: readonly Id[]): void {
  if (canRemove(draft, ids)) removeUnchecked(draft, ids)
}

/** A batch is indivisible. A result can also disappear with the last thing it describes, and a locked one keeps the zones that its figures are for. */
export function canRemove(project: Project, ids: readonly Id[]): boolean {
  const locked = (id: Id) => itemOf(project, id)?.locked
  if (ids.some((id) => locked(id) || (project.groups[id] && membersOf(project, id).some(locked)))) return false
  const protectedResults = Object.values(project.results).filter((result) => result.locked)
  if (!protectedResults.length) return true
  const after = produce(project, (draft) => removeUnchecked(draft, ids))
  return protectedResults.every((result) => { const left = after.results[result.id]; return left && (left.kind !== 'microtransit' || left.inputs.zones.length === (result as typeof left).inputs.zones.length) })
}

function removeUnchecked(draft: Project, ids: readonly Id[]): void {
  const gone = new Set(ids.flatMap((id) => (draft.groups[id] ? [id, ...membersOf(draft, id)] : [id])))
  const before = findUsage(draft.transitRoutes)
  for (const route of Object.values(draft.transitRoutes)) {
    for (const direction of route.directions) {
      direction.patterns = direction.patterns.filter(({ path }) => !gone.has(path.featureId))
      for (const { path, stopIds } of direction.patterns) keepOnly(path, stopIds, (id) => !gone.has(id))
    }
    route.directions = route.directions.filter(({ patterns }) => patterns.length)
    route.directions.forEach((direction, i) => { direction.id = i as 0 | 1 })
    if (!route.directions.length) gone.add(route.id)
    if (gone.has(route.id)) delete draft.transitRoutes[route.id]
  }
  const after = findUsage(draft.transitRoutes)
  for (const id of before.keys()) if (!after.has(id)) gone.add(id)

  for (const id of gone) {
    const kind = kindOf(draft, id)
    if (kind) delete tableOf(draft, kind)[id]
  }
  for (const feature of Object.values(draft.features)) if (feature.type === 'polygon' && feature.zone) dropPoints(feature.zone, gone)
  clearResults(draft, gone)
  dropPairs(draft, gone)
  unlink(draft, gone)
  for (const route of Object.values(draft.transitRoutes)) {
    const [original] = route.replaces ?? []
    const left = route.replaces?.filter((key) => !gone.has(feedKey(key)!.layerId)) ?? []
    if (left[0] !== original) delete route.copied
    if (left.length) route.replaces = left
    else delete route.replaces
  }
  if (draft.study.areaId && gone.has(draft.study.areaId)) draft.study.areaId = null
  tidyFutures(draft)
  unlist(draft, gone)
  dropEmptyGroups(draft)
  dropUnusedFiles(draft)
}

/** Puts things just above another one, or last when `before` is null, and into a group or out of any. They keep their order. */
export function moveItems(draft: Project, ids: readonly Id[], { before, groupId }: { before: Id | null; groupId?: Id }): void {
  const moving = new Set(ids)
  const block = draft.order.filter((id) => moving.has(id))
  const rest = draft.order.filter((id) => !moving.has(id))
  const at = before === null ? rest.length : rest.indexOf(before)
  if (at < 0) return
  draft.order = [...rest.slice(0, at), ...block, ...rest.slice(at)]
  for (const id of block) {
    const item = draft.features[id] ?? draft.transitRoutes[id]
    if (!item) continue
    if (groupId) item.groupId = groupId
    else delete item.groupId
  }
  dropEmptyGroups(draft)
}

/** Puts features and transit routes in a new group, where the first of them was. */
export function groupItems(draft: Project, groupId: Id, name: string, ids: readonly Id[]): void {
  const members = draft.order.filter((id) => ids.includes(id) && (draft.features[id] || draft.transitRoutes[id]))
  if (!members.length) return
  draft.groups[groupId] = { id: groupId, name }
  draft.order.splice(draft.order.indexOf(members[0]!), 0, groupId)
  for (const id of members) (draft.features[id] ?? draft.transitRoutes[id])!.groupId = groupId
  dropEmptyGroups(draft)
}

/** Dissolves a group. Its members stay where they are. */
export function ungroup(draft: Project, groupId: Id): void {
  for (const id of membersOf(draft, groupId)) delete (draft.features[id] ?? draft.transitRoutes[id])!.groupId
  delete draft.groups[groupId]
  unlist(draft, new Set([groupId]))
}

export function setHidden(draft: Project, ids: readonly Id[], hidden: boolean): void {
  for (const id of ids) {
    const kind = kindOf(draft, id)
    const item = kind && tableOf(draft, kind)[id]
    if (!item) continue
    if (hidden) item.hidden = true
    else delete item.hidden
  }
}

export function rename(draft: Project, id: Id, name: string): void {
  const kind = kindOf(draft, id)
  const item = kind && tableOf(draft, kind)[id]
  if (item && name.trim()) item.name = name.trim()
}
