// How well transit routes connect the people and jobs near them, whatever they run, and what they run beside it. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { rounded } from '../engines/clip.ts'
import { bothWays, directness, DISCOUNT, EVEN, evenRides, placesOf, scoreOf, walkMinutes, type Mass } from '../engines/connections.ts'
import { demandOf, supportedBy } from '../engines/demand.ts'
import { waysIn, type Dates } from '../engines/gtfs/copy.ts'
import { routePaths } from '../engines/gtfs/drawing.ts'
import { routeFigures } from '../engines/gtfs/figures.ts'
import type { DrawnPart } from '../engines/gtfs/network.ts'
import { distMi } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { feedKey, routeKey, type FeedPart } from '../project/routes.ts'
import type { DayType, LngLat, RouteScore, RouteScores } from '../project/types.ts'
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
  /** Walking. */
  mph: number
  ways: Ways
  census: CensusAsked
}
interface Scored { key: string; around: Around; stops: { id: string; at: LngLat }[]; /** The stops of the main pattern each way. */ mains: string[][]; runs: Runs; paths: LngLat[][] }

export const routeScores = answering(async ({ drawn, feeds, day, parts, mph, ways, census }: RouteScoresQuestion, pause): Promise<RouteScores | null> => {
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
      const key = routeKey(layerId, id)
      const around = arounds.get(key)
      const week = waysIn(feed, id, dates)
      if (!week.length || !around) continue
      const figures = routeFigures(feed, id, only, parts)
      all.push({
        key, around, paths: rounded([drawings.get(id) ?? []])[0]!,
        runs: figures ? { every: figures.every[day], trips: figures.trips[day], from: figures.span[day]?.[0] ?? null, to: figures.span[day]?.[1] ?? null, mph: figures.runMinutes > 0 ? (figures.miles / figures.runMinutes) * 60 : null } : { every: null, trips: 0, from: null, to: null, mph: null },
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
  if (!boxes.length) return { streetsFrom: null, far: [], counts: { residents: { value: null, problem: 'none' }, jobs: { value: null, problem: 'none' } }, routes: [] }
  const living = await livingNear(boxes, census, pause)
  const found: RouteScore[] = []
  for (const [i, one] of all.entries()) {
    await pause()
    found.push(scored(one, blocksInside(near[i]!, living.blocks), acresOf(measured.areas[i]!), mph))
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

const three = (value: number) => Number(value.toPrecision(3))
function scored({ key, stops, mains, runs, paths }: Scored, blocks: readonly LivingBlock[], acres: number, mph: number): RouteScore {
  const { places, placeOf } = placesOf(stops.map(({ at }) => at))
  const place = new Map(stops.map(({ id }, i) => [id, placeOf[i]!]))
  const ways = mains.map((main) => main.flatMap((id) => place.get(id) ?? [])).filter((way) => way.length > 1)
  const rides = evenRides(ways, places, EVEN)
  // Whoever is closest to a stop that only some trips make is near the transit route, but the score is of its main path.
  const isMain = new Set(ways.flat())
  const masses = places.map((): Mass => ({ riders: 0, nearRiders: 0, nearDemand: 0 }))
  const sum = { residents: 0, riders: 0, households: 0, jobs: 0 }
  for (const { at, residents, riders, households, jobs } of blocks) {
    sum.residents += residents
    sum.riders += riders
    sum.households += households
    sum.jobs += jobs
    let [best, least] = [-1, Infinity]
    places.forEach((one, i) => { const miles = distMi(at, one); if (miles < least) [best, least] = [i, miles] })
    if (!isMain.has(best)) continue
    const left = Math.exp(-walkMinutes(least, mph) * DISCOUNT)
    const mass = masses[best]!
    mass.riders += riders
    mass.nearRiders += riders * left
    mass.nearDemand += demandOf(riders, jobs) * left
  }
  const score = scoreOf(rides, places, masses, mph)
  const direct = directness(ways, places)
  return {
    key, paths, score: score === null ? null : three(score),
    demand: acres > 0 ? three(demandOf(sum.riders, sum.jobs) / acres) : 0, supports: supportedBy(acres > 0 ? sum.households / acres : 0, acres > 0 ? sum.jobs / acres : 0),
    residents: Math.round(sum.residents), jobs: Math.round(sum.jobs), ...runs, mph: runs.mph === null ? null : Number(runs.mph.toFixed(1)),
    both: rides.length ? Number(bothWays(rides, places.length).toFixed(3)) : null, direct: direct === null ? null : Number(direct.toFixed(3)),
  }
}
