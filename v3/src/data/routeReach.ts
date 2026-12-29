// How many residents and jobs each transit route connects people to, whatever it runs, and what it runs beside that. Runs in the worker.
import { rounded } from '../engines/clip.ts'
import { bothWays, directness, milesRidden, placesOf, reachedOn, walkMinutes, type Nearby } from '../engines/connections.ts'
import { supportedBy, type Support } from '../engines/demand.ts'
import { everyBothWays, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { routeFigures } from '../engines/gtfs/figures.ts'
import type { DrawnPart } from '../engines/gtfs/network.ts'
import { distMi } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { feedKey, routeKey, type FeedPart } from '../project/routes.ts'
import { reachOf } from '../project/reached.ts'
import type { DayType, LngLat, RouteReach, RouteReached } from '../project/types.ts'
import { answering } from './answering.ts'
import { networkCost, type CostQuestion } from './costs.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { acresOf, areasAround, piecesOf } from './near.ts'
import { alongFeed, segmentsOf, type Along } from './segments.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, openParts, type StopNears } from './transit.ts'

type Runs = Pick<RouteReached, 'every' | 'trips' | 'from' | 'to' | 'mph'>
/** A drawn transit route or line. */
export interface DrawnConnecting { key: string; around: Around; part: DrawnPart; runs: Runs; paths: LngLat[][]; along?: Along }
export interface RouteReachQuestion {
  drawn: DrawnConnecting[]
  feeds: { feeds: FeedPart[]; near: StopNears } | null
  day: DayType
  /** When it is asked how often they run. Otherwise in the best part of the day. */
  hours: Hours | null
  /** In minutes. */
  within: number
  /** When each part of the day starts, in minutes. */
  parts: number[]
  /** Walking. */
  mph: number
  /** What each frequency takes. */
  limits: Support[]
  ways: Ways
  census: CensusAsked
  /** What each of them costs is for the hours of its stretches. */
  segments?: { leastMi: number; cost: CostQuestion }
}
interface Connecting { along?: Along | undefined; key: string; around: Around; stops: { id: string; at: LngLat }[]; /** The stops of the main pattern each way. */ mains: string[][]; runs: Runs; paths: LngLat[][] }

export const routeReach = answering(async ({ drawn, feeds, day, hours, within, parts, mph, limits, ways, census, segments }: RouteReachQuestion, pause): Promise<RouteReach | null> => {
  const opened = await openParts(feeds?.feeds ?? [], pause)
  const arounds = feeds ? await aroundsOf({ feeds: feeds.feeds, stops: [], near: feeds.near }, pause) : new Map<string, Around>()
  const all: Connecting[] = drawn.map(({ key, around, part, runs, paths, along }) => ({
    key, around, runs, paths, along, stops: part.stops.flatMap(({ id, at }) => (at ? [{ id: `d:${id}`, at }] : [])),
    mains: ['0', '1'].flatMap((way) => { const main = part.patterns.find(({ directionId }) => directionId === way); return main ? [[...main.stops].sort((a, b) => a.mi - b.mi).map(({ id }) => `d:${id}`)] : [] }),
  }))
  for (const { layerId, feed, dates, routeIds } of opened) {
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    const drawings = await routePaths(feed, pause, new Set(routeIds))
    for (const id of routeIds) {
      await pause()
      const key = routeKey(layerId, id)
      const around = arounds.get(key)
      const week = waysIn(feed, id, dates)
      if (!week.length || !around) continue
      const figures = routeFigures(feed, id, only, parts)
      all.push({
        key, around, ...(segments && { along: alongFeed(feed, week, day, segments.cost.settings.days) }), paths: rounded([drawings.get(id) ?? []])[0]!,
        runs: figures ? { every: everyBothWays(waysIn(feed, id, only).map((way) => way.flatMap(({ days }) => days[day].map(({ start }) => start / 60))), { parts, hours }), trips: figures.trips[day], from: figures.span[day]?.[0] ?? null, to: figures.span[day]?.[1] ?? null, mph: figures.runMinutes > 0 ? (figures.miles / figures.runMinutes) * 60 : null } : { every: null, trips: 0, from: null, to: null, mph: null },
        stops: feedStops(around, layerId),
        // Of a whole week, so that a day with fewer trips changes nothing.
        mains: week.map(([main]) => main!.stopIds.map((stop) => `${layerId}:${stop}`)),
      })
    }
  }
  const measured = await areasAround(all.map(({ around }) => around), ways, pause)
  if (!measured) return null
  const near = measured.areas.map((area) => piecesOf([area]))
  const boxes = near.flat().map(([outer]) => boxOf(outer!))
  const tier = limits[0]?.every === 10 ? { tenMinute: true as const } : {}
  if (!boxes.length) return { ...tier, streetsFrom: null, far: [], counts: { residents: { value: null, problem: 'none' }, jobs: { value: null, problem: 'none' } }, routes: [] }
  const living = await livingNear(boxes, census, pause)
  const found: RouteReached[] = []
  const hoursOf = segments && (await networkCost(segments.cost, pause)).routes
  for (const [i, one] of all.entries()) {
    await pause()
    const [blocks, acres] = [blocksInside(near[i]!, living.blocks), acresOf(measured.areas[i]!)]
    found.push({
      ...connected(one, blocks, acres, within, mph, limits),
      ...(segments && one.along && { segments: segmentsOf(one.along, one.around, near[i]!, blocks, acres, { hours: hoursOf?.[one.key]?.year.hours ?? null, limits, leastMi: segments.leastMi, when: { parts, hours } }) }),
    })
  }
  const everyone = blocksInside(near.flat(), living.blocks)
  return {
    ...tier, streetsFrom: measured.streetsFrom, far: measured.far,
    counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(everyone) },
    routes: segments ? found : found.sort((a, b) => reachOf(b) - reachOf(a) || b.residents + b.jobs - a.residents - a.jobs),
  }
})
/** The stops of a feed among those something was measured from, as the network calls them. */
const feedStops = ({ straight, walks }: Around, layerId: string) => [...straight, ...walks.flatMap(({ places }) => places)].map(({ id, at }) => ({ id: `${layerId}:${feedKey(id)!.id}`, at }))

const three = (value: number) => Number(value.toPrecision(3))
function connected({ key, stops, mains, runs, paths }: Connecting, blocks: readonly LivingBlock[], acres: number, within: number, mph: number, limits: readonly Support[]): RouteReached {
  const { places, placeOf } = placesOf(stops.map(({ at }) => at))
  const place = new Map(stops.map(({ id }, i) => [id, placeOf[i]!]))
  const ways = mains.map((main) => main.flatMap((id) => place.get(id) ?? [])).filter((way) => new Set(way).size > 1)
  // Whoever is closest to a stop that only some trips make is near the transit route, but this is of its main path.
  const isMain = new Set(ways.flat())
  const near = places.map((): Nearby[] => [])
  const sum = { residents: 0, households: 0, jobs: 0 }
  for (const { at, residents, households, jobs } of blocks) {
    sum.residents += residents
    sum.households += households
    sum.jobs += jobs
    let [best, least] = [-1, Infinity]
    places.forEach((one, i) => { const miles = distMi(at, one); if (miles < least) [best, least] = [i, miles] })
    if (isMain.has(best)) near[best]!.push({ walk: walkMinutes(least, mph), residents, jobs })
  }
  const ridden = milesRidden(ways, places)
  const reached = ways.length ? reachedOn(ridden, places, near, within, mph) : null
  const direct = directness(ridden, places)
  return {
    key, paths, reached: reached && { residents: three(reached.residents), jobs: three(reached.jobs) },
    supports: supportedBy(acres > 0 ? sum.households / acres : 0, acres > 0 ? sum.jobs / acres : 0, limits),
    residents: Math.round(sum.residents), jobs: Math.round(sum.jobs), ...runs, mph: runs.mph === null ? null : Number(runs.mph.toFixed(1)),
    both: ways.length ? Number(bothWays(ways, places.length).toFixed(3)) : null, direct: direct === null ? null : Number(direct.toFixed(3)),
  }
}
