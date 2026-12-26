// Areas as plain numbers, which go from the worker to the page a hundred times quicker than lists of places.
import type { LngLat } from './paths.ts'

type Parts = LngLat[][][]
/** `rings` has how many rings each part has, `points` how many places each ring has, and `places` a longitude and a latitude for each. */
export interface Packed { rings: Uint32Array; points: Uint32Array; places: Float64Array }

export function pack(parts: Parts): Packed {
  const all = parts.flat()
  const places = new Float64Array(all.reduce((sum, ring) => sum + ring.length * 2, 0))
  let at = 0
  for (const ring of all) for (const [lng, lat] of ring) { places[at++] = lng; places[at++] = lat }
  return { rings: Uint32Array.from(parts, (rings) => rings.length), points: Uint32Array.from(all, (ring) => ring.length), places }
}
export function unpack({ rings, points, places }: Packed): Parts {
  let [ring, at] = [0, 0]
  return Array.from(rings, (count) => Array.from({ length: count }, () => Array.from({ length: points[ring++]! }, (): LngLat => [places[at++]!, places[at++]!])))
}
