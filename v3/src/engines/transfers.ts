// Which transit routes riders can change to on foot.
import { distFt, type LngLat } from './paths.ts'

/** How far from a stop another is still the same place to change at. */
export const CLOSE_FT = 660
/** About as much of a degree of latitude, to pass over the rest quickly. */
const CLOSE_LAT = (CLOSE_FT / 364_000) * 1.05

/** How many other transit routes a rider can change to from each place: those that stop there or within some distance, without the one they came on. */
export function transfersAt(places: readonly { at: LngLat; routes: readonly string[] }[], withinFt: number): number[] {
  const room = (withinFt / 364_000) * 1.05
  const squares = new Map<string, number[]>()
  const wide = room / Math.max(0.1, Math.cos(((places[0]?.at[1] ?? 0) * Math.PI) / 180))
  const squareOf = ([lng, lat]: LngLat) => [Math.floor(lng / wide), Math.floor(lat / room)] as const
  places.forEach(({ at }, i) => { const key = squareOf(at).join(); const own = squares.get(key); if (own) own.push(i); else squares.set(key, [i]) })
  return places.map(({ at, routes }) => {
    const found = new Set(routes)
    const [x, y] = squareOf(at)
    // Two squares to the sides, since degrees are narrower farther north.
    for (let dx = -2; dx <= 2; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of squares.get(`${x + dx},${y + dy}`) ?? []) {
      const other = places[i]!
      if (other.routes.some((route) => !found.has(route)) && distFt(at, other.at) <= withinFt) for (const route of other.routes) found.add(route)
    }
    return Math.max(0, found.size - 1)
  })
}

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
