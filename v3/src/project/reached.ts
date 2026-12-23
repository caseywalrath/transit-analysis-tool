// What orders and colors the transit routes of a Route reach result.
import type { RouteReached } from './types.ts'

/** Residents and jobs together. Less than none for one without two stops. */
export const reachOf = ({ reached }: Pick<RouteReached, 'reached'>): number => (reached ? reached.residents + reached.jobs : -1)
