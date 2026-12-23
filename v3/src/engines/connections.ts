// How well one transit route connects the places along it, there and back, over a whole day.
// Between two places, every moment of the day counts: the wait for the next trip and the ride, unless walking is quicker or
// nothing runs. Someone can ride on through the end of the line. Times are minutes after midnight.
import { distMi, type LngLat } from './paths.ts'

export interface Ride { /** Positions in the list of places. */ places: readonly number[]; arr: ArrayLike<number>; dep: ArrayLike<number> }

/** What a minute of travel takes off. */
export const DISCOUNT = 0.05
export const DAY = { from: 5 * 60, to: 24 * 60 }
/**
 * What every transit route is taken to run when they are compared, so that a score is only about where it goes. Agencies run more where
 * more people ride, and more people ride where they run more, so a score with the timetable in it would partly measure itself.
 */
export const EVEN = { every: 15, ...DAY, mph: 12 }
/** The longest stop at the end of the line that people sit through. */
const LAYOVER = 30
/** Closer together than this, in miles, two stops are one place, such as the two sides of a street. */
const TOGETHER = 0.13
/** Streets are longer than the straight line by about this much. */
export const DETOUR = 1.3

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
/** For each trip, the next one that leaves from where it ends. */
function goingOn(rides: readonly Ride[]): (Ride | undefined)[] {
  const leaving = new Map<number, Ride[]>()
  for (const ride of rides) leaving.set(ride.places[0]!, [...(leaving.get(ride.places[0]!) ?? []), ride])
  for (const all of leaving.values()) all.sort((a, b) => a.dep[0]! - b.dep[0]!)
  return rides.map(({ places, arr }) => {
    const end = arr[places.length - 1]!
    const next = leaving.get(places.at(-1)!)?.find(({ dep }) => dep[0]! >= end)
    return next && next.dep[0]! <= end + LAYOVER ? next : undefined
  })
}

/** From each place to each other one, how much is left of a visit after the time it takes to get there: 1 for no time at all, 0 when nothing runs. */
function oneWay(rides: readonly Ride[], places: readonly LngLat[], mph: number): Float64Array[] {
  const next = goingOn(rides)
  const boarding: { dep: number; ride: number; at: number }[][] = places.map(() => [])
  rides.forEach(({ places: own, dep }, ride) => own.forEach((place, at) => { if (at < own.length - 1 || next[ride]) boarding[place]!.push({ dep: dep[at]!, ride, at }) }))
  return places.map((from, i) => {
    const left = new Float64Array(places.length)
    const walk = places.map((to) => walkMinutes(distMi(from, to), mph))
    const soonest = new Float64Array(places.length).fill(Infinity)
    // Backward, so that what is soonest is always among the trips that have not left yet.
    const all = boarding[i]!.sort((a, b) => b.dep - a.dep)
    all.forEach(({ dep, ride, at }, n) => {
      const { places: own, arr } = rides[ride]!
      for (let to = at + 1; to < own.length; to++) if (arr[to]! < soonest[own[to]!]!) soonest[own[to]!] = arr[to]!
      const more = next[ride]
      if (more) for (let to = 1; to < more.places.length; to++) if (more.arr[to]! < soonest[more.places[to]!]!) soonest[more.places[to]!] = more.arr[to]!
      // Whoever comes after the trip before this one waits for it.
      const [since, until] = [Math.max(DAY.from, all[n + 1]?.dep ?? DAY.from), Math.min(DAY.to, dep)]
      for (let to = 0; to < places.length; to++) {
        const begin = Math.max(since, soonest[to]! - walk[to]!)
        if (to !== i && begin < until) left[to]! += (Math.exp(-DISCOUNT * (soonest[to]! - until)) - Math.exp(-DISCOUNT * (soonest[to]! - begin))) / DISCOUNT
      }
    })
    return left.map((sum) => sum / (DAY.to - DAY.from))
  })
}

/** Who and what is near each place. */
export interface Mass { /** Likely riders. */ riders: number; /** The same, less for the walk to the stop. */ nearRiders: number; /** What people travel to, less for the walk from the stop. */ nearDemand: number }
/** What the average likely rider can get to. Null without any. */
export function scoreOf(rides: readonly Ride[], places: readonly LngLat[], masses: readonly Mass[], mph: number): number | null {
  const riders = masses.reduce((sum, one) => sum + one.riders, 0)
  if (!(riders > 0) || !rides.length) return null
  const left = oneWay(rides, places, mph)
  let sum = 0
  for (let from = 0; from < places.length; from++) for (let to = 0; to < places.length; to++) {
    sum += masses[from]!.nearRiders * masses[to]!.nearDemand * Math.sqrt(left[from]![to]! * left[to]![from]!)
  }
  return sum / riders
}

/** The share of the trips between places one way that also run the other way. None for a loop. */
export function bothWays(rides: readonly Ride[], count: number): number {
  const trips = new Float64Array(count * count)
  for (const { places } of rides) {
    const seen = new Set<number>()
    places.forEach((from, i) => { for (const to of places.slice(i + 1)) if (to !== from) seen.add(from * count + to) })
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

/** Miles from place to place in a straight line, there and back, out of the miles ridden. `ways` are the places that trips call at, one list for each way. */
export function directness(ways: readonly (readonly number[])[], places: readonly LngLat[]): number | null {
  const count = places.length
  const ridden = new Float64Array(count * count).fill(Infinity)
  const lengths = ways.map((way) => way.reduce<number[]>((all, place, i) => [...all, i ? all[i - 1]! + distMi(places[way[i - 1]!]!, places[place]!) : 0], []))
  const offer = (from: number, to: number, miles: number) => { if (miles < ridden[from * count + to]!) ridden[from * count + to] = miles }
  ways.forEach((way, w) => {
    const along = lengths[w]!
    way.forEach((from, i) => {
      for (let j = i + 1; j < way.length; j++) offer(from, way[j]!, along[j]! - along[i]!)
      ways.forEach((more, m) => { if (more[0] === way.at(-1)) more.forEach((to, j) => { if (j) offer(from, to, along.at(-1)! - along[i]! + lengths[m]![j]!) }) })
    })
  })
  let [straight, miles] = [0, 0]
  for (let a = 0; a < count; a++) for (let b = a + 1; b < count; b++) {
    const round = ridden[a * count + b]! + ridden[b * count + a]!
    if (!Number.isFinite(round)) continue
    straight += 2 * distMi(places[a]!, places[b]!)
    miles += round
  }
  return miles > 0 ? Math.min(1, straight / miles) : null
}

/** Trips at one speed and one frequency over some hours, both in minutes. `ways` as above. */
export function evenRides(ways: readonly (readonly number[])[], places: readonly LngLat[], { every, from, to, mph }: { every: number; from: number; to: number; mph: number }): Ride[] {
  return ways.flatMap((way) => {
    let minutes = 0
    const after = way.map((place, i) => (minutes += i ? (distMi(places[way[i - 1]!]!, places[place]!) * 60) / mph : 0))
    if (!(minutes > 0)) return []
    return Array.from({ length: Math.max(1, Math.ceil((to - from) / every)) }, (_, n): Ride => { const times = after.map((one) => from + n * every + one); return { places: way, arr: times, dep: times } })
  })
}
