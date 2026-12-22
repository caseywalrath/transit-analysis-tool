// Distances between consecutive stops, and close pairs worth consolidating.
import type { Feed } from './feed.ts'
import { dominantPatternsByRoute } from './patterns.ts'
import { dayStopDepartures, isStationStop, stopDistance } from './stops.ts'
import type { RouteOptions } from './trips.ts'

const FEET_PER_METER = 3.28084
const DEFAULT_SPACING_FT = [600, 750, 1320, 2640]
const SPACING_BANDS = ['very-close', 'close', 'target', 'wide', 'very-wide'] as const

export type SpacingBand = (typeof SPACING_BANDS)[number]

export interface SpacingOptions extends RouteOptions {
  stopIds?: string[] | null
  /** Four rising limits in feet between the five bands. */
  thresholdsFt?: number[] | null
}

export interface ConsolidationOptions extends RouteOptions {
  stopIds?: string[] | null
  maxFt?: number
  secondsPerStop?: number
}

// Four strictly rising positive numbers, else the defaults, so a half-edited settings row cannot produce overlapping or empty
// bands.
const spacingThresholds = (t: number[] | null | undefined) => {
  const ok = t?.length === 4 && t.every((v, i) => Number.isFinite(v) && v > 0 && (i === 0 || v > t[i - 1]!))
  return [...(ok ? t : DEFAULT_SPACING_FT)]
}

// Percentile of an ascending array by linear interpolation between ranks; null when empty.
const percentile = (sorted: number[], p: number) => {
  const n = sorted.length
  if (n === 0) return null
  const h = (n - 1) * p
  const lo = Math.floor(h)
  const hi = Math.ceil(h)
  return sorted[lo]! + (h - lo) * (sorted[hi]! - sorted[lo]!)
}

const stopFeet = (feed: Feed, idA: string, idB: string) => {
  const meters = stopDistance(feed, idA, idB)
  return meters === null ? null : meters * FEET_PER_METER
}

const bandIndex = (limits: number[], feet: number) => {
  const i = limits.findIndex((limit) => feet < limit)
  return i < 0 ? limits.length : i
}

/** Segments of each route's most-used patterns in five bands. A pair lacking coordinates is counted as skipped. */
export const stopSpacingStats = (feed: Feed, date: string, opts: SpacingOptions = {}) => {
  const t = spacingThresholds(opts.thresholdsFt)
  const only = opts.stopIds ? new Set(opts.stopIds) : null
  const list: { routeId: string; directionId: string; fromStopId: string; toStopId: string; feet: number; band: SpacingBand }[] = []
  const byRoute: { routeId: string; segments: number; medianFt: number | null }[] = []
  let skipped = 0
  for (const { routeId, patterns } of dominantPatternsByRoute(feed, date, opts)) {
    const feet: number[] = []
    for (const { directionId, stops } of patterns) {
      for (let k = 0; k + 1 < stops.length; k++) {
        const fromStopId = stops[k]!
        const toStopId = stops[k + 1]!
        if (only && !only.has(fromStopId) && !only.has(toStopId)) continue
        const ft = stopFeet(feed, fromStopId, toStopId)
        if (ft === null) {
          skipped++
          continue
        }
        list.push({ routeId, directionId, fromStopId, toStopId, feet: ft, band: SPACING_BANDS[bandIndex(t, ft)]! })
        feet.push(ft)
      }
    }
    if (feet.length > 0) {
      feet.sort((p, q) => p - q)
      byRoute.push({ routeId, segments: feet.length, medianFt: percentile(feet, 0.5) })
    }
  }
  const counts = SPACING_BANDS.map(() => 0)
  let sum = 0
  const n = list.length
  for (const { feet } of list) {
    counts[bandIndex(t, feet)]!++
    sum += feet
  }
  const all = list.map((s) => s.feet).sort((p, q) => p - q)
  return {
    thresholdsFt: t,
    segments: n,
    skipped,
    bands: SPACING_BANDS.map((id, i) => ({ id, minFt: i === 0 ? 0 : t[i - 1]!, maxFt: t[i] ?? null, count: counts[i]!, share: n === 0 ? 0 : counts[i]! / n })),
    medianFt: percentile(all, 0.5),
    meanFt: n === 0 ? null : sum / n,
    p10Ft: percentile(all, 0.1),
    p90Ft: percentile(all, 0.9),
    routes: byRoute,
    list,
  }
}

/**
 * Close consecutive stops whose removal would save time. The stop with fewer trips goes (the later one on a tie); it must not
 * end any route's main pattern, and neither stop may be in a station. The kept stop may be an end: riders walk to it. Saved
 * time is an upper bound, since it assumes every trip stops at the removed stop.
 */
export const consolidationCandidates = (feed: Feed, date: string, opts: ConsolidationOptions = {}) => {
  const only = opts.stopIds ? new Set(opts.stopIds) : null
  const maxFt = Number.isFinite(opts.maxFt) && opts.maxFt! > 0 ? opts.maxFt! : 600
  const secPer = Number.isFinite(opts.secondsPerStop) && opts.secondsPerStop! >= 0 ? opts.secondsPerStop! : 20
  const routes = dominantPatternsByRoute(feed, date, opts)
  const day = dayStopDepartures(feed, date, opts)
  const tripsAt = (id: string) => {
    const ix = feed.stopIndex.get(id)
    return ix === undefined ? 0 : (day.deps[ix]?.length ?? 0)
  }
  // A stop that ends any route's main pattern stays, even where another route passes through it.
  const ends = new Set(routes.flatMap((r) => r.patterns.flatMap(({ stops }) => (stops.length ? [stops[0]!, stops.at(-1)!] : []))))
  const best = new Map<string, { removeStopId: string; keepStopId: string; feet: number; trips: number }>()
  for (const { patterns } of routes) {
    for (const { stops } of patterns) {
      const last = stops.length - 1
      for (let k = 0; k < last; k++) {
        const a = stops[k]!
        const b = stops[k + 1]!
        const feet = stopFeet(feed, a, b)
        if (feet === null || !(feet < maxFt)) continue
        if (isStationStop(feed, a) || isStationStop(feed, b)) continue
        const ta = tripsAt(a)
        const tb = tripsAt(b)
        const removeA = ta < tb
        const removeStopId = removeA ? a : b
        const at = removeA ? k : k + 1
        if (at === 0 || at === last || ends.has(removeStopId)) continue
        if (only && !only.has(removeStopId)) continue
        const current = best.get(removeStopId)
        if (current && current.feet <= feet) continue
        best.set(removeStopId, { removeStopId, keepStopId: removeA ? b : a, feet, trips: removeA ? ta : tb })
      }
    }
  }
  let saved = 0
  const list = [...best.values()].map(({ removeStopId, keepStopId, feet, trips }) => {
    const adjacent = (stops: string[]) =>
      stops.some((id, m) => (id === removeStopId && stops[m + 1] === keepStopId) || (id === keepStopId && stops[m + 1] === removeStopId))
    const routeIds = routes.filter((r) => r.patterns.some((p) => adjacent(p.stops))).map((r) => r.routeId)
    const savedSec = secPer * trips
    saved += savedSec
    return { removeStopId, keepStopId, feet, routeIds, tripsPerDay: trips, savedSec, extraWalkFt: feet }
  })
  list.sort((p, q) => q.savedSec - p.savedSec || (p.removeStopId < q.removeStopId ? -1 : p.removeStopId > q.removeStopId ? 1 : 0))
  return { maxFt, secondsPerStop: secPer, count: list.length, savedSecPerDay: saved, list }
}
