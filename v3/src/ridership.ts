// The riders of a project: from the counts, what an answer found about each transit route, and which is a change of which.
// Worked out where it is shown, so that a new count, pair or peer changes it at once.
import { changed, changedTogether, exactly, fromPeers, isLarge, isOtherKind, peersOf, together, type Counted, type Peers, type Range, type RouteOnWeekday } from './engines/ridership.ts'
import { statusOf, type RoutePair, type Status } from './engines/routePairs.ts'
import { openedFeed, pairsMeant, routesMeant } from './feeds.ts'
import { elasticitiesOf } from './project/assumptions.ts'
import { ridersOf } from './project/riders.ts'
import { feedsIn, hasTwoNetworks, networkMeant } from './project/routes.ts'
import type { NearbyRiders, Project, RiderFigures, RidershipResult, RouteChoice, RouteKey } from './project/types.ts'

/** `none`: nothing is known of it without a count. `idle`: it has one and no trips to have carried them. `few`: too few others have one. `large`, `mixed` and `far`: less sure than the range says. */
export type Doubt = 'none' | 'idle' | 'few' | 'large' | 'mixed' | 'far'
export interface RiderEstimate extends Pick<RoutePair, 'existing' | 'proposed'> {
  status: Status
  was: RiderFigures | null
  is: RiderFigures | null
  /** The count. Zero for a new transit route, and null where there is none. */
  before: number | null
  after: Range | null
  /** Of a new transit route. */
  peers: Counted[] | null
  doubts: Doubt[]
}
/** A range as three scenarios. Riders are as likely above the typical one as below it. */
export const SCENARIOS = [['low', 'Conservative'], ['middle', 'Typical'], ['high', 'Optimistic']] as const satisfies readonly (readonly [keyof Range, string])[]
/** An estimate is no surer than three digits, and one from peers alone than two. */
export const roughly = (riders: number, isFromPeers: boolean): number => Number(riders.toPrecision(isFromPeers ? 2 : 3))
export interface RidersOfAll { before: number; after: Range; isFromPeers: boolean; /** Dollars on a weekday. */ cost: { before: number; after: number }; trips: { before: number; after: number }; hours: { before: number; after: number } }

/** On a weekday. A copy that stands in for a transit route of a feed carries what that did, until it has a count of its own. */
export function countOf(project: Project, key: RouteKey | null): number | undefined {
  if (key === null) return undefined
  const replaces = project.transitRoutes[key]?.replaces
  return ridersOf(project, key)?.weekday ?? (replaces ? ridersOf(project, replaces)?.weekday : undefined)
}
/** Which transit route is a change of which. One with a count is its own past, when it is a change of no other and no other is one of it. */
function pairsOf(project: Project, routes: RouteChoice): Pick<RoutePair, 'existing' | 'proposed'>[] {
  if (!hasTwoNetworks(project) && networkMeant(project, undefined) === 'existing') return routesMeant(project, { routes }).map(({ key }) => ({ existing: key, proposed: key }))
  const pairs = pairsMeant(project, routes)
  const taken = new Set(pairs.map(({ existing }) => existing))
  return pairs.map((pair) => (pair.existing === null && !taken.has(pair.proposed) && countOf(project, pair.proposed) !== undefined && project.study.pairs?.[pair.proposed!] !== null ? { ...pair, existing: pair.proposed } : pair))
}
const onWeekday = ({ trips, pace, isLoop, isRail }: RiderFigures, nearby: NearbyRiders | null): RouteOnWeekday => ({ trips, pace, isLoop: !!isLoop, isRail: !!isRail, near: nearby?.all ?? 0, demand: nearby?.perAcre ?? 0 })

const known = new WeakMap<RidershipResult, { project: Project; feeds: unknown[]; found: RiderEstimate[] }>()
/** One for each transit route that the result is about. */
export function ridersFor(project: Project, result: RidershipResult): RiderEstimate[] {
  const last = known.get(result)
  // The names of what is in a feed are known once it is open.
  const feeds = feedsIn(project).map(openedFeed)
  if (last?.project === project && feeds.every((feed, i) => feed === last.feeds[i])) return last.found
  const { inputs: { routes: chosen, without = [] }, output } = result
  const { routes } = output!
  const left = new Set(without)
  const elasticities = elasticitiesOf(project.study)
  const counted = pairsOf(project, 'all').flatMap(({ existing: key }): Counted[] => {
    const [figures, riders] = [key === null ? undefined : routes[key], countOf(project, key)]
    return figures?.nearby && riders !== undefined && !left.has(key!) ? [{ ...onWeekday(figures, figures.nearby), key: key!, riders, hours: figures.hours }] : []
  })
  const found = pairsOf(project, chosen).flatMap(({ existing, proposed }): RiderEstimate[] => {
    const [was, is] = [(existing && routes[existing]) || null, (proposed && routes[proposed]) || null]
    if (!was && !is) return []
    const status = statusOf({ existing, proposed }, was && is ? [[was.trips, is.trips], [was.pace, is.pace], [was.nearby?.all ?? null, (is.ahead ?? is.nearby)?.all ?? null]] : [])
    const one = { existing, proposed, status, was, is, peers: null, doubts: [] }
    const count = countOf(project, existing)
    if (existing !== null && count === undefined) return [{ ...one, before: null, after: null, doubts: ['none'] }]
    const before = count ?? 0
    if (was && !was.trips && before) return [{ ...one, before: null, after: null, doubts: ['idle'] }]
    if (!is) return [{ ...one, before, after: exactly(0) }]
    const after = onWeekday(is, is.ahead ?? is.nearby)
    if (was) {
      const past = onWeekday(was, was.nearby)
      const isChange = !isOtherKind(past, after) && (existing === proposed || !is.onto || is.onto.includes(existing!))
      if (isChange || !after.trips) return [{ ...one, before, after: after.trips ? changed(before, past, after, elasticities) : exactly(0), doubts: isLarge(past.trips, after.trips) ? ['large'] : [] }]
    }
    if (!after.trips) return [{ ...one, before, after: exactly(0) }]
    const like: Peers | null = peersOf(after, counted)
    if (!like) return [{ ...one, before, after: null, doubts: ['few'] }]
    return [{ ...one, before, after: fromPeers(like.peers, is.hours), peers: like.peers, doubts: [...(like.isMixed ? ['mixed' as const] : []), ...(like.isFar ? ['far' as const] : [])] }]
  })
  known.set(result, { project, feeds, found })
  return found
}

/** All of those with an estimate. Null without any. */
export function ridersInAll(project: Pick<Project, 'study'>, found: readonly RiderEstimate[]): RidersOfAll | null {
  const sure = found.filter((one): one is RiderEstimate & { before: number; after: Range } => one.before !== null && one.after !== null)
  if (!sure.length) return null
  const both = (id: 'trips' | 'hours' | 'cost') => ({ before: sure.reduce((sum, { was }) => sum + (was?.[id] ?? 0), 0), after: sure.reduce((sum, { is }) => sum + (is?.[id] ?? 0), 0) })
  return {
    before: sure.reduce((sum, { before }) => sum + before, 0), cost: both('cost'), trips: both('trips'), hours: both('hours'), isFromPeers: sure.every(({ peers }) => peers),
    after: together(sure.map(({ before, after, was, is, peers }) => ({ own: after, shared: was && is?.trips && !peers ? changedTogether(before, onWeekday(was, was.nearby), onWeekday(is, is.ahead ?? is.nearby), elasticitiesOf(project.study)) ?? undefined : undefined }))),
  }
}
