// A microtransit zone whose vehicles also take the ADA trips inside it: how many trips that is, and the vehicles that the zone needs
// with and without them. The page works out hours and money from that. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas, sharedBy } from '../engines/clip.ts'
import { ADA_DAYS, adaDayOf, adaWithin, insideShare, type AdaRules, type TripEnd } from '../engines/commingling.ts'
import { drawBooked, fleetFor, randomFrom, servedBy, type DispatchFound, type Place, type Request } from '../engines/dispatch.ts'
import { tripsOn, type ZoneDemand, type ZoneHours } from '../engines/microtransit.ts'
import { DETOUR } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import type { Run } from '../engines/serviceHours.ts'
import type { CensusAsked } from '../project/forecast.ts'
import type { Commingling, ComminglingDay, Id, LngLat, Parts } from '../project/types.ts'
import { requiredArea, type AdaQuestion } from './adaArea.ts'
import { answering, tidyNumber } from './answering.ts'
import { boxesAround, grownBox } from './demand.ts'
import { livingNear, type LivingBlock } from './living.ts'
import { blocksOf, drawing, peopleIn, planeAt, ridersIn, seedsFor, serviceOf, TYPICAL, type ZoneRules, type ZoneTrips } from './microtransit.ts'
import { leftOutOf } from './paratransit.ts'
import { walkingIn } from './tripEnds.ts'

export interface ComminglingQuestion {
  zone: { id: Id; parts: Parts; trips: ZoneTrips }
  hours: ZoneHours
  demand: ZoneDemand
  rules: ZoneRules
  census: CensusAsked
  /** Where paratransit is required today. Null without a transit route. */
  ada: AdaQuestion | null
  adaRules: AdaRules
  /** Of all of the agency on a weekday. Null when it is not known. */
  perWeekday: number | null
  /** ADA trips inside the zone in its hours of a weekday, when someone knows them. */
  typed: number | null
}

type Fleet = Pick<DispatchFound, 'vehicles' | 'averageWait' | 'booked' | 'extraHours'>
/** Other draws than those of the zone's own trips, which are then the same with and without ADA trips. */
const ADA_SEED = 100
/** Homes and jobs are put together in squares, as small as this many allow. */
const MOST_SQUARES = 500
const SMALLEST_MI = 0.5

/** Trip ends by street, since that is how long trips are counted. Those inside of the zone stay apart. */
function squaresOf(blocks: readonly LivingBlock[], placed: (at: LngLat) => Place, isInside: (block: LivingBlock) => boolean, weights: readonly ((block: LivingBlock) => number)[]): TripEnd[][] {
  for (let size = SMALLEST_MI; ; size *= 1.5) {
    const squares = weights.map((weight) => {
      const found = new Map<string, { x: number; y: number; weight: number; isInside: boolean }>()
      for (const block of blocks) {
        const own = weight(block)
        if (!(own > 0)) continue
        const [x, y] = placed(block.at).map((miles) => miles * DETOUR) as [number, number]
        const inside = isInside(block)
        const key = `${Math.floor(x / size)},${Math.floor(y / size)},${inside}`
        const one = found.get(key) ?? { x: 0, y: 0, weight: 0, isInside: inside }
        found.set(key, { x: one.x + own * x, y: one.y + own * y, weight: one.weight + own, isInside: inside })
      }
      return [...found.values()].map(({ x, y, weight: all, isInside: inside }): TripEnd => ({ at: [x / all, y / all], weight: all, isInside: inside }))
    })
    if (squares.every(({ length }) => length <= MOST_SQUARES)) return squares
  }
}

export const commingling = answering(async ({ zone: { id, parts, trips: going }, hours, demand, rules, census, ada, adaRules, perWeekday, typed }: ComminglingQuestion, pause): Promise<Commingling> => {
  const required = ada ? await requiredArea(ada, pause) : null
  const total = required?.total ?? []
  const living = await livingNear([...boxesAround(parts), ...(required?.boxes ?? []).map((box) => grownBox(box, 0.1))], census, pause)
  const blocks = blocksOf(parts, living.blocks)
  await pause()
  const sqMi = areaSqMi(joinAreas(parts))
  const counts = { residents: living.residentsOf(blocks), jobs: await living.jobsOf(blocks) }
  const run = DAY_TYPES.flatMap((day) => (hours[day] ? [{ day, run: hours[day] }] : []))
  // Trips that someone counted are in all of the hours that they were counted in, also outside of a usual day.
  const adaHours = (own: Run) => (typed === null ? adaDayOf(own) : own)
  const weekday = hours.weekday ? adaWithin(adaHours(hours.weekday)) : 1

  // Both ends of an ADA trip are where paratransit is required. When someone counted the trips, that is not needed to know them.
  const served = blocksInside(total, living.blocks)
  const { hasRates, walking } = await walkingIn([...new Set([...served, ...blocks])], census.year)
  const inZone = new Set(blocks)
  const placed = planeAt(blocks[0]?.at ?? parts[0]![0]![0]!)
  const [homes, jobs] = squaresOf(served, placed, (block) => inZone.has(block), [walking, (block) => block.jobs])
  await pause()
  const { share, falloff } = insideShare(homes!, jobs!.length ? jobs! : homes!, adaRules.averageMi)
  const estimated = perWeekday === null ? null : tidyNumber(perWeekday * share * weekday)
  /** In all of a weekday. */
  const adaTrips = typed === null ? (perWeekday ?? 0) * share : weekday > 0 ? typed / weekday : 0

  const both = served.filter((block) => inZone.has(block))
  const trip = blocks.length ? tripIn(both.length ? both : blocks, walking, falloff, placed) : null
  const days: Commingling['days'] = {}
  for (const { day, run: own } of run) days[day] = await dayOf(day, own)
  return {
    zone: { id, parts, sqMi: tidyNumber(sqMi), ...counts }, counts, days, estimated, inside: tidyNumber(share),
    required: sqMi > 0 && total.length ? Math.min(1, tidyNumber(areaSqMi(sharedBy(parts, total)) / sqMi)) : 0,
    ...leftOutOf(required ? [required] : []), ...(!hasRates && { byResidents: true as const }),
  }

  async function dayOf(day: DayType, own: Run): Promise<ComminglingDay> {
    const riding = ridersIn(blocks, going)
    const trips = tripsOn(peopleIn(riding), (going.per1000 ?? demand.per1000)[TYPICAL], day, own, demand)
    // As many on another day as the whole country has, in the hours that the zone runs then.
    const adaHere = trip ? adaTrips * ADA_DAYS[day] * adaWithin(adaHours(own)) : 0
    const found = { hours: (own.to - own.from) / 60, trips: tidyNumber(trips), adaTrips: tidyNumber(adaHere) }
    const { vehicles: given } = rules
    const idle: Fleet = { vehicles: given ?? rules.leastVehicles, averageWait: 0 }
    if (!blocks.length) return { ...found, apart: idle, shared: idle }
    const { dispatching: base, drawn } = serviceOf(riding.length ? riding : blocks, riding.length ? going : { ...going, pattern: 'anywhere' }, demand.hub, rules, placed)
    const dispatching = { ...base, close: own.to }
    // Compare identical days on both sides, sizing the sample for the larger workload.
    const count = (n: number) => n > 0 ? Math.max(1, Math.round(n)) : 0
    const seeds = seedsFor(count(trips) + count(adaHere))
    const requests = trips > 0 ? drawn(trips, own, seeds) : seeds.map((): Request[] => [])
    const alone = given && trips > 0 ? servedBy(given, requests, dispatching) : null
    const apart: Fleet | null = alone ?? (trips > 0 ? await fleetFor(requests, dispatching, pause, rules.leastVehicles) : idle)
    // With a given number of vehicles, ADA trips may not make the zone's own service worse than those give it.
    const kept = alone ? { ...dispatching, served: Math.min(dispatching.served, alone.served), averageWait: Math.max(dispatching.averageWait, alone.averageWait) } : dispatching
    const { averageMi: _, ...ride } = adaRules
    const { from, to } = adaHours(own)
    const booked = adaHere > 0 ? seeds.map((seed) => { const random = randomFrom(ADA_SEED + seed); return drawBooked(Math.max(1, Math.round(adaHere)), from, to, random, () => trip!(random), ride) }) : null
    // More trips never take fewer vehicles.
    const shared: Fleet | null = apart && booked ? await fleetFor(requests.map((some, i) => [...some, ...booked[i]!].sort((a, b) => a.at - b.at)), kept, pause, apart.vehicles) : apart
    const short = (one: Fleet | null) => ({ vehicles: one?.vehicles ?? null, averageWait: tidyNumber(one?.averageWait ?? 0), ...(one?.extraHours && { extraHours: tidyNumber(one.extraHours) }) })
    const rides = shared?.booked
    return { ...found, ...((trips > 0 || adaHere > 0) && { simulated: seeds.length }), apart: short(apart), shared: { ...short(shared), ...(rides && { averageRide: tidyNumber(rides.averageRide), longestRide: tidyNumber(rides.longestRide) }) } }
  }
})

/** Draws ADA trips inside a zone: from a home to a job, fewer the farther it is, or the way back. */
function tripIn(blocks: readonly LivingBlock[], walking: (block: LivingBlock) => number, falloff: number, placed: (at: LngLat) => Place): (random: () => number) => [Place, Place] {
  const some = blocks.map((block) => ({ place: placed(block.at), walking: walking(block), residents: block.residents, jobs: block.jobs }))
  const hasAny = (of: (one: (typeof some)[number]) => number) => some.some((one) => of(one) > 0)
  const home = drawing(some, hasAny((one) => one.walking) ? (one) => one.walking : (one) => one.residents + one.jobs)
  const job = drawing(some, hasAny((one) => one.jobs) ? (one) => one.jobs : (one) => one.residents)
  return (random) => {
    const from = home(random).place
    let to = job(random).place
    for (let tries = 0; tries < 50 && random() > Math.exp(-falloff * DETOUR * Math.hypot(to[0] - from[0], to[1] - from[1])); tries++) to = job(random).place
    return random() < 0.5 ? [from, to] : [to, from]
  }
}
