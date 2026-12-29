// Trips between areas: where they start, and the shortest, middle and longest of them. Everyone counts in the middle, so a corner where
// few people live hardly moves it.
import type { LngLat } from './paths.ts'

/** Somewhere that a trip starts or ends, with how many people or jobs it stands for. */
export interface Spot { at: LngLat; weight: number }
/** One starting spot is worked out for all of the people around it when there are more blocks than this. */
export const MOST_STARTS = 60
/** The first size of the squares that blocks are put together in, in degrees: about a tenth of a mile. */
const SQUARE = 0.0015

/** Blocks close to each other as one spot, in the middle of their people, until there are few enough. */
export function gathered(spots: readonly Spot[], most = MOST_STARTS): Spot[] {
  let found = spots.filter(({ weight }) => weight > 0)
  for (let size = SQUARE; found.length > most; size *= 1.3) {
    const squares = new Map<string, { lng: number; lat: number; weight: number }>()
    for (const { at: [lng, lat], weight } of spots) {
      if (!(weight > 0)) continue
      const key = `${Math.floor(lng / size)},${Math.floor(lat / size)}`
      const own = squares.get(key) ?? { lng: 0, lat: 0, weight: 0 }
      squares.set(key, { lng: own.lng + lng * weight, lat: own.lat + lat * weight, weight: own.weight + weight })
    }
    found = [...squares.values()].map(({ lng, lat, weight }) => ({ at: [lng / weight, lat / weight], weight }))
  }
  return found
}
/** The spot that people or jobs are closest to on average, for an area without any the first one. */
export function middleOfSpots(spots: readonly Spot[]): LngLat | null {
  const all = spots.reduce((sum, { weight }) => sum + weight, 0)
  if (!all) return spots[0]?.at ?? null
  return spots.reduce(([lng, lat], { at, weight }): LngLat => [lng + (at[0] * weight) / all, lat + (at[1] * weight) / all], [0, 0] as LngLat)
}

/** In seconds, of the trips that somebody can make. `share` is how much of all of them that is, from 0 to 1. */
export interface Journeys { shortest: number; middle: number; /** Nine in ten are no longer. */ most: number; longest: number; share: number }
/** Adds up trips by how long they take. Those over `longest` seconds are nobody's. */
export function journeysUpTo(longest: number): { add: (seconds: number, weight: number) => void; found: () => Journeys | null } {
  const bySecond = new Float64Array(longest + 1)
  let [all, made, least, last] = [0, 0, Infinity, 0]
  return {
    add(seconds, weight) {
      all += weight
      if (!(seconds <= longest)) return
      made += weight
      least = Math.min(least, seconds)
      last = Math.max(last, seconds)
      bySecond[Math.round(seconds)]! += weight
    },
    found() {
      if (!made) return null
      const upTo = (share: number) => { let left = made * share - made * 1e-9; return bySecond.findIndex((weight) => (left -= weight) <= 0) }
      return { shortest: least, middle: upTo(0.5), most: upTo(0.9), longest: last, share: made / all }
    },
  }
}
