// What each stretch of a transit route or line supports, runs and takes. Runs in the worker.
import { ringTest } from '../engines/boxHits.ts'
import type { Support } from '../engines/demand.ts'
import type { Hours } from '../engines/frequency.ts'
import type { Way } from '../engines/gtfs/copy.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import type { Feed } from '../engines/gtfs/feed.ts'
import { stopLabels } from '../engines/gtfs/names.ts'
import { riderRows, timesFor } from '../engines/gtfs/trips.ts'
import { boundsOf, FT_PER_MI, lengthMi, simplify } from '../engines/paths.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import { densityOn, everyOn, nearestOn, ON_FT, partsOf, placesOn, stretchesOf, timeOn, type Piece, type RunOn } from '../engines/segments.ts'
import { stretch } from '../engines/stopPlacing.ts'
import type { Around } from '../project/around.ts'
import { stopKey } from '../project/routes.ts'
import type { Id, LngLat, RouteSegments, StopKey } from '../project/types.ts'
import type { LivingBlock } from './living.ts'

/** The path of most trips one way, with its stops, and every pattern along it. */
export interface Along { path: LngLat[]; stops: { name: string; feet: number }[]; runs: RunOn[]; /** Every stop of any of its trips that is on the path. */ served: { key: StopKey; feet: number }[] }

const DETAIL_FT = 15
const placeOf = (feed: Feed, id: string): LngLat => { const stop = feed.stops.get(id); return [stop?.lon ?? 0, stop?.lat ?? 0] }
export function alongFeed(feed: Feed, layerId: Id, week: readonly (readonly Way[])[], day: DayType, dayCounts: Record<DayType, number>): Along {
  const [main, names] = [week[0]![0]!, stopLabels(feed)]
  const path = simplify(wayPath(feed, main), DETAIL_FT)
  const placed = placesOn(path, main.stopIds.map((id) => placeOf(feed, id)))
  const served = new Map<string, number>()
  const runs = week.flatMap((way, i) => way.map((one): RunOn => {
    const times = timesFor(feed, one.ti, true)
    const places = one === main ? placed : placesOn(path, one.stopIds.map((id) => placeOf(feed, id)))
    places.forEach((feet, at) => { const id = one.stopIds[at]!; if (feet !== null && !served.has(id)) served.set(id, feet) })
    return {
      way: String(i), starts: one.days[day].map(({ start }) => start / 60), trips: DAY_TYPES.reduce((sum, on) => sum + one.days[on].length * dayCounts[on], 0), places,
      after: riderRows(feed, one.ti).map((row) => Math.max(0, times.arr[row - times.a]! - times.dep[0]!) / 60),
    }
  }))
  return {
    path, runs, served: [...served].map(([id, feet]) => ({ key: stopKey(layerId, id), feet })), stops: main.stopIds.flatMap((id, i) => (placed[i] === null ? [] : [{ name: names.get(id)?.name ?? '', feet: placed[i]! }])),
  }
}

/** About this many places share out the acres of a route. */
const SPOTS = 4000
const SPOT_FT = 200
const FT_PER_DEGREE = 364_000
/** Evenly spread places inside an area, each once. */
function spotsIn(parts: readonly LngLat[][][], acres: number): LngLat[] {
  const step = Math.max(SPOT_FT, Math.sqrt(acres * 43_560 / SPOTS)) / FT_PER_DEGREE
  const lat = parts[0]?.[0]?.[0]?.[1] ?? 0
  const across = step / Math.max(0.1, Math.cos(lat * Math.PI / 180))
  const found = new Map<string, LngLat>()
  for (const [outer, ...holes] of parts) {
    const bounds = boundsOf(outer!)
    if (!bounds) continue
    const [[west, south], [east, north]] = bounds
    const [isIn, inHoles] = [ringTest(outer!), holes.map(ringTest)]
    for (let x = Math.ceil(west / across); x * across <= east; x++) for (let y = Math.ceil(south / step); y * step <= north; y++) {
      const [key, at] = [`${x} ${y}`, [x * across, y * step] as LngLat]
      if (!found.has(key) && isIn(at) && !inHoles.some((test) => test(at))) found.set(key, at)
    }
  }
  return [...found.values()]
}

/** How far a place along a path is from a piece of it. */
const offOf = ({ from, to }: Piece, along: number) => Math.max(from - along, along - to, 0)
/** `hours` are those of the whole route in a year. */
export function segmentsOf({ path, stops, runs, served }: Along, around: Around, area: readonly LngLat[][][], blocks: readonly LivingBlock[], acres: number, { hours, limits, leastMi, when }: { hours: number | null; limits: readonly Support[]; leastMi: number; when: { parts: readonly number[]; hours: Hours | null } }): RouteSegments {
  const length = lengthMi(path) * FT_PER_MI
  if (path.length < 2 || !(length > 0)) return { all: [] }
  const near = [...around.straight, ...around.walks, ...around.paths].reduce((most, { miles }) => Math.max(most, miles), 0) * FT_PER_MI
  // Without stops, each piece ends where one could be.
  const pieces = Math.max(1, Math.floor(length / (FT_PER_MI / 2)))
  const all = partsOf(stops.length > 1 ? stops.map(({ feet }) => feet) : Array.from({ length: pieces - 1 }, (_, i) => ((i + 1) / pieces) * length), length, near).map((part): Piece => ({ ...part, residents: 0, jobs: 0, acres: 0 }))
  const open = all.filter(({ isGap }) => !isGap)
  const on = nearestOn(path)
  const pieceAt = (at: LngLat) => {
    const { along, away } = on(at)
    // What is near a branch belongs to none of them.
    if (away > near + ON_FT) return null
    return open.reduce((best, one) => (offOf(one, along) < offOf(best, along) ? one : best))
  }
  const off = { residents: 0, jobs: 0 }
  for (const { at, residents, jobs } of blocks) {
    const piece = pieceAt(at)
    if (piece) { piece.residents += residents; piece.jobs += jobs } else { off.residents += residents; off.jobs += jobs }
  }
  const spots = spotsIn(area, acres)
  for (const at of spots) { const piece = pieceAt(at); if (piece) piece.acres += acres / spots.length }
  const found = stretchesOf(all, limits, leastMi * FT_PER_MI)
  const shares = timeOn(runs, found)
  const nameAt = (feet: number) => stops.reduce<Along['stops'][number] | null>((best, stop) => (best && Math.abs(best.feet - feet) <= Math.abs(stop.feet - feet) ? best : stop), null)?.name ?? ''
  const mi = (feet: number) => Number((feet / FT_PER_MI).toFixed(2))
  return {
    all: found.map(({ from, to, residents, jobs, acres: land, supports }, i) => ({
      start: nameAt(from), end: nameAt(to), from: mi(from), to: mi(to), residents: Math.round(residents), jobs: Math.round(jobs), supports,
      density: supports === null ? null : Number(densityOn({ residents, jobs, acres: land }).toFixed(1)), acres: Number(land.toFixed(1)),
      // Each stop is on one of them only, the last one also at the end of the path.
      stops: served.flatMap(({ key, feet }) => (feet >= from && (feet < to || i === found.length - 1) ? [key] : [])),
      every: everyOn(runs, { from, to }, when), hours: hours === null ? null : Math.round(hours * shares[i]!),
      path: stretch(path, from, to).map(([lng, lat]) => [Number(lng.toFixed(5)), Number(lat.toFixed(5))]),
    })),
    ...((off.residents >= 1 || off.jobs >= 1) && { off: { residents: Math.round(off.residents), jobs: Math.round(off.jobs) } }),
  }
}
