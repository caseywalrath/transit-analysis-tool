// Whether choosing an analysis goes back to the last result of its kind, or is about something else.
import { isPlace, isPoint, isRoute, isSameAnalysis, isStop } from '../analyses/index.ts'
import { routesMeant } from '../feeds.ts'
import { isPath } from '../project/shape.ts'
import type { AnalysisKind, Id, Project, Result, RoutesChosen } from '../project/types.ts'

const isPolygon = ({ features }: Project, key: string) => features[key]?.type === 'polygon'
/** Whether an analysis could be about one of these things. Anything else that is selected says nothing about it. */
function suits(project: Project, kind: AnalysisKind, key: string): boolean {
  switch (kind) {
    case 'adaArea': case 'cost': case 'ridership': case 'equity': return isRoute(project, key)
    case 'paratransit': return false
    case 'microtransit': case 'commingling': case 'flows': return isPolygon(project, key)
    case 'areaProfile': case 'demand': case 'times': return isPlace(project, key)
    case 'frequency': return isRoute(project, key) || isPolygon(project, key) || isPath(project.features[key])
    case 'coverage': return isRoute(project, key) || isPolygon(project, key)
    case 'reach': return isPoint(project, key)
    case 'routeReach': return isRoute(project, key) || isPath(project.features[key])
    case 'stops': return isRoute(project, key) || isStop(project, key)
  }
}
/** Everything that a result says it is about, each in a list of its own. */
function aboutOf(project: Project, { inputs }: Result): (readonly string[])[] {
  const own = inputs as { ids?: Id[]; zones?: Id[]; between?: Id[]; around?: Id[]; lines?: Id[]; stops?: Id[]; areaId?: Id } & Partial<RoutesChosen>
  const routes = own.routes && routesMeant(project, { routes: own.routes, ...(own.network && { network: own.network }) }).map(({ key }) => key)
  return [own.ids, own.zones, own.between, own.around, own.lines, own.stops, routes, own.areaId ? [own.areaId] : undefined].filter((one) => one !== undefined)
}
const isSame = (a: readonly string[], b: readonly string[]) => a.length === b.length && new Set([...a, ...b]).size === new Set(a).size
/** The result to go back to: the one that is selected, or else the last one, unless something else is selected that it is not about. One that
    is locked with old figures stays as it is, and a new one says how things are now. */
export function resultToReopen(project: Project, kind: AnalysisKind, keys: readonly string[], isOld: (id: Id) => boolean): Id | null {
  const is = (one: Id) => !!project.results[one] && isSameAnalysis(project.results[one].kind, kind)
  const chosen = keys.length === 1 && is(keys[0]!) ? keys[0]! : null
  const id = chosen ?? project.order.find(is)
  if (!id || isOld(id)) return null
  const own = keys.filter((key) => suits(project, kind, key))
  return !own.length || aboutOf(project, project.results[id]!).some((about) => isSame(about, own)) ? id : null
}
/** What one more about the same starts with, for those that do not ask. */
export const sameAbout = ({ inputs }: Result): object =>
  Object.fromEntries(Object.entries(inputs).filter(([name]) => ['routes', 'network', 'lines', 'stops', 'areaId', 'around', 'buffers'].includes(name)))
