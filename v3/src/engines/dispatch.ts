// How many vehicles an on-demand service has to have in service: riders ask, one after another, and each is given to the vehicle that
// it costs the least time, as long as nobody on board or waiting is kept longer than the limits. Minutes, and miles on a plane.
// docs/methods/demand-response-vehicles.md compares it with zones in operation.
import { DETOUR } from './paths.ts'

export type Place = readonly [number, number]
/** A ride may take `rideShare` times the direct ride and `rideExtra` minutes more. Getting on and getting off take `boardMin` each. */
export interface Request {
  at: number
  from: Place
  to: Place
  boardMin: number
  rideShare: number
  rideExtra: number
  shortDetours?: boolean
  /** Booked before the day, in place of a wait: picked up at most this many minutes before or after `at`, and never refused. */
  window?: number
}
// A planning limit on passenger inconvenience, subject to tighter agency rules.
export function rideLimit(direct: number, ride: Pick<Request, 'rideShare' | 'rideExtra' | 'shortDetours'>): number {
  const allowed = direct * ride.rideShare + ride.rideExtra
  return ride.shortDetours ? Math.min(allowed, direct + Math.min(direct / 2, 5)) : allowed
}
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
  /** Last request time in minutes. Vehicles finish accepted rides. */
  close?: number
}
/** Wait and sharing are per rider. Extra vehicle-hours are per simulated day. The longest ride is that of all of them. `booked` is for the trips that were, and the rest for the others. */
export interface DispatchFound { extraHours?: number; vehicles: number; served: number; averageWait: number; longestRide: number; /** The share of the riders who had someone else on board for some of the way. */ shared: number; booked?: { averageRide: number; longestRide: number } }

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
type Hour = ReturnType<typeof hoursWithin>[number]
function oneOf(hours: readonly Hour[], all: number, random: () => number): Hour {
  let left = random() * all
  let i = 0
  while (i < hours.length - 1 && left > hours[i]!.weight) left -= hours[i++]!.weight
  return hours[i]!
}
/** The booked trips of a day in the order of their times. `trip` finds both ends of one, however near they are. */
export function drawBooked(count: number, from: number, to: number, random: () => number, trip: () => readonly [Place, Place], ride: Pick<Request, 'boardMin' | 'rideShare' | 'rideExtra'> & { window: number }): Request[] {
  const hours = hoursWithin(from, to)
  const all = hours.reduce((sum, { weight }) => sum + weight, 0)
  if (!all) return []
  return Array.from({ length: count }, (): Request => {
    const hour = oneOf(hours, all, random)
    const [start, end] = trip()
    return { at: hour.from + random() * (hour.to - hour.from), from: start, to: end, ...ride }
  }).sort((a, b) => a.at - b.at)
}
/** The trips of a day in the order of their times. `trip` finds both ends of one. */
export function drawRequests(count: number, from: number, to: number, random: () => number, trip: (lastTry: boolean) => readonly [Place, Place], ride: Pick<Request, 'boardMin' | 'rideShare' | 'rideExtra' | 'shortDetours'> = USUAL_RIDE): Request[] {
  const hours = hoursWithin(from, to)
  const all = hours.reduce((sum, { weight }) => sum + weight, 0)
  if (!all) return []
  const found: Request[] = []
  for (let tries = 1; found.length < count; tries++) {
    const hour = oneOf(hours, all, random)
    const [start, end] = trip(tries === MOST_TRIES)
    if (between(start, end) < WALKED_MI && tries < MOST_TRIES) continue
    tries = 0
    found.push({ at: hour.from + random() * (hour.to - hour.from), from: start, to: end, ...ride })
  }
  return found.sort((a, b) => a.at - b.at)
}

/** Who got a ride, and when a vehicle got to them and to where they were going. */
export interface Ridden { request: Request; vehicle: number; pickup: number; dropoff: number }
interface Rider extends Ridden { earliest: number; latest: number; longest: number; isAboard: boolean; /** The pickup in the order that is being tried. */ tried: number }
interface Stop { rider: Rider; isPickup: boolean; arrival: number }
interface Vehicle { at: Place; free: number; aboard: number; stops: Stop[] }
/** Rounding must not break a limit that is kept exactly. */
const SLACK = 1e-6
/** A minute that the new rider waits counts as much as this many minutes of driving. */
const WAIT_WEIGHT = 0.3

type FleetRules = Omit<DispatchRules, 'averageWait' | 'served'>
/** One day with a given fleet. Whoever is not in the answer got no ride. Those that are booked are given to vehicles before the day starts. */
export const dispatch = (vehicles: number, requests: readonly Request[], rules: FleetRules): Ridden[] => dispatchUntil(vehicles, requests, rules, Infinity)!
/** Null as soon as more than some got no ride, or one who booked, so that a fleet that is far too small takes no time. */
function dispatchUntil(vehicles: number, all: readonly Request[], { mph, detour, seats, longestWait, starts }: FleetRules, mostRefused: number): Ridden[] | null {
  const pace = (60 / mph) * detour
  const fleet = Array.from({ length: vehicles }, (_, i): Vehicle => ({ at: starts[i % starts.length]!, free: 0, aboard: 0, stops: [] }))
  const placeOf = ({ rider: { request }, isPickup }: Stop) => (isPickup ? request.from : request.to)
  const riders: Rider[] = []
  const booked = all.filter(({ window }) => window !== undefined)
  const requests = booked.length ? [...booked, ...all.filter(({ window }) => window === undefined)] : all
  let refused = 0
  /** A vehicle on its way to a stop does not turn around. One that waits for the time of a booked trip can do something else first. */
  const isMoving = ({ stops: [first], at, free }: Vehicle, now: number) => !!first && !(first.isPickup && first.rider.request.window !== undefined && Math.max(free, now) + between(at, placeOf(first)) * pace < first.arrival - SLACK)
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
  /** Minutes that a vehicle waits for booked trips, up to and with each stop. */
  const idleOf = ({ at, stops }: Vehicle, begin: number) => {
    let [place, time, idle] = [at, begin, 0]
    return stops.map((stop) => {
      if (stop.isPickup && stop.rider.request.window !== undefined) idle += Math.max(0, stop.arrival - time - between(place, placeOf(stop)) * pace)
      time = stop.arrival + stop.rider.request.boardMin
      place = placeOf(stop)
      return idle
    })
  }
  /** The last moment that a stop can be made. */
  const limitOf = ({ rider: { isAboard, pickup, latest, longest, request: { boardMin } }, isPickup }: Stop) => (isPickup ? latest : (isAboard ? pickup : latest) + boardMin + longest)
  for (const request of requests) {
    const { window } = request
    const now = window === undefined ? request.at : 0
    const [earliest, latest] = window === undefined ? [-Infinity, now + longestWait] : [request.at - window, request.at + window]
    const rider: Rider = { request, earliest, latest, longest: rideLimit(between(request.from, request.to) * pace, request), vehicle: -1, pickup: 0, dropoff: 0, isAboard: false, tried: 0 }
    const [pickup, dropoff]: [Stop, Stop] = [{ rider, isPickup: true, arrival: 0 }, { rider, isPickup: false, arrival: 0 }]
    let best: { vehicle: Vehicle; stops: Stop[]; cost: number } | null = null
    for (const vehicle of fleet) {
      settle(vehicle, now)
      const { stops } = vehicle
      const begin = Math.max(vehicle.free, now)
      const last = stops.at(-1)
      const idles = idleOf(vehicle, begin)
      const end = last ? last.arrival + last.rider.request.boardMin - idles.at(-1)! : begin
      const first = isMoving(vehicle, now) ? 1 : 0
      // Nobody is picked up before a stop that has to be over by then.
      let soonest = first
      if (window !== undefined) for (let k = stops.length - 1; k >= first && soonest === first; k--) if (limitOf(stops[k]!) < earliest - SLACK) soonest = k + 1
      let boarded = vehicle.aboard
      for (let i = 0; i <= stops.length; i++) {
        // After a stop that is later than the rider can wait, or can be on the way, nothing fits.
        const before = stops[i - 1]
        if (before && i > first && before.arrival > latest + SLACK) break
        if (before) boarded += before.isPickup ? 1 : -1
        if (before?.isPickup) before.rider.tried = before.arrival
        if (i < soonest) continue
        for (let j = i; j <= stops.length; j++) {
          if (j > i && stops[j - 1]!.arrival > latest + request.boardMin + rider.longest + SLACK) break
          // Nothing changes for the stops before.
          let [place, time, idle, aboard, isFine] = before ? [placeOf(before), before.arrival + before.rider.request.boardMin, idles[i - 1]!, boarded, true] : [vehicle.at, begin, 0, boarded, true]
          let cost: number | null = null
          for (let k = i; k < stops.length + 2 && isFine; k++) {
            const stop = k < i ? stops[k]! : k === i ? pickup : k <= j ? stops[k - 1]! : k === j + 1 ? dropoff : stops[k - 2]!
            const next = placeOf(stop)
            let arrival = time + between(place, next) * pace
            const { rider: who } = stop
            if (stop.isPickup) {
              if (arrival < who.earliest) { idle += who.earliest - arrival; arrival = who.earliest }
              who.tried = arrival
              isFine = arrival <= who.latest + SLACK && ++aboard <= seats
            } else {
              aboard--
              isFine = arrival - (who.isAboard ? who.pickup : who.tried) - who.request.boardMin <= who.longest + SLACK
            }
            // Nor for those after one that is as early as before.
            if (isFine && k > j + 1 && arrival <= stop.arrival) { cost = idles[k - 2]! - idle; break }
            time = arrival + who.request.boardMin
            place = next
          }
          if (!isFine) continue
          cost = (cost ?? time - idle - end) + WAIT_WEIGHT * (rider.tried - now)
          if (!best || cost < best.cost) best = { vehicle, stops: [...stops.slice(0, i), pickup, ...stops.slice(i, j), dropoff, ...stops.slice(j)], cost }
        }
      }
    }
    if (!best) {
      if (window !== undefined || ++refused > mostRefused) return null
      continue
    }
    const { vehicle, stops } = best
    const wasMoving = isMoving(vehicle, now)
    let [place, time] = [vehicle.at, Math.max(vehicle.free, now)]
    stops.forEach((stop, k) => {
      const next = placeOf(stop)
      if (k || !wasMoving) stop.arrival = Math.max(time + between(place, next) * pace, stop.isPickup ? stop.rider.earliest : -Infinity)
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

/** How many of some riders are on board together with anyone else at some time. */
export function sharing(all: readonly Ridden[], isMeant: (one: Ridden) => boolean = () => true): number {
  let count = 0
  const byVehicle = new Map<number, Ridden[]>()
  for (const one of all) { const own = byVehicle.get(one.vehicle); if (own) own.push(one); else byVehicle.set(one.vehicle, [one]) }
  for (const own of byVehicle.values()) {
    own.sort((a, b) => a.pickup - b.pickup)
    let latest = -Infinity
    own.forEach((one, i) => {
      // Someone from before is still there, or someone gets on before this one gets off.
      if ((latest > one.pickup + SLACK || (own[i + 1]?.pickup ?? Infinity) < one.dropoff - SLACK) && isMeant(one)) count++
      latest = Math.max(latest, one.dropoff)
    })
  }
  return count
}

const NONE: DispatchFound = { vehicles: 0, served: 1, averageWait: 0, longestRide: 0, shared: 0 }
/** What a fleet can do on some days, each with its requests in the order of their times. */
export const servedBy = (vehicles: number, days: readonly (readonly Request[])[], rules: DispatchRules): DispatchFound => servedUntil(vehicles, days, rules, 1)!
/** Null once more than a share of the riders get no ride, on average over the days. */
function servedUntil(vehicles: number, all: readonly (readonly Request[])[], rules: DispatchRules, mostRefused: number): DispatchFound | null {
  const days = all.filter(({ length }) => length)
  let left = mostRefused * days.length
  const found: (Omit<DispatchFound, 'vehicles'> & { carried: number })[] = []
  const rideOf = ({ pickup, dropoff, request }: Ridden) => dropoff - pickup - request.boardMin
  const longest = (some: readonly Ridden[]) => some.reduce((most, one) => Math.max(most, rideOf(one)), 0)
  for (const requests of days) {
    const asked = requests.filter(({ window }) => window === undefined).length
    const all = dispatchUntil(vehicles, requests, rules, left * asked + SLACK)
    if (!all) return null
    const [riders, booked] = [all.filter(({ request }) => request.window === undefined), all.filter(({ request }) => request.window !== undefined)]
    const served = asked ? riders.length / asked : 1
    left -= 1 - served
    // The last drop-off on each vehicle ends its paid time, including the final unloading.
    const after = new Map<number, number>()
    if (rules.close !== undefined) for (const { vehicle, dropoff, request } of all) {
      const minutes = dropoff + request.boardMin - rules.close
      if (minutes > (after.get(vehicle) ?? 0)) after.set(vehicle, minutes)
    }
    found.push({
      carried: riders.length, extraHours: [...after.values()].reduce((sum, minutes) => sum + minutes, 0) / 60,
      served, averageWait: riders.reduce((sum, { pickup, request }) => sum + pickup - request.at, 0) / (riders.length || 1), longestRide: longest(riders),
      shared: sharing(all, ({ request }) => request.window === undefined) / (riders.length || 1),
      ...(booked.length && { booked: { averageRide: booked.reduce((sum, one) => sum + rideOf(one), 0) / booked.length, longestRide: longest(booked) } }),
    })
  }
  const withBooked = found.flatMap(({ booked }) => booked ?? [])
  if (!found.length) return { ...NONE, vehicles }
  const sum = (of: (day: (typeof found)[number]) => number) => found.reduce((total, day) => total + of(day), 0)
  const carried = sum((one) => one.carried)
  const perRider = (key: 'averageWait' | 'shared') => sum((one) => one.carried * one[key]) / (carried || 1)
  const extraHours = sum((one) => one.extraHours ?? 0) / found.length
  return {
    vehicles, served: sum(({ served }) => served) / found.length, averageWait: perRider('averageWait'), longestRide: Math.max(...found.map(({ longestRide }) => longestRide)), shared: perRider('shared'),
    ...(extraHours > 0 && { extraHours }),
    ...(withBooked.length && { booked: { averageRide: withBooked.reduce((sum, { averageRide }) => sum + averageRide, 0) / withBooked.length, longestRide: Math.max(...withBooked.map(({ longestRide }) => longestRide)) } }),
  }
}
/** The smallest fleet that keeps to the rules and serves every booked trip, with at least so many vehicles. Null when that would take over 60. */
export async function fleetFor(days: readonly (readonly Request[])[], rules: DispatchRules, pause: () => Promise<void> | void = () => {}, least = 1): Promise<DispatchFound | null> {
  if (!days.some((requests) => requests.length)) return NONE
  for (let vehicles = least; vehicles <= MOST_VEHICLES; vehicles++) {
    const found = servedUntil(vehicles, days, rules, 1 - rules.served)
    if (found && found.served >= rules.served && found.averageWait <= rules.averageWait) return found
    await pause()
  }
  return null
}
