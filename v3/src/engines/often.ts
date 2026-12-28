// How often trips run: one rule for drawn transit routes and those of a feed, so that a copy gives the same answer.
import { bandsOf, runsOf } from './gtfs/copy.ts'
import { startsOf } from './gtfs/drawn.ts'
import { tripsIn, type Band } from './schedule.ts'
import { stacked } from './timeline.ts'

/** Fewer trips than this are no frequency, and neither are a few in quick succession, as after school. */
const LASTING = { trips: 3, minutes: 60 }
/** To the minute, as it is shown and as a timetable that is a little uneven is meant. */
function bestOf(periods: readonly { minutes: number; trips: number; every: number }[]): number | null {
  if (!periods.length) return null
  const long = periods.filter(({ minutes }) => minutes >= LASTING.minutes)
  const lasting = long.filter(({ trips }) => trips >= LASTING.trips)
  return Math.max(1, Math.round(Math.min(...(lasting.length ? lasting : long).map(({ every }) => every))))
}
/** Minutes between trips in the best period that lasts. Infinity when there are trips but no such period, null without trips. */
export const oftenOf = (bands: readonly Band[]): number | null =>
  bestOf(bands.flatMap((band) => { const trips = tripsIn(band); return trips ? [{ minutes: band.to - band.from, trips, every: band.everyMin }] : [] }))
/** The same for the trips of a timetable, by the average time between them. */
const oftenIn = (starts: readonly number[], parts: readonly number[]): number | null =>
  bestOf(runsOf(starts.map((minutes) => minutes * 60), parts).map(({ times, from, to }) => ({ minutes: to - from, trips: times.length, every: times.length > 1 ? (times.at(-1)! - times[0]!) / (times.length - 1) : to - from })))
/** The least of them, or null when none is a frequency. For results: a saved file cannot hold an endless number. */
export function leastOf(all: Iterable<number>): number | null {
  const least = Math.min(...all)
  return Number.isFinite(least) ? least : null
}

/** The trips one way that make the same stops. */
export interface Line {
  stops: readonly string[]
  bands: readonly Band[]
  /** When the trips of a timetable leave, in minutes. Otherwise the bands say. */
  starts?: readonly number[]
  /** Minutes from there to each stop, when several lines may meet. */
  after?: readonly number[]
  /** The stops where nobody can get on. */
  closed?: ReadonlySet<string>
}
/** Minutes between trips at each stop, those of every line that serves it taken together. Infinity where riders can only get off. Parts of the day are when they start, in minutes. */
export function oftenAt(lines: readonly Line[], parts: readonly number[]): Map<string, number> {
  const running = lines.filter(({ bands }) => bands.some((band) => tripsIn(band)))
  const serving = new Map<string, number[]>()
  running.forEach(({ stops, closed }, i) => { for (const stop of new Set(stops)) serving.set(stop, [...(serving.get(stop) ?? []), ...(closed?.has(stop) ? [] : [i])]) })
  const known = new Map<string, number>()
  return new Map([...serving].map(([stop, own]) => {
    if (!own.length) return [stop, Infinity]
    // Lines that start in different places are compared as if all had started where the first one does.
    const reached = own.map((i) => { const { stops, after } = running[i]!; return after?.[stops.indexOf(stop)] ?? 0 })
    const later = reached.map((minutes) => Math.round(minutes - reached[0]!))
    const key = own.map((i, at) => `${i}+${later[at]}`).join()
    let every = known.get(key)
    if (every === undefined) {
      // Several at the same minute are one chance to ride.
      const { starts, bands } = running[own[0]!]!
      const times = own.length > 1 ? [...new Set(own.flatMap((i, at) => startsIn(running[i]!).map((minutes) => Math.round(minutes + later[at]!))))] : starts
      known.set(key, (every = (times ? oftenIn(times, parts) : oftenOf(bands))!))
    }
    return [stop, every]
  }))
}
const startsIn = ({ bands, starts = startsOf(bands) }: Pick<Line, 'bands' | 'starts'>) => starts
/** Several schedules as one. */
export const togetherOf = (all: readonly Pick<Line, 'bands' | 'starts'>[], parts: readonly number[]): readonly Band[] =>
  (all.length === 1 ? all[0]!.bands : (all.every(({ starts }) => !starts) && stacked(all.map(({ bands }) => bands))) || bandsOf(all.flatMap(startsIn).map((minutes) => minutes * 60), parts))
