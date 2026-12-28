// Build reporting polygons before filtering by service so that both networks have exactly the same boundaries.
import { areaSqMi, placesAlong } from '../engines/areas.ts'
import { joinAreas, rounded, sharedBy, without } from '../engines/clip.ts'
import { hexagonAt, ringOf } from '../engines/hexagons.ts'
import { boundsOf } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import { squaresForBoxes, type Box } from '../engines/prefetchGrid.ts'
import type { GeographyAsked, Zone } from '../project/geography.ts'
import type { Demand, LngLat, Parts } from '../project/types.ts'
import { CannotAnswer } from './answering.ts'
import { areasNear } from './census.ts'
import { MOST_SQUARES, type LivingBlock } from './living.ts'
import { areasAround, joinedOf, type Tools } from './near.ts'
import { aroundsOf, namesIn, type NearFeeds } from './transit.ts'

export interface Reporting {
  geography?: GeographyAsked
  allocation?: 'land' | 'whole'
  /** Where places of a feed come from. */
  feeds?: NearFeeds | null
}
interface Measured {
  areas?: Record<number, Zone>
  cellAcres?: number
  streetsFrom?: Demand['streetsFrom']
  far?: string[]
}
/** Census areas that the boundary cuts, all of each. */
export type Wholes = Map<number, { parts: Parts; acres: number }>

/** Polygons and what is around places, inside a boundary, each with all of its land there, even where another one has it as well. */
export function areasInside(pieces: Parts, polygons: { name: string; parts: Parts }[]): Record<number, Zone> {
  const boundary = joinAreas(pieces)
  const areas: Record<number, Zone> = {}
  for (const [id, { name, parts: own }] of polygons.entries()) {
    const parts = sharedBy(boundary, own)
    const acres = areaSqMi(parts) * 640
    if (acres > 0) areas[id] = { name, parts, acres }
  }
  return areas
}
/** Less than this of an area cut off is where two maps draw one line a little apart. */
const CUT = 0.999
/** Census areas by their numbers, the part of each inside a boundary or all of it. */
export function censusInside(pieces: Parts, polygons: { name: string; parts: Parts }[], isWhole: boolean): { areas: Record<number, Zone>; wholes: Wholes } {
  const boundary = joinAreas(pieces)
  const areas: Record<number, Zone> = {}
  const wholes: Wholes = new Map()
  for (const { name, parts: own } of polygons) {
    const cut = sharedBy(boundary, own)
    if (!cut.length) continue
    const parts = isWhole ? own : cut
    const acres = areaSqMi(parts) * 640
    if (!(acres > 0)) continue
    areas[Number(name)] = { name, parts, acres }
    const all = areaSqMi(own) * 640
    if (acres < all * CUT) wholes.set(Number(name), { parts: own, acres: all })
  }
  return { areas, wholes }
}

/** How the map of a boundary is divided. Only `mapped` is part of the answer. */
export async function reporting({ geography, allocation, feeds }: Reporting, pieces: Parts, boxes: Box[], pause: Tools['pause']): Promise<{ mapped: Measured; wholes: Wholes }> {
  const none: Wholes = new Map()
  if (!geography) return { mapped: {}, wholes: none }
  if (geography.kind === 'hex') return { mapped: { cellAcres: geography.acres }, wholes: none }
  if (squaresForBoxes(boxes, 0.05).length > MOST_SQUARES) throw new CannotAnswer('tooLarge')
  if (geography.kind === 'census') {
    const { areas, wholes } = censusInside(pieces, (await areasNear[geography.level](boxes, pause)).map(({ geoid, parts }) => ({ name: geoid, parts })), allocation === 'whole')
    return { mapped: { areas }, wholes }
  }
  if (geography.kind === 'custom') return { mapped: { areas: areasInside(pieces, geography.polygons) }, wholes: none }
  const inFeeds = feeds ? await aroundsOf(feeds, pause) : null
  const names = feeds ? await namesIn(feeds, pause) : null
  // One that a feed has no more is left out.
  const places = geography.places.flatMap(({ key, name = names?.get(key) ?? '', around = inFeeds?.get(key) }) => (around ? [{ name, around }] : []))
  const found = await areasAround(places.map(({ around }) => around), geography.ways, pause)
  if (!found) throw new CannotAnswer('streets')
  const polygons = places.map(({ name }, i) => ({ name, parts: joinedOf([found.areas[i]!]) }))
  return { mapped: { areas: areasInside(pieces, polygons), streetsFrom: found.streetsFrom, far: found.far }, wholes: none }
}

/** The blocks of each area. Census areas share only their edges, and a point on one counts once. Others may share more, and each has all of it. */
export function groupedByArea(areas: Record<number, Zone>, blocks: readonly LivingBlock[], isCensus: boolean): Map<number, LivingBlock[]> {
  const seen = new Set<LivingBlock>()
  const grouped = new Map<number, LivingBlock[]>()
  for (const [key, { parts }] of Object.entries(areas)) {
    const some = blocksInside(parts, blocks).filter((block) => !seen.has(block))
    if (isCensus) for (const block of some) seen.add(block)
    grouped.set(Number(key), some)
  }
  return grouped
}
/** Blocks that are in more than one area, by which ones they are in. */
export function overlapsOf(blocksIn: ReadonlyMap<number, readonly LivingBlock[]>): { ids: number[]; blocks: LivingBlock[] }[] {
  const idsOf = new Map<LivingBlock, number[]>()
  for (const [id, some] of blocksIn) for (const block of some) idsOf.set(block, [...(idsOf.get(block) ?? []), id])
  const found = new Map<string, { ids: number[]; blocks: LivingBlock[] }>()
  for (const [block, ids] of idsOf) {
    if (ids.length < 2) continue
    const own = found.get(ids.join())
    if (own) own.blocks.push(block)
    else found.set(ids.join(), { ids, blocks: [block] })
  }
  return [...found.values()]
}
/** The land that more than one area has, by which ones have it. */
export async function sharedLand(areas: Record<number, Zone>, pause: Tools['pause']): Promise<{ ids: number[]; parts: Parts }[]> {
  let pieces: { ids: number[]; parts: Parts; box: Box }[] = []
  for (const [key, { parts }] of Object.entries(areas)) {
    await pause()
    const next: typeof pieces = []
    let left = parts
    const box = boxAll(parts)
    for (const one of pieces) {
      const both = meet(one.box, box) ? sharedBy(one.parts, parts) : []
      if (!both.length) { next.push(one); continue }
      next.push({ ids: [...one.ids, Number(key)], parts: both, box: boxAll(both) })
      const rest = without(one.parts, parts)
      if (rest.length) next.push({ ids: one.ids, parts: rest, box: boxAll(rest) })
      left = without(left, both)
    }
    if (left.length) next.push({ ids: [Number(key)], parts: left, box: boxAll(left) })
    pieces = next
  }
  return pieces.filter(({ ids }) => ids.length > 1).map(({ ids, parts }) => ({ ids, parts }))
}
const boxAll = (parts: Parts): Box => {
  const [[west, south], [east, north]] = boundsOf(parts.flat(2))!
  return [west, south, east, north]
}
const meet = (a: Box, b: Box) => a[0] <= b[2] && b[0] <= a[2] && a[1] <= b[3] && b[1] <= a[3]

/** Of the hexagons, those that the edge of an area runs through, with what is inside it. */
export async function cutHexagons(pieces: Parts, grid: LngLat, ids: Iterable<number>, cellAcres: number | undefined, pause: Tools['pause']): Promise<Record<number, { parts: Parts; acres: number }>> {
  const boundary = joinAreas(pieces)
  const crossed = new Set(boundary.flat().flatMap((ring) => placesAlong(ring, STEP_MI)).map((at) => hexagonAt(grid, at, cellAcres)))
  const cuts: Record<number, { parts: Parts; acres: number }> = {}
  for (const id of ids) {
    if (!crossed.has(id)) continue
    await pause()
    const parts = rounded(sharedBy(boundary, [[ringOf(grid, id, cellAcres)]]))
    const acres = areaSqMi(parts) * 640
    if (acres > 0) cuts[id] = { parts, acres }
  }
  return cuts
}
/** The edge is followed in steps this long. What it cuts off between two of them is less than an acre. */
const STEP_MI = 0.02
