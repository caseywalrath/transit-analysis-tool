// Everywhere within a walk of some places, and within some miles of a path in a straight line.
import { buffer } from '@turf/buffer'
import { lineString, multiPolygon } from '@turf/helpers'
import type { Feature, MultiPolygon, Polygon } from 'geojson'
import { samplesOf, walkedStreets, walkFrom, type Delays, type Streets, type Walked } from './streets.ts'
import type { LngLat } from './paths.ts'
import { sampleStep, traceArea } from './walkShape.ts'

export interface WalkedArea {
  /** Each area is its outer ring, then any holes. */
  parts: LngLat[][][]
  streets: Walked[]
  /** Places with no street close by, by their position in the list. */
  missed: number[]
}
/** Everywhere within `miles` of any of the places, walking along streets. */
export function walkArea(streets: Streets, places: readonly LngLat[], miles: number, { delays, closed = new Set() }: { delays?: Delays; closed?: ReadonlySet<number> } = {}): WalkedArea {
  const walk = walkFrom(streets, places, miles, delays)
  return {
    parts: traceArea(samplesOf(streets, walk, miles, sampleStep(miles)), miles),
    streets: walkedStreets(streets, walk, closed),
    missed: walk.snaps.flatMap((snap, i) => (snap ? [] : [i])),
  }
}

/** `steps` are the sides of a quarter circle. */
export function aroundPath(path: readonly LngLat[], miles: number, steps = 64): LngLat[][][] {
  return grown(lineString(path as LngLat[]), miles, steps)
}
/** Areas with a strip around them. */
export const aroundArea = (parts: LngLat[][][], miles: number): LngLat[][][] => grown(multiPolygon(parts), miles, 2)
const grown = (shape: Parameters<typeof buffer>[0], miles: number, steps: number): LngLat[][][] => {
  const found = (buffer(shape, miles, { units: 'miles', steps }) as Feature<Polygon | MultiPolygon> | undefined)?.geometry
  return (!found ? [] : found.type === 'Polygon' ? [found.coordinates] : found.coordinates) as LngLat[][][]
}
