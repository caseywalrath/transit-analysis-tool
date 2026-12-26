// Who lives and works inside an area, from census areas it covers partly and census blocks counted whole.
// Follows js/core/census.js; test/near.test.ts checks it against what the current app recorded.
import { blockWeightedFractions } from './apportion.ts'
import { areaSqMi } from './areas.ts'
import { pointInRing, ringTest } from './boxHits.ts'
import { joinAreas, sharedBy } from './clip.ts'
import { boundsOf, type LngLat } from './paths.ts'

type Parts = LngLat[][][]
/** A block group or tract. `pop` and `homes` are its 2020 residents and housing units. */
export interface CensusArea { geoid: string; pop: number; homes: number; parts: Parts }
/** `at` is a place the Census chose inside the block. */
export interface Block { geoid: string; at: LngLat; pop: number; homes: number }
/** What decides how much of a census area that is partly inside counts. */
export type Partial = 'residents' | 'land' | 'whole'

/**
 * A figure, or why there is none. `failed`: it could not be downloaded. `none`: nobody publishes it for this place.
 * `partial`: it leaves some out. `years`: it adds up different years. `margin` is its margin of error at 90% confidence. `held` is what a forecast takes away beyond
 * what was there.
 */
export type Figure = Counted | { value: null; problem: 'failed' | 'none' }
/** `years` are those it is from, and `areas` how many census areas or blocks it adds up. */
interface Counted { value: number; margin?: number; years: number[]; areas: number; problem?: 'partial' | 'years'; held?: number }
export interface Counts { residents: Figure; jobs: Figure }

type Bounds = [LngLat, LngLat]
const meet = (a: Bounds, b: Bounds) => a[0][0] <= b[1][0] && a[1][0] >= b[0][0] && a[0][1] <= b[1][1] && a[1][1] >= b[0][1]

/** Bounds are asked for again and again of the same census areas and circles. */
const bounds = new WeakMap<Parts, Bounds | null>()
function around(parts: Parts): Bounds | null {
  let known = bounds.get(parts)
  if (known === undefined) bounds.set(parts, (known = boundsOf(parts.flatMap(([outer]) => outer!))))
  return known
}

/** Blocks by squares of this many degrees, so that thousands of small areas look only at what is close. */
const CELL = 0.01
const cellOf = (value: number) => Math.floor(value / CELL)
const cells = new WeakMap<readonly Block[], Map<string, number[]>>()
function cellsOf(blocks: readonly Block[]): Map<string, number[]> {
  let found = cells.get(blocks)
  if (!found) {
    cells.set(blocks, (found = new Map()))
    for (const [i, { at: [lng, lat] }] of blocks.entries()) {
      const key = `${cellOf(lng)} ${cellOf(lat)}`
      const cell = found.get(key)
      if (cell) cell.push(i)
      else found.set(key, [i])
    }
  }
  return found
}
export function blocksInside<One extends Block>(parts: Parts, blocks: readonly One[]): One[] {
  const isInside = new Uint8Array(blocks.length)
  const near = cellsOf(blocks)
  for (const rings of parts) {
    const [[west, south], [east, north]] = boundsOf(rings[0]!)!
    const [isIn, ...inHoles] = rings.map(ringTest)
    const look = (i: number) => {
      const { at } = blocks[i]!
      if (!isInside[i] && at[0] >= west && at[0] <= east && at[1] >= south && at[1] <= north && isIn!(at) && !inHoles.some((test) => test(at))) isInside[i] = 1
    }
    const [columns, rows] = [cellOf(east) - cellOf(west) + 1, cellOf(north) - cellOf(south) + 1]
    if (columns * rows > near.size) for (let i = 0; i < blocks.length; i++) look(i)
    else for (let x = cellOf(west); x <= cellOf(east); x++) for (let y = cellOf(south); y <= cellOf(north); y++) near.get(`${x} ${y}`)?.forEach(look)
  }
  return blocks.filter((_, i) => isInside[i])
}
/** Those of some census areas that any of these pieces could reach. */
export function areasClose(pieces: Parts, areas: readonly CensusArea[]): CensusArea[] {
  const boxes = pieces.map(([outer]) => boundsOf(outer!)!)
  return areas.filter((area) => { const own = around(area.parts); return own && boxes.some((box) => meet(own, box)) })
}

/**
 * The share of each census area that is inside, for those that are at least partly. The parts may overlap. `within` limits them to
 * another area, as `inside` must be already.
 */
export function sharesInside(parts: Parts, areas: readonly CensusArea[], inside: readonly Block[], partial: Partial, within?: Parts): Map<string, number> {
  const pieces = parts.map((rings) => ({ rings, bounds: boundsOf(rings[0]!)! }))
  const near = areas.flatMap((area) => {
    const own = around(area.parts)
    const close = own ? pieces.filter((piece) => meet(own, piece.bounds)).map(({ rings }) => rings) : []
    return close.length ? [{ ...area, close }] : []
  })
  // Working out land takes long, so only where it decides: everywhere, or where nobody lives.
  const land: Record<string, number> = {}
  for (const area of near) if (partial !== 'residents' || !(area.pop || area.homes)) land[area.geoid] = landShare(joinAreas(area.close), area.parts, within)
  if (partial !== 'residents') return new Map(Object.entries(land).filter(([, share]) => share > 0).map(([geoid, share]) => [geoid, partial === 'whole' ? 1 : share]))

  const lengths = new Set(near.map(({ geoid }) => geoid.length))
  const counted = new Map(near.map(({ geoid }) => [geoid, { pop: 0, homes: 0 }]))
  for (const { geoid, pop, homes } of inside) {
    for (const length of lengths) {
      const sums = counted.get(geoid.slice(0, length))
      if (!sums) continue
      sums.pop += pop
      sums.homes += homes
    }
  }
  // Blocks outside do not have to be known one by one: together they are what is left of the census area's own totals.
  const outside = near.map(({ geoid, pop, homes }) => {
    const sums = counted.get(geoid)!
    return { geoid: `${geoid}outside`, pop: pop - sums.pop, hu: homes - sums.homes }
  })
  const { fractions } = blockWeightedFractions([...counted.keys()], [...inside.map(({ geoid, pop, homes }) => ({ geoid, pop, hu: homes })), ...outside], inside.map(({ geoid }) => geoid), land)
  return new Map(Object.entries(fractions).filter(([, share]) => share > 0))
}

/**
 * The same for homes: the share of each census area's 2020 housing units that is inside. Households are not spread as residents
 * are, since dormitories have residents without homes. An area without any keeps its share of residents, from `shares`.
 */
export function homesInside(areas: readonly CensusArea[], inside: readonly Block[], shares: ReadonlyMap<string, number>): Map<string, number> {
  const counted = new Map<string, number>()
  const lengths = new Set(areas.map(({ geoid }) => geoid.length))
  for (const { geoid, homes } of inside) for (const length of lengths) counted.set(geoid.slice(0, length), (counted.get(geoid.slice(0, length)) ?? 0) + homes)
  return new Map(areas.flatMap(({ geoid, homes }): [string, number][] => {
    const share = homes > 0 ? Math.min(1, (counted.get(geoid) ?? 0) / homes) : shares.get(geoid) ?? 0
    return share > 0 ? [[geoid, share]] : []
  }))
}

/** The part of each census area that is inside, for those that are at least partly. The parts may overlap. */
export function cutAreas(parts: Parts, areas: readonly CensusArea[]): { area: CensusArea; parts: Parts }[] {
  const pieces = parts.map((rings) => ({ rings, bounds: boundsOf(rings[0]!)! }))
  return areas.flatMap((area) => {
    const own = around(area.parts)
    const close = own ? pieces.filter((piece) => meet(own, piece.bounds)).map(({ rings }) => rings) : []
    if (!close.length) return []
    const joined = joinAreas(close)
    const cut = isWithin(area.parts, joined) ? area.parts : sharedBy(joined, area.parts)
    return cut.length ? [{ area, parts: cut }] : []
  })
}
const holds = (parts: Parts, at: LngLat) => parts.some(([outer, ...holes]) => pointInRing(at, outer!) && !holes.some((hole) => pointInRing(at, hole)))
/** Whether one area holds all of another: every corner is inside, and none of its own corners reaches in. Cutting is slower. */
function isWithin(inner: Parts, outer: Parts): boolean {
  if (!inner.every((rings) => rings.every((ring) => ring.every((at) => holds(outer, at))))) return false
  const box = around(inner)!
  return !outer.some((rings) => rings.some((ring) => ring.some((at) => meet([at, at], box) && holds(inner, at))))
}

function landShare(parts: Parts, area: Parts, within?: Parts): number {
  const whole = areaSqMi(area)
  return whole > 0 ? Math.min(1, areaSqMi(sharedBy(parts, area, ...(within ? [within] : []))) / whole) : 0
}

/** Adds up a figure over census areas by the share of each that counts. Only for counts: medians and percentages cannot be added. */
export function sumOf(shares: ReadonlyMap<string, number>, figure: (geoid: string) => number | undefined): number {
  let sum = 0
  for (const [geoid, share] of shares) sum += (figure(geoid) ?? 0) * share
  return sum
}

/** A figure of a survey. `margin` is its margin of error at 90% confidence, null when it has none. */
export interface Estimate { value: number; margin: number | null }
/**
 * The margin of error of such a sum, as the Census Bureau works it out: the square root of the squares added up, with only the
 * largest of those around nobody. Null when one is missing.
 */
export function marginOf(shares: ReadonlyMap<string, number>, figure: (geoid: string) => Estimate | undefined): number | null {
  let squares = 0
  let ofNobody = 0
  for (const [geoid, share] of shares) {
    const one = figure(geoid)
    if (!one) continue
    if (one.margin === null) return null
    const square = (one.margin * share) ** 2
    if (one.value) squares += square
    else ofNobody = Math.max(ofNobody, square)
  }
  return Math.sqrt(squares + ofNobody)
}
