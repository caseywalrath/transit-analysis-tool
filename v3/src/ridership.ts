// The riders of a project: from the counts, what an answer found about each transit route, and which is a change of which.
// Worked out where it is shown, so that a new count, pair or peer changes it at once.
import { changed, changedTogether, exactly, fromPeers, isLarge, isOtherKind, peersOf, together, type Counted, type Peers, type Range, type RouteOnWeekday } from './engines/ridership.ts'
import { statusOf, type RouteGroup, type RoutePair, type Status } from './engines/routePairs.ts'
import { openedFeed, pairsGrouped, routesMeant, type PairMeant } from './feeds.ts'
import { elasticitiesOf } from './project/assumptions.ts'
import { ridersOf } from './project/riders.ts'
import { feedsIn, hasTwoNetworks, membershipOf, networkMeant } from './project/routes.ts'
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
  /** Of several that stand in for each other: this is about all of them. */
  group?: RouteGroup | undefined
  /** One of such a group, whose riders after the change are estimated only for the group. */
  isMember?: true | undefined
}
/** A range as three scenarios. Riders are as likely above the typical one as below it. */
export const SCENARIOS = [['low', 'Conservative'], ['middle', 'Typical'], ['high', 'Optimistic']] as const satisfies readonly (readonly [keyof Range, string])[]
/** An estimate is no surer than three digits, and one from peers alone than two. */
export const roughly = (riders: number, isFromPeers: boolean): number => Number(riders.toPrecision(isFromPeers ? 2 : 3))
export interface RidersOfAll { before: number; after: Range; isFromPeers: boolean; /** Dollars on a weekday. */ cost: { before: number; after: number }; trips: { before: number; after: number }; hours: { before: number; after: number } }

/** On a weekday. A copy that stands in for a transit route of a feed carries what that did, until it has a count of its own. */
export function countOf(project: Project, key: RouteKey | null): number | undefined {
  if (key === null) return undefined
  const own = ridersOf(project, key)?.weekday
  if (own !== undefined) return own
  const replaced = (project.transitRoutes[key]?.replaces ?? []).map((one) => ridersOf(project, one)?.weekday)
  return replaced.length && replaced.every((riders) => riders !== undefined) ? replaced.reduce((sum, riders) => sum + riders, 0) : undefined
}
/** Which transit route is a change of which. One with a count is its own past, when it is a change of no other and no other is one of it. */
function pairsOf(project: Project, routes: RouteChoice): Pick<PairMeant, 'existing' | 'proposed' | 'group' | 'isMember'>[] {
  if (!hasTwoNetworks(project) && networkMeant(project, undefined) === 'existing') return routesMeant(project, { routes }).map(({ key }) => ({ existing: key, proposed: key }))
  const pairs = pairsGrouped(project, routes)
  const taken = new Set(pairs.map(({ existing }) => existing))
  const isOwn = ({ existing, proposed, isMember }: (typeof pairs)[number]) => !isMember && existing === null && !taken.has(proposed) && countOf(project, proposed) !== undefined && project.study.pairs?.[proposed!] !== null
  const originalsOf = (key: RouteKey | null) => project.transitRoutes[key!]?.replaces ?? []
  const hasCount = (key: RouteKey | null) => ridersOf(project, key!)?.weekday !== undefined
  // The riders of an original are in the past once: as its own, or else as those of the first that stands in for it.
  const claimed = new Set([...taken, ...pairs.filter((pair) => isOwn(pair) && hasCount(pair.proposed)).map(({ proposed }) => proposed)])
  return pairs.map((pair) => {
    const originals = originalsOf(pair.proposed)
    if (!isOwn(pair) || originals.some((key) => (hasCount(pair.proposed) ? taken : claimed).has(key))) return pair
    if (!hasCount(pair.proposed)) for (const key of originals) claimed.add(key)
    return { ...pair, existing: pair.proposed }
  })
}
const onWeekday = ({ trips, pace, isLoop, isRail }: RiderFigures, nearby: NearbyRiders | null): RouteOnWeekday => ({ trips, pace, isLoop: !!isLoop, isRail: !!isRail, near: nearby?.all ?? 0, demand: nearby?.perAcre ?? 0 })

/** Several transit routes as if they were one: trips add up, and a trip counts for the likely riders and the speed of its own route. Null where one is not known. */
export function riddenTogether(all: readonly RiderFigures[]): RiderFigures | null {
  const trips = all.reduce((sum, one) => sum + one.trips, 0)
  const [first] = all
  if (!first || !trips || all.some((one) => !!one.isLoop !== !!first.isLoop || !!one.isRail !== !!first.isRail)) return null
  const average = (of: (one: RiderFigures) => number) => all.reduce((sum, one) => sum + one.trips * of(one), 0) / trips
  const nearOf = (of: (one: RiderFigures) => NearbyRiders | null): NearbyRiders | null =>
    (all.every((one) => of(one)) ? { all: average((one) => of(one)!.all), perAcre: average((one) => of(one)!.perAcre) } : null)
  const ahead = all.some((one) => one.ahead) ? nearOf((one) => one.ahead ?? one.nearby) : null
  return {
    trips, hours: all.reduce((sum, { hours }) => sum + hours, 0), cost: all.reduce((sum, { cost }) => sum + cost, 0), pace: all.every(({ pace }) => pace !== null) ? average(({ pace }) => pace!) : null,
    nearby: nearOf(({ nearby }) => nearby), ...(ahead && { ahead }), ...(first.isLoop && { isLoop: true }), ...(first.isRail && { isRail: true }),
  }
}
/** What a group carries after a change, from all that its routes carried. Null when it cannot be told, so that each is estimated alone. */
function groupEstimate(project: Project, routes: Record<RouteKey, RiderFigures>, group: RouteGroup): RiderEstimate | null {
  const figuresOf = (keys: readonly RouteKey[]) => { const own = keys.flatMap((key) => routes[key] ?? []); return own.length === keys.length ? riddenTogether(own) : null }
  const [was, is] = [figuresOf(group.existing), figuresOf(group.proposed)]
  const counts = group.existing.map((key) => countOf(project, key))
  if (!was || !is || counts.some((count) => count === undefined)) return null
  const before = counts.reduce<number>((sum, count) => sum + count!, 0)
  const [past, after] = [onWeekday(was, was.nearby), onWeekday(is, is.ahead ?? is.nearby)]
  // One in place of several may have half its likely riders near none of them alone, but near them together.
  const isElsewhere = group.proposed.some((key) => { const { onto, covered = 0 } = routes[key]!; return onto && (onto.length ? !group.existing.some((one) => onto.includes(one)) : covered < 0.5) })
  if (isElsewhere || isOtherKind(past, after)) return null
  const status = statusOf({ existing: '', proposed: '' }, [[was.trips, is.trips], [was.pace, is.pace], [past.near, after.near]])
  return { existing: group.existing[0]!, proposed: group.proposed[0]!, group, status, was, is, before, after: changed(before, past, after, elasticitiesOf(project.study)), peers: null, doubts: isLarge(past.trips, after.trips) ? ['large'] : [] }
}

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
  const counted = pairsOf(project, 'all').flatMap(({ existing: key, group }): Counted[] => {
    if (group) return []
    const [figures, riders] = [key === null ? undefined : routes[key], countOf(project, key)]
    return figures?.nearby && riders !== undefined && !left.has(key!) ? [{ ...onWeekday(figures, figures.nearby), key: key!, riders, hours: figures.hours }] : []
  })
  /** Whether the group before was estimated as one. Its members come right after it. */
  let isTogether = false
  const found = pairsOf(project, chosen).flatMap(({ existing, proposed, group, isMember }): RiderEstimate[] => {
    if (group) {
      const own = groupEstimate(project, routes, group)
      isTogether = !!own
      return own ? [own] : []
    }
    const [was, is] = [(existing && routes[existing]) || null, (proposed && routes[proposed]) || null]
    if (!was && !is) return []
    const status = statusOf({ existing, proposed }, was && is ? [[was.trips, is.trips], [was.pace, is.pace], [was.nearby?.all ?? null, (is.ahead ?? is.nearby)?.all ?? null]] : [])
    const one = { existing, proposed, status, was, is, peers: null, doubts: [] }
    const count = countOf(project, existing)
    if (isMember && isTogether) return [{ ...one, before: existing === null ? null : count!, after: null, isMember }]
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

// Leave room above the highest rate in the five-agency check (about 85). A monthly total can look like a weekday count.
const HIGH_BUS_RATE = 150

/** Check only individual counts in the result, including the peers actually used. A group has its own row for each member. */
export function highBusCounts(found: readonly RiderEstimate[]): RouteKey[] {
  const keys = new Set<RouteKey>()
  const check = (key: RouteKey, riders: number, { isRail, trips, hours }: Pick<RiderFigures, 'trips' | 'hours'> & { isRail?: boolean }) => {
    if (!isRail && trips > 0 && hours > 0 && riders / hours > HIGH_BUS_RATE) keys.add(key)
  }
  for (const { existing, was, before, group, peers } of found) {
    if (!group && existing && was && before !== null) check(existing, before, was)
    for (const peer of peers ?? []) check(peer.key, peer.riders, peer)
  }
  return [...keys]
}

const TRIP_RATIOS = [0.5, 1, 1.5, 2] as const

/** Hold the market and trip mix fixed. The timetable supplies the starting cost and hours. */
export function frequencyRows(project: Project, found: readonly RiderEstimate[]) {
  const [route] = found
  if (found.length !== 1 || !route || route.status !== 'new' || route.existing !== null || !route.proposed ||
      route.group || route.isMember || !route.peers?.length || !route.after || !route.is || route.is.isRail ||
      countOf(project, route.proposed) !== undefined) return []
  const { trips, hours, cost } = route.is
  const typical = route.after.middle
  if (trips <= 0 || hours <= 0 || typical < 0 || ![trips, hours, cost, typical].every(Number.isFinite)) return []
  const elasticity = elasticitiesOf(project.study).trips.middle
  return TRIP_RATIOS.map((ratio) => {
    const boardings = typical * ratio ** elasticity
    return {
      current: ratio === 1, trips: trips * ratio, boardings, hours: hours * ratio,
      perRider: boardings > 0 ? cost * ratio / boardings : null,
    }
  })
}

/** Only a real pair has comparable trip lengths. A route with its own count can also stand in for its past. */
export function comparedRunTime(project: Project, { existing, proposed, was, is, group, isMember }: RiderEstimate) {
  if (group || isMember || !existing || !proposed || !was?.runMinutes || !is?.runMinutes) return null
  if (existing === proposed && membershipOf(project, existing) !== 'both') return null
  return { before: was.runMinutes, after: is.runMinutes }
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
