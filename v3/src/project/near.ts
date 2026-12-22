// How far counts as near, for the project and for one site.
import type { Id, NearRule, PointFeature, Project } from './types.ts'

const isSite = (feature: Project['features'][Id] | undefined): feature is PointFeature => feature?.type === 'point' && feature.role === 'site'
/** What a site's figures are measured by: its own distance, or the project's. */
export const nearOf = (project: Project, id: Id | null): NearRule => (id && (project.features[id] as PointFeature | undefined)?.near) || project.study.near.site
/** Sets a site's own distance, or the project's when `id` is null. A site set to the project's follows it again. */
export function setNear(draft: Project, id: Id | null, rule: NearRule): void {
  if (!id) {
    draft.study.near.site = rule
    return
  }
  const site = draft.features[id]
  if (!isSite(site)) return
  if (isSame(rule, draft.study.near.site)) delete site.near
  else site.near = rule
}
const isSame = (a: NearRule, b: NearRule) => a.along === b.along && a.miles === b.miles && a.minutes === b.minutes

/** How a distance is measured, as one choice. Minutes are always along streets. */
export type Measure = 'straight' | 'streets' | 'minutes'
export const measureOf = ({ along, minutes }: NearRule): Measure => (along === 'straight' ? 'straight' : minutes === undefined ? 'streets' : 'minutes')
export const amountOf = ({ miles, minutes }: NearRule): number => minutes ?? miles ?? 0
export const ruleOf = (measure: Measure, amount: number): NearRule =>
  (measure === 'minutes' ? { along: 'streets', minutes: amount } : { along: measure, miles: amount })
/** Farther would mean downloading a whole region. */
export const MOST: Record<Measure, number> = { straight: 10, streets: 3, minutes: 60 }
/** The same distance measured another way, to the nearest minute or twentieth of a mile. */
export function remeasured(rule: NearRule, measure: Measure, speedMph: number): NearRule {
  const amount = amountOf(rule)
  const from = measureOf(rule)
  const same = (from === 'minutes') === (measure === 'minutes') ? amount
    : measure === 'minutes' ? Math.max(1, Math.round((amount / speedMph) * 60)) : Math.max(0.05, Math.round((amount / 60) * speedMph * 20) / 20)
  return ruleOf(measure, Math.min(MOST[measure], same))
}
export const milesOf = ({ miles, minutes }: NearRule, speedMph: number): number => miles ?? ((minutes ?? 0) / 60) * speedMph

export const hasSites = ({ features }: Project): boolean => Object.values(features).some(isSite)
/** Whether any site is measured along streets. Settings for walking mean nothing otherwise. */
export const usesStreets = (project: Project): boolean => Object.values(project.features).some((feature) => isSite(feature) && nearOf(project, feature.id).along === 'streets')
