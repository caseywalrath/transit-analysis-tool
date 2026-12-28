// How someone gets from the places of a Travelshed to one spot: the walk, the wait and each ride of a typical departure. It goes by
// the same timetable and rules as the Travelshed itself. Runs in the worker.
import { ridesOf, walksBetween } from '../engines/byTransit.ts'
import { buildNetwork, DRAWN, type Network, type NetworkTrip } from '../engines/gtfs/network.ts'
import { lookAhead, prepare, type Prepared, type Transfers } from '../engines/raptor.ts'
import { tripsOver, type Trip } from '../engines/trips.ts'
import { routeKey } from '../project/routes.ts'
import type { LngLat, Minutes, RouteKey, StopKey } from '../project/types.ts'
import type { ReachQuestion } from './answers.ts'
import { answering, type Both, isBoth } from './answering.ts'
import type { Tools } from './near.ts'
import { secondsOnFoot, stopsAround } from './times.ts'
import { openParts, placesIn } from './transit.ts'

/** Minutes. The walk and the wait are those before the ride. */
export interface TripStep { route: RouteKey; from: string; to: string; walk: number; wait: number; ride: number; /** Past every stop on the way. */ path: LngLat[] }
export interface TripTo {
  /** The place that it starts from. */
  from: StopKey
  minutes: number
  /** The quickest departure, and the slowest of nine in ten. */
  range: [low: number, high: number]
  /** When the typical departure leaves, in whole minutes. Null for a walk alone. */
  leaves: Minutes | null
  steps: TripStep[]
  /** The walk to the spot at the end, or all of the way. */
  last: number
}
export type TripAsked = Pick<ReachQuestion, 'places' | 'stops'> & { transit: NonNullable<ReachQuestion['transit']> }
/** `trip` is null where most departures do not get there within two hours. `before` is on the existing network, where two are compared. */
export interface TripFound { trip: TripTo | null; before?: TripTo | null }

/** As for the map. */
const STEP = 120
const LONGEST = 7200
const inMinutes = (seconds: number) => Math.round(seconds / 6) / 10

interface Ready { network: Network; prepared: Prepared; transfers: Transfers; near: ReturnType<typeof stopsAround> }
/** Of the last one or two networks asked about, since people click on several spots of one map. */
const ready = new Map<string, Ready>()
async function readyFor({ drawn, feeds, day, from, to, mph, riding }: TripAsked['transit'], pause: Tools['pause']): Promise<Ready> {
  const key = JSON.stringify([drawn, feeds, day, from, to, mph, riding])
  const kept = ready.get(key)
  if (kept) return kept
  const opened = await openParts(feeds, pause)
  const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn, day })
  await pause()
  const trips = network.trips.filter(({ arr, dep }) => arr[arr.length - 1]! >= from * 60 && dep[0]! <= to * 60 + LONGEST + lookAhead(ridesOf(riding)))
  const made = { network, prepared: prepare({ ...network, trips }), transfers: walksBetween(network.stops, mph, riding.between), near: stopsAround(network.stops, mph, Math.max(riding.toStop, riding.fromStop)) }
  if (ready.size > 1) ready.delete(ready.keys().next().value!)
  ready.set(key, made)
  return made
}
/** The network's keys have a colon after the feed, or after a word for what is drawn. */
const routeOf = (key: string): RouteKey => { const at = key.indexOf(':'); const [layer, id] = [key.slice(0, at), key.slice(at + 1)]; return layer === DRAWN ? id : routeKey(layer, id) }

async function typicalTo({ places: asked, stops, transit }: TripAsked, spot: LngLat, pause: Tools['pause']): Promise<TripTo | null> {
  const { from, to, mph, riding, only } = transit
  const inFeeds = await placesIn(stops, pause)
  const places = asked.flatMap(({ id, at }) => { const own = at ?? inFeeds.get(id); return own ? [{ id, at: own }] : [] })
  if (!places.length) return null
  const { network, prepared, transfers, near } = await readyFor(transit, pause)
  /** To each stop, from the place that is closest to it. */
  const starts = new Map<number, { stop: number; sec: number; id: StopKey }>()
  for (const { id, at } of places) for (const { stop, sec } of near(at, riding.toStop)) if (sec < (starts.get(stop)?.sec ?? Infinity)) starts.set(stop, { stop, sec, id })
  const closest = places.map(({ id, at }) => ({ id, sec: secondsOnFoot(at, spot, mph) })).sort((a, b) => a.sec - b.sec)[0]!
  const walked = only ? Infinity : closest.sec
  const [access, egress] = [[...starts.values()], near(spot, riding.fromStop)]
  const trips = access.length && egress.length ? await tripsOver(prepared, access, egress, transfers, from * 60, Math.max(to, from + 1) * 60, STEP, { maxSec: LONGEST, ...ridesOf(riding) }, pause) : [null]
  const all = trips.map((one): { total: number; leaves: number; found: Trip | null } => (one && one.trip.total < walked ? { total: one.trip.total, leaves: one.leaves, found: one.trip } : { total: walked, leaves: 0, found: null }))
  all.sort((a, b) => a.total - b.total || a.leaves - b.leaves)
  const middle = all[(all.length - 1) >> 1]!
  if (!(middle.total <= LONGEST)) return null
  const slowest = all[Math.ceil(0.9 * all.length) - 1]!.total
  const range: TripTo['range'] = [inMinutes(all[0]!.total), inMinutes(slowest <= LONGEST ? slowest : LONGEST)]
  const { found } = middle
  if (!found) return { from: closest.id, minutes: inMinutes(middle.total), range, leaves: null, steps: [], last: inMinutes(middle.total) }
  const steps = found.steps.map(({ trip, on, off, walk, wait, ride }): TripStep => {
    const passed = trip.stops.slice(on, off + 1).map((stop) => network.stops[stop]!)
    return { route: routeOf((trip as NetworkTrip).route), from: passed[0]!.name, to: passed.at(-1)!.name, walk: inMinutes(walk), wait: inMinutes(wait), ride: inMinutes(ride), path: passed.flatMap(({ at }) => (at ? [at] : [])) }
  })
  return { from: starts.get(found.steps[0]!.trip.stops[found.steps[0]!.on]!)!.id, minutes: inMinutes(found.total), range, leaves: Math.floor(middle.leaves / 60), steps, last: inMinutes(found.last) }
}

export const tripTo = answering(async ({ question, spot }: { question: TripAsked | Both<TripAsked>; spot: LngLat }, pause): Promise<TripFound> =>
  (isBoth(question) ? { before: await typicalTo(question.existing, spot, pause), trip: await typicalTo(question.proposed, spot, pause) } : { trip: await typicalTo(question, spot, pause) }))
