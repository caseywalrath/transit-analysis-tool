// What is around some places: the area within a walk, and who lives and works in an area. Runs in the worker.
import { walkArea, type WalkedArea } from '../engines/near.ts'
import { boundsOf, type LngLat } from '../engines/paths.ts'
import { blocksInside, sharesInside, sumOf, type Partial } from '../engines/people.ts'
import { reachBox, type Box } from '../engines/prefetchGrid.ts'
import { buildStreets, MAX_SNAP_MI, type Delays, type Streets, type WalkLink } from '../engines/streets.ts'
import type { Study } from '../project/types.ts'
import { areasNear, blocksNear, residentsOf } from './census.ts'
import { FetchError } from './fetchJson.ts'
import { jobsIn } from './jobs.ts'
import { meets } from './squares.ts'
import { waysNear } from './streetMap.ts'

interface Tools { pause: () => Promise<void> }

export interface WalkInput { places: LngLat[]; miles: number; delays: Delays; closed: number[]; links: WalkLink[] }
const KM_PER_MI = 1.609344
let built: { ways: unknown; key: string; streets: Streets } | null = null

/** Null when the streets cannot be downloaded. */
export async function findWalkArea({ places, miles, delays, closed, links }: WalkInput, { pause }: Tools): Promise<WalkedArea | null> {
  const boxes = places.map(([lng, lat]) => reachBox(lng, lat, (miles + MAX_SNAP_MI) * KM_PER_MI)!)
  const ways = await waysNear(boxes, pause).catch(nullWhenRefused)
  if (!ways) return null
  await pause()
  const near = links.filter(({ path }) => boxes.some((box) => meets(boundsOf(path)!.flat() as unknown as Box, box)))
  const [shut, key] = [new Set(closed), JSON.stringify([closed, near])]
  if (built?.ways !== ways || built.key !== key) built = { ways, key, streets: buildStreets(ways, { closed: shut, links: near }) }
  await pause()
  return walkArea(built.streets, places, miles, { delays, closed: shut })
}

/**
 * A figure, or why there is none. `failed`: it could not be downloaded. `none`: nobody publishes it for this place.
 * `partial`: it leaves some out. `years`: it adds up different years.
 */
export type Figure = { value: number; problem?: 'partial' | 'years'; years?: number[] } | { value: null; problem: 'failed' | 'none' }
export interface Counts { residents: Figure; jobs: Figure }
const FAILED: Figure = { value: null, problem: 'failed' }
const NONE: Figure = { value: null, problem: 'none' }

export async function countIn({ parts, census: { level, year, partial } }: { parts: LngLat[][][]; census: Study['census'] }, { pause }: Tools): Promise<Counts> {
  const bounds = boundsOf(parts.flatMap(([outer]) => outer!))
  if (!bounds) return { residents: { value: 0 }, jobs: { value: 0 } }
  const boxes = [bounds.flat() as unknown as Box]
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
    return { value: sumOf(shares, (geoid) => survey.get(geoid)), ...(isPartial && { problem: 'partial' }) }
  }
  const jobs = async (): Promise<Figure> => {
    // Too small an area to hold a block, or outside the country.
    if (!inside.length) return blocks.length ? { value: 0 } : NONE
    const found = await jobsIn(inside.map(({ geoid }) => geoid))
    if (!found) return NONE
    const years = [...new Set(found.years)].sort()
    return { value: found.jobs, ...(found.isPartial ? { problem: 'partial' } : years.length > 1 && { problem: 'years', years }) }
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
