// When transit routes are in service, and what an ADA service area starts from. Without any shapes, since the page needs it too.
import { DAY_END, DAY_START, DAY_TYPES, STEP, type DayType } from './schedule.ts'

/** What an ADA service area starts from. The rule sets the distance. It asks to serve small areas that corridors surround, without saying how large. */
export const USUAL_ADA = { miles: 0.75, gapSqMi: 1, breakMin: 120 } as const
/** The rule lets an agency widen a corridor outside the core this far. */
export const MOST_ADA_MILES = 1.5

/** A stretch of service, in minutes rounded outward to the step of schedules. */
export interface Run { from: number; to: number }
export type RunsByDay = Record<DayType, readonly Run[]>
/** Trips that run the same way. `runs` is null without a schedule, which counts as always in service. */
interface Timed { runs: RunsByDay | null }

const DAY = 1440
/** When trips run, given their minutes from the first departure to the last arrival. A longer time than the break between two trips ends a stretch. */
export function runsOf(trips: readonly { start: number; end: number }[], breakMin: number): Run[] {
  const sorted = trips.flatMap(({ start, end }) => {
    if (!(end >= start)) return []
    // One that leaves before 3 a.m. belongs to the end of the day, unless it is still under way then.
    const by = start >= DAY_END ? -DAY : end <= DAY_START ? DAY : 0
    return [{ from: Math.max(DAY_START, start + by), to: Math.min(DAY_END, end + by) }]
  }).sort((a, b) => a.from - b.from)
  return joinRuns(sorted, breakMin).map(({ from, to }) => {
    const first = Math.min(DAY_END - STEP, Math.floor(from / STEP) * STEP)
    return { from: first, to: Math.max(first + STEP, Math.ceil(to / STEP) * STEP) }
  }).reduce(joinNext(0), [])
}
const joinNext = (apart: number) => (runs: Run[], next: Run): Run[] => {
  const last = runs.at(-1)
  if (last && next.from - last.to <= apart) last.to = Math.max(last.to, next.to)
  else runs.push({ ...next })
  return runs
}
const joinRuns = (sorted: readonly Run[], apart: number) => sorted.reduce(joinNext(apart), [])
/** The stretches of several, as one. */
export const allRuns = (some: readonly (readonly Run[])[]): Run[] => joinRuns(some.flat().sort((a, b) => a.from - b.from), 0)

const overlap = (a: Run, b: Run) => a.from < b.to && a.to > b.from
/** Whether it is in service at any time in these hours. */
export const runsIn = ({ runs }: Timed, day: DayType, hours: readonly Run[]): boolean => !runs || runs[day].some((run) => hours.some((one) => overlap(run, one)))
/** Whether it runs on any type of day. */
export const runsEver = ({ runs }: Timed): boolean => !runs || DAY_TYPES.some((day) => runs[day].length > 0)

/** A trip that starts in a peak ends after it, and the first of the morning often leaves before. So each stretch may be this much longer, on both ends. */
export const PEAK_SLACK_MIN = 60
/** Whether it runs on weekdays only around the peaks, as commuter buses do. */
export const isPeakOnly = (runs: RunsByDay | null, peaks: readonly Run[]): boolean =>
  peaks.length > 1 && !!runs?.weekday.length && runs.weekday.every((run) => peaks.some((peak) => overlap(run, peak) && run.from >= peak.from - PEAK_SLACK_MIN && run.to <= peak.to + PEAK_SLACK_MIN))

/** A stretch of a day in which the same corridors are in service, by their places. */
export interface Stretch extends Run { running: number[] }
/** The whole day in stretches. There can be some without service. */
export function inServiceBy(corridors: readonly Timed[], day: DayType): Stretch[] {
  const turns = new Set([DAY_START, DAY_END, ...corridors.flatMap(({ runs }) => runs?.[day].flatMap(({ from, to }) => [from, to]) ?? [])])
  const times = [...turns].sort((a, b) => a - b)
  return times.slice(0, -1).map((from, i): Stretch => {
    const stretch = { from, to: times[i + 1]! }
    return { ...stretch, running: corridors.flatMap((one, at) => (runsIn(one, day, [stretch]) ? [at] : [])) }
  })
}
