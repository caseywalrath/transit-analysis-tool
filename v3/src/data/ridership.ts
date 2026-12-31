// What riders on a weekday are estimated from: what each transit route runs, and who is near its stops. Runs in the worker.
import { demandOf } from '../engines/demand.ts'
import { waysIn } from '../engines/gtfs/copy.ts'
import { field } from '../engines/gtfs/csv.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { lengthMi } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { modeOfType } from '../project/modes.ts'
import { kindOfMode } from '../project/near.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import { isClosed } from '../project/transit.ts'
import type { Id, NearbyRiders, RiderFigures, Ridership, RouteKey } from '../project/types.ts'
import { answering, tidyNumber as tidy } from './answering.ts'
import { networkCost, type CostQuestion } from './costs.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { acresOf, areasAround, piecesOf } from './near.ts'
import { boxOf } from './squares.ts'
import { aroundsOf, openParts, type OpenPart, type StopNears } from './transit.ts'

type Path = Pick<RiderFigures, 'pace' | 'runMinutes' | 'isLoop' | 'isRail'>
export interface DrawnRidden extends Path { id: Id; around: Around }
interface Network { drawn: Id[]; feeds: FeedPart[] }
export interface RidershipQuestion {
  /** Those of both. */
  drawn: DrawnRidden[]
  existing: Network
  /** Only what is chosen of it. */
  proposed: Network
  /** Those with a weekday count. */
  counted: RouteKey[]
  cost: Omit<CostQuestion, 'feeds'>
  near: StopNears
  ways: Ways
  census: CensusAsked
  /** With a forecast. */
  ahead: CensusAsked | null
}

const keysOf = (drawn: readonly Id[], parts: readonly OpenPart[]) => new Set<RouteKey>([...drawn, ...parts.flatMap(({ layerId, routeIds }) => routeIds.map((id) => routeKey(layerId, id)))])
const paceOf = (minutes: number, miles: number) => (minutes > 0 && miles > 0 ? Number((minutes / miles).toFixed(3)) : null)
/** How fast it is, and whether it runs one way around. */
function pathIn({ feed, dates }: OpenPart, id: string): Path {
  const ways = waysIn(feed, id, { weekday: dates.weekday, saturday: null, sunday: null })
  const main = ways[0]?.[0]
  const isRail = kindOfMode(modeOfType(field(feed.routes.get(id)!, 'route_type'))) === 'rail'
  if (!main) return { pace: null, ...(isRail && { isRail }) }
  const path = wayPath(feed, main)
  const runs = main.days.weekday.filter(({ start, end }) => end > start)
  const runMinutes = runs.reduce((sum, { start, end }) => sum + end - start, 0) / Math.max(1, runs.length) / 60
  return {
    pace: paceOf(runMinutes, lengthMi(path)), ...(runMinutes > 0 && { runMinutes }),
    ...(ways.length === 1 && isClosed(path) && { isLoop: true as const }), ...(isRail && { isRail }),
  }
}
/** An existing transit route that is near this share of the likely riders of a proposed one can be what that is a change of. */
const MOST_OF = 0.5
const weightOf = (blocks: readonly LivingBlock[]) => blocks.reduce((sum, { riders, jobs }) => sum + demandOf(riders, jobs), 0)

export const ridership = answering(async ({ drawn, existing, proposed, counted, cost, near, ways, census, ahead }: RidershipQuestion, pause): Promise<Ridership | null> => {
  const [were, are] = [await openParts(existing.feeds, pause), await openParts(proposed.feeds, pause)]
  const [inExisting, inProposed] = [keysOf(existing.drawn, were), keysOf(proposed.drawn, are)]
  // Each feed once, whichever networks it is in.
  const parts = new Map<Id, OpenPart>()
  for (const part of [...were, ...are]) parts.set(part.layerId, { ...part, routeIds: [...new Set([...parts.get(part.layerId)?.routeIds ?? [], ...part.routeIds])] })
  const feeds = [...parts.values()].map(({ layerId, fileId, dates, routeIds }): FeedPart => ({ layerId, fileId, dates, only: routeIds, without: [] }))
  const costs = await networkCost({ ...cost, feeds }, pause)
  await pause()
  const paths = new Map<RouteKey, Path>(drawn.map(({ id, around: _, ...path }) => [id, path]))
  for (const part of parts.values()) for (const id of part.routeIds) {
    await pause()
    paths.set(routeKey(part.layerId, id), pathIn(part, id))
  }
  const arounds = new Map([...drawn.map(({ id, around }) => [id as string, around] as const), ...await aroundsOf({ feeds, stops: [], near }, pause)])
  const measured = await areasAround([...arounds.values()], ways, pause)
  if (!measured) return null
  const areas = new Map([...arounds.keys()].map((key, i) => [key, measured.areas[i]!]))
  const isWanted = new Set([...counted, ...inProposed].filter((key) => areas.has(key)))
  const pieces = new Map([...areas].map(([key, area]) => [key, piecesOf([area])]))
  const boxes = [...isWanted].flatMap((key) => pieces.get(key)!.map(([outer]) => boxOf(outer!)))
  const none = { value: null, problem: 'none' as const }
  const today = boxes.length ? await livingNear(boxes, census, pause) : null
  const then = today && ahead ? await livingNear(boxes, ahead, pause) : today
  const nearest = (key: RouteKey, blocks: readonly LivingBlock[] | undefined): NearbyRiders => {
    const all = weightOf(blocksInside(pieces.get(key)!, blocks ?? []))
    const acres = acresOf(areas.get(key)!)
    return { all: Math.round(all), perAcre: acres > 0 ? Number((all / acres).toPrecision(4)) : 0 }
  }
  // Who has transit now, by the census block.
  const served = new Map<RouteKey, Set<string>>()
  if (then && [...inProposed].some((key) => !inExisting.has(key))) for (const key of inExisting) {
    await pause()
    served.set(key, new Set(blocksInside(pieces.get(key) ?? [], then.blocks).map(({ geoid }) => geoid)))
  }
  const routes: Ridership['routes'] = {}
  for (const [key, path] of paths) {
    await pause()
    const { trips = 0, hours = 0, cost: dollars = 0 } = costs.routes[key]?.days.weekday ?? {}
    const figures: RiderFigures = { trips, hours: tidy(hours), cost: tidy(dollars), ...path, nearby: isWanted.has(key) ? nearest(key, today?.blocks) : null }
    if (ahead && inProposed.has(key)) figures.ahead = nearest(key, then?.blocks)
    if (inProposed.has(key) && !inExisting.has(key)) {
      const own = blocksInside(pieces.get(key) ?? [], then?.blocks ?? [])
      const all = weightOf(own)
      const shares = [...served].map(([other, blocks]) => [other, blocks, all && weightOf(own.filter(({ geoid }) => blocks.has(geoid))) / all] as const)
      figures.onto = shares.filter(([, , share]) => share >= MOST_OF).map(([other]) => other)
      figures.covered = all && Number((weightOf(own.filter(({ geoid }) => shares.some(([, blocks]) => blocks.has(geoid)))) / all).toFixed(3))
    }
    routes[key] = figures
  }
  const everyone = today ? blocksInside([...isWanted].flatMap((key) => pieces.get(key)!), today.blocks) : []
  return {
    streetsFrom: measured.streetsFrom, far: measured.far,
    counts: today ? { residents: today.residentsOf(everyone), jobs: await today.jobsOf(everyone) } : { residents: none, jobs: none }, routes,
  }
})
