// What orders and colors the transit routes of a Route reach result.
import type { RouteKey, RouteReach, RouteReached, RouteSegment } from './types.ts'

/** Residents and jobs together. Less than none for one without two stops. */
export const reachOf = ({ reached }: Pick<RouteReached, 'reached'>): number => (reached ? reached.residents + reached.jobs : -1)

const known = new WeakMap<RouteReach, (RouteSegment & { route: RouteKey })[] | null>()
/** Every stretch of every route, which are its rows and the lines on its map. Null when it is about whole routes. */
export function segmentsIn(output: RouteReach | null | undefined): (RouteSegment & { route: RouteKey })[] | null {
  if (!output) return null
  let found = known.get(output)
  if (found === undefined) known.set(output, (found = output.routes.some(({ segments }) => segments) ? output.routes.flatMap(({ key, segments }) => (segments?.all ?? []).map((one) => ({ route: key, ...one }))) : null))
  return found
}
