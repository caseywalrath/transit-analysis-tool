// How well transit routes connect the people and jobs near them. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { rounded } from '../engines/clip.ts'
import { bothWays, directness, DISCOUNT, evenRides, placesOf, scoreOf, walkMinutes, type Mass, type Ride } from '../engines/connections.ts'
import { demandOf } from '../engines/demand.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { routeFigures } from '../engines/gtfs/figures.ts'
import { buildNetwork, type DrawnPart, type NetworkTrip } from '../engines/gtfs/network.ts'
import { distMi } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { feedKey, routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, LngLat, Minutes, RouteScore, RouteScores } from '../project/types.ts'
import { answering } from './answering.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { areasAround, joinedOf, piecesOf, type Near } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, openParts, type StopNears } from './transit.ts'

type Runs = Pick<RouteScore, 'every' | 'trips' | 'from' | 'to' | 'mph'>
/** A drawn transit route or line. */
export interface DrawnScored { key: string; around: Around; part: DrawnPart; runs: Runs; paths: LngLat[][] }
export interface RouteScoresQuestion {
  drawn: DrawnScored[]
  feeds: { feeds: FeedPart[]; near: StopNears } | null
  day: DayType
  /** When each part of the day starts, in minutes. */
  parts: number[]
  same: { every: number; from: Minutes; to: Minutes; mph: number } | null
  /** Walking. */
  mph: number
  ways: Ways
  census: CensusAsked
}
interface Scored { key: string; around: Around; stops: { id: string; at: LngLat }[]; /** The stops of the main pattern each way. */ mains: string[][]; runs: Runs; paths: LngLat[][] }

export const routeScores = answering(async ({ drawn, feeds, day, parts, same, mph, ways, census }: RouteScoresQuestion, pause): Promise<RouteScores | null> => {
  const opened = await openParts(feeds?.feeds ?? [], pause)
  const arounds = feeds ? await aroundsOf({ feeds: feeds.feeds, stops: [], near: feeds.near }, pause) : new Map<string, Around>()
  const all: Scored[] = drawn.map(({ key, around, part, runs, paths }) => ({
    key, around, runs, paths, stops: part.stops.flatMap(({ id, at }) => (at ? [{ id: `d:${id}`, at }] : [])),
    mains: ['0', '1'].flatMap((way) => { const main = part.patterns.find(({ directionId }) => directionId === way); return main ? [[...main.stops].sort((a, b) => a.mi - b.mi).map(({ id }) => `d:${id}`)] : [] }),
  }))
  for (const { layerId, feed, dates, routeIds } of opened) {
    const only: Dates = { weekday: null, saturday: null, sunday: null, [day]: dates[day] }
    const drawings = await routePaths(feed, pause, new Set(routeIds))
    for (const id of routeIds) {
      await pause()
      const [key, figures] = [routeKey(layerId, id), routeFigures(feed, id, only, parts)]
      const around = arounds.get(key)
      if (!figures || !around) continue
      const { trips, every, span, runMinutes, miles } = figures
      all.push({
        key, around, paths: rounded([drawings.get(id) ?? []])[0]!,
        runs: { every: every[day], trips: trips[day], from: span[day]?.[0] ?? null, to: span[day]?.[1] ?? null, mph: runMinutes > 0 ? (miles / runMinutes) * 60 : null },
        stops: feedStops(around, layerId),
        mains: waysIn(feed, id, only).map(([main]) => main!.stopIds.map((stop) => `${layerId}:${stop}`)),
      })
    }
  }
  const measured = await areasAround(all.map(({ around }) => around), ways, pause)
  if (!measured) return null
  const near = measured.areas.map((area) => piecesOf([area]))
  const boxes = near.flat().map(([outer]) => boxOf(outer!))
  if (!boxes.length) return { streetsFrom: null, far: [], counts: { residents: { value: null, problem: 'none' }, jobs: { value: null, problem: 'none' } }, routes: [] }
  const living = await livingNear(boxes, census, pause)
  const trips = tripsBy(same ? null : buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn: drawn.map(({ part }) => part), day }))
  const found: RouteScore[] = []
  for (const [i, one] of all.entries()) {
    await pause()
    found.push(scored(one, blocksInside(near[i]!, living.blocks), acresOf(measured.areas[i]!), trips(one.key), same, mph))
  }
  const everyone = blocksInside(near.flat(), living.blocks)
  return {
    streetsFrom: measured.streetsFrom, far: measured.far,
    counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(everyone) },
    routes: found.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || b.demand - a.demand),
  }
})
const acresOf = (area: Near) => areaSqMi(joinedOf([area])) * 640
/** The stops of a feed among those something was measured from, as the network calls them. */
const feedStops = ({ straight, walks }: Around, layerId: string) => [...straight, ...walks.flatMap(({ places }) => places)].map(({ id, at }) => ({ id: `${layerId}:${feedKey(id)!.id}`, at }))

/** The trips of a transit route by its key, with the ids of the stops. */
function tripsBy(network: ReturnType<typeof buildNetwork> | null): (key: string) => { ids: string[]; arr: ArrayLike<number>; dep: ArrayLike<number> }[] {
  if (!network) return () => []
  const byRoute = new Map<string, NetworkTrip[]>()
  for (const trip of network.trips) {
    const own = byRoute.get(trip.route)
    if (own) own.push(trip)
    else byRoute.set(trip.route, [trip])
  }
  return (key) => {
    const inFeed = feedKey(key)
    return (byRoute.get(inFeed ? `${inFeed.layerId}:${inFeed.id}` : `d:${key}`) ?? []).map(({ stops, arr, dep }) => ({ ids: stops.map((stop) => network.stops[stop]!.id), arr, dep }))
  }
}

const three = (value: number) => Number(value.toPrecision(3))
function scored({ key, stops, mains, runs, paths }: Scored, blocks: readonly LivingBlock[], acres: number, trips: ReturnType<ReturnType<typeof tripsBy>>, same: RouteScoresQuestion['same'], mph: number): RouteScore {
  const { places, placeOf } = placesOf(stops.map(({ at }) => at))
  const place = new Map(stops.map(({ id }, i) => [id, placeOf[i]!]))
  const isPlaced = (id: string) => place.has(id)
  const ways = mains.map((main) => main.filter(isPlaced).map((id) => place.get(id)!)).filter((way) => way.length > 1)
  const rides: Ride[] = same ? evenRides(ways, places, same) : trips.map(({ ids, arr, dep }): Ride => {
    const at = ids.flatMap((id, i) => (isPlaced(id) ? [i] : []))
    return { places: at.map((i) => place.get(ids[i]!)!), arr: at.map((i) => arr[i]! / 60), dep: at.map((i) => dep[i]! / 60) }
  }).filter((ride) => ride.places.length > 1)
  const masses = places.map((): Mass => ({ riders: 0, nearRiders: 0, nearDemand: 0 }))
  const sum = { residents: 0, riders: 0, jobs: 0 }
  for (const { at, residents, riders, jobs } of blocks) {
    let [best, least] = [-1, Infinity]
    places.forEach((one, i) => { const miles = distMi(at, one); if (miles < least) [best, least] = [i, miles] })
    if (best < 0) continue
    const left = Math.exp(-walkMinutes(least, mph) * DISCOUNT)
    const mass = masses[best]!
    mass.riders += riders
    mass.nearRiders += riders * left
    mass.nearDemand += demandOf(riders, jobs) * left
    sum.residents += residents
    sum.riders += riders
    sum.jobs += jobs
  }
  const score = scoreOf(rides, places, masses, mph)
  const direct = directness(ways, places)
  return {
    key, paths, score: score === null ? null : three(score),
    demand: acres > 0 ? three(demandOf(sum.riders, sum.jobs) / acres) : 0, residents: Math.round(sum.residents), jobs: Math.round(sum.jobs),
    ...(same ? { every: same.every, trips: rides.length, from: same.from, to: same.to, mph: same.mph } : { ...runs, mph: runs.mph === null ? null : Number(runs.mph.toFixed(1)) }),
    both: rides.length ? Number(bothWays(rides, places.length).toFixed(3)) : null,
    direct: direct === null ? null : Number(direct.toFixed(3)),
  }
}
