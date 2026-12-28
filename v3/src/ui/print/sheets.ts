// What a route sheet says: a transit route as the panels show it, on one page.
import { ANALYSES } from '../../analyses/index.ts'
import { changeFt, routesClose } from '../../engines/transfers.ts'
import type { Band, DayType } from '../../engines/schedule.ts'
import { DAY_TYPES } from '../../engines/schedule.ts'
import { askFigures, feeds, openedFeed, readFeed, routesAtStop, routeShown, routesMeant, stopShown, type RouteShown } from '../../feeds.ts'
import { miles, whole } from '../../format.ts'
import { MODE_NAMES } from '../../project/modes.ts'
import { hoursOf } from '../../project/timeline.ts'
import { riddenOn, ridersOf } from '../../project/riders.ts'
import { feedKey, feedsIn, hasTwoNetworks, membershipOf, stopKey, type FeedLayer } from '../../project/routes.ts'
import { milesOf, patternsOf, runMinutesOf, speedOf, stopsOf, tripPath } from '../../project/transit.ts'
import { assumed } from '../../project/assumptions.ts'
import type { LngLat, NetworkCost, Project, RouteCostFigures, StopKey } from '../../project/types.ts'
import type { RouteAlone } from '../../view.ts'
import { run } from '../../worker/run.ts'
import { NETWORK_OPTIONS } from '../details/networks.ts'
import { lastOf } from '../schedule/times.ts'
import { adjustedFor, askedOf, timetables, type Said } from './said.ts'

export interface SheetDay { bands: readonly Band[]; span: readonly [first: number, last: number] | null; riders: number | undefined; figures: RouteCostFigures['days'][DayType] }
export interface Sheet extends RouteShown {
  /** What it is, in small print: its mode, and its network where there are two. */
  about: string[]
  values: [label: string, value: string][]
  days: Record<DayType, SheetDay>
  figures: RouteCostFigures | null
  /** Of the days with a count. */
  yearly: { riders: number; perHour: number | null } | null
  transfers: RouteShown[]
  busiest: { name: string; riders: number }[]
  notes: string
  method: Said[]
  adjusted: Said[]
  sources: string[]
  alone: RouteAlone
  picture: string
}
const MOST_STOPS = 8
const BLANK: RouteCostFigures['days'] = { weekday: null, saturday: null, sunday: null }
/** One value for both directions when it reads the same, else one for each. */
const each = (values: readonly string[]) => [...new Set(values)].join(' / ')

interface Stop { key: StopKey; name: string; at: LngLat; routes: string[] }
/** Every stop of the project with the transit routes at it, by their keys. */
function stopsWithRoutes(project: Project, layers: readonly FeedLayer[]): Stop[] {
  const drawn = new Map<string, Stop>()
  for (const route of Object.values(project.transitRoutes)) for (const id of new Set(patternsOf(route).flatMap((pattern) => stopsOf(project, pattern)))) {
    const point = project.features[id]
    if (point?.type !== 'point') continue
    const known = drawn.get(id)
    if (known) known.routes.push(route.id)
    else drawn.set(id, { key: id, name: point.name, at: point.at, routes: [route.id] })
  }
  return [...drawn.values(), ...layers.flatMap((layer) => {
    const feed = openedFeed(layer)
    return feed ? feed.stops.map((stop): Stop => ({ key: stopKey(layer.id, stop.id), name: stop.name, at: stop.at, routes: routesAtStop(layer, feed, stop) })) : []
  })]
}

/** Null for one that is not there any more, or in a feed that cannot be read. */
function pathsOf(project: Project, key: string): { paths: readonly (readonly LngLat[])[]; values: [string, string][] } | null {
  const route = project.transitRoutes[key]
  if (route) {
    const patterns = patternsOf(route)
    return {
      paths: patterns.map((pattern) => tripPath(project, pattern)),
      values: [
        ['Length', each(patterns.map((pattern) => miles(milesOf(project, pattern))))],
        ['Run time', each(patterns.map((pattern) => `${whole(runMinutesOf(project, route, pattern))} min`))],
        ['Speed', `${speedOf(project, route).toFixed(1)} mph`],
      ],
    }
  }
  const inFeed = feedKey(key)
  const layer = feedsIn(project).find(({ id }) => id === inFeed?.layerId)
  const [feed, found] = [layer && openedFeed(layer), layer && feeds.get().figures[layer.source.fileId]?.found?.routes[inFeed!.id]]
  const own = feed?.routes[feed.routeAt.get(inFeed!.id) ?? -1]
  if (!own) return null
  return {
    paths: own.paths,
    values: found ? [['Length', miles(found.miles)], ['Run time', `${whole(found.runMinutes)} min`], ...(found.runMinutes ? [['Speed', `${((found.miles / found.runMinutes) * 60).toFixed(1)} mph`] as [string, string]] : [])] : [],
  }
}

/** A sheet for each of these transit routes, in the same order, without its picture. */
export async function sheetsOf(project: Project, keys: readonly string[], signal: AbortSignal): Promise<Sheet[]> {
  const layers = feedsIn(project)
  await Promise.all(layers.map(({ source }) => readFeed(source.fileId)))
  const own = layers.filter(({ id }) => keys.some((key) => feedKey(key)?.layerId === id))
  await Promise.all(own.map((layer) => askFigures(project, layer)))
  const about = (key: string) => ({ kind: 'cost' as const, id: '', name: '', inputsHash: '', output: null, inputs: { routes: [key] } })
  // Chosen by name, so whichever network they are in.
  const answer = await run('cost', ANALYSES.cost.ask(project, { ...about(''), inputs: { routes: [...keys] } })!, { signal })
  if ('problem' in answer) throw new Error(`No costs: ${answer.problem}`)
  const cost: NetworkCost = answer.output
  const stops = stopsWithRoutes(project, layers)
  const allows = (network?: 'existing' | 'compare') => new Set(routesMeant(project, { routes: 'all', ...(network && { network }) }).map(({ key }) => key))
  const inNetwork = { existing: allows('existing'), proposed: allows(), both: allows('compare') }
  const sheets: Sheet[] = []
  for (const key of keys) {
    if (signal.aborted) return []
    const shown = routeShown(project, key)
    const where = pathsOf(project, key)
    if (!shown || !where?.paths.some((path) => path.length > 1)) continue
    const [drawn, inFeed] = [project.transitRoutes[key], feedKey(key)]
    const network = membershipOf(project, key)
    const mine = stops.filter(({ routes }) => routes.includes(key))
    const figures = cost.routes[key] ?? null
    const found = inFeed && feeds.get().figures[own.find(({ id }) => id === inFeed.layerId)!.source.fileId]?.found?.routes[inFeed.id]
    const day = (type: DayType): SheetDay => {
      const bands = drawn ? hoursOf(project, drawn, type) : found?.bands[type] ?? []
      return { bands, span: drawn ? (bands.length ? [bands[0]!.from, lastOf(bands.at(-1)!)] : null) : found?.span[type] ?? null, riders: shown.riders?.[type], figures: (figures?.days ?? BLANK)[type] }
    }
    const ridden = figures && riddenOn(figures, shown.riders, project.study.cost.days)
    const near = routesClose(mine.map(({ at }) => at), stops, changeFt(assumed(project.study, 'walkBetweenStops')))
    sheets.push({
      ...shown,
      about: [MODE_NAMES[shown.mode], ...(hasTwoNetworks(project) ? [NETWORK_OPTIONS.find(({ value }) => value === network)?.label ?? ''] : [])].filter(Boolean),
      values: [...where.values, ['Stops', whole(mine.length)]],
      days: Object.fromEntries(DAY_TYPES.map((type) => [type, day(type)])) as Sheet['days'],
      figures, yearly: ridden && { riders: ridden.riders, perHour: ridden.hours ? ridden.riders / ridden.hours : null },
      transfers: routesMeant(project, { routes: 'all', network: 'compare' }).filter((one) => one.key !== key && near.has(one.key) && inNetwork[network ?? 'both'].has(one.key)),
      busiest: mine.flatMap((stop) => { const riders = ridersOf(project, stop.key)?.weekday; return riders ? [{ name: stopShown(project, stop.key)?.name ?? stop.name, riders }] : [] }).sort((a, b) => b.riders - a.riders).slice(0, MOST_STOPS),
      notes: drawn?.notes?.trim() ?? '',
      method: askedOf(project, about(key)).filter(([label]) => label !== 'Network' && label !== 'Transit routes'),
      adjusted: adjustedFor(project, about(key)),
      sources: inFeed ? timetables(project, new Set([inFeed.layerId]), project.study.day) : [],
      alone: { color: shown.color, paths: where.paths, stops: mine.map(({ name, at }) => ({ name, at })) },
      picture: '',
    })
  }
  return sheets
}
