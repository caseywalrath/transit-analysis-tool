// The trips of one day from any number of feeds and drawn transit routes, as one network.
import type { LngLat } from '../paths.ts'
import type { DayType } from '../schedule.ts'
import { dayPartList, isOffPeakPart, isPeakPart, partHeadways, pooledHeadway } from './bands.ts'
import type { DayPart } from './bands.ts'
import { drawnTrips, inOrder } from './drawn.ts'
import type { DrawnPattern } from './drawn.ts'
import { NO_BOARDING, NOT_FOR_RIDERS, type Feed } from './feed.ts'
import { stopLabels } from './names.ts'
import { filteredEntries, stopAt, timesFor } from './trips.ts'

export interface NetworkStop { id: string; name: string; at: LngLat | null }
export interface NetworkTrip {
  id: string
  /** The key of its feed or `drawn`, a colon and the id of the transit route. */
  route: string
  directionId: string
  /** Positions in the network's stops. */
  stops: number[]
  arr: ArrayLike<number>
  dep: ArrayLike<number>
  /** At each of its stops, what riders cannot do there. Without it, they can get on and off everywhere. */
  not?: ArrayLike<number>
}
export interface Network {
  stops: NetworkStop[]
  trips: NetworkTrip[]
  /** Stop times left out because they cannot be worked out. */
  dropped: number
}
export interface FeedPart { key: string; feed: Feed; date: string | null; routeIds?: string[] | null }
export interface DrawnPart { id: string; patterns: readonly DrawnPattern[]; stops: readonly { id: string; name: string; at: LngLat | null }[] }

/** In place of the key of a feed. */
export const DRAWN = 'd'
export function buildNetwork({ feeds, drawn, day }: { feeds: readonly FeedPart[]; drawn: readonly DrawnPart[]; day: DayType }): Network {
  const stops = new Map<string, NetworkStop>()
  const trips: (Omit<NetworkTrip, 'stops'> & { ids: string[] })[] = []
  let dropped = 0

  for (const { key, feed, date, routeIds } of feeds) {
    if (!date) continue
    const labels = stopLabels(feed)
    for (const { ti, off, trip } of filteredEntries(feed, date, { routeIds })) {
      const times = timesFor(feed, ti, true)
      const [ids, arr, dep, not]: [string[], number[], number[], number[]] = [[], [], [], []]
      for (let i = 0; i < times.n; i++) {
        const closed = feed.st.not[times.a + i]!
        if (closed === NOT_FOR_RIDERS) continue
        const [a, d] = [times.arr[i]!, times.dep[i]!]
        if (a < 0 && d < 0) { dropped++; continue }
        const stopId = stopAt(feed, times.a + i)
        const id = `${key}:${stopId}`
        if (!stops.has(id)) {
          const stop = feed.stops.get(stopId)
          stops.set(id, { id, name: labels.get(stopId)?.name || stopId, at: stop?.lat == null || stop.lon == null ? null : [stop.lon, stop.lat] })
        }
        ids.push(id)
        not.push(closed)
        arr.push((a < 0 ? d : a) + off)
        dep.push((d < 0 ? a : d) + off)
      }
      if (ids.length > 1) trips.push({ id: `${key}:${trip.tripId}`, route: `${key}:${trip.routeId}`, directionId: trip.directionId, ids, arr, dep, ...(not.some(Boolean) && { not }) })
    }
  }
  for (const { id: routeId, patterns, stops: places } of drawn) {
    const placed = new Map(places.map((place) => [place.id, place]))
    for (const { id, directionId, stops: own, arr, dep } of drawnTrips(routeId, patterns, day)) {
      const ids = own.map((stop) => `${DRAWN}:${stop}`)
      own.forEach((stop, i) => { if (!stops.has(ids[i]!)) stops.set(ids[i]!, { id: ids[i]!, name: placed.get(stop)?.name || stop, at: placed.get(stop)?.at ?? null }) })
      trips.push({ id: `${DRAWN}:${id}`, route: `${DRAWN}:${routeId}`, directionId, ids, arr, dep })
    }
  }
  const listed = [...stops.values()].sort((a, b) => (a.id < b.id ? -1 : 1))
  const place = new Map(listed.map(({ id }, i) => [id, i]))
  return { stops: listed, trips: inOrder(trips.map(({ ids, ...trip }) => ({ ...trip, stops: ids.map((id) => place.get(id)!) }))), dropped }
}

export interface StopFigures {
  stop: number
  /** Departures a day. A trip's last stop is not one. */
  trips: number
  routes: string[]
  firstSec: number
  lastSec: number
  peakHeadwaySec: number | null
  offPeakHeadwaySec: number | null
}
/** One for each stop with a departure. The headways are those a rider sees, across transit routes. */
export function stopFigures({ stops, trips }: Network, dayParts?: readonly DayPart[] | null): StopFigures[] {
  const parts = dayPartList(dayParts)
  const departures = stops.map((): { times: number[]; routes: Set<string> } => ({ times: [], routes: new Set() }))
  for (const { stops: own, dep, route, not } of trips) {
    for (let i = 0; i < own.length - 1; i++) {
      if (not && not[i]! & NO_BOARDING) continue
      const at = departures[own[i]!]!
      at.times.push(dep[i]!)
      at.routes.add(route)
    }
  }
  return departures.flatMap(({ times, routes }, stop) => {
    if (!times.length) return []
    times.sort((a, b) => a - b)
    const heads = partHeadways(times, parts)
    return [{
      stop, trips: times.length, routes: [...routes].sort(), firstSec: times[0]!, lastSec: times.at(-1)!,
      peakHeadwaySec: pooledHeadway(heads, parts, isPeakPart), offPeakHeadwaySec: pooledHeadway(heads, parts, isOffPeakPart),
    }]
  })
}
