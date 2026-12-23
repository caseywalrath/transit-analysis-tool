// What is around some places: the area within a walk, and who lives and works in an area. Runs in the worker.
import { areaSqMi, circle } from '../engines/areas.ts'
import { joinCircles, type Circle } from '../engines/circles.ts'
import { joinAreas } from '../engines/clip.ts'
import { aroundPath, walkArea } from '../engines/near.ts'
import type { LngLat } from '../engines/paths.ts'
import { blocksInside, marginOf, sharesInside, sumOf, type Block, type CensusArea, type Counts, type Estimate, type Figure, type Partial } from '../engines/people.ts'
import { reachBox, squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import { buildStreets, MAX_SNAP_MI, type Streets, type Walked } from '../engines/streets.ts'
import type { Around, Ways } from '../project/around.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Id } from '../project/types.ts'
import { areasNear, blocksNear, residentsOf } from './census.ts'
import { CannotAnswer } from './answering.ts'
import { FetchError } from './fetchJson.ts'
import { grown, growthNear } from './forecast.ts'
import { jobsIn } from './jobs.ts'
import { boxOf, meets } from './squares.ts'
import { waysNear, type StreetSource } from './streetMap.ts'

export interface Tools { pause: () => Promise<void> }

export type AreaInput = Around & Ways
export interface AreaFound {
  /** Everywhere near any of the places, each spot once. */
  parts: LngLat[][][]
  streets: Walked[]
  /** Who published the streets. Null when none were needed. */
  streetsFrom: StreetSource | null
  /** Whether a place has no street close by, so that it was measured in a straight line. */
  isFar: boolean
}
const KM_PER_MI = 1.609344
/** Map squares of 0.05 degrees. The streets of a large city, but not of all its suburbs, fit in a browser. */
const MOST_WALKED = 80
let built: { ways: unknown; key: string; streets: Streets } | null = null

/** What is around a thing: circles, which are quick to join, and anything else. They may overlap. */
export interface Near { circles: Circle[]; parts: LngLat[][][] }
/** Each circle drawn once, though many transit routes share a stop. */
let drawn = new Map<string, LngLat[][]>()
const drawnCircle = ({ at, miles }: Circle): LngLat[][] => {
  const key = `${at.join()} ${miles}`
  let found = drawn.get(key)
  if (!found) drawn.set(key, (found = [circle(at, miles)]))
  return found
}
/** Everything as areas of its own, each once. */
export const piecesOf = (all: readonly Near[]): LngLat[][][] => [...new Set(all.flatMap(({ circles, parts }) => [...circles.map(drawnCircle), ...parts]))]
/** Everything as one area. */
export function joinedOf(all: readonly Near[]): LngLat[][][] {
  const [circles, parts] = [all.flatMap((one) => one.circles), all.flatMap((one) => one.parts)]
  if (!circles.length) return joinAreas(parts)
  return parts.length ? joinAreas([...joinCircles(circles), ...parts]) : joinCircles(circles)
}

export const acresOf = (area: Near): number => areaSqMi(joinedOf([area])) * 640

export interface Measured {
  /** What is around each thing. */
  areas: Near[]
  streets: Walked[]
  streetsFrom: StreetSource | null
  /** Those with no street close by. */
  far: Id[]
}
/** Null when the streets cannot be downloaded. */
export async function areasAround(things: readonly Around[], { closed, links }: Ways, pause: Tools['pause']): Promise<Measured | null> {
  const walked = new Map<number, Walked>()
  const far = new Set<Id>()
  const shut = new Set(closed)
  const boxes = things.flatMap(({ walks }) => walks.flatMap(({ places, miles }) => places.map(({ at: [lng, lat] }) => reachBox(lng, lat, (miles + MAX_SNAP_MI) * KM_PER_MI)!)))
  let streets: Streets | null = null
  let streetsFrom: StreetSource | null = null
  if (boxes.length) {
    if (squaresForBoxes(boxes, 0.05).length > MOST_WALKED) throw new CannotAnswer('tooLarge')
    const found = await waysNear(boxes, pause).catch(nullWhenRefused)
    if (!found) return null
    streetsFrom = found.from
    await pause()
    const near = links.filter(({ path }) => boxes.some((box) => meets(boxOf(path), box)))
    const key = JSON.stringify([closed, near])
    if (built?.ways !== found.ways || built.key !== key) built = { ways: found.ways, key, streets: buildStreets(found.ways, { closed: shut, links: near }) }
    streets = built.streets
  }
  const areas: Near[] = []
  if (drawn.size > 20_000) drawn = new Map()
  for (const { straight, paths, parts, walks } of things) {
    await pause()
    const circles: Circle[] = straight.map(({ at, miles }) => ({ at, miles }))
    const pieces = [...parts, ...paths.flatMap(({ path, miles }) => aroundPath(path, miles))]
    for (const { places, miles, delays } of walks) {
      await pause()
      const area = walkArea(streets!, places.map(({ at }) => at), miles, { delays, closed: shut })
      pieces.push(...area.parts)
      circles.push(...area.missed.map((i) => ({ at: places[i]!.at, miles })))
      for (const i of area.missed) far.add(places[i]!.id)
      for (const street of area.streets) {
        const before = walked.get(street.id)
        walked.set(street.id, before ? { ...before, paths: [...before.paths, ...street.paths] } : street)
      }
    }
    areas.push({ circles, parts: pieces })
  }
  return { areas, streets: [...walked.values()], streetsFrom, far: [...far] }
}

/** Null when the streets cannot be downloaded. */
export async function findArea({ closed, links, ...around }: AreaInput, { pause }: Tools): Promise<AreaFound | 'tooLarge' | null> {
  const found = await areasAround([around], { closed, links }, pause).catch((error: unknown) => {
    if (error instanceof CannotAnswer && error.problem === 'tooLarge') return 'tooLarge' as const
    throw error
  })
  if (found === 'tooLarge') return found
  if (!found) return null
  await pause()
  return { parts: joinedOf(found.areas), streets: found.streets, streetsFrom: found.streetsFrom, isFar: found.far.length > 0 }
}

export const FAILED: Figure = { value: null, problem: 'failed' }
const NONE: Figure = { value: null, problem: 'none' }
const ZERO: Figure = { value: 0, years: [], areas: 0 }

/** Residents of the census areas that are partly inside, by the share of each. */
export function residentsIn(shares: ReadonlyMap<string, number>, areas: readonly CensusArea[], survey: ReadonlyMap<string, Estimate>, year: number): Figure {
  if (!shares.size) return NONE
  const lived = areas.filter(({ geoid, pop }) => pop > 0 && shares.has(geoid))
  const isPartial = lived.some(({ geoid }) => !survey.has(geoid))
  // Nothing to add up is not the same as nobody.
  if (isPartial && !lived.some(({ geoid }) => survey.has(geoid))) return NONE
  const margin = marginOf(shares, (geoid) => survey.get(geoid))
  return { value: sumOf(shares, (geoid) => survey.get(geoid)?.value), ...(margin !== null && { margin }), years: [year], areas: shares.size, ...(isPartial && { problem: 'partial' }) }
}
/** Jobs in the blocks inside. `known` says whether any block was found, inside or not. */
export async function jobsInside(inside: readonly Block[], known: boolean): Promise<Figure> {
  // Too small an area to hold a block, or outside the country.
  if (!inside.length) return known ? ZERO : NONE
  const found = await jobsIn(inside.map(({ geoid }) => geoid))
  if (!found) return NONE
  const years = [...new Set(found.years)].sort()
  return { value: found.jobs, years, areas: inside.length, ...(found.isPartial ? { problem: 'partial' } : years.length > 1 && { problem: 'years' }) }
}

export async function countIn({ parts, census }: { parts: LngLat[][][]; census: CensusAsked }, { pause }: Tools): Promise<Counts> {
  const { level, year, partial } = census
  if (!parts.length) return { residents: ZERO, jobs: ZERO }
  const boxes = parts.map(([outer]) => boxOf(outer!))
  const [areas, blocks] = await Promise.all([areasNear[level](boxes, pause).catch(nullWhenRefused), blocksNear(boxes, pause).catch(nullWhenRefused)])
  if (!blocks) return { residents: FAILED, jobs: FAILED }
  await pause()
  const inside = blocksInside(parts, blocks)
  const residents = async (): Promise<Figure> => {
    if (!areas) return FAILED
    const shares = sharesInside(parts, areas, inside, partial satisfies Partial)
    return residentsIn(shares, areas, await residentsOf([...shares.keys()], level, year), year)
  }
  const orFailed = (error: unknown) => { nullWhenRefused(error); return FAILED }
  const [counted, worked, growth] = await Promise.all([residents().catch(orFailed), jobsInside(inside, blocks.length > 0).catch(orFailed), growthNear(boxes, census, pause).catch((error: unknown) => { if (!(error instanceof CannotAnswer)) nullWhenRefused(error); return 'failed' as const })])
  if (growth === 'failed') return { residents: FAILED, jobs: FAILED }
  return { residents: grown(counted, 'residents', inside, growth), jobs: grown(worked, 'jobs', inside, growth) }
}

/** Anything but a failed download is a mistake of ours and should show as one. */
export function nullWhenRefused(error: unknown): null {
  if (error instanceof FetchError) return null
  throw error
}
