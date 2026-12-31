// Microtransit zones: who lives and works in each, the trips of a day, and the vehicles that a simulated day of service takes. The
// page works out hours and money from that. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { demandOf } from '../engines/demand.ts'
import { dispatch, drawRequests, fleetFor, longestWaitOf, MOST_VEHICLES, randomFrom, servedBy, USUAL_RULES, type DispatchRules, type Place, type Request } from '../engines/dispatch.ts'
import { HEXAGON_ACRES, hexagonAt } from '../engines/hexagons.ts'
import type { Cases } from '../engines/paratransit.ts'
import { POINT_WALK_MI, tripsOn, type TripPattern, type ZoneDay, type ZoneDemand, type ZoneHours } from '../engines/microtransit.ts'
import { distMi, MI_PER_DEG } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import type { Run } from '../engines/serviceHours.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { dayShown } from '../project/microtransit.ts'
import type { Id, LngLat, Microtransit, MicrotransitZone, Parts } from '../project/types.ts'
import { answering, CannotAnswer, tidyNumber } from './answering.ts'
import { boxesAround, gridOf, hexagonsOf } from './demand.ts'
import { cutHexagons } from './geography.ts'
import { livingNear, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'

/** What the vehicles of a zone can do and what its riders are promised. */
export interface ZoneRules { shortDetours?: boolean; mph: number; seats: number; served: number; averageWait: number; boardMin: number; rideShare: number; rideExtra: number; leastVehicles: number; /** When someone chose how many are in service, whatever the wait. */ vehicles?: number }
type Promised = Pick<ZoneRules, 'shortDetours' | 'averageWait' | 'leastVehicles' | 'vehicles' | 'seats'>
/** Where the trips of a zone go. */
export interface ZoneTrips { pattern: TripPattern; /** Hubs or set points, in or near the zone. */ places: LngLat[]; /** In place of the usual rates. */ per1000?: Cases }
export interface MicrotransitQuestion {
  zones: { id: Id; parts: Parts; trips: ZoneTrips; /** Where it runs in another way than the rest. */ own?: { hours: ZoneHours } & Promised }[]
  hours: ZoneHours
  demand: ZoneDemand
  rules: ZoneRules
  census: CensusAsked
}

// More days reduce sampling noise in small fleets. Limit work on busy days and reserve seed 9 for vehicle starts.
const DAY_SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 10, 11]
export function seedsFor(requests: number): number[] {
  const count = Math.round(requests)
  return DAY_SEEDS.slice(0, count < 500 ? 10 : count <= 1000 ? 7 : count <= 2000 ? 5 : 3)
}
/** Another one for where vehicles start, so that they do not start where the first riders are. */
const START_SEED = 9
const STARTS = 9
const weightOf = ({ riders, jobs }: LivingBlock) => demandOf(riders, jobs)
const sum = (blocks: readonly LivingBlock[], of: (block: LivingBlock) => number) => blocks.reduce((all, block) => all + of(block), 0)
/** Whom the trip rate is for. */
export const peopleIn = (blocks: readonly LivingBlock[]): number => sum(blocks, ({ residents, jobs }) => residents + jobs)

/** On a plane in miles around some place. */
export function planeAt([lng0, lat0]: LngLat): (at: LngLat) => Place {
  const wide = MI_PER_DEG * Math.cos((lat0 * Math.PI) / 180)
  return ([lng, lat]) => [(lng - lng0) * wide, (lat - lat0) * MI_PER_DEG]
}
/** The way back from it. */
function placeBack([lng0, lat0]: LngLat): (place: Place) => LngLat {
  const wide = MI_PER_DEG * Math.cos((lat0 * Math.PI) / 180)
  return ([x, y]) => [lng0 + x / wide, lat0 + y / MI_PER_DEG]
}
/** Draws one of some things, each as often as its weight says. */
export function drawing<One>(some: readonly One[], weight: (one: One) => number): (random: () => number) => One {
  let all = 0
  const upTo = some.map((one) => (all += weight(one)))
  return (random) => {
    const at = random() * all
    let [low, high] = [0, upTo.length - 1]
    while (low < high) { const middle = (low + high) >> 1; if (upTo[middle]! > at) high = middle; else low = middle + 1 }
    return some[low]!
  }
}
/** The set point that is nearest to a block, if people there would walk to it. */
function pointFor({ at }: LivingBlock, places: readonly LngLat[]): LngLat | null {
  let [best, least]: [LngLat | null, number] = [null, POINT_WALK_MI]
  for (const place of places) { const far = distMi(at, place); if (far <= least) [best, least] = [place, far] }
  return best
}
/** Those who can use the zone: everyone in it, or whoever is within a walk of a set point. */
export const ridersIn = (blocks: readonly LivingBlock[], { pattern, places }: ZoneTrips): readonly LivingBlock[] => (pattern === 'points' ? blocks.filter((block) => pointFor(block, places)) : blocks)
/** Draws the two ends of trips in a zone. `end` is where one of them may be. */
function tripsIn(blocks: readonly LivingBlock[], { pattern, places }: ZoneTrips, hubShare: number, placed: (at: LngLat) => Place): { end: (random: () => number) => Place; trip: (random: () => number, lastTry: boolean) => [Place, Place] } {
  const options = blocks.map((block) => ({ place: placed(pattern === 'points' ? pointFor(block, places)! : block.at), weight: weightOf(block) }))
  const drawn = drawing(options, ({ weight }) => weight)
  const hubs = pattern === 'points' ? [] : places.map(placed)
  // One hub is as likely as another.
  const hub = (random: () => number) => (hubs.length > 1 ? hubs[Math.floor(random() * hubs.length)]! : hubs[0]!)
  const end = (random: () => number) => (hubs.length && random() < (pattern === 'hubs' ? 0.5 : hubShare) ? hub(random) : drawn(random).place)
  // The sampler can relax its minimum distance for short trips. Even then the ends must differ.
  const local = options.filter(({ weight }) => weight > 0).map(({ place }) => place)
  const available = pattern === 'anywhere' && hubs.length && hubShare > 0 ? (hubShare >= 1 ? hubs : local.concat(hubs)) : local
  const origins = pattern === 'hubs' ? hubs : available
  const different = (a: Place, b: Place) => a[0] !== b[0] || a[1] !== b[1]
  const pair = (random: () => number): [Place, Place] => {
    if (pattern !== 'hubs') return [end(random), end(random)]
    const [at, other] = [hub(random), drawn(random).place]
    return random() < 0.5 ? [at, other] : [other, at]
  }
  const trip = (random: () => number, lastTry: boolean): [Place, Place] => {
    const [a, b] = pair(random)
    if (!lastTry || different(a, b)) return [a, b]
    // A coincident draw is common for set points. Keep the hub constraint when finding another end.
    const alternatives = available.filter((place) => different(a, place))
    const choices = alternatives.length ? alternatives : origins.filter((place) => different(a, place))
    if (!choices.length) throw new CannotAnswer('noTripPair')
    const other = choices[Math.floor(random() * choices.length)]!
    return random() < 0.5 ? [a, other] : [other, a]
  }
  return { end, trip }
}
/** Who lives or works in a zone, in an order that does not depend on how they were loaded. */
export const blocksOf = (parts: Parts, all: readonly LivingBlock[]): LivingBlock[] => blocksInside(parts, all).filter((block) => weightOf(block) > 0).sort((a, b) => (a.geoid < b.geoid ? -1 : 1))
/** How the vehicles of a zone run, and the trips of its simulated days, for those who can use it. */
export function serviceOf(blocks: readonly LivingBlock[], trips: ZoneTrips, hubShare: number, { mph, seats, served, averageWait, boardMin, rideShare, rideExtra, shortDetours = false }: ZoneRules, placed = planeAt(blocks[0]!.at)) {
  const { end, trip } = tripsIn(blocks, trips, hubShare, placed)
  const start = randomFrom(START_SEED)
  const dispatching: DispatchRules = { ...USUAL_RULES, mph, seats, served, averageWait, longestWait: longestWaitOf(averageWait), starts: Array.from({ length: STARTS }, () => end(start)) }
  const drawn = (count: number, { from, to }: Run, seeds = seedsFor(count)): Request[][] => seeds.map((seed) => { const random = randomFrom(seed); return drawRequests(Math.max(1, Math.round(count)), from, to, random, (lastTry) => trip(random, lastTry), { boardMin, rideShare, rideExtra, shortDetours }) })
  return { dispatching, drawn }
}

export const microtransit = answering(async ({ zones: asked, hours, demand, rules, census }: MicrotransitQuestion, pause): Promise<Microtransit> => {
  const everywhere = asked.flatMap(({ parts }) => parts)
  const living = await livingNear(boxesAround(everywhere), census, pause)
  const daysOf = (own: ZoneHours) => DAY_TYPES.flatMap((day) => (own[day] ? [{ day, run: own[day] }] : []))
  const inZone = asked.map(({ parts }) => blocksOf(parts, living.blocks))
  const riding = asked.map(({ trips }, i) => ridersIn(inZone[i]!, trips))
  const zones: MicrotransitZone[] = []
  for (const [i, { id, parts, trips, own }] of asked.entries()) {
    await pause()
    const blocks = inZone[i]!
    const figures = { id, parts, sqMi: tidyNumber(areaSqMi(joinAreas(parts))), residents: living.residentsOf(blocks), jobs: await living.jobsOf(blocks), ...(trips.pattern === 'points' && { near: tidyNumber(peopleIn(riding[i]!)) }) }
    // An override describes the entire fleet choice. Omitted vehicles mean a wait target.
    const fleet = own ? { ...rules, ...own, vehicles: own.vehicles } : rules
    zones.push({ ...figures, ...(await servedIn(riding[i]!, trips, daysOf(own?.hours ?? hours), demand, fleet, pause)) })
  }
  const once = [...new Set(inZone.flat())]
  const sqMi = tidyNumber(areaSqMi(joinAreas(everywhere)))
  return {
    zones, sqMi, counts: { residents: living.residentsOf(once), jobs: await living.jobsOf(once) },
    // Two maps draw one line a little apart.
    ...(sqMi < zones.reduce((all, one) => all + one.sqMi, 0) * 0.999 && { overlap: true as const }),
    ...(await hexagonsFor(everywhere, living.blocks, once, riding, zones, pause)),
  }
})

type Served = Pick<MicrotransitZone, 'cases' | 'waits'>
async function servedIn(blocks: readonly LivingBlock[], trips: ZoneTrips, days: readonly { day: DayType; run: Run }[], demand: ZoneDemand, rules: ZoneRules, pause: Tools['pause']): Promise<Served> {
  const { leastVehicles, vehicles: given } = rules
  const rates = trips.per1000 ?? demand.per1000
  const people = peopleIn(blocks)
  // Service that nobody uses still has its vehicles.
  const idle = ({ run }: { run: Run }): ZoneDay => ({ hours: (run.to - run.from) / 60, trips: 0, vehicles: given ?? leastVehicles, averageWait: 0, ...(given && { served: 1 }) })
  if (!blocks.length) return { cases: rates.map(() => Object.fromEntries(days.map((one) => [one.day, idle(one)]))), waits: [] }
  const { dispatching, drawn } = serviceOf(blocks, trips, demand.hub, rules)
  const cases: Served['cases'] = []
  let waits: Served['waits'] = []
  for (const [at, per1000] of rates.entries()) {
    const own: Served['cases'][number] = {}
    for (const { day, run } of days) {
      const count = tripsOn(people, per1000, day, run, demand)
      if (!(count > 0)) { own[day] = idle({ run }); continue }
      const requests = drawn(count, run)
      const timed = { ...dispatching, close: run.to }
      const found = given ? servedBy(given, requests, timed) : await fleetFor(requests, timed, pause, leastVehicles)
      own[day] = { ...idle({ run }), trips: tidyNumber(count), simulated: requests.length, vehicles: found?.vehicles ?? null, averageWait: tidyNumber(found?.averageWait ?? 0), ...(found && { shared: tidyNumber(found.shared), ...(given ? { served: tidyNumber(found.served) } : { completion: tidyNumber(found.served) }), ...(found.extraHours && { extraHours: tidyNumber(found.extraHours) }) }) }
      // What one vehicle less or more would do, on the first type of day that has service.
      if (at !== TYPICAL || day !== days[0]!.day || !found) continue
      const sizes = [-1, 0, 1, 2].map((more) => found.vehicles + more).filter((vehicles) => vehicles >= 1 && vehicles <= MOST_VEHICLES)
      waits = sizes.map((vehicles) => { const one = vehicles === found.vehicles ? found : servedBy(vehicles, requests, timed); return { vehicles, averageWait: tidyNumber(one.averageWait), served: tidyNumber(one.served), ...(one.extraHours && { extraHours: tidyNumber(one.extraHours) }) } })
    }
    cases.push(own)
  }
  return { cases, waits }
}
export const TYPICAL = 1

/** Trips where they begin or end in the typical case, on the first type of day that any zone has service. Hubs and set points are left out, since they would hide the rest: trips are where people live and work. */
async function hexagonsFor(everywhere: Parts, all: readonly LivingBlock[], inside: readonly LivingBlock[], riding: readonly (readonly LivingBlock[])[], zones: readonly MicrotransitZone[], pause: Tools['pause']): Promise<Pick<Microtransit, 'grid' | 'hexagons' | 'cuts'>> {
  if (!inside.length) return { grid: [0, 0], hexagons: [] }
  const grid = gridOf(inside)
  const { blocksIn } = hexagonsOf(all, inside, grid)
  const trips = new Map<number, number>()
  const shown = dayShown({ zones: [...zones] })
  for (const [i, blocks] of riding.entries()) {
    const each = (zones[i]!.cases[TYPICAL]![shown]?.trips ?? 0) / (sum(blocks, weightOf) || 1)
    for (const block of blocks) { const id = hexagonAt(grid, block.at); trips.set(id, (trips.get(id) ?? 0) + weightOf(block) * each) }
  }
  const cuts = await cutHexagons(everywhere, grid, blocksIn.keys(), undefined, pause)
  const isInside = new Set(inside)
  const short = (value: number) => Number(value.toPrecision(5))
  // One that the edge cuts is as dense as all of it: a sliver with one building says nothing about a place.
  const hexagons = [...blocksIn].flatMap(([id, blocks]) => { const own = trips.get(id) ?? 0; return own > 0 ? [{ id, trips: short(own), perSqMi: short((own * sum(blocks, weightOf)) / sum(blocks.filter((block) => isInside.has(block)), weightOf) / (HEXAGON_ACRES / 640)) }] : [] })
  return { grid, hexagons: hexagons.sort((a, b) => b.trips - a.trips || a.id - b.id), ...(Object.keys(cuts).length > 0 && { cuts }) }
}

/** One trip of a simulated day, in minutes after midnight. */
export interface SimulatedTrip { from: LngLat; to: LngLat; at: number; pickup: number; dropoff: number }
export interface SimulatedDay { day: DayType; from: number; to: number; trips: SimulatedTrip[] }
/** The first of the simulated days in the typical case, with the vehicles that the answer found. Those who got no ride are not in it. */
export const simulatedDay = answering(async ({ day, vehicles, ...question }: MicrotransitQuestion & { day: DayType; /** For each zone. */ vehicles: (number | null)[] }, pause): Promise<SimulatedDay> => {
  const { zones, hours, demand, rules, census } = question
  const living = await livingNear(boxesAround(zones.flatMap(({ parts }) => parts)), census, pause)
  const found: SimulatedTrip[] = []
  const runs: Run[] = []
  for (const [i, { parts, trips, own: { hours: own = hours, ...promised } = {} }] of zones.entries()) {
    await pause()
    const blocks = ridersIn(blocksOf(parts, living.blocks), trips)
    const run = own[day]
    if (!run) continue
    runs.push(run)
    const count = tripsOn(peopleIn(blocks), (trips.per1000 ?? demand.per1000)[TYPICAL], day, run, demand)
    if (!blocks.length || !(count > 0) || !vehicles[i]) continue
    const base = blocks[0]!.at
    const { dispatching, drawn } = serviceOf(blocks, trips, demand.hub, { ...rules, ...promised }, planeAt(base))
    const back = placeBack(base)
    for (const { request, pickup, dropoff } of dispatch(vehicles[i], drawn(count, run, [DAY_SEEDS[0]!])[0]!, dispatching)) found.push({ from: back(request.from), to: back(request.to), at: request.at, pickup, dropoff })
  }
  return { day, from: Math.min(...runs.map(({ from }) => from)), to: Math.max(...runs.map(({ to }) => to)), trips: found.sort((a, b) => a.pickup - b.pickup) }
})
