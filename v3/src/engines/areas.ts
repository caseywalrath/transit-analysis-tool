// The size of polygons on the globe, joining them, and circles.
import { featureCollection, polygon } from '@turf/helpers'
import { union } from '@turf/union'
import { MI_PER_DEG, type LngLat } from './paths.ts'

const RAD = Math.PI / 180
/** Square miles inside one closed ring, whichever way it runs. */
export function ringSqMi(ring: readonly LngLat[]): number {
  let sum = 0
  for (let i = 0; i < ring.length - 1; i++) {
    const [[aLng, aLat], [bLng, bLat]] = [ring[i]!, ring[i + 1]!]
    sum += (bLng - aLng) * RAD * (2 + Math.sin(aLat * RAD) + Math.sin(bLat * RAD))
  }
  const radius = MI_PER_DEG / RAD
  return Math.abs((sum * radius * radius) / 2)
}
/** Square miles of areas given as their outer ring, then any holes. */
export const areaSqMi = (parts: readonly LngLat[][][]): number =>
  parts.reduce((total, [outer = [], ...holes]) => total + ringSqMi(outer) - holes.reduce((sum, hole) => sum + ringSqMi(hole), 0), 0)

/** Joins areas that touch or overlap. Separate ones stay separate. */
export function joinAreas(parts: readonly LngLat[][][]): LngLat[][][] {
  if (parts.length < 2) return [...parts]
  const { geometry } = union(featureCollection(parts.map((rings) => polygon(rings))))!
  return (geometry.type === 'Polygon' ? [geometry.coordinates] : geometry.coordinates) as LngLat[][][]
}

const SIDES = 64
/** A circle on the globe, as one ring. */
export function circle([lng, lat]: LngLat, miles: number): LngLat[] {
  const far = (miles / MI_PER_DEG) * RAD
  const [sin, cos] = [Math.sin(lat * RAD), Math.cos(lat * RAD)]
  const ring = Array.from({ length: SIDES }, (_, i): LngLat => {
    const bearing = (-i * 2 * Math.PI) / SIDES
    const y = Math.asin(sin * Math.cos(far) + cos * Math.sin(far) * Math.cos(bearing))
    return [lng + Math.atan2(Math.sin(bearing) * Math.sin(far) * cos, Math.cos(far) - sin * Math.sin(y)) / RAD, y / RAD]
  })
  return [...ring, ring[0]!]
}
