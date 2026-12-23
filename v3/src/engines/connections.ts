// What one transit route connects: how much of what is near it can be reached on it within some minutes, how directly it goes, and
// how much of it runs both ways. Every transit route is taken to run the same, so that this is only about where it goes. Agencies run
// more where more people ride, and more people ride where they run more, so with the timetable in it this would partly measure itself.
import { DETOUR, distMi, type LngLat } from './paths.ts'

/** Minutes between trips, and the speed. Whoever comes at any time waits half of the first. */
export const EVEN = { every: 15, mph: 12 }
/** Closer together than this, in miles, two stops are one place, such as the two sides of a street. */
const TOGETHER = 0.13

/** Which place each stop belongs to, and where the places are: at their first stops. */
export function placesOf(stops: readonly LngLat[]): { places: LngLat[]; placeOf: number[] } {
  const places: LngLat[] = []
  const placeOf = stops.map((at) => {
    const found = places.findIndex((place) => distMi(place, at) <= TOGETHER)
    return found < 0 ? places.push(at) - 1 : found
  })
  return { places, placeOf }
}

export const walkMinutes = (miles: number, mph: number): number => (miles * DETOUR * 60) / mph

/** The places that trips call at, one list for each way. */
type Ways = readonly (readonly number[])[]
/** Miles ridden from each place to each other one, infinite where it does not go. Someone can ride on through the end of the line. */
export function milesRidden(ways: Ways, places: readonly LngLat[]): Float64Array[] {
  const ridden = places.map(() => new Float64Array(places.length).fill(Infinity))
  const lengths = ways.map((way) => way.reduce<number[]>((all, place, i) => [...all, i ? all[i - 1]! + distMi(places[way[i - 1]!]!, places[place]!) : 0], []))
  const offer = (from: number, to: number, miles: number) => { if (miles < ridden[from]![to]!) ridden[from]![to] = miles }
  ways.forEach((way, w) => {
    const along = lengths[w]!
    way.forEach((from, i) => {
      for (let j = i + 1; j < way.length; j++) offer(from, way[j]!, along[j]! - along[i]!)
      ways.forEach((more, m) => { if (more[0] === way.at(-1)) more.forEach((to, j) => { if (j) offer(from, to, along.at(-1)! - along[i]! + lengths[m]![j]!) }) })
    })
  })
  return ridden
}

/** Some who live or work near a place, and their walk to it in minutes. */
export interface Nearby { walk: number; residents: number; jobs: number }
/**
 * The residents and jobs near a transit route that the average resident near it gets to within some minutes: the walk, half the time
 * between trips, the ride, and the walk at the other end, or all of it on foot when that is quicker. Null without residents.
 */
export function reachedOn(ridden: readonly Float64Array[], places: readonly LngLat[], near: readonly (readonly Nearby[])[], within: number, mph: number): { residents: number; jobs: number } | null {
  // From the shortest walk, with everyone up to each.
  const ends = near.map((some) => {
    const sorted = [...some].sort((a, b) => a.walk - b.walk)
    let [residents, jobs] = [0, 0]
    return sorted.map((one) => ({ walk: one.walk, residents: (residents += one.residents), jobs: (jobs += one.jobs) }))
  })
  const sum = { residents: 0, jobs: 0 }
  let everyone = 0
  near.forEach((some, from) => {
    const trips = places.map((to, i) => (i === from ? 0 : Math.min(EVEN.every / 2 + (ridden[from]![i]! * 60) / EVEN.mph, walkMinutes(distMi(places[from]!, to), mph))))
    for (const { walk, residents } of some) {
      if (!(residents > 0)) continue
      everyone += residents
      ends.forEach((sorted, to) => {
        const left = within - walk - trips[to]!
        let [low, high] = [0, sorted.length]
        while (low < high) { const middle = (low + high) >> 1; if (sorted[middle]!.walk <= left) low = middle + 1; else high = middle }
        const last = sorted[low - 1]
        if (!last) return
        sum.residents += residents * last.residents
        sum.jobs += residents * last.jobs
      })
    }
  })
  return everyone ? { residents: sum.residents / everyone, jobs: sum.jobs / everyone } : null
}

/** Of the pairs of places that it goes between, the share that it goes between both ways. None for a loop. */
export function bothWays(ways: Ways, count: number): number {
  const trips = new Uint16Array(count * count)
  for (const way of ways) {
    const seen = new Set<number>()
    way.forEach((from, i) => { for (const to of way.slice(i + 1)) if (to !== from) seen.add(from * count + to) })
    for (const pair of seen) trips[pair]!++
  }
  let [least, most] = [0, 0]
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
    const [there, back] = [trips[a * count + b]!, trips[b * count + a]!]
    least += Math.min(there, back)
    most += Math.max(there, back)
  }
  return most ? least / most : 0
}

/** Miles from place to place in a straight line, there and back, out of the miles ridden. */
export function directness(ridden: readonly Float64Array[], places: readonly LngLat[]): number | null {
  let [straight, miles] = [0, 0]
  for (let a = 0; a < places.length; a++) for (let b = a + 1; b < places.length; b++) {
    const round = ridden[a]![b]! + ridden[b]![a]!
    if (!Number.isFinite(round)) continue
    straight += 2 * distMi(places[a]!, places[b]!)
    miles += round
  }
  return miles > 0 ? Math.min(1, straight / miles) : null
}
