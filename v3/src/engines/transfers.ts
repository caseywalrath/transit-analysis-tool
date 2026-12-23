// Which transit routes riders can change to on foot.
import { distFt, type LngLat } from './paths.ts'

/** How far from a stop another is still the same place to change at. */
export const CLOSE_FT = 660
/** About as much of a degree of latitude, to pass over the rest quickly. */
const CLOSE_LAT = (CLOSE_FT / 364_000) * 1.05

/** The routes, by their keys, that stop within `withinFt` of one of these places. */
export function routesClose(places: readonly LngLat[], stops: Iterable<{ at: LngLat; routes: readonly string[] }>, withinFt = CLOSE_FT): Set<string> {
  const found = new Set<string>()
  const room = CLOSE_LAT * (withinFt / CLOSE_FT)
  for (const { at, routes } of stops) {
    if (routes.every((key) => found.has(key))) continue
    if (places.some((place) => Math.abs(place[1] - at[1]) <= room && distFt(place, at) <= withinFt)) for (const key of routes) found.add(key)
  }
  return found
}
