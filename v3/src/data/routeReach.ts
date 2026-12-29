// How many residents and jobs each transit route connects people to, whatever it runs, and what it runs beside that. Runs in the worker.
import { rounded } from '../engines/clip.ts'
import { bothWays, directness, milesRidden, placesOf, reachedOn, walkMinutes, type Nearby } from '../engines/connections.ts'
import { demandOf, supportedBy, type Support } from '../engines/demand.ts'
import { everyBothWays, type Hours } from '../engines/frequency.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { routeFigures } from '../engines/gtfs/figures.ts'
import type { DrawnPart } from '../engines/gtfs/network.ts'
import { distMi } from '../engines/paths.ts'
import { FEWEST_RANKED, rankerOf, type Standing } from '../engines/ranks.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { feedKey, routeKey, type FeedPart } from '../project/routes.ts'
import { reachOf } from '../project/reached.ts'
import type { DayType, LngLat, RouteReach, RouteReached, RouteSegments } from '../project/types.ts'
import { answering, CannotAnswer } from './answering.ts'
import { networkCost, type CostQuestion } from './costs.ts'
import { FetchError } from './fetchJson.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { acresOf, areasAround, piecesOf, type Tools } from './near.ts'
import { alongFeed, segmentsOf, type Along } from './segments.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, openParts, type StopNears } from './transit.ts'

type Runs = Pick<RouteReached, 'every' | 'trips' | 'from' | 'to' | 'mph'>
/** A drawn transit route or line. */
export interface DrawnConnecting { key: string; around: Around; part: DrawnPart; runs: Runs; paths: LngLat[][]; along?: Along }
/** The network that routes are ranked in, whichever of them are asked about. */
export interface RankedNetwork {
  /** All of its drawn transit routes. */
  keys: string[]
  /** Those of them that are not asked about. */
  drawn: { key: string; around: Around; along: Along }[]
  /** All of its feeds. */
  feeds: { feeds: FeedPart[]; near: StopNears } | null
  ways: Ways
}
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
  /** What each rating takes. */
  limits: Support[]
  ways: Ways
  census: CensusAsked
  leastMi: number
  /** What each of them costs is for the hours of its stretches. */
  cost: CostQuestion
  network: RankedNetwork
}
interface Connecting { along?: Along | undefined; key: string; around: Around; stops: { id: string; at: LngLat }[]; /** The stops of the main pattern each way. */ mains: string[][]; runs: Runs; paths: LngLat[][] }

export const routeReach = answering(async ({ drawn, feeds, day, hours, within, parts, mph, limits, ways, census, leastMi, cost, network }: RouteReachQuestion, pause): Promise<RouteReach | null> => {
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
        key, around, along: alongFeed(feed, layerId, week, day, cost.settings.days), paths: rounded([drawings.get(id) ?? []])[0]!,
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
  if (!boxes.length) return { streetsFrom: null, limits: [], far: [], counts: { residents: { value: null, problem: 'none' }, jobs: { value: null, problem: 'none' } }, routes: [] }
  const living = await livingNear(boxes, census, pause)
  const found: RouteReached[] = []
  const hoursOf = (await networkCost(cost, pause)).routes
  for (const [i, one] of all.entries()) {
    await pause()
    const [blocks, acres] = [blocksInside(near[i]!, living.blocks), acresOf(measured.areas[i]!)]
    found.push({
      ...connected(one, blocks, acres, within, mph, limits),
      ...(one.along && { segments: segmentsOf(one.along, one.around, near[i]!, blocks, acres, { hours: hoursOf[one.key]?.year.hours ?? null, limits, leastMi, when: { parts, hours } }) }),
    })
  }
  await ranked(found, { network, limits, leastMi, parts, census, day, days: cost.settings.days }, pause)
  const everyone = blocksInside(near.flat(), living.blocks)
  return {
    streetsFrom: measured.streetsFrom, far: measured.far,
    counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(everyone) },
    limits: limits.map(({ density }) => density),
    routes: found.sort((a, b) => reachOf(b) - reachOf(a) || b.residents + b.jobs - a.residents - a.jobs),
  }
})
type Rating = Pick<RouteReached, 'residents' | 'jobs' | 'acres' | 'density'> & { segments?: Pick<RouteSegments, 'all'> | undefined }
type Ranking = Pick<RouteReachQuestion, 'network' | 'limits' | 'leastMi' | 'parts' | 'census' | 'day'> & { days: Record<DayType, number> }
/** Every route the same, and every stretch by its miles, so that how a route is cut changes little. */
const standingOf = ({ residents, jobs, acres = 0, density }: Pick<Rating, 'residents' | 'jobs' | 'acres'> & { density?: number | null }, weight: number): Standing => ({ weight, density: density ?? 0, residents: acres > 0 ? residents / acres : 0, jobs: acres > 0 ? jobs / acres : 0 })
const stretchesIn = ({ segments }: Rating) => (segments?.all ?? []).filter(({ supports }) => supports !== null)
/** Puts beside each route and stretch where it stands in the whole network. Without all of the network there is no telling. */
async function ranked(found: readonly RouteReached[], { network, ...how }: Ranking, pause: Tools['pause']): Promise<void> {
  const opened = await openParts(network.feeds?.feeds ?? [], pause)
  const keys = new Set([...network.keys, ...opened.flatMap(({ layerId, routeIds }) => routeIds.map((id) => routeKey(layerId, id)))])
  if (keys.size < FEWEST_RANKED) return
  const own = found.filter(({ key }) => keys.has(key))
  const others = own.length < keys.size ? await othersIn(network, new Set(own.map(({ key }) => key)), how, pause) : []
  const all: Rating[] = [...own, ...others ?? []]
  if (!others || all.length < FEWEST_RANKED) return
  const rankRoute = rankerOf(all.map((one) => standingOf(one, 1)))
  const rankStretch = rankerOf(all.flatMap((one) => stretchesIn(one).map((part) => standingOf(part, part.to - part.from))))
  for (const one of found) {
    one.ranks = rankRoute(standingOf(one, 1))
    for (const part of stretchesIn(one)) part.ranks = rankStretch(standingOf(part, 1))
  }
}
/** The last ones, since the other routes stay the same while someone changes when or how far. */
let known: { key: string; others: Rating[] } | null = null
/** What is around the routes of a network that nobody asked about. Null when some of it cannot be downloaded or is too large. */
async function othersIn({ drawn, feeds, ways }: RankedNetwork, asked: ReadonlySet<string>, { limits, leastMi, parts, census, day, days }: Omit<Ranking, 'network'>, pause: Tools['pause']): Promise<Rating[] | null> {
  const key = JSON.stringify([drawn, feeds, ways, [...asked].sort(), limits, leastMi, census])
  if (known?.key === key) return known.others
  try {
    const all = [...drawn]
    const arounds = feeds ? await aroundsOf({ feeds: feeds.feeds, stops: [], near: feeds.near }, pause) : new Map<string, Around>()
    for (const { layerId, feed, dates, routeIds } of await openParts(feeds?.feeds ?? [], pause)) for (const id of routeIds) {
      const [name, week] = [routeKey(layerId, id), waysIn(feed, id, dates)]
      const around = arounds.get(name)
      if (asked.has(name) || !week.length || !around) continue
      await pause()
      all.push({ key: name, around, along: { ...alongFeed(feed, layerId, week, day, days), runs: [], served: [] } })
    }
    const measured = await areasAround(all.map(({ around }) => around), ways, pause)
    if (!measured) return null
    const near = measured.areas.map((area) => piecesOf([area]))
    const { blocks: everyone } = await livingNear(near.flat().map(([outer]) => boxOf(outer!)), census, pause)
    const others: Rating[] = []
    for (const [i, { around, along }] of all.entries()) {
      await pause()
      const [blocks, acres] = [blocksInside(near[i]!, everyone), acresOf(measured.areas[i]!)]
      const [residents, jobs] = (['residents', 'jobs'] as const).map((of) => blocks.reduce((sum, one) => sum + one[of], 0)) as [number, number]
      others.push({
        residents: Math.round(residents), jobs: Math.round(jobs), acres: Number(acres.toFixed(1)), density: acres > 0 ? Number((demandOf(residents, jobs) / acres).toFixed(1)) : 0,
        segments: segmentsOf(along, around, near[i]!, blocks, acres, { hours: null, limits, leastMi, when: { parts, hours: null } }),
      })
    }
    known = { key, others }
    return others
  } catch (error) {
    if (error instanceof CannotAnswer || error instanceof FetchError) return null
    throw error
  }
}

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
  const sum = { residents: 0, jobs: 0 }
  for (const { at, residents, jobs } of blocks) {
    sum.residents += residents
    sum.jobs += jobs
    let [best, least] = [-1, Infinity]
    places.forEach((one, i) => { const miles = distMi(at, one); if (miles < least) [best, least] = [i, miles] })
    if (isMain.has(best)) near[best]!.push({ walk: walkMinutes(least, mph), residents, jobs })
  }
  const ridden = milesRidden(ways, places)
  const reached = ways.length ? reachedOn(ridden, places, near, within, mph) : null
  const direct = directness(ridden, places)
  const density = acres > 0 ? demandOf(sum.residents, sum.jobs) / acres : 0
  return {
    key, paths, reached: reached && { residents: three(reached.residents), jobs: three(reached.jobs) },
    supports: supportedBy(density, limits), density: Number(density.toFixed(1)), acres: Number(acres.toFixed(1)),
    residents: Math.round(sum.residents), jobs: Math.round(sum.jobs), ...runs, mph: runs.mph === null ? null : Number(runs.mph.toFixed(1)),
    both: ways.length ? Number(bothWays(ways, places.length).toFixed(3)) : null, direct: direct === null ? null : Number(direct.toFixed(3)),
  }
}
