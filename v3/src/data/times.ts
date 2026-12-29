// How long trips by transit take: between places, to a place from everywhere, and how many jobs are within a time. Runs in the worker.
import { cellFor, ridesOf, walksBetween, type Riding } from '../engines/byTransit.ts'
import { edgeOfParts } from '../engines/arrows.ts'
import { placeInside } from '../engines/areas.ts'
import { gathered, journeysUpTo, middleOfSpots, type Spot } from '../engines/journeys.ts'
import { buildNetwork, type DrawnPart } from '../engines/gtfs/network.ts'
import { DETOUR, distMi } from '../engines/paths.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { blocksInside } from '../engines/people.ts'
import { lookAhead, prepare, profile, type Access, type Prepared, type Transfers } from '../engines/raptor.ts'
import { reversed, tripsOver, type Legs } from '../engines/trips.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { FeedPart } from '../project/routes.ts'
import type { DayType, LngLat, Parts, Minutes, StopKey, Times, TimesMeasure, TravelTime } from '../project/types.ts'
import { CannotAnswer, comparing, tidyNumber } from './answering.ts'
import { blocksNear } from './census.ts'
import { boxesAround, fieldPieces, grownBox, hexagonsOf, type FieldAsked } from './demand.ts'
import { cutHexagons, groupedByArea, overlapsOf, reporting } from './geography.ts'
import { growthNear } from './forecast.ts'
import { jobsByBlock } from './jobs.ts'
import { livingNear, MOST_SQUARES, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'
import { openParts, placesIn, type FeedStops } from './transit.ts'

/** An area has `parts`, and its people and jobs are where trips start and end. */
interface AskedPlace { id: StopKey; at: LngLat | null; parts?: Parts }
export interface TimesQuestion {
  measure: TimesMeasure
  /** `at` is null for the stops of feeds. */
  places: AskedPlace[]
  /** Where trips between places end, when that is not where they start. */
  ends?: AskedPlace[]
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

export const times = comparing(async ({ measure, places: asked, ends: askedEnds, stops, field, minutes, transit: { drawn, feeds, day, from, to, mph, riding }, census }: TimesQuestion, pause): Promise<Times> => {
  const inFeeds = await placesIn(stops, pause)
  const found = (some: readonly AskedPlace[]) => some.flatMap(({ id, at, parts }) => { const own = parts ? placeInside(parts) : at ?? inFeeds.get(id); return own ? [{ id, at: own, ...(parts && { parts }) }] : [] })
  const places = found(asked)
  const opened = await openParts(feeds, pause)
  const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
  await pause()
  const [first, last, longest] = [from * 60, to * 60, measure === 'jobs' ? minutes * 60 : LONGEST]
  // Someone who arrives by the end of the period may have left long before it.
  const ahead = lookAhead(ridesOf(riding))
  const isTo = measure === 'to'
  const [open, shut] = isTo ? [first - longest - ahead, last] : [first, last + longest + ahead]
  const kept = { ...network, trips: network.trips.filter(({ arr, dep }) => arr[arr.length - 1]! >= open && dep[0]! <= shut) }
  const near = stopsAround(network.stops, mph, Math.max(riding.toStop, riding.fromStop))
  const transfers = walksBetween(network.stops, mph, riding.between)
  if (measure === 'between') {
    const prepared = prepare(kept)
    const ends = askedEnds ? found(askedEnds) : places
    const people = await peopleIn(places, ends, census, pause)
    const spots: Times['spots'] = {}
    for (const { id, at, parts } of [...places, ...ends]) {
      const own = people?.middles.get(id) ?? at
      spots[id] ??= { at: own.map((one) => Number(one.toFixed(5))) as LngLat, ...(parts && { edge: edgeOfParts(own, parts) }) }
    }
    const pairs: TravelTime[] = []
    for (const start of places) {
      const toAreas = people ? ends.filter((end) => end.id !== start.id && (start.parts || end.parts)) : []
      const ofAreas = toAreas.length ? await betweenAreas(people!.starts.get(start.id)!, toAreas.map(({ id }) => people!.ends.get(id)!), prepared, near, transfers, first, last, mph, riding, pause) : []
      for (const end of ends) if (start.id !== end.id) {
        const at = toAreas.indexOf(end)
        pairs.push({ from: start.id, to: end.id, ...(at >= 0 ? ofAreas[at]! : await between(prepared, near(start.at, riding.toStop), near(end.at, riding.toStop), transfers, first, last, secondsOnFoot(start.at, end.at, mph), riding, pause)) })
      }
    }
    return { pairs, spots, ...(people?.empty.length && { empty: people.empty }), grid: [0, 0], hexagons: [], counts: people?.counts ?? null }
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
  const value = measure !== 'jobs'
    // Whoever leaves backward at the end of the period arrives then. The first wait is how early they get there.
    ? await minutesFor(places.map(({ at }) => at), prepare(isTo ? reversed(kept, last) : kept), near, transfers, isTo ? 0 : first, isTo ? last - first : last, mph, riding, pause)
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
export const secondsOnFoot = (a: LngLat, b: LngLat, mph: number) => (distMi(a, b) * DETOUR * 3600) / mph

/** Finds the stops within a walk of a place, of `most` miles at most. */
export function stopsAround(stops: readonly { at: LngLat | null }[], mph: number, most: number): (at: LngLat, miles: number) => Access[] {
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
  const trips = access.length && egress.length ? await tripsOver(prepared, access, egress, transfers, from, to, STEP.pairs, { maxSec: LONGEST, ...ridesOf(riding) }, pause) : []
  const all = trips.map((found): Legs | null => (found && !(walked && walked.total <= found.trip.total) ? found.trip : walked))
  all.sort((a, b) => (a?.total ?? Infinity) - (b?.total ?? Infinity))
  const middle = all.length ? all[(all.length - 1) >> 1]! : walked
  const inMinutes = (seconds: number) => Math.round(seconds / 6) / 10
  return middle ? { minutes: inMinutes(middle.total), walk: inMinutes(middle.walk), wait: inMinutes(middle.wait), ride: inMinutes(middle.ride), transfers: Math.max(0, middle.rides - 1) } : { minutes: null, walk: 0, wait: 0, ride: 0, transfers: 0 }
}

interface Place { id: StopKey; at: LngLat; parts?: Parts }
/** The people of each area that trips start in, the people and jobs of each that they end in, and a point as itself. Null without any area. */
async function peopleIn(places: readonly Place[], ends: readonly Place[], census: CensusAsked, pause: Tools['pause']) {
  const areas = [...places, ...ends].flatMap(({ parts }) => (parts ? [parts] : []))
  if (!areas.length) return null
  const living = await livingNear([...new Set(areas)].flatMap((parts) => boxesAround(parts)), census, pause)
  const inside = new Map<StopKey, LivingBlock[]>()
  for (const { id, parts } of [...places, ...ends]) if (parts && !inside.has(id)) inside.set(id, blocksInside(parts, living.blocks))
  const spotsOf = ({ id, at, parts }: Place, weightOf: (block: LivingBlock) => number): Spot[] => (parts ? inside.get(id)!.map((block) => ({ at: block.at, weight: weightOf(block) })).filter(({ weight }) => weight > 0) : [{ at, weight: 1 }])
  const everything = ({ residents, jobs }: LivingBlock) => residents + jobs
  const starts = new Map(places.map((place) => [place.id, gathered(spotsOf(place, ({ residents }) => residents))]))
  const middles = new Map<StopKey, LngLat | null>()
  for (const place of [...places, ...ends]) if (place.parts) middles.set(place.id, middleOfSpots(spotsOf(place, everything)))
  const blocksOf = (some: readonly Place[]) => [...new Set(some.flatMap(({ id }) => inside.get(id) ?? []))]
  const last = new Map(ends.map((place) => [place.id, spotsOf(place, everything)]))
  return {
    starts, ends: last, middles, empty: [...new Set([...places.filter(({ id }) => !starts.get(id)!.length), ...ends.filter(({ id }) => !last.get(id)!.length)].map(({ id }) => id))],
    counts: { residents: living.residentsOf(blocksOf(places)), jobs: await living.jobsOf(blocksOf(ends)) },
  }
}
/** Trips from every spot of a place to every spot of others, on foot where that is quicker. Residents count by how many they are, and where trips end by its residents and jobs. */
async function betweenAreas(starts: readonly Spot[], ends: readonly (readonly Spot[])[], prepared: Prepared, near: ReturnType<typeof stopsAround>, transfers: Transfers, from: number, to: number, mph: number, riding: Riding, pause: Tools['pause']): Promise<Omit<TravelTime, 'from' | 'to'>[]> {
  const sums = ends.map(() => journeysUpTo(LONGEST))
  const around = ends.map((spots) => spots.map(({ at }) => near(at, riding.toStop)))
  for (const { at, weight } of starts) {
    const access = near(at, riding.toStop)
    const typical = access.length ? (await profile(prepared, access, transfers, from, to, STEP.map, { maxSec: LONGEST, ...ridesOf(riding) }, pause)).typical : null
    await pause()
    ends.forEach((spots, i) => spots.forEach((end, k) => {
      let least = secondsOnFoot(at, end.at, mph)
      if (typical) for (const { stop, sec } of around[i]![k]!) least = Math.min(least, typical[stop]! + sec)
      sums[i]!.add(least, weight * end.weight)
    }))
  }
  const inMinutes = (seconds: number) => Math.round(seconds / 6) / 10
  return sums.map((sum) => {
    const { shortest, middle, most, longest, share } = sum.found() ?? { shortest: 0, middle: null, most: 0, longest: 0, share: 0 }
    return { minutes: middle === null ? null : inMinutes(middle), walk: 0, wait: 0, ride: 0, transfers: 0, spread: { shortest: inMinutes(shortest), most: inMinutes(most), longest: inMinutes(longest), share: Number(share.toFixed(3)) } }
  })
}

type ValueOf = (blocks: readonly LivingBlock[]) => number | null | Promise<number | null>
/**
 * Minutes between the closest of some places and the middle resident of a hexagon, from the places, or to them on a timetable that is
 * run backward. The longest walk is the same at both ends, so that both directions count people in the same way.
 */
async function minutesFor(places: readonly LngLat[], prepared: Prepared, near: ReturnType<typeof stopsAround>, transfers: Transfers, from: number, to: number, mph: number, riding: Riding, pause: Tools['pause']): Promise<ValueOf> {
  const access = new Map<number, number>()
  for (const at of places) for (const { stop, sec } of near(at, riding.toStop)) access.set(stop, Math.min(sec, access.get(stop) ?? Infinity))
  const { typical } = await profile(prepared, [...access].map(([stop, sec]) => ({ stop, sec })), transfers, from, to, STEP.pairs, { maxSec: LONGEST, ...ridesOf(riding) }, pause)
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
  const boxes = [
    ...boxesAround(pieces).map((box) => grownBox(box, (longest * mph) / 3600 / DETOUR)),
    ...stops.flatMap(({ at }) => (at ? [grownBox([...at, ...at], fromStop)] : [])),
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
