// What runs in feeds on a day, by the keys that results use. Runs in the worker.
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import type { Feed } from '../engines/gtfs/feed.ts'
import { placesAlong } from '../engines/areas.ts'
import { linesIn } from '../engines/gtfs/figures.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { stopLabels } from '../engines/gtfs/names.ts'
import { isStationStop } from '../engines/gtfs/stops.ts'
import { hasCoords, stopAt } from '../engines/gtfs/trips.ts'
import { leastOf } from '../engines/often.ts'
import type { Delays } from '../engines/streets.ts'
import { byRoute, everyAt, type TransitLine } from '../engines/transitLines.ts'
import { ALONG_MI, type Around } from '../project/around.ts'
import { modeOfType } from '../project/modes.ts'
import { kindOfMode } from '../project/near.ts'
import { routeKey, stopKey, type FeedPart } from '../project/routes.ts'
import type { DayType, Id, LngLat, RouteKey, StopKey } from '../project/types.ts'
import { CannotAnswer } from './answering.ts'
import { feedOf } from './feeds.ts'
import type { Tools } from './near.ts'

export interface OpenPart extends FeedPart { feed: Feed; /** The transit routes meant. */ routeIds: string[] }
export async function openParts(parts: readonly FeedPart[], pause: Tools['pause']): Promise<OpenPart[]> {
  const opened: OpenPart[] = []
  for (const part of parts) {
    const feed = await feedOf(part.fileId, { pause })
    if (!feed) throw new CannotAnswer('feed')
    const out = new Set(part.without)
    opened.push({ ...part, feed, routeIds: (part.only ?? [...feed.routes.keys()]).filter((id) => !out.has(id)) })
  }
  return opened
}

export interface StopPlace { name: string; at: LngLat; isStation: boolean }
export interface FeedLines { lines: TransitLine[]; places: Map<StopKey, StopPlace>; isRail: (route: RouteKey) => boolean }
export async function linesOfFeeds(opened: readonly OpenPart[], day: DayType, parts: readonly number[], pause: Tools['pause']): Promise<FeedLines> {
  const lines: TransitLine[] = []
  const places = new Map<StopKey, StopPlace>()
  const rail = new Set<RouteKey>()
  for (const { layerId, feed, dates, routeIds } of opened) {
    const names = stopLabels(feed)
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    for (const routeId of routeIds) {
      await pause()
      const key = routeKey(layerId, routeId)
      const own = linesIn(feed, key, waysIn(feed, routeId, only), day, parts)
      if (!own.length) continue
      if (kindOfMode(modeOfType(field(feed.routes.get(routeId)!, 'route_type'))) === 'rail') rail.add(key)
      for (const line of own) {
        const placed = line.stops.flatMap((id, i) => (hasCoords(feed.stops.get(id)) ? [{ id, after: line.after?.[i] ?? 0 }] : []))
        for (const { id } of placed) {
          const at = stopKey(layerId, id)
          const stop = feed.stops.get(id)!
          if (!places.has(at)) places.set(at, { name: names.get(id)?.name || id, at: [stop.lon!, stop.lat!], isStation: isStationStop(feed, id) })
        }
        lines.push({ ...line, stops: placed.map(({ id }) => stopKey(layerId, id)), ...(line.after && { after: placed.map(({ after }) => after) }) })
      }
    }
  }
  return { lines, places, isRail: (route) => rail.has(route) }
}

/** How far counts as near a stop. Without delays it is a straight line. */
export interface StopNear { miles: number; delays: Delays | null }
export type StopNears = Record<'bus' | 'rail', StopNear>
const aroundStops = (stops: { id: StopKey; at: LngLat }[], { miles, delays }: StopNear): Around =>
  ({ straight: delays ? [] : stops.map((stop) => ({ ...stop, miles })), walks: delays && stops.length ? [{ places: stops, miles, delays }] : [], paths: [], parts: [] })
const alongPaths = (id: Id, paths: LngLat[][], { miles, delays }: StopNear): Around => ({
  straight: [], parts: [],
  paths: delays ? [] : paths.map((path) => ({ path, miles })),
  walks: delays && paths.length ? [{ places: paths.flatMap((path) => placesAlong(path, ALONG_MI)).map((at) => ({ id, at })), miles, delays }] : [],
})

/** Some stops of a feed, by their ids there. */
export interface FeedStops { layerId: Id; fileId: Id; ids: string[] }
/** Where they are, by key. Those without a place are left out. */
export async function placesIn(stops: readonly FeedStops[], pause: Tools['pause']): Promise<Map<StopKey, LngLat>> {
  const found = new Map<StopKey, LngLat>()
  for (const { layerId, fileId, ids } of stops) {
    const feed = await feedOf(fileId, { pause })
    if (!feed) throw new CannotAnswer('feed')
    for (const id of ids) { const stop = feed.stops.get(id); if (hasCoords(stop)) found.set(stopKey(layerId, id), [stop.lon, stop.lat]) }
  }
  return found
}

export interface NearFeeds { feeds: FeedPart[]; stops: FeedStops[]; near: StopNears; /** Along transit routes, as the map draws them, and not only at their stops. */ whole?: true }
/** What is near each of these transit routes and stops, by key: at every stop that a transit route has on any type of day. */
export async function aroundsOf({ feeds, stops, near, whole }: NearFeeds, pause: Tools['pause']): Promise<Map<string, Around>> {
  const found = new Map<string, Around>()
  const isRail = (feed: Feed, routeId: string) => kindOfMode(modeOfType(field(feed.routes.get(routeId)!, 'route_type'))) === 'rail'
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) {
    if (whole) {
      const paths = await routePaths(feed, pause, new Set(routeIds))
      for (const id of routeIds) found.set(routeKey(layerId, id), alongPaths(routeKey(layerId, id), paths.get(id) ?? [], near[isRail(feed, id) ? 'rail' : 'bus']))
      continue
    }
    for (const id of routeIds) {
      await pause()
      const own = new Set(waysIn(feed, id, dates).flatMap((way) => way.flatMap(({ stopIds }) => stopIds)))
      found.set(routeKey(layerId, id), aroundStops([...own].flatMap((stopId) => { const stop = feed.stops.get(stopId); return hasCoords(stop) ? [{ id: stopKey(layerId, stopId), at: [stop.lon, stop.lat] as LngLat }] : [] }), near[isRail(feed, id) ? 'rail' : 'bus']))
    }
  }
  for (const { layerId, fileId, ids } of stops) {
    const feed = await feedOf(fileId, { pause })
    if (!feed) throw new CannotAnswer('feed')
    const rails = new Set([...feed.routes.keys()].filter((id) => isRail(feed, id)))
    const wanted = new Set(ids)
    const served = new Set<string>()
    if (rails.size) for (const { routeId, ti } of feed.trips) {
      if (!rails.has(routeId) || ti < 0) continue
      for (let row = feed.st.tripStart[ti]!; row < feed.st.tripStart[ti + 1]!; row++) { const id = stopAt(feed, row); if (wanted.has(id)) served.add(id) }
    }
    for (const id of ids) { const stop = feed.stops.get(id); if (hasCoords(stop)) found.set(stopKey(layerId, id), aroundStops([{ id: stopKey(layerId, id), at: [stop.lon, stop.lat] }], near[served.has(id) ? 'rail' : 'bus'])) }
  }
  return found
}

export interface FeedsAsked { feeds: FeedPart[]; day: DayType; parts: number[]; frequentMin: number; near: StopNears }
export interface RouteAround { id: RouteKey; every: number | null; frequent: Around; other: Around }
/** What is near each transit route of some feeds, at the stops where it is frequent and at the others. */
export async function feedArounds({ feeds, day, parts, frequentMin, near }: FeedsAsked, pause: Tools['pause']): Promise<RouteAround[]> {
  const { lines, places, isRail } = await linesOfFeeds(await openParts(feeds, pause), day, parts, pause)
  return [...byRoute(lines)].map(([id, own]) => {
    const every = everyAt(own, parts)
    const around = (test: (one: number) => boolean) =>
      aroundStops([...every].filter(([, one]) => test(one)).map(([stop]) => ({ id: stop, at: places.get(stop)!.at })), near[isRail(id) ? 'rail' : 'bus'])
    return { id, every: leastOf(every.values()), frequent: around((one) => one <= frequentMin), other: around((one) => one > frequentMin) }
  })
}
