// What runs in feeds on a day, by the keys that results use. Runs in the worker.
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { NOT_FOR_RIDERS, type Feed } from '../engines/gtfs/feed.ts'
import { placesAlong } from '../engines/areas.ts'
import { linesIn } from '../engines/gtfs/figures.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { stopLabels } from '../engines/gtfs/names.ts'
import { isStationStop } from '../engines/gtfs/stops.ts'
import { hasCoords, stopAt } from '../engines/gtfs/trips.ts'
import { everyIn, togetherAt, type Hours } from '../engines/frequency.ts'
import { startsOf } from '../engines/gtfs/drawn.ts'
import { leastOf, oftenOf } from '../engines/often.ts'
import { distFt } from '../engines/paths.ts'
import type { Band } from '../engines/schedule.ts'
import type { Delays } from '../engines/streets.ts'
import { byRoute, type TransitLine } from '../engines/transitLines.ts'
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
/** `timed` is for comparing the trips of different transit routes. */
export async function linesOfFeeds(opened: readonly OpenPart[], day: DayType, parts: readonly number[], pause: Tools['pause'], timed = false): Promise<FeedLines> {
  const lines: TransitLine[] = []
  const places = new Map<StopKey, StopPlace>()
  const rail = new Set<RouteKey>()
  for (const { layerId, feed, dates, routeIds } of opened) {
    const names = stopLabels(feed)
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    for (const routeId of routeIds) {
      await pause()
      const key = routeKey(layerId, routeId)
      const own = linesIn(feed, key, waysIn(feed, routeId, only), day, parts, timed)
      if (!own.length) continue
      if (kindOfMode(modeOfType(field(feed.routes.get(routeId)!, 'route_type'))) === 'rail') rail.add(key)
      for (const line of own) {
        const placed = line.stops.flatMap((id, i) => (hasCoords(feed.stops.get(id)) ? [{ id, after: line.after?.[i] ?? 0 }] : []))
        for (const { id } of placed) {
          const at = stopKey(layerId, id)
          const stop = feed.stops.get(id)!
          if (!places.has(at)) places.set(at, { name: names.get(id)?.name || id, at: [stop.lon!, stop.lat!], isStation: isStationStop(feed, id) })
        }
        lines.push({ ...line, stops: placed.map(({ id }) => stopKey(layerId, id)), ...(line.after && { after: placed.map(({ after }) => after) }), ...(line.closed && { closed: new Set([...line.closed].map((id) => stopKey(layerId, id))) }) })
      }
    }
  }
  return { lines, places, isRail: (route) => rail.has(route) }
}

/** How far counts as near a stop. Without delays it is a straight line. */
export interface StopNear { miles: number; delays: Delays | null }
export type StopNears = Record<'bus' | 'rail', StopNear>
export const aroundStops = (stops: { id: StopKey; at: LngLat }[], { miles, delays }: StopNear): Around =>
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
      for (let row = feed.st.tripStart[ti]!; row < feed.st.tripStart[ti + 1]!; row++) { const id = stopAt(feed, row); if (feed.st.not[row] !== NOT_FOR_RIDERS && wanted.has(id)) served.add(id) }
    }
    for (const id of ids) { const stop = feed.stops.get(id); if (hasCoords(stop)) found.set(stopKey(layerId, id), aroundStops([{ id: stopKey(layerId, id), at: [stop.lon, stop.lat] }], near[served.has(id) ? 'rail' : 'bus'])) }
  }
  return found
}

/** What the transit routes and stops are called, by key. */
export async function namesIn({ feeds, stops }: NearFeeds, pause: Tools['pause']): Promise<Map<string, string>> {
  const found = new Map<string, string>()
  for (const { layerId, feed, routeIds } of await openParts(feeds, pause)) for (const id of routeIds) {
    const row = feed.routes.get(id)!
    found.set(routeKey(layerId, id), [field(row, 'route_short_name'), field(row, 'route_long_name')].filter(Boolean).join(' ') || id)
  }
  for (const { layerId, fileId, ids } of stops) {
    const named = stopLabels((await feedOf(fileId, { pause }))!)
    for (const id of ids) found.set(stopKey(layerId, id), named.get(id)?.name || id)
  }
  return found
}

/** A drawn transit route on a day. */
export interface DrawnRoute {
  id: Id
  /** With the minutes to each stop. */
  lines: TransitLine[]
  stops: { id: Id; at: LngLat }[]
  /** What is near its stops. */
  around: Around
  /** Without any stops, what is along each pattern. */
  along: { bands: readonly Band[]; around: Around }[]
  /** It has no times on any day. It may still run, so it is only not known how often. */
  isUntimed: boolean
}
/** Transit routes, and when. Without `hours`, each is as frequent as in the best part of the day. */
export interface OftenAsked { drawn: DrawnRoute[]; feeds: { feeds: FeedPart[]; near: StopNears } | null; day: DayType; parts: number[]; hours: Hours | null }
/** `every` is its own. `bands` are what is near it where trips are up to each number of minutes apart, and where they are further apart. */
export interface RouteAround { id: RouteKey; every: number | null; bands: Around[] }
/** What is near each transit route, by how often trips leave, those of all of them that leave a stop the same way taken together. `edges` are in minutes. */
export async function routeArounds({ drawn, feeds, day, parts, hours }: OftenAsked, edges: readonly number[], pause: Tools['pause']): Promise<RouteAround[]> {
  const { lines, places, isRail } = await linesOfFeeds(await openParts(feeds?.feeds ?? [], pause), day, parts, pause, true)
  const sameAs = sameStops(drawn.flatMap(({ stops }) => stops), places)
  const own = new Map(drawn.flatMap(({ stops }) => stops.map(({ id, at }) => [id, at])))
  const renamed = drawn.map((route) => ({ ...route, lines: route.lines.map((line) => ({ ...line, stops: line.stops.map((id) => sameAs.get(id) ?? id) })) }))
  const options = { parts, hours, at: (stop: string) => places.get(stop)?.at ?? own.get(stop) }
  const together = togetherAt([...renamed.flatMap((route) => route.lines), ...lines], options)
  await pause()
  const bandOf = (every: number) => edges.filter((edge) => every > edge).length
  const banded = (of: (band: number) => Around) => Array.from({ length: edges.length + 1 }, (_, band) => of(band))
  const at = (stop: string) => { const every = together.get(stop); return every === undefined ? null : bandOf(every) }
  const found = renamed.map(({ id, lines: some, around, along, isUntimed }): RouteAround => {
    const mine = togetherAt(some, options)
    const often = along.map(({ bands, around: beside }) => ({ beside, every: hours ? everyIn(startsOf(bands), hours) : oftenOf(bands) }))
    const last = isUntimed ? edges.length : null
    return {
      id, every: leastOf([...mine.values(), ...often.flatMap(({ every }) => every ?? [])]),
      bands: banded((band) => {
        const stops = onlyStops(around, (stop) => { const same = sameAs.get(stop) ?? stop; return (mine.has(same) ? at(same) : last) === band })
        return { ...stops, paths: often.flatMap(({ beside, every }) => ((every === null ? last : bandOf(every)) === band ? beside.paths : [])), walks: [...stops.walks, ...often.flatMap(({ beside, every }) => ((every === null ? last : bandOf(every)) === band ? beside.walks : []))] }
      }),
    }
  })
  for (const [id, some] of byRoute(lines)) {
    await pause()
    const mine = togetherAt(some, options)
    const near = feeds!.near[isRail(id) ? 'rail' : 'bus']
    const stops = [...mine.keys()].map((stop) => ({ id: stop, at: places.get(stop)!.at, band: at(stop)! }))
    found.push({ id, every: leastOf(mine.values()), bands: banded((band) => aroundStops(stops.filter((stop) => stop.band === band).map(({ id: stop, at: place }) => ({ id: stop, at: place })), near)) })
  }
  return found
}
const onlyStops = ({ straight, walks }: Around, isIn: (stop: string) => boolean): Around => ({
  straight: straight.filter(({ id }) => isIn(id)), walks: walks.map((walk) => ({ ...walk, places: walk.places.filter(({ id }) => isIn(id)) })).filter(({ places }) => places.length), paths: [], parts: [],
})
/** A drawn stop this close to one of a feed is that stop. A copied transit route has the same ones. */
const SAME_FT = 60
function sameStops(drawn: readonly { id: Id; at: LngLat }[], places: ReadonlyMap<StopKey, StopPlace>): Map<Id, StopKey> {
  const found = new Map<Id, StopKey>()
  if (places.size) for (const { id, at } of drawn) {
    let [best, least]: [StopKey | null, number] = [null, SAME_FT]
    for (const [key, place] of places) if (Math.abs(place.at[1] - at[1]) < 0.0005) { const away = distFt(at, place.at); if (away <= least) [best, least] = [key, away] }
    if (best) found.set(id, best)
  }
  return found
}
