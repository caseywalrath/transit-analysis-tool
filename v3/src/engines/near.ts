// Everywhere within a walk of some places, and within some miles of a path in a straight line.
import { buffer } from '@turf/buffer'
import { lineString } from '@turf/helpers'
import type { MultiPolygon, Polygon } from 'geojson'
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

export function aroundPath(path: readonly LngLat[], miles: number): LngLat[][][] {
  const shape = buffer(lineString(path as LngLat[]), miles, { units: 'miles', steps: 64 })?.geometry as Polygon | MultiPolygon | undefined
  return (!shape ? [] : shape.type === 'Polygon' ? [shape.coordinates] : shape.coordinates) as LngLat[][][]
}
