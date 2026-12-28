// Where the residents of an area work, and where those who work there live. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { edgeOfParts, edgeOfSpots } from '../engines/arrows.ts'
import { FEWEST, placeNames, sharesOf, type JobCount, type UnitBlock } from '../engines/flows.ts'
import { distMi } from '../engines/paths.ts'
import { blocksInside, marginOf, type Block, type Figure } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { simplerTogether } from '../engines/sharedBorders.ts'
import type { CommuteFlows, CommuteSide, LngLat, Parts } from '../project/types.ts'
import { CannotAnswer } from './answering.ts'
import { outlinesOf } from './boundaries.ts'
import { areasNear, blocksNear, surveyOf } from './census.ts'
import { boxesAround, grownBox } from './demand.ts'
import { stateFlows, type StateFlows } from './flows.ts'
import { jobsByBlock } from './jobs.ts'
import { MOST_SQUARES } from './living.ts'
import { nullWhenRefused, type Tools } from './near.ts'
import { boxOf } from './squares.ts'

export interface FlowsQuestion {
  area: Parts
  /** Of the survey that says who works from home. */
  year: number
}
/** How far the map reaches around the area, in miles, as long as that is not too much of it. */
export const AROUND = [30, 25, 20, 15, 10, 5, 0]
/** Workers, those of them who work from home, those who live in a city, and those of them who work in it. */
const SURVEYED = ['B08301_001', 'B08301_021', 'B08008_002', 'B08008_003']
/** Places with an outline, which is more than the map has arrows. */
const MOST_OUTLINES = 60
/** The map shows a whole region, and its shapes are saved with the project. */
const DETAIL_FT = 100

const none = (): JobCount => ({ all: 0, low: 0 })
const tidy = ({ all, low }: JobCount): JobCount => ({ all: Number(all.toFixed(1)), low: Number(low.toFixed(1)) })
/** `byPart` is of each part of a place, by both, and leaves out what is inside the area. */
interface Sum { byPlace: Map<string, JobCount>; byTract: Map<string, JobCount>; byPart: Map<string, JobCount>; total: JobCount }
const newSum = (): Sum => ({ byPlace: new Map(), byTract: new Map(), byPart: new Map(), total: none() })
function add(to: Map<string, JobCount>, key: string, all: number, low: number): void {
  const sum = to.get(key)
  if (sum) { sum.all += all; sum.low += low } else to.set(key, { all, low })
}
/** Boxes that hold no more than a calculation may look at. */
const fits = (boxes: readonly Box[], most = MOST_SQUARES) => squaresForBoxes([...boxes], 0.05).length <= most

/** The blocks of every tract that an area touches, which of them are inside, and the commutes of their states. `most` is of map squares.
    `region` adds the tracts that lie whole in these boxes, since those that reach out of them can be as large as a county. */
export async function commutersIn(area: Parts, pause: Tools['pause'], most?: number, region: readonly Box[] = []) {
  const near = boxesAround(area)
  const asked = [...near, ...region]
  if (!fits(asked, most)) throw new CannotAnswer('tooLarge')
  const [close, first] = await Promise.all([areasNear.tract(asked, pause), blocksNear(near, pause)])
  await pause()
  // All blocks of every tract that is partly inside, because the boundary shares out what the whole tract has.
  const touched = new Set(blocksInside(area, first).map(({ geoid }) => geoid.slice(0, 11)))
  const boxOfTract = ({ parts }: { parts: Parts }) => boxOf(parts.flatMap(([outer]) => outer!))
  const whole = [...asked, ...close.filter(({ geoid }) => touched.has(geoid)).map(boxOfTract)]
  const isWithin = ([west, south, east, north]: Box) => region.some((box) => west >= box[0] && south >= box[1] && east <= box[2] && north <= box[3])
  const around = new Set(region.length ? close.filter((tract) => !touched.has(tract.geoid) && isWithin(boxOfTract(tract))).map(({ geoid }) => geoid) : [])
  if (!fits(whole, most)) throw new CannotAnswer('tooLarge')
  const blocks = (await blocksNear(whole, pause)).filter(({ geoid }) => { const tract = geoid.slice(0, 11); return touched.has(tract) || around.has(tract) })
  const states = [...new Set(blocks.map(({ geoid }) => geoid.slice(0, 2)))].sort()
  const files = new Map<string, StateFlows>()
  for (const state of states) { const found = await stateFlows(state); if (found) files.set(state, found) }
  await pause()
  const worked = await jobsByBlock(blocks.map(({ geoid }) => geoid))
  return { near, blocks, isInside: new Set(blocksInside(area, blocks)), states, files, jobsAt: (geoid: string) => worked?.get(geoid) ?? 0 }
}
/** The same in the files of two states. */
export const unitName = ({ tracts, tractOf, places, placeOf }: StateFlows, unit: number) => `${tracts[tractOf[unit]!]} ${places[placeOf[unit]!]![0]}`
/** One for each state of the area, and whether another has none. */
export const yearsOf = (files: ReadonlyMap<string, StateFlows>, states: readonly string[]): Pick<CommuteFlows, 'years' | 'isPartial'> =>
  ({ years: [...new Set([...files.values()].map((file) => file.year))].sort(), ...(files.size < states.length && { isPartial: true as const }) })
/** How the area's own state is written after the name of a place, which then goes without it. */
export const statesIn = (places: readonly (readonly [id: string, name: string])[], states: readonly string[]): Set<string> =>
  new Set(places.flatMap(([id, name]) => (states.includes(id.slice(0, 2)) ? [/([A-Z]{2})\)?$/.exec(name)?.[1] ?? ''] : [])))

export const commuteFlows = async ({ area, year }: FlowsQuestion, pause: Tools['pause']): Promise<CommuteFlows> => {
  const { near, blocks, isInside, states, files, jobsAt } = await commutersIn(area, pause)
  const shares = sharesOf(blocks.flatMap((block): UnitBlock[] => {
    const file = files.get(block.geoid.slice(0, 2))
    const unit = file?.unitOf(block.geoid) ?? null
    return unit === null ? [] : [{ unit: unitName(file!, unit), residents: block.pop, jobs: jobsAt(block.geoid), isInside: isInside.has(block) }]
  }))

  const [work, home, inside] = [newSum(), newSum(), none()]
  const names = new Map<string, string>()
  const living = new Map<string, JobCount>()
  for (const [state, file] of files) {
    await pause()
    const { tracts, tractOf, placeOf, places } = file
    for (const [id, name] of places) names.set(id, name)
    const shareOf = Array.from(placeOf, (_, unit) => shares.get(unitName(file, unit)))
    // A commute between two states is in the files of both, and each end counts from that of its own.
    const isOwn = Uint8Array.from(tractOf, (tract) => Number(tracts[tract]!.startsWith(state)))
    for (let i = 0; i < file.work.length; i++) {
      const [from, to] = [file.home[i]!, file.work[i]!]
      if (isOwn[from]) add(living, places[placeOf[from]!]![0], file.all[i]!, file.low[i]!)
      const [held, located] = [isOwn[from] ? shareOf[from]?.residents : 0, isOwn[to] ? shareOf[to]?.jobs : 0]
      if (!held && !located) continue
      const [all, low] = [file.all[i]!, file.low[i]!]
      for (const [sum, share, other, own] of [[work, held, to, shareOf[to]?.jobs], [home, located, from, shareOf[from]?.residents]] as const) {
        if (!share) continue
        add(sum.byPlace, places[placeOf[other]!]![0], share * all, share * low)
        add(sum.byTract, tracts[tractOf[other]!]!, share * all, share * low)
        const out = share * (1 - (own ?? 0))
        if (out > 0) add(sum.byPart, unitName(file, other), out * all, out * low)
        sum.total.all += share * all
        sum.total.low += share * low
      }
      const there = held && shareOf[to]?.jobs
      if (there) { inside.all += held * there * all; inside.low += held * there * low }
    }
  }

  const reach = AROUND.map((miles) => near.map((box) => grownBox(box, miles))).find((boxes) => fits(boxes)) ?? near
  const [tracts, surveyed] = await Promise.all([areasNear.tract(reach, pause), surveyedWorkers(blocks, isInside, year)])
  await pause()
  const mapped = tracts.filter(({ geoid }) => work.byTract.has(geoid) || home.byTract.has(geoid))
  const shapes = simplerTogether(mapped.map(({ parts }) => parts), DETAIL_FT)
  const areas = mapped.map(({ geoid, parts }, i) => ({
    geoid, sqMi: Number(areaSqMi(parts).toPrecision(4)), parts: shapes[i]!, work: tidy(work.byTract.get(geoid) ?? none()), home: tidy(home.byTract.get(geoid) ?? none()),
  }))
  const stateNames = statesIn([...work.byPlace.keys(), ...home.byPlace.keys()].map((id) => [id, names.get(id)!]), states)
  const centers = new Map(mapped.map(({ geoid, parts }) => [geoid, centerOf(parts)]))
  const middles = { work: middlesOf(work.byPart, centers), home: middlesOf(home.byPart, centers) }
  const outlines = await outlinesOf([...new Set(Object.values(middles).flatMap((of) => [...of].sort(([, a], [, b]) => b.out.all - a.out.all).slice(0, MOST_OUTLINES).map(([id]) => id)))])
  await pause()
  const sideOf = ({ total, byPlace }: Sum, side: 'work' | 'home'): CommuteSide => {
    const placed = [...byPlace].sort(([, a], [, b]) => b.all - a.all)
    const called = placeNames(placed.map(([id]) => names.get(id)!), stateNames)
    const shown = areas.reduce((sum, one) => ({ all: sum.all + one[side].all, low: sum.low + one[side].low }), none())
    return {
      ...tidy(total), places: placed.map(([id, sum], i) => { const [line, all, outline] = [middles[side].get(id), living.get(id), outlines.get(id)]
        return {
          id, name: called[i]!, ...tidy(sum), ...(side === 'home' && all && { workers: tidy(all) }),
          ...(line && line.out.all >= FEWEST && { line: { at: line.at, edge: outline ? edgeOfParts(line.at, outline) : edgeOfSpots(line.at, line.spots), out: line.out } }),
        }
      }),
      beyond: tidy({ all: Math.max(0, total.all - shown.all), low: Math.max(0, total.low - shown.low) }),
    }
  }
  const at = middleIn(blocks.filter((block) => isInside.has(block)), jobsAt)
  return {
    work: sideOf(work, 'work'), home: sideOf(home, 'home'), inside: tidy(inside), areas, ...surveyed,
    ...yearsOf(files, states), at, edge: edgeOfParts(at, area),
  }
}
const toFive = (value: number) => Number(value.toFixed(5))
/** The middle of its box is close enough for the end of a line. */
const centerOf = (parts: Parts): LngLat => { const [west, south, east, north] = boxOf(parts.flatMap(([outer]) => outer!)); return [(west + east) / 2, (south + north) / 2] }
/** The commutes that leave the area or come into it by place, and where those are, by its tracts. */
function middlesOf(byPart: ReadonlyMap<string, JobCount>, centers: ReadonlyMap<string, LngLat>): Map<string, { at: LngLat; out: JobCount; spots: LngLat[] }> {
  const sums = new Map<string, { lng: number; lat: number; near: number; out: JobCount; spots: LngLat[] }>()
  for (const [part, { all, low }] of byPart) {
    const [tract, place] = part.split(' ') as [string, string]
    const sum = sums.get(place) ?? { lng: 0, lat: 0, near: 0, out: none(), spots: [] }
    sums.set(place, sum)
    sum.out.all += all
    sum.out.low += low
    const at = centers.get(tract)
    if (at) { sum.spots.push(at); sum.near += all; sum.lng += all * at[0]; sum.lat += all * at[1] }
  }
  return new Map([...sums].flatMap(([place, { lng, lat, near, out, spots }]) => (near > 0 ? [[place, { at: [toFive(lng / near), toFive(lat / near)] as LngLat, out: tidy(out), spots }] as const] : [])))
}
/** Of the residents and jobs of some blocks, at the block closest to it, so that it is inside. */
export function middleIn(blocks: readonly Block[], jobsAt: (geoid: string) => number): LngLat {
  let [lng, lat, all] = [0, 0, 0]
  for (const { at, pop, geoid } of blocks) { const each = pop + jobsAt(geoid); lng += each * at[0]; lat += each * at[1]; all += each }
  const middle: LngLat = all > 0 ? [lng / all, lat / all] : blocks[0]?.at ?? [0, 0]
  let [best, least] = [middle, Infinity]
  for (const { at } of blocks) { const miles = distMi(at, middle); if (miles < least) [best, least] = [at, miles] }
  return [toFive(best[0]), toFive(best[1])]
}

/** Of the workers who live inside, in percent: those that usually work from home, and those of a city that work in it. A figure is null when the survey does not say. */
async function surveyedWorkers(blocks: Awaited<ReturnType<typeof blocksNear>>, isInside: ReadonlySet<object>, year: number): Promise<Pick<CommuteFlows, 'fromHome' | 'ownCity'>> {
  const shares = new Map([...sharesOf(blocks.map((block) => ({ unit: block.geoid.slice(0, 11), residents: block.pop, jobs: 0, isInside: isInside.has(block) })))].flatMap(([tract, { residents }]) => (residents > 0 ? [[tract, residents] as const] : [])))
  const survey = await surveyOf([...shares.keys()], 'tract', year, SURVEYED).catch(nullWhenRefused)
  if (!survey) return { fromHome: { value: null, problem: 'failed' }, ownCity: { value: null, problem: 'failed' } }
  const sum = (cell: number) => [...shares].reduce((all, [tract, share]) => all + share * (survey.rows.get(tract)?.[2 * cell] ?? 0), 0)
  const margin = (cell: number) => marginOf(shares, (tract) => { const row = survey.rows.get(tract); return row && { value: row[2 * cell] ?? 0, margin: row[2 * cell + 1] ?? null } })
  const partOf = (some: number, all: number): Figure => {
    const [part, whole, ofPart, ofWhole] = [sum(some), sum(all), margin(some), margin(all)]
    if (!(whole > 0)) return { value: null, problem: 'none' }
    // As the Census Bureau works it out for a part of a whole. Where that is less than nothing, it takes the sum.
    const square = ofPart === null || ofWhole === null ? null : ofPart ** 2 - (part / whole) ** 2 * ofWhole ** 2
    const spread = square === null ? null : Math.sqrt(square < 0 ? ofPart! ** 2 + (part / whole) ** 2 * ofWhole! ** 2 : square) / whole
    return { value: tenth((100 * part) / whole), ...(spread !== null && { margin: tenth(100 * spread) }), years: [year], areas: shares.size }
  }
  return { fromHome: partOf(1, 0), ownCity: partOf(3, 2) }
}
const tenth = (value: number) => Number(value.toFixed(1))
