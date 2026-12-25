// How long trips by transit take: between places, to a place from everywhere, and how many jobs are within a time. Runs in the worker.
import { cellFor, ridesOf, walksBetween, type Riding } from '../engines/byTransit.ts'
import { buildNetwork, type DrawnPart } from '../engines/gtfs/network.ts'
import { DETOUR, distMi } from '../engines/paths.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { blocksInside } from '../engines/people.ts'
import { prepare, profile, type Access, type Prepared, type Transfers } from '../engines/raptor.ts'
import { legsOf, reversed, type Legs } from '../engines/trips.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { FeedPart } from '../project/routes.ts'
import type { DayType, LngLat, Parts, Minutes, StopKey, Times, TimesMeasure, TravelTime } from '../project/types.ts'
import { CannotAnswer, comparing, tidyNumber } from './answering.ts'
import { blocksNear } from './census.ts'
import { boxesAround, fieldPieces, hexagonsOf, type FieldAsked } from './demand.ts'
import { cutHexagons, groupedByArea, overlapsOf, reporting } from './geography.ts'
import { growthNear } from './forecast.ts'
import { jobsByBlock } from './jobs.ts'
import { livingNear, MOST_SQUARES, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'
import { openParts, placesIn, type FeedStops } from './transit.ts'

export interface TimesQuestion {
  measure: TimesMeasure
  /** `at` is null for the stops of feeds. */
  places: { id: StopKey; at: LngLat | null }[]
  stops: FeedStops[]
  /** Of the map. Null between places. */
  field: FieldAsked | null
  minutes: number
  transit: { drawn: DrawnPart[]; feeds: FeedPart[]; day: DayType; from: Minutes; to: Minutes; mph: number; riding: Riding }
  census: CensusAsked
}
/** Longer trips are not worth telling apart. In seconds. */
const LONGEST = 7200
/** Between two times to leave, in seconds. Fewer for a map, whose every hexagon is a start. */
const STEP = { pairs: 120, map: 300 }

export const times = comparing(async ({ measure, places: asked, stops, field, minutes, transit: { drawn, feeds, day, from, to, mph, riding }, census }: TimesQuestion, pause): Promise<Times> => {
  const inFeeds = await placesIn(stops, pause)
  const places = asked.flatMap(({ id, at }) => { const own = at ?? inFeeds.get(id); return own ? [{ id, at: own }] : [] })
  const opened = await openParts(feeds, pause)
  const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
  await pause()
  const [first, last, longest] = [from * 60, to * 60, measure === 'jobs' ? minutes * 60 : LONGEST]
  // Someone who arrives by the end of the period may have left long before it.
  const [open, shut] = measure === 'to' ? [first - longest, last] : [first, last + longest]
  const kept = { ...network, trips: network.trips.filter(({ arr, dep }) => arr[arr.length - 1]! >= open && dep[0]! <= shut) }
  const near = stopsAround(network.stops, mph, Math.max(riding.toStop, riding.fromStop))
  const transfers = walksBetween(network.stops, mph, riding.between)
  if (measure === 'between') {
    const prepared = prepare(kept)
    const pairs: TravelTime[] = []
    for (const start of places) for (const end of places) if (start.id !== end.id) {
      pairs.push({ from: start.id, to: end.id, ...await between(prepared, near(start.at, riding.toStop), near(end.at, riding.toStop), transfers, first, last, secondsOnFoot(start.at, end.at, mph), riding, pause) })
    }
    return { pairs, grid: [0, 0], hexagons: [], counts: null }
  }
  const boundary = await fieldPieces(field!, pause)
  const { mapped } = await reporting(field!, boundary, boxesAround(boundary), pause)
  const { areas, cellAcres } = mapped
  const pieces: Parts = areas && field!.allocation === 'whole' ? Object.values(areas).flatMap(({ parts }) => parts) : boundary
  const living = await livingNear(boxesAround(pieces), census, pause)
  const inside = blocksInside(pieces, living.blocks).filter(({ residents }) => residents > 0)
  if (!inside.length) return { ...mapped, pairs: [], grid: [0, 0], hexagons: [], counts: { residents: living.residentsOf([]), jobs: await living.jobsOf([]) } }
  const isCensus = field!.geography?.kind === 'census'
  const { grid, blocksIn } = areas
    ? { grid: [0, 0] as LngLat, blocksIn: groupedByArea(areas, living.blocks, isCensus) }
    : hexagonsOf(blocksInside(pieces, living.blocks), inside, undefined, cellAcres)
  const cuts = areas ? {} : await cutHexagons(pieces, grid, blocksIn.keys(), cellAcres, pause)
  const overlaps = isCensus ? [] : overlapsOf(blocksIn).map(({ ids, blocks }) => ({ ids, figures: { residents: Math.round(blocks.reduce((sum, one) => sum + one.residents, 0)) } }))
  const everyone = [...new Set([...blocksIn.values()].flat())]
  const value = measure === 'to'
    ? await minutesTo(places.map(({ at }) => at), kept, near, transfers, first, last, mph, riding, pause)
    : await jobsWithin(await worksites(network.stops, pieces, longest, mph, riding, census, pause), prepare(kept), near, transfers, first, last, longest, mph, riding, pause)
  const hexagons: Times['hexagons'] = []
  const sums = measure === 'jobs' ? AVERAGED.map((id) => ({ id, people: 0, all: 0 })) : []
  /** Everyone counts once in an average, with the first of the polygons they are in. */
  const counted = new Set<LivingBlock>()
  for (const [id, blocks] of blocksIn) {
    const residents = Math.round(blocks.reduce((sum, one) => sum + one.residents, 0))
    if (!blocks.some((one) => one.residents > 0)) continue
    const own = await value(blocks)
    hexagons.push({ id, residents, value: own })
    const fresh = blocks.filter((block) => !counted.has(block))
    for (const block of fresh) counted.add(block)
    for (const one of sums) {
      const people = fresh.reduce((sum, block) => sum + (one.id === 'residents' ? block.residents : (one.id === 'noVehicle' ? block.households : block.residents) * living.groups(block.area)[one.id]), 0)
      one.people += people
      one.all += people * (own ?? 0)
    }
  }
  return {
    ...mapped, ...(Object.keys(cuts).length > 0 && { cuts }), ...(overlaps.length > 0 && { overlaps }), pairs: [], grid, hexagons: hexagons.sort((a, b) => a.id - b.id), counts: { residents: living.residentsOf(everyone), jobs: await living.jobsOf(everyone) },
    ...(measure === 'jobs' && { averages: sums.filter(({ people }) => people > 0).map(({ id, people, all }) => ({ id, value: tidyNumber(all / people) })) }),
  }
})
/** Whose averages there are: everyone's, and those of groups. */
const AVERAGED = ['residents', 'minority', 'poverty', 'noVehicle', 'over64'] as const
const secondsOnFoot = (a: LngLat, b: LngLat, mph: number) => (distMi(a, b) * DETOUR * 3600) / mph

/** Finds the stops within a walk of a place, of `most` miles at most. */
function stopsAround(stops: readonly { at: LngLat | null }[], mph: number, most: number): (at: LngLat, miles: number) => Access[] {
  const cell = cellFor(most / DETOUR)
  const cells = new Map<string, number[]>()
  stops.forEach(({ at }, i) => {
    if (!at) return
    const key = `${Math.floor(at[0] / cell)},${Math.floor(at[1] / cell)}`
    cells.set(key, [...(cells.get(key) ?? []), i])
  })
  return (at, miles) => {
    const [x, y] = [Math.floor(at[0] / cell), Math.floor(at[1] / cell)]
    return [-1, 0, 1].flatMap((dx) => [-1, 0, 1].flatMap((dy) => (cells.get(`${x + dx},${y + dy}`) ?? []).flatMap((stop) => {
      const sec = secondsOnFoot(at, stops[stop]!.at!, mph)
      return (sec * mph) / 3600 <= miles ? [{ stop, sec }] : []
    })))
  }
}

/** The middle one of the trips that leave at different times of the period. */
async function between(prepared: Prepared, access: Access[], egress: Access[], transfers: Transfers, from: number, to: number, onFoot: number, riding: Riding, pause: Tools['pause']): Promise<Omit<TravelTime, 'from' | 'to'>> {
  const walked: Legs | null = onFoot <= LONGEST ? { total: onFoot, walk: onFoot, wait: 0, ride: 0, rides: 0 } : null
  const all: (Legs | null)[] = []
  if (access.length && egress.length) for (let depart = from; depart < to; depart += STEP.pairs) {
    await pause()
    const found = legsOf(prepared, access, egress, transfers, depart, { maxSec: LONGEST, ...ridesOf(riding) })
    all.push(found && !(walked && walked.total <= found.total) ? found : walked)
  }
  all.sort((a, b) => (a?.total ?? Infinity) - (b?.total ?? Infinity))
  const middle = all.length ? all[(all.length - 1) >> 1]! : walked
  const inMinutes = (seconds: number) => Math.round(seconds / 6) / 10
  return middle ? { minutes: inMinutes(middle.total), walk: inMinutes(middle.walk), wait: inMinutes(middle.wait), ride: inMinutes(middle.ride), transfers: Math.max(0, middle.rides - 1) } : { minutes: null, walk: 0, wait: 0, ride: 0, transfers: 0 }
}

type ValueOf = (blocks: readonly LivingBlock[]) => number | null | Promise<number | null>
/** Minutes to the closest of some places for the middle resident of a hexagon, arriving at any time in the period. */
async function minutesTo(places: readonly LngLat[], network: { stops: readonly { at: LngLat | null }[]; trips: Parameters<typeof reversed>[0]['trips'] }, near: ReturnType<typeof stopsAround>, transfers: Transfers, from: number, to: number, mph: number, riding: Riding, pause: Tools['pause']): Promise<ValueOf> {
  const access = new Map<number, number>()
  for (const at of places) for (const { stop, sec } of near(at, riding.toStop)) access.set(stop, Math.min(sec, access.get(stop) ?? Infinity))
  // Whoever leaves backward at the end of the period arrives then.
  const { typical } = await profile(prepare(reversed(network, to)), [...access].map(([stop, sec]) => ({ stop, sec })), transfers, 0, to - from, STEP.pairs, { maxSec: LONGEST, ...ridesOf(riding) }, pause)
  const secondsFrom = (at: LngLat) => Math.min(...places.map((place) => secondsOnFoot(at, place, mph)), ...near(at, riding.toStop).map(({ stop, sec }) => typical[stop]! + sec))
  return (blocks) => {
    const all = blocks.filter(({ residents }) => residents > 0).map(({ at, residents }) => ({ residents, seconds: secondsFrom(at) })).sort((a, b) => a.seconds - b.seconds)
    let left = all.reduce((sum, { residents }) => sum + residents, 0) / 2
    const middle = all.find(({ residents }) => (left -= residents) <= 0)
    return middle && middle.seconds <= LONGEST ? Math.round(middle.seconds / 60) : null
  }
}

/** Blocks with jobs near any stop, or on foot from the map. The map itself may be much smaller than what transit reaches. */
async function worksites(stops: readonly { at: LngLat | null }[], pieces: FieldAsked['area'] & {}, longest: number, mph: number, { fromStop }: Riding, census: CensusAsked, pause: Tools['pause']): Promise<Worksite[]> {
  const grown = ([west, south, east, north]: Box, miles: number): Box => {
    const [lat, lng] = [miles / 69, miles / (69 * Math.cos((((south + north) / 2) * Math.PI) / 180))]
    return [west - lng, south - lat, east + lng, north + lat]
  }
  const boxes = [
    ...boxesAround(pieces).map((box) => grown(box, (longest * mph) / 3600 / DETOUR)),
    ...stops.flatMap(({ at }) => (at ? [grown([...at, ...at], fromStop)] : [])),
  ]
  if (squaresForBoxes(boxes, 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  const blocks = await blocksNear(boxes, pause)
  const [jobs, growth] = await Promise.all([jobsByBlock(blocks.map(({ geoid }) => geoid)), growthNear(boxes, census, pause)])
  if (!jobs) throw new CannotAnswer('failed')
  return blocks.flatMap(({ geoid, at }) => { const own = (jobs.get(geoid) ?? 0) + (growth?.get(geoid)?.jobs ?? 0); return own > 0 ? [{ at, jobs: own }] : [] })
}

interface Worksite { at: LngLat; jobs: number }
/** Jobs within some minutes of where the middle of a hexagon's residents is, leaving at any time in the period. */
async function jobsWithin(worked: readonly Worksite[], prepared: Prepared, near: ReturnType<typeof stopsAround>, transfers: Transfers, from: number, to: number, longest: number, mph: number, riding: Riding, pause: Tools['pause']): Promise<ValueOf> {
  /** The blocks with jobs around each stop, with the walk there in seconds. */
  const around = new Map<number, { block: number; sec: number }[]>()
  const farthest = (longest * mph) / 3600 / DETOUR / 69
  worked.forEach(({ at }, block) => { for (const { stop, sec } of near(at, riding.fromStop)) { const own = around.get(stop); if (own) own.push({ block, sec }); else around.set(stop, [{ block, sec }]) } })
  await pause()
  return async (lived) => {
    const all = lived.reduce((sum, { residents }) => sum + residents, 0)
    const start = lived.reduce(([lng, lat], { at, residents }): LngLat => [lng + (at[0] * residents) / all, lat + (at[1] * residents) / all], [0, 0] as LngLat)
    const isIn = new Uint8Array(worked.length)
    worked.forEach(({ at }, i) => { if (Math.abs(at[1] - start[1]) <= farthest && secondsOnFoot(start, at, mph) <= longest) isIn[i] = 1 })
    const access = near(start, riding.toStop)
    if (access.length) {
      const { typical } = await profile(prepared, access, transfers, from, to, STEP.map, { maxSec: longest, ...ridesOf(riding) }, pause)
      for (const [stop, some] of around) {
        const left = longest - typical[stop]!
        if (left >= 0) for (const { block, sec } of some) if (sec <= left) isIn[block] = 1
      }
    }
    return worked.reduce((sum, { jobs }, i) => sum + (isIn[i] ? jobs : 0), 0)
  }
}
