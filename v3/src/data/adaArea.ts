// The ADA service area of a network: what is around the transit routes that carry the requirement, who is inside, and what each
// of them adds. Runs in the worker.
import { areaSqMi, placesAlong } from '../engines/areas.ts'
import { beyond, inBox, joinAreas, rounded, sharedBy, without } from '../engines/clip.ts'
import { field as fieldIn } from '../engines/gtfs/csv.ts'
import { waysIn } from '../engines/gtfs/copy.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { hasCoords } from '../engines/gtfs/trips.ts'
import { boundsOf, MI_PER_DEG, simplify } from '../engines/paths.ts'
import { areasClose, blocksInside, sumOf, type Block, type Counts } from '../engines/people.ts'
import type { Box } from '../engines/prefetchGrid.ts'
import { groupCells, groupsByRate } from '../engines/profile.ts'
import { DAY_TYPES } from '../engines/schedule.ts'
import { corridorOf, fillGaps, lostWithout, overlay, stepsOf, thinned, type Corridor } from '../engines/serviceArea.ts'
import { allRuns, isPeakOnly, runsEver, runsIn, runsOf, type Run, type RunsByDay } from '../engines/serviceHours.ts'
import { usualAda } from '../project/ada.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { modeOfType } from '../project/modes.ts'
import { kindOfMode } from '../project/near.ts'
import { routeKey, type FeedPart } from '../project/routes.ts'
import { pack, type Packed } from '../engines/packed.ts'
import type { DayType } from '../engines/schedule.ts'
import type { AdaArea, AdaGroup, AdaRoute, AdaStatus, Id, LngLat, Parts, RouteKey } from '../project/types.ts'
import { answering, comparing, isBoth, tidyNumber, type Answer, type Both } from './answering.ts'
import { changedIn, fieldOf, idsOf, nobody, type Upto } from './answers.ts'
import { surveyOf } from './census.ts'
import { growthOf } from './forecast.ts'
import type { Tools } from './near.ts'
import { boxOf, meets } from './squares.ts'
import { openParts } from './transit.ts'
import { sumBlocks, tripEnds } from './tripEnds.ts'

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

interface Around { key: RouteKey; ada: AdaStatus; corridors: Corridor[]; /** Places along it, close enough together to say which map squares are near. */ places: LngLat[]; /** What its trips follow. */ ways: { path: readonly LngLat[]; runs: RunsByDay | null }[] }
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
    found.push({ key, ada: status, corridors, ways: patterns.map(({ path, runs }) => ({ path, runs })), places: [...same.values()].flatMap(({ places }) => (kind === 'rail' ? places : placesAlong(places, 1))) })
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

export const GROUPS: AdaGroup[] = ['ambulatory', 'disability', 'over64']
/** Smaller than this is what rounding leaves where two outlines meet, in square miles. */
const NOTHING = 1e-6
type Field = Awaited<ReturnType<typeof fieldOf>>
/** The rates of the groups in some census areas. */
async function surveysOf(near: readonly string[], { level, year }: CensusAsked) {
  const cells = groupCells(GROUPS)
  const [areas, tracts] = await Promise.all([surveyOf(near, level, year, cells.areas), surveyOf([...new Set(near.map((geoid) => geoid.slice(0, 11)))], 'tract', year, cells.tracts)])
  return { areas, tracts }
}
/** Residents of each group among those inside. */
function groupsIn(field: Field, surveys: Awaited<ReturnType<typeof surveysOf>>, shares: ReadonlyMap<string, number>, residents: number | null): (number | null)[] {
  // Those who come are like those of today.
  const today = field.growth && residents !== null ? sumOf(shares, field.livedIn) : 0
  const more = today > 0 ? residents! / today : 1
  // These groups are of residents, not of households.
  return groupsByRate({ residents: shares, homes: shares }, surveys, GROUPS).map((value) => (value === null ? null : tidyNumber(value * more)))
}
/** The same for an area that nothing else is asked about. */
export const groupsAmong = async (field: Field, census: CensusAsked, shares: ReadonlyMap<string, number>, residents: number | null): Promise<(number | null)[]> => groupsIn(field, await surveysOf([...shares.keys()], census), shares, residents)
/** Blocks by the census area that they are in. */
function byArea(blocks: readonly Block[], areas: Field['areas']): Map<string, Block[]> {
  const found = new Map<string, Block[]>()
  const length = areas[0]?.geoid.length ?? 0
  for (const block of blocks) {
    const id = block.geoid.slice(0, length)
    const own = found.get(id)
    if (own) own.push(block)
    else found.set(id, [block])
  }
  return found
}
/** They may overlap. Many small ones say sooner than one large one which census areas are cut. */
export const piecesOf = (some: readonly { parts: Parts }[], filled: Parts): Parts => [...some.flatMap(({ parts }) => parts), ...filled]
/** What a network requires, when the area is for. */
export async function requiredArea(question: AdaQuestion, pause: Tools['pause']) {
  const { hours, miles, gapSqMi, area } = question
  const isServed = (corridor: Corridor) => (hours ? runsIn(corridor, 'weekday', hours) : runsEver(corridor))
  const around = (await corridorsOf(question, pause)).map((one) => ({ ...one, served: one.corridors.filter(isServed) }))
  const inside = (parts: Parts) => (area ? sharedBy(parts, area) : parts)
  const own: Parts[] = []
  for (const { served } of around) {
    await pause()
    own.push(joinAreas(served.flatMap(({ parts }) => parts)))
  }
  const required = around.flatMap(({ key, ada, places }, i) => (ada === 'required' && own[i]!.length ? [{ key, parts: own[i]!, places }] : []))
  const overlaid = await overlay(required.map(({ parts }) => parts), pause)
  const all = fillGaps(overlaid.all, gapSqMi)
  const [total, gaps] = [inside(all.parts), inside(all.gaps)]
  return {
    around, own, inside, required, overlaid, all, total, gaps, boxes: boxesNear(required.flatMap(({ places }) => places), miles, all.gaps, area),
    outside: around.flatMap(({ key, ada, corridors, served }) => (ada === 'required' && !served.length && corridors.some((one) => one.parts.length > 0 && runsEver(one)) ? [key] : [])),
    bare: around.flatMap(({ key, ada, corridors }) => (ada === 'required' && !corridors.some(({ parts }) => parts.length) ? [key] : [])),
  }
}
/** What a transit route with a requirement adds, for the map: its corridor when the area is for, and the paths of its trips then. */
export interface AdaCorridor { key: RouteKey; /** The only one of two networks that has it. */ only?: 'existing' | 'proposed'; /** Both have it, and this is its corridor in one of them. */ of?: 'existing' | 'proposed'; parts: Packed; paths: Packed }
async function corridorsFor(question: AdaQuestion, pause: Tools['pause']): Promise<AdaCorridor[]> {
  const { hours, area } = question
  const isServed = (one: Pick<Corridor, 'runs'>) => (hours ? runsIn(one, 'weekday', hours) : runsEver(one))
  const found: AdaCorridor[] = []
  for (const { key, ada, corridors, ways } of await corridorsOf(question, pause)) {
    if (ada !== 'required') continue
    await pause()
    const all = joinAreas(corridors.filter(isServed).flatMap(({ parts }) => parts))
    const parts = area ? sharedBy(all, area) : all
    if (!parts.length) continue
    const paths = [...new Map(ways.filter(isServed).map(({ path }) => { const drawn = simplify(path, DRAWN_FT / 3); return [drawn.join(' '), drawn] })).values()]
    found.push({ key, parts: forMap(parts), paths: pack(paths.filter((path) => path.length > 1).map((path) => [path])) })
  }
  return found
}
/** Which transit routes make each part of an area. Of two networks, those of either. */
export const adaCorridors = answering(async (question: AdaQuestion | Both<AdaQuestion>, pause): Promise<AdaCorridor[]> => {
  if (!isBoth(question)) return corridorsFor(question, pause)
  const [now, before] = [await corridorsFor(question.proposed, pause), await corridorsFor(question.existing, pause)]
  const [is, was] = [now, before].map((some) => new Set(some.map(({ key }) => key))) as [Set<RouteKey>, Set<RouteKey>]
  const own = new Map(before.map((one) => [one.key, one]))
  // One whose corridor is another one in each network is there twice.
  const same = new Set(now.flatMap((one) => { const old = own.get(one.key); return old && isSameShape(one.parts, old.parts) ? [one.key] : [] }))
  return [
    ...now.map((one): AdaCorridor => (was.has(one.key) ? same.has(one.key) ? one : { ...one, of: 'proposed' } : { ...one, only: 'proposed' })),
    ...before.filter(({ key }) => !same.has(key)).map((one): AdaCorridor => (is.has(one.key) ? { ...one, of: 'existing' } : { ...one, only: 'existing' })),
  ]
})
const isSameShape = (a: Packed, b: Packed) => a.places.length === b.places.length && a.places.every((value, i) => value === b.places[i])

/** What is in one piece of an area that is gained or lost. */
export interface AdaPieceQuestion { parts: Parts; area: Parts | null; census: CensusAsked }
export interface AdaPiece extends Counts { sqMi: number; groups: (number | null)[]; /** Those with difficulty walking, block by block, or all residents without data on them, and jobs. */ homes: number; work: number }
export const adaPiece = answering(async ({ parts, area, census }: AdaPieceQuestion, pause): Promise<AdaPiece> => {
  const boxes = parts.map(([outer]) => boxOf(outer!))
  const field = await fieldOf(parts, census, pause, boxes)
  await pause()
  const inside = blocksInside(parts, field.blocks)
  const within = area ?? undefined
  const shares = field.share(parts, inside, within)
  const residents = field.residents(parts, inside, within, shares)
  const ends = await tripEnds(parts, null, boxes, census, pause)
  return { sqMi: tidyNumber(areaSqMi(parts)), residents, jobs: inside.length ? await field.jobs(inside) : nobody(), groups: await groupsAmong(field, census, shares, residents.value), homes: ends ? tidyNumber(sumBlocks(ends.inBase, ends.walking)) : 0, work: ends?.jobs ?? 0 }
})
interface Found { answer: AdaArea; upto: Upto; boxes: Box[] }
async function found(question: AdaQuestion, pause: Tools['pause']): Promise<Found> {
  const { peaks, gapSqMi, area, census, miles } = question
  const { around, own, inside, required, overlaid, all, total, gaps, boxes, outside, bare } = await requiredArea(question, pause)
  const routes: Record<RouteKey, AdaRoute> = Object.fromEntries(around.map(({ key, ada, corridors }, i) => {
    const runs = joinDays(corridors.map((one) => one.runs))
    return [key, { ada, sqMi: tidyNumber(areaSqMi(inside(own[i]!))), alone: null, runs, peakOnly: isPeakOnly(runs, peaks) }]
  }))
  const answer: AdaArea = {
    parts: rounded(total), gaps: rounded(gaps), sqMi: tidyNumber(areaSqMi(total)), gapsSqMi: tidyNumber(areaSqMi(gaps)),
    counts: { residents: nobody(), jobs: nobody() }, groups: GROUPS.map((id) => ({ id, value: 0 })), routes, outside, bare, miles,
  }
  if (!total.length) {
    for (const { key } of required) routes[key]!.alone = { sqMi: 0, residents: 0 }
    return { answer, upto: { parts: [], blocks: new Set() }, boxes }
  }

  const field = await fieldOf(total, census, pause, boxes)
  const within = area ?? undefined
  const blocks = blocksInside(total, field.blocks)
  await pause()
  const shares = field.share(piecesOf(required, all.gaps), blocks, within)
  const residents = field.residents(total, blocks, within, shares)
  answer.counts = { residents, jobs: await field.jobs(blocks) } satisfies Counts
  const groups = await groupsAmong(field, census, shares, residents.value)
  answer.groups = groups.map((value, i) => ({ id: GROUPS[i]!, value }))

  // Asked for each transit route, among all the blocks of a region.
  const blocksOf = byArea(blocks, field.areas)
  /** Who is lost with a transit route: what the census areas that lose land have now, less what they have without it. */
  const lostWith = (i: number, lost: Parts, filled: Parts): number => {
    const some = areasClose(lost, field.areas).filter(({ geoid }) => field.livedIn(geoid) && shares.has(geoid))
    const close = some.flatMap(({ geoid }) => blocksOf.get(geoid) ?? [])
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
  const all = await changedIn([before.upto], [upto], census, area ?? undefined, pause, [...before.boxes, ...boxes], async (field, shares, residents) => ({ groups: residents === 0 ? GROUPS.map(() => 0) : await groupsAmong(field, census, shares, residents) }))
  const ends = before.upto.parts.length ? await tripEnds(before.upto.parts, upto.parts, [...before.boxes, ...boxes], census, pause) : null
  // The first, the middle and the last of the classes. An area has no better or worse.
  const changed = [all[0]!, all[2]!, all[4]!].map((one, i) => ({ ...one, parts: rounded(one.parts), sqMi: tidyNumber(Math.max(0, sizes[i]!)) }))
  const shift = ends && { shift: { homes: ends.homes, jobs: ends.jobs, gained: ends.gained, lostHomes: ends.lostHomes, lostJobs: ends.lostJobs } }
  return { ...answer, parts: [], gaps: [], changed, ...shift, before: { ...before.answer, parts: [], gaps: [] } }
})

// ---- Every time of a day ----

export interface AdaTimesQuestion extends AdaQuestion { day: DayType }
/** What is in service at one time. Residents, jobs and groups are null where nothing is known about them. */
export interface AdaMoment { /** How many transit routes with a requirement, near the study area if there is one. */ routes: number; sqMi: number; residents: number | null; jobs: number | null; /** In the order of an answer's. */ groups: (number | null)[] }
/** A stretch of the day in which the area stays the same. */
export interface AdaStep extends Run {
  now: AdaMoment
  /** Of the existing network, when two are compared. */
  before?: AdaMoment
  /** For the map: the area in service, or what is gained, kept and lost. */
  shapes: Packed[]
  /** Of each of those that are gained, kept and lost. */
  changedSqMi?: number[]
}
export interface AdaTimes { steps: AdaStep[] }

/** Feet that an outline on the map may be off. The figures are of the exact one. */
const DRAWN_FT = 30
const forMap = (parts: Parts): Packed => pack(rounded(thinned(parts, DRAWN_FT)))
/** The share of the work that joining the corridors is. */
const JOINING = 0.7
type Timed = Run & { moment: AdaMoment; parts: Parts; /** The corridors and gaps that it is joined from. */ pieces: Parts[] }
/** What one area has beyond another, for the map and its exact size. Only a piece that the other is not made from can have any, so most of both is left alone. */
function moreIn(one: Timed, other: Timed, area: Parts | null): { parts: Parts; sqMi: number } {
  // A corridor of both networks is the same list, and a gap has the same places.
  const [same, alike] = [new Set(other.pieces), new Set(other.pieces.filter((piece) => piece.length === 1).map((piece) => JSON.stringify(piece)))]
  const own = joinAreas(one.pieces.filter((piece) => !same.has(piece) && !(piece.length === 1 && alike.has(JSON.stringify(piece)))).flat())
  const extra = area ? sharedBy(own, area) : own
  if (!extra.length) return { parts: [], sqMi: 0 }
  const [[west, south], [east, north]] = boundsOf(extra.flatMap(([outer]) => outer!))!
  const near = inBox(other.parts, [[west - BESIDE, south - BESIDE], [east + BESIDE, north + BESIDE]])
  return { parts: beyond(extra, near), sqMi: areaSqMi(without(extra, near)) }
}
/** Degrees. */
const BESIDE = 0.001
async function timedOf(question: AdaTimesQuestion, pause: Tools['pause'], progress: (share: number) => void): Promise<Timed[]> {
  const { day, miles, gapSqMi, area, census } = question
  const required = (await corridorsOf(question, pause)).filter(({ ada }) => ada === 'required')
  const corridors = required.flatMap((one) => one.corridors.filter(({ parts, runs }) => parts.length && (!runs || runs[day].length)))
  const steps = (await stepsOf(corridors, day, pause, (share) => progress(share * JOINING))).map(({ from, to, running, parts }) => {
    const { parts: all, gaps } = fillGaps(parts, gapSqMi)
    return { from, to, running, gaps, parts: area ? sharedBy(all, area) : all }
  })
  const used = new Set(corridors.map(({ route }) => route))
  const boxes = boxesNear(required.filter(({ key }) => used.has(key)).flatMap(({ places }) => places), miles, steps.flatMap(({ gaps }) => gaps), area)
  const pieces = corridors.flatMap(({ parts }) => parts)
  if (!boxes.length) return steps.map(({ from, to, parts }) => ({ from, to, parts, pieces: [], moment: { routes: 0, sqMi: 0, residents: 0, jobs: 0, groups: GROUPS.map(() => 0) } }))
  const field = await fieldOf(pieces, census, pause, boxes)
  await pause()
  const within = area ?? undefined
  const lived = areasClose(pieces, field.areas).filter(({ geoid }) => field.livedIn(geoid) !== 0)
  const surveys = await surveysOf(lived.map(({ geoid }) => geoid), census)
  const about = area ? blocksInside(area, field.blocks) : field.blocks
  const at = new Map(about.map((block, i) => [block, i]))
  // Those that never come near the area add nothing to it.
  const counts = corridors.map(({ parts }) => !area || sharedBy(parts, area).length > 0)
  // Blocks are looked for once in each corridor, and not again at every time.
  const inCorridor: number[][] = []
  for (const { parts } of corridors) {
    await pause()
    inCorridor.push(blocksInside(parts, about).map((block) => at.get(block)!))
  }
  const found: Timed[] = []
  let last: { running: ReadonlySet<number>; gaps: Parts } = { running: new Set(), gaps: [] }
  const shares = new Map<string, number>()
  for (const [done, { from, to, running, gaps, parts }] of steps.entries()) {
    await pause()
    progress(JOINING + (1 - JOINING) * (done / steps.length))
    const isIn = new Uint8Array(about.length)
    for (const i of running) for (const block of inCorridor[i]!) isIn[block] = 1
    for (const block of blocksInside(gaps, about)) isIn[at.get(block)!] = 1
    const inside = about.filter((_, i) => isIn[i])
    // Only the census areas near what has changed since the last stretch can have another share.
    const now = new Set(running)
    const changed = [...corridors.flatMap((one, i) => (now.has(i) === last.running.has(i) ? [] : one.parts)), ...last.gaps, ...gaps]
    const some = areasClose(changed, lived)
    const [blocksOf, wanted] = [byArea(inside, field.areas), new Set(some.map(({ geoid }) => geoid))]
    const others = field.share([...running.flatMap((i) => corridors[i]!.parts), ...gaps], some.flatMap(({ geoid }) => blocksOf.get(geoid) ?? []), within, some)
    for (const geoid of wanted) shares.delete(geoid)
    for (const [geoid, share] of others) shares.set(geoid, share)
    last = { running: now, gaps }
    const residents = parts.length ? field.residents(parts, inside, within, shares).value : 0
    const jobs = inside.length ? (await field.jobs(inside)).value : 0
    found.push({ from, to, parts, pieces: [...running.map((i) => corridors[i]!.parts), ...gaps.map((gap) => [gap])], moment: {
      routes: new Set(running.flatMap((i) => (counts[i] ? [corridors[i]!.route] : []))).size, sqMi: tidyNumber(areaSqMi(parts)),
      residents: residents === null ? null : tidyNumber(residents), jobs: jobs === null ? null : tidyNumber(jobs), groups: parts.length ? groupsIn(field, surveys, shares, residents) : GROUPS.map(() => 0),
    } })
  }
  return found
}
export function adaTimes(question: AdaTimesQuestion | Both<AdaTimesQuestion>, tools: Tools & { progress: (share: number) => void }): Promise<Answer<AdaTimes>> {
  const both = isBoth(question)
  return comparing((one: AdaTimesQuestion, pause) => timedOf(one, pause, (share) => tools.progress(!both ? share : one === question.existing ? share * 0.4 : 0.4 + share * 0.4)), timesOf)(question, tools)
}
async function timesOf(now: Timed[], before: Timed[] | null, { area }: AdaTimesQuestion, pause: Tools['pause']): Promise<AdaTimes> {
  if (!before) return { steps: now.map(({ from, to, moment, parts }) => ({ from, to, now: moment, shapes: [forMap(parts)] })) }
  const steps: AdaStep[] = []
  // Each network has its own stretches.
  for (let [a, b, from] = [0, 0, now[0]!.from]; a < now.length && b < before.length;) {
    await pause()
    const [is, was] = [now[a]!, before[b]!]
    const to = Math.min(is.to, was.to)
    const [gained, lost] = [moreIn(is, was, area), moreIn(was, is, area)]
    steps.push({
      from, to, now: is.moment, before: was.moment, shapes: [gained.parts, gained.parts.length ? beyond(is.parts, gained.parts) : is.parts, lost.parts].map(forMap),
      changedSqMi: [gained.sqMi, is.moment.sqMi - gained.sqMi, lost.sqMi].map((size) => tidyNumber(Math.max(0, size))),
    })
    if (is.to === to) a++
    if (was.to === to) b++
    from = to
  }
  return { steps }
}
