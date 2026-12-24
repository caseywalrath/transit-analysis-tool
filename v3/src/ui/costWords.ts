// What costs are called. Those of a project from the costing tool are in the money of one year.
import { routesMeant } from '../feeds.ts'
import { basisIn, linkedCosts } from '../project/costing.ts'
import { feedKey, routesOf } from '../project/routes.ts'
import type { Project, Result } from '../project/types.ts'

export const costPerYear = ({ costing }: Pick<Project, 'costing'>): string => (costing?.cost ? `Cost per year (${costing.cost.year} $)` : 'Cost per year')
export const costColumn = ({ costing }: Pick<Project, 'costing'>): string => `Cost per year (${costing?.cost ? `${costing.cost.year} ` : ''}$)`

const FROM = { blocks: 'Costing tool, blocks', estimate: 'Costing tool, estimate' }
/** Where the cost of the transit routes that a result is about comes from. Null when it is all worked out here. */
export function costFrom(project: Project, result: Result): string | null {
  const chosen = routesOf(result)
  if (!project.costing || !chosen) return null
  const meant = routesMeant(project, result.kind === 'ridership' ? { ...chosen, network: 'compare' } : chosen)
  const layerIds = [...new Set(meant.flatMap(({ key }) => feedKey(key)?.layerId ?? []))]
  return linkedCosts(project, layerIds).linked ? FROM[basisIn(project.costing)] : null
}
