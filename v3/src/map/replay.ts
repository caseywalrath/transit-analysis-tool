// Plays a simulated day of microtransit: each trip is drawn from where it starts to where it ends, over the result, which steps back
// meanwhile and comes back at the end.
import type { Map as LibreMap } from 'maplibre-gl'
import type { SimulatedDay, SimulatedTrip } from '../data/microtransit.ts'
import type { LngLat } from '../project/types.ts'
import { endReplay, PLAY_MS, replay } from '../replay.ts'
import type { Drawn, SourceName } from './scene.ts'

/** Shares of the whole: the result steps back, the day goes by, and the trips fade while the result comes back. */
const [BACK, DAY_ENDS] = [0.06, 0.8]
/** A trip takes this share, however short it is. The day goes by too quickly to see one otherwise. */
const TRIP = 0.09
/** How much of the result still shows. */
const LEFT = 0.12
/** Each shape is told its own state, so more than this many stay as they are. */
const MOST = 2000
/** The clock in the panel moves by this many minutes. */
const TICK = 10
const FRAME_MS = 32
/** A trip under way stands out from those that are over, which add up where they meet. The more there are, the lighter each is. */
const UNDER_WAY = 0.9
const overFor = (trips: number): number => Math.min(0.4, 3.5 / Math.sqrt(trips))

const between = (from: LngLat, to: LngLat, share: number): LngLat => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share]
/** The trips at a share of the whole, each as far as it is by then. Those that are over keep what was drawn. */
export function tripsAt({ from, to, trips }: Pick<SimulatedDay, 'from' | 'to' | 'trips'>, share: number, done: Map<number, Drawn>, color: string, owner: string): Drawn[] {
  const starts = (trip: SimulatedTrip) => BACK + ((Math.min(trip.pickup, to) - from) / (to - from)) * (DAY_ENDS - TRIP - BACK)
  const line = (i: number, trip: SimulatedTrip, end: LngLat, fill = UNDER_WAY): Drawn => ({ type: 'Feature', geometry: { type: 'LineString', coordinates: [trip.from, end] }, properties: { key: `trip ${i}`, owner, color, fill } })
  const over = overFor(trips.length)
  return trips.flatMap((trip, i): Drawn[] => {
    const way = (share - starts(trip)) / TRIP
    if (way <= 0) return []
    if (way > 1 - 1e-6) { if (!done.has(i)) done.set(i, line(i, trip, trip.to, over)); return [done.get(i)!] }
    const at = between(trip.from, trip.to, way)
    return [line(i, trip, at), { type: 'Feature', geometry: { type: 'Point', coordinates: at }, properties: { key: `rider ${i}`, owner, color } }]
  })
}
/** The minute of the day at a share of the whole. */
export const minuteAt = ({ from, to }: Pick<SimulatedDay, 'from' | 'to'>, share: number): number => Math.min(to, Math.max(from, from + ((share - BACK) / (DAY_ENDS - TRIP - BACK)) * (to - from)))

/** `isCalm` is for people who ask for less motion: they see all trips of the day at once for as long. */
export function createReplay(map: LibreMap, send: (name: SourceName, items: readonly Drawn[]) => void, isCalm: boolean, shown: (owner: string) => { items: readonly Drawn[]; color: string }) {
  let frame = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  let day: SimulatedDay | null = null
  let ids: { source: string; id: string }[] = []

  const step = (share: number) => { for (const id of ids) map.setFeatureState(id, { seen: share }) }
  const fade = (share: number) => map.setPaintProperty('replay-line', 'line-opacity', share === 1 ? ['get', 'fill'] : ['*', ['get', 'fill'], share])
  function clear(): void {
    cancelAnimationFrame(frame)
    clearTimeout(timer)
    for (const id of ids) map.removeFeatureState(id, 'seen')
    ids = []
    send('replay', [])
    day = null
  }
  function start(owner: string, next: SimulatedDay): void {
    day = next
    const { items, color } = shown(owner)
    if (items.length <= MOST) ids = items.map(({ properties }) => ({ source: 'results', id: properties.key }))
    const done = new Map<number, Drawn>()
    fade(1)
    if (isCalm) {
      step(LEFT)
      replay.set({ at: null })
      send('replay', tripsAt(next, 1, done, color, owner))
      timer = setTimeout(endReplay, PLAY_MS)
      return
    }
    let [since, last, isOver] = [0, 0, false]
    const draw = (now: number) => {
      since ||= now
      const share = (now - since) / PLAY_MS
      if (share >= 1) return endReplay()
      frame = requestAnimationFrame(draw)
      if (now - last < FRAME_MS) return
      last = now
      const end = Math.max(0, (share - DAY_ENDS) / (1 - DAY_ENDS))
      step(share < BACK ? 1 - (1 - LEFT) * (share / BACK) : LEFT + (1 - LEFT) * end)
      if (!isOver) send('replay', tripsAt(next, share, done, color, owner))
      isOver = share >= DAY_ENDS
      if (end > 0) fade(1 - end)
      replay.set({ at: Math.floor(minuteAt(next, share) / TICK) * TICK })
    }
    frame = requestAnimationFrame(draw)
  }
  const stop = replay.subscribe(() => {
    const { one } = replay.get()
    if ((one?.day ?? null) === day) return
    clear()
    if (one?.day) start(one.id, one.day)
  })
  return () => { stop(); clear() }
}
