// The stops of some transit routes: how often something leaves, how far apart they are, and how long transfers take. Runs in the worker.
import { buildNetwork } from '../engines/gtfs/network.ts'
import { dominantPattern } from '../engines/gtfs/patterns.ts'
import { stopPath } from '../engines/gtfs/drawing.ts'
import { waitsAt } from '../engines/gtfs/waits.ts'
import { distFt, FT_PER_MI } from '../engines/paths.ts'
import { CLOSE_FT, routesClose, transfersAt } from '../engines/transfers.ts'
import { stopRows, type TransitLine } from '../engines/transitLines.ts'
import { feedKey, routeKey, type FeedPart } from '../project/routes.ts'
import { wayOf } from '../project/transit.ts'
import type { DayType, Id, LngLat, StopKey, StopsFound, TransferWait } from '../project/types.ts'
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
  mph: number
  /** The least time of a transfer, in minutes. */
  transferMin: number
  /** How far riders walk to change, in miles. */
  transferMi: number
}

export const stops = answering(async ({ drawn, feeds, day, parts, closeFt, only, mph, transferMin, transferMi }: StopsQuestion, pause): Promise<StopsFound> => {
  const opened = await openParts(feeds, pause)
  const { lines, places } = await linesOfFeeds(opened, day, parts, pause)
  const own = new Map(drawn.stops.map(({ id, at }) => [id, at]))
  const placeOf = (key: StopKey) => own.get(key) ?? places.get(key)?.at
  const found = stopRows([...drawn.lines, ...lines], {
    only: only && new Set(only), parts, closeFt,
    feet: (a, b) => { const [from, to] = [placeOf(a), placeOf(b)]; return from && to ? distFt(from, to) : null },
    isStation: (key) => places.get(key)?.isStation ?? false,
  })
  await pause()
  const byStop = new Map<StopKey, Set<string>>()
  for (const { route, stops: passed } of [...drawn.lines, ...lines]) for (const stop of passed) { const some = byStop.get(stop); if (some) some.add(route); else byStop.set(stop, new Set([route])) }
  const served = [...byStop].flatMap(([key, routes]) => { const at = placeOf(key); return at ? [{ key, at, routes: [...routes] }] : [] })
  const others = transfersAt(served, transferMi * FT_PER_MI)
  const transfers = new Map(served.map(({ key }, i) => [key, others[i]!]))
  return {
    spacing: found.spacing === null ? null : Math.round(found.spacing),
    stops: found.stops.map(({ id: key, routes, apart, trips, every, next, into }) => ({ key, at: placeOf(key)!, routes, apart: apart.map(([last, after]) => [last && Math.round(last), after && Math.round(after)]), trips, every, next: next === null ? null : Math.round(next), transfers: transfers.get(key) ?? 0, ...(into && { into }), ...(only && { others: [...routesClose([placeOf(key)!], served, transferMi * FT_PER_MI)].filter((route) => !routes.includes(route)) }) })),
    waits: only && waitsAround(opened, only, day, mph, transferMin),
  }
})

/** At these stops, or between them and others close by, those most often possible first. Only between the transit routes of feeds. The clock times of drawn ones are made up, so a wait for one would be too. */
function waitsAround(opened: readonly OpenPart[], only: readonly StopKey[], day: DayType, mph: number, transferMin: number): TransferWait[] {
  const network = buildNetwork({ feeds: opened.map(({ layerId, feed, dates, routeIds }) => ({ key: layerId, feed, date: dates[day], routeIds })), drawn: [], day })
  const wanted = new Set(only.flatMap((key) => { const stop = feedKey(key); return stop ? [`${stop.layerId}:${stop.id}`] : [] }))
  const through = network.stops.flatMap(({ id }, i) => (wanted.has(id) ? [i] : []))
  const places = network.stops.flatMap(({ at }, i) => (through.some((one) => one === i || (at && network.stops[one]!.at && distFt(at, network.stops[one]!.at!) <= CLOSE_FT)) ? [i] : []))
  const known = new Map<string, TransferWait['from']>()
  const endOf = ({ route, directionId }: { route: string; directionId: string }) => {
    const at = `${route} ${directionId}`
    let end = known.get(at)
    if (!end) {
      const cut = route.indexOf(':')
      const [layerId, id] = [route.slice(0, cut), route.slice(cut + 1)]
      const { feed, dates } = opened.find((one) => one.layerId === layerId)!
      known.set(at, end = { route: routeKey(layerId, id), way: wayOf(stopPath(feed, dominantPattern(feed, dates[day]!, id, directionId)?.stops ?? [])) })
    }
    return end
  }
  const minutes = (sec: number) => Number((sec / 60).toFixed(1))
  return waitsAt(network, places, { mph, leastSec: transferMin * 60, through: new Set(through) })
    .map(({ from, to, changes, usual, shortest, longest }) => ({ from: endOf(from), to: endOf(to), changes, usual: minutes(usual), shortest: minutes(shortest), longest: minutes(longest) }))
    .sort((a, b) => b.changes - a.changes)
}
