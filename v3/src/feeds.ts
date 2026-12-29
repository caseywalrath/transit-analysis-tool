// Open transit feeds, as the page knows them: read once in the background, and shared by the map, the list, the panels and the table.
import type { Feature, FeatureCollection } from 'geojson'
import type { FeedDrawing, FeedRoute, FeedStop } from './data/feeds.ts'
import type { FeedFigures } from './engines/gtfs/figures.ts'
import { groupsOf, pairRoutes, type RouteGroup, type RoutePair } from './engines/routePairs.ts'
import { layerLook } from './project/looks.ts'
import { partsOf } from './project/network.ts'
import { chosenIn, chosenRoutes, feedKey, isFeed, isInNetwork, networkMeant, replacedIn, routeKey, routesOf, stopKey, type Chosen, type FeedLayer } from './project/routes.ts'
import { patternsOf } from './project/transit.ts'
import type { Id, Layer, LngLat, Mode, NetworkChoice, NetworkName, Project, Riders, RouteChoice, RouteKey, RoutesChosen, StopKey } from './project/types.ts'
import { createStore } from './view.ts'
import { isCanceled } from './worker/client.ts'
import { run } from './worker/run.ts'

export interface OpenedFeed extends FeedDrawing {
  /** Its transit routes, then its stops. A shape's place here is how the map and the selection name it. */
  shapes: FeatureCollection
  routeAt: ReadonlyMap<string, number>
  stopAt: ReadonlyMap<string, number>
}
interface Feeds {
  /** By file. Null when it cannot be read. */
  opened: Readonly<Record<Id, OpenedFeed | null>>
  /** The latest of each layer, which may still be for other dates. Two layers can share a file and not its dates. */
  figures: Readonly<Record<Id, { fileId: Id; asked: string; found: FeedFigures | null }>>
  /** By file. Something went wrong on the way, so it may work the next time. */
  failed: Readonly<Record<Id, boolean>>
}
export const feeds = createStore<Feeds>({ opened: {}, figures: {}, failed: {} })
const reading = new Map<Id, Promise<OpenedFeed | null>>()
const setFailed = (fileId: Id, failed: boolean) => { if (!!feeds.get().failed[fileId] !== failed) feeds.set({ failed: { ...feeds.get().failed, [fileId]: failed } }) }

/** Null when the file is missing or cannot be read. */
export function readFeed(fileId: Id, options: { signal?: AbortSignal; onProgress?: (share: number) => void } = {}): Promise<OpenedFeed | null> {
  let one = reading.get(fileId)
  if (!one) {
    setFailed(fileId, false)
    one = run('readFeed', { fileId }, options).then((drawing) => {
      const feed = drawing && openedFrom(drawing)
      feeds.set({ opened: { ...feeds.get().opened, [fileId]: feed } })
      // A missing file may still come with a project file.
      if (!feed) reading.delete(fileId)
      return feed
    })
    reading.set(fileId, one)
    one.catch((error: unknown) => {
      reading.delete(fileId)
      if (!isCanceled(error)) setFailed(fileId, true)
    })
  }
  return one
}
function openedFrom(drawing: FeedDrawing): OpenedFeed {
  const { routes, stops } = drawing
  const shapes: Feature[] = [
    ...routes.map(({ id, color, paths }): Feature => ({ type: 'Feature', properties: { kind: 'route', id, ...(color && { color }) }, geometry: { type: 'MultiLineString', coordinates: paths } })),
    ...stops.map(({ id, at }): Feature => ({ type: 'Feature', properties: { kind: 'stop', id }, geometry: { type: 'Point', coordinates: at } })),
  ]
  return {
    ...drawing, shapes: { type: 'FeatureCollection', features: shapes },
    routeAt: new Map(routes.map(({ id }, i) => [id, i])), stopAt: new Map(stops.map(({ id }, i) => [id, routes.length + i])),
  }
}
/** Undefined until it has been read. */
export const openedFeed = ({ source: { fileId } }: Pick<Layer, 'source'>): OpenedFeed | null | undefined => feeds.get().opened[fileId]

/** What a shape of a feed is. */
export function thingAt(feed: OpenedFeed, shape: number): { kind: 'route'; route: FeedRoute } | { kind: 'stop'; stop: FeedStop } | null {
  const route = feed.routes[shape]
  if (route) return { kind: 'route', route }
  const stop = feed.stops[shape - feed.routes.length]
  return stop ? { kind: 'stop', stop } : null
}

/** Lets go of all feeds but these. Another one that is asked for again is read again. */
export function releaseFeeds(used: ReadonlySet<Id>): void {
  const { opened, figures, failed } = feeds.get()
  const gone = new Set([...Object.keys(opened), ...Object.values(figures).map(({ fileId }) => fileId)].filter((id) => !used.has(id)))
  if (!gone.size) return
  for (const id of gone) reading.delete(id)
  for (const [id, { fileId }] of Object.entries(figures)) if (gone.has(fileId)) wanted.delete(id)
  const rest = <T>(all: Readonly<Record<Id, T>>) => Object.fromEntries(Object.entries(all).filter(([id]) => used.has(id)))
  feeds.set({ opened: rest(opened), figures: Object.fromEntries(Object.entries(figures).filter(([, { fileId }]) => used.has(fileId))), failed: rest(failed) })
}

/** The file, dates and parts of the day last asked about, by layer. */
const wanted = new Map<Id, string>()
/** Asks for the figures of a feed on its dates, if they are not known. */
export async function askFigures({ study }: Pick<Project, 'study'>, { id, source: { fileId, dates } }: Pick<FeedLayer, 'id' | 'source'>): Promise<void> {
  const parts = partsOf(study)
  const layoverShare = study.cost.layover.percent
  const asked = JSON.stringify([fileId, dates, parts, layoverShare])
  wanted.set(id, asked)
  if (feeds.get().figures[id]?.asked === asked) return
  setFailed(fileId, false)
  try {
    const found = await run('feedFigures', { fileId, dates, parts, layoverShare }, { slot: `feedFigures:${id}` })
    // The dates may have changed back meanwhile.
    if (wanted.get(id) === asked) feeds.set({ figures: { ...feeds.get().figures, [id]: { fileId, asked, found } } })
  } catch (error) {
    if (isCanceled(error)) return
    setFailed(fileId, true)
    throw error
  }
}
/** Tries again after a failure. */
export async function retryFeed(project: Pick<Project, 'study'>, layer: FeedLayer): Promise<void> {
  if (await readFeed(layer.source.fileId)) await askFigures(project, layer)
}

/** What is not on the map: transit routes that are hidden or replaced, and stops that no other serves. */
export function leftOut(project: Pick<Project, 'transitRoutes'>, layer: FeedLayer): { routes: string[]; stops: string[] } {
  const routes = [...new Set([...layer.source.hiddenRouteIds ?? [], ...replacedIn(project, layer.id)])]
  const feed = openedFeed(layer)
  if (!feed || !routes.length) return { routes, stops: [] }
  const out = new Set(routes.map((id) => feed.routeAt.get(id)))
  return { routes, stops: feed.stops.filter((stop) => stop.routes.every((at) => out.has(at))).map(({ id }) => id) }
}

export interface RouteShown { key: RouteKey; number: string; name: string; mode: Mode; color: string; riders: Riders | undefined }
/** A transit route by its key, drawn or in a feed. Null for one in a feed that is not open yet. */
export function routeShown(project: Project, key: RouteKey): RouteShown | null {
  const inFeed = feedKey(key)
  if (!inFeed) {
    const route = project.transitRoutes[key]
    return route ? { key, number: route.number, name: route.name, mode: route.mode, color: route.color, riders: route.riders } : null
  }
  const layer = project.layers[inFeed.layerId]
  const feed = isFeed(layer) && openedFeed(layer)
  const route = feed && feed.routes[feed.routeAt.get(inFeed.id) ?? -1]
  return route && isFeed(layer) ? { key, number: route.number, name: route.name, mode: route.mode, color: route.color ?? layerLook(layer).color, riders: layer.source.riders?.routes[inFeed.id] } : null
}
export const titleOf = ({ number, name }: Pick<RouteShown, 'number' | 'name'>): string => [number, name].filter(Boolean).join(' ')

export interface StopShown { key: StopKey; name: string; code: string; at: LngLat; riders: Riders | undefined }
export function stopShown(project: Project, key: StopKey): StopShown | null {
  const inFeed = feedKey(key)
  if (!inFeed) {
    const point = project.features[key]
    return point?.type === 'point' ? { key, name: point.name, code: point.stopCode ?? '', at: point.at, riders: point.riders } : null
  }
  const layer = project.layers[inFeed.layerId]
  const feed = isFeed(layer) && openedFeed(layer)
  const stop = feed && feed.stops[(feed.stopAt.get(inFeed.id) ?? -1) - feed.routes.length]
  return stop && isFeed(layer) ? { key, name: stop.name, code: stop.code, at: stop.at, riders: layer.source.riders?.stops[inFeed.id] } : null
}
/** The stops that some transit routes serve, or null for all of a network. Those of a feed that is not open yet are not known. */
export function stopsServed(project: Project, routes: RouteChoice): Set<StopKey> | null {
  if (routes === 'all') return null
  const { drawn, feeds: parts } = chosenRoutes(project, routes)
  const served = new Set<StopKey>(drawn.flatMap((route) => patternsOf(route).flatMap(({ stopIds }) => stopIds)))
  for (const { layerId, only } of parts) {
    const layer = project.layers[layerId]
    const feed = isFeed(layer) && openedFeed(layer)
    if (!feed) continue
    const chosen = new Set(only!.flatMap((id) => feed.routeAt.get(id) ?? []))
    for (const { id, routes: own } of feed.stops) if (own.some((at) => chosen.has(at))) served.add(stopKey(layerId, id))
  }
  return served
}
/** What selects a stop on the map and in the panel. */
export function stopPlace(project: Pick<Project, 'layers'>, key: StopKey): [ids: Id[], shapes: number[]] {
  const inFeed = feedKey(key)
  const layer = inFeed && project.layers[inFeed.layerId]
  const shape = layer && isFeed(layer) ? openedFeed(layer)?.stopAt.get(inFeed.id) : undefined
  return inFeed ? [[inFeed.layerId], shape === undefined ? [] : [shape]] : [[key], []]
}
/** What is chosen, by key. Shapes of a feed stand for themselves, and a feed for all of its transit routes. */
export function keysChosen({ layers }: Pick<Project, 'layers'>, selected: readonly Id[], shapes: readonly number[]): string[] {
  return selected.flatMap((id) => {
    const layer = layers[id]
    const feed = isFeed(layer) && openedFeed(layer)
    if (!feed) return [id]
    if (!shapes.length) return feed.routes.map((route) => routeKey(id, route.id))
    return shapes.flatMap((at) => { const thing = thingAt(feed, at); return !thing ? [] : thing.kind === 'route' ? [routeKey(id, thing.route.id)] : [stopKey(id, thing.stop.id)] })
  })
}
/** Every transit route that is meant, in the order of the list. Those of a feed that is not open yet are left out. */
export function routesMeant(project: Project, { routes, network }: RoutesChosen): RouteShown[] {
  const meant = networkMeant(project, network)
  return shownIn(project, chosenRoutes(project, routes, meant === 'compare' ? 'either' : meant))
}
/** Those of one of two networks that are compared. */
const routesIn = (project: Project, routes: RouteChoice, network: NetworkName) => new Map(shownIn(project, chosenIn(project, routes, network)).map((route) => [route.key, route]))
/** The transit routes of two networks, each with the one it is a change of: what someone chose, what it replaces, or by number and name. */
export function pairsMeant(project: Project, routes: RouteChoice): RoutePair[] {
  const [existing, proposed] = [routesIn(project, routes, 'existing'), routesIn(project, routes, 'proposed')]
  const { pairs = {} } = project.study
  const links = linksOf(project).filter((one) => existing.has(one.existing) && proposed.has(one.proposed))
  // The rest of a group is not looked for by number or name: it is known what each stands in for.
  const alone = groupsOf(links).flatMap((group) => [...group.existing.map((key) => ({ existing: key, proposed: null })), ...group.proposed.map((key) => ({ existing: null, proposed: key }))])
  return pairRoutes(existing, proposed, [...Object.entries(pairs).map(([key, other]) => ({ proposed: key, existing: other })), ...links, ...alone])
}
/** What drawn transit routes stand in for, unless someone chose what one is a change of. */
const linksOf = ({ transitRoutes, study: { pairs = {} } }: Project) =>
  Object.values(transitRoutes).flatMap(({ id, replaces = [] }) => (id in pairs ? [] : replaces.map((existing) => ({ proposed: id as RouteKey, existing }))))
/** Where several stand in for one, or one for several, in the networks that are compared. */
export function groupsMeant(project: Project, routes: RouteChoice): RouteGroup[] {
  const [existing, proposed] = [routesIn(project, routes, 'existing'), routesIn(project, routes, 'proposed')]
  return groupsOf(linksOf(project).filter((one) => existing.has(one.existing) && proposed.has(one.proposed)))
}
/** The pairs, with each group before the pairs of its members. */
export interface PairMeant extends RoutePair { /** Of the group itself. */ group?: RouteGroup; isMember?: true }
export function pairsGrouped(project: Project, routes: RouteChoice): PairMeant[] {
  const pairs = pairsMeant(project, routes)
  const groups = groupsMeant(project, routes)
  if (!groups.length) return pairs
  const groupOf = ({ existing, proposed }: RoutePair) => groups.find((group) => (existing !== null && group.existing.includes(existing)) || (proposed !== null && group.proposed.includes(proposed)))
  const done = new Set<RouteGroup>()
  return pairs.flatMap((pair): PairMeant[] => {
    const group = groupOf(pair)
    if (!group) return [pair]
    if (done.has(group)) return []
    done.add(group)
    return [{ existing: group.existing[0]!, proposed: group.proposed[0]!, by: 'chosen', group }, ...pairs.filter((one) => groupOf(one) === group).map((one) => ({ ...one, isMember: true as const }))]
  })
}
/** What is chosen after a change. What a transit route is a change of, or becomes, comes and goes with it. */
export function withPairs(project: Project, before: RouteChoice, next: RouteChoice): RouteChoice {
  if (next === 'all') return next
  const other = new Map<RouteKey, RouteKey[]>()
  for (const { existing, proposed } of pairsMeant(project, 'all')) if (existing && proposed && existing !== proposed) other.set(existing, [proposed]).set(proposed, [existing])
  for (const { existing, proposed } of groupsMeant(project, 'all')) for (const key of [...existing, ...proposed]) other.set(key, [...existing, ...proposed].filter((one) => one !== key))
  const was = new Set(before === 'all' ? routesMeant(project, { routes: 'all', network: 'compare' }).map(({ key }) => key) : before)
  const is = new Set(next)
  const added = next.filter((key) => !was.has(key))
  for (const key of was) if (!next.includes(key)) for (const pair of other.get(key) ?? []) if (!added.includes(pair)) is.delete(pair)
  for (const key of added) for (const pair of other.get(key) ?? []) is.add(pair)
  return [...is]
}
/** The same transit routes in another network, or in both. All of them where none is in it. */
export function routesFor(project: Project, routes: RouteChoice, network: NetworkChoice | undefined): RouteChoice {
  if (routes === 'all') return routes
  const both = withPairs(project, [], routes) as RouteKey[]
  if (network === 'compare') return both
  const own = both.filter((key) => isInNetwork(project, key, network ?? 'proposed'))
  return own.length ? own : 'all'
}
/** Says what a proposed transit route is a change of. It is the only one that is. Results about some transit routes in both networks follow. */
export function setPair(draft: Project, proposed: RouteKey, existing: RouteKey | null): void {
  const { pairs = {} } = draft.study
  const before = pairsMeant(draft, 'all')
  draft.study.pairs = { ...Object.fromEntries(Object.entries(pairs).filter(([, other]) => other !== existing || existing === null)), [proposed]: existing }
  const after = pairsMeant(draft, 'all')
  for (const result of Object.values(draft.results)) {
    const chosen = routesOf(result)
    if (chosen && chosen.routes !== 'all' && (chosen.network === 'compare' || result.kind === 'ridership')) chosen.routes = repaired(chosen.routes, before, after)
  }
}
/** Without what was there only as what another one changed, and with what each is a change of now. */
function repaired(routes: RouteKey[], before: readonly RoutePair[], after: readonly RoutePair[]): RouteKey[] {
  const chosen = new Set(routes)
  const news = new Set(before.map(({ proposed }) => proposed))
  const old = new Set(before.flatMap(({ existing, proposed }) => (existing && proposed && chosen.has(proposed) && !news.has(existing) ? [existing] : [])))
  const next = new Set(routes.filter((key) => !old.has(key)))
  for (const { existing, proposed } of after) if (existing && proposed && (next.has(existing) || next.has(proposed))) next.add(existing).add(proposed)
  return next.size === chosen.size && routes.every((key) => next.has(key)) ? routes : [...next]
}
function shownIn(project: Project, { drawn, feeds: parts }: Chosen): RouteShown[] {
  const keys = [...drawn.map(({ id }) => id), ...parts.flatMap(({ layerId, only, without }) => {
    const feed = openedFeed(project.layers[layerId]!)
    const [some, out] = [only && new Set(only), new Set(without)]
    return feed ? feed.routes.flatMap(({ id }) => ((!some || some.has(id)) && !out.has(id) ? [routeKey(layerId, id)] : [])) : []
  })]
  return keys.flatMap((key) => routeShown(project, key) ?? [])
}
/** The transit routes of a feed that stop somewhere. */
export const routesAtStop = (layer: FeedLayer, feed: OpenedFeed, { routes }: FeedStop): RouteKey[] => routes.map((at) => routeKey(layer.id, feed.routes[at]!.id))
