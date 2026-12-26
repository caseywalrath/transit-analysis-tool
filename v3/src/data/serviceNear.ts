// Who is near transit of each service level, for Service Levels. Walks start where they do in Transit Coverage, so that everyone near
// transit is the same in both. Runs in the worker.
import { EDGES } from '../engines/frequency.ts'
import { blocksInside, type Counts } from '../engines/people.ts'
import { nearestOnSegment, type LngLat } from '../engines/paths.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { serviceLevels, TARGET } from '../project/serviceLevels.ts'
import type { Parts, PeopleNear, ServiceMeasure, Street } from '../project/types.ts'
import { fieldOf, nobody } from './answers.ts'
import { CannotAnswer } from './answering.ts'
import { FetchError } from './fetchJson.ts'
import { areasAround, piecesOf, type Measured, type Tools } from './near.ts'
import { routeArounds, type OftenAsked } from './transit.ts'

export interface PeopleAsked {
  /** One for each day that counts. */
  transit: OftenAsked[]
  ways: Ways
  census: CensusAsked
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
const isEmpty = ({ straight, walks, paths, parts }: Around) => !straight.length && !walks.length && !paths.length && !parts.length
const together = (all: readonly Around[]): Around => ({ straight: all.flatMap((one) => one.straight), walks: all.flatMap((one) => one.walks), paths: all.flatMap((one) => one.paths), parts: all.flatMap((one) => one.parts) })

/** What is near transit of each level, from the best to the worst. */
async function aroundLevels(transit: readonly OftenAsked[], streets: readonly Street[], measure: ServiceMeasure, existing: boolean, pause: Tools['pause']): Promise<Around[]> {
  const { metric = 'frequency', target = TARGET } = measure
  const { best, at } = serviceLevels(measure)
  if (metric === 'frequency' || metric === 'standard') {
    const routes = await routeArounds(transit[0]!, metric === 'standard' ? [target] : EDGES, pause)
    return best.map((_, i) => together(routes.map(({ bands }) => bands[i]!)))
  }
  const { of, at: levelAt } = levelsAlong(streets, (street) => {
    const level = existing ? street.oldLevel : street.level
    return level == null ? null : best.indexOf(at({ ...street, level }))
  })
  const found = best.map((): Around[] => [])
  for (const one of transit) for (const { id, bands: [all] } of await routeArounds(one, [], pause)) {
    await pause()
    const ranks = new Map([...all!.straight, ...all!.walks.flatMap(({ places }) => places)].map(({ at: place }) => [place, levelAt(id, place)]))
    const streetsOf = of(id)
    found.forEach((own, i) => {
      const level: Around = {
        straight: all!.straight.filter(({ at: place }) => ranks.get(place) === i),
        walks: all!.walks.flatMap((walk) => { const places = walk.places.filter(({ at: place }) => ranks.get(place) === i); return places.length ? [{ ...walk, places }] : [] }),
        paths: all!.paths.length ? streetsOf.filter(({ rank }) => rank === i).flatMap(({ paths }) => paths.map((path) => ({ path, miles: all!.paths[0]!.miles }))) : [],
        parts: [],
      }
      if (!isEmpty(level)) own.push(level)
    })
  }
  return found.map(together)
}

/** Everyone near transit of each level or a better one. What cannot be counted leaves the rest of the answer as it is. */
export async function peopleNear({ transit, ways, census }: PeopleAsked, streets: readonly Street[], measure: ServiceMeasure, area: Parts | null, existing: boolean, pause: Tools['pause']): Promise<{ people: PeopleNear; measured?: Pick<Measured, 'streetsFrom' | 'far'> }> {
  try {
    const measured = await areasAround(await aroundLevels(transit, streets, measure, existing, pause), ways, pause)
    if (!measured) return { people: { problem: 'streets' } }
    const own = measured.areas.map((one) => piecesOf([one]))
    const all = [...new Set(own.flat())]
    if (!all.length && !area) return { people: { near: own.map(() => ({ residents: nobody(), jobs: nobody() })) } }
    const field = await fieldOf(area ?? all, census, pause)
    const blocks = area ? blocksInside(area, field.blocks) : field.blocks
    const near: Counts[] = []
    for (let i = 0; i < own.length; i++) {
      await pause()
      const pieces = [...new Set(own.slice(0, i + 1).flat())]
      const inside = blocksInside(pieces, blocks)
      near.push(!own[i]!.length && near.length ? near.at(-1)! : pieces.length ? { residents: field.residents(pieces, inside, area ?? undefined), jobs: await field.jobs(inside) } : { residents: nobody(), jobs: nobody() })
    }
    return { people: { near }, measured }
  } catch (error) {
    if (error instanceof CannotAnswer) return { people: { problem: error.problem } }
    if (error instanceof FetchError) return { people: { problem: 'failed' } }
    throw error
  }
}
