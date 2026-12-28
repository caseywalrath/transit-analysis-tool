// The stops of some transit routes: how often something leaves, how far apart they are, and where riders change between transit routes.
// Runs in the worker.
import { DRAWN, buildNetwork, type DrawnPart, type Network } from '../engines/gtfs/network.ts'
import { NO_BOARDING } from '../engines/gtfs/feed.ts'
import { waysIn } from '../engines/gtfs/copy.ts'
import { wayPath } from '../engines/gtfs/figures.ts'
import { waitsAt } from '../engines/gtfs/waits.ts'
import { distFt, FT_PER_MI, simplify } from '../engines/paths.ts'
import { along } from '../engines/stopPlacing.ts'
import { changesAt, crossingsWithout, placesOf, usualOf, type Change } from '../engines/transferPlaces.ts'
import { changeFt, routesClose, transfersAt } from '../engines/transfers.ts'
import { besideOn, stopRows, type NextTo, type TransitLine } from '../engines/transitLines.ts'
import { feedKey, routeKey, stopKey, type FeedPart } from '../project/routes.ts'
import { wayOf } from '../project/transit.ts'
import type { DayType, Id, LngLat, RouteKey, StopKey, StopsFound, TransferChange, TransferPlace, TransfersFound, TransferWait, WaitEnd } from '../project/types.ts'
import { answering } from './answering.ts'
import { linesOfFeeds, openParts, type OpenPart } from './transit.ts'

export interface StopsQuestion {
  drawn: { lines: TransitLine[]; stops: { id: Id; at: LngLat }[] }
  feeds: FeedPart[]
  day: DayType
  /** When each part of the day starts, in minutes. */
  parts: number[]
  closeFt: number
  /** Only these, with the transfers at them. */
  only: StopKey[] | null
  /** The transit routes that it is about, when those above are more: all that riders could change to. */
  about?: RouteKey[]
  mph: number
  /** The least time of a transfer, in minutes. */
  transferMin: number
  /** How far riders walk to change, in miles. */
  transferMi: number
  /** Where riders change, in place of the stops one by one. The transit routes above are then all that they could change to. */
  transfers?: { drawn: (DrawnPart & { paths: LngLat[][] })[]; placeFt: number; /** Null for all. */ about: RouteKey[] | null }
}
const NONE: StopsFound = { spacing: null, stops: [], waits: null }

export const stops = answering(async (question: StopsQuestion, pause): Promise<StopsFound> => {
  const { drawn, feeds, day, parts, closeFt, only, about, mph, transferMin, transferMi } = question
  const opened = await openParts(feeds, pause)
  if (question.transfers) return { ...NONE, transfers: await transfersIn(opened, question, question.transfers, pause) }
  const { lines, places } = await linesOfFeeds(opened, day, parts, pause)
  const every = [...drawn.lines, ...lines]
  const isAbout = about && new Set(about)
  const own = new Map(drawn.stops.map(({ id, at }) => [id, at]))
  const placeOf = (key: StopKey) => own.get(key) ?? places.get(key)?.at
  const found = stopRows(isAbout ? every.filter(({ route }) => isAbout.has(route)) : every, {
    only: only && new Set(only), parts, closeFt,
    feet: (a, b) => { const [from, to] = [placeOf(a), placeOf(b)]; return from && to ? distFt(from, to) : null },
    isStation: (key) => places.get(key)?.isStation ?? false,
  })
  await pause()
  const served = servedBy(every, placeOf)
  const others = transfersAt(served, changeFt(transferMi))
  const transfers = new Map(served.map(({ key }, i) => [key, others[i]!]))
  return {
    spacing: found.spacing === null ? null : Math.round(found.spacing),
    stops: found.stops.map(({ id: key, routes, trips, every, next, into }) => ({ key, at: placeOf(key)!, routes, trips, every, next: next === null ? null : Math.round(next), transfers: transfers.get(key) ?? 0, ...(into && { into }) })),
    waits: only && waitsAround(opened, only, day, mph, transferMin, changeFt(transferMi)).filter(({ from, to }) => !isAbout || isAbout.has(from.route) || isAbout.has(to.route)),
  }
})
/** Where each stop is and what runs there. */
function servedBy(lines: readonly TransitLine[], placeOf: (key: StopKey) => LngLat | undefined): { key: StopKey; at: LngLat; routes: RouteKey[] }[] {
  const byStop = new Map<StopKey, Set<RouteKey>>()
  for (const { route, stops: passed } of lines) for (const stop of passed) { const some = byStop.get(stop); if (some) some.add(route); else byStop.set(stop, new Set([route])) }
  return [...byStop].flatMap(([key, routes]) => { const at = placeOf(key); return at ? [{ key, at, routes: [...routes] }] : [] })
}

const minutes = (sec: number) => Number((sec / 60).toFixed(1))
/** The keys that the project has for what a network calls by the key of its feed, a colon and an id. */
const keyIn = (id: string, keyOf: (layerId: Id, own: string) => string): string => { const cut = id.indexOf(':'); return id.slice(0, cut) === DRAWN ? id.slice(cut + 1) : keyOf(id.slice(0, cut), id.slice(cut + 1)) }
const partsFrom = (opened: readonly OpenPart[], day: DayType) => opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds }))
/** The transit route and direction of a wait, with the direction in words, from the stops that most of its trips make. */
function endsIn({ stops: listed, trips }: Network): (end: { route: string; directionId: string }) => WaitEnd {
  const ways = new Map<string, Map<string, { stops: readonly number[]; count: number }>>()
  for (const { route, directionId, stops: own } of trips) {
    const way = `${route}\u0001${directionId}`
    const all = ways.get(way) ?? new Map<string, { stops: readonly number[]; count: number }>()
    ways.set(way, all)
    const key = own.join()
    const one = all.get(key)
    if (one) one.count++
    else all.set(key, { stops: own, count: 1 })
  }
  const known = new Map<string, WaitEnd>()
  return ({ route, directionId }) => {
    const way = `${route}\u0001${directionId}`
    let end = known.get(way)
    if (!end) {
      const most = [...ways.get(way)?.values() ?? []].reduce<{ stops: readonly number[]; count: number }>((best, one) => (one.count > best.count ? one : best), { stops: [], count: 0 })
      known.set(way, end = { route: keyIn(route, routeKey), way: wayOf(most.stops.flatMap((i) => { const { at } = listed[i]!; return at ? [at] : [] })) })
    }
    return end
  }
}

/** At these stops, or between them and others close by, those most often possible first. Only between the transit routes of feeds. The clock times of drawn ones are made up, so a wait for one would be too. */
function waitsAround(opened: readonly OpenPart[], only: readonly StopKey[], day: DayType, mph: number, transferMin: number, withinFt: number): TransferWait[] {
  const network = buildNetwork({ feeds: partsFrom(opened, day), drawn: [], day })
  const wanted = new Set(only.flatMap((key) => { const stop = feedKey(key); return stop ? [`${stop.layerId}:${stop.id}`] : [] }))
  const through = network.stops.flatMap(({ id }, i) => (wanted.has(id) ? [i] : []))
  const places = network.stops.flatMap(({ at }, i) => (through.some((one) => one === i || (at && network.stops[one]!.at && distFt(at, network.stops[one]!.at!) <= withinFt)) ? [i] : []))
  const endOf = endsIn(network)
  return waitsAt(network, places, { mph, leastSec: transferMin * 60, through: new Set(through) })
    .map(({ from, to, changes, usual, shortest, longest }) => ({ from: endOf(from), to: endOf(to), changes, usual: minutes(usual), shortest: minutes(shortest), longest: minutes(longest) }))
    .sort((a, b) => b.changes - a.changes)
}

/** Crossings this close together are one, of several transit routes. */
const ONE_SPOT_FT = 330
/** Each place where riders change, and each crossing where they cannot. */
async function transfersIn(opened: readonly OpenPart[], { day, only, mph, transferMin, transferMi }: StopsQuestion, { drawn, placeFt, about }: NonNullable<StopsQuestion['transfers']>, pause: () => Promise<void>): Promise<TransfersFound> {
  const network = buildNetwork({ feeds: partsFrom(opened, day), drawn, day })
  await pause()
  const leaving = network.stops.map(() => 0)
  const byStop = network.stops.map(() => new Set<string>())
  const tripsOf = new Map<string, number>()
  for (const { route, stops: own, not } of network.trips) {
    tripsOf.set(route, (tripsOf.get(route) ?? 0) + 1)
    own.forEach((stop, i) => { byStop[stop]!.add(route); if (i < own.length - 1 && !((not?.[i] ?? 0) & NO_BOARDING)) leaving[stop]!++ })
  }
  const placed = network.stops.flatMap(({ at }, stop) => (at && byStop[stop]!.size ? [{ at, stop, routes: [...byStop[stop]!] }] : []))
  const [isAbout, isChosen] = [about && new Set(about), only && new Set(only)]
  const keyOf = (stop: number): StopKey => keyIn(network.stops[stop]!.id, stopKey)
  const groups = placesOf(placed, placeFt).map((own) => own.map((i) => placed[i]!)).filter((own) =>
    (!isAbout || own.some(({ routes }) => routes.some((route) => isAbout.has(keyIn(route, routeKey))))) && (!isChosen || own.some(({ stop }) => isChosen.has(keyOf(stop)))))
  const tripsAt = (own: typeof placed) => own.reduce((sum, { stop }) => sum + leaving[stop]!, 0)
  groups.sort((a, b) => tripsAt(b) - tripsAt(a))
  const placeOf = new Int32Array(network.stops.length).fill(-1)
  groups.forEach((own, i) => { for (const { stop } of own) placeOf[stop] = i })
  await pause()
  const isMeant = ({ from, to }: Change) => !isAbout || isAbout.has(keyIn(from.route, routeKey)) || isAbout.has(keyIn(to.route, routeKey))
  const found = changesAt(network, placeOf, groups.length, { leastSec: transferMin * 60, mph, isMadeUp: (route) => route.startsWith(`${DRAWN}:`) }).map((own) => own.filter(isMeant).sort((a, b) => b.changes - a.changes))
  await pause()
  const endOf = endsIn(network)
  const ends: WaitEnd[] = []
  const known = new Map<string, number>()
  const endAt = (end: Change['from']): number => {
    const key = `${end.route}\u0001${end.directionId}`
    let at = known.get(key)
    if (at === undefined) { known.set(key, at = ends.length); ends.push(endOf(end)) }
    return at
  }
  const places = groups.map((own, i): TransferPlace => {
    const changes = found[i]!
    const wait = usualOf(changes)
    const routes = [...new Set(own.flatMap((one) => one.routes))]
    const most = own.reduce((best, one) => (leaving[one.stop]! > leaving[best.stop]! ? one : best))
    return {
      key: keyOf(most.stop), at: most.at, stops: own.map(({ stop }) => keyOf(stop)), routes: routes.map((route) => keyIn(route, routeKey)), trips: tripsAt(own),
      wait: wait === null ? null : minutes(wait), count: changes.length,
    }
  })
  const routes = [...byRouteOf(network)]
  const paths = await mainPaths(opened, drawn, day, pause)
  const crossings = isChosen && !isAbout ? [] : crossingsWithout(routes.map(([route, stops]) => ({ paths: paths.get(route) ?? [], stops })), changeFt(transferMi))
    .map(({ at, a, b, feet }) => ({ at, pair: [routes[a]![0], routes[b]![0]] as const, feet }))
    .filter(({ pair }) => !isAbout || pair.some((route) => isAbout.has(keyIn(route, routeKey))))
  // Riders miss a transfer as often as the one that runs less.
  const least = ({ pair: [a, b] }: (typeof crossings)[number]) => Math.min(tripsOf.get(a)!, tripsOf.get(b)!)
  const spots: { at: LngLat; own: typeof crossings }[] = []
  for (const one of crossings.toSorted((a, b) => least(b) - least(a))) {
    const spot = spots.find(({ at }) => distFt(at, one.at) <= ONE_SPOT_FT)
    if (!spot) spots.push({ at: one.at, own: [one] })
    else if (!spot.own.some(({ pair }) => pair.join() === one.pair.join())) spot.own.push(one)
  }
  const line = about?.length === 1 ? routes.find(([route]) => keyIn(route, routeKey) === about[0]) : undefined
  const path = line && paths.get(line[0])?.[0]
  return {
    places, ends,
    changes: found.flatMap((own, i) => own.map(({ from, to, changes, usual, shortest, longest, feet, first, last, lastArrival, isEstimate }): TransferChange =>
      [i, endAt(from), endAt(to), changes, minutes(usual), minutes(shortest), minutes(longest), Math.round(feet), ...([first, last, lastArrival].map((sec) => Math.round(sec / 60)) as [number, number, number]), isEstimate ? 1 : 0])),
    crossings: spots.map(({ at, own }) => ({ at, pairs: own.map(({ pair: [a, b], feet }) => [keyIn(a, routeKey), keyIn(b, routeKey), feet && Math.round(feet)]), trips: [...new Set(own.flatMap(({ pair }) => pair))].reduce((sum, route) => sum + tripsOf.get(route)!, 0) })),
    ...(path && { along: places.map(({ at }, i) => ({ i, on: along(path, at).along })).sort((a, b) => a.on - b.on).map(({ i }) => i) }),
  }
}
function byRouteOf({ stops: listed, trips }: Network): Map<string, LngLat[]> {
  const found = new Map<string, Set<number>>()
  for (const { route, stops: own } of trips) { const some = found.get(route) ?? new Set(); found.set(route, some); for (const stop of own) some.add(stop) }
  return new Map([...found].map(([route, own]) => [route, [...own].flatMap((i) => { const { at } = listed[i]!; return at ? [at] : [] })]))
}
/** Finer than a street is wide. */
const NEAT_FT = 15
/** The path of most trips each way. */
async function mainPaths(opened: readonly OpenPart[], drawn: readonly { id: Id; paths: LngLat[][] }[], day: DayType, pause: () => Promise<void>): Promise<Map<string, LngLat[][]>> {
  const found = new Map(drawn.map(({ id, paths }) => [`${DRAWN}:${id}`, paths]))
  for (const { layerId, feed, dates, routeIds } of opened) for (const id of routeIds) {
    await pause()
    found.set(`${layerId}:${id}`, waysIn(feed, id, { weekday: null, saturday: null, sunday: null, [day]: dates[day] }).map(([main]) => simplify(wayPath(feed, main!), NEAT_FT)))
  }
  return found
}

export interface StopQuestion extends Pick<StopsQuestion, 'feeds' | 'day' | 'parts' | 'transferMi'> {
  drawn: StopsQuestion['drawn'] & { paths: { route: Id; way: string; path: LngLat[] }[] }
  key: StopKey
}
/** One stop, with what there is around it. Asked for when it is chosen, and not saved. */
export interface StopDetails {
  key: StopKey
  trips: number
  /** Minutes between trips one way, in the best part of the day. */
  every: number | null
  /** On each transit route there, each way: the stops before and after it. */
  ways: { route: RouteKey; way: string; last: NextStop | null; next: NextStop | null }[]
  /** The closest other stops, of any transit route. */
  near: { key: StopKey; feet: number; routes: RouteKey[] }[]
  /** Other transit routes within the walk of a transfer. */
  others: RouteKey[]
}
/** In a straight line and along the transit route, in feet. Without `along`, the path does not say. */
export interface NextStop { key: StopKey; feet: number; along?: number }
/** How many other stops are listed, and how far they can be. The closest one is, wherever it is. */
const [NEAR, NEAR_FT] = [4, FT_PER_MI / 2]
/** A distance along a path that is this many times the straight one passed the stop on another part of it. */
const WOUND = 5
export const stopDetails = answering(async ({ drawn, feeds, day, parts, transferMi, key }: StopQuestion, pause): Promise<StopDetails> => {
  const opened = await openParts(feeds, pause)
  const { lines: inFeeds, places } = await linesOfFeeds(opened, day, parts, pause)
  const own = new Map(drawn.stops.map(({ id, at }) => [id, at]))
  const placeOf = (stop: StopKey) => own.get(stop) ?? places.get(stop)?.at
  const feet = (a: StopKey, b: StopKey) => { const [from, to] = [placeOf(a), placeOf(b)]; return from && to ? distFt(from, to) : null }
  const lines = [...drawn.lines, ...inFeeds]
  const here = lines.filter(({ stops: passed }) => passed.includes(key))
  const [row] = stopRows(here, { only: new Set([key]), parts, closeFt: 0, feet, isStation: () => false }).stops
  const pathOf = (route: RouteKey, way: string): LngLat[] | undefined => {
    const inFeed = feedKey(route)
    if (!inFeed) return drawn.paths.find((one) => one.route === route && one.way === way)?.path
    const { feed, dates } = opened.find(({ layerId }) => layerId === inFeed.layerId)!
    const all = waysIn(feed, inFeed.id, { weekday: null, saturday: null, sunday: null, [day]: dates[day] })[Number(way)] ?? []
    const stop = feedKey(key)!.id
    return wayPath(feed, all.find(({ stopIds }) => stopIds.includes(stop)) ?? all[0]!)
  }
  const ways = [...new Set(here.map(({ route, way }) => `${route}\u0001${way}`))].map((one): StopDetails['ways'][number] => {
    const [route, way] = one.split('\u0001') as [RouteKey, string]
    const { last, next } = besideOn(here.filter((line) => line.route === route && line.way === way), key, feet)
    const path = last || next ? pathOf(route, way) : undefined
    const beside = (to: NextTo | null): NextStop | null => {
      if (!to) return null
      const on = path && path.length > 1 ? Math.abs(along(path, placeOf(to.id)!).along - along(path, placeOf(key)!).along) : 0
      return { key: to.id, feet: Math.round(to.feet), ...(on > to.feet * 0.95 && on < to.feet * WOUND && { along: Math.round(on) }) }
    }
    return { route, way: path ? wayOf(path) : '', last: beside(last), next: beside(next) }
  })
  const served = servedBy(lines, placeOf)
  const at = placeOf(key)
  const near = at ? served.flatMap(({ key: other, at: there, routes }) => (other === key ? [] : [{ key: other, feet: distFt(at, there), routes }])).sort((a, b) => a.feet - b.feet).filter((one, i) => i === 0 || (i < NEAR && one.feet <= NEAR_FT)) : []
  const mine = new Set(here.map(({ route }) => route))
  return {
    key, trips: row?.trips ?? 0, every: row?.every ?? null, ways,
    near: near.map((one) => ({ ...one, feet: Math.round(one.feet) })),
    others: at ? [...routesClose([at], served, changeFt(transferMi))].filter((route) => !mine.has(route)) : [],
  }
})
