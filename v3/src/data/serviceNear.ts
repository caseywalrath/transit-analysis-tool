// What is near each transit route by the level of its service, for the people of Service Levels. By any measure, walks start at the same
// stops, so that everyone near transit is the same in all of them. Runs in the worker.
import { EDGES } from '../engines/frequency.ts'
import { nearestOnSegment, type LngLat } from '../engines/paths.ts'
import { streetService, type AllDay } from '../engines/sharedStreets.ts'
import type { Around } from '../project/around.ts'
import { serviceLevels, TARGET } from '../project/serviceLevels.ts'
import type { ServiceMeasure, Street } from '../project/types.ts'
import type { Tools } from './near.ts'
import { runsOf, type RunsAsked } from './streetRuns.ts'
import { routeArounds, type OftenAsked, type RouteAround } from './transit.ts'

export interface LevelsAsked extends ServiceMeasure {
  transit: OftenAsked
  /** For what is of the whole day, or of several: the streets, whose levels their stops have. `more` are the other days that count. */
  streets?: RunsAsked & { more: OftenAsked[] }
}
/** A stop belongs to the streets this close to it, and otherwise to the closest. */
const AT_STOP_FT = 90

/** The best level of a street that a transit route runs along at a place, as a place in the list from best to worst. */
function levelsAlong(streets: readonly Street[], rankOf: (street: Street) => number | null) {
  const byRoute = new Map<string, { rank: number; paths: LngLat[][] }[]>()
  for (const street of streets) {
    const rank = rankOf(street)
    if (rank !== null) for (const route of street.routes) byRoute.set(route, [...(byRoute.get(route) ?? []), { rank, paths: street.paths }])
  }
  return {
    of: (route: string) => byRoute.get(route) ?? [],
    at: (route: string, place: LngLat): number | null => {
      let [least, closest, best]: [number, number | null, number] = [Infinity, null, Infinity]
      for (const { rank, paths } of byRoute.get(route) ?? []) for (const path of paths) for (let i = 1; i < path.length; i++) {
        const { distFt } = nearestOnSegment(place, path[i - 1]!, path[i]!)
        if (distFt <= AT_STOP_FT) best = Math.min(best, rank)
        if (distFt < least) [least, closest] = [distFt, rank]
      }
      return best < Infinity ? best : closest
    },
  }
}
const together = (all: readonly Around[]): Around => ({ straight: all.flatMap((one) => one.straight), walks: all.flatMap((one) => one.walks), paths: all.flatMap((one) => one.paths), parts: all.flatMap((one) => one.parts) })

/** What is near each transit route, by the level of its service there, from the best to the worst. Where it is not known, it is the worst. */
export async function levelArounds({ transit, streets, metric = 'frequency', target = TARGET }: LevelsAsked, pause: Tools['pause']): Promise<RouteAround[]> {
  if (!streets) return routeArounds(transit, metric === 'standard' ? [target] : EDGES, pause)
  const { best, at } = serviceLevels({ metric, target })
  const { more, ...runs } = streets
  const { streets: found } = await streetService(await runsOf(runs, pause), [], pause, { metric: metric as AllDay })
  const { of, at: levelAt } = levelsAlong(found, (street) => (street.level == null ? null : best.indexOf(at(street))))
  const worst = best.length - 1
  const near = new Map<string, RouteAround>()
  for (const one of [transit, ...more]) for (const { id, every, bands: [all] } of await routeArounds(one, [], pause)) {
    await pause()
    const { straight, walks, paths } = all!
    const ranks = new Map([...straight, ...walks.flatMap(({ places }) => places)].map(({ at: place }) => [place, levelAt(id, place) ?? worst]))
    const along = of(id)
    const bands = best.map((_, i): Around => ({
      straight: straight.filter(({ at: place }) => ranks.get(place) === i),
      walks: walks.flatMap((walk) => { const places = walk.places.filter(({ at: place }) => ranks.get(place) === i); return places.length ? [{ ...walk, places }] : [] }),
      paths: !paths.length ? [] : !along.length ? (i === worst ? paths : []) : along.filter(({ rank }) => rank === i).flatMap(({ paths: own }) => own.map((path) => ({ path, miles: paths[0]!.miles }))),
      parts: [],
    }))
    const own = near.get(id)
    near.set(id, own ? { id, every: own.every ?? every, bands: bands.map((band, i) => together([own.bands[i]!, band])) } : { id, every, bands })
  }
  return [...near.values()]
}
