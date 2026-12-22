// Day parts, headways within them, and the bands that turn a list of departures into frequencies.
import { pad2 } from './csv.ts'

export interface DayPart {
  id: string
  /** "HH:MM"; a part runs until the next one starts. */
  start: string
}

export interface PartStart {
  id: string
  /** Seconds. */
  start: number
  /** Normalized "HH:MM", so "6:00" and "06:00" agree. */
  text: string
}

/** The last part has no end, so departures after 24:00 still fall in a part. */
export const DEFAULT_DAY_PARTS: readonly DayPart[] = [
  { id: 'early', start: '00:00' },
  { id: 'am', start: '06:00' },
  { id: 'midday', start: '09:00' },
  { id: 'pm', start: '15:00' },
  { id: 'evening', start: '18:00' },
  { id: 'night', start: '21:00' },
]

// Hours and minutes of "H:MM" / "HH:MM"; hour 24 is accepted, as costing does.
const clock = (s: string): [number, number] | null => {
  const match = /^(\d{1,2}):(\d{2})$/.exec(s.trim())
  if (!match) return null
  const h = Number(match[1])
  const min = Number(match[2])
  return h > 24 || min >= 60 ? null : [h, min]
}

/** Parts with a readable start, earliest first; equal starts keep the caller's order. */
export const dayPartList = (dayParts?: readonly DayPart[] | null): PartStart[] => {
  const out: PartStart[] = []
  for (const { id, start } of dayParts ?? DEFAULT_DAY_PARTS) {
    const hm = clock(start)
    if (!hm) continue
    const [h, m] = hm
    const mins = h * 60 + m
    out.push({ id, start: mins * 60, text: `${pad2(Math.floor(mins / 60))}:${pad2(mins % 60)}` })
  }
  return out.sort((a, b) => a.start - b.start)
}

/** Median of a list, null when empty. */
export const median = (values: readonly number[]) => {
  const m = values.length
  if (m === 0) return null
  const s = [...values].sort((p, q) => p - q)
  return m % 2 === 1 ? s[(m - 1) / 2]! : (s[m / 2 - 1]! + s[m / 2]!) / 2
}

export interface PartHeadway {
  count: number
  gaps: number[]
  headwaySec: number | null
}

/**
 * Count and median headway for each part; `times` must be ascending. A time before the first start belongs to the first
 * part, so no departure is dropped. A gap counts only when both of its ends fall in the same part.
 */
export const partHeadways = (times: readonly number[], parts: readonly PartStart[]): PartHeadway[] => {
  const out: PartHeadway[] = parts.map(() => ({ count: 0, gaps: [], headwaySec: null }))
  if (parts.length === 0) return out
  let previous = -1
  times.forEach((time, i) => {
    let at = 0
    for (let p = 1; p < parts.length; p++) if (parts[p]!.start <= time) at = p
    const part = out[at]!
    part.count++
    if (previous === at) part.gaps.push(time - times[i - 1]!)
    previous = at
  })
  for (const part of out) part.headwaySec = median(part.gaps)
  return out
}

export const isPeakPart = (id: string) => id === 'am' || id === 'pm'
export const isOffPeakPart = (id: string) => id === 'midday'

/**
 * Median over the gaps of every part that matches. Gaps are pooled rather than part medians averaged, so a long part does not
 * count for less than a short one.
 */
export const pooledHeadway = (perPart: readonly PartHeadway[], parts: readonly PartStart[], matches: (id: string) => boolean) =>
  median(parts.flatMap((part, p) => (matches(part.id) ? perPart[p]!.gaps : [])))

// Headways a planner would recognize. Tried first so bands get round numbers when they can.
const HEADWAY_CANDIDATES = [2, 3, 4, 5, 6, 7.5, 8, 10, 12, 15, 20, 30, 40, 45, 60, 90, 120]

// Band edges snap to 5-minute marks so a band in the editor reads cleanly.
const BAND_EDGE_SEC = 300

// Float hours: trip counts must reproduce the costing arithmetic bit for bit, so do not use integer seconds here.
const bandHours = (s: string) => {
  const hm = clock(s)
  return hm ? hm[0] + hm[1] / 60 : NaN
}

// A band ending at or before its start wraps past midnight.
const bandSpanMinutes = (from: string, to: string) => {
  let hours = bandHours(to) - bandHours(from)
  if (hours <= 0) hours += 24
  return hours * 60
}

/** Trips a band makes at a headway in minutes, NaN when the band cannot be read. */
export const bandTripCount = (from: string, to: string, headway: number) => {
  if (!(headway > 0)) return NaN
  const span = bandSpanMinutes(from, to)
  return Number.isFinite(span) ? Math.ceil(span / headway) : NaN
}

// Headway for a band that must make exactly n trips: round headways first, then the largest value with 1 to 4 decimals that
// still gives n. The plain average is the last resort and can miss n by float error.
const bandFrequency = (from: string, to: string, n: number) => {
  const round = HEADWAY_CANDIDATES.find((h) => bandTripCount(from, to, h) === n)
  if (round !== undefined) return round
  const len = bandSpanMinutes(from, to)
  for (let d = 1; d <= 4; d++) {
    const scale = Math.pow(10, d)
    if (n === 1) {
      const h = Math.ceil(len * scale) / scale
      if (bandTripCount(from, to, h) === 1) return h
      continue
    }
    // ceil(len / h) = n holds for h in [len / n, len / (n - 1)); scan down from the open upper end.
    const top = Math.ceil((len / (n - 1)) * scale)
    const bottom = Math.max(1, Math.floor((len / n) * scale) - 1)
    for (let k = top; k >= bottom; k--) {
      const h = k / scale
      if (bandTripCount(from, to, h) === n) return h
    }
  }
  return len / n
}

export interface BandTimes {
  from: string
  to: string
  /** Minutes between trips. */
  frequency: number
}

export interface Band extends BandTimes {
  trips: number
  part: string
}

// Hour modulo 24, so a band after midnight reads 01:30, not 25:30.
const bandClock = (sec: number) => {
  const mins = Math.floor(sec / 60)
  return `${pad2(Math.floor(mins / 60) % 24)}:${pad2(mins % 60)}`
}

/** One band for each part that has departures (seconds, any order; negatives and non-numbers are ignored). */
export const headwayBands = (departures: readonly number[], dayParts?: readonly DayPart[] | null): Band[] => {
  const parts = dayPartList(dayParts)
  const deps = departures.filter((v) => Number.isFinite(v) && v >= 0).sort((p, q) => p - q)
  if (deps.length === 0 || parts.length === 0) return []

  const groups: { pi: number; deps: number[] }[] = []
  let pi = 0
  for (const dep of deps) {
    while (pi + 1 < parts.length && parts[pi + 1]!.start <= dep) pi++
    if (groups.at(-1)?.pi !== pi) groups.push({ pi, deps: [] })
    groups.at(-1)!.deps.push(dep)
  }

  return groups.map((group, i) => {
    const n = group.deps.length
    const startSec = i === 0 ? Math.floor(group.deps[0]! / BAND_EDGE_SEC) * BAND_EDGE_SEC : parts[group.pi]!.start
    let endSec = i === groups.length - 1 ? Math.ceil(group.deps[n - 1]! / BAND_EDGE_SEC) * BAND_EDGE_SEC : parts[group.pi + 1]!.start
    if (endSec === startSec) endSec = startSec + BAND_EDGE_SEC
    const from = bandClock(startSec)
    const to = bandClock(endSec)
    return { from, to, frequency: bandFrequency(from, to, n), trips: n, part: parts[group.pi]!.id }
  })
}

/** Mean duration of the trips that end after they start, in minutes to one decimal; null if none. */
export const meanTripMinutes = (trips: readonly { start: number; end: number }[]) => {
  let sum = 0
  let n = 0
  for (const t of trips) {
    const d = t.end - t.start
    if (Number.isFinite(d) && d > 0) {
      sum += d
      n++
    }
  }
  return n === 0 ? null : Math.round((sum / n / 60) * 10) / 10
}

/** Same number of bands with the same from, to and frequency. */
export const bandsEqual = (a: readonly BandTimes[], b: readonly BandTimes[]) =>
  a.length === b.length && a.every((x, i) => x.from === b[i]!.from && x.to === b[i]!.to && x.frequency === b[i]!.frequency)
