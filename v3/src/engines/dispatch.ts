// How many vehicles an on-demand service has to have in service: riders ask, one after another, and each is given to the vehicle that
// it costs the least time, as long as nobody on board or waiting is kept longer than the limits. Minutes, and miles on a plane.
// docs/methods/demand-response-vehicles.md compares it with zones in operation.
import { DETOUR } from './paths.ts'

export type Place = readonly [number, number]
/** A ride may take `rideShare` times the direct ride and `rideExtra` minutes more. Getting on and getting off take `boardMin` each. */
export interface Request { at: number; from: Place; to: Place; boardMin: number; rideShare: number; rideExtra: number }
export interface DispatchRules {
  mph: number
  /** Of the way by street, for each mile in a straight line. */
  detour: number
  seats: number
  /** Over all riders, and for each of them. */
  averageWait: number
  longestWait: number
  /** The share of riders who have to get a ride within the limits, from 0 to 1. */
  served: number
  /** Where vehicles wait at the start of the day, one after another and then from the first again. */
  starts: readonly Place[]
}
/** Averages of the days. The longest ride is that of all of them. */
export interface DispatchFound { vehicles: number; served: number; averageWait: number; longestRide: number }

/** What an on-demand trip is like, unless someone says otherwise. */
export const USUAL_RIDE = { boardMin: 1, rideShare: 1.5, rideExtra: 5 } as const
export const USUAL_RULES = { mph: 22, detour: DETOUR, seats: 6, served: 0.95 } as const
/** Someone waits longer than the average, but nobody is promised less than this. */
export const longestWaitOf = (averageWait: number): number => Math.max(25, (averageWait * 5) / 3)
export const MOST_VEHICLES = 60

/** Random numbers from 0 to 1 that are the same every time for one seed. */
export function randomFrom(seed: number): () => number {
  let state = seed | 0
  return () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

/** How trips spread over the hours of a day from 6 AM. A judgment, shaped like a usual weekday. */
const BY_HOUR = [3, 5, 7, 6, 5, 5, 6, 6, 6, 8, 9, 8, 6, 4, 3]
const OTHER_HOUR = 3
/** The hours of some service, in minutes after midnight, with how much of a day's trips each has. Those after midnight go on from 24:00. */
export function hoursWithin(from: number, to: number): { from: number; to: number; weight: number }[] {
  const hours = []
  for (let start = from; start < to; ) {
    const end = Math.min(to, (Math.floor(start / 60) + 1) * 60)
    hours.push({ from: start, to: end, weight: ((BY_HOUR[(Math.floor(start / 60) % 24) - 6] ?? OTHER_HOUR) * (end - start)) / 60 })
    start = end
  }
  return hours
}

const between = (a: Place, b: Place) => Math.hypot(a[0] - b[0], a[1] - b[1])
/** Nearer than this, people walk. */
const WALKED_MI = 0.4
/** Where everything is that near, trips are short after all. */
const MOST_TRIES = 20
/** The trips of a day in the order of their times. `place` finds one end of a trip. */
export function drawRequests(count: number, from: number, to: number, random: () => number, place: () => Place, ride: Pick<Request, 'boardMin' | 'rideShare' | 'rideExtra'> = USUAL_RIDE): Request[] {
  const hours = hoursWithin(from, to)
  const all = hours.reduce((sum, { weight }) => sum + weight, 0)
  if (!all) return []
  const found: Request[] = []
  for (let tries = 1; found.length < count; tries++) {
    let left = random() * all
    let i = 0
    while (i < hours.length - 1 && left > hours[i]!.weight) left -= hours[i++]!.weight
    const [start, end] = [place(), place()]
    if (between(start, end) < WALKED_MI && tries < MOST_TRIES) continue
    tries = 0
    const hour = hours[i]!
    found.push({ at: hour.from + random() * (hour.to - hour.from), from: start, to: end, ...ride })
  }
  return found.sort((a, b) => a.at - b.at)
}

/** Who got a ride, and when a vehicle got to them and to where they were going. */
export interface Ridden { request: Request; vehicle: number; pickup: number; dropoff: number }
interface Rider extends Ridden { latest: number; longest: number; isAboard: boolean; /** The pickup in the order that is being tried. */ tried: number }
interface Stop { rider: Rider; isPickup: boolean; arrival: number }
interface Vehicle { at: Place; free: number; aboard: number; stops: Stop[] }
/** Rounding must not break a limit that is kept exactly. */
const SLACK = 1e-6
/** A minute that the new rider waits counts as much as this many minutes of driving. */
const WAIT_WEIGHT = 0.3

type FleetRules = Omit<DispatchRules, 'averageWait' | 'served'>
/** One day with a given fleet. Whoever is not in the answer got no ride. */
export const dispatch = (vehicles: number, requests: readonly Request[], rules: FleetRules): Ridden[] => dispatchUntil(vehicles, requests, rules, Infinity)!
/** Null as soon as more than some got no ride, so that a fleet that is far too small takes no time. */
function dispatchUntil(vehicles: number, requests: readonly Request[], { mph, detour, seats, longestWait, starts }: FleetRules, mostRefused: number): Ridden[] | null {
  const pace = (60 / mph) * detour
  const fleet = Array.from({ length: vehicles }, (_, i): Vehicle => ({ at: starts[i % starts.length]!, free: 0, aboard: 0, stops: [] }))
  const placeOf = ({ rider: { request }, isPickup }: Stop) => (isPickup ? request.from : request.to)
  const riders: Rider[] = []
  let refused = 0
  const settle = (vehicle: Vehicle, now: number) => {
    let done = 0
    for (const stop of vehicle.stops) {
      if (stop.arrival > now) break
      const { rider, isPickup, arrival } = stop
      vehicle.at = placeOf(stop)
      vehicle.free = arrival + rider.request.boardMin
      vehicle.aboard += isPickup ? 1 : -1
      if (isPickup) rider.isAboard = true
      else rider.dropoff = arrival
      done++
    }
    if (done) vehicle.stops.splice(0, done)
  }
  for (const request of requests) {
    const now = request.at
    const rider: Rider = { request, latest: now + longestWait, longest: between(request.from, request.to) * pace * request.rideShare + request.rideExtra, vehicle: -1, pickup: 0, dropoff: 0, isAboard: false, tried: 0 }
    const [pickup, dropoff]: [Stop, Stop] = [{ rider, isPickup: true, arrival: 0 }, { rider, isPickup: false, arrival: 0 }]
    let best: { vehicle: Vehicle; stops: Stop[]; cost: number } | null = null
    for (const vehicle of fleet) {
      settle(vehicle, now)
      const { stops } = vehicle
      const begin = Math.max(vehicle.free, now)
      const last = stops.at(-1)
      const end = last ? last.arrival + last.rider.request.boardMin : begin
      // The vehicle is on its way to the first stop, and does not turn around.
      for (let i = stops.length ? 1 : 0; i <= stops.length; i++) {
        for (let j = i; j <= stops.length; j++) {
          let [place, time, aboard, isFine] = [vehicle.at, begin, vehicle.aboard, true]
          for (let k = 0; k < stops.length + 2 && isFine; k++) {
            const stop = k < i ? stops[k]! : k === i ? pickup : k <= j ? stops[k - 1]! : k === j + 1 ? dropoff : stops[k - 2]!
            const next = placeOf(stop)
            const arrival = k === 0 && stops.length ? stop.arrival : time + between(place, next) * pace
            const { rider: who } = stop
            if (stop.isPickup) {
              who.tried = arrival
              isFine = arrival <= who.latest + SLACK && ++aboard <= seats
            } else {
              aboard--
              isFine = arrival - (who.isAboard ? who.pickup : who.tried) - who.request.boardMin <= who.longest + SLACK
            }
            time = arrival + who.request.boardMin
            place = next
          }
          if (!isFine) continue
          const cost = time - end + WAIT_WEIGHT * (rider.tried - now)
          if (!best || cost < best.cost) best = { vehicle, stops: [...stops.slice(0, i), pickup, ...stops.slice(i, j), dropoff, ...stops.slice(j)], cost }
        }
      }
    }
    if (!best) {
      if (++refused > mostRefused) return null
      continue
    }
    const { vehicle, stops } = best
    const isMoving = vehicle.stops.length > 0
    let [place, time] = [vehicle.at, Math.max(vehicle.free, now)]
    stops.forEach((stop, k) => {
      const next = placeOf(stop)
      if (k || !isMoving) stop.arrival = time + between(place, next) * pace
      if (stop.isPickup) stop.rider.pickup = stop.arrival
      time = stop.arrival + stop.rider.request.boardMin
      place = next
    })
    vehicle.stops = stops
    rider.vehicle = fleet.indexOf(vehicle)
    riders.push(rider)
  }
  for (const vehicle of fleet) settle(vehicle, Infinity)
  return riders.map(({ request, vehicle, pickup, dropoff }) => ({ request, vehicle, pickup, dropoff }))
}

const NONE: DispatchFound = { vehicles: 0, served: 1, averageWait: 0, longestRide: 0 }
/** What a fleet can do on some days, each with its requests in the order of their times. */
export const servedBy = (vehicles: number, days: readonly (readonly Request[])[], rules: DispatchRules): DispatchFound => servedUntil(vehicles, days, rules, 1)!
/** Null once more than a share of the riders get no ride, on average over the days. */
function servedUntil(vehicles: number, all: readonly (readonly Request[])[], rules: DispatchRules, mostRefused: number): DispatchFound | null {
  const days = all.filter(({ length }) => length)
  let left = mostRefused * days.length
  const found: Omit<DispatchFound, 'vehicles'>[] = []
  for (const requests of days) {
    const riders = dispatchUntil(vehicles, requests, rules, left * requests.length + SLACK)
    if (!riders) return null
    left -= 1 - riders.length / requests.length
    found.push({
      served: riders.length / requests.length,
      averageWait: riders.reduce((sum, { pickup, request }) => sum + pickup - request.at, 0) / (riders.length || 1),
      longestRide: riders.reduce((most, { pickup, dropoff, request }) => Math.max(most, dropoff - pickup - request.boardMin), 0),
    })
  }
  const mean = (of: (day: (typeof found)[number]) => number) => found.reduce((sum, day) => sum + of(day), 0) / found.length
  return found.length ? { vehicles, served: mean(({ served }) => served), averageWait: mean(({ averageWait }) => averageWait), longestRide: Math.max(...found.map(({ longestRide }) => longestRide)) } : { ...NONE, vehicles }
}
/** The smallest fleet that keeps to the rules, with at least so many vehicles. Null when that would take over 60. */
export async function fleetFor(days: readonly (readonly Request[])[], rules: DispatchRules, pause: () => Promise<void> | void = () => {}, least = 1): Promise<DispatchFound | null> {
  if (!days.some((requests) => requests.length)) return NONE
  for (let vehicles = least; vehicles <= MOST_VEHICLES; vehicles++) {
    const found = servedUntil(vehicles, days, rules, 1 - rules.served)
    if (found && found.served >= rules.served && found.averageWait <= rules.averageWait) return found
    await pause()
  }
  return null
}
