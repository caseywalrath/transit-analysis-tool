// The ADA service area of a network: what is around the transit routes that carry the requirement, who is inside, and what each
// of them adds. Runs in the worker.
import { areaSqMi, placesAlong } from '../engines/areas.ts'
import { joinAreas, rounded, sharedBy } from '../engines/clip.ts'
import { field as fieldIn } from '../engines/gtfs/csv.ts'
import { waysIn } from '../engines/gtfs/copy.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { hasCoords } from '../engines/gtfs/trips.ts'
import { MI_PER_DEG } from '../engines/paths.ts'
import { areasClose, blocksInside, sumOf, type Block, type Counts } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { groupCells, groupsByRate } from '../engines/profile.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { corridorOf, fillGaps, lostWithout, overlay, type Corridor } from '../engines/serviceArea.ts'
import { allRuns, isPeakOnly, runsEver, runsIn, runsOf, type Run, type RunsByDay } from '../engines/serviceHours.ts'
import { usualAda } from '../project/ada.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { modeOfType } from '../project/modes.ts'
import { kindOfMode } from '../project/near.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import type { AdaArea, AdaGroup, AdaRoute, AdaStatus, Id, LngLat, Parts, RouteKey } from '../project/types.ts'
import { comparing, tidyNumber } from './answering.ts'
import { changedIn, fieldOf, idsOf, nobody, type Upto } from './answers.ts'
import { surveyOf } from './census.ts'
import { growthOf } from './forecast.ts'
import type { Tools } from './near.ts'
import { boxOf, meets } from './squares.ts'
import { openParts } from './transit.ts'

/** Trips that follow the same path and stop at the same stations. */
export interface DrawnCorridor { path: LngLat[]; stations: LngLat[]; runs: RunsByDay }
export interface DrawnAda { id: Id; ada: AdaStatus; kind: 'bus' | 'rail'; patterns: DrawnCorridor[]; /** It has no times on any day. It may still run. */ isUntimed: boolean }
export interface AdaQuestion {
  drawn: DrawnAda[]
  feeds: FeedPart[]
  /** By feed, the transit routes whose requirement differs from the usual one for their mode. */
  ada: Record<Id, Record<string, AdaStatus>>
  /** The weekday hours that the area is for. Null for all hours of every day. */
  hours: Run[] | null
  /** The weekday peaks, for saying what runs only then. */
  peaks: Run[]
  miles: number
  gapSqMi: number
  breakMin: number
  area: Parts | null
  census: CensusAsked
}

interface Around { key: RouteKey; ada: AdaStatus; corridors: Corridor[]; /** Places along it, close enough together to say which map squares are near. */ places: LngLat[] }
/** Corridors take a third of the time, and hardly any change when a transit route is made exempt or the hours are others. */
const known = new Map<string, Parts>()
const MOST_KNOWN = 5000
function knownCorridor(kind: 'bus' | 'rail', places: readonly LngLat[], name: string, miles: number): Parts {
  const id = `${kind} ${miles} ${name}`
  const found = known.get(id) ?? corridorOf(kind, places, places, miles)
  if (known.size >= MOST_KNOWN) known.clear()
  known.set(id, found)
  return found
}
/** What is around every pattern of the chosen transit routes. Those of a timetable that never run on its dates are left out. */
async function corridorsOf({ drawn, feeds, ada, miles, breakMin }: AdaQuestion, pause: Tools['pause']): Promise<Around[]> {
  const found: Around[] = []
  const add = (key: RouteKey, status: AdaStatus, kind: 'bus' | 'rail', patterns: readonly { path: readonly LngLat[]; stations: readonly LngLat[]; runs: RunsByDay | null }[]) => {
    // Many patterns differ only in when they run, or in the stops that they skip.
    const same = new Map<string, { places: readonly LngLat[]; runs: (RunsByDay | null)[] }>()
    for (const { path, stations, runs } of patterns) {
      const places = kind === 'rail' ? stations : path
      const name = places.join(' ')
      const one = same.get(name)
      if (one) one.runs.push(runs)
      else same.set(name, { places, runs: [runs] })
    }
    const corridors = [...same].map(([name, { places, runs }]): Corridor => ({ route: key, parts: knownCorridor(kind, places, name, miles), runs: joinDays(runs) }))
    found.push({ key, ada: status, corridors, places: [...same.values()].flatMap(({ places }) => (kind === 'rail' ? places : placesAlong(places, 1))) })
  }
  for (const { id, ada: status, kind, patterns, isUntimed } of drawn) {
    await pause()
    add(id, status, kind, patterns.map((one) => (isUntimed ? { ...one, runs: null } : one)))
  }
  for (const { layerId, feed, dates, routeIds } of await openParts(feeds, pause)) for (const id of routeIds) {
    await pause()
    const ways = waysIn(feed, id, dates).flat()
    if (!ways.length) continue
    const mode = modeOfType(fieldIn(feed.routes.get(id)!, 'route_type'))
    // Trips with the same stops can take another street between them.
    const paths = ways.flatMap((way) => [...way.shapes].map(([shape, trips]) => ({ ...way, shapes: new Map([[shape, trips]]), days: byDay((day) => way.days[day].filter(({ shapeId }) => shapeId === shape)) })))
    add(routeKey(layerId, id), ada[layerId]?.[id] ?? usualAda(mode), kindOfMode(mode) === 'bus' ? 'bus' : 'rail', paths.map((way) => ({
      path: wayPath(feed, way), stations: way.stopIds.flatMap((stopId): LngLat[] => { const stop = feed.stops.get(stopId); return hasCoords(stop) ? [[stop.lon, stop.lat]] : [] }),
      runs: byDay((day) => runsOf(way.days[day].map(({ start, end }) => ({ start: start / 60, end: end / 60 })), breakMin)),
    })))
  }
  return found
}
const byDay = <T>(make: (day: (typeof DAY_TYPES)[number]) => T) => ({ weekday: make('weekday'), saturday: make('saturday'), sunday: make('sunday') })
const joinDays = (all: readonly (RunsByDay | null)[]): RunsByDay | null => {
  const timed = all.filter((one) => one !== null)
  return timed.length < all.length ? null : byDay((day) => allRuns(timed.map((one) => one[day])))
}
/** The map squares near some places, and gaps. One box around a long corridor would hold much that is far from it. */
function boxesNear(places: readonly LngLat[], miles: number, gaps: Parts, area: Parts | null): Box[] {
  const seen = new Map<string, LngLat>()
  for (const at of places) seen.set(`${at[0].toFixed(2)} ${at[1].toFixed(2)}`, at)
  // A place stands for those within a hundredth of a degree of it.
  const far = miles / MI_PER_DEG + 0.01
  const boxes = [...seen.values()].map(([lng, lat]): Box => { const wide = far / Math.cos((lat * Math.PI) / 180); return [lng - wide, lat - far, lng + wide, lat + far] })
  const within = area?.map(([outer]) => boxOf(outer!))
  return [...boxes, ...gaps.map(([outer]) => boxOf(outer!))].filter((box) => !within || within.some((one) => meets(one, box)))
}

const GROUPS: AdaGroup[] = ['disability', 'over64']
/** Smaller than this is what rounding leaves where two outlines meet, in square miles. */
const NOTHING = 1e-6
interface Found { answer: AdaArea; upto: Upto; boxes: Box[] }
async function found(question: AdaQuestion, pause: Tools['pause']): Promise<Found> {
  const { hours, peaks, miles, gapSqMi, area, census } = question
  const isServed = (corridor: Corridor) => (hours ? runsIn(corridor, 'weekday', hours) : runsEver(corridor))
  const around = (await corridorsOf(question, pause)).map((one) => ({ ...one, served: one.corridors.filter(isServed) }))
  const inside = (parts: Parts) => (area ? sharedBy(parts, area) : parts)
  const routes: Record<RouteKey, AdaRoute> = {}
  const own: Parts[] = []
  for (const { key, ada, corridors, served } of around) {
    await pause()
    const joined = joinAreas(served.flatMap(({ parts }) => parts))
    own.push(joined)
    const runs = joinDays(corridors.map((one) => one.runs))
    routes[key] = { ada, sqMi: tidyNumber(areaSqMi(inside(joined))), alone: null, runs, peakOnly: isPeakOnly(runs, peaks) }
  }
  const required = around.flatMap(({ key, ada, places }, i) => (ada === 'required' && own[i]!.length ? [{ key, parts: own[i]!, places }] : []))
  const overlaid = await overlay(required.map(({ parts }) => parts), pause)
  const all = fillGaps(overlaid.all, gapSqMi)
  const [total, gaps] = [inside(all.parts), inside(all.gaps)]
  const boxes = boxesNear(required.flatMap(({ places }) => places), miles, all.gaps, area)
  const answer: AdaArea = {
    parts: rounded(total), gaps: rounded(gaps), sqMi: tidyNumber(areaSqMi(total)), gapsSqMi: tidyNumber(areaSqMi(gaps)),
    counts: { residents: nobody(), jobs: nobody() }, groups: GROUPS.map((id) => ({ id, value: 0 })), routes,
    outside: around.flatMap(({ key, ada, corridors, served }) => (ada === 'required' && !served.length && corridors.some((one) => one.parts.length > 0 && runsEver(one)) ? [key] : [])),
    bare: around.flatMap(({ key, ada, corridors }) => (ada === 'required' && !corridors.some(({ parts }) => parts.length) ? [key] : [])),
  }
  if (!total.length) {
    for (const { key } of required) routes[key]!.alone = { sqMi: 0, residents: 0 }
    return { answer, upto: { parts: [], blocks: new Set() }, boxes }
  }

  const field = await fieldOf(total, census, pause, boxes)
  // Pieces may overlap. Many small ones say sooner than one large one which census areas are cut.
  const piecesOf = (some: readonly { parts: Parts }[], filled: Parts) => [...some.flatMap(({ parts }) => parts), ...filled]
  const within = area ?? undefined
  const blocks = blocksInside(total, field.blocks)
  await pause()
  const shares = field.share(piecesOf(required, all.gaps), blocks, within)
  const residents = field.residents(total, blocks, within, shares)
  answer.counts = { residents, jobs: await field.jobs(blocks) } satisfies Counts
  const cells = groupCells(GROUPS)
  const near = [...shares.keys()]
  const [areas, tracts] = await Promise.all([
    surveyOf(near, census.level, census.year, cells.areas), surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', census.year, cells.tracts),
  ])
  // Those who come are like those of today.
  const today = field.growth && residents.value !== null ? sumOf(shares, field.livedIn) : 0
  const more = today > 0 ? residents.value! / today : 1
  answer.groups = groupsByRate(field.both(blocks, shares), { areas, tracts }, GROUPS).map((value, i) => ({ id: GROUPS[i]!, value: value === null ? null : tidyNumber(value * more) }))

  // Asked for each transit route, among all the blocks of a region.
  const byArea = new Map<string, Block[]>()
  const [{ geoid: anyArea } = { geoid: '' }] = field.areas
  for (const block of blocks) { const id = block.geoid.slice(0, anyArea.length); byArea.set(id, [...byArea.get(id) ?? [], block]) }
  /** Who is lost with a transit route: what the census areas that lose land have now, less what they have without it. */
  const lostWith = (i: number, lost: Parts, filled: Parts): number => {
    const some = areasClose(lost, field.areas).filter(({ geoid }) => field.livedIn(geoid) && shares.has(geoid))
    const close = some.flatMap(({ geoid }) => byArea.get(geoid) ?? [])
    const gone = new Set(blocksInside(lost, close))
    const then = field.share(piecesOf(required.toSpliced(i, 1), filled), close.filter((block) => !gone.has(block)), within, some)
    const now = sumOf(new Map(some.map(({ geoid }) => [geoid, Math.max(0, shares.get(geoid)! - (then.get(geoid) ?? 0))])), field.livedIn)
    return field.growth ? Math.max(0, now + growthOf([...gone], field.growth, 'residents')) : now
  }
  for (const [i, only] of overlaid.only.entries()) {
    await pause()
    const { lost: anywhere, gaps: filled } = lostWithout(overlaid.all, all.gaps, only, gapSqMi)
    const lost = inside(anywhere)
    const sqMi = areaSqMi(lost)
    const isLost = sqMi > NOTHING
    routes[required[i]!.key]!.alone = { sqMi: isLost ? tidyNumber(sqMi) : 0, residents: residents.value === null ? null : isLost ? tidyNumber(lostWith(i, lost, filled)) : 0 }
  }
  return { answer, upto: { parts: total, blocks: idsOf(blocks) }, boxes }
}

export const adaArea = comparing(found, async ({ answer, upto, boxes }, before, { area, census }, pause): Promise<AdaArea> => {
  if (!before) return answer
  const kept = areaSqMi(sharedBy(before.upto.parts, upto.parts))
  const sizes = [answer.sqMi - kept, kept, before.answer.sqMi - kept]
  const all = await changedIn([before.upto], [upto], census, area ?? undefined, pause, [...before.boxes, ...boxes])
  // The first, the middle and the last of the classes. An area has no better or worse.
  const changed = [all[0]!, all[2]!, all[4]!].map((one, i) => ({ ...one, parts: rounded(one.parts), sqMi: tidyNumber(Math.max(0, sizes[i]!)) }))
  return { ...answer, parts: [], gaps: [], changed, before: { ...before.answer, parts: [], gaps: [] } }
})
