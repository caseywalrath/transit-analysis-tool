// The area around everywhere that can be walked to: how far each place is on a fine grid, traced at a limit and cleaned up.
// Follows js/core/walk-shape.js; test/near.test.ts checks its areas against what the current app recorded.
import { buffer } from '@turf/buffer'
import { multiPolygon, polygon } from '@turf/helpers'
import { polygonSmooth } from '@turf/polygon-smooth'
import { simplify } from '@turf/simplify'
import type { Feature, MultiPolygon, Polygon } from 'geojson'
import { ringSqMi } from './areas.ts'
import { pointInRing } from './boxHits.ts'
import { closeRing, signedArea } from './files/fields.ts'
import { FT_PER_MI, MI_PER_DEG, type LngLat } from './paths.ts'

type Areal = Feature<Polygon | MultiPolygon>
type Parts = LngLat[][][]

/** How far from a street still counts as reached, on top of the walk along it. Edges are rounded by the same. */
const OFF_STREET = 330 / FT_PER_MI
const GRID = 80 / FT_PER_MI
/** Up to this far the grid is as fine as it gets. Beyond it, detail that nobody can see would only take time. */
const FINE_UP_TO = 1.25 / 1.609344
const MAX_CELLS = 250_000
const ACRE = 1 / 640
/** Smaller gaps are blocks whose paths are not on the map. Larger ones, like lakes, are real. */
const HOLE = 10 * ACRE
const SPECK = 0.5 * ACRE

const gridFor = (limit: number) => GRID * Math.max(1, Math.sqrt(limit / FINE_UP_TO))
/** The spacing of samples along streets that the grid needs. */
export const sampleStep = (limit: number): number => gridFor(limit) * 2

/**
 * The area within `limit` miles, given places and the miles to each as [lng, lat, miles, lng, lat, miles, …].
 * Empty when there is none.
 */
export function traceArea(samples: Float64Array, limit: number): Parts {
  if (!samples.length) return []
  let [west, south, east, north] = [Infinity, Infinity, -Infinity, -Infinity]
  for (let i = 0; i < samples.length; i += 3) {
    west = Math.min(west, samples[i]!); east = Math.max(east, samples[i]!)
    south = Math.min(south, samples[i + 1]!); north = Math.max(north, samples[i + 1]!)
  }
  const perLng = MI_PER_DEG * Math.cos((((south + north) / 2) * Math.PI) / 180)
  let size = gridFor(limit)
  const cellsAcross = (span: number) => Math.ceil(span / size) + 2 * Math.ceil(OFF_STREET / size) + 3
  while (cellsAcross((east - west) * perLng) * cellsAcross((north - south) * MI_PER_DEG) > MAX_CELLS) size *= 1.25
  const edge = Math.ceil(OFF_STREET / size) + 1
  const [columns, rows] = [cellsAcross((east - west) * perLng), cellsAcross((north - south) * MI_PER_DEG)]
  const [stepX, stepY] = [size / perLng, size / MI_PER_DEG]
  const [left, bottom] = [west - edge * stepX, south - edge * stepY]

  // Beyond reach of every sample is far, not unknown, so the traced edge falls close to the last place reached.
  const far = new Float64Array(columns * rows).fill(limit * 10)
  for (let i = 0; i < samples.length; i += 3) {
    const [x, y, cost] = [(samples[i]! - left) / stepX, (samples[i + 1]! - bottom) / stepY, samples[i + 2]!]
    for (let row = Math.ceil(y - OFF_STREET / size); row <= y + OFF_STREET / size; row++) {
      for (let column = Math.ceil(x - OFF_STREET / size); column <= x + OFF_STREET / size; column++) {
        const away = Math.hypot(column - x, row - y) * size
        const cell = row * columns + column
        if (away <= OFF_STREET && cost + away < far[cell]!) far[cell] = cost + away
      }
    }
  }
  const rings = traceRings(far, columns, rows, limit).map((ring) => ring.map(([x, y]): LngLat => [left + x * stepX, bottom + y * stepY]))
  const outers = rings.filter((ring) => signedArea(ring) > 0 && ringSqMi(ring) >= SPECK).map((ring) => [ring])
  if (!outers.length) return []
  for (const hole of rings) {
    if (signedArea(hole) > 0) continue
    // The smallest around it, when one area lies in a hole of another.
    const around = outers.filter(([outer]) => pointInRing(hole[0]!, outer!)).sort(([a], [b]) => ringSqMi(a!) - ringSqMi(b!))[0]
    around?.push(hole)
  }
  return clean(outers)
}

/** The lines where a grid of numbers passes `limit`, as closed rings in grid steps: counterclockwise around what is below it. */
function traceRings(values: Float64Array, columns: number, rows: number, limit: number): LngLat[][] {
  // Each crossing of a grid edge has one line in and one out. Edges are numbered: across from a corner, then up from it.
  const next = new Map<number, number>()
  const isIn = (value: number) => value <= limit
  for (let row = 0; row < rows - 1; row++) {
    for (let column = 0; column < columns - 1; column++) {
      const at = row * columns + column
      const [sw, se, ne, nw] = [values[at]!, values[at + 1]!, values[at + columns + 1]!, values[at + columns]!]
      const sides = [isIn(sw), isIn(se), isIn(ne), isIn(nw)]
      if (sides.every((side) => side === sides[0])) continue
      const edges = [at * 2, (at + 1) * 2 + 1, (at + columns) * 2, at * 2 + 1]
      // Going around the square, what is inside is on the left from where a line leaves to where it enters.
      const out: number[] = []
      const back: number[] = []
      for (let side = 0; side < 4; side++) {
        const [here, then] = [sides[side]!, sides[(side + 1) % 4]!]
        if (here && !then) out.push(side)
        else if (!here && then) back.push(side)
      }
      // Opposite corners inside: joined when the middle is too.
      const isJoined = out.length === 2 && isIn((sw + se + ne + nw) / 4)
      for (const side of out) {
        const ends = back.length === 1 ? back[0]! : [1, 3].map((turn) => (side + turn) % 4).filter((other) => back.includes(other))[isJoined ? 0 : 1]!
        next.set(edges[side]!, edges[ends]!)
      }
    }
  }
  const place = (edge: number): LngLat => {
    const corner = edge >> 1
    const [x, y] = [corner % columns, Math.floor(corner / columns)]
    const other = corner + (edge % 2 ? columns : 1)
    const share = (limit - values[corner]!) / (values[other]! - values[corner]!)
    return edge % 2 ? [x, y + share] : [x + share, y]
  }
  const rings: LngLat[][] = []
  while (next.size) {
    const [first] = next.keys()
    const ring: LngLat[] = []
    for (let edge: number | undefined = first; edge !== undefined;) {
      ring.push(place(edge))
      const after = next.get(edge)
      next.delete(edge)
      edge = after
    }
    if (ring.length > 2) rings.push(closeRing(ring))
  }
  return rings
}

// ---- Cleaning up ----

const areaOf = (parts: Parts): Areal => (parts.length === 1 ? polygon(parts[0]!) : multiPolygon(parts))
const partsOf = ({ geometry }: Areal): Parts => (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as Parts
const fillHoles = (parts: Parts): Parts => parts.map(([outer, ...holes]) => [outer!, ...holes.filter((hole) => ringSqMi(hole) >= HOLE)])

/** Fills small holes, closes narrow gaps between streets and rounds the corners. A step that fails is left out. */
function clean(parts: Parts): Parts {
  const step = (from: Parts, change: (area: Areal) => Areal | undefined): Parts => {
    try {
      const next = change(areaOf(from))
      const changed = next ? partsOf(next).filter((rings) => rings.length) : []
      return changed.length ? changed : from
    } catch {
      return from
    }
  }
  const filled = fillHoles(parts)
  const closed = step(filled, (area) => {
    const grown = buffer(simplify(area, { tolerance: (OFF_STREET * 0.1) / MI_PER_DEG }), OFF_STREET, { units: 'miles', steps: 4 })
    return grown && buffer(grown, -OFF_STREET, { units: 'miles', steps: 4 })
  })
  const simple = step(closed, (area) => simplify(area, { tolerance: 0.00003 }))
  const smooth = step(simple, (area) => polygonSmooth(areaOf(partsOf(area).map((rings) => rings.map(shortEdges))), { iterations: 2 }).features[0])
  return fillHoles(crosses(smooth) ? simple : smooth)
}

/** Smoothing cuts a quarter off each edge at a corner, so a long straight edge gets points in between. */
function shortEdges(ring: LngLat[]): LngLat[] {
  const perLng = Math.cos((ring[0]![1] * Math.PI) / 180)
  return [...ring.slice(1).flatMap((b, i) => {
    const a = ring[i]!
    const parts = Math.max(1, Math.ceil((Math.hypot((b[0] - a[0]) * perLng, b[1] - a[1]) * MI_PER_DEG) / (OFF_STREET * 1.5)))
    return Array.from({ length: parts }, (_, k): LngLat => [a[0] + ((b[0] - a[0]) * k) / parts, a[1] + ((b[1] - a[1]) * k) / parts])
  }), ring.at(-1)!]
}

/** Whether an outline crosses itself or another. Compares only edges in the same square of a grid. */
export function crosses(parts: Parts): boolean {
  interface Edge { a: LngLat; b: LngLat; ring: number; index: number; count: number }
  const edges = parts.flat().flatMap((ring, id) => ring.slice(1).map((b, index): Edge => ({ a: ring[index]!, b, ring: id, index, count: ring.length - 1 })))
  const size = edges.reduce((sum, { a, b }) => sum + Math.abs(b[0] - a[0]) + Math.abs(b[1] - a[1]), 0) / edges.length || 1
  const cells = new Map<string, Edge[]>()
  for (const edge of edges) {
    const { a, b } = edge
    for (let x = Math.floor(Math.min(a[0], b[0]) / size); x <= Math.floor(Math.max(a[0], b[0]) / size); x++) {
      for (let y = Math.floor(Math.min(a[1], b[1]) / size); y <= Math.floor(Math.max(a[1], b[1]) / size); y++) {
        const others = cells.get(`${x},${y}`) ?? []
        for (const other of others) {
          const apart = Math.abs(other.index - edge.index)
          if (other.ring === edge.ring && (apart <= 1 || apart === edge.count - 1)) continue
          if (meets(a, b, other.a, other.b)) return true
        }
        others.push(edge)
        cells.set(`${x},${y}`, others)
      }
    }
  }
  return false
}
const side = (a: LngLat, b: LngLat, c: LngLat) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]))
const meets = (a: LngLat, b: LngLat, c: LngLat, d: LngLat) => side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)
