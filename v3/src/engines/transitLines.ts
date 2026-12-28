// What runs on a day, whether drawn or from a feed: the trips one way that make the same stops, and what stops get from them.
import { median } from './gtfs/bands.ts'
import { leastOf, oftenAt, type Line } from './often.ts'
import { tripsOn } from './schedule.ts'

export interface TransitLine extends Line {
  route: string
  /** Tells the directions of a transit route apart. */
  way: string
}

function groupBy<T>(all: readonly T[], keyOf: (one: T) => string): Map<string, T[]> {
  const found = new Map<string, T[]>()
  for (const one of all) {
    const own = found.get(keyOf(one))
    if (own) own.push(one)
    else found.set(keyOf(one), [one])
  }
  return found
}
export const byRoute = (lines: readonly TransitLine[]): Map<string, TransitLine[]> => groupBy(lines, ({ route }) => route)

/** Minutes between trips at each stop of one transit route, in the direction where they are more frequent. Infinity for a few trips only. */
export function everyAt(lines: readonly TransitLine[], parts: readonly number[]): Map<string, number> {
  const best = new Map<string, number>()
  for (const own of groupBy(lines, ({ way }) => way).values()) {
    for (const [stop, every] of oftenAt(own, parts)) best.set(stop, Math.min(best.get(stop) ?? Infinity, every))
  }
  return best
}

/** A stop, and how far it is. */
export interface NextTo { id: string; feet: number }
export interface StopRow {
  id: string
  routes: string[]
  /** Departures. The last stop of a trip has none. */
  trips: number
  /** Minutes between trips of its most frequent transit route. */
  every: number | null
  /** Feet to the closest of the next stops. */
  next: number | null
  /** The neighbor it could be combined with. */
  into?: string
}
export interface StopOptions { /** Otherwise all of them. */ only?: ReadonlySet<string> | null; parts: readonly number[]; closeFt: number; feet: (a: string, b: string) => number | null; isStation: (id: string) => boolean }

/** The stops that something runs to, and the middle distance from one to the next. */
export function stopRows(lines: readonly TransitLine[], { only, parts, closeFt, feet, isStation }: StopOptions): { stops: StopRow[]; spacing: number | null } {
  const running = lines.filter(({ stops, bands }) => stops.length > 1 && tripsOn(bands) > 0)
  const rows = new Map<string, StopRow>()
  const rowOf = (id: string) => {
    let row = rows.get(id)
    if (!row) rows.set(id, (row = { id, routes: [], trips: 0, every: null, next: null }))
    return row
  }
  for (const { stops, bands, closed } of running) {
    const trips = tripsOn(bands)
    stops.forEach((id, i) => { const row = rowOf(id); if (i < stops.length - 1 && !closed?.has(id)) row.trips += trips })
  }
  const mains: (readonly string[])[] = []
  for (const [route, own] of byRoute(running)) {
    for (const [stop, every] of everyAt(own, parts)) {
      const row = rowOf(stop)
      row.routes.push(route)
      row.every = leastOf([row.every ?? Infinity, every])
    }
    for (const way of groupBy(own, ({ way: name }) => name).values()) mains.push(mainOf(way))
  }
  const gaps: number[] = []
  for (const stops of mains) {
    for (let i = 0; i < stops.length - 1; i++) {
      const away = feet(stops[i]!, stops[i + 1]!)
      if (away === null) continue
      if (!only || only.has(stops[i]!)) gaps.push(away)
      const row = rowOf(stops[i]!)
      row.next = Math.min(row.next ?? Infinity, away)
    }
  }
  for (const [id, { into }] of closePairs(mains, { maxFt: closeFt, feet, isStation, tripsAt: (one) => rows.get(one)?.trips ?? 0 })) rowOf(id).into = into
  return { stops: [...rows.values()].filter(({ id }) => !only || only.has(id)), spacing: median(gaps.sort((a, b) => a - b)) }
}
/** The stops before and after one stop in one direction, by its pattern with the most trips there. Null where the transit route starts or ends. */
export function besideOn(own: readonly TransitLine[], stop: string, feet: StopOptions['feet']): { last: NextTo | null; next: NextTo | null } {
  const to = (id: string | undefined): NextTo | null => { const away = id === undefined ? null : feet(stop, id); return away === null ? null : { id: id!, feet: away } }
  let [last, next]: (NextTo | null)[] = [null, null]
  for (const { stops } of own.toSorted((a, b) => tripsOn(b.bands) - tripsOn(a.bands) || b.stops.length - a.stops.length)) {
    const at = stops.indexOf(stop)
    if (at < 0) continue
    last ??= to(stops[at - 1])
    next ??= to(stops[at + 1])
  }
  return { last: last!, next: next! }
}
/** The stops of the pattern with the most trips, of more stops when several have as many. */
function mainOf(lines: readonly TransitLine[]): readonly string[] {
  const trips = ({ bands }: TransitLine) => tripsOn(bands)
  return lines.reduce((best, one) => (trips(one) > trips(best) || (trips(one) === trips(best) && one.stops.length > best.stops.length) ? one : best)).stops
}

export interface CloseOptions { maxFt: number; feet: (a: string, b: string) => number | null; tripsAt: (id: string) => number; isStation: (id: string) => boolean }
/**
 * Stops so close to the one before or after them that one of the two could go: the one with fewer trips, or the later one.
 * One that ends a transit route stays, and so do stations. `mains` are the stops of each transit route's main pattern, each way.
 */
export function closePairs(mains: readonly (readonly string[])[], { maxFt, feet, tripsAt, isStation }: CloseOptions): Map<string, { into: string; feet: number }> {
  const ends = new Set(mains.flatMap((stops) => (stops.length ? [stops[0]!, stops.at(-1)!] : [])))
  const best = new Map<string, { into: string; feet: number }>()
  for (const stops of mains) {
    for (let i = 0; i < stops.length - 1; i++) {
      const [a, b] = [stops[i]!, stops[i + 1]!]
      const away = feet(a, b)
      if (away === null || !(away < maxFt) || isStation(a) || isStation(b)) continue
      const [gone, into] = tripsAt(a) < tripsAt(b) ? [a, b] : [b, a]
      // The way back passes the same two the other way around.
      if (ends.has(gone) || best.get(into)?.into === gone || (best.get(gone)?.feet ?? Infinity) <= away) continue
      best.set(gone, { into, feet: away })
    }
  }
  return best
}
