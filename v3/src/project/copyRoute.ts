// A feed's transit route as a drawn one, to be changed. It stands in for the one it came from.
import type { CopyPlan } from '../engines/gtfs/copy.ts'
import { distFt } from '../engines/paths.ts'
import { addFeature } from './add.ts'
import { listFirst } from './arrange.ts'
import { copiedOf, type StopRecords } from './costingChanges.ts'
import { ROUTE_COLORS } from './colors.ts'
import { newId } from './create.ts'
import { nameOf } from './items.ts'
import { routeKey, type FeedLayer } from './routes.ts'
import { milesOf, SPEEDS } from './transit.ts'
import type { Direction, Id, Mode, Pattern, Project, TransitRoute } from './types.ts'

/** A stop with the same code this close is the same one. */
const SAME_FT = 50

/** `linked` for a feed from the costing tool: which records there its stops stand for, as far as that is known. */
export function addCopy(draft: Project, { id: layerId, source }: FeedLayer, route: { id: string; number: string; name: string; mode: Mode; color: string | null }, plan: CopyPlan, linked?: StopRecords): Id {
  const { number, name, mode } = route
  const there = Object.values(draft.features).flatMap((feature) => (feature.type === 'point' && feature.role === 'stop' && feature.stopCode ? [{ id: feature.id, at: feature.at, code: feature.stopCode }] : []))
  const stopIds = new Map(plan.stops.map(({ id, name: called, code, at }): [string, Id] => {
    const same = there.find((stop) => stop.code === (code || id) && distFt(stop.at, at) < SAME_FT)
    const riders = source.riders?.stops[id]
    return [id, same?.id ?? addFeature(draft, { type: 'point', role: 'stop', at, name: called, stopCode: code || id, ...(riders && { riders: { ...riders } }) })]
  }))
  const title = nameOf({ number, name } as TransitRoute)
  const drawings = plan.drawings.map((path) => addFeature(draft, { type: 'line', path, name: title }))
  const schedule = plan.directions[0]![0]!.schedule
  const directions = plan.directions.map((patterns, i): Direction => ({
    id: i as 0 | 1,
    patterns: patterns.map((one): Pattern => ({
      id: newId(),
      path: { featureId: drawings[one.drawing]!, reversed: false, ...(one.from !== undefined && { from: stopIds.get(one.from)! }), ...(one.to !== undefined && { to: stopIds.get(one.to)! }) },
      stopIds: [...new Set(one.stopIds.map((id) => stopIds.get(id)!))],
      ...(JSON.stringify(one.schedule) !== JSON.stringify(schedule) && { schedule: one.schedule }),
      runMinutes: Math.round(one.runMinutes * 10) / 10,
    })),
  }))
  const [main] = directions[0]!.patterns
  const speed = main!.runMinutes ? Math.round(milesOf(draft, main!) / main!.runMinutes * 600) / 10 : 0
  const riders = source.riders?.routes[route.id]
  const id = newId()
  draft.transitRoutes[id] = {
    id, number, name, mode, color: route.color ?? ROUTE_COLORS[0].value, schedule, directions, speedMph: speed || SPEEDS[mode],
    replaces: [routeKey(layerId, route.id)], ...(riders && { riders: { ...riders } }), ...(source.standards?.[route.id] && { standard: source.standards[route.id] }), ...(source.ada?.[route.id] && { ada: source.ada[route.id] }),
  }
  if (linked) {
    const shapes = Object.fromEntries(directions.flatMap(({ patterns }, i) => patterns.map((pattern, n) => [pattern.id, [...plan.directions[i]![n]!.shapeIds]])))
    draft.transitRoutes[id]!.copied = copiedOf(draft, draft.transitRoutes[id]!, shapes, Object.fromEntries([...stopIds].map(([stop, point]) => [point, { id: stop, records: linked[stop] }])))
  }
  listFirst(draft, id)
  return id
}
