// How far counts as near: for points, for stops, and for one of them.
import { usedBy } from './items.ts'
import type { Feature, Id, LineFeature, Mode, NearRule, PointFeature, Project, RouteFeature, Study } from './types.ts'

const isPoint = (feature: Project['features'][Id] | undefined): feature is PointFeature => feature?.type === 'point'
/** What can have a distance of its own: a point, or a line that no transit route follows. */
export type Buffered = PointFeature | LineFeature | RouteFeature
const canBuffer = (feature: Feature | undefined): feature is Buffered => feature?.type === 'point' || feature?.type === 'line' || feature?.type === 'route'
export const hasBuffer = (project: Project, id: Id): boolean => {
  const feature = project.features[id]
  return canBuffer(feature) && (feature.type === 'point' || !usedBy(project).has(id))
}
/** Which of the study's distances is meant. */
export type NearKind = keyof Study['near']
const BUSES: ReadonlySet<Mode> = new Set(['bus', 'brt'])
export const kindOfMode = (mode: Mode): NearKind => (BUSES.has(mode) ? 'bus' : 'rail')
export function nearKind(project: Project, id: Id): NearKind {
  const point = project.features[id]
  if (!isPoint(point) || point.role !== 'stop') return 'point'
  return (usedBy(project).get(id) ?? []).some((route) => !BUSES.has(project.transitRoutes[route]!.mode)) ? 'rail' : 'bus'
}
/** What the figures of a point or line are measured by: its own distance, or the study's. */
export const nearOf = (project: Project, id: Id): NearRule => (project.features[id] as Buffered | undefined)?.near ?? project.study.near[nearKind(project, id)]
/** Sets the own distance of a point or line. One set to the study's follows it again. */
export function setNear(draft: Project, id: Id, rule: NearRule): void {
  const thing = draft.features[id]
  if (!canBuffer(thing)) return
  if (isSame(rule, draft.study.near[nearKind(draft, id)])) delete thing.near
  else thing.near = rule
}
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes

/** How far a map goes from what it is around, unless someone says so. */
export const USUAL_WITHIN: NearRule = { along: 'straight', miles: 1 }
/** They count as they are, without any distance. */
export const isAllPolygons = (project: Project, ids: readonly string[]): boolean => ids.length > 0 && ids.every((id) => project.features[id]?.type === 'polygon')

/** How a distance is measured, as one choice. Minutes are always along streets. */
export type Measure = 'straight' | 'streets' | 'minutes'
export const measureOf = ({ along, minutes }: NearRule): Measure => (along === 'straight' ? 'straight' : minutes === undefined ? 'streets' : 'minutes')
export const amountOf = ({ miles, minutes }: NearRule): number => minutes ?? miles ?? 0
export const ruleOf = (measure: Measure, amount: number): NearRule =>
  (measure === 'minutes' ? { along: 'streets', minutes: amount } : { along: measure, miles: amount })
/** Farther would mean downloading a whole region. */
export const MOST: Record<Measure, number> = { straight: 10, streets: 3, minutes: 60 }
/** Where walking times start. How long people walk is not a matter of how far a circle reached. */
const USUAL_MINUTES = 15
/** The same distance measured another way, to the nearest twentieth of a mile. */
export function remeasured(rule: NearRule, measure: Measure, speedMph: number): NearRule {
  const amount = amountOf(rule)
  const from = measureOf(rule)
  const same = (from === 'minutes') === (measure === 'minutes') ? amount
    : measure === 'minutes' ? USUAL_MINUTES : Math.max(0.05, Math.round((amount / 60) * speedMph * 20) / 20)
  return ruleOf(measure, Math.min(MOST[measure], same))
}
export const milesOf = ({ miles, minutes }: NearRule, speedMph: number): number => miles ?? ((minutes ?? 0) / 60) * speedMph

/** Whether any point or line is measured along streets. */
export const usesStreets = (project: Project): boolean => Object.values(project.features).some((feature) => hasBuffer(project, feature.id) && nearOf(project, feature.id).along === 'streets')
