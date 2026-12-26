// The pair of trip profiles in the costing tool that a project is about: what it said last, and taking what it says now.
import { produce } from 'immer'
import { addFeed, setFeedFile } from './addShapes.ts'
import { removeItems } from './arrange.ts'
import { basisOf, SIDES, type CostingLink, type LinkBasis, type LinkCost, type LinkFigures, type LinkSide, type Named, type PublishedLink, type PublishedRoute, type RouteGap, type TakenLink } from './costingRecord.ts'
import { newId, newProject } from './create.ts'
import { networkMeant, routesOf, setFeedNetwork } from './routes.ts'
import type { CostingPair, CostSettings, FeedSource, FileRef, Id, LinkedRoute, LinkedSide, NetworkName, Project, Result } from './types.ts'

/** What the costing tool calls the only one of something. */
const ONLY = 'Default'
/** What a side is called here. */
export const sideName = ({ scenario, tripProfile }: LinkSide): string => [scenario.name, ...(tripProfile.name === ONLY ? [] : [tripProfile.name])].join(' · ')
/** Both sides, or the one there is. */
const sidesOf = (pair: CostingPair | undefined): { name: NetworkName; side: LinkedSide }[] => SIDES.flatMap((name) => { const side = pair?.[name]; return side ? [{ name, side }] : [] })
export const linkedSide = ({ costing }: Pick<Project, 'costing'>, layerId: Id): LinkedSide | null => sidesOf(costing).find(({ side }) => side.layerId === layerId)?.side ?? null
export const basisIn = ({ existing, proposed, costFrom }: CostingPair): LinkBasis => basisOf({ existing, proposed }, costFrom ?? null)
/** Whether blocks can be chosen: both sides have figures from them. */
export const hasBlocks = ({ existing, proposed }: CostingPair): boolean => basisOf({ existing, proposed }, null) === 'blocks'

/** The costing tool's figures for some linked feeds, by layer. Those of `whole` count what its transit routes share once. */
export type LinkedCosts = Record<Id, { whole: LinkFigures; routes: Record<string, LinkFigures> }>
export function linkedCosts({ costing }: Pick<Project, 'costing'>, layerIds: readonly Id[]): { linked?: LinkedCosts } {
  if (!costing) return {}
  const basis = basisIn(costing)
  const found = sidesOf(costing).flatMap(({ side: { layerId, figures, routes } }) => {
    const whole = figures[basis]
    if (!layerId || !layerIds.includes(layerId) || !whole) return []
    return [[layerId, { whole, routes: Object.fromEntries(routes.flatMap(({ id, figures: { [basis]: own } }) => (own ? [[id, own]] : []))) }] as const]
  })
  return found.length ? { linked: Object.fromEntries(found) } : {}
}

/** A transit route that cannot be drawn, and what it lacks. The costs of the costing tool can still have it, but only for a side with a layer. */
export interface NotDrawn { route: LinkedRoute; gap: RouteGap; isCosted: boolean }
/** Those that a result should be about. */
export function notDrawn(project: Project, result: Result): NotDrawn[] {
  const chosen = routesOf(result)
  // Paratransit starts from everything that runs today, whatever it is about.
  const always: NetworkName | null = result.kind === 'paratransit' ? networkMeant(project, 'existing') : null
  if (!project.costing || !chosen || (chosen.routes !== 'all' && !always)) return []
  const network = chosen.routes === 'all' ? networkMeant(project, result.kind === 'ridership' ? 'compare' : chosen.network) : null
  const basis = basisIn(project.costing)
  return sidesOf(project.costing).flatMap(({ name, side }) => (network === 'compare' || network === name || always === name ? side.routes.flatMap((route) => (route.gaps[0] ? [{ route, gap: route.gaps[0], isCosted: !!side.layerId && !!route.figures[basis] }] : [])) : []))
}

/** What is here, as the costing tool is told. */
export function takenOf(pair: CostingPair): TakenLink {
  const basis = basisIn(pair)
  const of = (side: LinkedSide | null) => side && Object.fromEntries(side.routes.map(({ id, number, name, marks, every }) => [id, { number, name, line: marks.line, trips: marks.trips, cost: marks.cost[basis], every }]))
  return { basis, chosen: !!pair.costFrom, existing: of(pair.existing), proposed: of(pair.proposed) }
}
/** The names of a side alone. */
export const namesOf = (side: LinkSide | null): LinkSide | null => side && { scenario: side.scenario, tripProfile: side.tripProfile, blockingScenario: side.blockingScenario }

/** What the costing tool decides. Spare vehicles, and a share that it has none of, stay as they are. */
export const withCostOf = (cost: CostSettings, { perHour, layoverPercent, deadheadPercent, days }: LinkCost): CostSettings => (
  { ...cost, perHour, hours: 'revenue', layover: layoverPercent === null ? cost.layover : { percent: layoverPercent }, deadheadPercent: deadheadPercent ?? cost.deadheadPercent, days: { ...days } }
)

const drawnIn = (routes: readonly Pick<PublishedRoute, 'id' | 'gaps' | 'marks'>[]) => JSON.stringify(routes.flatMap(({ id, gaps, marks }) => (gaps.length ? [] : [[id, marks.line, marks.trips]])).sort())
/** The sides with a feed that is not here yet. */
export function feedsWanted(pair: CostingPair | undefined, link: Pick<CostingLink, NetworkName>, published: PublishedLink): NetworkName[] {
  return SIDES.filter((name) => {
    const [own, was] = [published[name], pair?.[name]]
    if (!link[name] || !own?.feed || own.removed || (pair && !was)) return false
    return !was?.layerId || drawnIn(was.routes) !== drawnIn(own.routes)
  })
}
/** Without a feed there is nothing to draw any more, so its layer keeps the trips it has, and is not said to have others. Only its costs are new. */
const withOldTrips = (route: LinkedRoute, was: LinkedSide | null | undefined): LinkedRoute => {
  const old = was?.routes.find(({ id, gaps }) => id === route.id && !gaps.length)
  return old ? { ...route, gaps: old.gaps, every: old.every, marks: { ...old.marks, cost: route.marks.cost } } : route
}
export type Brought = Partial<Record<NetworkName, { file: FileRef; dates: FeedSource['dates'] }>>
/**
 * Takes what the costing tool says now. `brought` has the feeds that are not here yet, stored and read. A layer keeps its id, and with it the
 * choices, counts and classes of its transit routes. What is gone there stays as it was, and so does a side that was unlinked here.
 */
export function takePublished(draft: Project, linkId: Id, link: CostingLink, published: PublishedLink, brought: Brought): void {
  const before = draft.costing
  const pair: CostingPair = { linkId, project: link.costing, ...(before?.costFrom && { costFrom: before.costFrom }), cost: published.cost, existing: null, proposed: null }
  // The list shows the last one added first.
  for (const name of SIDES) {
    const [side, own, was] = [namesOf(link[name]), published[name], before?.[name]]
    if (before && !was) continue
    if (!side || !own || own.removed) {
      pair[name] = was ?? null
      continue
    }
    const feed = brought[name]
    let layerId = was?.layerId ?? null
    if (feed && layerId) setFeedFile(draft, layerId, feed.file, feed.dates)
    else if (feed) {
      layerId = addFeed(draft, feed.file, sideName(side), feed.dates)
      setFeedNetwork(draft, layerId, name)
    }
    const layer = layerId && draft.layers[layerId]
    // Unless someone gave it another one.
    if (layer && was && layer.name === sideName(was)) layer.name = sideName(side)
    const routes = own.routes.map(({ patterns: _, ...route }) => route)
    pair[name] = { ...side, layerId, figures: own.figures, routes: own.feed ? routes : routes.map((route) => withOldTrips(route, was)) }
  }
  draft.costing = pair
  if (published.cost) draft.study.cost = withCostOf(draft.study.cost, published.cost)
}

/** What a project for a pair is called: the costing project, and what is proposed. */
export const nameFor = (project: Named, side: LinkSide | null): string => [project.name, ...(side ? [sideName(side)] : [])].join(' · ')
/** A project for another pair of the same costing project. The study area, places, layers and settings of the last one stay; what was about its pair does not. */
export function projectForPair(last: Project | null, link: CostingLink): Project {
  const name = nameFor(link.costing, link.proposed ?? link.existing)
  return last ? produce(last, (draft) => {
    removeItems(draft, [...Object.keys(draft.results), ...Object.keys(draft.transitRoutes), ...sidesOf(draft.costing).flatMap(({ side: { layerId } }) => layerId ?? [])])
    delete draft.costing
    Object.assign(draft, { id: newId(), name })
  }) : newProject(name)
}
