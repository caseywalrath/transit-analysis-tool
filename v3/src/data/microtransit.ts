// Microtransit zones: who lives and works in each, the trips of a day, and the vehicles that a simulated day of service takes. The
// page works out hours and money from that. Runs in the worker.
import { areaSqMi } from '../engines/areas.ts'
import { joinAreas } from '../engines/clip.ts'
import { demandOf } from '../engines/demand.ts'
import { drawRequests, fleetFor, longestWaitOf, MOST_VEHICLES, randomFrom, servedBy, USUAL_RULES, type DispatchRules, type Place, type Request } from '../engines/dispatch.ts'
import { HEXAGON_ACRES, hexagonAt } from '../engines/hexagons.ts'
import { tripsOn, type ZoneDay, type ZoneDemand, type ZoneHours } from '../engines/microtransit.ts'
import { MI_PER_DEG } from '../engines/paths.ts'
import { blocksInside } from '../engines/people.ts'
import { DAY_TYPES, type DayType } from '../engines/schedule.ts'
import type { Run } from '../engines/serviceHours.ts'
import type { CensusAsked } from '../project/forecast.ts'
import { dayShown } from '../project/microtransit.ts'
import type { Id, LngLat, Microtransit, MicrotransitZone, Parts } from '../project/types.ts'
import { answering, tidyNumber } from './answering.ts'
import { boxesAround, gridOf, hexagonsOf } from './demand.ts'
import { cutHexagons } from './geography.ts'
import { livingNear, type LivingBlock } from './living.ts'
import type { Tools } from './near.ts'

/** What the vehicles of a zone can do and what its riders are promised. */
export interface ZoneRules { mph: number; seats: number; served: number; averageWait: number; boardMin: number; rideShare: number; rideExtra: number; leastVehicles: number }
type Promised = Pick<ZoneRules, 'averageWait' | 'leastVehicles'>
export interface MicrotransitQuestion {
  zones: { id: Id; parts: Parts; /** Only where it is inside. */ hub: LngLat | null; /** Where it runs in another way than the rest. */ own?: { hours: ZoneHours } & Promised }[]
  hours: ZoneHours
  demand: ZoneDemand
  rules: ZoneRules
  census: CensusAsked
}

/** Days that are simulated for each question. */
export const SEEDS = [1, 2, 3]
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
/** Draws the ends of trips in a zone. */
function endsIn(blocks: readonly LivingBlock[], hub: LngLat | null, hubShare: number, placed: (at: LngLat) => Place): (random: () => number) => Place {
  const drawn = drawing(blocks.map((block) => ({ place: placed(block.at), weight: weightOf(block) })), ({ weight }) => weight)
  const center = hub && placed(hub)
  return (random) => (center && random() < hubShare ? center : drawn(random).place)
}
/** Who lives or works in a zone, in an order that does not depend on how they were loaded. */
export const blocksOf = (parts: Parts, all: readonly LivingBlock[]): LivingBlock[] => blocksInside(parts, all).filter((block) => weightOf(block) > 0).sort((a, b) => (a.geoid < b.geoid ? -1 : 1))
/** How the vehicles of a zone run, and the trips of its simulated days. */
export function serviceOf(blocks: readonly LivingBlock[], hub: LngLat | null, hubShare: number, { mph, seats, served, averageWait, boardMin, rideShare, rideExtra }: ZoneRules, placed = planeAt(blocks[0]!.at)) {
  const ends = endsIn(blocks, hub, hubShare, placed)
  const start = randomFrom(START_SEED)
  const dispatching: DispatchRules = { ...USUAL_RULES, mph, seats, served, averageWait, longestWait: longestWaitOf(averageWait), starts: Array.from({ length: STARTS }, () => ends(start)) }
  const drawn = (trips: number, { from, to }: Run): Request[][] => SEEDS.map((seed) => { const random = randomFrom(seed); return drawRequests(Math.max(1, Math.round(trips)), from, to, random, () => ends(random), { boardMin, rideShare, rideExtra }) })
  return { dispatching, drawn }
}

export const microtransit = answering(async ({ zones: asked, hours, demand, rules, census }: MicrotransitQuestion, pause): Promise<Microtransit> => {
  const everywhere = asked.flatMap(({ parts }) => parts)
  const living = await livingNear(boxesAround(everywhere), census, pause)
  const daysOf = (own: ZoneHours) => DAY_TYPES.flatMap((day) => (own[day] ? [{ day, run: own[day] }] : []))
  const inZone = asked.map(({ parts }) => blocksOf(parts, living.blocks))
  const zones: MicrotransitZone[] = []
  for (const [i, { id, parts, hub, own: { hours: own = hours, ...promised } = {} }] of asked.entries()) {
    await pause()
    const blocks = inZone[i]!
    const figures = { id, parts, sqMi: tidyNumber(areaSqMi(joinAreas(parts))), residents: living.residentsOf(blocks), jobs: await living.jobsOf(blocks) }
    zones.push({ ...figures, ...(await servedIn(blocks, hub, daysOf(own), demand, { ...rules, ...promised }, pause)) })
  }
  const once = [...new Set(inZone.flat())]
  const sqMi = tidyNumber(areaSqMi(joinAreas(everywhere)))
  return {
    zones, sqMi, counts: { residents: living.residentsOf(once), jobs: await living.jobsOf(once) },
    // Two maps draw one line a little apart.
    ...(sqMi < zones.reduce((all, one) => all + one.sqMi, 0) * 0.999 && { overlap: true as const }),
    ...(await hexagonsFor(everywhere, living.blocks, once, inZone, zones, pause)),
  }
})

type Served = Pick<MicrotransitZone, 'cases' | 'waits'>
async function servedIn(blocks: readonly LivingBlock[], hub: LngLat | null, days: readonly { day: DayType; run: Run }[], demand: ZoneDemand, rules: ZoneRules, pause: Tools['pause']): Promise<Served> {
  const { leastVehicles } = rules
  const people = peopleIn(blocks)
  // Service that nobody uses still has its vehicles.
  const idle = ({ run }: { run: Run }): ZoneDay => ({ hours: (run.to - run.from) / 60, trips: 0, vehicles: leastVehicles, averageWait: 0 })
  if (!blocks.length) return { cases: demand.per1000.map(() => Object.fromEntries(days.map((one) => [one.day, idle(one)]))), waits: [] }
  const { dispatching, drawn } = serviceOf(blocks, hub, demand.hub, rules)
  const cases: Served['cases'] = []
  let waits: Served['waits'] = []
  for (const [at, per1000] of demand.per1000.entries()) {
    const own: Served['cases'][number] = {}
    for (const { day, run } of days) {
      const trips = tripsOn(people, per1000, day, run, demand)
      if (!(trips > 0)) { own[day] = idle({ run }); continue }
      const requests = drawn(trips, run)
      const found = await fleetFor(requests, dispatching, pause, leastVehicles)
      own[day] = { ...idle({ run }), trips: tidyNumber(trips), vehicles: found?.vehicles ?? null, averageWait: tidyNumber(found?.averageWait ?? 0) }
      // What one vehicle less or more would do, on the first type of day that has service.
      if (at !== TYPICAL || day !== days[0]!.day || !found) continue
      const sizes = [-1, 0, 1, 2].map((more) => found.vehicles + more).filter((vehicles) => vehicles >= 1 && vehicles <= MOST_VEHICLES)
      waits = sizes.map((vehicles) => { const one = vehicles === found.vehicles ? found : servedBy(vehicles, requests, dispatching); return { vehicles, averageWait: tidyNumber(one.averageWait), served: tidyNumber(one.served) } })
    }
    cases.push(own)
  }
  return { cases, waits }
}
export const TYPICAL = 1

/** Trips where they begin or end in the typical case, on the first type of day that any zone has service. A hub is left out, since it would hide the rest. */
async function hexagonsFor(everywhere: Parts, all: readonly LivingBlock[], inside: readonly LivingBlock[], inZone: readonly (readonly LivingBlock[])[], zones: readonly MicrotransitZone[], pause: Tools['pause']): Promise<Pick<Microtransit, 'grid' | 'hexagons' | 'cuts'>> {
  if (!inside.length) return { grid: [0, 0], hexagons: [] }
  const grid = gridOf(inside)
  const { blocksIn } = hexagonsOf(all, inside, grid)
  const trips = new Map<number, number>()
  const shown = dayShown({ zones: [...zones] })
  for (const [i, blocks] of inZone.entries()) {
    const each = (zones[i]!.cases[TYPICAL]![shown]?.trips ?? 0) / sum(blocks, weightOf)
    for (const block of blocks) { const id = hexagonAt(grid, block.at); trips.set(id, (trips.get(id) ?? 0) + weightOf(block) * each) }
  }
  const cuts = await cutHexagons(everywhere, grid, blocksIn.keys(), undefined, pause)
  const isInside = new Set(inside)
  const short = (value: number) => Number(value.toPrecision(5))
  // One that the edge cuts is as dense as all of it: a sliver with one building says nothing about a place.
  const hexagons = [...blocksIn].flatMap(([id, blocks]) => { const own = trips.get(id) ?? 0; return own > 0 ? [{ id, trips: short(own), perSqMi: short((own * sum(blocks, weightOf)) / sum(blocks.filter((block) => isInside.has(block)), weightOf) / (HEXAGON_ACRES / 640)) }] : [] })
  return { grid, hexagons: hexagons.sort((a, b) => b.trips - a.trips || a.id - b.id), ...(Object.keys(cuts).length > 0 && { cuts }) }
}
