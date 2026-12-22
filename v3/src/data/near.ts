// What is around some places: the area within a walk, and who lives and works in an area. Runs in the worker.
import { circle, joinAreas } from '../engines/areas.ts'
import { walkArea } from '../engines/near.ts'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { blocksInside, marginOf, sharesInside, sumOf, type Partial } from '../engines/people.ts'
import { reachBox, type Box } from '../engines/prefetchGrid.ts'
import { buildStreets, MAX_SNAP_MI, type Delays, type Streets, type Walked, type WalkLink } from '../engines/streets.ts'
import type { Study } from '../project/types.ts'
import { areasNear, blocksNear, residentsOf } from './census.ts'
import { FetchError } from './fetchJson.ts'
import { jobsIn } from './jobs.ts'
import { meets } from './squares.ts'
import { waysNear, type StreetSource } from './streetMap.ts'

interface Tools { pause: () => Promise<void> }

export interface AreaInput {
  /** Places measured in a straight line. */
  straight: { at: LngLat; miles: number }[]
  /** Places measured along streets, those with the same distance together. */
  walks: { places: LngLat[]; miles: number; delays: Delays }[]
  closed: number[]
  links: WalkLink[]
}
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
let built: { ways: unknown; key: string; streets: Streets } | null = null

/** Null when the streets cannot be downloaded. */
export async function findArea({ straight, walks, closed, links }: AreaInput, { pause }: Tools): Promise<AreaFound | null> {
  const parts = straight.map(({ at, miles }) => [circle(at, miles)])
  const walked = new Map<number, Walked>()
  let isFar = false
  let streetsFrom: StreetSource | null = null
  if (walks.length) {
    const boxes = walks.flatMap(({ places, miles }) => places.map(([lng, lat]) => reachBox(lng, lat, (miles + MAX_SNAP_MI) * KM_PER_MI)!))
    const found = await waysNear(boxes, pause).catch(nullWhenRefused)
    if (!found) return null
    const { ways } = found
    streetsFrom = found.from
    await pause()
    const near = links.filter(({ path }) => boxes.some((box) => meets(boxOf(path), box)))
    const [shut, key] = [new Set(closed), JSON.stringify([closed, near])]
    if (built?.ways !== ways || built.key !== key) built = { ways, key, streets: buildStreets(ways, { closed: shut, links: near }) }
    for (const { places, miles, delays } of walks) {
      await pause()
      const { missed, ...area } = walkArea(built.streets, places, miles, { delays, closed: shut })
      parts.push(...area.parts, ...missed.map((i) => [circle(places[i]!, miles)]))
      isFar ||= missed.length > 0
      for (const street of area.streets) {
        const before = walked.get(street.id)
        walked.set(street.id, before ? { ...before, paths: [...before.paths, ...street.paths] } : street)
      }
    }
  }
  await pause()
  return { parts: joinAreas(parts), streets: [...walked.values()], streetsFrom, isFar }
}
const boxOf = (path: readonly LngLat[]) => boundsOf(path)!.flat() as unknown as Box

/**
 * A figure, or why there is none. `failed`: it could not be downloaded. `none`: nobody publishes it for this place.
 * `partial`: it leaves some out. `years`: it adds up different years. `margin` is its margin of error at 90% confidence.
 */
export type Figure = Counted | { value: null; problem: 'failed' | 'none' }
/** `years` are those it is from, and `areas` how many census areas or blocks it adds up. */
interface Counted { value: number; margin?: number; years: number[]; areas: number; problem?: 'partial' | 'years' }
export interface Counts { residents: Figure; jobs: Figure }
const FAILED: Figure = { value: null, problem: 'failed' }
const NONE: Figure = { value: null, problem: 'none' }
const ZERO: Figure = { value: 0, years: [], areas: 0 }

export async function countIn({ parts, census: { level, year, partial } }: { parts: LngLat[][][]; census: Study['census'] }, { pause }: Tools): Promise<Counts> {
  if (!parts.length) return { residents: ZERO, jobs: ZERO }
  const boxes = parts.map(([outer]) => boxOf(outer!))
  const [areas, blocks] = await Promise.all([areasNear[level](boxes, pause).catch(nullWhenRefused), blocksNear(boxes, pause).catch(nullWhenRefused)])
  if (!blocks) return { residents: FAILED, jobs: FAILED }
  await pause()
  const inside = blocksInside(parts, blocks)

  const residents = async (): Promise<Figure> => {
    if (!areas) return FAILED
    const shares = sharesInside(parts, areas, inside, partial satisfies Partial)
    if (!shares.size) return NONE
    const survey = await residentsOf([...shares.keys()], level, year)
    const lived = areas.filter(({ geoid, pop }) => pop > 0 && shares.has(geoid))
    const isPartial = lived.some(({ geoid }) => !survey.has(geoid))
    // Nothing to add up is not the same as nobody.
    if (isPartial && !lived.some(({ geoid }) => survey.has(geoid))) return NONE
    const margin = marginOf(shares, (geoid) => survey.get(geoid))
    return { value: sumOf(shares, (geoid) => survey.get(geoid)?.value), ...(margin !== null && { margin }), years: [year], areas: shares.size, ...(isPartial && { problem: 'partial' }) }
  }
  const jobs = async (): Promise<Figure> => {
    // Too small an area to hold a block, or outside the country.
    if (!inside.length) return blocks.length ? ZERO : NONE
    const found = await jobsIn(inside.map(({ geoid }) => geoid))
    if (!found) return NONE
    const years = [...new Set(found.years)].sort()
    return { value: found.jobs, years, areas: inside.length, ...(found.isPartial ? { problem: 'partial' } : years.length > 1 && { problem: 'years' }) }
  }
  const orFailed = (error: unknown) => { nullWhenRefused(error); return FAILED }
  const [counted, worked] = await Promise.all([residents().catch(orFailed), jobs().catch(orFailed)])
  return { residents: counted, jobs: worked }
}

/** Anything but a failed download is a mistake of ours and should show as one. */
function nullWhenRefused(error: unknown): null {
  if (error instanceof FetchError) return null
  throw error
}
